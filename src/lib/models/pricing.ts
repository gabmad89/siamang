// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// ESTIMATED cost and time of a generation (1.9.37). The Media Gateway API does not return cost or expected time before generating
// (verified: /v1/models without prices); the source is the public pricing table (pricing-data.ts). After the task, /v1/tasks/{id}
// does include `credits_cost` and `actual_time` (1.9.53): the node stores the real cost and the estimate is only used before generating.
import { AUDIO_PRICES, CREDIT_USD, IMAGE_PRICES, LLM_PRICES, VIDEO_PRICES, type PriceRow, type PriceUnit } from "./pricing-data";

export { CREDIT_USD } from "./pricing-data";

export type CostEstimate = {
    credits: number;
    usd: number;
    /** Row of the table used (resolution, variant…) or "tokens" for LLM */
    spec: string;
    unit: PriceUnit;
    /** Key of the pricing table with which it was calculated */
    priceModel: string;
    /** false = there was no exact row for the request and the default or cheapest one was used */
    exact: boolean;
};

/** App/provider image names → row of the public table. */
const IMAGE_ALIASES: Record<string, string> = {
    "gpt-image-2": "gpt-image-2-ext",
    "gpt-image-2-ext": "gpt-image-2-ext",
    "gpt-image-2-official": "gpt-image-2-ext",
    "gpt-image-2.5-ext": "gpt-image-2.5-ext",
    "gpt-image-2.5-flare": "gpt-image-2.5-ext",
    "gpt-image-2.5-sunburst": "gpt-image-2.5-ext",
    "gpt-image-1-official": "gpt-image-2-ext",
    "gpt-image-1.5-official": "gpt-image-2-ext",
    "gemini-2.5-flash-image-preview": "nano-banana-ext",
    "gemini-2.5-flash-image-preview-official": "nano-banana-ext",
    "nano-banana-ext": "nano-banana-ext",
    "gemini-3-pro-image-preview": "nano-banana-pro-ext",
    "gemini-3-pro-image-preview-official": "nano-banana-pro-ext",
    "nano-banana-pro-ext": "nano-banana-pro-ext",
    "gemini-3.1-flash-image-preview": "nano-banana-2-ext",
    "gemini-3.1-flash-image-preview-official": "nano-banana-2-ext",
    "nano-banana-2-ext": "nano-banana-2-ext",
    "gemini-3.1-flash-lite-image": "nano-banana-2-lite-ext",
    "gemini-3.1-flash-lite-image-ext": "nano-banana-2-lite-ext",
    "nano-banana-2-lite": "nano-banana-2-lite-ext",
    "seedream-4.5": "seedream-4-5",
    "Seedream-4.5": "seedream-4-5",
    "seedream-4.0": "seedream-4-0",
    "Seedream-4.0": "seedream-4-0",
    "seedream-5.0-pro": "seedream-5-0-pro",
    "seedream-5.0-lite": "seedream-5-0-lite",
    "Seedream-5.0-lite": "seedream-5-0-lite",
    "flux-2-flex": "flux-2",
    "flux-kontext-max": "flux-kontext",
    "grok-imagine-1.5-gateway": "grok-imagine-1.5-ext",
    "grok-imagine-1.5-ext": "grok-imagine-1.5-ext",
    "grok-imagine-image": "grok-imagine-image",
    "grok-imagine-2.0-ext": "grok-imagine-2.0-ext",
    midjourney: "Midjourney",
};

/** App/provider video names → row of the public table. */
const VIDEO_ALIASES: Record<string, string> = {
    "sora-2": "Sora 2",
    "veo3.1-fast": "veo3.1-fast-official",
    "veo3.1-quality": "veo3.1-quality-official",
    "veo3.1-lite": "veo3.1-lite-ext",
    "happyhorse-1.0": "happyhorse",
};

/** Removes the channel prefix (`channel::model`). */
function stripChannel(model: string | undefined) {
    return (model || "").replace(/^[^:]*::/, "");
}

function normalizeKey(value: string) {
    return value.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

/** Price rows of the model: alias, exact name, without -official / -ext, with -ext and, lastly, comparing without symbols. */
function findPriceRows(table: Record<string, PriceRow[]>, model: string | undefined, aliases: Record<string, string>) {
    const name = stripChannel(model);
    const candidates = [aliases[name], name, name.replace(/-official$/, ""), name.replace(/-ext$/, ""), `${name}-ext`];
    for (const key of candidates) if (key && table[key]) return { key, rows: table[key] };
    const normalized = normalizeKey(name);
    for (const key of Object.keys(table)) if (normalizeKey(key) === normalized) return { key, rows: table[key] };
    return null;
}

/** App video quality ("720", "1080p", "4k"…) → table spec ("720P", "4K"); "" = auto. */
function resolutionSpec(quality: string | undefined) {
    const value = (quality || "").toLowerCase().replace(/p$/, "");
    if (!value || value === "auto") return "";
    if (value === "4k" || value === "2160") return "4K";
    if (value === "2k" || value === "1440") return "2K";
    return `${value}P`.toUpperCase();
}

/** First row that matches the lookup (exact); if none, the default one; if none, the cheapest. */
function pickPriceRow(rows: PriceRow[], wanted: string[], fallbacks: string[] = ["Predeterminado"]) {
    const lower = (value: string) => value.toLowerCase();
    for (const spec of wanted) {
        const row = rows.find((item) => lower(item[0]) === lower(spec));
        if (row) return { row, exact: true };
    }
    for (const spec of fallbacks) {
        const row = rows.find((item) => lower(item[0]) === lower(spec));
        if (row) return { row, exact: false };
    }
    const cheapest = [...rows].sort((a, b) => a[1] - b[1]);
    return cheapest.length ? { row: cheapest[0], exact: false } : null;
}

/** Cost of a video: cr/s × seconds (or per generation), with the row chosen by resolution, audio, image→video or reference video. */
export function estimateVideoCost(input: { model: string; seconds?: number | string; vquality?: string; audio?: boolean; imageToVideo?: boolean; referenceVideo?: boolean }): CostEstimate | null {
    const found = findPriceRows(VIDEO_PRICES, input.model, VIDEO_ALIASES);
    if (!found) return null;
    const seconds = Math.max(1, Number(input.seconds) || 5);
    const resolution = resolutionSpec(input.vquality);
    const wanted: string[] = [];
    if (input.referenceVideo && resolution) wanted.push(`${resolution}-refvideo`, `${resolution}-input`);
    if (input.audio && resolution) wanted.push(`${resolution}-audio`);
    if (input.audio) wanted.push("sound", "pro-sound", "audio");
    if (input.imageToVideo && resolution) wanted.push(`${resolution}-input`);
    if (resolution) wanted.push(resolution, resolution.toLowerCase());
    wanted.push("Predeterminado", "pro", "HD");
    const picked = pickPriceRow(found.rows, wanted);
    if (!picked) return null;
    const [spec, price, unit] = picked.row;
    const credits = unit === "seg" ? price * seconds : price;
    return { credits, usd: credits * CREDIT_USD, spec, unit, priceModel: found.key, exact: picked.exact };
}

/** Cost of an image by tier (1K/2K/4K) or by megapixels, × number of images. */
export function estimateImageCost(input: { model: string; tier?: string; megapixels?: number; count?: number; edit?: boolean }): CostEstimate | null {
    const found = findPriceRows(IMAGE_PRICES, input.model, IMAGE_ALIASES);
    if (!found) return null;
    const tier = (input.tier || "").toUpperCase();
    const megapixels = input.megapixels ? `${Math.min(4, Math.max(1, Math.ceil(input.megapixels)))}MP` : "";
    const wanted: string[] = [];
    if (megapixels) wanted.push(megapixels);
    if (tier) wanted.push(tier, `flare@${tier}`, `${tier}@low`);
    if (input.edit) wanted.push("edits", "region-edit");
    wanted.push("Predeterminado", "imagine", "1K", "1MP");
    const picked = pickPriceRow(found.rows, wanted);
    if (!picked) return null;
    const [spec, price, unit] = picked.row;
    const count = Math.max(1, input.count || 1);
    const credits = price * count;
    return { credits, usd: credits * CREDIT_USD, spec, unit: unit === "seg" ? "gen" : unit, priceModel: found.key, exact: picked.exact };
}

/** Cost of a music generation (suno / flowmusic · lyria); voice (TTS) is not in the table. */
export function estimateAudioCost(input: { model: string }): CostEstimate | null {
    const name = stripChannel(input.model).toLowerCase();
    const key = name.includes("suno") ? "suno" : name.includes("flowmusic") || name.includes("lyria") ? "flowmusic" : "";
    const rows = key ? AUDIO_PRICES[key] : null;
    if (!rows) return null;
    const picked = pickPriceRow(rows, ["music", "generate"]);
    if (!picked) return null;
    const [spec, credits, unit] = picked.row;
    return { credits, usd: credits * CREDIT_USD, spec, unit, priceModel: key, exact: picked.exact };
}

/** Cost of an LLM call: tokens × price per million; tokens read from cache go at the cache price (or the input price). */
export function estimateLlmCost(model: string, inputTokens: number, outputTokens: number, cachedTokens = 0): CostEstimate | null {
    const name = stripChannel(model);
    const price = LLM_PRICES[name] || LLM_PRICES[Object.keys(LLM_PRICES).find((key) => normalizeKey(key) === normalizeKey(name)) || ""];
    if (!price) return null;
    const cachedPrice = price.cached ?? price.in;
    const credits = ((inputTokens - cachedTokens) * price.in + cachedTokens * cachedPrice + outputTokens * price.out) / 1e6;
    return { credits, usd: credits * CREDIT_USD, spec: "tokens", unit: "gen", priceModel: name, exact: true };
}

/** “0.085 cr” (more decimals the smaller it is). */
export function formatCredits(credits: number) {
    const digits = credits >= 10 ? 1 : credits >= 1 ? 2 : 3;
    return `${credits.toLocaleString(undefined, { maximumFractionDigits: digits, minimumFractionDigits: 0 })} cr`;
}

/** “$0.009” */
export function formatUsd(usd: number) {
    const digits = usd >= 10 ? 1 : usd >= 1 ? 2 : 3;
    return `$${usd.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: 0 })}`;
}

/** “0.085 cr · $0.009” */
export function formatCost(cost: CostEstimate) {
    return `${formatCredits(cost.credits)} · ${formatUsd(cost.usd)}`;
}

// Rough time ranges per family (seconds), until measured durations are available (use-generation-stats-store).
const VIDEO_TIME_RANGES: Array<[RegExp, [number, number]]> = [
    [/sora-2-pro/i, [240, 600]],
    [/sora/i, [120, 360]],
    [/veo3\.1-quality/i, [120, 300]],
    [/veo/i, [60, 180]],
    [/kling-3\.0-turbo|kling.*turbo/i, [60, 150]],
    [/kling/i, [120, 300]],
    [/seedance-2\.5|seedance-2\.0$/i, [90, 240]],
    [/seedance/i, [60, 180]],
    [/minimax|hailuo/i, [90, 240]],
    [/wan3/i, [120, 300]],
    [/wan/i, [90, 240]],
    [/skyreels/i, [90, 240]],
    [/happyhorse/i, [90, 240]],
    [/pixverse/i, [60, 150]],
    [/vidu/i, [60, 180]],
    [/grok/i, [30, 120]],
    [/gemini-omni|omni/i, [60, 180]],
    [/flux-3-video/i, [60, 180]],
];
const IMAGE_TIME_RANGES: Array<[RegExp, [number, number]]> = [
    [/gpt-image/i, [30, 90]],
    [/nano-banana|gemini/i, [10, 40]],
    [/midjourney/i, [40, 120]],
    [/flux-2-max|seedream-5/i, [20, 60]],
];

/** Rough time [min, max] in seconds by type, model family and, for images, tier (2K ×1.4 · 4K ×2). */
export function typicalGenerationSeconds(kind: "image" | "video" | "audio" | "text", model: string | undefined, tier?: string): [number, number] {
    const name = stripChannel(model);
    if (kind === "video") {
        const match = VIDEO_TIME_RANGES.find(([pattern]) => pattern.test(name));
        return match ? match[1] : [60, 240];
    }
    if (kind === "image") {
        const match = IMAGE_TIME_RANGES.find(([pattern]) => pattern.test(name));
        const range = match ? match[1] : [15, 60];
        const factor = tier === "4k" ? 2 : tier === "2k" ? 1.4 : 1;
        return [Math.round(range[0] * factor), Math.round(range[1] * factor)];
    }
    return kind === "audio" ? [20, 90] : [5, 30];
}

/** “≈ 30 s–1.5 min” (or “≈ 45 s” if the range is narrow). */
export function formatTimeRange(range: [number, number]) {
    const label = (seconds: number) => (seconds >= 90 ? `${Math.round(seconds / 30) / 2} min`.replace(".5 min", ",5 min").replace(".0", "") : `${Math.round(seconds)} s`);
    return Math.abs(range[1] - range[0]) < Math.max(10, range[0] * 0.25) ? `≈ ${label((range[0] + range[1]) / 2)}` : `≈ ${label(range[0])}–${label(range[1])}`;
}

/** Elapsed time: “42 s” or “2:05”. */
export function formatElapsed(ms: number) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return minutes ? `${minutes}:${String(seconds).padStart(2, "0")}` : `${seconds} s`;
}
