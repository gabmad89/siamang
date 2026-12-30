// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// 1.9.168 · MP4 export of the assembler (H.264 + AAC 48 kHz) with WebCodecs (mediabunny), without the previous editor.
// Each shot is decoded only once; in crossfades two are decoded at a time. The audio (shot sound,
// dialogue, ambience, effects and music with their volumes, fades and ducks) is mixed in an OfflineAudioContext
// with the same gain curve as the preview. It is saved in Documentos\SIAMANG\Exportaciones\Timeline.
import type { CanvasSink as CanvasSinkType, Input as InputType } from "mediabunny";

import { blobForElement } from "./media";
import { normalizeProject } from "./model";
import { dialogueRanges, drawRect, frameAt, gainAt, soundElements } from "./render";
import { getProject } from "./store";
import type { MontageElement } from "./types";

export type ExportProgress = { stage: "audio" | "video" | "saving"; ratio: number };

export async function exportMontage(projectId: string, onProgress?: (progress: ExportProgress) => void, signal?: AbortSignal): Promise<{ path?: string; bytes: number; fileName: string }> {
    const mb = await import("mediabunny");
    const project = await getProject(projectId);
    if (!project) throw new Error("No such assembly");
    const snapshot = normalizeProject(project);
    const duration = snapshot.duration;
    if (!(duration > 0)) throw new Error("The assembly is empty");
    const width = Math.round(snapshot.canvas.width / 2) * 2;
    const height = Math.round(snapshot.canvas.height / 2) * 2;
    const fps = snapshot.canvas.fps || 24;
    const fit = snapshot.fit || "contain";

    const blobs = new Map<string, Blob>();
    const blobOf = async (el: MontageElement) => {
        if (blobs.has(el.id)) return blobs.get(el.id)!;
        const blob = await blobForElement(project, el);
        if (!blob) throw new Error(`Missing the file for “${el.label || el.name}»`);
        blobs.set(el.id, blob);
        return blob;
    };

    // ── Audio
    const rate = 48000;
    const offline = new OfflineAudioContext(2, Math.max(1, Math.ceil(duration * rate)), rate);
    const sounds = soundElements(snapshot).filter((el) => el.start < duration);
    const dialogue = dialogueRanges(snapshot);
    for (let i = 0; i < sounds.length; i++) {
        if (signal?.aborted) throw new DOMException("Cancelado", "AbortError");
        const el = sounds[i];
        const input = new mb.Input({ source: new mb.BlobSource(await blobOf(el)), formats: mb.ALL_FORMATS });
        try {
            const track = await input.getPrimaryAudioTrack();
            if (!track) continue;
            const end = Math.min(el.end, duration);
            const length = end - el.start;
            if (length <= 0) continue;
            // element gain curve (every 25 ms), same as in the preview
            const step = 0.025;
            const points = Math.max(2, Math.ceil(length / step) + 1);
            const curve = new Float32Array(points);
            for (let p = 0; p < points; p++) curve[p] = gainAt(snapshot, el, Math.min(end - 1e-4, el.start + p * step), dialogue);
            const gain = offline.createGain();
            gain.gain.value = curve[0];
            gain.gain.setValueCurveAtTime(curve, el.start, length);
            gain.connect(offline.destination);
            const sink = new mb.AudioBufferSink(track);
            const from = el.in || 0;
            for await (const { buffer, timestamp } of sink.buffers(from, from + length)) {
                const at = el.start + (timestamp - from);
                const skip = at < el.start ? el.start - at : 0;
                const maxLen = end - Math.max(at, el.start);
                if (maxLen <= 0) continue;
                const node = offline.createBufferSource();
                node.buffer = buffer;
                node.connect(gain);
                node.start(Math.max(at, el.start), skip, Math.min(buffer.duration - skip, maxLen));
            }
        } finally {
            input.dispose();
        }
        onProgress?.({ stage: "audio", ratio: (i + 1) / Math.max(1, sounds.length) });
    }
    const mixed = await offline.startRendering();

    // ── Video
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not create the export canvas");
    const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target: new mb.BufferTarget() });
    // H.264 + AAC if the machine encodes them (the usual case); otherwise, the first available one that supports MP4
    const videoCodec = (await mb.getFirstEncodableVideoCodec(["avc", "hevc", "vp9", "av1"], { width, height })) || "avc";
    const audioCodec = (await mb.getFirstEncodableAudioCodec(["aac", "opus"], { numberOfChannels: 2, sampleRate: rate })) || "aac";
    const videoSource = new mb.CanvasSource(canvas, { codec: videoCodec, bitrate: mb.QUALITY_HIGH });
    const audioSource = new mb.AudioBufferSource({ codec: audioCodec, bitrate: mb.QUALITY_HIGH });
    output.addVideoTrack(videoSource, { frameRate: fps });
    output.addAudioTrack(audioSource);
    await output.start();

    type Stream = { input: InputType | null; frames: AsyncGenerator<unknown> | null; image: ImageBitmap | null; size: { w: number; h: number } };
    const streams = new Map<string, Stream>();
    const frameCount = Math.round(duration * fps);
    // frames where each shot is visible (the same ones frameAt reports)
    const framesOf = new Map<string, number[]>();
    for (let f = 0; f < frameCount; f++) for (const layer of frameAt(snapshot, f / fps).layers) {
        const list = framesOf.get(layer.el.id) || [];
        list.push(f);
        framesOf.set(layer.el.id, list);
    }
    const open = async (el: MontageElement): Promise<Stream> => {
        const existing = streams.get(el.id);
        if (existing) return existing;
        const blob = await blobOf(el);
        let stream: Stream;
        if (el.type === "image") {
            const image = await createImageBitmap(blob);
            stream = { input: null, frames: null, image, size: { w: image.width, h: image.height } };
        } else {
            const input = new mb.Input({ source: new mb.BlobSource(blob), formats: mb.ALL_FORMATS });
            const track = await input.getPrimaryVideoTrack();
            if (!track) throw new Error(`«${el.label || el.name}” has no video`);
            const sink: CanvasSinkType = new mb.CanvasSink(track, { poolSize: 3 });
            const timestamps = (framesOf.get(el.id) || []).map((f) => Math.max(0, Math.min((el.sourceDuration || Infinity) - 0.001, (el.in || 0) + (f / fps - el.start))));
            stream = { input, frames: sink.canvasesAtTimestamps(timestamps) as AsyncGenerator<unknown>, image: null, size: { w: track.displayWidth, h: track.displayHeight } };
        }
        streams.set(el.id, stream);
        return stream;
    };
    const close = async (id: string) => {
        const stream = streams.get(id);
        if (!stream) return;
        streams.delete(id);
        try {
            await stream.frames?.return(undefined);
        } catch {
            /* nada */
        }
        stream.input?.dispose();
        stream.image?.close();
    };
    try {
        for (let f = 0; f < frameCount; f++) {
            if (signal?.aborted) throw new DOMException("Cancelado", "AbortError");
            const t = f / fps;
            const frame = frameAt(snapshot, t);
            ctx.globalAlpha = 1;
            ctx.fillStyle = "#000";
            ctx.fillRect(0, 0, width, height);
            const visible = new Set(frame.layers.map((l) => l.el.id));
            for (const id of [...streams.keys()]) if (!visible.has(id)) await close(id);
            for (const layer of frame.layers) {
                const stream = await open(layer.el);
                let source: CanvasImageSource | null = stream.image;
                if (stream.frames) {
                    const next = (await stream.frames.next()) as IteratorResult<{ canvas: CanvasImageSource } | null>;
                    source = next.done || !next.value ? null : next.value.canvas;
                }
                if (!source) continue;
                const r = drawRect(stream.size.w, stream.size.h, width, height, fit, layer.scale);
                ctx.globalAlpha = layer.alpha;
                ctx.drawImage(source, r.x, r.y, r.w, r.h);
            }
            ctx.globalAlpha = 1;
            if (frame.black > 0) {
                ctx.fillStyle = `rgba(0,0,0,${frame.black})`;
                ctx.fillRect(0, 0, width, height);
            }
            if (frame.white > 0) {
                ctx.fillStyle = `rgba(255,255,255,${frame.white})`;
                ctx.fillRect(0, 0, width, height);
            }
            await videoSource.add(t, 1 / fps);
            if (f % 12 === 0) onProgress?.({ stage: "video", ratio: f / frameCount });
        }
        for (const id of [...streams.keys()]) await close(id);
        await audioSource.add(mixed);
        videoSource.close();
        audioSource.close();
        await output.finalize();
    } catch (error) {
        for (const id of [...streams.keys()]) await close(id);
        try {
            await output.cancel();
        } catch {
            /* nada */
        }
        throw error;
    }
    const buffer = (output.target as InstanceType<typeof mb.BufferTarget>).buffer;
    if (!buffer) throw new Error("The export finished with no data");
    onProgress?.({ stage: "saving", ratio: 1 });
    const safeName = (project.name || "Montaje").replace(/[\\/:*?"<>|]+/g, "-").trim() || "Montaje";
    const fileName = `${safeName}.mp4`;
    const response = await fetch("/save-export", {
        method: "POST",
        headers: { "x-folder": "Timeline", "x-file-name": encodeURIComponent(fileName), "Content-Type": "video/mp4" },
        body: new Blob([buffer], { type: "video/mp4" }),
    });
    const saved = (await response.json().catch(() => ({}))) as { path?: string; ok?: boolean; error?: string };
    if (!response.ok || saved.ok === false) throw new Error(saved.error || `Could not save the MP4 (HTTP ${response.status})`);
    return { path: saved.path, bytes: buffer.byteLength, fileName };
}
