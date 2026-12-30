// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Motion (1.9.123+): three modes on a reference video.
// - Swap character (1.9.127, default): the video is kept and the protagonist gets the face from the photo.
//   seedance-2.5 in edit mode (`omni_reference_task_type: "edit"`); if unavailable, kling-v3-omni / kling-video-o1 or wan2.7-videoedit.
//   1.9.129: only a square crop of the face is sent and, with “Original sound”, if it arrives silent the video's audio is put back.
// - Animate photo (Kling motion control): animates the PHOTO with the video's gesture; if kling-v3 returns HTTP 400 it retries once with kling-v2-6.
// - Swap objects: people, products or clothing inside the video (photos referenced as <<<image_n>>>).
// The chosen segment (1.9.132) is trimmed in the browser and that clip is sent; the take stores the trim (Deliver in Pro repeats the same).
import { nanoid } from "nanoid";

import i18n from "@/i18n";
import { buildGenerationConfig } from "@/lib/canvas/canvas-generation-helpers";
import { imageMetadata, videoMetadata } from "@/lib/canvas/canvas-node-factory";
import { cutVideoBlob, muxAudioIntoVideo } from "@/lib/media/trim-video";
import { hasAudioTrack } from "@/lib/media/voice-mux";
import { estimateVideoCost } from "@/lib/models/pricing";
import { uploadUgcImage } from "@/lib/ugc-avatar/run-ugc";
import { requestVideoGeneration, storeGeneratedVideo, type VideoGenerationResult } from "@/services/api/video";
import { collectMediaStorageKeys, deleteStoredMedia, getMediaBlob, resolveMediaUrl, uploadMediaFile } from "@/services/file-storage";
import { deleteStoredImages, resolveImageUrl } from "@/services/image-storage";
import { useAssetStore } from "@/stores/use-asset-store";
import { useCanvasStore } from "@/stores/canvas/use-canvas-store";
import { modelOptionName, selectableModelsByCapability, useConfigStore } from "@/stores/use-config-store";
import { useGenerationStatsStore } from "@/stores/use-generation-stats-store";
import { useMotionStore, type MotionCrop, type MotionDraft, type MotionImage, type MotionImageKind, type MotionMode, type MotionTake, type MotionVideo } from "@/stores/use-motion-store";
import { useUgcAvatarStore } from "@/stores/use-ugc-avatar-store";
import { CanvasNodeType, type CanvasConnection, type CanvasNodeData } from "@/types/canvas";
import type { ReferenceImage } from "@/types/image";
import type { ReferenceVideo } from "@/types/media";

/** Models per mode, in order of preference. */
const MOTION_MODELS: Record<MotionMode, string[]> = {
    replace: ["seedance-2.5", "kling-v3-omni", "kling-video-o1", "wan2.7-videoedit"],
    motion: ["kling-v3-motion-control", "kling-v2-6-motion-control"],
    swap: ["kling-v3-omni", "kling-video-o1", "wan2.7-videoedit"],
};

/** Accepted video duration: Animate photo 3–10 s (as in the photo) / 3–30 s (as in the video); seedance-2.5 4–30 s; the rest 2/3–10 s. */
export function motionDurationLimits(draft: Pick<MotionDraft, "mode" | "orientation" | "model">): { min: number; max: number } {
    if (draft.mode === "motion") return { min: 3, max: draft.orientation === "image" ? 10 : 30 };
    if (draft.mode === "replace" && isSeedance25(draft.model)) return { min: 4, max: 30 };
    return { min: /wan2\.7-videoedit/i.test(draft.model || "") ? 2 : 3, max: 10 };
}

export const isSeedance25 = (model: string | null | undefined) => /seedance-2\.5/i.test(modelOptionName(model || ""));

/** Minimum video pixels for seedance-2.5. */
export const SEEDANCE_MIN_PIXELS = 409600;
/** Editing with seedance-2.5 costs more than the per-second table (calibrated in the real test, 1.9.127). */
const EDIT_COST_FACTOR = 1.75;

export function availableMotionModels(mode: MotionMode): string[] {
    const models = selectableModelsByCapability(useConfigStore.getState().config, "video");
    const found: string[] = [];
    for (const name of MOTION_MODELS[mode]) {
        const match = models.find((value) => modelOptionName(value).toLowerCase() === name);
        if (match) found.push(match);
    }
    return found;
}

export function resolveMotionModel(draft: Pick<MotionDraft, "mode" | "model">): string | null {
    const models = availableMotionModels(draft.mode);
    return (draft.model && models.includes(draft.model) ? draft.model : models[0]) || null;
}

/** Segment to be sent: from, duration (within the mode's limits), total and whether it is the whole video. */
export function motionRange(draft: Pick<MotionDraft, "mode" | "orientation" | "model" | "video" | "range">): { start: number; length: number; total: number; full: boolean } {
    const total = (draft.video?.durationMs || 0) / 1000;
    const { min, max } = motionDurationLimits({ ...draft, model: draft.model || null });
    const start = Math.max(0, Math.min(draft.range?.start ?? 0, Math.max(0, total - min)));
    const remaining = Math.max(0, total - start);
    const length = Math.max(Math.min(min, remaining), Math.min(max, remaining, draft.range?.duration ?? max));
    return { start, length, total, full: start < 0.05 && length >= total - 0.05 };
}

export function motionSeconds(draft: MotionDraft): number {
    return motionRange({ ...draft, model: resolveMotionModel(draft) }).length;
}

/** Estimated cost with the chosen duration (media gateway price table). */
export function estimateMotionCost(draft: MotionDraft) {
    const model = resolveMotionModel(draft);
    if (!model || !draft.video) return null;
    const seconds = Math.max(1, Math.ceil(motionSeconds(draft)));
    const name = modelOptionName(model);
    if (draft.mode === "motion") return estimateVideoCost({ model: name, seconds, vquality: draft.quality === "pro" ? "pro" : undefined, referenceVideo: true });
    if (draft.mode === "replace" && isSeedance25(model)) {
        const cost = estimateVideoCost({ model: name, seconds, vquality: draft.quality === "pro" ? "1080" : "720", referenceVideo: true, audio: true });
        return cost ? { ...cost, credits: cost.credits * EDIT_COST_FACTOR, usd: cost.usd * EDIT_COST_FACTOR, exact: false } : null;
    }
    return estimateVideoCost({ model: name, seconds, vquality: draft.quality === "pro" ? "1080" : "720", referenceVideo: true, audio: draft.keepSound });
}

export async function uploadMotionImage(file: File, name: string | undefined, kind: MotionImageKind): Promise<MotionImage> {
    return { ...(await uploadUgcImage(file, name)), kind };
}

export async function uploadMotionVideo(file: File): Promise<MotionVideo> {
    const uploaded = await uploadMediaFile(file, "video");
    return {
        id: nanoid(),
        storageKey: uploaded.storageKey,
        url: uploaded.url,
        name: file.name || "video.mp4",
        mimeType: uploaded.mimeType || file.type || "video/mp4",
        bytes: uploaded.bytes,
        durationMs: uploaded.durationMs || 0,
        width: uploaded.width,
        height: uploaded.height,
    };
}

/** After reload: regenerates the blob URLs of the draft and the takes. */
export async function hydrateMotionMedia() {
    const { draft, takes } = useMotionStore.getState();
    const video = draft.video ? { ...draft.video, url: await resolveMediaUrl(draft.video.storageKey, draft.video.url) } : null;
    const images = await Promise.all(draft.images.map(async (image) => ({ ...image, url: await resolveImageUrl(image.storageKey, image.url) })));
    const hydratedTakes = await Promise.all(
        takes.map(async (take) => ({
            ...take,
            media: take.media ? { ...take.media, url: await resolveMediaUrl(take.media.storageKey, take.media.url) } : undefined,
            videoThumb: take.videoThumb ? { ...take.videoThumb, url: await resolveMediaUrl(take.videoThumb.storageKey, take.videoThumb.url) } : undefined,
            imageThumbs: await Promise.all(take.imageThumbs.map(async (thumb) => ({ ...thumb, url: await resolveImageUrl(thumb.storageKey, thumb.url) }))),
        })),
    );
    const latest = useMotionStore.getState();
    useMotionStore.setState({
        draft: { ...latest.draft, video: latest.draft.video?.id === video?.id ? video : latest.draft.video, images: latest.draft.images.map((image) => images.find((item) => item.id === image.id) || image) },
        takes: latest.takes.map((take) => hydratedTakes.find((item) => item.id === take.id) || take),
    });
}

const controllers = new Map<string, AbortController>();

export type MotionIssue = { level: "block" | "warn"; key: string; params?: Record<string, string | number> };

/** Pre-check: what is missing (blocks) or will be trimmed (warning). */
export function motionPreflight(draft: MotionDraft): MotionIssue[] {
    const issues: MotionIssue[] = [];
    const model = resolveMotionModel(draft);
    if (!model) issues.push({ level: "block", key: draft.mode === "motion" ? "noMotionModel" : draft.mode === "replace" ? "noReplaceModel" : "noSwapModel" });
    if (!draft.video) issues.push({ level: "block", key: "needVideo" });
    else {
        const { min, max } = motionDurationLimits({ ...draft, model });
        const seconds = draft.video.durationMs / 1000;
        if (seconds && seconds < min) issues.push({ level: "block", key: "videoTooShort", params: { seconds: seconds.toFixed(1), min } });
        else if (seconds > max + 0.05 && !draft.range) issues.push({ level: "warn", key: "videoTrimmed", params: { seconds: Math.round(seconds), max } });
        if (draft.video.bytes > 1e8) issues.push({ level: "block", key: "videoTooBig" });
        if (draft.mode === "replace" && isSeedance25(model) && draft.video.width && draft.video.height && draft.video.width * draft.video.height < SEEDANCE_MIN_PIXELS)
            issues.push({ level: "block", key: "videoTooSmall", params: { size: `${draft.video.width}×${draft.video.height}` } });
    }
    if (!draft.images.length) issues.push({ level: "block", key: draft.mode === "motion" ? "needCharacter" : draft.mode === "replace" ? "needFace" : "needSwapImage" });
    if (draft.mode === "swap" && !draft.swapTarget.trim()) issues.push({ level: "block", key: "needSwapTarget" });
    return issues;
}

export function buildMotionPrompt(draft: MotionDraft): string {
    const extra = draft.promptOn ? draft.prompt.trim() : "";
    if (draft.mode === "motion") {
        const base = "Same face as the image. Copy only the gesture from the video. Without changing identity.";
        return extra ? `${base} ${extra}` : base;
    }
    if (draft.mode === "replace") return buildReplacePrompt({ images: draft.images, model: resolveMotionModel(draft) }, extra);
    const refs = draft.images.map((image, index) => `Image ${index + 1} = ${image.kind === "product" ? "product" : image.kind === "outfit" ? "clothing" : "character"}`).join("; ");
    return [
        `${draft.swapTarget.trim()}.`,
        `References: ${refs}. Use them as the exact look (same face, shape, colors, logos and details).`,
        "Keep the original motion, camera, framing, timing, lighting and background exactly; change only what is described.",
        extra,
    ]
        .filter(Boolean)
        .join(" ");
}

/** Automatic crop: top and centered, side 0.7 × width, y = 3%. */
export const DEFAULT_FACE_CROP: MotionCrop = { size: 0.7, y: 0.03 };

/** Crop square in pixels. */
export function faceCropRect(width: number, height: number, crop: MotionCrop = DEFAULT_FACE_CROP): { x: number; y: number; side: number } {
    const side = Math.max(16, Math.min(width, height, Math.round(crop.size * width)));
    const x = Math.round(Math.min(width - side, Math.max(0, (crop.x ?? (1 - side / width) / 2) * width)));
    const y = Math.round(Math.min(height - side, Math.max(0, crop.y * height)));
    return { x, y, side };
}

/** Face crop as JPEG (768–1024 px per side). */
async function cropFaceDataUrl(image: MotionImage): Promise<string> {
    const url = await resolveImageUrl(image.storageKey, image.url);
    const bitmap = await createImageBitmap(await (await fetch(url)).blob());
    try {
        const { x, y, side } = faceCropRect(bitmap.width, bitmap.height, image.crop);
        const size = Math.min(1024, Math.max(768, side));
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext("2d")!;
        context.imageSmoothingQuality = "high";
        context.drawImage(bitmap, x, y, side, side, 0, 0, size, size);
        return canvas.toDataURL("image/jpeg", 0.92);
    } finally {
        bitmap.close();
    }
}

/** “Original sound”: if the result arrives mute, the track of the SAME input video is put back on it (video without re-encoding + AAC). */
async function restoreOriginalSound(result: VideoGenerationResult, video: MotionVideo): Promise<VideoGenerationResult> {
    try {
        const blob = result.blob || (result.url ? await (await fetch(result.url)).blob() : null);
        if (!blob || (await hasAudioTrack(blob))) return result;
        const original = await getMediaBlob(video.storageKey);
        if (!original) return result;
        const muxed = await muxAudioIntoVideo(blob, original);
        return muxed.muxed ? { ...result, blob: muxed.blob } : result;
    } catch {
        return result;
    }
}

/**
 * “Change character” prompt. With seedance-2.5 it must say “Edit the video…” (the service reclassifies the task by the text);
 * only the face changes: cap, clothes and accessories of the video are kept; the photo is only a face reference.
 */
export function buildReplacePrompt(input: { images: MotionImage[]; model: string | null }, extra = ""): string {
    const count = Math.max(1, Math.min(3, input.images.length));
    if (isSeedance25(input.model)) {
        const refs = Array.from({ length: count }, (_, index) => `@图片${index + 1}`).join(", ");
        return [
            `Edit the video: replace only the face of the main character in @视频1 with the face of the person in ${refs}.`,
            `Same facial features, face shape, eyes, nose, mouth, skin tone, facial hair and age as ${refs}.`,
            "Keep everything else exactly as in @视频1: the main character's hat or cap, clothing, accessories, body, actions, gestures, expressions and lip movements, the other people, the objects, the text on screen, the background, the camera, the framing, the cuts between shots, the lighting and the timing.",
            `If the main character wears a hat or cap, keep it; otherwise use the hair of ${refs}. ${count > 1 ? "Those photos are" : "That photo is"} only a face reference: never copy clothes, a shirt, a tie, accessories or a background from ${count > 1 ? "them" : "it"}.`,
            "If the main character appears in several shots, replace the face in every shot.",
            extra,
        ]
            .filter(Boolean)
            .join(" ");
    }
    return [
        `Replace the face and head of the main character in the video with the person in ${Array.from({ length: count }, (_, index) => `Image ${index + 1}`).join(", ")}: same facial features, hairstyle, facial hair, skin tone and age.`,
        "Keep the main character's clothing, body, actions, gestures and expressions, the other people, the objects, the background, the camera, the framing and the timing exactly as in the original video.",
        extra,
    ]
        .filter(Boolean)
        .join(" ");
}

type RunOverrides = Partial<MotionDraft> & { deliveredFrom?: string };

/** Launches a take with the current recipe (or with `overrides`); returns its id or null if the pre-check blocks or it was cancelled. */
export async function runMotion(overrides?: RunOverrides): Promise<string | null> {
    const state = useMotionStore.getState();
    const draft = overrides ? { ...state.draft, ...overrides } : state.draft;
    if (motionPreflight(draft).some((issue) => issue.level === "block")) return null;
    let model = resolveMotionModel(draft)!;
    let video = draft.video!;
    const prompt = buildMotionPrompt(draft);
    const estimate = estimateMotionCost(draft);
    const takeId = nanoid();
    const take: MotionTake = {
        id: takeId,
        mode: draft.mode,
        createdAt: Date.now(),
        stage: "running",
        model,
        prompt,
        orientation: draft.orientation,
        quality: draft.quality,
        videoThumb: { storageKey: video.storageKey, url: video.url, name: video.name, durationMs: video.durationMs },
        imageThumbs: draft.images.map((image) => ({ storageKey: image.storageKey, url: image.url })),
        estimatedCredits: estimate?.credits,
        inputs: { video, images: draft.images, keepSound: draft.keepSound, swapTarget: draft.swapTarget, promptOn: draft.promptOn, prompt: draft.prompt },
        deliveredFrom: overrides?.deliveredFrom,
    };
    state.addTake(take);
    const controller = new AbortController();
    controllers.set(takeId, controller);
    const patch = (value: Partial<MotionTake>) => useMotionStore.getState().patchTake(takeId, value);
    const startedAt = Date.now();
    try {
        // Chosen segment: trimmed in the browser and that clip is sent (the take stores the trim).
        const range = motionRange({ ...draft, model });
        if (!range.full) {
            const source = await getMediaBlob(video.storageKey);
            if (!source) throw new Error(i18n.t("motion.range.noSource"));
            const cut = await cutVideoBlob(source, range.start, range.start + range.length);
            const base = (video.name || "video").replace(/\.[a-z0-9]+$/i, "");
            video = await uploadMotionVideo(new File([cut], `${base}-${range.start.toFixed(1)}-${(range.start + range.length).toFixed(1)}s.mp4`, { type: "video/mp4" }));
            patch({ videoThumb: { storageKey: video.storageKey, url: video.url, name: video.name, durationMs: video.durationMs }, inputs: { ...take.inputs!, video } });
        }
        const localConfig = { ...useConfigStore.getState().config, channelMode: "local" as const };
        const config = {
            ...buildGenerationConfig(localConfig, undefined, "video"),
            model,
            size: "auto",
            vquality: draft.quality === "pro" ? "1080" : "720",
            videoGenerateAudio: draft.keepSound ? "true" : "false",
            videoMotion: { orientation: draft.orientation, mode: draft.quality, swap: draft.mode !== "motion", replace: draft.mode === "replace" },
        };
        // In “Change character” only the cropped face is sent.
        const references: ReferenceImage[] = await Promise.all(
            draft.images.map(async (image) =>
                draft.mode === "replace"
                    ? { id: image.id, name: `${image.id}-cara.jpg`, type: "image/jpeg", dataUrl: await cropFaceDataUrl(image) }
                    : { id: image.id, name: image.name || `${image.id}.jpg`, type: image.mimeType || "image/jpeg", dataUrl: image.url, storageKey: image.storageKey, width: image.width, height: image.height, bytes: image.bytes },
            ),
        );
        const videos: ReferenceVideo[] = [{ id: video.id, name: video.name, type: video.mimeType, url: video.url, storageKey: video.storageKey, bytes: video.bytes, width: video.width, height: video.height, durationMs: video.durationMs }];
        let result: VideoGenerationResult;
        try {
            result = await requestVideoGeneration(config, prompt, references, { signal: controller.signal, videos });
        } catch (error) {
            // kling-v3-motion-control with HTTP 400 → one retry with kling-v2-6-motion-control (the take indicates it).
            const message = error instanceof Error ? error.message : String(error);
            const fallback = availableMotionModels("motion").find((value) => modelOptionName(value).toLowerCase() === "kling-v2-6-motion-control");
            if (controller.signal.aborted || draft.mode !== "motion" || !/HTTP 400/.test(message) || modelOptionName(model).toLowerCase() !== "kling-v3-motion-control" || !fallback) throw error;
            patch({ model: fallback, fallbackFrom: model });
            model = fallback;
            result = await requestVideoGeneration({ ...config, model: fallback }, prompt, references, { signal: controller.signal, videos });
        }
        if (draft.mode === "replace" && draft.keepSound && isSeedance25(model)) result = await restoreOriginalSound(result, video);
        const stored = await storeGeneratedVideo(result);
        useGenerationStatsStore.getState().recordDuration("video", model, Date.now() - startedAt);
        if (typeof stored.credits === "number") useGenerationStatsStore.getState().recordSpend("motion", stored.credits);
        patch({
            stage: "done",
            finishedAt: Date.now(),
            credits: stored.credits,
            media: { storageKey: stored.storageKey, url: stored.url, mimeType: stored.mimeType || "video/mp4", bytes: stored.bytes, durationMs: stored.durationMs, width: stored.width, height: stored.height },
        });
    } catch (error) {
        if (controller.signal.aborted) {
            useMotionStore.getState().removeTake(takeId);
            return null;
        }
        patch({ stage: "error", finishedAt: Date.now(), error: error instanceof Error ? error.message : String(error) });
    } finally {
        controllers.delete(takeId);
    }
    return takeId;
}

export function cancelMotion(takeId: string) {
    controllers.get(takeId)?.abort();
}

/** “Use settings”: the recipe goes back to that of that take. */
export function applyTakeSettings(take: MotionTake) {
    useMotionStore.getState().setDraft({
        mode: take.mode,
        orientation: take.orientation,
        quality: take.quality,
        model: take.model,
        ...(take.inputs ? { video: take.inputs.video, images: take.inputs.images, keepSound: take.inputs.keepSound, swapTarget: take.inputs.swapTarget, promptOn: take.inputs.promptOn, prompt: take.inputs.prompt } : {}),
    });
}

/** “Deliver in Pro”: repeats the same body (same crop) with pro quality. */
export async function deliverInPro(take: MotionTake): Promise<string | null> {
    if (!take.inputs) return null;
    const inputs = take.inputs;
    const hydrated = {
        ...inputs,
        video: { ...inputs.video, url: await resolveMediaUrl(inputs.video.storageKey, inputs.video.url) },
        images: await Promise.all(inputs.images.map(async (image) => ({ ...image, url: await resolveImageUrl(image.storageKey, image.url) }))),
    };
    return runMotion({ ...hydrated, mode: take.mode, orientation: take.orientation, quality: "pro", model: take.model, deliveredFrom: take.id });
}

/** “UGC still”: the chosen frame of each Avatar UGC video. */
export async function ugcStills(): Promise<MotionImage[]> {
    const ugc = useUgcAvatarStore.getState();
    const stills: MotionImage[] = [];
    for (const id of ugc.order) {
        const project = ugc.projects[id];
        const frame = project?.job.keyframes.candidates.find((item) => item.id === project.job.chosenId);
        if (!frame) continue;
        stills.push({ id: frame.id, storageKey: frame.storageKey, url: await resolveImageUrl(frame.storageKey, frame.url), name: frame.name, mimeType: frame.mimeType, width: frame.width, height: frame.height, bytes: frame.bytes, kind: "character" });
    }
    return stills;
}

/** Frees the files (IndexedDB) that nothing uses anymore: not another take/session, nor Avatar UGC, nor a canvas, nor My resources. */
async function releaseUnusedFiles(removed: unknown) {
    const keys = collectMediaStorageKeys(removed);
    if (!keys.size) return;
    const motion = useMotionStore.getState();
    const used = collectMediaStorageKeys({
        motion: { draft: motion.draft, takes: motion.takes, sessions: motion.sessions },
        ugc: useUgcAvatarStore.getState().projects,
        canvas: useCanvasStore.getState().projects,
        assets: useAssetStore.getState().assets,
    });
    const unused = [...keys].filter((key) => !used.has(key));
    await Promise.all([deleteStoredImages(unused.filter((key) => key.startsWith("image:"))), deleteStoredMedia(unused.filter((key) => !key.startsWith("image:")))]);
}

export async function deleteMotionTake(takeId: string) {
    const take = useMotionStore.getState().takes.find((item) => item.id === takeId);
    if (!take) return;
    controllers.get(takeId)?.abort();
    useMotionStore.getState().removeTake(takeId);
    await releaseUnusedFiles(take);
}

export async function deleteMotionSession(sessionId: string) {
    const session = useMotionStore.getState().sessions.find((item) => item.id === sessionId);
    useMotionStore
        .getState()
        .takes.filter((take) => take.sessionId === sessionId)
        .forEach((take) => controllers.get(take.id)?.abort());
    const removed = useMotionStore.getState().removeSession(sessionId);
    await releaseUnusedFiles({ session, removed });
}

export async function openMotionSession(sessionId: string) {
    useMotionStore.getState().openSession(sessionId);
    await hydrateMotionMedia();
}

/** Name of a session in History: the video name or the date. */
export function sessionLabel(draft: MotionDraft, createdAt: number): string {
    return draft.video?.name?.replace(/\.[a-z0-9]+$/i, "") || new Date(createdAt).toLocaleString();
}

/** “Open in canvas”: new canvas with the result connected to the video and the photos (reuses the files). */
export function openTakeInCanvas(take: MotionTake): string | null {
    if (!take.media) return null;
    const canvasStore = useCanvasStore.getState();
    const title = `${i18n.t(`motion.modes.${take.mode}`)} · ${new Date(take.createdAt).toLocaleString()}`;
    const canvasId = canvasStore.createProject(title);
    const nodes: CanvasNodeData[] = [];
    const connections: CanvasConnection[] = [];
    const resultId = nanoid();
    let y = 0;
    if (take.videoThumb) {
        const id = nanoid();
        nodes.push({
            id,
            type: CanvasNodeType.Video,
            title: take.videoThumb.name,
            position: { x: 0, y },
            width: 320,
            height: 200,
            metadata: { ...videoMetadata({ url: take.videoThumb.url, storageKey: take.videoThumb.storageKey, bytes: 0, mimeType: "video/mp4", durationMs: take.videoThumb.durationMs } as Parameters<typeof videoMetadata>[0]) },
        });
        connections.push({ id: nanoid(), fromNodeId: id, toNodeId: resultId });
        y += 240;
    }
    take.imageThumbs.forEach((thumb, index) => {
        const id = nanoid();
        nodes.push({
            id,
            type: CanvasNodeType.Image,
            title: `${i18n.t("motion.canvasRef")} ${index + 1}`,
            position: { x: 0, y },
            width: 200,
            height: 260,
            metadata: { ...imageMetadata({ url: thumb.url, storageKey: thumb.storageKey, width: 0, height: 0, bytes: 0, mimeType: "image/jpeg" }), referenceRole: take.mode !== "swap" ? "character" : undefined },
        });
        connections.push({ id: nanoid(), fromNodeId: id, toNodeId: resultId });
        y += 290;
    });
    const width = take.media.width && take.media.height ? Math.round((360 * take.media.width) / take.media.height) : 360;
    nodes.push({
        id: resultId,
        type: CanvasNodeType.Video,
        title,
        position: { x: 420, y: 0 },
        width: Math.min(640, Math.max(200, width)),
        height: 360,
        metadata: {
            ...videoMetadata({ url: take.media.url, storageKey: take.media.storageKey, bytes: take.media.bytes, mimeType: take.media.mimeType, durationMs: take.media.durationMs, width: take.media.width, height: take.media.height, credits: take.credits } as Parameters<typeof videoMetadata>[0]),
            prompt: take.prompt,
            model: take.model,
        },
    });
    canvasStore.updateProject(canvasId, { nodes, connections });
    return canvasId;
}
