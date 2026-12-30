// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
import type { CanvasProject } from "@/stores/canvas/use-canvas-store";
import { resolveImageUrl } from "@/services/image-storage";
import { resolveMediaUrl } from "@/services/file-storage";
import { CanvasNodeType, type CanvasNodeData } from "@/types/canvas";

export type ProjectPreview = { kind: "image" | "video"; nodeId: string; storageKey?: string; content?: string };

export type ProjectSummary = {
    images: number;
    videos: number;
    texts: number;
    audios: number;
    total: number;
    previews: ProjectPreview[];
};

function imagePreview(node: CanvasNodeData): ProjectPreview | null {
    const meta = node.metadata;
    if (!meta) return null;
    const primary = meta.images?.find((image) => image.id === meta.primaryImageId && image.content) || meta.images?.find((image) => image.content);
    const storageKey = primary?.storageKey || meta.storageKey;
    const content = primary?.content || meta.content;
    if (!storageKey && !content) return null;
    return { kind: "image", nodeId: node.id, storageKey, content };
}

/** Count by type and up to four generated media items to preview a canvas in the library. */
export function summarizeProject(project: CanvasProject, maxPreviews = 4): ProjectSummary {
    const summary: ProjectSummary = { images: 0, videos: 0, texts: 0, audios: 0, total: project.nodes.length, previews: [] };
    const images: ProjectPreview[] = [];
    const videos: ProjectPreview[] = [];
    for (const node of project.nodes) {
        if (node.type === CanvasNodeType.Image) {
            summary.images += 1;
            const preview = imagePreview(node);
            if (preview) images.push(preview);
        } else if (node.type === CanvasNodeType.Video) {
            summary.videos += 1;
            if (node.metadata?.storageKey || node.metadata?.content) videos.push({ kind: "video", nodeId: node.id, storageKey: node.metadata.storageKey, content: node.metadata.content });
        } else if (node.type === CanvasNodeType.Text) summary.texts += 1;
        else if (node.type === CanvasNodeType.Audio) summary.audios += 1;
    }
    // videos first (they're the final result), then images; newest first
    summary.previews = [...videos.reverse(), ...images.reverse()].slice(0, maxPreviews);
    return summary;
}

/** Usable URL for a preview (object URL from IndexedDB or the saved remote URL). */
/** Cache of resolved URLs (blob:) by storage key: avoids re-reading IndexedDB on every re-render and thumbnail flicker. */
const previewUrlCache = new Map<string, Promise<string>>();

export function cachedPreviewUrl(preview: ProjectPreview): string | undefined {
    const key = preview.storageKey || preview.content;
    const cached = key ? resolvedPreviewUrls.get(key) : undefined;
    return cached;
}
const resolvedPreviewUrls = new Map<string, string>();

export async function resolvePreviewUrl(preview: ProjectPreview): Promise<string> {
    const key = preview.storageKey;
    const cacheKey = key || preview.content || "";
    if (!cacheKey) return "";
    let pending = previewUrlCache.get(cacheKey);
    if (!pending) {
        pending = (async () => {
            if (key?.startsWith("image:")) return resolveImageUrl(key, preview.content || "");
            if (key) return resolveMediaUrl(key, preview.content || "");
            return preview.content || "";
        })();
        previewUrlCache.set(cacheKey, pending);
        pending.then((url) => url && resolvedPreviewUrls.set(cacheKey, url)).catch(() => previewUrlCache.delete(cacheKey));
    }
    return pending;
}

/** "5 min ago", "yesterday"…: relative date in the UI language. */
export function formatRelativeTime(iso: string | number, locale: string, now = Date.now()): string {
    const date = typeof iso === "number" ? iso : Date.parse(iso);
    if (Number.isNaN(date)) return "";
    const diff = (date - now) / 1000;
    const abs = Math.abs(diff);
    const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
    if (abs < 45) return rtf.format(0, "second");
    if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
    if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
    if (abs < 86400 * 7) return rtf.format(Math.round(diff / 86400), "day");
    return new Date(date).toLocaleDateString(locale, { day: "numeric", month: "short", year: abs > 86400 * 300 ? "numeric" : undefined });
}
