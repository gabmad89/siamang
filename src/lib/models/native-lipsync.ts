// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// NATIVE lip sync (1.9.82): the video model receives the voice (Fish Audio) as a reference and returns the clip already synced.
// It is not synced in the Timeline: the Timeline is for assembling several clips or music.
//  · wan2.5/2.6 image→video: the provider docs wan2.6 “If audio is shorter than video duration, the first part of the video will have sound”
//    → the returned clip carries the voice; Alibaba “The model generates the video using this audio”.
//  · wan2.7 (1.9.102): “driving audio, synchronized with on-screen actions”, free duration 2–15 s; goes first (Director, dubbing and UGC).
//  · SkyReels V4: moves the mouth but returns the video MUTE (no audio track).
import { bareModelName } from "@/lib/models/model-capabilities";

/** Preference order of native lip sync models. */
const NATIVE_LIPSYNC_ORDER = ["wan2.7", "wan2.6", "wan2.6-i2v", "wan2.6-i2v-flash", "wan2.5-i2v-preview", "wan2.5-preview"];
/** Durations supported by Wan 2.5/2.6 (seconds). */
const WAN_DURATIONS = [5, 10, 15];

/** true if the model generates the video using the reference voice and the returned clip includes it (wan2.5/2.6 image→video and wan2.7). */
export function embedsReferenceAudio(model: string | undefined): boolean {
    const name = bareModelName(String(model || "")).toLowerCase();
    return /^wan2\.(5|6)(?!.*(videoedit|r2v|t2v-only))/.test(name) || name === "wan2.7";
}

/** SkyReels V4: syncs the lips with the audio but the mp4 arrives with no sound track. */
export function returnsSilentWithAudio(model: string | undefined): boolean {
    return /^skyreels-v4/.test(bareModelName(String(model || "")).toLowerCase());
}

/** Best native lip sync model among the available ones (`channel::model` values), or undefined if there is none. */
export function pickNativeLipSyncModel(models: string[]): string | undefined {
    const byName = new Map(models.map((model) => [bareModelName(model).toLowerCase(), model]));
    for (const name of NATIVE_LIPSYNC_ORDER) {
        const model = byName.get(name);
        if (model) return model;
    }
    return models.find((model) => embedsReferenceAudio(model));
}

/** Models with free duration (wan2.7: 2–15 s); null → only the fixed Wan durations are supported. */
function freeDurationRange(model: string | undefined): { min: number; max: number } | null {
    return bareModelName(String(model || "")).toLowerCase() === "wan2.7" ? { min: 2, max: 15 } : null;
}

/**
 * Shot duration so the voice fits.
 *  · wan2.7: voice + 0.7 s rounded up (a 13 s clip instead of 15 with a mute ending).
 *  · Wan 2.5/2.6: the smallest of 5/10/15 s that fits the voice (+0.3 s margin).
 */
export function nativeLipSyncSeconds(voiceSeconds: number, model?: string): number {
    const range = freeDurationRange(model);
    if (range) return Math.min(range.max, Math.max(range.min, Math.ceil((Number(voiceSeconds) || 0) + 0.7)));
    const needed = Math.max(0, Number(voiceSeconds) || 0) + 0.3;
    return WAN_DURATIONS.find((seconds) => seconds >= needed) ?? WAN_DURATIONS[WAN_DURATIONS.length - 1];
}
