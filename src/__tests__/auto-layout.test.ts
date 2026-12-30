// Automatic layout: layers by connections and no overlaps
import { describe, expect, it } from "vitest";

import { computeAutoLayout } from "@/lib/canvas/auto-layout";
import { CanvasNodeType, type CanvasNodeData } from "@/types/canvas";

const n = (id: string, type: CanvasNodeData["type"], x: number, y: number): CanvasNodeData => ({ id, type, title: id, position: { x, y }, width: 200, height: 200, metadata: {} });

describe("computeAutoLayout", () => {
    it("places references to the left of results and does not overlap nodes", () => {
        const nodes = [n("text", CanvasNodeType.Text, 500, 500), n("portrait", CanvasNodeType.Image, 900, 100), n("shot1", CanvasNodeType.Video, 0, 0), n("shot2", CanvasNodeType.Video, 10, 10), n("loose", CanvasNodeType.Image, 5, 5)];
        const connections = [
            { id: "c1", fromNodeId: "text", toNodeId: "portrait" },
            { id: "c2", fromNodeId: "portrait", toNodeId: "shot1" },
            { id: "c3", fromNodeId: "portrait", toNodeId: "shot2" },
        ];
        const moves = computeAutoLayout(nodes, connections);
        const pos = Object.fromEntries(nodes.map((node) => [node.id, moves.find((m) => m.id === node.id)?.position || node.position]));
        expect(pos.text.x).toBeLessThan(pos.portrait.x);
        expect(pos.portrait.x).toBeLessThan(pos.shot1.x);
        expect(pos.shot1.x).toBe(pos.shot2.x);
        expect(pos.shot1.y).not.toBe(pos.shot2.y);
        // no overlap
        const rects = Object.entries(pos).map(([id, p]) => ({ id, ...p }));
        for (const a of rects) for (const b of rects) if (a.id !== b.id) expect(a.x + 200 <= b.x || b.x + 200 <= a.x || a.y + 200 <= b.y || b.y + 200 <= a.y).toBe(true);
    });
});
