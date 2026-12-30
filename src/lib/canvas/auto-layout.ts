// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Automatic canvas layout: layered hierarchy from left to right following the connections
// (references → results), one block per connected node group, and loose nodes in a grid at the end.
import { CanvasNodeType, type CanvasConnection, type CanvasNodeData } from "@/types/canvas";

export type LayoutMove = { id: string; position: { x: number; y: number } };

const GAP_X = 96; // spacing between layers (columns)
const GAP_Y = 56; // spacing between nodes in the same layer
const GAP_COMPONENT = 160; // spacing between connected blocks
const GAP_LOOSE = 48; // spacing in the loose nodes grid

type Item = { id: string; width: number; height: number; y: number; x: number; typeRank: number; order: number; members: CanvasNodeData[] };

/** Starting number for the title ("03 · Shot…") to respect the order of numbered shots. */
function titleOrder(title: string) {
    const match = /^\s*(\d{1,3})\s*[·.\-–:]/.exec(title || "");
    return match ? Number(match[1]) : Number.POSITIVE_INFINITY;
}

const TYPE_RANK: Record<string, number> = { [CanvasNodeType.Text]: 0, [CanvasNodeType.Config]: 1, [CanvasNodeType.Image]: 2, [CanvasNodeType.Video]: 3, [CanvasNodeType.Audio]: 4, [CanvasNodeType.Group]: 5 };

/** Computes the new positions (only returns the nodes that change). */
export function computeAutoLayout(nodes: CanvasNodeData[], connections: CanvasConnection[]): LayoutMove[] {
    if (!nodes.length) return [];
    const byId = new Map(nodes.map((n) => [n.id, n]));
    // A group and its children move as one block; children aren't laid out separately
    const groupOf = new Map<string, string>();
    for (const node of nodes) {
        const groupId = node.metadata?.groupId;
        if (groupId && byId.has(groupId) && groupId !== node.id) groupOf.set(node.id, groupId);
    }
    const items = new Map<string, Item>();
    for (const node of nodes) {
        if (groupOf.has(node.id)) continue;
        const members = node.type === CanvasNodeType.Group ? [node, ...nodes.filter((n) => groupOf.get(n.id) === node.id)] : [node];
        const minX = Math.min(...members.map((m) => m.position.x));
        const minY = Math.min(...members.map((m) => m.position.y));
        const maxX = Math.max(...members.map((m) => m.position.x + m.width));
        const maxY = Math.max(...members.map((m) => m.position.y + m.height));
        items.set(node.id, { id: node.id, width: maxX - minX, height: maxY - minY, x: minX, y: minY, typeRank: TYPE_RANK[node.type] ?? 9, order: titleOrder(node.title), members });
    }
    const itemOf = (id: string) => (groupOf.has(id) ? groupOf.get(id)! : id);

    // Directed graph between blocks (source → target), no loops or duplicates
    const out = new Map<string, Set<string>>();
    const inn = new Map<string, Set<string>>();
    for (const id of items.keys()) {
        out.set(id, new Set());
        inn.set(id, new Set());
    }
    for (const conn of connections) {
        const from = itemOf(conn.fromNodeId);
        const to = itemOf(conn.toNodeId);
        if (!items.has(from) || !items.has(to) || from === to) continue;
        out.get(from)!.add(to);
        inn.get(to)!.add(from);
    }
    // Break cycles (back edges in DFS) so layers can be assigned
    const state = new Map<string, 0 | 1 | 2>();
    const removeEdge = (a: string, b: string) => {
        out.get(a)!.delete(b);
        inn.get(b)!.delete(a);
    };
    const visit = (id: string) => {
        state.set(id, 1);
        for (const next of Array.from(out.get(id)!)) {
            const s = state.get(next) || 0;
            if (s === 1) removeEdge(id, next);
            else if (s === 0) visit(next);
        }
        state.set(id, 2);
    };
    for (const id of items.keys()) if (!state.get(id)) visit(id);

    // Componentes conexas (no dirigidas)
    const seen = new Set<string>();
    const components: string[][] = [];
    for (const id of items.keys()) {
        if (seen.has(id)) continue;
        const stack = [id];
        const comp: string[] = [];
        seen.add(id);
        while (stack.length) {
            const cur = stack.pop()!;
            comp.push(cur);
            for (const n of [...out.get(cur)!, ...inn.get(cur)!]) {
                if (!seen.has(n)) {
                    seen.add(n);
                    stack.push(n);
                }
            }
        }
        components.push(comp);
    }

    // Global origin: top-left corner of the current content
    const originX = Math.min(...Array.from(items.values()).map((i) => i.x));
    const originY = Math.min(...Array.from(items.values()).map((i) => i.y));
    const moves = new Map<string, { x: number; y: number }>();
    const place = (item: Item, x: number, y: number) => {
        const dx = x - item.x;
        const dy = y - item.y;
        for (const member of item.members) moves.set(member.id, { x: member.position.x + dx, y: member.position.y + dy });
    };

    const connected = components.filter((c) => c.length > 1).sort((a, b) => b.length - a.length || minY(a) - minY(b));
    const loose = components.filter((c) => c.length === 1).map((c) => items.get(c[0])!);

    // 1) Each connected block is layered in local coordinates (0,0)
    type Block = { width: number; height: number; cells: Array<{ item: Item; x: number; y: number }> };
    const blocks: Block[] = connected.map((comp) => {
        // Layers by longest path from the sources
        const layer = new Map<string, number>();
        const indeg = new Map(comp.map((id) => [id, Array.from(inn.get(id)!).filter((p) => comp.includes(p)).length]));
        const queue = comp.filter((id) => indeg.get(id) === 0).sort((a, b) => items.get(a)!.y - items.get(b)!.y);
        for (const id of queue) layer.set(id, 0);
        while (queue.length) {
            const id = queue.shift()!;
            for (const next of out.get(id)!) {
                if (!comp.includes(next)) continue;
                layer.set(next, Math.max(layer.get(next) ?? 0, (layer.get(id) ?? 0) + 1));
                indeg.set(next, (indeg.get(next) || 0) - 1);
                if (indeg.get(next) === 0) queue.push(next);
            }
        }
        for (const id of comp) if (!layer.has(id)) layer.set(id, 0);
        const depth = Math.max(...Array.from(layer.values())) + 1;
        const layers: string[][] = Array.from({ length: depth }, () => []);
        for (const id of comp) layers[layer.get(id)!].push(id);
        // Order within each layer: type and original position (layer 0), then barycenter of the predecessors
        const order = new Map<string, number>();
        layers[0].sort((a, b) => items.get(a)!.typeRank - items.get(b)!.typeRank || items.get(a)!.order - items.get(b)!.order || items.get(a)!.y - items.get(b)!.y).forEach((id, i) => order.set(id, i));
        for (let l = 1; l < depth; l += 1) {
            const bary = (id: string) => {
                const preds = Array.from(inn.get(id)!).filter((p) => order.has(p));
                return preds.length ? preds.reduce((sum, p) => sum + order.get(p)!, 0) / preds.length : Number.POSITIVE_INFINITY;
            };
            layers[l].sort((a, b) => bary(a) - bary(b) || items.get(a)!.order - items.get(b)!.order || items.get(a)!.y - items.get(b)!.y).forEach((id, i) => order.set(id, i));
        }
        const layerWidth = layers.map((ids) => Math.max(...ids.map((id) => items.get(id)!.width)));
        const layerHeight = layers.map((ids) => ids.reduce((sum, id) => sum + items.get(id)!.height, 0) + GAP_Y * (ids.length - 1));
        const blockHeight = Math.max(...layerHeight);
        const cells: Block["cells"] = [];
        let x = 0;
        layers.forEach((ids, l) => {
            let y = (blockHeight - layerHeight[l]) / 2; // layers vertically centered in the block
            for (const id of ids) {
                const item = items.get(id)!;
                cells.push({ item, x: x + (layerWidth[l] - item.width) / 2, y });
                y += item.height + GAP_Y;
            }
            x += layerWidth[l] + GAP_X;
        });
        return { width: x - GAP_X, height: blockHeight, cells };
    });

    // 2) Blocks are spread across rows so the whole has a balanced aspect ratio (not an endless column)
    const totalArea = blocks.reduce((sum, b) => sum + (b.width + GAP_COMPONENT) * (b.height + GAP_COMPONENT), 0) + loose.reduce((sum, i) => sum + (i.width + GAP_LOOSE) * (i.height + GAP_LOOSE), 0);
    const widest = Math.max(0, ...blocks.map((b) => b.width), ...loose.slice(0, 4).map((i) => i.width * 4 + GAP_LOOSE * 3));
    const targetWidth = Math.max(widest, Math.sqrt(totalArea) * 1.5);
    let rowX = originX;
    let rowTop = originY;
    let rowHeight = 0;
    for (const block of blocks) {
        if (rowX > originX && rowX + block.width > originX + targetWidth) {
            rowX = originX;
            rowTop += rowHeight + GAP_COMPONENT;
            rowHeight = 0;
        }
        for (const cell of block.cells) place(cell.item, rowX + cell.x, rowTop + cell.y);
        rowX += block.width + GAP_COMPONENT;
        rowHeight = Math.max(rowHeight, block.height);
    }
    const cursorY = blocks.length ? rowTop + rowHeight + GAP_COMPONENT : originY;

    // 3) Loose nodes: grid sorted by type, shot number and original position
    if (loose.length) {
        loose.sort((a, b) => a.typeRank - b.typeRank || a.order - b.order || a.y - b.y || a.x - b.x);
        let x = originX;
        let top = cursorY;
        let height = 0;
        for (const item of loose) {
            if (x > originX && x + item.width > originX + targetWidth) {
                x = originX;
                top += height + GAP_LOOSE;
                height = 0;
            }
            place(item, x, top);
            x += item.width + GAP_LOOSE;
            height = Math.max(height, item.height);
        }
    }

    return Array.from(moves.entries())
        .filter(([id, pos]) => {
            const node = byId.get(id);
            return node && (Math.abs(node.position.x - pos.x) > 0.5 || Math.abs(node.position.y - pos.y) > 0.5);
        })
        .map(([id, position]) => ({ id, position: { x: Math.round(position.x), y: Math.round(position.y) } }));

    function minY(comp: string[]) {
        return Math.min(...comp.map((id) => items.get(id)!.y));
    }
}
