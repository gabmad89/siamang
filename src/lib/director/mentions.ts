// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
import type { CanvasResourceReference } from "@/lib/canvas/canvas-resource-references";

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Does `term` appear as a whole word in the text? (case-insensitive) */
const mentions = (text: string, term: string) => new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(term)}(?![\\p{L}\\p{N}])`, "iu").test(text);

/**
 * Chat mentions (“Imagen 3”, “Vídeo 1”, “Audio 2”) or by node NAME (“use Husky in the snow”): left as is
 * in the text, and a label / name → nodeId map is appended at the end so the Director can use them in its tools
 * (references, upscale, reorder, update…). A name only counts if it's distinctive: ≥ 4 characters, not generic
 * (“Imagen”, “Vídeo 2”…) and not repeated on another node.
 */
export function expandDirectorMentions(text: string, references: CanvasResourceReference[]): string {
    const used = references.filter((ref) => {
        if (mentions(text, ref.label)) return true;
        const title = (ref.title || "").trim();
        if (title.length < 4 || title === ref.label || /^(imagen|image|v[ií]deo|audio|texto|text)\s*\d*$/i.test(title) || references.some((other) => other !== ref && (other.title || "").trim().toLowerCase() === title.toLowerCase())) return false;
        return mentions(text, title);
    });
    if (!used.length) return text;
    const lines = used.map((ref) => `${ref.label}${ref.title && ref.title !== ref.label ? ` / “${ref.title.slice(0, 60)}”` : ""} = nodeId ${ref.nodeId} (${ref.kind})`);
    return `${text}\n\n[Canvas mentions → use these nodeId in the tools]\n${lines.join("\n")}`;
}
