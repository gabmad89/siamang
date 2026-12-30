import { describe, expect, it } from "vitest";

import { addEntries, deleteElements, emptySnapshot, normalizeProject, reorderClip, setTransition, splitElement, trimElement, videoTrack } from "@/lib/montage/model";
import { frameAt, gainAt } from "@/lib/montage/render";
import { applyOps } from "@/lib/montage/api";
import type { MontageProject } from "@/lib/montage/types";

const vid = (name: string, seconds: number, place?: Record<string, unknown>) => ({ fileName: name, mediaKey: `k:${name}`, mime: "video/mp4", sourceDuration: seconds, width: 1920, height: 1080, place: place as never });

describe("montador sencillo · modelo", () => {
    it("adds consecutive shots without placement", () => {
        const s = addEntries(emptySnapshot("p", "P"), [vid("a.mp4", 5), vid("b.mp4", 4)]);
        const clips = videoTrack(s).elements;
        expect(clips.map((c) => [c.start, c.end])).toEqual([
            [0, 5],
            [5, 9],
        ]);
        expect(s.duration).toBe(9);
    });

    it("a cross-dissolve overlaps shots and shortens the cut", () => {
        let s = addEntries(emptySnapshot("p", "P"), [vid("a.mp4", 5), vid("b.mp4", 4)]);
        const b = videoTrack(s).elements[1];
        s = setTransition(s, b.id, "dissolve", 1);
        const clips = videoTrack(s).elements;
        expect(clips[1].start).toBeCloseTo(4);
        expect(s.duration).toBeCloseTo(8);
        const f = frameAt(s, 4.5);
        expect(f.layers).toHaveLength(2);
        expect(f.layers[1].alpha).toBeCloseTo(0.5);
    });

    it("reordena, recorta, corta y borra", () => {
        let s = addEntries(emptySnapshot("p", "P"), [vid("a.mp4", 5), vid("b.mp4", 4), vid("c.mp4", 3)]);
        const [a, , c] = videoTrack(s).elements;
        s = reorderClip(s, c.id, 0);
        expect(videoTrack(s).elements.map((e) => e.name)).toEqual(["c.mp4", "a.mp4", "b.mp4"]);
        s = trimElement(s, a.id, { in: 1, duration: 2 });
        const trimmed = videoTrack(s).elements.find((e) => e.id === a.id)!;
        expect(trimmed.in).toBe(1);
        expect(trimmed.duration).toBe(2);
        expect(s.duration).toBeCloseTo(3 + 2 + 4);
        s = splitElement(s, trimmed.id, trimmed.start + 1);
        expect(videoTrack(s).elements).toHaveLength(4);
        expect(s.duration).toBeCloseTo(9);
        s = deleteElements(s, [c.id]);
        expect(videoTrack(s).elements[0].start).toBe(0);
        expect(s.duration).toBeCloseTo(6);
    });

    it("fade to black: veil at the cut and audio to zero", () => {
        let s = addEntries(emptySnapshot("p", "P"), [vid("a.mp4", 4), vid("b.mp4", 4)]);
        const [a, b] = videoTrack(s).elements;
        s = setTransition(s, b.id, "fadeBlack", 1);
        expect(frameAt(s, 4).black).toBeCloseTo(1);
        expect(frameAt(s, 3.75).black).toBeCloseTo(0.5);
        expect(gainAt(s, videoTrack(s).elements[0], 3.99)).toBeLessThan(0.05);
        expect(gainAt(s, a, 1)).toBeCloseTo(1);
    });

    it("Director operations (applyOps)", () => {
        const s0 = addEntries(emptySnapshot("p", "P"), [vid("a.mp4", 5), vid("b.mp4", 4)]);
        const [, b] = videoTrack(s0).elements;
        const { snapshot, results } = applyOps(s0, [
            { op: "transition", id: b.id, type: "slideLeft", seconds: 0.5 },
            { op: "move", id: b.id, index: 0 },
            { op: "aspect", ratio: "9:16" },
            { op: "ending", type: "fadeBlack", seconds: 1 },
        ]);
        expect(results.every((r) => r.ok)).toBe(true);
        expect(videoTrack(snapshot).elements[0].id).toBe(b.id);
        expect(snapshot.canvas.aspect).toBe("9:16");
        expect(snapshot.ending?.type).toBe("fadeBlack");
    });

    it("opens projects from the previous editor (V1/V2 and twin audio A1)", () => {
        const project: MontageProject = {
            id: "old",
            name: "Antiguo",
            createdAt: "",
            updatedAt: "",
            media: [
                { key: "m1", fileName: "E01.mp4", type: "video/mp4" },
                { key: "m2", fileName: "E02.mp4", type: "video/mp4" },
            ],
            snapshot: {
                projectId: "old",
                name: "Antiguo",
                editor: "x",
                canvas: { width: 1920, height: 1080, aspect: "16:9", fps: 24 },
                duration: 8,
                playhead: 0,
                tracks: [
                    { id: "v1", layer: "V1", name: "V1", type: "video", group: "main", elements: [{ id: "1", name: "E01.mp4", type: "video", start: 0, end: 4, duration: 4, in: 0, sourceDuration: 5 }] },
                    { id: "v2", layer: "V2", name: "V2", type: "video", group: "overlay", elements: [{ id: "2", name: "E02.mp4", type: "video", start: 4, end: 8, duration: 4, in: 0, sourceDuration: 5 }] },
                    { id: "a1", layer: "A1", name: "A1", type: "audio", group: "audio", elements: [{ id: "3", name: "E01.mp4", type: "audio", start: 0, end: 4, duration: 4, in: 0 }] },
                ],
            },
        };
        const s = normalizeProject(project);
        expect(videoTrack(s).elements.map((e) => e.name)).toEqual(["E01.mp4", "E02.mp4"]);
        expect(s.tracks.filter((t) => t.type === "audio").flatMap((t) => t.elements)).toHaveLength(0);
        expect(s.duration).toBeCloseTo(8);
    });
});
