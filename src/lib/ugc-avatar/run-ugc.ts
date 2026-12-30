// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// UGC Avatar: generations (1.9.91+). Photos are downscaled to ≤ 2048 px and go to the image store. Frames with
// gpt-image (requestEdit with all the references), voice with Fish TTS and video with native lip sync (frame as
// first_frame + the voice as audio) or, if the provider has seedance-2.5, “Spoken shot” (still + UGC reference clip,
// 480p test → 1080p delivery, 1.9.125; no clip from the frame, 1.9.135).
// Each generation carries its project id (`freshController(key, pid)`, `jobSetter(pid)`): you can switch video
// or page without mixing results. If the user isn't looking at that video, it notifies them when done with a notification that opens it.
// 1.9.99: no automatic canvas or Timeline; “Export to canvas” takes the selection to a specific canvas.
import { notification } from "antd";
import { nanoid } from "nanoid";

import i18n from "@/i18n";
import { buildGenerationConfig } from "@/lib/canvas/canvas-generation-helpers";
import { audioMetadata, imageMetadata, videoMetadata } from "@/lib/canvas/canvas-node-factory";
import { completeWithDirectorModel, completeWithFastModel } from "@/lib/director/enhance-prompt";
import { dubClipSeconds } from "@/lib/dubbing/dub-plan";
import { dubModels, isSafetyRejection } from "@/lib/dubbing/run-dub";
import { nativeLipSyncSeconds, pickNativeLipSyncModel } from "@/lib/models/native-lipsync";
import { estimateImageCost, estimateVideoCost } from "@/lib/models/pricing";
import {
    buildCastingPrompt,
    buildFramePrompt,
    buildIntonationRequest,
    buildProductShotPrompt,
    buildScenePrompt,
    buildScriptRequest,
    buildVideoPrompt,
    cleanScript,
    describeInvented,
    estimateUgcSpeechSeconds,
    fishUsesParentheses,
    sameSpokenText,
    stripFishTags,
    UGC_CASTING_COUNT,
    UGC_FRAME_COUNT,
    UGC_MAX_SECONDS,
    UGC_SCENE_COUNT,
    ugcVideoSize,
} from "@/lib/ugc-avatar/ugc-prompts";
import { requestAudioGeneration, storeGeneratedAudio } from "@/services/api/audio";
import { requestEdit, requestGeneration } from "@/services/api/image";
import { requestVideoGeneration, storeGeneratedVideo } from "@/services/api/video";
import { resolveMediaUrl, uploadMediaFile } from "@/services/file-storage";
import { resolveImageUrl, uploadImage } from "@/services/image-storage";
import { useCanvasStore } from "@/stores/canvas/use-canvas-store";
import { modelOptionName, selectableModelsByCapability, useConfigStore, type AiConfig } from "@/stores/use-config-store";
import { useGenerationStatsStore } from "@/stores/use-generation-stats-store";
import {
    activePersons,
    selectedVideoTake,
    selectedVoiceTake,
    useUgcAvatarStore,
    type UgcCandidates,
    type UgcDraft,
    type UgcImage,
    type UgcJob,
    type UgcKeyframe,
    type UgcMedia,
    type UgcRefClip,
    type UgcVideoTake,
    type UgcVoiceTake,
} from "@/stores/use-ugc-avatar-store";
import { CanvasNodeType, type CanvasConnection, type CanvasNodeData, type CanvasNodeMetadata } from "@/types/canvas";
import type { ReferenceImage } from "@/types/image";

const store = () => useUgcAvatarStore.getState();
const controllers = new Map<string, AbortController>();
const currentProjectId = () => store().currentId;
const projectById = (projectId: string) => store().projects[projectId];
const draftOf = (projectId: string) => projectById(projectId)?.draft;
const jobOf = (projectId: string) => projectById(projectId)?.job;
/** Writes to the job of THAT project (even if the user has switched videos). */
const jobSetter = (projectId: string) => (patch: Partial<UgcJob> | ((job: UgcJob) => Partial<UgcJob>)) => store().setJob(patch, projectId);

/** New controller for a generation (cancels the previous one with the same key in that project). */
function freshController(key: string, projectId: string): AbortController {
    controllers.get(`${projectId}:${key}`)?.abort();
    const controller = new AbortController();
    controllers.set(`${projectId}:${key}`, controller);
    return controller;
}

export function cancelUgc(key: string, projectId = currentProjectId()) {
    controllers.get(`${projectId}:${key}`)?.abort();
    controllers.delete(`${projectId}:${key}`);
}

type NotifyKind = "casting" | "scenes" | "frames" | "video";

/** Notification on completion if the user isn't watching that video; clicking it opens it. */
function notifyDone(projectId: string, kind: NotifyKind, ok: boolean) {
    if (window.location.pathname.startsWith("/ugc") && currentProjectId() === projectId && document.visibilityState === "visible") return;
    const title = draftOf(projectId)?.title?.trim() || i18n.t("ugc.untitled");
    const key = `ugc-${projectId}-${kind}`;
    notification[ok ? "success" : "error"]({
        key,
        message: i18n.t(ok ? `ugc.notify.${kind}` : "ugc.notify.failed", { title }),
        description: i18n.t("ugc.notify.open"),
        duration: ok ? 8 : 0,
        onClick: () => {
            notification.destroy(key);
            store().switchProject(projectId);
            if (!window.location.pathname.startsWith("/ugc")) window.dispatchEvent(new CustomEvent("utopia:navigate", { detail: "/ugc" }));
        },
    });
}

export const isAbort = (error: unknown) =>
    error instanceof DOMException ? error.name === "AbortError" : error instanceof Error && (error.name === "AbortError" || error.message === i18n.t("common.requestCanceled"));
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** UGC models: image gpt-image-2.5-flare → sunburst → 2.5 → gpt-image-2 → nano-banana-pro → seedream; Fish voice; video with native lip sync; seedance-2.5 for the talking shot. */
export function ugcModels(): { image: string | null; tts: string | null; video: string | null; talking: string | null } {
    const config = useConfigStore.getState().config;
    const imageModels = selectableModelsByCapability(config, "image");
    const find = (pattern: RegExp) => imageModels.find((value) => pattern.test(modelOptionName(value)));
    const image =
        find(/^gpt-image-2\.5-flare$/i) ||
        find(/^gpt-image-2\.5-sunburst$/i) ||
        find(/^gpt-image-2\.5/i) ||
        find(/^gpt-image-2(-official)?$/i) ||
        find(/^gpt-image-2/i) ||
        find(/nano-banana-pro|gemini-3-pro-image/i) ||
        find(/seedream-5/i) ||
        imageModels[0] ||
        null;
    const { tts } = dubModels();
    const videoModels = selectableModelsByCapability(config, "video");
    const video = pickNativeLipSyncModel(videoModels) || null;
    const talking = videoModels.find((value) => modelOptionName(value).toLowerCase() === "seedance-2.5") || null;
    return { image, tts, video, talking };
}

/** Brief for the prompts from the draft. */
function briefFromDraft(draft: UgcDraft) {
    return {
        personCount: activePersons(draft).length,
        gender: draft.personMode === "invent" && draft.inventedPerson ? draft.invent.gender : undefined,
        personDescription: draft.personMode === "invent" && draft.inventedPerson ? [describeInvented(draft.invent), draft.personDescription.trim()].filter(Boolean).join(". ") : draft.personDescription,
        hasScene: !!draft.scene,
        sceneDescription: draft.sceneDescription,
        productCount: draft.products.length,
        productName: draft.productName,
        productMode: draft.productMode,
        style: draft.style,
        format: draft.format,
        language: draft.language,
        script: draft.script,
    };
}

/** Estimated cost: frames (gpt-image-2.5 high 2K measured: 0.56 cr/image), test video and, for the talking shot, 1080p delivery. */
export function estimateUgcCost(draft: UgcDraft, voiceSeconds?: number): { keyframes: number | null; video: number | null; final: number | null; seconds: number } {
    const models = ugcModels();
    const frames = models.image && /gpt-image-2\.5/i.test(modelOptionName(models.image)) ? { credits: 0.56 * UGC_FRAME_COUNT } : models.image ? estimateImageCost({ model: modelOptionName(models.image), tier: "2K", count: UGC_FRAME_COUNT, edit: true }) : null;
    if (models.talking) {
        const seconds = talkingSeconds(draft, voiceSeconds);
        const test = estimateVideoCost({ model: "seedance-2.5", seconds, vquality: "480", audio: true, referenceVideo: true });
        const final = estimateVideoCost({ model: "seedance-2.5", seconds, vquality: "1080", audio: true, referenceVideo: true });
        return { keyframes: frames?.credits ?? null, video: test?.credits ?? null, final: final?.credits ?? null, seconds };
    }
    const seconds = nativeLipSyncSeconds(voiceSeconds || 10, models.video || undefined);
    const video = models.video ? estimateVideoCost({ model: modelOptionName(models.video), seconds, audio: true, imageToVideo: true }) : null;
    return { keyframes: frames?.credits ?? null, video: video?.credits ?? null, final: null, seconds };
}

/** Talking shot duration: estimated script + 1.5 s (4–30 s). */
export function talkingSeconds(draft: UgcDraft, voiceSeconds?: number): number {
    const seconds = voiceSeconds || estimateUgcSpeechSeconds(draft.script, draft.language, draft.speed);
    return Math.min(30, Math.max(4, Math.ceil((seconds || 10) + 1.5)));
}

const TALKING_LANGUAGES: Record<string, string> = {
    es: "español de España",
    en: "English",
    fr: "French",
    de: "German",
    it: "italiano",
    pt: "Portuguese",
    ru: "ruso",
    zh: "Mandarin Chinese",
    ja: "Japanese",
    ko: "coreano",
};

/** Talking shot prompt (seedance-2.5); Fish tags are stripped. Without a clip: the frame is the first frame. */
export function buildTalkingPrompt(draft: UgcDraft, withClip = !!draft.refClip): string {
    const script = stripFishTags(cleanScript(draft.script)).trim();
    const language = TALKING_LANGUAGES[(draft.language || "es").slice(0, 2)] || draft.language;
    return withClip
        ? `The person is @图片1 and her face doesn't change. Camera, light, shake and pauses come from @视频1. She says the ad copy in ${language}, with a natural voice and no cuts: “${script}”. Looking at the phone, window light.`
        : `The first frame is @图片1: same person, same place, same clothes and same product, without changing her face. UGC video shot with a phone in hand: slight natural shake, spontaneous gestures and pauses, normal blinking. She speaks to camera in ${language}, with a natural voice and no cuts, and says exactly: “${script}”. Natural light, no music.`;
}

/** Shrinks the photo to ≤ 2048 px (JPEG) if it is large or not PNG/JPEG. */
async function prepareImage(file: Blob): Promise<Blob> {
    const objectUrl = URL.createObjectURL(file);
    try {
        const image = await new Promise<HTMLImageElement>((resolve, reject) => {
            const element = new Image();
            element.onload = () => resolve(element);
            element.onerror = () => reject(new Error("image"));
            element.src = objectUrl;
        });
        const longest = Math.max(image.naturalWidth, image.naturalHeight);
        if (longest <= 2048 && file.size <= 4 * 1024 * 1024 && /image\/(png|jpe?g)/.test(file.type)) return file;
        const scale = Math.min(1, 2048 / longest);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(image.naturalWidth * scale);
        canvas.height = Math.round(image.naturalHeight * scale);
        canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
        return await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("image"))), "image/jpeg", 0.92));
    } finally {
        URL.revokeObjectURL(objectUrl);
    }
}

/** Uploads a user photo (person, location, product or own frame). */
export async function uploadUgcImage(file: Blob, name?: string): Promise<UgcImage> {
    const uploaded = await uploadImage(await prepareImage(file));
    return { id: nanoid(), storageKey: uploaded.storageKey, url: uploaded.url, name, mimeType: uploaded.mimeType, width: uploaded.width, height: uploaded.height, bytes: uploaded.bytes };
}

function toReference(image: UgcImage, role?: string): ReferenceImage {
    return { id: image.id, name: image.name || `${image.id}.jpg`, type: image.mimeType || "image/jpeg", dataUrl: image.url, storageKey: image.storageKey, width: image.width, height: image.height, bytes: image.bytes, role };
}

/** After reload: regenerates the blob URLs for all saved photos, voices and videos (1.9.93: nothing is painted until it finishes). */
export async function hydrateUgcMedia() {
    const image = async <T extends UgcImage>(item: T): Promise<T> => ({ ...item, url: await resolveImageUrl(item.storageKey, item.url) });
    const media = async <T extends UgcMedia | undefined>(item: T): Promise<T> => (item && { ...item, url: await resolveMediaUrl(item.storageKey, item.url) }) as T;
    const avatars = await Promise.all(store().avatars.map(async (avatar) => ({ ...avatar, images: await Promise.all(avatar.images.map(image)) })));
    useUgcAvatarStore.setState({ avatars });
    for (const projectId of store().order) {
        const draft = draftOf(projectId);
        const job = jobOf(projectId);
        if (!draft || !job) continue;
        await hydrateProject(projectId, draft, job, image, media);
    }
}

async function hydrateProject(
    projectId: string,
    draft: UgcDraft,
    job: UgcJob,
    image: <T extends UgcImage>(item: T) => Promise<T>,
    media: <T extends UgcMedia | undefined>(item: T) => Promise<T>,
) {
    const setDraft = (patch: Partial<UgcDraft>) => store().setDraft(patch, projectId);
    const setJob = jobSetter(projectId);
    setDraft({
        persons: await Promise.all(draft.persons.map(image)),
        inventedPerson: draft.inventedPerson ? await image(draft.inventedPerson) : null,
        scene: draft.scene ? await image(draft.scene) : null,
        products: await Promise.all(draft.products.map(image)),
        refClip: draft.refClip ? { ...draft.refClip, url: await resolveMediaUrl(draft.refClip.storageKey, draft.refClip.url) } : draft.refClip,
    });
    setJob({
        keyframes: { ...job.keyframes, candidates: await Promise.all(job.keyframes.candidates.map(image)) },
        casting: { ...(job.casting || { stage: "idle", pending: 0 }), candidates: await Promise.all((job.casting?.candidates || []).map(image)) },
        scenes: { ...(job.scenes || { stage: "idle", pending: 0 }), candidates: await Promise.all((job.scenes?.candidates || []).map(image)) },
        voice: { ...job.voice, media: await media(job.voice.media) },
        voiceTakes: await Promise.all((job.voiceTakes || []).map(async (take) => ({ ...take, media: await media(take.media) }))),
        videoTakes: await Promise.all(
            (job.videoTakes || []).map(async (take) => {
                const frame = job.keyframes.candidates.find((item) => item.id === take.frameId);
                return { ...take, media: await media(take.media), frameUrl: frame?.url ? await resolveImageUrl(frame.storageKey, take.frameUrl) : take.frameUrl };
            }),
        ),
        video: { ...job.video, media: await media(job.video.media) },
    });
}

/** An image with or without references. If the provider's filter rejects it, it is explained (1.9.104) and it is NOT retried with another model. */
async function generateImage(config: AiConfig, prompt: string, references: ReferenceImage[], signal: AbortSignal) {
    try {
        return { result: references.length ? await requestEdit(config, prompt, references, undefined, { signal }) : await requestGeneration(config, prompt, { signal }), model: config.model };
    } catch (error) {
        throw !isAbort(error) && isSafetyRejection(errorText(error)) ? new Error(i18n.t("ugc.errors.safety")) : error;
    }
}

function localConfig(): AiConfig {
    return { ...useConfigStore.getState().config, channelMode: "local" };
}

/** “With AI” (from key ideas) or “Adapt” (translates or adjusts the current script). */
export async function writeScript(input: { idea?: string; adaptDraft?: boolean }, projectId = currentProjectId()): Promise<string> {
    const draft = draftOf(projectId);
    const setDraft = (patch: Partial<UgcDraft>) => store().setDraft(patch, projectId);
    const controller = freshController("script", projectId);
    const { system, user } = buildScriptRequest({ language: draft.language, seconds: 13, productName: draft.productName, idea: input.idea, draft: input.adaptDraft ? draft.script : undefined, tone: draft.voiceTone });
    const answer = await completeWithDirectorModel(system, user, controller.signal, { maxTokens: 700 });
    const script = cleanScript(answer);
    if (!script) throw new Error(i18n.t("ugc.errors.script"));
    setDraft({ script });
    return script;
}

/** New image in a batch: saved and added to the candidates (newest first). */
async function storeCandidate(dataUrl: string, name: string): Promise<UgcImage> {
    const uploaded = await uploadImage(dataUrl);
    return { id: nanoid(), storageKey: uploaded.storageKey, url: uploaded.url, name, mimeType: uploaded.mimeType, width: uploaded.width, height: uploaded.height, bytes: uploaded.bytes };
}

/** “Invent 4 people”: casting portraits of the described person (3:4). */
export async function inventPersons(count = UGC_CASTING_COUNT, projectId = currentProjectId()) {
    const draft = draftOf(projectId);
    const setJob = jobSetter(projectId);
    const models = ugcModels();
    if (!models.image) throw new Error(i18n.t("ugc.errors.noImageModel"));
    const controller = freshController("casting", projectId);
    const config = { ...buildGenerationConfig(localConfig(), undefined, "image"), model: models.image, count: "1", size: "3:4", quality: "medium" };
    setJob((job) => ({ casting: { ...job.casting, stage: "running", error: undefined, pending: count } }));
    let failed = 0;
    let lastError = "";
    await Promise.all(
        Array.from({ length: count }, async (_, index) => {
            try {
                const { result } = await generateImage(config, buildCastingPrompt(draft.invent, index), [], controller.signal);
                if (!result[0]?.dataUrl) throw new Error(i18n.t("ugc.errors.noImage"));
                const candidate = await storeCandidate(result[0].dataUrl, `persona-${index + 1}.png`);
                setJob((job) => ({ casting: { ...job.casting, candidates: [candidate, ...job.casting.candidates].slice(0, 12), pending: Math.max(0, job.casting.pending - 1) } }));
            } catch (error) {
                failed += 1;
                if (!isAbort(error)) {
                    lastError = errorText(error);
                    console.warn("[Utopia] UGC: an image failed:", lastError);
                }
                setJob((job) => ({ casting: { ...job.casting, pending: Math.max(0, job.casting.pending - 1) } }));
            }
        }),
    );
    if (controller.signal.aborted) {
        setJob((job) => ({ casting: { ...job.casting, stage: job.casting.candidates.length ? "done" : "idle", pending: 0 } }));
        return;
    }
    setJob((job) => ({
        casting: {
            ...job.casting,
            stage: failed === count ? "error" : "done",
            pending: 0,
            error: failed === count ? lastError || i18n.t("ugc.errors.noImage") : failed ? i18n.t("ugc.errors.someFrames", { n: failed }) : undefined,
        },
    }));
    notifyDone(projectId, "casting", failed < count);
}

/** Choosing one of the invented people: it is the identity photo for the whole flow; old frames are emptied. */
export function chooseInventedPerson(id: string, projectId = currentProjectId()) {
    const job = jobOf(projectId);
    const setJob = jobSetter(projectId);
    const candidate = job.casting.candidates.find((item) => item.id === id);
    if (!candidate || draftOf(projectId).inventedPerson?.id === id) return;
    store().setDraft({ inventedPerson: candidate, avatarId: null }, projectId);
    setJob((current) => ({ keyframes: { ...current.keyframes, candidates: [], stage: "idle", error: undefined }, chosenId: null }));
}

export function removeCastingCandidate(id: string, projectId = currentProjectId()) {
    if (draftOf(projectId).inventedPerson?.id === id) store().setDraft({ inventedPerson: null }, projectId);
    store().setJob((job) => ({ casting: { ...job.casting, candidates: job.casting.candidates.filter((item) => item.id !== id) } }), projectId);
}

const emptyCandidates = (): UgcCandidates => ({ stage: "idle", candidates: [], pending: 0 });

/** “Generate 4 locations”: photos of the EMPTY site with the same description (gpt-image at 1K); they accumulate up to 16. */
export async function generateScenes(count = UGC_SCENE_COUNT, projectId = currentProjectId()) {
    const draft = draftOf(projectId);
    const setJob = jobSetter(projectId);
    const models = ugcModels();
    if (!models.image) throw new Error(i18n.t("ugc.errors.noImageModel"));
    const description = draft.sceneDescription.trim();
    if (!description) throw new Error(i18n.t("ugc.scenes.needDescription"));
    const controller = freshController("scenes", projectId);
    const config = { ...buildGenerationConfig(localConfig(), undefined, "image"), model: models.image, count: "1", size: draft.format, quality: "low" };
    setJob((job) => ({ scenes: { ...(job.scenes || emptyCandidates()), stage: "running", error: undefined, pending: count } }));
    let failed = 0;
    let lastError = "";
    await Promise.all(
        Array.from({ length: count }, async (_, index) => {
            try {
                const { result } = await generateImage(config, buildScenePrompt(description, draft.format, draft.style, index), [], controller.signal);
                if (!result[0]?.dataUrl) throw new Error(i18n.t("ugc.errors.noImage"));
                const candidate = await storeCandidate(result[0].dataUrl, `escenario-${index + 1}.png`);
                setJob((job) => ({ scenes: { ...job.scenes, candidates: [candidate, ...job.scenes.candidates].slice(0, 16), pending: Math.max(0, job.scenes.pending - 1) } }));
            } catch (error) {
                failed += 1;
                if (!isAbort(error)) {
                    lastError = errorText(error);
                    console.warn("[Utopia] UGC: an image failed:", lastError);
                }
                setJob((job) => ({ scenes: { ...job.scenes, pending: Math.max(0, job.scenes.pending - 1) } }));
            }
        }),
    );
    if (controller.signal.aborted) {
        setJob((job) => ({ scenes: { ...job.scenes, stage: job.scenes.candidates.length ? "done" : "idle", pending: 0 } }));
        return;
    }
    setJob((job) => ({
        scenes: {
            ...job.scenes,
            stage: failed === count ? "error" : "done",
            pending: 0,
            error: failed === count ? lastError || i18n.t("ugc.errors.noImage") : failed ? i18n.t("ugc.errors.someFrames", { n: failed }) : undefined,
        },
    }));
    notifyDone(projectId, "scenes", failed < count);
}

/** Tapping a location sets it as the location photo (the “location” reference for frames). */
export function chooseScene(id: string, projectId = currentProjectId()) {
    const scene = (jobOf(projectId).scenes?.candidates || []).find((item) => item.id === id);
    if (scene) store().setDraft({ scene }, projectId);
}

export function removeScene(id: string, projectId = currentProjectId()) {
    if (draftOf(projectId).scene?.id === id) store().setDraft({ scene: null }, projectId);
    store().setJob((job) => ({ scenes: { ...(job.scenes || emptyCandidates()), candidates: (job.scenes?.candidates || []).filter((item) => item.id !== id) } }), projectId);
}

/** “Suggest with AI”: Fish intonation tags; only applied if the words don't change. */
export async function suggestIntonation(projectId = currentProjectId()): Promise<string> {
    const draft = draftOf(projectId);
    const script = draft.script.trim();
    if (!script) throw new Error(i18n.t("ugc.errors.noScript"));
    const controller = freshController("intonation", projectId);
    const { system, user } = buildIntonationRequest({ script, language: draft.language, tone: draft.voiceTone, model: ugcModels().tts || undefined });
    const answer = await completeWithFastModel(system, user, controller.signal, { maxTokens: 900 });
    const tagged = cleanScript(answer);
    if (!tagged || !sameSpokenText(script, tagged)) throw new Error(i18n.t("ugc.intonation.changedWords"));
    store().setDraft({ script: tagged }, projectId);
    return tagged;
}

/** Frame proposals (each with a different expression) with all references: person, location and product. */
export async function generateKeyframes(count = UGC_FRAME_COUNT, projectId = currentProjectId()) {
    const draft = draftOf(projectId);
    const setJob = jobSetter(projectId);
    const models = ugcModels();
    if (!models.image) throw new Error(i18n.t("ugc.errors.noImageModel"));
    const controller = freshController("keyframes", projectId);
    const brief = briefFromDraft(draft);
    const references = [...activePersons(draft).map((item) => toReference(item, "character")), ...(draft.scene ? [toReference(draft.scene, "location")] : []), ...draft.products.map((item) => toReference(item, "reference"))];
    const config = { ...buildGenerationConfig(localConfig(), undefined, "image"), model: models.image, count: "1", size: draft.format, quality: "medium" };
    setJob((job) => ({ keyframes: { ...job.keyframes, stage: "running", error: undefined, pending: count } }));
    const startedAt = Date.now();
    let failed = 0;
    let lastError = "";
    await Promise.all(
        Array.from({ length: count }, async (_, index) => {
            const prompt = buildFramePrompt(brief, index);
            try {
                const { result, model } = await generateImage(config, prompt, references, controller.signal);
                const image = result[0];
                if (!image?.dataUrl) throw new Error(i18n.t("ugc.errors.noImage"));
                const uploaded = await uploadImage(image.dataUrl);
                const frame: UgcKeyframe = {
                    id: nanoid(),
                    storageKey: uploaded.storageKey,
                    url: uploaded.url,
                    name: `fotograma-${index + 1}.png`,
                    mimeType: uploaded.mimeType,
                    width: uploaded.width,
                    height: uploaded.height,
                    bytes: uploaded.bytes,
                    variant: index,
                    prompt,
                    model,
                };
                useGenerationStatsStore.getState().recordDuration("image", models.image!, Date.now() - startedAt);
                setJob((job) => ({ keyframes: { ...job.keyframes, candidates: [frame, ...job.keyframes.candidates].slice(0, 12), pending: Math.max(0, job.keyframes.pending - 1) } }));
            } catch (error) {
                failed += 1;
                if (!isAbort(error)) {
                    lastError = errorText(error);
                    console.warn("[Utopia] UGC: an image failed:", lastError);
                }
                setJob((job) => ({ keyframes: { ...job.keyframes, pending: Math.max(0, job.keyframes.pending - 1) } }));
            }
        }),
    );
    if (controller.signal.aborted) {
        setJob((job) => ({ keyframes: { ...job.keyframes, stage: job.keyframes.candidates.length ? "done" : "idle", pending: 0 } }));
        return;
    }
    setJob((job) => ({
        keyframes: {
            ...job.keyframes,
            stage: failed === count ? "error" : "done",
            error: failed === count ? lastError || i18n.t("ugc.errors.noImage") : failed ? i18n.t("ugc.errors.someFrames", { n: failed }) : undefined,
            pending: 0,
        },
    }));
    notifyDone(projectId, "frames", failed < count);
}

export function removeKeyframe(id: string, projectId = currentProjectId()) {
    jobSetter(projectId)((job) => {
        const candidates = job.keyframes.candidates.filter((item) => item.id !== id);
        return { keyframes: { ...job.keyframes, candidates }, chosenId: job.chosenId === id ? candidates[0]?.id || null : job.chosenId };
    });
}

/** “Upload mine”: a user's own frame, which becomes the selected one. */
export async function uploadKeyframe(file: Blob, name?: string, projectId = currentProjectId()) {
    const frame: UgcKeyframe = { ...(await uploadUgcImage(file, name)), variant: -1, prompt: "", model: "upload" };
    store().setJob((job) => ({ keyframes: { ...job.keyframes, candidates: [frame, ...job.keyframes.candidates], stage: job.keyframes.stage === "running" ? "running" : "done" }, chosenId: frame.id }), projectId);
}

/** Does the chosen voice take match the current script, voice and speed? */
export function voiceIsCurrent(projectId = currentProjectId()): boolean {
    const draft = draftOf(projectId);
    const job = jobOf(projectId);
    if (!draft || !job) return false;
    const take = selectedVoiceTake(job);
    return !!(take && take.script === draft.script.trim() && take.voiceId === draft.voiceId && (take.speed ?? 1) === (draft.speed || 1));
}

/** New voice take (Fish TTS with voice, tone and speed). “Another take” adds without deleting (up to 20). */
export async function generateVoice(projectId = currentProjectId()): Promise<UgcVoiceTake> {
    const draft = draftOf(projectId);
    const setJob = jobSetter(projectId);
    const models = ugcModels();
    if (!models.tts) throw new Error(i18n.t("ugc.errors.noFish"));
    if (!draft.voiceId) throw new Error(i18n.t("ugc.errors.noVoice"));
    const script = draft.script.trim();
    if (!script) throw new Error(i18n.t("ugc.errors.noScript"));
    const controller = freshController("voice", projectId);
    setJob((job) => ({ voice: { ...job.voice, stage: "running", error: undefined } }));
    try {
        const config = {
            ...buildGenerationConfig(localConfig(), undefined, "audio"),
            model: models.tts,
            audioVoice: draft.voiceId,
            audioFormat: "mp3",
            audioSpeed: String(draft.speed || 1),
            audioInstructions: draft.voiceTone || "",
        };
        const blob = await requestAudioGeneration(config, withToneCue(script, draft.voiceTone, models.tts), { signal: controller.signal });
        const stored = await storeGeneratedAudio(blob, "mp3");
        const media: UgcMedia = { storageKey: stored.storageKey, url: stored.url, mimeType: stored.mimeType || "audio/mpeg", bytes: stored.bytes, durationMs: stored.durationMs };
        const take: UgcVoiceTake = { id: nanoid(8), media, script, voiceId: draft.voiceId, speed: draft.speed || 1, createdAt: Date.now() };
        setJob((job) => ({
            voiceTakes: [take, ...(job.voiceTakes || [])].slice(0, 20),
            voiceTakeId: take.id,
            voice: { stage: "done", media, script, voiceId: take.voiceId, speed: take.speed, error: (stored.durationMs || 0) / 1000 > UGC_MAX_SECONDS ? "tooLong" : undefined },
        }));
        return take;
    } catch (error) {
        if (isAbort(error)) setJob((job) => ({ voice: { ...job.voice, stage: job.voiceTakes?.length ? "done" : "idle" } }));
        else setJob((job) => ({ voice: { ...job.voice, stage: "error", error: errorText(error) } }));
        throw error;
    }
}

/**
 * If the text already starts with a tag, Fish's script doesn't add the overall tone (“Cercana”…): in S2 it is prepended
 * as one more direction if fewer than 3 remain (1.9.100).
 */
function withToneCue(script: string, tone: string | undefined, model: string | null | undefined): string {
    const cue = String(tone || "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 120);
    if (!cue || !/^\s*[[(]/.test(script) || fishUsesParentheses(model || "")) return script;
    const leading = /^(\s*\[[^\]\n]*\]\s*)+/.exec(script)?.[0] || "";
    return (leading.match(/\[/g) || []).length >= 3 || leading.toLowerCase().includes(cue.toLowerCase()) ? script : `[${cue}] ${script.trimStart()}`;
}

export function selectVoiceTake(id: string, projectId = currentProjectId()) {
    const take = (jobOf(projectId).voiceTakes || []).find((item) => item.id === id);
    if (!take) return;
    jobSetter(projectId)((job) => ({
        voiceTakeId: id,
        voice: { ...job.voice, media: take.media, script: take.script, voiceId: take.voiceId, speed: take.speed, error: (take.media.durationMs || 0) / 1000 > UGC_MAX_SECONDS ? "tooLong" : undefined },
    }));
}

export function deleteVoiceTake(id: string, projectId = currentProjectId()) {
    jobSetter(projectId)((job) => {
        const takes = (job.voiceTakes || []).filter((item) => item.id !== id);
        const next = job.voiceTakeId === id ? takes[0] || null : takes.find((item) => item.id === job.voiceTakeId) || null;
        return { voiceTakes: takes, voiceTakeId: next?.id || null, voice: { ...job.voice, media: next?.media, script: next?.script, voiceId: next?.voiceId, speed: next?.speed } };
    });
}

/**
 * “New video take”: uses the chosen frame and the chosen voice take (or makes a new voice if the script changed).
 * Each take has its own controller (`video:<takeId>`), seed and gestures. When seedance-2.5 is available it goes to the talking shot.
 */
export async function generateVideo(projectId = currentProjectId()) {
    if (ugcModels().talking) return generateTalkingVideo({}, projectId);
    const draft = draftOf(projectId);
    const job = jobOf(projectId);
    const setJob = jobSetter(projectId);
    const models = ugcModels();
    if (!models.video) throw new Error(i18n.t("ugc.errors.noLipSyncModel"));
    const frame = job.keyframes.candidates.find((item) => item.id === job.chosenId);
    if (!frame) throw new Error(i18n.t("ugc.errors.noFrame"));
    const takeId = nanoid(8);
    const controller = freshController(`video:${takeId}`, projectId);
    const seed = Math.floor(Math.random() * 2e9);
    const knownVoiceSeconds = voiceIsCurrent(projectId) ? (selectedVoiceTake(job)?.media.durationMs || 0) / 1000 : 0;
    const plannedSeconds = nativeLipSyncSeconds(knownVoiceSeconds || 10, models.video);
    let { prompt, negative, beats } = buildVideoPrompt(briefFromDraft(draft), { seed, seconds: plannedSeconds, speechSeconds: knownVoiceSeconds || undefined });
    const updateTake = (patch: Partial<UgcVideoTake>) => setJob((current) => ({ videoTakes: (current.videoTakes || []).map((take) => (take.id === takeId ? { ...take, ...patch } : take)) }));
    const take: UgcVideoTake = { id: takeId, stage: "running", startedAt: Date.now(), frameId: frame.id, frameUrl: frame.url, prompt, model: models.video, createdAt: Date.now(), seed, beats };
    setJob((current) => ({ videoTakes: [take, ...(current.videoTakes || [])].slice(0, 30), videoTakeId: takeId }));
    try {
        const voiceTake = voiceIsCurrent(projectId) ? selectedVoiceTake(jobOf(projectId))! : await generateVoice(projectId);
        const voice = voiceTake.media;
        updateTake({ voiceTakeId: voiceTake.id });
        const voiceSeconds = (voice.durationMs || 0) / 1000;
        if (voiceSeconds > UGC_MAX_SECONDS) throw new Error(i18n.t("ugc.errors.voiceTooLong", { seconds: voiceSeconds.toFixed(1), max: UGC_MAX_SECONDS }));
        const seconds = nativeLipSyncSeconds(voiceSeconds, models.video);
        // If the voice was generated just now, the prompt is rebuilt with its real duration (1.9.106).
        if (!knownVoiceSeconds) {
            ({ prompt, negative, beats } = buildVideoPrompt(briefFromDraft(draft), { seed, seconds, speechSeconds: voiceSeconds }));
            updateTake({ prompt, beats });
        }
        const config = {
            ...buildGenerationConfig(localConfig(), undefined, "video"),
            model: models.video,
            size: ugcVideoSize(draft.format),
            videoSeconds: String(seconds),
            videoGenerateAudio: "true",
            videoNegativePrompt: negative,
            videoSeed: String(seed),
        };
        const startedAt = Date.now();
        const result = await requestVideoGeneration(config, prompt, [toReference(frame, "first_frame")], {
            signal: controller.signal,
            audios: [{ id: "ugc-voice", name: "voice.mp3", type: voice.mimeType || "audio/mpeg", url: voice.url, storageKey: voice.storageKey, durationMs: voice.durationMs }],
        });
        const stored = await storeGeneratedVideo(result);
        useGenerationStatsStore.getState().recordDuration("video", models.video, Date.now() - startedAt);
        const media: UgcMedia = { storageKey: stored.storageKey, url: stored.url, mimeType: stored.mimeType || "video/mp4", bytes: stored.bytes, durationMs: stored.durationMs, width: stored.width, height: stored.height };
        updateTake({ stage: "done", media, credits: stored.credits });
        setJob((current) => ({ video: { ...current.video, stage: "done", media, frameId: frame.id, prompt, model: models.video!, credits: stored.credits } }));
        notifyDone(projectId, "video", true);
    } catch (error) {
        if (isAbort(error)) {
            setJob((current) => ({
                videoTakes: (current.videoTakes || []).filter((item) => item.id !== takeId),
                videoTakeId: current.videoTakeId === takeId ? (current.videoTakes || []).find((item) => item.id !== takeId)?.id || null : current.videoTakeId,
            }));
            return;
        }
        updateTake({ stage: "error", error: errorText(error) });
        notifyDone(projectId, "video", false);
    } finally {
        controllers.delete(`${projectId}:video:${takeId}`);
    }
}

export function cancelVideoTake(id: string, projectId = currentProjectId()) {
    controllers.get(`${projectId}:video:${id}`)?.abort();
}

export function selectVideoTake(id: string, projectId = currentProjectId()) {
    jobSetter(projectId)({ videoTakeId: id });
}

export function deleteVideoTake(id: string, projectId = currentProjectId()) {
    cancelVideoTake(id, projectId);
    jobSetter(projectId)((job) => {
        const takes = (job.videoTakes || []).filter((item) => item.id !== id);
        return { videoTakes: takes, videoTakeId: job.videoTakeId === id ? takes[0]?.id || null : job.videoTakeId };
    });
}

function imageNode(image: UgcImage, title: string, x: number, y: number, width: number, metadata: CanvasNodeMetadata = {}): CanvasNodeData {
    return {
        id: nanoid(),
        type: CanvasNodeType.Image,
        title,
        position: { x, y },
        width,
        height: Math.round((width * (image.height || 1)) / Math.max(1, image.width || 1)),
        metadata: { ...imageMetadata({ url: image.url, storageKey: image.storageKey, width: image.width, height: image.height, bytes: image.bytes, mimeType: image.mimeType } as Parameters<typeof imageMetadata>[0]), ...metadata },
    };
}

export type UgcExportInclude = { video: boolean; frame: boolean; voice: boolean; refs: boolean; script: boolean };

/**
 * “Export to canvas” (1.9.99): into an existing canvas (to the right of what's already there, top-aligned and with its connections)
 * or into a new one. It brings the chosen video take, its frame and its voice, the references and the script. Returns the canvas id.
 */
export function exportUgcToCanvas(options: { canvasId?: string | null; newTitle?: string; include: UgcExportInclude }, projectId = currentProjectId()): string {
    const draft = draftOf(projectId);
    const job = jobOf(projectId);
    const videoTake = selectedVideoTake(job);
    const frame = job.keyframes.candidates.find((item) => item.id === (videoTake?.frameId || job.chosenId));
    const voiceTake = (job.voiceTakes || []).find((item) => item.id === videoTake?.voiceTakeId) || selectedVoiceTake(job);
    const models = ugcModels();
    const title = draft.title.trim() || i18n.t("ugc.defaultTitle", { product: draft.productName.trim() || i18n.t("ugc.title") });
    const canvasStore = useCanvasStore.getState();
    const canvasId = options.canvasId || canvasStore.createProject(options.newTitle?.trim() || title);
    const project = useCanvasStore.getState().projects.find((item) => item.id === canvasId);
    if (!project) throw new Error(i18n.t("ugc.errors.noCanvas"));
    const existing = project.nodes || [];
    const startX = existing.length ? Math.max(...existing.map((node) => node.position.x + node.width)) + 240 : 0;
    const topY = existing.length ? Math.min(...existing.map((node) => node.position.y)) : 0;
    const nodes: CanvasNodeData[] = [];
    const connections: CanvasConnection[] = [];
    const connect = (fromNodeId: string, toNodeId: string) => connections.push({ id: nanoid(), fromNodeId, toNodeId });
    let column = startX;
    const referenceIds: string[] = [];
    if (options.include.refs) {
        let y = topY;
        activePersons(draft).forEach((person, index) => {
            const node = imageNode(person, draft.personMode === "invent" ? i18n.t("ugc.nodes.invented") : i18n.t("ugc.nodes.person", { n: index + 1 }), column, y, 200, { referenceRole: "character" });
            nodes.push(node);
            referenceIds.push(node.id);
            y += node.height + 40;
        });
        if (draft.scene) {
            const node = imageNode(draft.scene, i18n.t("ugc.nodes.scene"), column, y, 220, { referenceRole: "location" });
            nodes.push(node);
            referenceIds.push(node.id);
            y += node.height + 40;
        }
        draft.products.forEach((product, index) => {
            const node = imageNode(product, i18n.t("ugc.nodes.product", { n: index + 1 }), column, y, 200, { referenceRole: "reference" as CanvasNodeMetadata["referenceRole"] });
            nodes.push(node);
            referenceIds.push(node.id);
            y += node.height + 40;
        });
        if (referenceIds.length) column += 280;
    }
    let scriptId: string | null = null;
    let frameId: string | null = null;
    if (options.include.script && draft.script.trim()) {
        const node: CanvasNodeData = { id: nanoid(), type: CanvasNodeType.Text, title: i18n.t("ugc.nodes.script"), position: { x: column, y: topY }, width: 320, height: 200, metadata: { content: (voiceTake?.script || draft.script).trim(), status: "success", fontSize: 14 } };
        nodes.push(node);
        scriptId = node.id;
    }
    if (options.include.frame && frame) {
        const node = imageNode(frame, i18n.t("ugc.nodes.frame"), column, topY + (scriptId ? 240 : 0), 260, { referenceRole: "first_frame", prompt: frame.prompt, model: frame.model });
        nodes.push(node);
        frameId = node.id;
        referenceIds.forEach((id) => connect(id, node.id));
    }
    if (scriptId || frameId) column += 380;
    let voiceId: string | null = null;
    if (options.include.voice && voiceTake) {
        const node: CanvasNodeData = {
            id: nanoid(),
            type: CanvasNodeType.Audio,
            title: i18n.t("ugc.nodes.voice"),
            position: { x: column, y: topY },
            width: 320,
            height: 120,
            metadata: {
                ...audioMetadata({ url: voiceTake.media.url, storageKey: voiceTake.media.storageKey, bytes: voiceTake.media.bytes, mimeType: voiceTake.media.mimeType, durationMs: voiceTake.media.durationMs } as Parameters<typeof audioMetadata>[0]),
                prompt: voiceTake.script,
                model: models.tts || undefined,
                audioVoice: voiceTake.voiceId,
                audioKind: "dialogue",
            },
        };
        nodes.push(node);
        voiceId = node.id;
        if (scriptId) connect(scriptId, node.id);
    }
    if (options.include.video && videoTake?.media) {
        const width = draft.format === "16:9" ? 480 : draft.format === "1:1" ? 360 : 300;
        const height = draft.format === "16:9" ? 270 : draft.format === "1:1" ? 360 : 534;
        const media = videoTake.media;
        const node: CanvasNodeData = {
            id: nanoid(),
            type: CanvasNodeType.Video,
            title,
            position: { x: column, y: topY + (voiceId ? 180 : 0) },
            width,
            height,
            metadata: {
                ...videoMetadata({ url: media.url, storageKey: media.storageKey, bytes: media.bytes, mimeType: media.mimeType, durationMs: media.durationMs, width: media.width, height: media.height, credits: videoTake.credits } as Parameters<typeof videoMetadata>[0]),
                prompt: videoTake.prompt,
                model: videoTake.model,
                size: ugcVideoSize(draft.format),
                seconds: String(videoTake.media?.durationMs ? Math.round(videoTake.media.durationMs / 1000) : dubClipSeconds((voiceTake?.media.durationMs || 0) / 1000)),
                generateAudio: "true",
            },
        };
        nodes.push(node);
        if (frameId) connect(frameId, node.id);
        if (voiceId) connect(voiceId, node.id);
    }
    if (!nodes.length) throw new Error(i18n.t("ugc.errors.nothingToExport"));
    canvasStore.updateProject(canvasId, { nodes: [...existing, ...nodes], connections: [...(project.connections || []), ...connections] });
    const canvasTitle = useCanvasStore.getState().projects.find((item) => item.id === canvasId)?.title || title;
    // The video remembers where it was exported and proposes that canvas next time.
    jobSetter(projectId)((current) => ({ exports: [{ canvasId, title: canvasTitle, at: Date.now() }, ...(current.exports || []).filter((item) => item.canvasId !== canvasId)].slice(0, 10) }));
    return canvasId;
}

export function openCanvas(navigate: (path: string) => void, canvasId: string) {
    navigate(`/canvas/${canvasId}`);
}

/** “Create photo with AI”: 1:1 packshot of the product, added as a product photo (up to 2). */
export async function generateProductShot(projectId = currentProjectId()) {
    const draft = draftOf(projectId);
    const setJob = jobSetter(projectId);
    const models = ugcModels();
    if (!models.image) throw new Error(i18n.t("ugc.errors.noImageModel"));
    if (!draft.productName.trim()) throw new Error(i18n.t("ugc.errors.noProductName"));
    const controller = freshController("product", projectId);
    setJob({ productShot: { stage: "running" } });
    try {
        const config = { ...buildGenerationConfig(localConfig(), undefined, "image"), model: models.image, count: "1", size: "1:1", quality: "medium" };
        const { result } = await generateImage(config, buildProductShotPrompt(draft.productName), [], controller.signal);
        if (!result[0]?.dataUrl) throw new Error(i18n.t("ugc.errors.noImage"));
        const product = await storeCandidate(result[0].dataUrl, "producto.png");
        store().setDraft((current) => ({ products: [product, ...current.products].slice(0, 2) }), projectId);
        setJob({ productShot: { stage: "done" } });
    } catch (error) {
        setJob({ productShot: isAbort(error) ? { stage: "idle" } : { stage: "error", error: errorText(error) } });
        if (!isAbort(error)) throw error;
    }
}

/** UGC reference clip for the talking shot (uploaded or brought from TikTok/Instagram). */
export async function setRefClip(file: File, projectId = currentProjectId()) {
    const uploaded = await uploadMediaFile(file, "video");
    const refClip: UgcRefClip = {
        storageKey: uploaded.storageKey,
        url: uploaded.url,
        mimeType: uploaded.mimeType || file.type || "video/mp4",
        bytes: uploaded.bytes,
        durationMs: uploaded.durationMs,
        width: uploaded.width,
        height: uploaded.height,
        name: file.name || "ugc.mp4",
    };
    store().setDraft({ refClip }, projectId);
}

export type TalkingNeed = "frame" | "script" | "clipDuration" | "clipSmall" | "clipBig" | "rights";

/** Pre-check of the talking shot: frame, script and, if there is a clip, 2–30 s, ≥ 409,600 px, ≤ 200 MB and rights. */
export function talkingChecklist(draft: UgcDraft, job: UgcJob): TalkingNeed[] {
    const needs: TalkingNeed[] = [];
    if (!job.keyframes.candidates.some((item) => item.id === job.chosenId)) needs.push("frame");
    if (!draft.script.trim()) needs.push("script");
    const clip = draft.refClip;
    if (clip) {
        const seconds = (clip.durationMs || 0) / 1000;
        if (seconds && (seconds < 2 || seconds > 30.05)) needs.push("clipDuration");
        if (clip.width && clip.height && clip.width * clip.height < 409600) needs.push("clipSmall");
        if ((clip.bytes || 0) > 2e8) needs.push("clipBig");
        if (!draft.refClipRights) needs.push("rights");
    }
    return needs;
}

/**
 * Talking shot with seedance-2.5: chosen still + UGC reference clip (or just the frame), 480p test.
 * `deliverFrom` repeats EXACTLY that take at 1080p; `repeatOf` repeats it the same way (same still, clip, prompt and duration).
 */
export async function generateTalkingVideo(options: { deliverFrom?: string; repeatOf?: string }, projectId = currentProjectId()) {
    const draft = draftOf(projectId);
    const job = jobOf(projectId);
    const setJob = jobSetter(projectId);
    const models = ugcModels();
    if (!models.talking) throw new Error(i18n.t("ugc.talking.noModel"));
    const source = options.deliverFrom || options.repeatOf ? (job.videoTakes || []).find((take) => take.id === (options.deliverFrom || options.repeatOf)) : undefined;
    let frame: UgcKeyframe | undefined;
    let clip: UgcRefClip | undefined;
    let prompt: string;
    let seconds: number;
    if (source) {
        const sourceFrame = job.keyframes.candidates.find((item) => item.id === source.frameId);
        if (!sourceFrame) throw new Error(i18n.t("ugc.talking.frameGone"));
        frame = sourceFrame;
        clip = source.refClip ? { ...source.refClip, url: await resolveMediaUrl(source.refClip.storageKey, source.refClip.url) } : undefined;
        prompt = source.prompt;
        seconds = source.durationSeconds || talkingSeconds(draft);
    } else {
        const needs = talkingChecklist(draft, job);
        if (needs.length) throw new Error(i18n.t(`ugc.talking.need.${needs[0]}`));
        frame = job.keyframes.candidates.find((item) => item.id === job.chosenId);
        clip = draft.refClip || undefined;
        prompt = buildTalkingPrompt(draft);
        seconds = talkingSeconds(draft);
    }
    const resolution = options.deliverFrom || source?.resolution === "1080p" ? "1080p" : "480p";
    const takeId = nanoid(8);
    const controller = freshController(`video:${takeId}`, projectId);
    const updateTake = (patch: Partial<UgcVideoTake>) => setJob((current) => ({ videoTakes: (current.videoTakes || []).map((take) => (take.id === takeId ? { ...take, ...patch } : take)) }));
    const take: UgcVideoTake = {
        id: takeId,
        stage: "running",
        startedAt: Date.now(),
        frameId: frame!.id,
        frameUrl: frame!.url,
        prompt,
        model: models.talking,
        createdAt: Date.now(),
        talking: true,
        resolution,
        durationSeconds: seconds,
        refClip: clip,
        deliveredFrom: options.deliverFrom,
    };
    setJob((current) => ({ videoTakes: [take, ...(current.videoTakes || [])].slice(0, 30), videoTakeId: takeId }));
    try {
        const config = {
            ...buildGenerationConfig(localConfig(), undefined, "video"),
            model: models.talking,
            size: draft.format || "9:16",
            vquality: resolution === "1080p" ? "1080" : "480",
            videoSeconds: String(seconds),
            videoGenerateAudio: "true",
            videoUgcReference: true,
        };
        const startedAt = Date.now();
        const result = await requestVideoGeneration(config, prompt, [toReference(frame!)], {
            signal: controller.signal,
            videos: clip
                ? [{ id: clip.storageKey, name: clip.name, type: clip.mimeType || "video/mp4", url: clip.url, storageKey: clip.storageKey, bytes: clip.bytes, width: clip.width, height: clip.height, durationMs: clip.durationMs }]
                : [],
        });
        const stored = await storeGeneratedVideo(result);
        useGenerationStatsStore.getState().recordDuration("video", models.talking, Date.now() - startedAt);
        const media: UgcMedia = { storageKey: stored.storageKey, url: stored.url, mimeType: stored.mimeType || "video/mp4", bytes: stored.bytes, durationMs: stored.durationMs, width: stored.width, height: stored.height };
        updateTake({ stage: "done", media, credits: stored.credits });
        setJob((current) => ({ video: { ...current.video, stage: "done", media, frameId: frame!.id, prompt, model: models.talking!, credits: stored.credits } }));
        notifyDone(projectId, "video", true);
    } catch (error) {
        if (isAbort(error)) {
            setJob((current) => ({
                videoTakes: (current.videoTakes || []).filter((item) => item.id !== takeId),
                videoTakeId: current.videoTakeId === takeId ? (current.videoTakes || []).find((item) => item.id !== takeId)?.id || null : current.videoTakeId,
            }));
            return;
        }
        updateTake({ stage: "error", error: errorText(error) });
        notifyDone(projectId, "video", false);
    } finally {
        controllers.delete(`${projectId}:video:${takeId}`);
    }
}
