// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Video model selection by shot REQUIREMENTS (intent) → documented real capabilities (the media gateway spec sheets).
// First, anything that fails an essential requirement is excluded; then it is scored by identity/continuity, sound, cost and latency.
import { bareModelName, findModelCapabilities, supportsReferenceRole, type ModelCapabilities } from "@/lib/models/model-capabilities";
import { embedsReferenceAudio, returnsSilentWithAudio } from "@/lib/models/native-lipsync";

export type ShotRequirements = {
    /** Number of bible characters present */
    characters: number;
    /** Available views per character (maximum): 1 = portrait only, ≥2 = portrait + derived views */
    viewsPerCharacter: number;
    /** Has a keyframe (first_frame) */
    keyframe: boolean;
    /** Last frame required (exact continuity with the next shot) */
    lastFrame?: boolean;
    /** A previously generated dialogue audio will be sent (audio_url) */
    dialogueAudio?: boolean;
    /** Audio nativo deseado */
    nativeAudio?: "none" | "ambience" | "full";
    seconds?: number;
    /** "16:9" | "9:16" | "1:1" | "21:9"… */
    aspect?: string;
    /** Referencias de escenario/estilo conectadas */
    locationRefs?: boolean;
    /** Voice flow: native (the video model generates the voice), externalLipSync (TTS as audio_url), external (TTS on a separate track) */
    voiceMode?: "native" | "externalLipSync" | "external";
    /** Number of takes in the sequence if generating in a single request (kling-v3 multi_shot: ≤6 takes, ≤15 s) */
    sequenceShots?: number;
    /** The same character speaks in more than one shot (the native voice is not preserved between generations) */
    speakerAcrossShots?: boolean;
};

/**
 * NATIVE voice documented in the media gateway (text → video with voice): kling-v3 (`audio: true`; official singer example) and seedance-2.x
 * (`generate_audio`; official example "a person speaking"). No provider documents control over the identity, language or timbre of that voice:
 * the same voice is only guaranteed WITHIN one generation (kling-v3 multi_shot).
 */
export function nativeVoiceCapable(model: string): boolean {
    return /^kling-v3$|^seedance-2/.test(bareModelName(model).toLowerCase());
}

export type ModelChoice = { model: string; ok: boolean; score: number; reasons: string[]; notes: string[] };

/** Relative cost/latency documented by Utopia (estimate: 1 = baseline; see report). No data → 1. */
const RELATIVE_COST: Record<string, { cost: number; latency: number }> = {
    "kling-v3": { cost: 1, latency: 1 },
    "kling-v3-omni": { cost: 1.2, latency: 1.1 },
    "seedance-2.0": { cost: 1.1, latency: 1 },
    "seedance-2.0-fast": { cost: 0.7, latency: 0.7 },
    "seedance-2.0-mini": { cost: 0.5, latency: 0.6 },
    "seedance-2.5": { cost: 1.3, latency: 1.2 },
    "seedance-1-5-pro": { cost: 0.6, latency: 0.8 },
    "veo3.1-fast": { cost: 1.2, latency: 1 },
    "veo3.1-quality": { cost: 2, latency: 1.6 },
    "veo3.1-lite": { cost: 0.6, latency: 0.7 },
    "wan2.6-i2v-flash": { cost: 0.6, latency: 0.6 },
    "wan2.5-preview": { cost: 0.7, latency: 0.8 },
    "wan3.0-video": { cost: 1.1, latency: 1.1 },
    "MiniMax-Hailuo-2.3": { cost: 0.6, latency: 0.7 },
    "sora-2": { cost: 1.4, latency: 1.5 },
    "sora-2-pro": { cost: 2.5, latency: 2 },
    "grok-imagine-video": { cost: 0.5, latency: 0.5 },
};

function hasAudioIn(caps: ModelCapabilities | null, name: string) {
    if (caps?.audio) return true;
    return /wan2\.5|wan2\.6|wan3\.0|seedance-2|skyreels-v4|wan2\.7$|minimax-h3$|minimax-h3-max/.test(name);
}
/** Models that document audio input (video script v21). */
export const AUDIO_INPUT_MODEL_RE = /wan2\.5|wan2\.6|wan3\.0|seedance-2|skyreels-v4|wan2\.7$|minimax-h3$|minimax-h3-max/;

/** Scores a model against the requirements. `ok=false` when it fails an essential requirement (it is excluded). */
export function evaluateVideoModel(model: string, req: ShotRequirements): ModelChoice {
    const name = bareModelName(model);
    const lower = name.toLowerCase();
    const caps = findModelCapabilities(name, "video");
    const reasons: string[] = [];
    const notes: string[] = [];
    let score = 0;
    let ok = true;
    const fail = (why: string) => {
        ok = false;
        reasons.push(why);
    };
    // Documented restrictions the family spec sheet doesn't distinguish (the provider docs/veo3): quality without reference mode, lite without images
    const veoQuality = /^veo3\.1-quality/.test(lower);
    const veoLite = /^veo3\.1-lite/.test(lower);
    if (veoLite && (req.keyframe || req.characters > 0)) fail("noImageInput");
    // Identidad de personajes
    if (req.characters > 0) {
        const roleOk = veoQuality ? false : supportsReferenceRole(caps, "character");
        const multiView = /^kling-v3$/.test(lower);
        if (roleOk === false && !req.keyframe) fail("noIdentityReference");
        else if (roleOk === false && req.keyframe) {
            notes.push("identityOnlyViaKeyframe");
            score += 1;
        } else if (multiView && req.viewsPerCharacter >= 2) {
            score += 6;
            notes.push("elementListMultiView");
        } else if (roleOk) {
            score += req.characters >= 2 ? 3 : 4;
            notes.push("singleViewReference");
        } else {
            notes.push("identityUndocumented");
            score += 1;
        }
        if (req.characters >= 2 && !multiView && roleOk !== true && !req.keyframe) fail("twoCharactersNeedControl");
    }
    if (req.keyframe) {
        const first = supportsReferenceRole(caps, "first_frame");
        if (first === false) fail("noFirstFrame");
        else score += 2;
    }
    if (req.lastFrame) {
        const last = supportsReferenceRole(caps, "last_frame");
        if (last === false) fail("noLastFrame");
        else if (last) score += 2;
    }
    if (req.locationRefs && supportsReferenceRole(caps, "location") === false) notes.push("locationRefDropped");
    // Sonido
    if (req.dialogueAudio) {
        if (!hasAudioIn(caps, lower)) fail("noAudioInput");
        else if (embedsReferenceAudio(lower)) {
            // NATIVE lip sync (wan2.5/2.6/2.7 image→video with audio_url): the model itself moves the mouth and the clip comes out with the voice inside
            score += 10;
            notes.push("nativeLipSyncAudioInClip");
        } else if (returnsSilentWithAudio(lower)) {
            // SkyReels: moves the mouth but returns the video MUTE → you'd have to sync it afterwards (it never looks natural)
            fail("silentOutputNeedsPostSync");
        } else {
            score += 3;
            notes.push(caps?.lipSync === "partial" ? "lipSyncPartial" : "audioInputDocumentedNoLipSyncGuarantee");
            if (/seedance-2/.test(lower) && req.keyframe) fail("seedanceAudioExcludesFrames");
        }
    }
    // Flujo de voz
    if (req.voiceMode === "native") {
        if (!nativeVoiceCapable(lower)) fail("noNativeVoice");
        else {
            score += 3;
            notes.push("nativeVoiceNoIdentityControl");
            if (/^kling-v3$/.test(lower) && (req.sequenceShots || 0) >= 2) {
                score += 3;
                notes.push("multiShotKeepsVoiceWithinGeneration");
            }
            if (req.speakerAcrossShots && !((req.sequenceShots || 0) >= 2 && /^kling-v3$/.test(lower))) notes.push("nativeVoiceChangesBetweenShots");
        }
    }
    if (req.nativeAudio === "none") {
        if (caps?.audioOut === "yes") notes.push("nativeAudioCannotBeDisabled");
        else score += 1;
    } else if (req.nativeAudio === "ambience" || req.nativeAudio === "full") {
        if (caps?.audioOut === "no") fail("noNativeAudio");
        else if (caps?.audioOut === "yes" || caps?.audioOut === "optional") score += 2;
        else notes.push("nativeAudioUndocumented");
    }
    // Duration and format
    if (req.seconds) {
        if (caps?.durations?.length && !caps.durations.includes(req.seconds)) {
            const nearest = caps.durations.reduce((a, b) => (Math.abs(b - req.seconds!) < Math.abs(a - req.seconds!) ? b : a));
            if (Math.abs(nearest - req.seconds) > 2) fail("durationUnsupported");
            else notes.push("durationSnapped");
            // If the possible duration is much longer than requested, the shot ends up with padding (or a mute ending): penalize
            if (nearest - req.seconds >= 1.5) score -= 3;
        } else if (caps?.durationRange && (req.seconds < caps.durationRange.min || req.seconds > caps.durationRange.max)) fail("durationUnsupported");
    }
    if (req.aspect && caps?.aspectRatios?.length && !caps.aspectRatios.includes(req.aspect) && req.aspect !== "auto") {
        if (/^(21:9|4:3|3:4|1:1)$/.test(req.aspect)) notes.push("aspectSnapped");
        else fail("aspectUnsupported");
    }
    // Coste y latencia (menor es mejor)
    const rel = RELATIVE_COST[name] || { cost: 1, latency: 1 };
    score += (1.5 - rel.cost) * 1.5 + (1.5 - rel.latency);
    if (!caps) notes.push("noCapabilitySheet");
    return { model, ok, score: Math.round(score * 10) / 10, reasons, notes };
}

/** Sorts the available models: first those meeting all requirements, by score. */
export function rankVideoModels(available: string[], req: ShotRequirements): ModelChoice[] {
    return available.map((m) => evaluateVideoModel(m, req)).sort((a, b) => Number(b.ok) - Number(a.ok) || b.score - a.score);
}

/** Shot requirements from its specification and the bible (number of views per character). */
export function requirementsFor(spec: { characters?: string[]; keyframeNodeId?: string; seconds?: number; dialogue?: Array<{ lipSync?: boolean }>; audio?: { native?: "none" | "ambience" | "full"; voiceMode?: "native" | "external" | "externalLipSync" }; location?: string }, viewsPerCharacter: number, aspect?: string): ShotRequirements {
    const lipSync = Boolean(spec.dialogue?.some((l) => l.lipSync));
    const voiceMode = spec.audio?.voiceMode || (spec.dialogue?.length ? (lipSync ? "externalLipSync" : "external") : undefined);
    return {
        characters: spec.characters?.length || 0,
        viewsPerCharacter,
        keyframe: Boolean(spec.keyframeNodeId),
        dialogueAudio: voiceMode === "externalLipSync",
        voiceMode,
        nativeAudio: spec.audio?.native || (spec.dialogue?.length ? (voiceMode === "native" ? "full" : "none") : undefined),
        seconds: spec.seconds,
        aspect,
        locationRefs: Boolean(spec.location),
    };
}

/**
 * Fallback voice when a TTS model fails: only within the same family (same voice = same timbre in OpenAI TTS; same reference_id in Fish Audio).
 * Changing family breaks voice identity: null is returned and the Director must warn.
 */
export function voiceFallbackModel(model: string, available: string[]): string | null {
    const name = bareModelName(model).toLowerCase();
    const names = available.map((m) => [m, bareModelName(m).toLowerCase()] as const);
    const openai = /^(gpt-4o-mini-tts|tts-1)/;
    // Fish Audio: the voice is the reference_id, shared by all its models → changing model preserves identity
    const fish = /^(s1|s2-pro|s2\.1-pro|s2\.1-pro-free|drama-3-preview)$/;
    if (!openai.test(name) && !fish.test(name)) return null;
    const ladder = fish.test(name) ? ["s2.1-pro", "s2-pro", "s2.1-pro-free", "s1", "drama-3-preview"] : name.startsWith("gpt-4o-mini-tts") ? ["gpt-4o-mini-tts", "gpt-4o-mini-tts-2025-12-15", "gpt-4o-mini-tts-2025-03-20", "tts-1-hd", "tts-1"] : ["tts-1-hd", "tts-1", "gpt-4o-mini-tts"];
    for (const candidate of ladder) {
        const hit = names.find(([, n]) => n === candidate && n !== name);
        if (hit) return hit[0];
    }
    return null;
}
