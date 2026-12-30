// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// 1.9.168 · Assembler media: duration and size of a file, and composed assembly frames (shot
// thumbnails, project thumbnail and the frames the Director reviews).
import { drawRect, frameAt } from "./render";
import { mediaForElement } from "./model";
import { getMedia } from "./store";
import type { MontageElement, MontageProject, MontageSnapshot } from "./types";

export type MediaInfo = { duration?: number; width?: number; height?: number };

/** Duration (s) and size of a video/audio/image */
export async function probeMedia(blob: Blob, mime = blob.type): Promise<MediaInfo> {
    if (/^image\//.test(mime)) {
        try {
            const bitmap = await createImageBitmap(blob);
            const info = { width: bitmap.width, height: bitmap.height };
            bitmap.close();
            return info;
        } catch {
            return {};
        }
    }
    const mb = await import("mediabunny");
    const input = new mb.Input({ source: new mb.BlobSource(blob), formats: mb.ALL_FORMATS });
    try {
        const duration = await input.computeDuration();
        const video = await input.getPrimaryVideoTrack().catch(() => null);
        return { duration: Number.isFinite(duration) ? Math.round(duration * 1000) / 1000 : undefined, width: video?.displayWidth, height: video?.displayHeight };
    } catch {
        return {};
    } finally {
        input.dispose();
    }
}

const blobCache = new Map<string, Blob>();
/** File of an element (by key or by name) */
export async function blobForElement(project: MontageProject, el: Pick<MontageElement, "mediaKey" | "name">): Promise<Blob | null> {
    const media = mediaForElement(project.media || [], el);
    if (!media) return null;
    const cached = blobCache.get(media.key);
    if (cached) return cached;
    const record = await getMedia(media.key).catch(() => undefined);
    if (!record?.blob) return null;
    blobCache.set(media.key, record.blob);
    if (blobCache.size > 80) blobCache.delete(blobCache.keys().next().value as string);
    return record.blob;
}

/** Frame of a media at second `time` drawn on a `width` × `height` canvas */
async function mediaFrame(blob: Blob, mime: string, time: number): Promise<CanvasImageSource | null> {
    if (/^image\//.test(mime) || /^image\//.test(blob.type)) return createImageBitmap(blob).catch(() => null);
    const mb = await import("mediabunny");
    const input = new mb.Input({ source: new mb.BlobSource(blob), formats: mb.ALL_FORMATS });
    try {
        const track = await input.getPrimaryVideoTrack();
        if (!track) return null;
        const sink = new mb.CanvasSink(track, { poolSize: 1 });
        const wrapped = await sink.getCanvas(Math.max(0, time));
        if (!wrapped) return null;
        // copy: the mediabunny canvas is reused
        const copy = document.createElement("canvas");
        copy.width = wrapped.canvas.width;
        copy.height = wrapped.canvas.height;
        copy.getContext("2d")?.drawImage(wrapped.canvas as CanvasImageSource, 0, 0);
        return copy;
    } catch {
        return null;
    } finally {
        input.dispose();
    }
}

const sourceSize = (src: CanvasImageSource) => {
    const s = src as { width?: number; height?: number; videoWidth?: number; videoHeight?: number };
    return { w: s.videoWidth || s.width || 1, h: s.videoHeight || s.height || 1 };
};

/** Composed assembly frame (with crossfades, zoom and veils) at second `t`, as a JPEG data URL */
export async function renderMontageFrame(project: MontageProject, snapshot: MontageSnapshot, t: number, maxSide = 768): Promise<{ dataUrl: string; width: number; height: number }> {
    const { width: W, height: H } = snapshot.canvas;
    const k = Math.min(1, maxSide / Math.max(W, H));
    const width = Math.round(W * k);
    const height = Math.round(H * k);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, width, height);
    const frame = frameAt(snapshot, t);
    for (const layer of frame.layers) {
        const blob = await blobForElement(project, layer.el);
        if (!blob) continue;
        const src = await mediaFrame(blob, blob.type, layer.srcTime);
        if (!src) continue;
        const { w, h } = sourceSize(src);
        const r = drawRect(w, h, width, height, snapshot.fit || "contain", layer.scale);
        ctx.globalAlpha = layer.alpha;
        ctx.drawImage(src, r.x, r.y, r.w, r.h);
        ctx.globalAlpha = 1;
    }
    if (frame.black > 0) {
        ctx.fillStyle = `rgba(0,0,0,${frame.black})`;
        ctx.fillRect(0, 0, width, height);
    }
    if (frame.white > 0) {
        ctx.fillStyle = `rgba(255,255,255,${frame.white})`;
        ctx.fillRect(0, 0, width, height);
    }
    return { dataUrl: canvas.toDataURL("image/jpeg", 0.82), width, height };
}

const thumbCache = new Map<string, string>();
/** Thumbnail of a shot (its first visible frame), cached per media and entry */
export async function clipThumbnail(project: MontageProject, el: MontageElement, side = 240): Promise<string | null> {
    const media = mediaForElement(project.media || [], el);
    if (!media) return null;
    const key = `${media.key}@${Math.round((el.in || 0) * 10)}`;
    const cached = thumbCache.get(key);
    if (cached) return cached;
    const blob = await blobForElement(project, el);
    if (!blob) return null;
    const src = await mediaFrame(blob, media.type || blob.type, (el.in || 0) + 0.05);
    if (!src) return null;
    const { w, h } = sourceSize(src);
    const k = Math.min(1, side / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * k));
    canvas.height = Math.max(1, Math.round(h * k));
    canvas.getContext("2d")?.drawImage(src, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL("image/jpeg", 0.78);
    thumbCache.set(key, url);
    return url;
}
