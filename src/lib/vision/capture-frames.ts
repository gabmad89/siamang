// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Frames for visual analysis: downscales an image or extracts frames from a video (first frame and one middle frame) as JPEG.
const MAX_SIDE = 1280;

function drawScaled(source: CanvasImageSource, width: number, height: number, quality = 0.9) {
    const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas");
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", quality);
}

/** Image (URL/dataURL/blob URL) → JPEG ≤1280 px as a data URL. */
export async function captureImageFrame(src: string): Promise<string> {
    const image = new Image();
    image.crossOrigin = "anonymous";
    await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error("image-load"));
        image.src = src;
    });
    return drawScaled(image, image.naturalWidth, image.naturalHeight);
}

/** Video → frames at the given positions (fraction 0–1 of the duration) as JPEG data URLs. */
export async function captureVideoFrames(src: string, positions: number[] = [0, 0.45]): Promise<{ frames: string[]; durationMs: number }> {
    const video = document.createElement("video");
    video.crossOrigin = "anonymous";
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    await new Promise<void>((resolve, reject) => {
        video.onloadedmetadata = () => resolve();
        video.onerror = () => reject(new Error("video-load"));
        video.src = src;
    });
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const frames: string[] = [];
    for (const position of positions) {
        const time = Math.max(0, Math.min(duration ? duration - 0.05 : 0, duration * position));
        await new Promise<void>((resolve, reject) => {
            const timer = window.setTimeout(() => reject(new Error("video-seek")), 8000);
            video.onseeked = () => {
                window.clearTimeout(timer);
                resolve();
            };
            video.currentTime = time + (time === 0 ? 0.04 : 0);
        });
        frames.push(drawScaled(video, video.videoWidth, video.videoHeight));
    }
    video.removeAttribute("src");
    video.load();
    return { frames, durationMs: Math.round(duration * 1000) };
}

/** Small thumbnail (library cover) from a data URL. */
export async function makeCover(dataUrl: string, maxSide = 640): Promise<string> {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error("image-load"));
        image.src = dataUrl;
    });
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.82);
}
