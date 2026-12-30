// Persistent Director bible and shot plan: versions, roles on nodes, stale shots
import { beforeEach, describe, expect, it } from "vitest";

import type { CanvasAgentOp, CanvasAgentSnapshot } from "@/lib/canvas/canvas-agent-ops";
import { applyCanvasAgentOps } from "@/lib/canvas/canvas-agent-ops";
import { runDirectorTool } from "@/lib/director/tools";
import { currentDirectorProject, useDirectorStore } from "@/stores/use-director-store";
import { CanvasNodeType, type CanvasNodeData } from "@/types/canvas";

function node(id: string, type: CanvasNodeData["type"], extra: Partial<CanvasNodeData["metadata"]> = {}): CanvasNodeData {
    return { id, type, title: id, position: { x: 0, y: 0 }, width: 320, height: 320, metadata: { content: type === CanvasNodeType.Text ? "" : `blob:${id}`, status: "success", ...extra } };
}

let snapshot: CanvasAgentSnapshot;

beforeEach(() => {
    snapshot = { projectId: "c1", title: "Canvas", nodes: [node("retrato-lucia", CanvasNodeType.Image), node("cuerpo-lucia", CanvasNodeType.Image), node("placa-faro", CanvasNodeType.Image), node("s1", CanvasNodeType.Video), node("s2", CanvasNodeType.Video)], connections: [], selectedNodeIds: [], viewport: { x: 0, y: 0, k: 1 } };
    const store = useDirectorStore.getState();
    store.setCanvasApi({
        canvasId: "c1",
        getSnapshot: () => snapshot,
        applyOps: (ops: CanvasAgentOp[]) => {
            snapshot = { ...applyCanvasAgentOps(snapshot, ops), projectId: "c1", title: snapshot.title };
            return snapshot;
        },
        sendNodesToTimeline: async () => 0,
        renameCanvas: (title) => {
            snapshot = { ...snapshot, title };
        },
    });
    store.createProject({ canvasId: "c1", name: "Test" });
});

describe("project_set_bible / project_set_shots", () => {
    it("saves characters and scenes with version 1 and marks nodes with their role and entity", async () => {
        await runDirectorTool("project_set_bible", {
            characters: [{ id: "Lucía", name: "Lucía", identity: "woman 34, dark curly hair", masterNodeId: "retrato-lucia", refNodeIds: ["cuerpo-lucia"] }],
            locations: [{ id: "faro", name: "Faro", description: "white lighthouse on a cliff", refNodeIds: ["placa-faro"] }],
            style: { look: "35mm, warm" },
        });
        const bible = currentDirectorProject()!.bible!;
        expect(bible.characters[0]).toMatchObject({ id: "lucía", version: 1, masterNodeId: "retrato-lucia", refNodeIds: ["cuerpo-lucia"] });
        expect(bible.locations[0]).toMatchObject({ id: "faro", version: 1 });
        const byId = Object.fromEntries(snapshot.nodes.map((n) => [n.id, n.metadata]));
        expect(byId["retrato-lucia"]).toMatchObject({ referenceRole: "character", referenceSubject: "lucía" });
        expect(byId["cuerpo-lucia"]).toMatchObject({ referenceRole: "character", referenceSubject: "lucía" });
        expect(byId["placa-faro"]).toMatchObject({ referenceRole: "location", referenceSubject: "faro" });
    });
    it("the plan stores entity versions and an identity change marks shots as stale", async () => {
        await runDirectorTool("project_set_bible", { characters: [{ id: "lucia", name: "Lucía", identity: "v1", masterNodeId: "retrato-lucia" }] });
        const plan = (await runDirectorTool("project_set_shots", { title: "Corto", shots: [{ id: "S1", nodeId: "s1", scene: "A", characters: ["lucia"], seconds: 5 }, { id: "S2", nodeId: "s2", scene: "A", characters: [] }] })) as { shots: number };
        expect(plan.shots).toBe(2);
        const project = currentDirectorProject()!;
        expect(project.shotOrder).toEqual(["s1", "s2"]);
        expect(project.status).toBe("generating");
        expect(project.shots![0].refVersions).toEqual({ lucia: 1 });
        expect(snapshot.title).toBe("Corto");
        // Changing identity → version 2 → S1 becomes stale, S2 does not
        const result = (await runDirectorTool("project_set_bible", { characters: [{ id: "lucia", name: "Lucía", identity: "v2 new face" }] })) as { staleShots: string[] };
        expect(currentDirectorProject()!.bible!.characters[0].version).toBe(2);
        expect(result.staleShots).toEqual(["S1"]);
    });
    it("canvas_set_reference_role validates the role and canvas_get_state exposes it alongside the bible", async () => {
        await expect(runDirectorTool("canvas_set_reference_role", { nodeId: "placa-faro", role: "hero" })).rejects.toThrow(/Papel desconocido/);
        await runDirectorTool("canvas_set_reference_role", { nodeId: "placa-faro", role: "first_frame" });
        const state = (await runDirectorTool("canvas_get_state", {})) as { nodes: Array<{ id: string; referenceRole?: string }>; bible?: unknown };
        expect(state.nodes.find((n) => n.id === "placa-faro")?.referenceRole).toBe("first_frame");
    });
});

describe("charactersForShot / isWideShot (control de continuidad)", () => {
    it("an empty character list in the plan means 'none' (crowd shot), no plan means 'all'", async () => {
        const { charactersForShot, isWideShot } = await import("@/lib/director/continuity-check");
        await runDirectorTool("project_set_bible", {
            characters: [{ id: "Lucía", name: "Lucía", identity: "woman", masterNodeId: "retrato-lucia", refNodeIds: [] }],
        });
        expect(charactersForShot("s1").characters.map((c) => c.name)).toEqual(["Lucía"]);
        await runDirectorTool("project_set_shots", {
            shots: [
                { id: "S1", nodeId: "s1", scene: "A", size: "PG", characters: [] },
                { id: "S2", nodeId: "s2", scene: "A", size: "PM", characters: ["Lucía"] },
            ],
        });
        expect(charactersForShot("s1").characters).toEqual([]);
        expect(charactersForShot("s2").characters.map((c) => c.name)).toEqual(["Lucía"]);
        expect(isWideShot({ id: "x", nodeId: "s1", scene: "A", size: "Wide aerial shot" })).toBe(true);
        expect(isWideShot({ id: "x", nodeId: "s1", scene: "A", size: "Epic low-angle wide shot" })).toBe(true);
        expect(isWideShot({ id: "x", nodeId: "s1", scene: "A", size: "PM contrapicado" })).toBe(false);
        expect(isWideShot({ id: "x", nodeId: "s1", scene: "A", size: "PM trasero → PP" })).toBe(false);
        expect(isWideShot(undefined)).toBe(false);
    });
});
