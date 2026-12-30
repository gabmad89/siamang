// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Automatic shot recovery: when a shot in the plan fails (content policy, unsupported option,
// failed task…) or gets stuck in "generating", Utopia switches to another model that can solve it and relaunches it,
// until a ladder of alternatives is exhausted. On content blocks it also rewrites the prompt with the Director model.
import i18n from "@/i18n";
import { voiceFallbackModel } from "@/lib/director/model-selection";
import { audioCategoryOf } from "@/lib/models/audio-capabilities";
import { embedsReferenceAudio } from "@/lib/models/native-lipsync";

import type { CanvasAgentOp } from "@/lib/canvas/canvas-agent-ops";
import { completeWithDirectorModel } from "@/lib/director/enhance-prompt";
import { humanizeProviderError } from "@/lib/models/error-humanizer";
import { bareModelName, findModelCapabilities, incompatibilities, type ReferenceSummary } from "@/lib/models/model-capabilities";
import { modelOptionName, resolveModelForCapability, selectableModelsByCapability, useConfigStore } from "@/stores/use-config-store";
import { currentDirectorProject, useDirectorStore, type DirectorCanvasApi, type ShotRecovery } from "@/stores/use-director-store";
import { CanvasNodeType, type CanvasNodeData } from "@/types/canvas";

export const MAX_RECOVERY_ATTEMPTS = 5;
/** Maximum time in "generating" before considering the shot stuck */
const STUCK_MS: Record<"image" | "video" | "audio", number> = { image: 5 * 60_000, video: 10 * 60_000, audio: 6 * 60_000 };

// Ladders of alternatives (short names). Only those the user has available in their provider are used.
const LADDER: Record<"image" | "video", Record<"default" | "moderation", string[]>> = {
    video: {
        default: ["kling-v3", "veo3.1-fast", "seedance-1-5-pro", "MiniMax-Hailuo-2.3", "grok-imagine-video", "wan2.6", "seedance-2.0", "kling-v4", "seedance-2.5", "pixverse-v6", "happyhorse-1.1", "viduq3-turbo", "kling-3.0-turbo"],
        // Providers with looser filters first; Veo/Sora (the most restrictive) are left out
        moderation: ["kling-v3", "seedance-1-5-pro", "grok-imagine-video", "MiniMax-Hailuo-2.3", "wan2.6", "pixverse-v6", "happyhorse-1.1", "viduq3-turbo", "kling-3.0-turbo", "seedance-2.0"],
    },
    image: {
        default: ["gpt-image-2", "gemini-nano-banana-3", "nano-banana-pro", "seedream-5-0-pro", "flux-2-pro", "qwen-image-3.0", "grok-imagine-image", "wan2.7-image", "seedream-4-5"],
        moderation: ["seedream-5-0-pro", "flux-2-pro", "nano-banana-pro", "grok-imagine-image", "qwen-image-3.0", "wan2.7-image", "seedream-4-5"],
    },
};

const SANITIZE_INSTRUCTIONS =
    "You rewrite AI image/video generation prompts so they pass automated content-safety filters while keeping the same scene, action, shot size, camera movement, lighting and style. Remove or replace: real people, celebrities and public figures (invent a character and describe them physically instead); any mention of children, minors, teenagers or school-age characters (make every character clearly an adult); brand names, logos, trademarks and copyrighted characters; song titles, artists and lyrics; weapons aimed at people, gore, blood, injuries, nudity, sexual content, drugs and self-harm. Output ONLY the rewritten prompt in English, no explanations.";

const loadingSince = new Map<string, number>();

function kindOf(node: CanvasNodeData): "image" | "video" | "audio" | null {
    if (node.type === CanvasNodeType.Video) return "video";
    if (node.type === CanvasNodeType.Image) return "image";
    if (node.type === CanvasNodeType.Audio) return "audio";
    return null;
}

function referencesOf(node: CanvasNodeData, api: DirectorCanvasApi): ReferenceSummary {
    const snap = api.getSnapshot();
    const refs: ReferenceSummary = { images: 0, videos: 0, audios: 0, roles: [] };
    for (const conn of snap.connections) {
        if (conn.toNodeId !== node.id) continue;
        const source = snap.nodes.find((n) => n.id === conn.fromNodeId);
        if (!source) continue;
        if (source.type === CanvasNodeType.Image) {
            refs.images += 1;
            // Reference roles (character, frame…) travel with the node: an alternative model must support them
            if (source.metadata?.referenceRole) refs.roles!.push(source.metadata.referenceRole);
        }
        if (source.type === CanvasNodeType.Video) refs.videos += 1;
        else if (source.type === CanvasNodeType.Audio) refs.audios += 1;
    }
    return refs;
}

/** Next model to try: ladder by error type → compatible suggestions → any other available one. */
/** Music/ambience: any other model of the same category (music ↔ music). */
function pickAudioFallback(current: string, available: string[], tried: string[]): string | null {
    const category = audioCategoryOf(modelOptionName(current));
    return available.find((m) => !tried.includes(m) && m !== current && audioCategoryOf(modelOptionName(m)) === category) || null;
}

/** Shot requirements the alternative model must respect (duration, native lip sync, uncommon formats). */
export type FallbackRequirements = { seconds?: number; lipSync?: boolean; aspect?: string };

export function pickFallbackModel(kind: "image" | "video", refs: ReferenceSummary, tried: string[], errorCode: string | null, requirements?: FallbackRequirements): string | null {
    const config = useConfigStore.getState().config;
    const available = selectableModelsByCapability(config, kind);
    const triedNames = new Set(tried.map((m) => bareModelName(m).toLowerCase()));
    const byName = new Map<string, string>();
    for (const value of available) byName.set(bareModelName(value).toLowerCase(), value);
    const compatible = (value: string) => {
        // A shot with lip sync is only recovered among NATIVE lip sync models (the voice goes inside the clip)
        if (requirements?.lipSync && !embedsReferenceAudio(value)) return false;
        const caps = findModelCapabilities(value, kind);
        if (!caps) return true;
        if (incompatibilities(caps, refs).length) return false;
        // Uncommon format (4:3, 3:4, 21:9): only if the model supports it (with a keyframe the image rules)
        if (requirements?.aspect && !refs.roles?.includes("first_frame") && caps.aspectRatios?.length && !caps.aspectRatios.includes(requirements.aspect) && !caps.aspectRatios.includes("adaptive")) return false;
        // Duration: the nearest supported one cannot overshoot by more than 2 s
        if (requirements?.seconds && caps.durations?.length) {
            const wanted = requirements.seconds;
            const nearest = caps.durations.reduce((a, b) => (Math.abs(b - wanted) < Math.abs(a - wanted) ? b : a));
            if (nearest - wanted > 2) return false;
        }
        return true;
    };
    const ladder = LADDER[kind][errorCode === "moderation" ? "moderation" : "default"];
    for (const name of ladder) {
        const value = byName.get(name.toLowerCase());
        if (value && !triedNames.has(name.toLowerCase()) && compatible(value)) return value;
    }
    // Remaining available and compatible models (with a known spec sheet first)
    const rest = available.filter((value) => !triedNames.has(bareModelName(value).toLowerCase()) && compatible(value));
    rest.sort((a, b) => Number(Boolean(findModelCapabilities(b, kind)?.exact)) - Number(Boolean(findModelCapabilities(a, kind)?.exact)));
    return rest[0] || null;
}

function reasonText(errorDetails: string | undefined): { code: string | null; text: string } {
    // Interrupted generation (page reload, close): repeated with the same model
    if (errorDetails && errorDetails === i18n.t("canvas.generation.interrupted")) return { code: "interrupted", text: errorDetails };
    const human = humanizeProviderError(errorDetails);
    if (human) {
        const key = `models.errors.${human.code}.title`;
        return { code: human.code, text: i18n.exists(key) ? i18n.t(key) : String(errorDetails || "").slice(0, 160) };
    }
    return { code: null, text: String(errorDetails || "").slice(0, 160) || i18n.t("director.recovery.unknownReason") };
}

function systemMessage(content: string) {
    useDirectorStore.getState().pushMessage({ id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, role: "system", content, createdAt: Date.now() });
}

function recoveryOf(nodeId: string): ShotRecovery {
    const project = currentDirectorProject();
    return project?.recovery?.[nodeId] || { tried: [], attempts: 0 };
}

function saveRecovery(nodeId: string, patch: ShotRecovery) {
    const state = useDirectorStore.getState();
    const project = currentDirectorProject(state);
    if (!project) return;
    state.updateProject(project.id, { recovery: { ...(project.recovery || {}), [nodeId]: patch } });
}

/** Nodes watched by recovery: the shots in the plan and the images connected to them (character sheet, keyframes). */
/** Plan nodes besides the shots: dialogue, ambience, effects and music audio (the edit expects them and recovery watches them). */
export function planAudioNodeIds(project: { shots?: Array<{ dialogue?: Array<{ audioNodeId?: string }>; audio?: { ambienceNodeId?: string; sfx?: Array<{ audioNodeId?: string }> } }>; musicCues?: Array<{ audioNodeId?: string }> } | null | undefined): string[] {
    if (!project) return [];
    const ids: string[] = [];
    for (const shot of project.shots || []) {
        for (const line of shot.dialogue || []) if (line.audioNodeId) ids.push(line.audioNodeId);
        if (shot.audio?.ambienceNodeId) ids.push(shot.audio.ambienceNodeId);
        for (const fx of shot.audio?.sfx || []) if (fx.audioNodeId) ids.push(fx.audioNodeId);
    }
    for (const cue of project.musicCues || []) if (cue.audioNodeId) ids.push(cue.audioNodeId);
    return Array.from(new Set(ids));
}

export function watchedNodes(api: DirectorCanvasApi, shotOrder: string[], extraIds: string[] = []): CanvasNodeData[] {
    const snap = api.getSnapshot();
    const ids = new Set([...shotOrder, ...extraIds]);
    for (const conn of snap.connections) {
        if (!ids.has(conn.toNodeId)) continue;
        const source = snap.nodes.find((n) => n.id === conn.fromNodeId);
        if (source && source.type === CanvasNodeType.Image) ids.add(source.id);
    }
    return snap.nodes.filter((n) => ids.has(n.id));
}

/** Has the node been in "generating" for too long? (measured since the watcher first saw it loading) */
export function isStuck(node: CanvasNodeData, now = Date.now()): boolean {
    const kind = kindOf(node);
    if (!kind) return false;
    if (node.metadata?.status !== "loading") {
        loadingSince.delete(node.id);
        return false;
    }
    // The generation start time (metadata.generationStartedAt) gives a real measurement, even after a reload
    const startedAt = typeof node.metadata?.generationStartedAt === "number" ? node.metadata.generationStartedAt : 0;
    const since = loadingSince.get(node.id);
    if (startedAt) {
        loadingSince.set(node.id, startedAt);
        return now - startedAt > STUCK_MS[kind];
    }
    if (!since) {
        loadingSince.set(node.id, now);
        return false;
    }
    return now - since > STUCK_MS[kind];
}

let running = new Set<string>();

/**
 * Tries to recover a failed or stuck node: picks another model (and rewrites the prompt if the block is content-related)
 * and relaunches generation. Returns "retried", "exhausted" or "stopped" (no balance: no point insisting).
 */
export async function recoverNode(node: CanvasNodeData, api: DirectorCanvasApi, stuck = false): Promise<"retried" | "exhausted" | "stopped"> {
    const kind = kindOf(node);
    if (!kind || running.has(node.id)) return "exhausted";
    running.add(node.id);
    try {
        const config = useConfigStore.getState().config;
        const currentModel = node.metadata?.model || resolveModelForCapability(config, undefined, kind);
        const currentName = modelOptionName(currentModel);
        const label = node.title || node.id;
        const previous = recoveryOf(node.id);
        const reason = stuck ? { code: "timeout", text: i18n.t("director.recovery.stuckReason", { minutes: Math.round(STUCK_MS[kind] / 60_000) }) } : reasonText(node.metadata?.errorDetails);

        if (reason.code === "quota") {
            systemMessage(i18n.t("director.recovery.quota", { shot: label }));
            return "stopped";
        }
        if (previous.attempts >= MAX_RECOVERY_ATTEMPTS) {
            systemMessage(i18n.t("director.recovery.exhausted", { shot: label, tried: [...previous.tried, currentModel].map(modelOptionName).filter((v, i, a) => a.indexOf(v) === i).join(", ") }));
            return "exhausted";
        }

        const tried = previous.tried.includes(currentModel) ? previous.tried : [...previous.tried, currentModel];
        const refs = referencesOf(node, api);
        const attempt = previous.attempts + 1;
        const metadata: Record<string, unknown> = {};
        let nextModel: string | null = null;
        let promptRewritten = false;

        // AUDIO: voice identity rules. It retries once with the same model; after that it only changes within the same family
        // (same voice = same timbre in OpenAI TTS). If no alternative preserves the voice, it stops and warns: the voice is never changed silently.
        if (kind === "audio") {
            const isDialogue = node.metadata?.audioKind === "dialogue" || Boolean(node.metadata?.audioVoice);
            const available = selectableModelsByCapability(config, "audio");
            const fallback = previous.attempts === 0 ? currentModel : isDialogue ? voiceFallbackModel(currentModel, available.filter((m) => !tried.includes(m))) : pickAudioFallback(currentModel, available, tried);
            if (!fallback) {
                systemMessage(i18n.t("director.recovery.voiceExhausted", { shot: label, tried: tried.map(modelOptionName).join(", ") }));
                return "exhausted";
            }
            saveRecovery(node.id, { tried: fallback !== currentModel ? [...tried, fallback] : tried, attempts: attempt, lastReason: reason.text });
            loadingSince.delete(node.id);
            api.applyOps([
                { type: "update_node", id: node.id, metadata: { ...(fallback !== currentModel ? { model: fallback } : {}), status: "idle", errorDetails: undefined } },
                { type: "run_generation", nodeId: node.id, mode: "audio" },
            ]);
            systemMessage(i18n.t(fallback === currentModel ? "director.recovery.retrySame" : "director.recovery.retrying", { shot: label, from: currentName, to: modelOptionName(fallback), reason: reason.text, attempt, max: MAX_RECOVERY_ATTEMPTS }));
            return "retried";
        }

        // Repeated content block → rewrite the prompt with the Director's model (and keep the permissive model)
        if (reason.code === "moderation" && previous.moderationHits && previous.moderationHits >= 1 && !previous.promptRewritten) {
            try {
                const original = String(node.metadata?.prompt || node.metadata?.composerContent || "");
                const rewritten = original ? await completeWithDirectorModel(SANITIZE_INSTRUCTIONS, original) : "";
                if (rewritten && rewritten.length > 10) {
                    metadata.prompt = rewritten;
                    metadata.composerContent = rewritten;
                    promptRewritten = true;
                }
            } catch {
                /* no Director model: continue with just the model change */
            }
        }
        // Interrupted generation: retried as is. Rate limit or timeout: the first time it retries with the same model
        const keepModel = reason.code === "interrupted" || ((reason.code === "rateLimit" || reason.code === "timeout") && previous.attempts === 0 && !stuck);
        if (!keepModel && !promptRewritten) {
            const spec = currentDirectorProject()?.shots?.find((shot) => shot.nodeId === node.id);
            const seconds = Number(node.metadata?.seconds) || spec?.seconds;
            const lipSync = Boolean(spec?.dialogue?.some((line) => line.lipSync)) || (kind === "video" && refs.audios > 0);
            const size = String(node.metadata?.size || "");
            const aspect = /^(4:3|3:4|21:9)$/.test(size) ? size : undefined;
            nextModel = pickFallbackModel(kind, refs, tried, reason.code, { seconds, lipSync, aspect });
        } else if (promptRewritten) nextModel = currentModel;
        if (!nextModel && !keepModel) {
            systemMessage(i18n.t("director.recovery.exhausted", { shot: label, tried: tried.map(modelOptionName).join(", ") }));
            return "exhausted";
        }
        const target = nextModel || currentModel;
        if (target !== currentModel) {
            metadata.model = target;
            // The plan reflects the actual model the shot was generated with (selection, checks and documentation)
            const project = currentDirectorProject();
            if (project?.shots?.some((shot) => shot.nodeId === node.id)) useDirectorStore.getState().updateProject(project.id, { shots: project.shots.map((shot) => (shot.nodeId === node.id ? { ...shot, model: modelOptionName(target), why: `${shot.why || ""} → automatic recovery: ${reason.text}`.trim() } : shot)) });
        }
        // Format/duration: if the new model doesn't support the requested duration, the script adjusts it on its own (params.limits)

        saveRecovery(node.id, {
            tried: target !== currentModel ? [...tried, target] : tried,
            attempts: attempt,
            moderationHits: (previous.moderationHits || 0) + (reason.code === "moderation" ? 1 : 0),
            promptRewritten: previous.promptRewritten || promptRewritten,
            lastReason: reason.text,
            lastRaw: String(node.metadata?.errorDetails || "").slice(0, 400) || undefined,
        });
        loadingSince.delete(node.id);

        const ops: CanvasAgentOp[] = [
            { type: "update_node", id: node.id, metadata: { ...metadata, status: "idle", errorDetails: undefined } },
            { type: "run_generation", nodeId: node.id, mode: kind, prompt: typeof metadata.prompt === "string" ? metadata.prompt : undefined },
        ];
        api.applyOps(ops);

        const params = { shot: label, from: currentName, to: modelOptionName(target), reason: reason.text, attempt, max: MAX_RECOVERY_ATTEMPTS };
        if (stuck) systemMessage(i18n.t("director.recovery.stuck", params));
        else if (promptRewritten) systemMessage(i18n.t("director.recovery.promptRewritten", params));
        else if (keepModel) systemMessage(i18n.t("director.recovery.retrySame", params));
        else systemMessage(i18n.t("director.recovery.retrying", params));
        return "retried";
    } finally {
        running.delete(node.id);
    }
}

/** Clears the watch state (when switching projects). */
export function resetRecoveryWatch() {
    loadingSince.clear();
    running = new Set();
}
