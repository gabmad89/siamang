// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Free spots on the canvas (1.9.74): no creation path checked for overlaps (toolbar, double click, duplicate,
// paste, drop files, generate, crop, split, extend, Director, plugins…). `findFreeSpot` looks for the
// nearest spot (column next to the origin or rings around the center) and `settleNewNodes` is the safety net
// for the canvas `setNodes` and the agent's operations: any new node that overlaps another moves to a free spot.
import { CanvasNodeType, type CanvasNodeData } from "@/types/canvas";

export type CanvasRect = { x: number; y: number; width: number; height: number };

export type FreeSpotOptions = {
    /** Minimum spacing between nodes (canvas px) */
    gap?: number;
    /** Maximum search steps on each axis */
    maxSteps?: number;
    /** "right": column to the right of the origin (generation results); "around": rings around the point */
    flow?: "around" | "right";
};

const DEFAULT_GAP = 40;

export function rectsOverlap(a: CanvasRect, b: CanvasRect, gap = 0) {
    return a.x < b.x + b.width + gap && a.x + a.width + gap > b.x && a.y < b.y + b.height + gap && a.y + a.height + gap > b.y;
}

export function nodeRect(node: CanvasNodeData): CanvasRect {
    return { x: node.position.x, y: node.position.y, width: node.width, height: node.height };
}

export function overlapsAny(rect: CanvasRect, obstacles: CanvasRect[], gap?: number) {
    return obstacles.some((obstacle) => rectsOverlap(rect, obstacle, gap));
}

/** Position (top-left corner) closest to `rect` where it doesn't overlap any obstacle. */
export function findFreeSpot(rect: CanvasRect, obstacles: CanvasRect[], options?: FreeSpotOptions) {
    const gap = options?.gap ?? DEFAULT_GAP;
    const maxSteps = options?.maxSteps ?? 12;
    if (!overlapsAny(rect, obstacles, gap)) return { x: rect.x, y: rect.y };
    const stepX = rect.width + gap;
    const stepY = rect.height + gap;
    const candidates: Array<{ x: number; y: number; cost: number }> = [];
    if ((options?.flow ?? "around") === "right") {
        // columns to the right; within each column, below before above
        for (let column = 0; column <= maxSteps; column += 1)
            for (let row = 0; row <= maxSteps; row += 1)
                for (const sign of row === 0 ? [1] : [1, -1])
                    candidates.push({ x: rect.x + column * stepX, y: rect.y + sign * row * stepY, cost: column * (maxSteps + 1) * 2 + row * 2 + (sign < 0 ? 1 : 0) });
    } else {
        // rings around the point (half step), by distance
        for (let dx = -maxSteps; dx <= maxSteps; dx += 1)
            for (let dy = -maxSteps; dy <= maxSteps; dy += 1) {
                if (!dx && !dy) continue;
                candidates.push({ x: rect.x + dx * stepX * 0.5, y: rect.y + dy * stepY * 0.5, cost: Math.hypot(dx * stepX * 0.5, dy * stepY * 0.5) });
            }
    }
    candidates.sort((a, b) => a.cost - b.cost);
    for (const candidate of candidates) if (!overlapsAny({ ...rect, x: candidate.x, y: candidate.y }, obstacles, gap)) return { x: candidate.x, y: candidate.y };
    // no spot nearby: to the right of everything
    return { x: (obstacles.length ? Math.max(...obstacles.map((obstacle) => obstacle.x + obstacle.width)) : rect.x) + gap, y: rect.y };
}

/** Offset to move a block of rectangles (together) to a free spot. */
export function findFreeOffset(rects: CanvasRect[], obstacles: CanvasRect[], options?: FreeSpotOptions) {
    if (!rects.length) return { dx: 0, dy: 0 };
    const left = Math.min(...rects.map((rect) => rect.x));
    const top = Math.min(...rects.map((rect) => rect.y));
    const right = Math.max(...rects.map((rect) => rect.x + rect.width));
    const bottom = Math.max(...rects.map((rect) => rect.y + rect.height));
    const spot = findFreeSpot({ x: left, y: top, width: right - left, height: bottom - top }, obstacles, options);
    return { dx: spot.x - left, dy: spot.y - top };
}

/** Rectangles of the nodes that get in the way (groups don't count). */
export function obstacleRects(nodes: CanvasNodeData[], excludeIds: string[] = []) {
    const excluded = new Set(excludeIds);
    return nodes.filter((node) => !excluded.has(node.id) && node.type !== CanvasNodeType.Group).map(nodeRect);
}

/** Same as `findFreeSpot` but working with the node's CENTER (like `createCanvasNode`). */
export function findFreeCenter(center: { x: number; y: number }, size: { width: number; height: number }, obstacles: CanvasRect[], flow: FreeSpotOptions["flow"] = "around") {
    const spot = findFreeSpot({ x: center.x - size.width / 2, y: center.y - size.height / 2, ...size }, obstacles, { flow });
    return { x: spot.x + size.width / 2, y: spot.y + size.height / 2 };
}

/**
 * Safety net: nodes that appear in `next` and weren't in `previous` and overlap another are moved to the
 * nearest free spot: as a block if several arrive together; one by one if they overlap each other.
 */
export function settleNewNodes(previous: CanvasNodeData[], next: CanvasNodeData[]) {
    if (next.length <= previous.length && next.length === previous.length) {
        let same = true;
        for (let index = 0; index < next.length; index += 1)
            if (next[index].id !== previous[index]?.id) {
                same = false;
                break;
            }
        if (same) return next;
    }
    const previousIds = new Set(previous.map((node) => node.id));
    const added = next.filter((node) => !previousIds.has(node.id) && node.type !== CanvasNodeType.Group && !node.metadata?.groupId && node.width > 0 && node.height > 0);
    if (!added.length) return next;
    const addedIds = new Set(added.map((node) => node.id));
    const obstacles = next.filter((node) => !addedIds.has(node.id) && node.type !== CanvasNodeType.Group).map(nodeRect);
    const addedRects = added.map(nodeRect);
    if (!addedRects.some((rect) => overlapsAny(rect, obstacles, 16))) return next;
    const overlapEachOther = addedRects.some((rect, index) => addedRects.some((other, otherIndex) => otherIndex > index && rectsOverlap(rect, other)));
    const positions = new Map<string, { x: number; y: number }>();
    if (overlapEachOther) {
        const placed = [...obstacles];
        for (const node of added) {
            const spot = findFreeSpot(nodeRect(node), placed, { flow: "right" });
            positions.set(node.id, spot);
            placed.push({ ...nodeRect(node), ...spot });
        }
    } else {
        const { dx, dy } = findFreeOffset(addedRects, obstacles, { flow: "right" });
        added.forEach((node) => positions.set(node.id, { x: node.position.x + dx, y: node.position.y + dy }));
    }
    return next.map((node) => (positions.has(node.id) ? { ...node, position: positions.get(node.id)! } : node));
}
