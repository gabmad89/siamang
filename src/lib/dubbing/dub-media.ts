// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Dubbing: audio and frames from the original video, all in the browser.
// - Mono WAV (16 kHz for Fish ASR, 24 kHz to clone the voice) from a section of the video.
// - JPEG frame at a given instant (first frame of the dubbed shot).

/** Audio from the video (or a section) as 16-bit mono PCM WAV. Throws "no-audio" if there is no speech to decode. */
export async function extractWav(media: Blob, options: { sampleRate?: number; start?: number; end?: number } = {}): Promise<{ wav: Blob; seconds: number }> {
    const sampleRate = options.sampleRate || 16000;
    const context = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    let buffer: AudioBuffer;
    try {
        buffer = await context.decodeAudioData(await media.arrayBuffer());
    } catch {
        throw new Error("no-audio");
    } finally {
        context.close();
    }
    const start = Math.max(0, options.start || 0);
    const end = Math.min(buffer.duration, options.end ?? buffer.duration);
    const seconds = Math.max(0, end - start);
    if (seconds < 0.5) throw new Error("no-audio");
    const length = Math.floor(seconds * sampleRate);
    const offline = new OfflineAudioContext(1, length, sampleRate);
    const source = offline.createBufferSource();
    source.buffer = buffer;
    source.connect(offline.destination);
    source.start(0, start, seconds);
    const rendered = await offline.startRendering();
    return { wav: encodeWav(rendered.getChannelData(0), sampleRate), seconds };
}

/** Encodes float samples [-1, 1] as 16-bit mono PCM WAV. */
export function encodeWav(samples: Float32Array, sampleRate: number): Blob {
    const buffer = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(buffer);
    const writeText = (offset: number, text: string) => {
        for (let index = 0; index < text.length; index += 1) view.setUint8(offset + index, text.charCodeAt(index));
    };
    writeText(0, "RIFF");
    view.setUint32(4, 36 + samples.length * 2, true);
    writeText(8, "WAVE");
    writeText(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeText(36, "data");
    view.setUint32(40, samples.length * 2, true);
    for (let index = 0; index < samples.length; index += 1) {
        const value = Math.max(-1, Math.min(1, samples[index]));
        view.setInt16(44 + index * 2, value < 0 ? value * 32768 : value * 32767, true);
    }
    return new Blob([buffer], { type: "audio/wav" });
}

/** JPEG frame of the video at `seconds` (long side ≤ 1920 px). */
export async function captureVideoFrame(src: string, seconds: number): Promise<{ blob: Blob; width: number; height: number }> {
    const video = document.createElement("video");
    video.crossOrigin = "anonymous";
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    await new Promise<void>((resolve, reject) => {
        video.onloadeddata = () => resolve();
        video.onerror = () => reject(new Error("video-load"));
        video.src = src;
    });
    const time = Math.min(Math.max(0, seconds + 0.05), Math.max(0, (video.duration || 0) - 0.05));
    await new Promise<void>((resolve) => {
        video.onseeked = () => resolve();
        video.currentTime = time;
    });
    const scale = Math.min(1, 1920 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(2, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(2, Math.round(video.videoHeight * scale));
    canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
    return {
        blob: await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("frame"))), "image/jpeg", 0.92)),
        width: canvas.width,
        height: canvas.height,
    };
}
