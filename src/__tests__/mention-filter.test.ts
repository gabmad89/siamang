import { describe, expect, it } from "vitest";
import { buildNodeGenerationContext } from "@/components/canvas/canvas-node-generation";
import { CanvasNodeType, type CanvasNodeData } from "@/types/canvas";
import { buildNodeMentionReferences } from "@/lib/canvas/canvas-resource-references";

const img = (id: string): CanvasNodeData => ({ id, type: CanvasNodeType.Image, title: id, position: { x: 0, y: 0 }, width: 100, height: 100, metadata: { content: `data:image/png;base64,AA${id}`, status: "success", storageKey: `image:${id}` } } as CanvasNodeData);
const vid = (id: string): CanvasNodeData => ({ id, type: CanvasNodeType.Video, title: id, position: { x: 0, y: 0 }, width: 100, height: 100, metadata: { content: `blob:${id}`, status: "success", storageKey: `video:${id}`, mimeType: "video/mp4" } } as CanvasNodeData);
const target: CanvasNodeData = { id: "t", type: CanvasNodeType.Video, title: "t", position: { x: 0, y: 0 }, width: 100, height: 100, metadata: { status: "idle" } } as CanvasNodeData;
const nodes = [img("a"), img("b"), vid("v"), target];
const connections = ["a", "b", "v"].map((from, i) => ({ id: String(i), fromNodeId: from, toNodeId: "t" }));

const L = () => buildNodeMentionReferences(target, nodes, connections).map((r) => r.label);
describe("only the mentioned references are sent (1.9.166)", () => {
    it("without the video chip, the video is not sent even if still connected", () => {
        const ctx = buildNodeGenerationContext("t", nodes, connections, `The classroom of ${L()[0]} with the teacher of ${L()[1]}`);
        expect(ctx.videoCount).toBe(0);
        expect(ctx.imageCount).toBe(2);
    });
    it("labels are renumbered when a reference is removed", () => {
        const ctx = buildNodeGenerationContext("t", nodes, connections, `Only the teacher of ${L()[1]}`);
        expect(ctx.imageCount).toBe(1);
        expect(ctx.prompt).toContain(L()[0]);
        expect(ctx.prompt).not.toContain(L()[1]);
    });
    it("with no mention at all, everything connected is sent", () => {
        const ctx = buildNodeGenerationContext("t", nodes, connections, "Un aula");
        expect(ctx.imageCount + ctx.videoCount).toBe(3);
    });
});
