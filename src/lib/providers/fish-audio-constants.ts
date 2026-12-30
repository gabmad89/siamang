// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Dependency-free Fish Audio constants (used by the settings store and the provider scripts).
export const FISH_AUDIO_BASE_URL = "https://api.fish.audio";
/** TTS models documented at docs.fish.audio (models-overview, 2026-09-18). */
export const FISH_AUDIO_MODELS = ["s2.1-pro", "s2.1-pro-free", "s2-pro", "s1", "drama-3-preview"];

export function isFishAudioBaseUrl(baseUrl: string | undefined): boolean {
    return /fish\.audio/i.test(baseUrl || "");
}

/** Fish Audio model names (without channel): s1, s2-pro, s2.1-pro… */
export function isFishAudioModelName(model: string | undefined): boolean {
    const name = (model || "").split("::").pop() || "";
    return FISH_AUDIO_MODELS.includes(name.toLowerCase());
}

/** Fish Audio voice IDs are 32 hexadecimal characters. */
export function isFishVoiceId(value: string | undefined): boolean {
    return /^[0-9a-f]{32}$/i.test((value || "").trim());
}
