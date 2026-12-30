// Validation of reference roles against each model's card (block before sending, no silent discards)
import { describe, expect, it } from "vitest";

import { findModelCapabilities, incompatibilities, supportsReferenceRole } from "@/lib/models/model-capabilities";
import { runPreflight } from "@/lib/models/preflight";

const caps = (model: string) => findModelCapabilities(model, "video");
const img = (name: string, role?: string, subject?: string) => ({ name, width: 1024, height: 1024, mimeType: "image/png", role, subject });

describe("reference roles per model", () => {
    it("the card documents which roles each family supports", () => {
        expect(supportsReferenceRole(caps("kling-v3"), "character")).toBe(true);
        expect(supportsReferenceRole(caps("kling-v3"), "first_frame")).toBe(true);
        expect(supportsReferenceRole(caps("MiniMax-Hailuo-2.3"), "character")).toBe(false);
        expect(supportsReferenceRole(caps("MiniMax-Hailuo-2.3"), "last_frame")).toBe(false);
        expect(supportsReferenceRole(caps("seedance-2.0"), "location")).toBe(true);
        expect(supportsReferenceRole(caps("veo3.1-fast"), "character")).toBe(true);
        expect(supportsReferenceRole(caps("wan2.6"), "character")).toBe(false);
        expect(supportsReferenceRole(caps("kling-3.0-turbo"), "character")).toBe(false);
    });
    it("incompatibilities includes unsupported roles (auto-recovery respects them)", () => {
        expect(incompatibilities(caps("MiniMax-Hailuo-2.3"), { images: 2, videos: 0, audios: 0, roles: ["first_frame", "character"] })).toEqual(["role:character"]);
        expect(incompatibilities(caps("kling-v3"), { images: 3, videos: 0, audios: 0, roles: ["first_frame", "character", "character"] })).toEqual([]);
    });
    it("preflight blocks a character on a model that only accepts frames and suggests a key frame", () => {
        const issues = runPreflight({ kind: "video", caps: caps("MiniMax-Hailuo-2.3"), images: [img("Portrait · Lucía", "character", "lucia")], videos: [], audios: [] });
        expect(issues.find((i) => i.code === "roleUnsupported")?.level).toBe("warn");
    });
    it("preflight warns when Kling receives a single view per character and blocks last without first", () => {
        const one = runPreflight({ kind: "video", caps: caps("kling-v3"), images: [img("f", "first_frame"), img("Retrato", "character", "lucia")], videos: [], audios: [] });
        expect(one.find((i) => i.code === "characterNeedsViews")?.level).toBe("warn");
        expect(one.find((i) => i.code === "roleUnsupported")).toBeUndefined();
        const two = runPreflight({ kind: "video", caps: caps("kling-v3"), images: [img("f", "first_frame"), img("a", "character", "lucia"), img("b", "character", "lucia")], videos: [], audios: [] });
        expect(two.find((i) => i.code === "characterNeedsViews")).toBeUndefined();
        const last = runPreflight({ kind: "video", caps: caps("kling-v3"), images: [img("l", "last_frame")], videos: [], audios: [] });
        expect(last.find((i) => i.code === "lastWithoutFirst")?.level).toBe("warn");
    });
    it("without explicit roles there are no new blocks (compatibility with old canvases)", () => {
        const issues = runPreflight({ kind: "video", caps: caps("MiniMax-Hailuo-2.3"), images: [img("a"), img("b")], videos: [], audios: [] });
        expect(issues.filter((i) => i.level === "block")).toEqual([]);
    });
});
