// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Nano Banana 3 (1.9.170): parameters sent by the v18 image script per the provider docs/en/api-reference/images/gemini-nano-banana-3/generation
import { describe, expect, it } from "vitest";
import source from "@/assets/media-gateway-image-script.js?raw";
import publicSource from "../../public/media-gateway-image-script.js?raw";
import { findModelCapabilities } from "@/lib/models/model-capabilities";
import { isNanoBanana3, isNanoBanana3Official, nb3UpscaleSize } from "@/lib/models/nano-banana-3";
import { qualityTier, sizeForRatio, supportedTiers } from "@/lib/images/output-estimate";

type Body = Record<string, unknown>;
async function run(model: string, params: Record<string, unknown>, images: string[] = [], results = 1) {
    const calls: Body[] = [];
    (globalThis as any).window = { location: { origin: "http://x" } };
    (globalThis as any).FileReader = class { result = "data:x"; onload?: () => void; readAsDataURL() { setTimeout(() => this.onload?.()); } };
    const http = {
        post: async (_p: string, b: Body) => { calls.push(JSON.parse(JSON.stringify(b))); return { data: [{ task_id: "t" + calls.length }] }; },
        get: async () => ({ data: { status: "completed", result: { images: [{ url: Array.from({ length: results }, (_, i) => "u" + i) }] } } }),
    };
    const poll = async (f: () => Promise<unknown>, c: (r: unknown) => unknown) => c(await f());
    const request = async () => new Blob(["a"]);
    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    const fn = new Function("model", "prompt", "images", "params", "http", "poll", "request", "signal", "return (async()=>{" + source + "})()");
    const out = await fn(model, "un gato", images, { limits: {}, ...params }, http, poll, request, null);
    return { calls, out: out as string[] };
}

describe("Nano Banana 3 · image script v18", () => {
    it("the public copy of the script is the same", () => expect(publicSource.replace(/\r/g, "")).toBe(source.replace(/\r/g, "")));
    it("text→image: size + resolution, reasoning and n up to 4", async () => {
        const { calls } = await run("gemini-nano-banana-3", { size: "2880x1616", quality: "high", count: 3, thinking: "high" });
        expect(calls).toHaveLength(1);
        expect(calls[0]).toMatchObject({ model: "gemini-nano-banana-3", size: "16:9", resolution: "4K", n: 3, thinking_level: "high" });
    });
    it("8K: quality ultra → resolution 8K and one image per task", async () => {
        const { calls } = await run("gemini-nano-banana-3", { size: "8:1", quality: "ultra", count: 2 });
        expect(calls).toHaveLength(2);
        expect(calls[0]).toMatchObject({ size: "8:1", resolution: "8K", n: 1 });
    });
    it("Google search: google_search + google_image_search and n = 1", async () => {
        const { calls } = await run("gemini-nano-banana-3", { size: "1:1", quality: "low", count: 2, search: true });
        expect(calls).toHaveLength(2);
        expect(calls[0]).toMatchObject({ google_search: true, google_image_search: true, n: 1 });
    });
    it("fondo transparente: background transparent + PNG", async () => {
        const { calls } = await run("gemini-nano-banana-3", { size: "1:1", quality: "low", background: "transparent" });
        expect(calls[0]).toMatchObject({ background: "transparent", output_format: "png" });
    });
    it("AI upscale: task upscale, no prompt or format", async () => {
        const { calls } = await run("gemini-nano-banana-3", { size: "auto", quality: "ultra", task: "upscale", thinking: "high", background: "transparent" }, ["https://a/b.png"]);
        expect(calls[0]).toEqual({ model: "gemini-nano-banana-3", task: "upscale", resolution: "8K", image_urls: ["https://a/b.png"], n: 1 });
    });
    it("layers: layer_decomposition, 2K and returns all images", async () => {
        const { calls, out } = await run("gemini-nano-banana-3", { size: "auto", quality: "medium", layers: true, background: "transparent" }, ["https://a/b.png"], 4);
        expect(calls[0]).toMatchObject({ layer_decomposition: true, resolution: "2K", image_urls: ["https://a/b.png"] });
        expect(calls[0]).not.toHaveProperty("background");
        expect(out).toHaveLength(4);
    });
    it("ext: aspect_ratio, no n, generation_type and image_search", async () => {
        const t2i = await run("nano-banana-3-ext", { size: "1024x1824", quality: "medium", search: true });
        expect(t2i.calls[0]).toMatchObject({ model: "nano-banana-3-ext", aspect_ratio: "9:16", resolution: "2K", google_search: true, image_search: true });
        expect(t2i.calls[0]).not.toHaveProperty("n");
        expect(t2i.calls[0]).not.toHaveProperty("size");
        const up = await run("nano-banana-3-ext", { size: "auto", quality: "high", task: "upscale" }, ["https://a/b.png"]);
        expect(up.calls[0]).toEqual({ model: "nano-banana-3-ext", generation_type: "upscale", resolution: "4K", image_urls: ["https://a/b.png"] });
    });
    it("other models do not receive Nano Banana 3 options", async () => {
        const { calls } = await run("gemini-3-pro-image-preview", { size: "1:1", quality: "ultra", thinking: "high", search: true });
        expect(calls[0]).toMatchObject({ resolution: "4K" });
        expect(calls[0]).not.toHaveProperty("thinking_level");
        expect(calls[0]).not.toHaveProperty("google_search");
    });
});

describe("Nano Banana 3 · ficha y niveles", () => {
    it("recognizes the variants", () => {
        expect(isNanoBanana3("gateway::gemini-nano-banana-3")).toBe(true);
        expect(isNanoBanana3("nano-banana-3-ext")).toBe(true);
        expect(isNanoBanana3("gemini-nano-banana-2.1")).toBe(false);
        expect(isNanoBanana3Official("nano-banana-3-ext")).toBe(false);
    });
    it("card: 14 formats, up to 8K, transparent", () => {
        const caps = findModelCapabilities("gemini-nano-banana-3", "image");
        expect(caps?.exact).toBe(true);
        expect(caps?.aspectRatios).toEqual(expect.arrayContaining(["1:8", "8:1", "21:9"]));
        expect(supportedTiers(caps)).toEqual(["1k", "2k", "4k", "8k"]);
        expect(caps?.transparent).toBe(true);
        expect(findModelCapabilities("nano-banana-3-ext", "image")?.maxCount).toBe(1);
    });
    it("8K in the estimated output", () => {
        expect(qualityTier("ultra")).toBe("8k");
        expect(sizeForRatio("1:1", "8k")).toEqual({ width: 8192, height: 8192 });
    });
    it("upscale size", () => {
        expect(nb3UpscaleSize(1024, 1024, "2k")).toEqual({ width: 2048, height: 2048 });
        expect(nb3UpscaleSize(1024, 768, "8k")).toEqual({ width: 4096, height: 3072 });
    });
});
