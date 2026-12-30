// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Video trimming in the browser (no server): the video-to-video models of the media gateway (Wan 2.7 VideoEdit, Kling Omni/O1…)
// only accept clips up to 10 s, so the reference video is trimmed before sending it.
// Exposed on window.utopiaMedia so the model request scripts can use it.
// Also: trimming a segment (Motion, 1.9.132), downscaling for analysis, mixing an audio track into the clip
// (without re-encoding the video) and removing the audio track (“No audio”, 1.9.78).
import type { LipOffsetResult } from "@/lib/media/lip-offset";

export type VideoInfo = { durationSeconds: number; width: number; height: number; codec: string | null };

export async function loadMediabunny() {
    return import("mediabunny");
}

export async function readVideoInfo(blob: Blob): Promise<VideoInfo> {
    const mb = await loadMediabunny();
    const input = new mb.Input({ source: new mb.BlobSource(blob), formats: mb.ALL_FORMATS });
    try {
        const duration = await input.computeDuration();
        const track = await input.getPrimaryVideoTrack();
        return { durationSeconds: duration, width: track?.displayWidth || 0, height: track?.displayHeight || 0, codec: track?.codec || null };
    } finally {
        input.dispose();
    }
}

/** Returns the first `seconds` seconds of the video as MP4 (stream copy when the codec allows it, otherwise re-encodes with WebCodecs). */
export async function trimVideoBlob(blob: Blob, seconds: number): Promise<Blob> {
    const mb = await loadMediabunny();
    const input = new mb.Input({ source: new mb.BlobSource(blob), formats: mb.ALL_FORMATS });
    try {
        const duration = await input.computeDuration();
        if (duration <= seconds + 0.05 && /mp4|quicktime/i.test(blob.type || "video/mp4")) return blob;
        const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target: new mb.BufferTarget() });
        const conversion = await mb.Conversion.init({ input, output, trim: { start: 0, end: Math.min(seconds, duration) } });
        await conversion.execute();
        const buffer = output.target.buffer;
        if (!buffer) throw new Error("trim produced no output");
        return new Blob([buffer], { type: "video/mp4" });
    } finally {
        input.dispose();
    }
}

/** Segment [start, end] of the video as MP4 (Motion: “Output video duration”, only that clip is sent). */
export async function cutVideoBlob(blob: Blob, start: number, end: number): Promise<Blob> {
    const mb = await loadMediabunny();
    const input = new mb.Input({ source: new mb.BlobSource(blob), formats: mb.ALL_FORMATS });
    try {
        const duration = await input.computeDuration();
        const from = Math.max(0, Math.min(start, duration));
        const to = Math.max(from + 0.1, Math.min(end, duration));
        const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target: new mb.BufferTarget() });
        const conversion = await mb.Conversion.init({ input, output, trim: { start: from, end: to } });
        await conversion.execute();
        const buffer = output.target.buffer;
        if (!buffer) throw new Error("cut produced no output");
        return new Blob([buffer], { type: "video/mp4" });
    } finally {
        input.dispose();
    }
}

/** Lightweight version of the video to send it to a vision model (long side `maxSide`, few fps, no audio). If it fails, returns the original. */
export async function shrinkVideoForAnalysis(blob: Blob, maxSide = 480, frameRate = 8): Promise<Blob> {
    const mb = await loadMediabunny();
    const input = new mb.Input({ source: new mb.BlobSource(blob), formats: mb.ALL_FORMATS });
    try {
        const track = await input.getPrimaryVideoTrack();
        const width = track?.displayWidth || 0;
        const height = track?.displayHeight || 0;
        if (!width || !height) return blob;
        const scale = Math.min(1, maxSide / Math.max(width, height));
        const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target: new mb.BufferTarget() });
        const conversion = await mb.Conversion.init({
            input,
            output,
            video: {
                width: Math.round((width * scale) / 2) * 2,
                height: Math.round((height * scale) / 2) * 2,
                fit: "contain",
                frameRate,
                bitrate: mb.QUALITY_LOW,
            },
            audio: { discard: true },
        });
        await conversion.execute();
        const buffer = output.target.buffer;
        return buffer ? new Blob([buffer], { type: "video/mp4" }) : blob;
    } catch (error) {
        console.warn("[Utopia] could not reduce the video for analysis, sending the original:", error);
        return blob;
    } finally {
        input.dispose();
    }
}

/**
 * 1.9.163 · Enlarges a reference video that doesn't reach the model's minimum pixel count (seedance 2.x: 409,600 px; a
 * WhatsApp video of 480×848 = 407,040 px was rejected with “Unsupported media format”). Re-encodes to H.264 keeping audio and
 * aspect ratio; optionally trims to `maxSeconds`. If it already meets it, returns the original.
 */
export async function upscaleVideoBlob(blob: Blob, minPixels: number, maxSeconds?: number, minSide = 0): Promise<Blob> {
    const mb = await loadMediabunny();
    const input = new mb.Input({ source: new mb.BlobSource(blob), formats: mb.ALL_FORMATS });
    try {
        const track = await input.getPrimaryVideoTrack();
        const width = track?.displayWidth || 0;
        const height = track?.displayHeight || 0;
        // Kling (v3-omni, o1, v4): lado de 720 a 2160 px · Seedance 2.x / MiniMax-H3: ≥ 409.600 px
        if (!width || !height || (width * height >= minPixels && Math.min(width, height) >= minSide)) return blob;
        const scale = Math.max(minPixels ? Math.sqrt((minPixels * 1.12) / (width * height)) : 1, minSide ? (minSide + 8) / Math.min(width, height) : 1);
        const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target: new mb.BufferTarget() });
        const duration = await input.computeDuration();
        const conversion = await mb.Conversion.init({
            input,
            output,
            video: { width: Math.round((width * scale) / 2) * 2, height: Math.round((height * scale) / 2) * 2, fit: "contain", codec: "avc", bitrate: mb.QUALITY_HIGH },
            ...(maxSeconds && duration > maxSeconds ? { trim: { start: 0, end: maxSeconds } } : {}),
        });
        await conversion.execute();
        const buffer = output.target.buffer;
        return buffer ? new Blob([buffer], { type: "video/mp4" }) : blob;
    } finally {
        input.dispose();
    }
}

declare global {
    interface Window {
        utopiaMedia?: {
            trimVideo: typeof trimVideoBlob;
            readVideoInfo: typeof readVideoInfo;
            shrinkForAnalysis: typeof shrinkVideoForAnalysis;
            upscaleVideo: typeof upscaleVideoBlob;
            muxAudio: typeof muxAudioIntoVideo;
            estimateLipOffset: (video: Blob, audio: Blob) => Promise<LipOffsetResult>;
        };
    }
}

export function registerUtopiaMedia() {
    if (typeof window === "undefined") return;
    window.utopiaMedia = {
        trimVideo: trimVideoBlob,
        readVideoInfo,
        shrinkForAnalysis: shrinkVideoForAnalysis,
        upscaleVideo: upscaleVideoBlob,
        muxAudio: muxAudioIntoVideo,
        estimateLipOffset: async (video, audio) => (await import("@/lib/media/lip-offset")).estimateLipOffset(video, audio),
    };
}

export type MuxResult = { blob: Blob; muxed: boolean; reason?: string };

/**
 * Muxes an audio track (voice or the original sound) into the clip: the video is copied packet by packet, without re-encoding,
 * and the audio is encoded in AAC starting at `offsetSeconds` and trimmed to the video duration.
 * If something fails, returns the original video with `muxed: false` and the reason.
 */
export async function muxAudioIntoVideo(video: Blob, audio: Blob, options?: { offsetSeconds?: number }): Promise<MuxResult> {
    const mb = await loadMediabunny();
    const input = new mb.Input({ source: new mb.BlobSource(video), formats: mb.ALL_FORMATS });
    try {
        const videoTrack = await input.getPrimaryVideoTrack();
        if (!videoTrack) return { blob: video, muxed: false, reason: "no-video-track" };
        const codec = videoTrack.codec;
        if (!codec) return { blob: video, muxed: false, reason: "unknown-video-codec" };
        const videoSeconds = await input.computeDuration();
        const audioContext = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
        let decoded: AudioBuffer;
        try {
            decoded = await audioContext.decodeAudioData(await audio.arrayBuffer());
        } finally {
            audioContext.close();
        }
        const offset = Math.max(0, options?.offsetSeconds || 0);
        const audioSeconds = Math.max(0.1, Math.min(decoded.duration, videoSeconds - offset));
        const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target: new mb.BufferTarget() });
        const videoSource = new mb.EncodedVideoPacketSource(codec);
        output.addVideoTrack(videoSource, { rotation: videoTrack.rotation });
        const audioSource = new mb.AudioBufferSource({ codec: "aac", bitrate: 128000 });
        output.addAudioTrack(audioSource);
        await output.start();
        const decoderConfig = await videoTrack.getDecoderConfig();
        const sink = new mb.EncodedPacketSink(videoTrack);
        let first = true;
        for await (const packet of sink.packets()) {
            await videoSource.add(packet, first && decoderConfig ? { decoderConfig } : undefined);
            first = false;
        }
        videoSource.close();
        // The voice is placed at `offset` inside a buffer of the exact length (silence in front).
        const sampleRate = decoded.sampleRate;
        const length = Math.round((offset + audioSeconds) * sampleRate);
        const placed = new AudioBuffer({ numberOfChannels: decoded.numberOfChannels, length, sampleRate });
        for (let channel = 0; channel < decoded.numberOfChannels; channel += 1) {
            const data = decoded.getChannelData(channel).subarray(0, Math.round(audioSeconds * sampleRate));
            placed.copyToChannel(data, channel, Math.round(offset * sampleRate));
        }
        await audioSource.add(placed);
        audioSource.close();
        await output.finalize();
        const buffer = output.target.buffer;
        return buffer ? { blob: new Blob([buffer], { type: "video/mp4" }), muxed: true } : { blob: video, muxed: false, reason: "no-output" };
    } catch (error) {
        console.warn("[Utopia] could not mix the voice into the video:", error);
        return { blob: video, muxed: false, reason: error instanceof Error ? error.message : String(error) };
    } finally {
        input.dispose();
    }
}

/** Removes the audio track from the clip (packet copy, no re-encoding). If it has no audio or something fails, returns the original. */
export async function stripAudioTrack(blob: Blob): Promise<{ blob: Blob; stripped: boolean }> {
    const mb = await loadMediabunny();
    const input = new mb.Input({ source: new mb.BlobSource(blob), formats: mb.ALL_FORMATS });
    try {
        const audioTrack = await input.getPrimaryAudioTrack().catch(() => null);
        if (!audioTrack) return { blob, stripped: false };
        const videoTrack = await input.getPrimaryVideoTrack();
        const codec = videoTrack?.codec;
        if (!videoTrack || !codec) return { blob, stripped: false };
        const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target: new mb.BufferTarget() });
        const videoSource = new mb.EncodedVideoPacketSource(codec);
        output.addVideoTrack(videoSource, { rotation: videoTrack.rotation });
        await output.start();
        const decoderConfig = await videoTrack.getDecoderConfig();
        const sink = new mb.EncodedPacketSink(videoTrack);
        let first = true;
        for await (const packet of sink.packets()) {
            await videoSource.add(packet, first && decoderConfig ? { decoderConfig } : undefined);
            first = false;
        }
        videoSource.close();
        await output.finalize();
        const buffer = output.target.buffer;
        return buffer ? { blob: new Blob([buffer], { type: "video/mp4" }), stripped: true } : { blob, stripped: false };
    } catch (error) {
        console.warn("[Utopia] could not remove the audio from the video:", error);
        return { blob, stripped: false };
    } finally {
        input.dispose();
    }
}
