// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Pre-generation check: compares what is connected to the node with the model card and produces warnings.
//  · "auto": Utopia fixes it on send (video trimming, photo upscaling, extra references…)
//  · "warn": it may work but the result won't be as expected (format ignored, duration adjusted…)
//  · "block": it cannot be sent as is (unsupported reference, missing video…)
import { supportsReferenceRole, type ModelCapabilities } from "./model-capabilities";

export type PreflightLevel = "auto" | "warn" | "block";
export type PreflightIssue = { level: PreflightLevel; code: string; params?: Record<string, string | number> };

export type PreflightImage = { name: string; width?: number; height?: number; bytes?: number; mimeType?: string; role?: string; subject?: string };
export type PreflightVideo = { name: string; durationMs?: number; bytes?: number; mimeType?: string };
export type PreflightAudio = { name: string; durationMs?: number };

export type PreflightInput = {
    kind: "image" | "video";
    caps: ModelCapabilities | null;
    images: PreflightImage[];
    videos: PreflightVideo[];
    audios: PreflightAudio[];
    seconds?: number;
    resolution?: string;
    size?: string;
    count?: number;
    background?: string;
};

const MAX_REF_VIDEO_SECONDS = 10;

export function runPreflight(input: PreflightInput): PreflightIssue[] {
    const { caps, images, videos, audios } = input;
    const issues: PreflightIssue[] = [];
    if (!caps) return issues;

    // ── Video references ──
    if (videos.length && !caps.video) {
        issues.push({ level: "block", code: "noVideoInput", params: { model: caps.id } });
    } else if (videos.length && caps.video) {
        const max = caps.video.max ?? 1;
        if (videos.length > max) issues.push({ level: "auto", code: "extraVideos", params: { max, count: videos.length } });
        const limit = caps.video.maxSeconds ?? MAX_REF_VIDEO_SECONDS;
        const min = caps.video.minSeconds ?? 0;
        videos.slice(0, max).forEach((video) => {
            const seconds = (video.durationMs || 0) / 1000;
            if (seconds > limit + 0.05) issues.push({ level: "auto", code: "videoTrim", params: { name: video.name, seconds: Math.round(seconds), max: limit } });
            else if (seconds && seconds < min) issues.push({ level: "block", code: "videoTooShort", params: { name: video.name, seconds: seconds.toFixed(1), min } });
            if (caps.video?.maxMB && video.bytes && video.bytes > caps.video.maxMB * 1e6) issues.push({ level: "block", code: "videoTooBig", params: { name: video.name, maxMB: caps.video.maxMB } });
        });
        if (caps.notes.includes("durationFollowsVideo")) issues.push({ level: "warn", code: "durationFollowsVideo" });
        if (caps.notes.includes("aspectFollowsVideo") && input.size && input.size !== "auto") issues.push({ level: "warn", code: "aspectFollowsVideo" });
    } else if (!videos.length && caps.family === "wanEdit") {
        issues.push({ level: "block", code: "videoRequired", params: { model: caps.id } });
    }

    // ── Referencias de audio ──
    if (audios.length && !caps.audio) issues.push({ level: "block", code: "noAudioInput", params: { model: caps.id } });

    // ── Image references ──
    if (images.length && !caps.image) {
        issues.push({ level: "block", code: "noImageInput", params: { model: caps.id } });
    } else if (images.length && caps.image) {
        const max = caps.image.max;
        if (max && images.length > max) issues.push({ level: "auto", code: "extraImages", params: { max, count: images.length } });
        const used = max ? images.slice(0, max) : images;
        const minPx = caps.image.minPx;
        const maxPx = caps.image.maxPx;
        used.forEach((image) => {
            const w = image.width || 0;
            const h = image.height || 0;
            if (minPx && w && h && Math.min(w, h) < minPx) issues.push({ level: "auto", code: "imageUpscale", params: { name: image.name, w, h, minPx } });
            if (maxPx && w && h && Math.max(w, h) > maxPx) issues.push({ level: "auto", code: "imageDownscale", params: { name: image.name, w, h, maxPx } });
            if (caps.image?.maxMB && image.bytes && image.bytes > caps.image.maxMB * 1e6) issues.push({ level: "auto", code: "imageRecompress", params: { name: image.name, maxMB: caps.image.maxMB } });
            const format = (image.mimeType || "").split("/").pop()?.toLowerCase().replace("jpeg", "jpg");
            // We only warn about formats that usually cause problems (WebP/GIF/AVIF/BMP) when the model does not list them
            if (caps.image?.formats.length && format && ["webp", "gif", "avif", "bmp", "tiff"].includes(format) && !caps.image.formats.map((f) => f.toLowerCase().replace("jpeg", "jpg")).includes(format)) {
                issues.push({ level: "auto", code: "imageConvert", params: { name: image.name, format: format.toUpperCase() } });
            }
        });
        // Explicit roles (continuity): the model must support them; otherwise they are not sent silently → block with suggestion
        const roles = Array.from(new Set(images.map((image) => image.role).filter((role): role is string => Boolean(role))));
        for (const role of roles) {
            const support = supportsReferenceRole(caps, role);
            if (support === false) issues.push({ level: "block", code: "roleUnsupported", params: { role, model: caps.id } });
            else if (support === null) issues.push({ level: "warn", code: "roleUnknown", params: { role, model: caps.id } });
        }
        if (roles.includes("last_frame") && !roles.includes("first_frame")) issues.push({ level: "block", code: "lastWithoutFirst" });
        // Kling v3: element_list requires 2–4 photos per character; with a single photo the subject cannot be locked
        if ((caps.family === "kling" || caps.family === "klingOmni") && roles.includes("character")) {
            const perSubject = new Map<string, number>();
            images.filter((image) => image.role === "character").forEach((image) => perSubject.set(image.subject || image.name, (perSubject.get(image.subject || image.name) || 0) + 1));
            perSubject.forEach((count, subject) => { if (count < 2) issues.push({ level: "warn", code: "characterNeedsViews", params: { subject, model: caps.id } }); });
        }
        if (caps.notes.includes("firstFrontal") && images.length >= 2) issues.push({ level: "warn", code: "firstFrontal" });
        if (caps.notes.includes("aspectFollowsImage") && input.kind === "video" && input.size && input.size !== "auto" && !videos.length) issues.push({ level: "warn", code: "aspectFollowsImage" });
        if (caps.notes.includes("firstLastFrame") && images.length === 2) issues.push({ level: "warn", code: "firstLastFrame" });
    }

    // ── Requested duration ──
    if (input.kind === "video" && input.seconds && !videos.length) {
        if (caps.durations && caps.durations.length && !caps.durations.includes(input.seconds)) {
            const nearest = caps.durations.reduce((a, b) => (Math.abs(b - input.seconds!) < Math.abs(a - input.seconds!) ? b : a));
            issues.push({ level: "auto", code: "durationSnap", params: { seconds: input.seconds, nearest, options: caps.durations.map((d) => `${d} s`).join(" · ") } });
        } else if (caps.durationRange && (input.seconds < caps.durationRange.min || input.seconds > caps.durationRange.max)) {
            const clamped = Math.min(caps.durationRange.max, Math.max(caps.durationRange.min, input.seconds));
            issues.push({ level: "auto", code: "durationClamp", params: { seconds: input.seconds, nearest: clamped, min: caps.durationRange.min, max: caps.durationRange.max } });
        }
    }

    // ── Fondo transparente ──
    if (input.kind === "image" && input.background === "transparent") {
        if (caps.transparent === false) issues.push({ level: "block", code: "transparentUnsupported", params: { model: caps.id } });
        else if (caps.transparent !== true) issues.push({ level: "warn", code: "transparentUnknown", params: { model: caps.id } });
    }

    // Number of images: no longer warned here; the selector only offers the ones the model really supports (1.9.136)

    // 1.9.161 · Lax check: only blocks what is impossible (a video editor without video). The rest becomes a warning and is sent
    // anyway: the script removes what the model doesn't support and, if the provider rejects it, the error explains why.
    for (const issue of issues) if (issue.level === "block" && issue.code !== "videoRequired") issue.level = "warn";
    // Order: blocks first, then automatic, then warnings
    const order: Record<PreflightLevel, number> = { block: 0, auto: 1, warn: 2 };
    return issues.sort((a, b) => order[a.level] - order[b.level]);
}

export function preflightBlocks(issues: PreflightIssue[]) {
    return issues.some((issue) => issue.level === "block");
}
