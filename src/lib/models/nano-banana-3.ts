// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Nano Banana 3 (Gemini, via Media Gateway · 1.9.170): image model with precise editing. SIAMANG uses it for what it does best:
//  · generate at 1K/2K/4K/8K in 14 formats (including 1:4, 4:1, 1:8 and 8:1), with transparent background, reasoning and Google search;
//  · “Edit region” with a native mask (only changes what is painted);
//  · image tools: Remove background, Split into layers and AI upscale (2K/4K/8K).
// Provider ids: gemini-nano-banana-3 (official: mask, layers, n 1–4) and nano-banana-3-ext (cheaper: no mask or layers).
import { bareModelName } from "@/lib/models/model-capabilities";
import { modelOptionName, selectableModelsByCapability, type AiConfig } from "@/stores/use-config-store";

export const NB3_OFFICIAL = "gemini-nano-banana-3";
export const NB3_EXT = "nano-banana-3-ext";
export const NB3_THINKING_LEVELS = ["minimal", "medium", "high"] as const;
export type Nb3Thinking = (typeof NB3_THINKING_LEVELS)[number];

/** true if the model is Nano Banana 3 (official or ext, with or without channel prefix). */
export function isNanoBanana3(model: string | undefined): boolean {
    return /^(gemini-)?nano-banana-3(-ext)?$/i.test(bareModelName(model || ""));
}

/** true if it is the official variant (the only one that supports mask and layers). */
export function isNanoBanana3Official(model: string | undefined): boolean {
    return bareModelName(model || "").toLowerCase() === NB3_OFFICIAL;
}

/**
 * Nano Banana 3 available in the user's providers (full selector value, “channel::model”).
 * `official`: only the official variant (mask, layers). Otherwise the official one and, if there is none, the ext.
 */
export function findNanoBanana3(config: AiConfig, options?: { official?: boolean }): string | null {
    const models = selectableModelsByCapability(config, "image");
    const official = models.find((model) => modelOptionName(model).toLowerCase() === NB3_OFFICIAL);
    if (official || options?.official) return official || null;
    return models.find((model) => /^(gemini-)?nano-banana-3-ext$/i.test(modelOptionName(model))) || null;
}

/** Approximate pixels of an upscale: 2K/4K/8K on the long side, without exceeding 2× (2K) or 4× (4K/8K) the original image. */
export function nb3UpscaleSize(width: number, height: number, tier: "2k" | "4k" | "8k"): { width: number; height: number } {
    const target = tier === "8k" ? 8192 : tier === "4k" ? 4096 : 2048;
    const maxScale = tier === "2k" ? 2 : 4;
    const scale = Math.max(1, Math.min(maxScale, target / Math.max(width, height)));
    return { width: Math.round(width * scale), height: Math.round(height * scale) };
}
