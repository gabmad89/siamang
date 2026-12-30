// Auto-recovery picks alternative models that accept the shot's references (roles included)
import { beforeEach, describe, expect, it } from "vitest";

import { pickFallbackModel } from "@/lib/director/shot-recovery";
import { defaultConfig, useConfigStore } from "@/stores/use-config-store";

const videoModels = ["grok-imagine-video", "kling-v3", "veo3.1-fast", "seedance-1-5-pro", "MiniMax-Hailuo-2.3", "seedance-2.0", "wan2.6", "sora-2"];

beforeEach(() => {
    useConfigStore.setState({ config: { ...defaultConfig, channels: [{ id: "default", name: "Media Gateway", baseUrl: "https://media-gateway.example.com/v1", apiKey: "k", apiFormat: "openai", models: videoModels.map((name) => ({ name, capability: "video" as const })) }] } });
});

describe("pickFallbackModel with reference roles", () => {
    it("with a connected character portrait it never falls back to a model that only accepts frames", () => {
        const refs = { images: 2, videos: 0, audios: 0, roles: ["first_frame", "character"] };
        const tried = ["default::kling-v3"];
        const next = pickFallbackModel("video", refs, tried, "taskFailed");
        expect(next).toBe("default::veo3.1-fast");
        const after = pickFallbackModel("video", refs, [...tried, next!], "taskFailed");
        expect(after).toBe("default::seedance-2.0");
        // Hailuo, wan2.6, seedance-1-5 y kling-3.0 quedan fuera: no admiten referencias de personaje
        expect(pickFallbackModel("video", refs, [...tried, "default::veo3.1-fast", "default::seedance-2.0"], "taskFailed")).not.toBe("default::MiniMax-Hailuo-2.3");
    });
    it("on content blocks it avoids Veo/Sora and keeps reference compatibility", () => {
        const refs = { images: 1, videos: 0, audios: 0, roles: ["character"] };
        expect(pickFallbackModel("video", refs, ["default::kling-v3"], "moderation")).toBe("default::grok-imagine-video");
    });
    it("without roles it keeps the classic ladder", () => {
        expect(pickFallbackModel("video", { images: 1, videos: 0, audios: 0 }, ["default::grok-imagine-video"], "taskFailed")).toBe("default::kling-v3");
    });
});
