import { describe, expect, it } from "vitest";
import { detectVariationRequest } from "@/lib/canvas/variations";

describe("variaciones (1.9.163)", () => {
    it("reference labels don't count as quantity", () => {
        expect(detectVariationRequest("The same man from Image 2, Image 3 and Reference videos 1 enters the classroom", 1)).toBeNull();
    });
    it("a long, detailed prompt is a single shot", () => {
        const long = "Cinematic long take. ".repeat(20) + "Four students write; the other three students look up. Generate 3 different videos.";
        expect(detectVariationRequest(long, 3)).toBeNull();
    });
    it("a short, explicit request still works", () => {
        expect(detectVariationRequest("generate 3 images of a husky in different settings", 1)).toBe(3);
    });
});
