// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// 1.9.163 · Copying and pasting a prompt WITH its images/videos/audios. When copying from the prompt box, in addition to the
// text, which node is behind each tag (“Image 1”, “Reference videos 1”…). When pasting into another node (in the same canvas
// or another), those nodes get connected to the target node (if they don't exist on this canvas, copies are created) and the tags in
// the text are renumbered for the target, so references aren't lost.
import type { CanvasResourceKind } from "@/lib/canvas/canvas-resource-references";
import type { CanvasNodeData } from "@/types/canvas";

export const PROMPT_CLIPBOARD_MIME = "application/x-siamang-prompt";

export type ClipboardReference = {
    label: string;
    nodeId: string;
    kind: CanvasResourceKind;
    title: string;
    /** Copy of the node to recreate it if pasted into another canvas */
    node?: Pick<CanvasNodeData, "type" | "title" | "width" | "height" | "metadata">;
};

export type PromptClipboard = { text: string; refs: ClipboardReference[] };

type Handlers = {
    /** Connects (or creates) the reference nodes to the target node and returns original tag → tag in the target */
    paste: (targetNodeId: string, refs: ClipboardReference[]) => Record<string, string>;
    snapshot: (nodeId: string) => ClipboardReference["node"] | undefined;
};

let handlers: Handlers | null = null;
let lastCopied: PromptClipboard | null = null;

export function registerPromptClipboard(next: Handlers | null) {
    handlers = next;
}

export function nodeSnapshot(nodeId: string) {
    return handlers?.snapshot(nodeId);
}

export function rememberCopied(data: PromptClipboard) {
    lastCopied = data;
    try {
        localStorage.setItem("siamang:last-copied-prompt", JSON.stringify(data));
    } catch {
        /* no storage: stays in memory */
    }
}

/** Data from our own clipboard or, if the system only keeps text, the last prompt copied with the same text */
export function readCopied(customData: string, plainText: string): PromptClipboard | null {
    if (customData) {
        try {
            const parsed = JSON.parse(customData) as PromptClipboard;
            if (parsed && typeof parsed.text === "string" && Array.isArray(parsed.refs)) return parsed;
        } catch {
            /* formato desconocido */
        }
    }
    let remembered = lastCopied;
    if (!remembered) {
        try {
            remembered = JSON.parse(localStorage.getItem("siamang:last-copied-prompt") || "null");
        } catch {
            remembered = null;
        }
    }
    return remembered && remembered.text.trim() === plainText.trim() ? remembered : null;
}

export function pasteReferences(targetNodeId: string | undefined, data: PromptClipboard): string {
    if (!targetNodeId || !handlers || !data.refs.length) return data.text;
    const map = handlers.paste(targetNodeId, data.refs);
    // Two-step replacement (placeholders) so “Image 1 → Image 2” and “Image 2 → Image 3” don't clash
    const labels = Object.keys(map).sort((a, b) => b.length - a.length);
    let text = data.text;
    labels.forEach((label, index) => {
        text = text.split(label).join(`\u0000${index}\u0000`);
    });
    labels.forEach((label, index) => {
        text = text.split(`\u0000${index}\u0000`).join(map[label]);
    });
    return text;
}
