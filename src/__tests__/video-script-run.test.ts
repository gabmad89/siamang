// Runs the whole video script with a simulated Media Gateway and checks the sent body against each model's card (11/11/2026 review)
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { modelLimits } from "@/lib/models/model-capabilities";

const script = readFileSync(resolve(__dirname, "../assets/media-gateway-video-script.js"), "utf8");

async function run(model: string, params: Record<string, unknown>) {
    const calls: Record<string, unknown>[] = [];
    const http = {
        post: async (_path: string, body: Record<string, unknown>) => {
            calls.push(JSON.parse(JSON.stringify(body)));
            return { code: 200, data: [{ task_id: "t" + calls.length }] };
        },
        get: async () => ({ data: { id: "t", status: "completed", result: { videos: [{ url: ["https://x/v.mp4"] }] } } }),
    };
    const request = async () => new Blob(["v"], { type: "video/mp4" });
    const poll = async (fn: () => Promise<unknown>, check: (r: unknown) => unknown) => {
        for (;;) {
            const r = check(await fn());
            if (r) return r;
        }
    };
    const runner = new Function("prompt", "images", "messages", "params", "model", "baseUrl", "apiKey", "systemPrompt", "reasoningEffort", "http", "request", "poll", "sleep", "signal", "onDelta", `"use strict"; return (async () => {\n${script}\n})();`);
    localStorage.clear();
    await runner("un barco de papel", [], [], { limits: modelLimits(model, "video"), ...params }, model, "", "", "", "", http, request, poll, async () => {}, undefined, () => {});
    return calls;
}

describe("video script v35 · real limits per model", () => {
    it("kling-v4: 30 s, 1080p and 21:9 without cropping; no mode or audio", async () => {
        const [body] = await run("kling-v4", { seconds: "30", resolution: "1080p", ratio: "21:9" });
        expect(body).toMatchObject({ model: "kling-v4", duration: 30, resolution: "1080p", aspect_ratio: "21:9" });
        expect(body).not.toHaveProperty("mode");
        expect(body).not.toHaveProperty("audio");
    });
    it("kling-v4-flash: 20 s max and 720p only", async () => {
        const [body] = await run("kling-v4-flash", { seconds: "30", resolution: "1080p", ratio: "16:9" });
        expect(body).toMatchObject({ duration: 20, resolution: "720p" });
    });
    it("kling-v3: quality goes with mode (4k / pro / std), not with resolution", async () => {
        expect((await run("kling-v3", { seconds: "10", resolution: "4k" }))[0]).toMatchObject({ mode: "4k" });
        const [pro] = await run("kling-v3", { seconds: "10", resolution: "1080p" });
        expect(pro).toMatchObject({ mode: "pro" });
        expect(pro).not.toHaveProperty("resolution");
    });
    it("seedance-2.5: 30 s and format with size", async () => {
        expect((await run("seedance-2.5", { seconds: "30", resolution: "1080p", ratio: "720x1280" }))[0]).toMatchObject({ duration: 30, size: "9:16" });
    });
    it("MiniMax-H3-Max: 1080P (not 2K) and 5 s minimum; Hailuo in lowercase", async () => {
        expect((await run("MiniMax-H3-Max", { seconds: "4", resolution: "1080p" }))[0]).toMatchObject({ duration: 5, resolution: "1080P" });
        expect((await run("MiniMax-Hailuo-2.3", { seconds: "10", resolution: "1080p" }))[0]).toMatchObject({ duration: 10, resolution: "1080p" });
    });
    it("Gemini Omni 1.1 without duration; 1.2 up to 15 s", async () => {
        expect((await run("gemini-omni-1.1-flash", { seconds: "8" }))[0]).not.toHaveProperty("duration");
        expect((await run("gemini-omni-1.2-flash", { seconds: "15" }))[0]).toMatchObject({ duration: 15 });
    });
    it("viduq4-preview: 2K/4K with its own spelling", async () => {
        expect((await run("viduq4-preview", { seconds: "16", resolution: "4k" }))[0]).toMatchObject({ duration: 16, resolution: "4K" });
    });
    it("model without a card: does not inherit limits from another (no cropping)", async () => {
        const [body] = await run("kling-v9-preview", { seconds: "45", resolution: "1080p" });
        expect(body).toMatchObject({ duration: 45, resolution: "1080p" });
    });
});
