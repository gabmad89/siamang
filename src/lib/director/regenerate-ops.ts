// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Regeneration IN THE SAME NODE: the content is emptied before generating so the result replaces the node
// (same id, version N in the strip, `previousContent` saved). Otherwise the canvas would create a derived node and the plan
// and the continuity review would keep the old version.
import type { CanvasAgentOp } from "@/lib/canvas/canvas-agent-ops";
import { CanvasNodeType, type CanvasNodeData, type CanvasNodeMetadata } from "@/types/canvas";

/** Operations to regenerate `node` in place (with optional metadata and prompt changes). */
export function regenerateInPlaceOps(node: CanvasNodeData, patch?: { metadata?: CanvasNodeMetadata; prompt?: string }): CanvasAgentOp[] {
    const mode = node.type === CanvasNodeType.Video ? "video" : node.type === CanvasNodeType.Audio ? "audio" : node.type === CanvasNodeType.Text ? "text" : "image";
    const clearContent = Boolean(node.metadata?.content) && node.type !== CanvasNodeType.Text;
    return [
        {
            type: "update_node",
            id: node.id,
            metadata: {
                ...(patch?.metadata || {}),
                status: "idle",
                errorDetails: undefined,
                ...(clearContent
                    ? {
                          previousContent: node.metadata?.content,
                          previousStorageKey: node.metadata?.storageKey,
                          content: undefined,
                          storageKey: undefined,
                          durationMs: undefined,
                      }
                    : {}),
            },
        },
        { type: "run_generation", nodeId: node.id, mode, prompt: patch?.prompt },
    ];
}
