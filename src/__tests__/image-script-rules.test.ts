// Image script v12: each Media Gateway model receives only the parameters it documents.
import { describe, expect, it } from "vitest";
import source from "@/assets/media-gateway-image-script.js?raw";

type Body = Record<string, unknown>;
async function run(model: string, params: Record<string, unknown>, images: string[] = []) {
    const calls: Body[] = [];
    (globalThis as any).window = { location: { origin: "http://x" } };
    (globalThis as any).FileReader = class { result = "data:x"; onload?: () => void; readAsDataURL() { setTimeout(() => this.onload?.()); } };
    const http = {
        post: async (_p: string, b: Body) => { calls.push(JSON.parse(JSON.stringify(b))); return { data: [{ task_id: "t" + calls.length }] }; },
        get: async () => ({ data: { status: "completed", result: { images: [{ url: ["u"] }] } } }),
    };
    const poll = async (f: () => Promise<unknown>, c: (r: unknown) => unknown) => c(await f());
    const request = async () => new Blob(["a"]);
    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    const fn = new Function("model", "prompt", "images", "params", "http", "poll", "request", "signal", "return (async()=>{" + source + "})()");
    const out = await fn(model, "un gato", images, { limits: {}, ...params }, http, poll, request, null);
    return { calls, out: out as string[] };
}

describe("image script v18", () => {
    it("carries version v18", () => expect(source).toMatch(/@utopia-script image v18/));
    it("Nano Banana Pro: size + resolution 4K", async () => {
        const { calls } = await run("gemini-3-pro-image-preview", { size: "2880x1616", quality: "high", count: 1 });
        expect(calls[0]).toMatchObject({ size: "16:9", resolution: "4K", n: 1 });
    });
    it("Grok Imagine Image Quality: aspect_ratio, no quality and tasks in batches of 10", async () => {
        const { calls } = await run("grok-imagine-image-quality", { size: "1024x1824", quality: "medium", count: 12 });
        expect(calls.map((c) => c.n)).toEqual([10, 2]);
        expect(calls[0]).toMatchObject({ aspect_ratio: "9:16", resolution: "2k" });
        expect(calls[0]).not.toHaveProperty("quality");
        expect(calls[0]).not.toHaveProperty("size");
    });
    it("Seedream 5.0 Pro: one image per task and 2K at most", async () => {
        const { calls } = await run("seedream-5-0-pro", { size: "3840x2160", quality: "high", count: 3 });
        expect(calls).toHaveLength(3);
        expect(calls[0]).toMatchObject({ resolution: "2K", n: 1 });
    });
    it("text-only models generate from the text and ignore references (no blocking)", async () => {
        const { calls } = await run("imagen-4.0-gateway", { size: "1024x1024", quality: "low" }, ["https://a/b.png"]);
        expect(calls[0]).not.toHaveProperty("image_urls");
    });
    it("Wan 2.7 editing: 2K max", async () => {
        const { calls } = await run("wan2.7-image-pro", { size: "3840x2160", quality: "high" }, ["https://a/b.png"]);
        expect(calls[0]).toMatchObject({ resolution: "2K", image_urls: ["https://a/b.png"] });
    });
    it("Midjourney: own route, no model or n, 4 images per task", async () => {
        const { calls } = await run("midjourney", { size: "1024x1024", quality: "low", count: 2 });
        expect(calls).toHaveLength(1);
        expect(calls[0]).toMatchObject({ size: "1:1", speed: "fast" });
        expect(calls[0]).not.toHaveProperty("model");
        expect(calls[0]).not.toHaveProperty("n");
    });
    it("nano-banana-2.1 with its own row (1K)", async () => {
        const { calls } = await run("gemini-nano-banana-2.1", { size: "1024x1024", quality: "low", count: 1 });
        expect(calls[0]).toMatchObject({ model: "gemini-nano-banana-2.1", size: "1:1", resolution: "1K" });
    });
    it("new models from the 11/11 review (gpt-image-2.6, seedream-5-5, flux-3-image)", async () => {
        expect((await run("gpt-image-2.6-flare", { size: "1024x1824", quality: "medium" })).calls[0]).toMatchObject({ size: "9:16", resolution: "2k" });
        expect((await run("seedream-5-5", { size: "1024x1024", quality: "medium" })).calls[0]).toMatchObject({ size: "1:1", resolution: "2K" });
        expect((await run("flux-3-image", { size: "1824x1024", quality: "low" })).calls[0]).toMatchObject({ aspect_ratio: "16:9", resolution: "1k" });
    });
    it("DALL·E 3: supported pixel sizes", async () => {
        const { calls } = await run("dall-e-3", { size: "1024x1824", quality: "medium", count: 1 });
        expect(calls[0]).toMatchObject({ size: "1024x1792", n: 1 });
    });
    it("Grok Imagine 1.5 Edit: genera aunque se pida un formato no cuadrado (aviso en consola)", async () => {
        const { calls } = await run("grok-imagine-1.5-edit-gateway", { size: "832x1248", quality: "low" }, ["https://a/b.png"]);
        expect(calls.length).toBeGreaterThan(0);
    });
});
