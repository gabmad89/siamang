// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Estimated image output (1.9.36): Format (aspect ratio) + Resolution (1K/2K/4K) → actual pixels that will be requested,
// using the same arithmetic as `resolveSize` (services/api/image.ts). Previously Quality, Size W×H and “16:9(2k)” wrote the same
// `size` and overwrote each other. Mapping: 1K = quality low, 2K = medium, 4K = high (base 1024/2048/2880 px on the side of the equivalent square).
import type { ModelCapabilities } from "@/lib/models/model-capabilities";

/** 1.9.170: "8k" only for models that document it (Nano Banana 3). */
export type ImageTier = "1k" | "2k" | "4k" | "8k";

const TIER_BASE: Record<ImageTier, number> = { "1k": 1024, "2k": 2048, "4k": 2880, "8k": 8192 };
/** Resolution level → `quality` value the scripts understand. */
export const TIER_QUALITY: Record<ImageTier, string> = { "1k": "low", "2k": "medium", "4k": "high", "8k": "ultra" };
/** `quality` (including the inherited standard/hd) → level. */
const QUALITY_TIER: Record<string, ImageTier> = { low: "1k", standard: "1k", "1k": "1k", medium: "2k", hd: "2k", "2k": "2k", high: "4k", "4k": "4k", ultra: "8k", "8k": "8k" };
const STEP = 16;
const MAX_EDGE = 3840;
const MAX_PIXELS = 8294400;

/** Resolution level of a quality value, or null (auto / unknown). */
export function qualityTier(quality: string | undefined): ImageTier | null {
    return QUALITY_TIER[(quality || "").trim().toLowerCase()] || null;
}

/** Level that corresponds to some pixels (long side ≥ 3000 → 4K, ≥ 1600 → 2K). */
function tierForSize(width: number, height: number): ImageTier {
    const longEdge = Math.max(width, height);
    return longEdge >= 6000 ? "8k" : longEdge >= 3000 ? "4k" : longEdge >= 1600 ? "2k" : "1k";
}

/** “16:9” → { width: 16, height: 9 }, or null if it isn't a valid ratio. */
export function parseRatio(ratio: string): { width: number; height: number } | null {
    const parts = ratio.split(":");
    if (parts.length !== 2) return null;
    const width = Number(parts[0]);
    const height = Number(parts[1]);
    return !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0 ? null : { width, height };
}

/** “1824x1024” → { width, height }, or null. */
export function parseExactSize(size: string): { width: number; height: number } | null {
    const match = size.trim().match(/^(\d+)x(\d+)$/i);
    return match ? { width: Number(match[1]), height: Number(match[2]) } : null;
}

/** Pixels that will be requested for an aspect ratio and a level (no level: 1024 short side). null if they exceed the limits (3840 px / 8.3 MP). */
export function sizeForRatio(ratio: string, tier: ImageTier | null): { width: number; height: number } | null {
    const parsed = parseRatio(ratio);
    if (!parsed) return null;
    const landscape = parsed.width >= parsed.height;
    const aspect = landscape ? parsed.width / parsed.height : parsed.height / parsed.width;
    let longEdge: number;
    let shortEdge: number;
    if (tier) {
        const area = TIER_BASE[tier] * TIER_BASE[tier];
        longEdge = Math.floor(Math.sqrt(area * aspect) / STEP) * STEP;
        shortEdge = Math.round(longEdge / aspect / STEP) * STEP;
    } else {
        shortEdge = 1024;
        longEdge = Math.round((shortEdge * aspect) / STEP) * STEP;
    }
    const width = landscape ? longEdge : shortEdge;
    const height = landscape ? shortEdge : longEdge;
    // 8K (Nano Banana 3: up to ~67 MP) doesn't go through the generic limits of 3840 px / 8.3 MP
    if (tier === "8k") return { width, height };
    return Math.max(width, height) > MAX_EDGE || width * height > MAX_PIXELS ? null : { width, height };
}

/** Aspect ratio from the list closest to a given pixel count. */
export function closestRatio(width: number, height: number, ratios: string[]): string | null {
    const target = width / Math.max(1, height);
    let best: string | null = null;
    let bestDiff = Number.POSITIVE_INFINITY;
    for (const ratio of ratios) {
        const parsed = parseRatio(ratio);
        if (!parsed) continue;
        const diff = Math.abs(parsed.width / parsed.height - target);
        if (diff < bestDiff) {
            bestDiff = diff;
            best = ratio;
        }
    }
    return best;
}

export type OutputEstimate = {
    width: number;
    height: number;
    megapixels: number;
    tier: ImageTier;
    /** Print size in cm at 300 ppi (photo) */
    printCm300: { width: number; height: number };
    /** Print size in cm at 150 ppi (poster) */
    printCm150: { width: number; height: number };
    /** Recommended use: web · social / HD · screen / UHD · print */
    use: "web" | "hd" | "print";
};

/** Megapixels, level, recommended use and print size in cm for a given pixel count. */
export function describeOutput(width: number, height: number): OutputEstimate {
    const cm = (pixels: number, dpi: number) => Math.round((pixels / dpi) * 2.54);
    const longEdge = Math.max(width, height);
    return {
        width,
        height,
        megapixels: Math.round((width * height) / 1e5) / 10,
        tier: tierForSize(width, height),
        printCm300: { width: cm(width, 300), height: cm(height, 300) },
        printCm150: { width: cm(width, 150), height: cm(height, 150) },
        use: longEdge >= 3000 ? "print" : longEdge >= 1600 ? "hd" : "web",
    };
}

/** Levels documented by the model card (1K/2K/4K or MP resolutions), or null if none documented. */
export function supportedTiers(caps: ModelCapabilities | null | undefined): ImageTier[] | null {
    const resolutions = caps?.resolutions || [];
    const tiers = new Set<ImageTier>();
    for (const resolution of resolutions) {
        const value = resolution.toLowerCase();
        if (/^(0\.5k|1k|1mp)$/.test(value)) tiers.add("1k");
        else if (/^(1\.5k|2k|2mp|3mp|4mp)$/.test(value)) tiers.add("2k");
        else if (/^(3k|4k)$/.test(value)) tiers.add("4k");
        else if (/^8k$/.test(value)) tiers.add("8k");
    }
    return tiers.size ? (["1k", "2k", "4k", "8k"] as ImageTier[]).filter((tier) => tiers.has(tier)) : null;
}
