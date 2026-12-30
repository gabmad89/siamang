import { describe, expect, it } from "vitest";

import { expandDirectorMentions } from "@/lib/director/mentions";

const refs = [
    { id: "a", nodeId: "a", kind: "image" as const, label: "Image 1", title: "WhatsApp Image", active: true },
    { id: "b", nodeId: "b", kind: "image" as const, label: "Image 12", title: "Image 12", active: true },
    { id: "c", nodeId: "c", kind: "video" as const, label: "Reference videos 1", title: "clip.mp4", active: true },
];

describe("Director mentions", () => {
    it("adds the label → nodeId map only for present mentions (without confusing Image 1 with Image 12)", () => {
        const out = expandDirectorMentions("Scale Image 12 and use Reference videos 1 as base", refs);
        expect(out).toContain("Image 12 = nodeId b");
        expect(out).toContain("Reference videos 1 / “clip.mp4” = nodeId c (video)");
        expect(out).not.toContain("nodeId a");
    });
    it("without mentions leaves the text intact", () => {
        expect(expandDirectorMentions("arrange the canvas", refs)).toBe("arrange the canvas");
    });
});
