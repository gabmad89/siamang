// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Dubbing with lip sync (1.9.87–1.9.90): video audio → Fish ASR → sections → translation with the Director model →
// voice (Fish clone of the video itself or from the library) → TTS per section → image→video shot with native lip sync
// (frame from the start of the section as first_frame + the voice) → Timeline with each shot cut 0.6 s after its last word.
// Why the shot is regenerated: Media Gateway has no lip sync over an existing video; person, framing and lighting are preserved.
import { nanoid } from "nanoid";

import i18n from "@/i18n";
import { imageMetadata } from "@/lib/canvas/canvas-node-factory";
import type { CanvasAgentOp } from "@/lib/canvas/canvas-agent-ops";
import { getHiddenTimelineApi } from "@/lib/director/hidden-timeline";
import { completeWithDirectorModel } from "@/lib/director/enhance-prompt";
import { buildTranslationRequest, dubClipSeconds, languageName, parseTranslation, planDubChunks, type DubChunk } from "@/lib/dubbing/dub-plan";
import { captureVideoFrame, extractWav } from "@/lib/dubbing/dub-media";
import { pickNativeLipSyncModel } from "@/lib/models/native-lipsync";
import { createFishVoice, fishAudioChannel, transcribeWithFish } from "@/lib/providers/fish-audio";
import type { TimelinePlacement } from "@/lib/timeline-inbox";
import { nodeContentToBlob, timelinePathFor } from "@/lib/timeline-inbox";
import { uploadImage } from "@/services/image-storage";
import { modelOptionName, selectableModelsByCapability, useConfigStore } from "@/stores/use-config-store";
import { useDirectorStore } from "@/stores/use-director-store";
import { CanvasNodeType, type CanvasNodeData, type CanvasNodeMetadata } from "@/types/canvas";

export type DubAnalysis = { language: string; text: string; duration: number; chunks: DubChunk[] };
export type DubStep = "voice" | "frames" | "speech" | "video" | "timeline" | "done";
export type DubProgress = { step: DubStep; done?: number; total?: number; detail?: "retry-safety" };

/** What already exists on the canvas, so “Retry” reuses the frames, voices and shots already made (1.9.88). */
export type DubRunState = {
    nodeId: string;
    target: string;
    voiceId: string;
    groupTag: string;
    textId: string;
    frameIds: string[];
    audioIds: string[];
    videoIds: string[];
};

function canvasApi() {
    const api = useDirectorStore.getState().canvasApi;
    if (!api) throw new Error(i18n.t("dub.errors.noCanvas"));
    return api;
}

function fishChannel() {
    const channel = fishAudioChannel(useConfigStore.getState().config);
    if (!channel) throw new Error(i18n.t("dub.errors.noFish"));
    return channel;
}

/** Models the dubbing uses: Fish TTS (s2.1-pro first) and video with native lip sync. */
export function dubModels(): { tts: string | null; video: string | null } {
    const config = useConfigStore.getState().config;
    const audioModels = selectableModelsByCapability(config, "audio");
    const find = (pattern: RegExp) => audioModels.find((value) => pattern.test(modelOptionName(value)));
    const tts = find(/^s2\.1-pro$/i) || find(/^s2-pro$/i) || find(/^s2\.1-pro-free$/i) || find(/^s1$/i) || null;
    const video = pickNativeLipSyncModel(selectableModelsByCapability(config, "video")) || null;
    return { tts, video };
}

/** Step 1: transcribes the video audio with Fish ASR and splits it into sections. */
export async function analyzeDubVideo(node: CanvasNodeData, signal?: AbortSignal): Promise<DubAnalysis> {
    if (!node.metadata?.content) throw new Error(i18n.t("dub.errors.noVideo"));
    const media = await nodeContentToBlob(node.metadata.content, node.metadata.mimeType || "video/mp4");
    let wav: Blob;
    try {
        wav = (await extractWav(media, { sampleRate: 16000 })).wav;
    } catch {
        throw new Error(i18n.t("dub.errors.noAudio"));
    }
    const transcript = await transcribeWithFish(fishChannel(), wav, { timestamps: true }, signal);
    const chunks = planDubChunks(transcript.segments?.length ? transcript.segments : [{ start: 0, end: transcript.duration || 0, text: transcript.text }]);
    if (!transcript.text?.trim() || !chunks.length) throw new Error(i18n.t("dub.errors.noSpeech"));
    return { language: transcript.language || "", text: transcript.text, duration: transcript.duration, chunks };
}

/** Step 2: translation with the same duration per section (two attempts). */
export async function translateDub(analysis: DubAnalysis, target: string, signal?: AbortSignal): Promise<string[]> {
    const { system, user } = buildTranslationRequest(analysis.chunks, target, analysis.language);
    for (let attempt = 0; attempt < 2; attempt += 1) {
        const answer = await completeWithDirectorModel(system, user, signal, { maxTokens: 2000 });
        const lines = parseTranslation(answer, analysis.chunks.length);
        if (lines) return lines;
    }
    throw new Error(i18n.t("dub.errors.translate"));
}

/** Clones the voice of the person in the video (30 s at 24 kHz) and remembers it in the node (`dubVoiceId`) to reuse it. */
export async function cloneDubVoice(node: CanvasNodeData, signal?: AbortSignal): Promise<string> {
    if (node.metadata?.dubVoiceId) return node.metadata.dubVoiceId;
    const media = await nodeContentToBlob(node.metadata!.content!, node.metadata?.mimeType || "video/mp4");
    const { wav } = await extractWav(media, { sampleRate: 24000, end: 30 });
    const voice = await createFishVoice(fishChannel(), { title: `SIAMANG · ${String(node.title || "voz").slice(0, 40)}`, samples: [wav], description: "Cloned voice for dubbing in SIAMANG" }, signal);
    canvasApi().applyOps([{ type: "update_node", id: node.id, metadata: { dubVoiceId: voice.id } }]);
    return voice.id;
}

/** Waits for the nodes to finish (with content or error) or for `timeoutMs` to pass. */
async function waitForNodes(ids: string[], timeoutMs: number, signal?: AbortSignal): Promise<CanvasNodeData[]> {
    const api = canvasApi();
    const startedAt = Date.now();
    await new Promise((resolve) => window.setTimeout(resolve, 2500));
    for (;;) {
        if (signal?.aborted) throw new Error("aborted");
        const nodes = api.getSnapshot().nodes.filter((node) => ids.includes(node.id));
        const pending = nodes.filter((node) => node.metadata?.status === "loading" || (!node.metadata?.content && node.metadata?.status !== "error"));
        if (!pending.length || Date.now() - startedAt > timeoutMs) return nodes;
        await new Promise((resolve) => window.setTimeout(resolve, 2000));
    }
}

/** Did the provider reject the shot because of its content filter? */
export function isSafetyRejection(detail: string | undefined): boolean {
    return /safety|moderat|inappropriate|sensitive|green ?net|DataInspection|审核/i.test(String(detail || ""));
}

/** Alternative timestamps of the segment (1/3 and 2/3) to retry with another frame after a filter rejection. */
function alternateFrameTimes(chunk: DubChunk): number[] {
    const length = Math.max(0, chunk.end - chunk.start);
    return [chunk.start + length / 3, chunk.start + (2 * length) / 3].map((value) => Math.round(value * 100) / 100);
}

/** Format of the doubled shot, same as the original (1.9.90: wan without `size` returned 960×960). */
export function dubVideoSize(width?: number, height?: number): string {
    const w = Number(width) || 0;
    const h = Number(height) || 0;
    if (!w || !h) return "720x1280";
    const ratio = w / h;
    return ratio < 0.85 ? "720x1280" : ratio > 1.18 ? "1280x720" : "960x960";
}

/** Shot prompt; `neutral` is the most neutral version to retry after a filter rejection. */
function dubClipPrompt(language: string, neutral = false): string {
    return neutral
        ? `A person talks to the camera in ${language} in an everyday, natural video; calm natural expressions and small head movements; same framing, lighting and setting as the first frame; realistic, no text, no music.`
        : `The same person from the first frame keeps talking naturally to the camera in ${language}, with natural facial expressions, gestures and head movement; same framing, lighting, location and wardrobe as the first frame; realistic, no text, no music.`;
}

export type RunDubInput = {
    node: CanvasNodeData;
    analysis: DubAnalysis;
    translations: string[];
    target: string;
    voiceId: string;
    onProgress: (progress: DubProgress) => void;
    onState?: (state: DubRunState) => void;
    resume?: DubRunState | null;
    signal?: AbortSignal;
};

/** Step 3: creates text, frames, voices and shots on the canvas, waits for them to finish and assembles the Timeline. */
export async function runDub(input: RunDubInput): Promise<{ videoIds: string[]; timelineProjectId?: string }> {
    const { node, analysis, translations, target, voiceId, onProgress, signal } = input;
    const api = canvasApi();
    const models = dubModels();
    if (!models.tts) throw new Error(i18n.t("dub.errors.noFish"));
    if (!models.video) throw new Error(i18n.t("dub.errors.noLipSyncModel"));
    const nodes = () => api.getSnapshot().nodes;
    const findNode = (id: string) => nodes().find((item) => item.id === id);
    const total = analysis.chunks.length;
    const resume = input.resume && input.resume.nodeId === node.id && input.resume.target === target && input.resume.voiceId === voiceId && input.resume.frameIds.length === total ? input.resume : null;
    const exists = (id?: string) => !!(id && findNode(id));
    const source = findNode(node.id) || node;
    const columnX = source.position.x + source.width + 140;
    const topY = source.position.y;
    const languageLabel = languageName(target);
    const sourceWidth = source.metadata?.naturalWidth || source.width;
    const sourceHeight = source.metadata?.naturalHeight || source.height;
    const size = source.metadata?.size && source.metadata.size !== "auto" ? source.metadata.size : dubVideoSize(sourceWidth, sourceHeight);
    const state: DubRunState = {
        nodeId: node.id,
        target,
        voiceId,
        groupTag: resume?.groupTag || nanoid(6),
        textId: resume && exists(resume.textId) ? resume.textId : nanoid(),
        frameIds: analysis.chunks.map((_, index) => (resume && exists(resume.frameIds[index]) ? resume.frameIds[index] : nanoid())),
        audioIds: analysis.chunks.map((_, index) => (resume && exists(resume.audioIds[index]) ? resume.audioIds[index] : nanoid())),
        videoIds: analysis.chunks.map((_, index) => (resume && exists(resume.videoIds[index]) ? resume.videoIds[index] : nanoid())),
    };
    const { groupTag, frameIds, audioIds, videoIds } = state;
    input.onState?.(state);

    // Text node with the original and the translation of each segment.
    const script = analysis.chunks.map((chunk, index) => `[${chunk.start.toFixed(1)}–${chunk.end.toFixed(1)} s]\n${chunk.text}\n→ ${translations[index]}`).join("\n\n");
    if (exists(state.textId)) api.applyOps([{ type: "update_node", id: state.textId, metadata: { content: script } }]);
    else
        api.applyOps([
            { type: "add_node", id: state.textId, nodeType: CanvasNodeType.Text, title: i18n.t("dub.textTitle", { language: target.toUpperCase() }), position: { x: columnX, y: topY - 300 }, metadata: { content: script, status: "success", fontSize: 13 } },
            { type: "connect_nodes", fromNodeId: node.id, toNodeId: state.textId },
        ]);

    // Frame at the start of the segment (goes to the image store: 1.9.89, after reloading they came out broken from the media store).
    const makeFrame = async (index: number, seconds: number) => {
        const frame = await captureVideoFrame(node.metadata!.content!, seconds);
        const uploaded = await uploadImage(frame.blob);
        const metadata: CanvasNodeMetadata = { ...imageMetadata(uploaded), referenceRole: "first_frame", dubGroup: groupTag };
        if (exists(frameIds[index])) api.applyOps([{ type: "update_node", id: frameIds[index], metadata }]);
        else
            api.applyOps([
                {
                    type: "add_node",
                    id: frameIds[index],
                    nodeType: CanvasNodeType.Image,
                    title: i18n.t("dub.frameTitle", { n: index + 1 }),
                    position: { x: columnX, y: topY + index * 520 },
                    width: 220,
                    height: Math.round((220 * frame.height) / Math.max(1, frame.width)),
                    metadata,
                },
                { type: "connect_nodes", fromNodeId: node.id, toNodeId: frameIds[index] },
            ]);
    };
    onProgress({ step: "frames", done: 0, total });
    for (let index = 0; index < total; index += 1) {
        if (signal?.aborted) throw new Error("aborted");
        if (!findNode(frameIds[index])?.metadata?.content) await makeFrame(index, analysis.chunks[index].start);
        onProgress({ step: "frames", done: index + 1, total });
    }

    // Voice of each segment (only redone if the text changed).
    onProgress({ step: "speech", done: 0, total });
    const speechOps: CanvasAgentOp[] = [];
    const changedSpeech = new Set<number>();
    analysis.chunks.forEach((chunk, index) => {
        const existing = findNode(audioIds[index]);
        if (existing?.metadata?.content && existing.metadata.prompt === translations[index]) return;
        changedSpeech.add(index);
        const metadata: CanvasNodeMetadata = { prompt: translations[index], model: models.tts!, audioVoice: voiceId, audioKind: "dialogue", status: "idle", dubGroup: groupTag };
        if (existing) speechOps.push({ type: "update_node", id: audioIds[index], metadata: { ...metadata, content: "" } });
        else
            speechOps.push({
                type: "add_node",
                id: audioIds[index],
                nodeType: CanvasNodeType.Audio,
                title: i18n.t("dub.voiceTitle", { n: chunk.index + 1, language: target.toUpperCase() }),
                position: { x: columnX + 280, y: topY + index * 520 },
                metadata,
            });
        speechOps.push({ type: "run_generation", nodeId: audioIds[index], mode: "audio", prompt: translations[index] });
    });
    if (speechOps.length) api.applyOps(speechOps);
    const speechNodes = await waitForNodes(audioIds, 6 * 60000, signal);
    const failedSpeech = speechNodes.find((item) => !item.metadata?.content);
    if (failedSpeech) throw new Error(i18n.t("dub.errors.speech", { detail: failedSpeech.metadata?.errorDetails || "" }));
    onProgress({ step: "speech", done: speechNodes.length, total });
    const voiceSeconds = audioIds.map((id) => (speechNodes.find((item) => item.id === id)?.metadata?.durationMs || 0) / 1000);

    // Shot with native lip sync: frame + voice connected.
    const clipOps = (index: number, neutral = false): CanvasAgentOp[] => {
        const seconds = dubClipSeconds(voiceSeconds[index] || analysis.chunks[index].end - analysis.chunks[index].start);
        const prompt = dubClipPrompt(languageLabel, neutral);
        const metadata: CanvasNodeMetadata = {
            prompt,
            model: models.video!,
            seconds: String(seconds),
            size,
            ...(source.metadata?.vquality ? { vquality: source.metadata.vquality } : {}),
            generateAudio: "true",
            status: "idle",
            dubGroup: groupTag,
            dubOf: node.id,
            dubVoiceSeconds: voiceSeconds[index],
        };
        return exists(videoIds[index])
            ? [
                  { type: "update_node", id: videoIds[index], metadata: { ...metadata, content: "", errorDetails: "" } },
                  { type: "run_generation", nodeId: videoIds[index], mode: "video", prompt },
              ]
            : [
                  { type: "add_node", id: videoIds[index], nodeType: CanvasNodeType.Video, title: i18n.t("dub.clipTitle", { n: index + 1, language: target.toUpperCase() }), position: { x: columnX + 640, y: topY + index * 520 }, metadata },
                  { type: "connect_nodes", fromNodeId: frameIds[index], toNodeId: videoIds[index] },
                  { type: "connect_nodes", fromNodeId: audioIds[index], toNodeId: videoIds[index] },
                  { type: "run_generation", nodeId: videoIds[index], mode: "video", prompt },
              ];
    };
    onProgress({ step: "video", done: 0, total });
    const videoOps: CanvasAgentOp[] = [];
    for (let index = 0; index < total; index += 1) {
        if (findNode(videoIds[index])?.metadata?.content && !changedSpeech.has(index)) continue;
        videoOps.push(...clipOps(index));
    }
    if (videoOps.length) api.applyOps(videoOps);
    let lastDone = -1;
    const ticker = window.setInterval(() => {
        const done = nodes().filter((item) => videoIds.includes(item.id) && item.metadata?.content).length;
        if (done !== lastDone) onProgress({ step: "video", done: (lastDone = done), total });
    }, 3000);
    let clips: CanvasNodeData[];
    try {
        clips = await waitForNodes(videoIds, 20 * 60000, signal);
        // Provider filter rejection: up to two retries of those shots only, with another frame (1/3 and 2/3) and a neutral prompt.
        for (let attempt = 0; attempt < 2; attempt += 1) {
            const rejected = clips.map((clip, index) => ({ clip, index })).filter(({ clip }) => !clip.metadata?.content && isSafetyRejection(clip.metadata?.errorDetails));
            if (!rejected.length) break;
            onProgress({ step: "video", done: clips.length - rejected.length, total, detail: "retry-safety" });
            const retryOps: CanvasAgentOp[] = [];
            for (const { index } of rejected) {
                await makeFrame(index, alternateFrameTimes(analysis.chunks[index])[attempt]);
                retryOps.push(...clipOps(index, true));
            }
            api.applyOps(retryOps);
            clips = await waitForNodes(videoIds, 20 * 60000, signal);
        }
    } finally {
        window.clearInterval(ticker);
    }
    const failedClip = clips.find((clip) => !clip.metadata?.content);
    if (failedClip) {
        const detail = failedClip.metadata?.errorDetails || "";
        throw new Error(isSafetyRejection(detail) ? i18n.t("dub.errors.safety") : i18n.t("dub.errors.video", { detail }));
    }
    onProgress({ step: "video", done: clips.length, total });
    onProgress({ step: "timeline" });

    // Timeline: one shot after another, each cut 0.6 s after its last word.
    const placements: Record<string, TimelinePlacement> = {};
    let cursor = 0;
    videoIds.forEach((id, index) => {
        const clip = clips.find((item) => item.id === id)!;
        const clipSeconds = (clip.metadata?.durationMs || 0) / 1000 || dubClipSeconds(voiceSeconds[index]);
        const length = Math.min(clipSeconds, Math.max(1.2, voiceSeconds[index] + 0.6));
        placements[id] = { track: "video", absolute: true, startSeconds: cursor, trimStartSeconds: 0, trimEndSeconds: length, muteSourceAudio: false, label: clip.title };
        cursor += length;
    });
    const timeline = useDirectorStore.getState().timelineApi || (await getHiddenTimelineApi());
    const project = (await timeline.call("create-project", { name: `${node.title || i18n.t("dub.untitled")} · ${target.toUpperCase()}` })) as { projectId?: string } | undefined;
    await api.sendNodesToTimeline(videoIds, placements);
    await timeline.call("inbox-wait", { projectId: project?.projectId, assembledBy: "dub", timeoutMs: 180000 });
    onProgress({ step: "done" });
    return { videoIds, timelineProjectId: project?.projectId };
}

/** Opens the Timeline page with that project. */
export function openDubTimeline(projectId?: string) {
    window.dispatchEvent(new CustomEvent("utopia:navigate", { detail: timelinePathFor(projectId) }));
}
