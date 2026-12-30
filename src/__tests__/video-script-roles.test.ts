// Checks that the video script translates reference roles (first_frame, character, location…) into the fields
// real ones of each Media Gateway family (the provider docs): image_urls, image_with_roles, element_list, generation_type…
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(resolve(__dirname, "../../public/media-gateway-video-script.js"), "utf8");
const fnSource = source.match(/function buildImageInputs[\s\S]*?\n}\n/)?.[0];
if (!fnSource) throw new Error("buildImageInputs not found in the script");
// eslint-disable-next-line @typescript-eslint/no-implied-eval
const buildImageInputs = new Function(`${fnSource}; return buildImageInputs;`)() as (family: string, urls: string[], roles: Array<{ role?: string; subject?: string; name?: string }>) => { body: Record<string, unknown>; dropped: Array<{ name: string; role: string; why: string }>; mode: string; elements: string[] };

const r = (role: string, subject = "") => ({ role, subject, name: `${role}${subject ? "-" + subject : ""}` });

describe("media-gateway-video-script · buildImageInputs", () => {
    it("the bundled script matches the public one", () => {
        const bundled = readFileSync(resolve(__dirname, "../assets/media-gateway-video-script.js"), "utf8");
        expect(bundled).toBe(source);
        expect(source).toMatch(/@utopia-script video v37/);
    });
    it("kling-v3: first frame + element_list per character (2–4 views) and a warning if there is only one view", () => {
        const out = buildImageInputs("kling3", ["f", "l1", "l2", "p1"], [r("first_frame"), r("character", "lucia"), r("character", "lucia"), r("character", "pedro")]);
        expect(out.body.image_urls).toEqual(["f"]);
        expect(out.body.element_list).toEqual([expect.objectContaining({ name: "lucia", element_input_urls: ["l1", "l2"] })]);
        expect(out.dropped.map((d) => d.name)).toEqual(["pedro"]);
        expect(out.elements).toEqual(["lucia"]);
    });
    it("skyreels-v4: subjects with character role → ref_images @Actor-n (Omni); without roles → first_frame_image / end_frame_image (I2V)", () => {
        const omni = buildImageInputs("skyreels", ["p1", "p2", "loc"], [r("character", "ana"), r("character", "ana"), r("location", "playa")]);
        expect(omni.body.ref_images).toEqual([{ tag: "@Actor-1", type: "image", image_urls: ["p1", "p2"] }]);
        expect(omni.body.first_frame_image).toBeUndefined();
        expect(omni.elements).toEqual(["Actor-1"]);
        expect(omni.dropped.map((d) => d.role)).toEqual(["location"]);
        const i2v = buildImageInputs("skyreels", ["a", "b"], [{}, {}]);
        expect(i2v.body).toEqual({ first_frame_image: "a", end_frame_image: "b" });
        expect(buildImageInputs("skyreels", ["k", "p"], [r("first_frame"), r("character", "ana")]).body.first_frame_image).toBe("k");
    });
    it("kling-v3 without roles: classic behavior 1 = first frame, 2 = first and last", () => {
        expect(buildImageInputs("kling3", ["a", "b"], [{}, {}]).body.image_urls).toEqual(["a", "b"]);
        expect(buildImageInputs("kling3", ["a"], [{}]).body.image_urls).toEqual(["a"]);
    });
    it("seedance-2.x: image_with_roles with first_frame + reference_image (character and setting)", () => {
        const out = buildImageInputs("seedance2", ["f", "c", "loc"], [r("first_frame"), r("character", "lucia"), r("location", "faro")]);
        expect(out.body.image_with_roles).toEqual([
            { url: "f", role: "first_frame" },
            { url: "c", role: "reference_image" },
            { url: "loc", role: "reference_image" },
        ]);
        expect(out.dropped).toEqual([]);
        expect(out.mode).toBe("frames");
    });
    it("seedance-1.x: frames only; character references are discarded with a warning", () => {
        const out = buildImageInputs("seedance1", ["f", "c"], [r("first_frame"), r("character", "lucia")]);
        expect(out.body.image_with_roles).toEqual([{ url: "f", role: "first_frame" }]);
        expect(out.dropped[0].role).toBe("character");
    });
    it("veo3.1: reference mode with up to 3 references, frame mode with frames", () => {
        const ref = buildImageInputs("veo", ["a", "b"], [r("character", "lucia"), r("location", "faro")]);
        expect(ref.body).toEqual({ image_urls: ["a", "b"], generation_type: "reference" });
        const frame = buildImageInputs("veo", ["f", "l", "c"], [r("first_frame"), r("last_frame"), r("character", "lucia")]);
        expect(frame.body).toEqual({ image_urls: ["f", "l"], generation_type: "frame" });
        expect(frame.dropped).toHaveLength(1);
    });
    it("hailuo / wan 2.x: first frame only; with a character and no frame it uses the portrait as the frame and warns", () => {
        const hailuo = buildImageInputs("hailuo", ["c", "f"], [r("character", "lucia"), r("first_frame")]);
        expect(hailuo.body).toEqual({ first_frame_image: "f" });
        expect(hailuo.dropped).toHaveLength(1);
        const wan = buildImageInputs("wan", ["c"], [r("character", "lucia")]);
        expect(wan.body).toEqual({ image_urls: ["c"] });
        expect(wan.dropped).toEqual([]);
    });
    it("minimax-h3: fotogramas y referencias son excluyentes", () => {
        expect(buildImageInputs("minimaxh3", ["a", "b"], [r("character", "x"), r("character", "y")]).body).toEqual({ image_urls: ["a", "b"] });
        expect(buildImageInputs("minimaxh3", ["f", "c"], [r("first_frame"), r("character", "x")]).body).toEqual({ first_frame_image: "f" });
    });
    it("kling-v3-omni: frames in image_with_roles and single-view subjects as a loose reference", () => {
        const out = buildImageInputs("klingomni", ["f", "c1", "loc"], [r("first_frame"), r("character", "lucia"), r("location", "faro")]);
        expect(out.body.image_with_roles).toEqual([
            { url: "f", role: "first_frame" },
            { url: "c1", role: "reference" },
            { url: "loc", role: "reference" },
        ]);
        expect(out.body.image_urls).toBeUndefined();
    });
    it("sora: a single reference image", () => {
        const out = buildImageInputs("sora", ["a", "b"], [r("character", "x"), r("location", "y")]);
        expect(out.body.image_urls).toEqual(["a"]);
        expect(out.dropped).toHaveLength(1);
    });
});
