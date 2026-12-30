// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Per-model capability cards: which references it accepts (image / video / audio) and with what limits,
// durations, resolutions, formats and "non-intuitive" rules. Feeds the model selector chips,
// the model card, the pre-generation check and the translation of provider errors.
import { CAPABILITY_ENTRIES } from "./model-capabilities-data";

export type ImageInputCaps = { max: number | null; minPx: number | null; maxPx: number | null; maxMB: number | null; formats: string[]; roles: string[] };
export type VideoInputCaps = { max: number | null; minSeconds: number | null; maxSeconds: number | null; formats: string[]; maxMB: number | null };
export type AudioInputCaps = { max: number | null; maxSeconds: number | null; formats: string[] };

export type CapabilityEntry = {
    kind: "image" | "video";
    models: string[];
    family: string;
    docUrl: string;
    image: ImageInputCaps | null;
    video: VideoInputCaps | null;
    audio: AudioInputCaps | null;
    durations?: number[] | null;
    durationRange?: { min: number; max: number } | null;
    /** Documented default duration (s) */
    defaultDuration?: number | null;
    resolutions: string[];
    aspectRatios: string[];
    audioOut?: "yes" | "no" | "optional" | null;
    /** Audio-driven lip sync: "documented" = the docs promise it literally (SkyReels V4 “audio-driven lip-sync”);
     *  "partial" = the docs mention audio guiding the action/voice without promising lips (wan2.7 “driving audio”, MiniMax-H3 “Character speaks… Voice references audio 1”) */
    lipSync?: "documented" | "partial" | null;
    maxCount?: number | null;
    transparent?: boolean | null;
    /** Note codes translated in models.notes.* */
    notes: string[];
    /** "What it's for" code translated in models.bestFor.* */
    bestFor: string;
};

export type ModelCapabilities = CapabilityEntry & { id: string; exact: boolean };

const byId = new Map<string, CapabilityEntry>();
for (const entry of CAPABILITY_ENTRIES) for (const model of entry.models) byId.set(model.toLowerCase(), entry);

/** “Clean” name of the model (without the `canal::` channel prefix or provider suffixes). */
export function bareModelName(model: string) {
    const name = (model || "").split("::").pop() || "";
    return name.replace(/\s*[·(].*$/, "").trim();
}

/** Model card, by exact id or by the closest family (exact=false). */
export function findModelCapabilities(model: string | undefined, kind?: "image" | "video"): ModelCapabilities | null {
    const id = bareModelName(model || "").toLowerCase();
    if (!id) return null;
    const exact = byId.get(id);
    if (exact && (!kind || exact.kind === kind)) return { ...exact, id, exact: true };
    // Prefix matching ONLY for variants of the same model ("kling-v3-omni-pro" → "kling-v3-omni"; "seedance-2.0-face" → "seedance-2.0").
    // 1.9.161: before, a common 6-letter prefix was enough, and kling-v4 inherited kling-v3's 15 s (it supports 30 s). A model without a
    // card of its own no longer inherits another's limits: it's shown and sent without clipping, and the provider decides.
    let best: { entry: CapabilityEntry; score: number } | null = null;
    for (const entry of CAPABILITY_ENTRIES) {
        if (kind && entry.kind !== kind) continue;
        for (const candidate of entry.models) {
            const c = candidate.toLowerCase();
            const score = id.startsWith(c + "-") || id.startsWith(c + "_") ? c.length : 0;
            if (score > 0 && (!best || score > best.score)) best = { entry, score };
        }
    }
    return best ? { ...best.entry, id, exact: false } : null;
}


/** All cards of a type (to suggest compatible models). */
export function listCapabilities(kind: "image" | "video") {
    return CAPABILITY_ENTRIES.filter((entry) => entry.kind === kind);
}

export type ReferenceSummary = { images: number; videos: number; audios: number; /** Explicit roles of connected images (first_frame, character…) */ roles?: string[] };

/** Utopia reference roles → names used by each model's cards/documentation. */
const ROLE_SYNONYMS: Record<string, string[]> = {
    first_frame: ["first_frame", "start_frame"],
    last_frame: ["last_frame", "end_frame"],
    character: ["reference", "reference_image", "element_reference", "element", "character", "asset"],
    location: ["reference", "reference_image", "asset"],
    style: ["reference", "reference_image", "asset"],
};

/** Does the model support this image role? true/false per the card; null if the card doesn't document roles. */
export function supportsReferenceRole(caps: ModelCapabilities | null, role: string): boolean | null {
    if (!caps || !caps.image) return caps ? false : null;
    const documented = caps.image.roles || [];
    if (!documented.length) return null;
    const wanted = ROLE_SYNONYMS[role] || [role];
    return documented.some((r) => wanted.includes(r.toLowerCase()));
}

/** Does the model accept what's connected? Returns the list of reasons (codes) why not. */
export function incompatibilities(caps: ModelCapabilities | null, refs: ReferenceSummary): string[] {
    if (!caps) return [];
    const reasons: string[] = [];
    if (refs.videos > 0 && !caps.video) reasons.push("noVideoInput");
    if (refs.audios > 0 && !caps.audio) reasons.push("noAudioInput");
    if (refs.images > 0 && !caps.image) reasons.push("noImageInput");
    if (refs.images > 0 && caps.image?.max && refs.images > caps.image.max && !(refs.roles || []).length) {
        /* extra references with no role are trimmed (warning, not incompatibility) */
    }
    for (const role of Array.from(new Set(refs.roles || []))) if (supportsReferenceRole(caps, role) === false) reasons.push(`role:${role}`);
    return reasons;
}

export function durationLabel(caps: ModelCapabilities): string {
    if (caps.durations && caps.durations.length) return caps.durations.length > 4 ? `${caps.durations[0]}–${caps.durations[caps.durations.length - 1]} s` : caps.durations.map((d) => `${d} s`).join(" · ");
    if (caps.durationRange) return `${caps.durationRange.min}–${caps.durationRange.max} s`;
    return "";
}

export function resolutionLabel(caps: ModelCapabilities): string {
    const list = caps.resolutions.map((r) => r.toLowerCase().replace(/^(\d+)p$/, "$1p")).filter((r, i, a) => a.indexOf(r) === i);
    return list.length > 3 ? `${list[0]}…${list[list.length - 1]}` : list.join("/");
}

/** Compact limits received by the request scripts (params.limits) to apply the automatic adjustments. */
export type ModelLimits = {
    imageMax?: number;
    imageMinPx?: number;
    imageMaxPx?: number;
    imageMaxMB?: number;
    imageFormats?: string[];
    videoMaxSeconds?: number;
    videoMinSeconds?: number;
    durations?: number[];
    durationRange?: { min: number; max: number };
    /** Exact values the model accepts (with their spelling: "720P", "1080p", "4K"…) */
    resolutions?: string[];
    aspectRatios?: string[];
    maxCount?: number;
    /** true = supports transparent background; false = no; undefined = not documented */
    transparent?: boolean;
};

export function modelLimits(model: string | undefined, kind: "image" | "video"): ModelLimits | undefined {
    const caps = findModelCapabilities(model, kind);
    if (!caps) return undefined;
    const limits: ModelLimits = {};
    if (caps.image) {
        if (caps.image.max) limits.imageMax = caps.image.max;
        if (caps.image.minPx) limits.imageMinPx = caps.image.minPx;
        if (caps.image.maxPx) limits.imageMaxPx = caps.image.maxPx;
        if (caps.image.maxMB) limits.imageMaxMB = caps.image.maxMB;
        if (caps.image.formats.length) limits.imageFormats = caps.image.formats.map((f) => f.toLowerCase().replace("jpeg", "jpg"));
    }
    if (caps.video) {
        if (caps.video.maxSeconds) limits.videoMaxSeconds = caps.video.maxSeconds;
        if (caps.video.minSeconds) limits.videoMinSeconds = caps.video.minSeconds;
    }
    if (caps.durations?.length) limits.durations = caps.durations;
    if (caps.durationRange) limits.durationRange = caps.durationRange;
    if (caps.resolutions?.length) limits.resolutions = caps.resolutions;
    if (caps.aspectRatios?.length) limits.aspectRatios = caps.aspectRatios;
    if (caps.maxCount) limits.maxCount = caps.maxCount;
    if (caps.transparent === true || caps.transparent === false) limits.transparent = caps.transparent;
    return limits;
}
