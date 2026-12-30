// @utopia-script image v18
// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Request script for Media Gateway IMAGE models in SIAMANG (Infinite Canvas 0.16)
// (gpt-image, nano-banana/gemini, seedream, flux, grok-imagine, qwen, wan, imagen, z-image…)
// The app applies it automatically to all image models of the Media Gateway provider.
// v18 (09/12/2026) · Nano Banana 3 (gemini-nano-banana-3 oficial y nano-banana-3-ext): 14 formatos, 1K/2K/4K/8K (quality "ultra" = 8K),
// transparent background (PNG with alpha), reasoning (params.thinking → thinking_level), Google search (params.search), editing with
// native mask (params.mask → mask_url, white = area to edit), AI upscaling (params.task "upscale") and layer separation
// (params.layers → layer_decomposition: fondo + capas PNG transparentes). Doc: the provider docs/en/api-reference/images/gemini-nano-banana-3/generation
// v17 (11/11/2026) · RULES table rebuilt from the 36 image pages of the provider docs: new gpt-image-2.6 (flare/sunburst/ext),
// seedream-5-0-flash y 5.5, flux-3-image (+klein), nano-banana 2.1, mai-image-2.6, hy-image-v3.5, muse-image-ext; Grok 1.5 separado de Grok Image;
// wan2.7-image up to 2K (4K only pro). Text-only models no longer block: they generate from the text and ignore references.
// v12–v13 · Each model is handled according to ITS documented limits in the provider docs (RULES table, revised on 20/10/2026):
// format parameter name (size / aspect_ratio), supported formats, resolution spelled the model's way (1K/1k/2MP…),
// quality only where it exists, images per task (if more are requested, several tasks are launched), max number of references,
// text→image-only models and max prompt length. If Media Gateway still rejects a parameter, it is removed and retried.

// http.post wrapper that returns Media Gateway's actual message when the request fails (instead of "status code 400")
const postJson = async (path, payload, opts) => {
  try { return await http.post(path, payload, opts); }
  catch (e) {
    const d = e && e.response && e.response.data;
    const msg = d && ((d.error && (d.error.message || d.error.code)) || d.message || d.msg);
    const err = new Error("Media Gateway" + (e && e.response ? " (HTTP " + e.response.status + ")" : "") + ": " + (msg || (typeof d === "string" ? d.slice(0, 300) : e && e.message) || "error desconocido"));
    err.status = e && e.response && e.response.status;
    throw err;
  }
};

// RULES of media-gateway-image-script.js — rebuilt from the provider docs (pages saved on 11/11/2026).
// All rows use POST /v1/images/generations except where noted (Midjourney).
// Values copied with the exact spelling from the docs. Rows marked "no docs" keep what was observed before.
const R_STD = ["1:1", "4:3", "3:4", "16:9", "9:16", "3:2", "2:3"];
const R_GEM = ["1:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"];
const R_GEM_X = R_GEM.concat(["1:4", "4:1", "1:8", "8:1"]);
const R_GPT2 = ["1:1", "3:2", "2:3", "4:3", "3:4", "5:4", "4:5", "16:9", "9:16", "2:1", "1:2", "3:1", "1:3", "21:9", "9:21"];
const R_GPT_EXT = ["1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3", "5:4", "4:5", "21:9"];
const R_GROK = ["1:1", "3:4", "4:3", "9:16", "16:9", "2:3", "3:2", "9:19.5", "19.5:9", "9:20", "20:9", "1:2", "2:1"];
const R_SEED = ["1:1", "4:3", "3:4", "16:9", "9:16", "3:2", "2:3", "2:1", "1:2", "21:9"];
const R_FLUX = R_STD.concat(["21:9", "9:21"]);
const R_FLUX3 = ["21:9", "2:1", "16:9", "3:2", "7:5", "4:3", "5:4", "1:1", "4:5", "3:4", "5:7", "2:3", "9:16", "1:2", "9:21"];
const R_HY = ["1:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"];
const R_MAI = ["1:1", "4:3", "3:4", "3:2", "2:3", "16:9", "9:16", "2:1", "1:2", "21:9", "9:21", "4:1", "1:4"]; // doc: any integer ratio from 1:4 to 4:1
const R_MJ = ["1:1", "4:3", "3:4", "16:9", "9:16", "3:2", "2:3", "21:9", "9:21", "2:1", "1:2", "4:5", "5:4"]; // MJ accepts any --ar; the app's list
const Q_GPT = { 1: "medium", 2: "high", 4: "high" }; // the app's choice among the documented values
// sp = format parameter · ratios = supported · auto = accepts "auto" (refs = only with images) · res = "resolution" values (tier in K → value)
// q = "quality" values (qT2I = only without images) · n = images per task · img = max references (0 = text only; no img = docs set no limit) · pmax = prompt length
const RULES = [
  // provider docs: images/gemini-nano-banana-3/generation — oficial: size (14 formatos), resolution 1K/2K/4K/8K, n 1–4 (8K y
  // search: 1), image_urls ≤ 14, mask_url, background auto/transparent/opaque, output_format png/jpeg, thinking_level, google_search(+image), task upscale|svg, layer_decomposition
  { re: /^gemini-nano-banana-3$/, sp: "size", ratios: R_GEM_X, auto: true, res: { 1: "1K", 2: "2K", 4: "4K", 8: "8K" }, n: 4, img: 14, nb3: "official" },
  // Ext (the docs call it gemini-nano-banana-3-ext; the provider lists it as nano-banana-3-ext): aspect_ratio instead of size, no n,
  // generation_type "upscale", image_search instead of google_image_search; no mask or layers documented
  { re: /^(gemini-)?nano-banana-3-ext$/, sp: "aspect_ratio", ratios: R_GEM_X, auto: true, res: { 1: "1K", 2: "2K", 4: "4K", 8: "8K" }, n: 1, noN: true, img: 14, nb3: "ext" },
  // provider docs: images/flux-3-image-klein/generation — aspect_ratio (size = alias); no pixels in size; n only 1; output_format jpeg/png
  { re: /^flux-3-image-klein$/, sp: "aspect_ratio", ratios: R_FLUX3, auto: true, res: { 1: "1k", 1.5: "1.5k", 2: "2k", 4: "4k" }, n: 1, img: 10 },
  // provider docs: images/flux-3-image/generation — same as klein; also "768sq"; grounding (bool)
  { re: /^flux-3-image$/, sp: "aspect_ratio", ratios: R_FLUX3, auto: true, res: { 1: "1k", 1.5: "1.5k", 2: "2k", 4: "4k" }, n: 1, img: 10 },
  // provider docs: images/flux-2/generation — 1K/2K/4K are legacy aliases for 2MP/3MP/4MP; output + refs ≤ 9 MP
  { re: /^flux-2-(flex|pro|max)$/, sp: "size", ratios: R_FLUX, auto: true, res: { 0.5: "1MP", 1: "2MP", 2: "3MP", 4: "4MP" }, n: 1, img: 8 },
  // provider docs: images/flux-kontext/generation — resolution no tiene efecto (~1 MP)
  { re: /^flux-kontext-(pro|max)$/, sp: "size", ratios: R_FLUX, auto: true, n: 1, img: 4 },
  // provider docs: images/gemini-nano-banana-2.1/generation — Ext: n only 1; 0.5K gives HTTP 400; docs set no reference count (20 MB/image, 50 MB total)
  { re: /^gemini-nano-banana-2\.1-ext$/, sp: "size", ratios: R_GEM_X, auto: true, res: { 1: "1K", 2: "2K", 4: "4K" }, n: 1 },
  // provider docs: images/gemini-nano-banana-2.1/generation — oficial: n 1–4
  { re: /^gemini-nano-banana-2\.1$/, sp: "size", ratios: R_GEM_X, auto: true, res: { 1: "1K", 2: "2K", 4: "4K" }, n: 4 },
  // provider docs: images/gemini-3-pro/generation
  { re: /gemini-3-pro-image|^nano-banana-pro(-ext)?$/, sp: "size", ratios: R_GEM, auto: true, res: { 1: "1K", 2: "2K", 4: "4K" }, n: 1, img: 14 },
  // provider docs: images/gemini-3.1-flash/generation-lite — 1K only; n 1–4
  { re: /gemini-3\.1-flash-lite-image|^nano-banana-2-lite(-ext)?$/, sp: "size", ratios: R_GEM, auto: true, res: { 1: "1K" }, n: 4, img: 14 },
  // provider docs: images/gemini-3.1-flash/generation
  { re: /gemini-3\.1-flash-image|^nano-banana-2(-ext)?$/, sp: "size", ratios: R_GEM_X, auto: true, res: { 0.5: "0.5K", 1: "1K", 2: "2K", 4: "4K" }, n: 1, img: 14 },
  // provider docs: images/gemini-2.5-flash/generation
  { re: /gemini-2\.5-flash-image|^nano-banana(-ext)?$/, sp: "size", ratios: R_GEM, auto: true, res: { 1: "1K" }, n: 1, img: 14, pmax: 1000 },
  // provider docs: images/gpt-image-1/generation — quality auto/low/medium/high; background transparent; mask_url
  { re: /^gpt-image-1(\.5)?-official$/, sp: "size", ratios: ["1:1", "3:2", "2:3"], q: Q_GPT, n: 4, img: 15 },
  // provider docs: images/gpt-image-2.6-ext/generation — version flare|sunburst (default flare); n is 1 only; size without pixels; background has no effect
  { re: /^gpt-image-2\.6-ext$/, sp: "size", ratios: R_GPT_EXT, auto: true, res: { 1: "1k", 2: "2k", 4: "4k" }, q: Q_GPT, n: 1, img: 16 },
  // provider docs: images/gpt-image-2.6/generation — quality low…max/auto; output_format also gif/svg; prompt ≤ 32,000
  { re: /^gpt-image-2\.6-(flare|sunburst)$/, sp: "size", ratios: R_GPT2, auto: true, res: { 1: "1k", 2: "2k", 4: "4k" }, q: Q_GPT, n: 4, img: 16, pmax: 32000 },
  // provider docs: images/gpt-image-2.5-ext/generation — version flare|sunburst (default flare); no documented quality
  { re: /^gpt-image-2\.5-ext$/, sp: "size", ratios: R_GPT_EXT, auto: true, res: { 1: "1K", 2: "2K", 4: "4K" }, n: 4, img: 16 },
  // provider docs: images/gpt-image-2.5/generation — quality low…max/auto; image_urls http(s) only
  { re: /^gpt-image-2\.5-(flare|sunburst)$/, sp: "size", ratios: R_GPT2, auto: true, res: { 1: "1k", 2: "2k", 4: "4k" }, q: Q_GPT, n: 4, img: 16 },
  // provider docs: images/gpt-image-2/official — quality auto/low/medium/high
  { re: /^gpt-image-2-official$/, sp: "size", ratios: R_GPT2, auto: true, res: { 1: "1k", 2: "2k", 4: "4k" }, q: Q_GPT, n: 4, img: 16 },
  // provider docs: images/gpt-image-2/generation — n is 1 only; no quality
  { re: /^gpt-image-2(-ext)?$/, sp: "size", ratios: R_GPT2, auto: true, res: { 1: "1k", 2: "2k", 4: "4k" }, n: 1, img: 15 },
  // provider docs: images/grok-imagine-2.0-ext/generation — text only; resolution optional = "quality" (not sent); "auto" returns 400 invalid_size
  // (operation: "segment" / "region_edit" on the same endpoint: grok-imagine-2.0-ext/layer-region-edit)
  { re: /^grok-imagine-2\.0-ext$/, sp: "size", ratios: R_STD, n: 12, img: 0 },
  // provider docs: images/grok-imagine-2.0-ext/official — HTTP 202 response with data.id; quality low|medium only without images
  { re: /^grok-imagine-image-2\.0$/, sp: "aspect_ratio", ratios: R_GROK, auto: true, res: { 1: "1k", 2: "2k" }, qT2I: { 1: "medium", 2: "medium", 4: "medium" }, n: 10, img: 3, pmax: 8000 },
  // provider docs: images/grok-imagine/generation — no enviar quality
  { re: /^grok-imagine-image-quality$/, sp: "aspect_ratio", ratios: R_GROK, auto: true, res: { 1: "1k", 2: "2k" }, n: 10, img: 3, pmax: 8000 },
  // provider docs: images/grok-imagine/generation — no enviar quality
  { re: /^grok-imagine-image$/, sp: "aspect_ratio", ratios: R_GROK, auto: true, res: { 1: "1k", 2: "2k" }, n: 10, img: 5, pmax: 8000 },
  // Undocumented: Grok Imagine 1.5 Edit ignores size/aspect_ratio and returns 1408×1408 (observed on 22/10/2026). grok-imagine-1.0(-edit)-gateway: no docs or row
  { re: /^grok-imagine-1\.5-edit/, sp: "aspect_ratio", ratios: ["1:1"], squareOnly: true, n: 1 },
  // provider docs: images/grok-imagine/generation — image_urls http(s) only
  { re: /^grok-imagine-1\.5-(gateway|ext)$/, sp: "size", ratios: ["1:1", "16:9", "9:16", "3:2", "2:3"], n: 10, img: 5 },
  // provider docs: images/hy-image-v3.5-preview/generation — n is 1 only; width/height optional
  { re: /^hy-image-v3\.5-preview$/, sp: "size", ratios: R_HY, auto: true, res: { 1: "1K", 2: "2K", 4: "4K" }, n: 1, img: 5 },
  // provider docs: images/imagen-4.0-gateway/generation — text only
  { re: /^imagen-4\.0-gateway$/, sp: "size", ratios: ["1:1", "4:3", "3:4", "16:9", "9:16"], n: 1, img: 0 },
  // provider docs: images/mai-image-2.6/generation — n is 1 only; with references the model decides the size (size/resolution do not apply); 4K returns 400
  { re: /^mai-image-2\.6(-flash)?$/, sp: "size", ratios: R_MAI, auto: true, res: { 1: "1K", 2: "2K" }, n: 1, img: 5 },
  // provider docs: images/muse-image-ext/generation — aspect_ratio does NOT accept "auto" (omit it); n is 1 only; no resolution; refs ≤ 11 MiB total
  { re: /^muse-image-ext$/, sp: "aspect_ratio", ratios: R_STD, n: 1, img: 9 },
  // provider docs: images/qwen-image-3.0/generation — prompt ~4.5k tokens (no caracteres)
  { re: /^qwen-image-3\.0(-pro)?$/, sp: "size", ratios: R_STD, res: { 1: "1K", 2: "2K" }, n: 6, img: 3 },
  // provider docs: images/qwen-image/generation — the docs do not fix the number of references; no base64
  { re: /^qwen-image-2\.0(-pro)?$/, sp: "size", ratios: R_STD, res: { 1: "1K", 2: "2K" }, n: 6, pmax: 800 },
  // provider docs: images/seedream-5-5/generation — n is 1 only; background transparent also in text→image (requires png)
  { re: /^seedream-5[.-]5$/, sp: "size", ratios: R_SEED, auto: true, res: { 1: "1K", 1.5: "1.5K", 2: "2K" }, n: 1, img: 10 },
  // provider docs: images/seedream-5-0-pro/generation · …/seedream-5-0-flash/generation — n is 1 only; 1.5K costs the same as 1K
  { re: /^seedream-5[.-]0-(pro|flash)$/, sp: "size", ratios: R_SEED, auto: true, res: { 1: "1K", 1.5: "1.5K", 2: "2K" }, n: 1, img: 10 },
  // provider docs: images/seedream-5-lite/generation — refs + n ≤ 15
  { re: /^seedream-5[.-]0-lite$/, sp: "size", ratios: R_SEED, auto: "refs", res: { 2: "2K", 3: "3K", 4: "4K" }, n: 15, img: 14, sum: 15 },
  // provider docs: images/seedream-4.5/generation — refs + n ≤ 15
  { re: /^seedream-4[.-]5$/, sp: "size", ratios: R_SEED.concat(["9:21"]), auto: "refs", res: { 2: "2K", 4: "4K" }, n: 15, img: 14, sum: 15 },
  // provider docs: images/seedream-4/generation — refs + n ≤ 15
  { re: /^seedream-4[.-]0$/, sp: "size", ratios: R_SEED.concat(["9:21"]), auto: "refs", res: { 1: "1K", 2: "2K", 4: "4K" }, n: 15, img: 14, sum: 15, pmax: 1000 },
  // provider docs: images/wan2.7-image/generation — pro: 4K only text→image; editing ≤ 2K; n 1–4 (12 with enable_sequential)
  { re: /^wan2\.7-image-pro$/, sp: "size", ratios: R_STD, res: { 1: "1K", 2: "2K", 4: "4K" }, resEdit: 2, n: 4, img: 9, pmax: 5000 },
  // provider docs: images/wan2.7-image/generation — standard: up to 2K
  { re: /^wan2\.7-image$/, sp: "size", ratios: R_STD, res: { 1: "1K", 2: "2K" }, n: 4, img: 9, pmax: 5000 },
  // Undocumented: DALL·E 3 only supports 1024x1024, 1024x1792 or 1792x1024 (Media Gateway message, HTTP 500) and does not edit images
  { re: /^dall-e-3$/, sp: "size", ratios: ["1:1", "9:16", "16:9"], px: { "1:1": "1024x1024", "9:16": "1024x1792", "16:9": "1792x1024" }, n: 1, img: 0 },
  // provider docs: images/midjourney/imagine — OWN ENDPOINT: POST /v1/midjourney/generations (≡ /generations/imagine), no "model" (it is injected);
  // speed relax (default)/fast/turbo; image_urls with no documented limit; size = free --ar. Number of images per task undocumented (4-grid observed).
  { re: /^midjourney$/, path: "/midjourney/generations/imagine", sp: "size", ratios: R_MJ, n: 4, noN: true, noModel: true, extra: { speed: "fast" } },
  // provider docs: images/z-image-turbo/generation — n no admitido (siempre 1)
  { re: /^z-image-turbo$/, sp: "size", ratios: R_STD, res: { 1: "1K", 2: "2K" }, n: 1, noN: true, img: 0, pmax: 800 },
];
const modelId = String(model || "").toLowerCase();
const rule = RULES.find((r) => r.re.test(modelId)) || null;

let isEdit = Array.isArray(images) && images.length > 0;
const limits = (params && params.limits) || {};
if (rule && isEdit && rule.img === 0) {
  // v17 · no blocking: the model only creates from text, so it is generated with the text and the references are ignored
  console.warn("[SIAMANG] " + model + " creates images from text only: reference images are ignored.");
  images = []; isEdit = false;
}
let count = Math.max(1, Number(params && params.count) || 1);
let perTask = rule ? rule.n : (limits.maxCount || count);
const body = rule && rule.noModel ? { prompt } : { model, prompt };
if (rule && rule.extra) Object.assign(body, rule.extra);
if (rule && rule.pmax && String(prompt || "").length > rule.pmax) body.prompt = String(prompt).slice(0, rule.pmax);

// Resolution level requested by the app: quality low = 1K, medium = 2K, high = 4K (or the longest side in pixels)
const ratioValue = (r) => { const [a, b] = r.split(":").map(Number); return a / b; };
const snap = (value, list) => list.reduce((best, r) => (Math.abs(Math.log(ratioValue(r) / value)) < Math.abs(Math.log(ratioValue(best) / value)) ? r : best), list[0]);
const rawSize = String((params && params.size) || "auto").trim().toLowerCase();
const q = String((params && params.quality) || "").toLowerCase();
let tier = q === "ultra" ? 8 : q === "high" ? 4 : q === "medium" ? 2 : q === "low" ? 1 : 0;
let ratio = null;
let m;
if ((m = rawSize.match(/^(\d+)\s*[x×]\s*(\d+)$/))) {
  const w = Number(m[1]), h = Number(m[2]);
  ratio = w / h;
  const side = Math.max(w, h);
  if (!tier) tier = side >= 6000 ? 8 : side >= 3500 ? 4 : side >= 1900 ? 2 : 1;
} else if ((m = rawSize.match(/^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/))) {
  ratio = Number(m[1]) / Number(m[2]);
}
const SUPPORTED = ["1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3", "21:9", "4:5", "5:4"];
// v15 · Editing: the app's default format is square (1:1). If an image that is NOT square is edited and the requested format
// is the default square (or Auto), the aspect ratio of the source image is used so it isn't cropped or distorted.
// To force another format, pick it in the panel (16:9, 9:16, 3:4…): it is respected as is.
if (isEdit && (ratio === null || Math.abs(ratio - 1) < 0.01)) {
  try {
    const src = images[0];
    const blob = await (await fetch(src)).blob();
    const bmp = await createImageBitmap(blob);
    const refRatio = bmp.width / bmp.height;
    bmp.close && bmp.close();
    if (Math.abs(refRatio - 1) > 0.03) ratio = refRatio;
  } catch (e) { /* no access to the image: the requested format is kept */ }
}
if (rule && rule.squareOnly && ratio && Math.abs(ratio - 1) > 0.03) {
  // v17 · no blocking: it is generated anyway (the model returns 1408×1408) and a warning is logged to the console
  console.warn("[SIAMANG] " + model + " returns square images only (1408×1408): for another format use Grok Imagine Image / Image Quality.");
}
if (rule) {
  if (ratio) body[rule.sp] = snap(ratio, rule.ratios);
  else if (rule.auto === true || (rule.auto === "refs" && isEdit)) { if (rule.sp === "aspect_ratio") body.aspect_ratio = "auto"; }
  if (rule.px) body[rule.sp] = rule.px[body[rule.sp] || "1:1"]; // models that only accept sizes in pixels
  if (rule.res && tier) {
    let maxTier = Infinity;
    if (rule.resEdit && isEdit) maxTier = rule.resEdit;
    const tiers = Object.keys(rule.res).map(Number).filter((t) => t <= maxTier).sort((a, b) => a - b);
    // the nearest supported level above; if the model doesn't reach it, its maximum
    const pick = tiers.find((t) => t >= tier) || tiers[tiers.length - 1];
    if (pick !== undefined) body.resolution = rule.res[pick];
  }
  const qMap = rule.q || (!isEdit && rule.qT2I);
  if (qMap && tier) body.quality = qMap[tier] || qMap[1];
} else if (ratio) {
  // Model with no spec sheet: generic behavior (nearest aspect ratio; resolution only in gpt-image-2)
  body.size = snap(ratio, SUPPORTED);
  if (/gpt-image-2/.test(modelId) && tier >= 2) body.resolution = tier >= 4 ? "4k" : "2k";
  if (/grok/.test(modelId)) { body.aspect_ratio = body.size; delete body.size; }
}
// Transparent background: only some models support it (gpt-image-1/2-official/2.5, seedream-5-0-pro); the model's spec sheet indicates it in limits.transparent.
const wantsTransparent = params && params.background === "transparent";
if (wantsTransparent && limits.transparent !== false) {
  body.background = "transparent";
  if (/gpt-image|seedream|nano-banana-3/i.test(modelId)) body.output_format = "png"; // alpha requires PNG
}
// v18 · Nano Banana 3: reasoning, Google search, AI upscaling, layers and native mask
const nb3 = rule && rule.nb3;
const nbTask = nb3 && params && params.task === "upscale" ? "upscale" : null;
const nbLayers = nb3 === "official" && !!(params && params.layers) && isEdit;
const nbMask = nb3 === "official" && isEdit && params && typeof params.mask === "string" && params.mask ? params.mask : null;
let keepAll = false; // layers: all images are returned (background + layers), not just the requested ones
if (nb3) {
  const thinking = String((params && params.thinking) || "").toLowerCase();
  if (/^(minimal|medium|high)$/.test(thinking)) body.thinking_level = thinking;
  if (params && params.search && !nbTask && !nbMask && !nbLayers) {
    body.google_search = true;
    if (nb3 === "ext") body.image_search = true; else body.google_image_search = true;
    perTask = 1; // search requires n = 1: if more images are requested, several tasks are launched
  }
  if (tier >= 8) perTask = 1; // 8K: one image per task
  if (nbTask) {
    // AI upscaling: model, task, resolution (2K/4K/8K) and images only; no prompt, format, background or reasoning
    const keep = body.model;
    for (const key of Object.keys(body)) delete body[key];
    body.model = keep;
    if (nb3 === "ext") body.generation_type = "upscale"; else body.task = "upscale";
    body.resolution = tier >= 8 ? "8K" : tier >= 4 ? "4K" : "2K";
    count = 1; perTask = 1;
  }
  if (nbLayers) {
    // Layers: opaque background + one transparent PNG layer per object/text (uses the first image); 1K or 2K (2K by default)
    for (const key of ["background", "output_format", "size", "aspect_ratio", "google_search", "google_image_search", "image_search"]) delete body[key];
    body.layer_decomposition = true;
    body.resolution = tier === 1 ? "1K" : "2K";
    count = 1; perTask = 1; keepAll = true;
  }
  if (nbMask) {
    // Mask editing: the base is image_urls[0]; no format, resolution, background or search
    for (const key of ["size", "aspect_ratio", "resolution", "background", "output_format", "google_search", "google_image_search", "image_search"]) delete body[key];
    count = 1; perTask = 1;
  }
}
// Maximum references: the one in the table (or the app's spec sheet); in Seedream references + images ≤ 15
let maxRefs = rule && rule.img !== undefined ? rule.img : limits.imageMax;
if (rule && rule.sum) maxRefs = Math.min(maxRefs, rule.sum - Math.min(count, rule.n));
// v18 · Nano Banana 3 mask: the base (first reference) and the mask are drawn at the SAME size (250,000–4,194,304 px, side ≤ 2048)
// and the app's mask (OpenAI style: painted area transparent) is converted to white = edit / black = keep.
let maskDataUrl = null;
if (nbMask) {
  const load = async (src) => createImageBitmap(await (await fetch(src)).blob());
  const base = await load(images[0]);
  const maskBmp = await load(nbMask);
  let scale = Math.min(1, 2048 / Math.max(base.width, base.height), Math.sqrt(4194304 / (base.width * base.height)));
  if (base.width * base.height * scale * scale < 250000) scale = Math.sqrt(260000 / (base.width * base.height));
  const w = Math.max(2, Math.round(base.width * scale)), h = Math.max(2, Math.round(base.height * scale));
  const bc = document.createElement("canvas"); bc.width = w; bc.height = h;
  bc.getContext("2d").drawImage(base, 0, 0, w, h);
  const mc = document.createElement("canvas"); mc.width = w; mc.height = h;
  const mctx = mc.getContext("2d", { willReadFrequently: true });
  mctx.drawImage(maskBmp, 0, 0, w, h);
  const px = mctx.getImageData(0, 0, w, h);
  let hasAlpha = false;
  for (let i = 3; i < px.data.length; i += 4) if (px.data[i] < 250) { hasAlpha = true; break; }
  for (let i = 0; i < px.data.length; i += 4) {
    // with alpha: transparent = area to edit (OpenAI style); without alpha: it already comes in black/white
    const edit = hasAlpha ? px.data[i + 3] < 128 : (px.data[i] + px.data[i + 1] + px.data[i + 2]) / 3 > 127;
    const v = edit ? 255 : 0;
    px.data[i] = v; px.data[i + 1] = v; px.data[i + 2] = v; px.data[i + 3] = 255;
  }
  mctx.putImageData(px, 0, 0);
  images = [bc.toDataURL("image/png")].concat(images.slice(1));
  maskDataUrl = mc.toDataURL("image/png");
  base.close && base.close(); maskBmp.close && maskBmp.close();
}
if (isEdit) {
  // References: at most as many as the model supports are sent (the first ones attached)
  let refs = maxRefs ? images.slice(0, maxRefs) : images;
  // Minimum/maximum size and format according to the model's spec sheet: they are converted again in the browser if needed
  if (limits.imageMinPx || limits.imageMaxPx || (Array.isArray(limits.imageFormats) && limits.imageFormats.length)) {
    const fixed = [];
    for (const img of refs) {
      if (!/^data:/.test(img)) { fixed.push(img); continue; }
      try {
        const blob = await (await fetch(img)).blob();
        const ext = (blob.type.split("/")[1] || "").replace("jpeg", "jpg");
        const bmp = await createImageBitmap(blob);
        let scale = 1;
        if (limits.imageMinPx && Math.min(bmp.width, bmp.height) < limits.imageMinPx) scale = (limits.imageMinPx + 20) / Math.min(bmp.width, bmp.height);
        if (limits.imageMaxPx && Math.max(bmp.width, bmp.height) * scale > limits.imageMaxPx) scale = limits.imageMaxPx / Math.max(bmp.width, bmp.height);
        const badFormat = Array.isArray(limits.imageFormats) && limits.imageFormats.length && !limits.imageFormats.includes(ext);
        if (scale !== 1 || badFormat) {
          const c = document.createElement("canvas"); c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
          c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
          fixed.push(c.toDataURL("image/png"));
        } else fixed.push(img);
        bmp.close && bmp.close();
      } catch (e) { fixed.push(img); }
    }
    refs = fixed;
  }
  // Size guard (v9): references go as base64 inside the JSON and Media Gateway rejects bodies over 20 MB (HTTP 413).
  // No reference needs more than 2048 px: it is downscaled and converted to JPEG (or PNG if the model doesn't support JPEG) when it exceeds 3 MB.
  {
    const MAX_SIDE = 2048, MAX_BYTES = 3 * 1024 * 1024;
    const shrunk = [];
    for (const img of refs) {
      if (!/^data:/.test(img)) { shrunk.push(img); continue; }
      try {
        const blob = await (await fetch(img)).blob();
        const bmp = await createImageBitmap(blob);
        const longSide = Math.max(bmp.width, bmp.height);
        if (longSide > MAX_SIDE || blob.size > MAX_BYTES) {
          const scale = Math.min(1, MAX_SIDE / longSide);
          const c = document.createElement("canvas"); c.width = Math.max(2, Math.round(bmp.width * scale)); c.height = Math.max(2, Math.round(bmp.height * scale));
          c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
          const jpgOk = !(Array.isArray(limits.imageFormats) && limits.imageFormats.length) || limits.imageFormats.includes("jpg") || limits.imageFormats.includes("jpeg");
          shrunk.push(c.toDataURL(jpgOk ? "image/jpeg" : "image/png", 0.9));
        } else shrunk.push(img);
        bmp.close && bmp.close();
      } catch (e) { shrunk.push(img); }
    }
    refs = shrunk;
  }
  // v11 · Media Gateway no longer accepts base64 in image_urls ("image_urls[0] must be an absolute http(s) URL"):
  // each data: reference is uploaded first to /v1/uploads/images (multipart, "file" field, ≤20 MB, expires after 72 h) and its URL is sent.
  {
    const hosted = [];
    for (const img of refs) {
      if (!/^data:/.test(img)) { hosted.push(img); continue; }
      let blob = await (await fetch(img)).blob();
      const head = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
      const hex = Array.from(head).map((b) => b.toString(16).padStart(2, "0")).join("");
      let ext = hex.startsWith("89504e47") ? "png" : hex.startsWith("ffd8ff") ? "jpg" : hex.startsWith("474946") ? "gif" : hex.startsWith("52494646") && hex.slice(16, 24) === "57454250" ? "webp" : "";
      if (!ext) {
        // Format that /uploads/images doesn't support (AVIF, BMP…): it is converted to PNG
        const bmp = await createImageBitmap(blob);
        const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height;
        c.getContext("2d").drawImage(bmp, 0, 0);
        blob = await new Promise((r) => c.toBlob(r, "image/png"));
        ext = "png";
        bmp.close && bmp.close();
      }
      const mime = ext === "jpg" ? "image/jpeg" : "image/" + ext;
      if (blob.type !== mime) blob = new Blob([blob], { type: mime });
      const fd = new FormData();
      fd.append("file", blob, "reference." + ext);
      const up = await postJson("/uploads/images", fd, { signal });
      const url = up && (up.url || (up.data && up.data.url));
      if (!url) throw new Error("Media Gateway: could not upload the reference image: " + JSON.stringify(up).slice(0, 200));
      hosted.push(url);
    }
    refs = hosted;
  }
  body.image_urls = refs;
  if (maskDataUrl) {
    const fd = new FormData();
    fd.append("file", await (await fetch(maskDataUrl)).blob(), "mask.png");
    const up = await postJson("/uploads/images", fd, { signal });
    const url = up && (up.url || (up.data && up.data.url));
    if (!url) throw new Error("Media Gateway: could not upload the mask: " + JSON.stringify(up).slice(0, 200));
    body.mask_url = url;
  }
}
// Adaptive sending: if Media Gateway rejects a specific parameter (400 naming it), it is removed and retried (max. 4 times)
const OPTIONAL = ["resolution", "quality", "background", "output_format", "aspect_ratio", "size", "n", "thinking_level", "google_image_search", "image_search", "google_search", "media_resolution"];
const submitTask = async (payload) => {
  const b = { ...payload };
  for (let attempt = 0; ; attempt++) {
    try { return await postJson((rule && rule.path) || "/images/generations", b, { signal }); }
    catch (e) {
      const msg = String((e && e.message) || "");
      if (attempt >= 4 || (e.status && e.status !== 400 && e.status !== 422)) throw e;
      let fixed = false;
      // "size" not supported → try as aspect_ratio (and vice versa)
      if (b.size && /(\bsize\b|invalid_size)/i.test(msg) && /not supported|unsupported|invalid|unknown|not allowed/i.test(msg)) { if (!b.aspect_ratio) b.aspect_ratio = b.size; delete b.size; fixed = true; }
      else if (b.aspect_ratio && /aspect_ratio/i.test(msg)) { delete b.aspect_ratio; fixed = true; }
      else {
        for (const key of OPTIONAL) {
          if (key in b && new RegExp("\\b" + key + "\\b", "i").test(msg)) { delete b[key]; fixed = true; break; }
        }
      }
      if (!fixed && (b.background || b.output_format) && /background|output_format|transparent/i.test(msg)) { delete b.background; delete b.output_format; fixed = true; }
      if (!fixed) throw e;
    }
  }
};
const taskIdOf = (submit) => {
  const d = submit && submit.data;
  const first = Array.isArray(d) ? d[0] : d;
  return first && (first.task_id || first.id);
};
const proxyBase = window.location.origin + "/proxy?url=";
const toDataUrl = (blob) => new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(blob); });
const runTask = async (n) => {
  const payload = { ...body };
  if (!(rule && rule.noN)) payload.n = n;
  const submit = await submitTask(payload);
  const taskId = taskIdOf(submit);
  if (!taskId) throw new Error("Media Gateway returned no task_id: " + JSON.stringify(submit).slice(0, 200));
  const done = await poll(
    () => http.get("/tasks/" + taskId, { signal }),
    (res) => {
      const d = res && res.data;
      if (!d) return null;
      if (d.status === "failed" || d.status === "error" || d.status === "cancelled") {
        const why = d.fail_reason || d.error || d;
        const text = typeof why === "string" ? why : (why && why.message) || JSON.stringify(why);
        // Provider safety filter rejection: it is explained clearly (Media Gateway doesn't charge for it)
        if (/content safety|safety review|moderation|banned prompt|sensitive/i.test(text)) throw new Error("The provider's safety filter rejected this request (no charge). Change the text or the source image.");
        throw new Error("Media Gateway: tarea fallida · " + String(text).slice(0, 300));
      }
      return d.status === "completed" ? d : null;
    },
    { intervalMs: 3000, timeoutMs: 600000 }
  );
  const imgs = (done.result && done.result.images) || [];
  const list = imgs.flatMap((i) => (Array.isArray(i.url) ? i.url : [i.url])).filter(Boolean);
  return keepAll ? list : list.slice(0, n); // Midjourney returns 4 per task: only the requested ones (for layers, all of them)
};
// If more images are requested than the model gives per task, several tasks are launched in parallel
const batches = [];
for (let left = count; left > 0; left -= perTask) batches.push(Math.min(perTask, left));
const settled = await Promise.allSettled(batches.map((n) => runTask(n)));
const urls = settled.flatMap((s) => (s.status === "fulfilled" ? s.value : []));
if (!urls.length) {
  const firstErr = settled.find((s) => s.status === "rejected");
  throw firstErr ? firstErr.reason : new Error("Media Gateway: the task finished without images");
}
const results = [];
for (const u of urls) {
  const blob = await request({ method: "get", url: proxyBase + encodeURIComponent(u), responseType: "blob" });
  results.push(await toDataUrl(blob));
}
return results;
