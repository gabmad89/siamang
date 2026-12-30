// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Voice offset inside a clip with lip sync (1.9.74): the mouth starts later than second 0.
// Measured by correlating image motion (6×6 grid, at 25 fps) with the voice envelope.
// v2: only central cells with global motion subtracted and a search in a window around
// “the voice ends with the clip” (−0.35/+0.15 s). If the measurement isn't reliable, that estimate (“tail”) is used.

export const LIP_OFFSET_VERSION = 2;

/** Samples per second of both signals (image and voice). */
const RATE = 25;
/** Rejilla de celdas de movimiento. */
const GRID = 6;
/** Width each frame is reduced to for measuring. */
const SAMPLE_WIDTH = 96;

export type LipOffsetResult = {
    offsetSeconds: number;
    source: "xcorr" | "tail" | "none";
    score: number;
    videoSeconds: number;
    audioSeconds: number;
};

export function zscore(values: number[]): number[] {
    const count = values.length || 1;
    const mean = values.reduce((sum, value) => sum + value, 0) / count;
    const deviation = Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / count) || 1;
    return values.map((value) => (value - mean) / deviation);
}

/** Correlation between motion (shifted by `lag` samples) and the voice envelope; -1 if there are too few samples in common. */
export function laggedCorrelation(motion: number[], envelope: number[], lag: number): number {
    const a: number[] = [];
    const b: number[] = [];
    for (let index = 0; index < envelope.length; index += 1) {
        const at = index + lag;
        if (at < 0 || at >= motion.length) continue;
        a.push(motion[at]);
        b.push(envelope[index]);
    }
    if (a.length < RATE) return -1;
    const za = zscore(a);
    const zb = zscore(b);
    return za.reduce((sum, value, index) => sum + value * zb[index], 0) / za.length;
}

/** Best offset between `from` and `to` (in samples), taking the cell that correlates best; `score` = peak − median. */
export function bestLag(cells: number[][], envelope: number[], from: number, to: number): { lag: number; peak: number; score: number } {
    let best = { lag: 0, peak: -Infinity };
    const peaks: number[] = [];
    for (let lag = from; lag <= to; lag += 1) {
        let peak = -Infinity;
        for (const cell of cells) peak = Math.max(peak, laggedCorrelation(cell, envelope, lag));
        peaks.push(peak);
        if (peak > best.peak) best = { lag, peak };
    }
    const sorted = [...peaks].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
    return { lag: best.lag, peak: best.peak, score: best.peak - median };
}

/** Estimate “the voice ends with the clip”. */
export function tailOffset(videoSeconds: number, audioSeconds: number): number {
    return Math.max(0, Math.round((videoSeconds - audioSeconds) * 100) / 100);
}

async function audioEnvelope(audio: Blob): Promise<{ env: number[]; seconds: number }> {
    const context = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    let buffer: AudioBuffer;
    try {
        buffer = await context.decodeAudioData(await audio.arrayBuffer());
    } finally {
        context.close();
    }
    const data = buffer.getChannelData(0);
    const step = Math.round(buffer.sampleRate / RATE);
    const env: number[] = [];
    for (let start = 0; start + step <= data.length; start += step) {
        let sum = 0;
        for (let index = start; index < start + step; index += 1) sum += data[index] * data[index];
        env.push(Math.sqrt(sum / step));
    }
    return { env, seconds: buffer.duration };
}

async function motionCells(video: Blob): Promise<{ cells: number[][]; seconds: number }> {
    const mb = await import("mediabunny");
    const input = new mb.Input({ source: new mb.BlobSource(video), formats: mb.ALL_FORMATS });
    try {
        const track = await input.getPrimaryVideoTrack();
        if (!track) return { cells: [], seconds: 0 };
        const seconds = await input.computeDuration();
        const height = Math.max(16, Math.round((SAMPLE_WIDTH * track.displayHeight) / Math.max(1, track.displayWidth)));
        const sink = new mb.CanvasSink(track, { width: SAMPLE_WIDTH, height, fit: "fill", poolSize: 2 });
        const timestamps: number[] = [];
        for (let time = 0; time < seconds - 0.5 / RATE; time += 1 / RATE) timestamps.push(time);
        const series: number[][] = Array.from({ length: GRID * GRID }, () => []);
        let previous: Uint8ClampedArray | null = null;
        for await (const wrapped of sink.canvasesAtTimestamps(timestamps)) {
            if (!wrapped) continue;
            const context = (wrapped.canvas as HTMLCanvasElement).getContext("2d", { willReadFrequently: true });
            if (!context) continue;
            const pixels = new Uint8ClampedArray(context.getImageData(0, 0, SAMPLE_WIDTH, height).data);
            if (previous) {
                const sums = new Array(GRID * GRID).fill(0);
                const counts = new Array(GRID * GRID).fill(0);
                for (let y = 0; y < height; y += 1) {
                    const row = Math.min(GRID - 1, Math.floor((y * GRID) / height));
                    for (let x = 0; x < SAMPLE_WIDTH; x += 1) {
                        const column = Math.min(GRID - 1, Math.floor((x * GRID) / SAMPLE_WIDTH));
                        const index = (y * SAMPLE_WIDTH + x) * 4;
                        const diff = Math.abs(pixels[index] - previous[index]) + Math.abs(pixels[index + 1] - previous[index + 1]) + Math.abs(pixels[index + 2] - previous[index + 2]);
                        sums[row * GRID + column] += diff;
                        counts[row * GRID + column] += 1;
                    }
                }
                sums.forEach((sum, cell) => series[cell].push(sum / Math.max(1, counts[cell])));
            } else series.forEach((cell) => cell.push(0));
            previous = pixels;
        }
        // Global motion (handheld camera) subtracted from the central cells: the edges (arms, background) are misleading.
        const frames = series[0]?.length || 0;
        const global = Array.from({ length: frames }, (_, frame) => series.reduce((sum, cell) => sum + cell[frame], 0) / series.length);
        const cells: number[][] = [];
        for (let row = 1; row < GRID - 1; row += 1) for (let column = 1; column < GRID - 1; column += 1) cells.push(series[row * GRID + column].map((value, frame) => value - global[frame]));
        return { cells, seconds };
    } finally {
        input.dispose();
    }
}

/** Measures at which second of the clip the voice starts (to mix it or place it on the Timeline). */
export async function estimateLipOffset(video: Blob, audio: Blob): Promise<LipOffsetResult> {
    let videoSeconds = 0;
    let audioSeconds = 0;
    try {
        const [{ env, seconds: voiceSeconds }, { cells, seconds: clipSeconds }] = await Promise.all([audioEnvelope(audio), motionCells(video)]);
        videoSeconds = clipSeconds;
        audioSeconds = voiceSeconds;
        const tail = tailOffset(clipSeconds, voiceSeconds);
        if (!cells.length || env.length < RATE) return { offsetSeconds: tail, source: "tail", score: 0, videoSeconds, audioSeconds };
        const from = Math.round(Math.max(-0.1, tail - 0.35) * RATE);
        const to = Math.round((tail + 0.15) * RATE);
        const { lag, score, peak } = bestLag(cells, env, from, Math.max(to, from + 1));
        const reliable = peak >= 0.2;
        const measured = Math.max(0, lag / RATE);
        return reliable
            ? { offsetSeconds: Math.round(measured * 100) / 100, source: "xcorr", score: Math.round(score * 100) / 100, videoSeconds, audioSeconds }
            : { offsetSeconds: tail, source: "tail", score: Math.round(score * 100) / 100, videoSeconds, audioSeconds };
    } catch (error) {
        console.warn("[Utopia] could not measure the voice offset:", error);
        return { offsetSeconds: tailOffset(videoSeconds, audioSeconds), source: videoSeconds ? "tail" : "none", score: 0, videoSeconds, audioSeconds };
    }
}
