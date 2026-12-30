// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// "Use on canvas" request: another page (prompt library, resources) leaves here what it wants
// to insert and the canvas page creates it as a node when opened.
const KEY = "utopia:insert_request";

export type CanvasInsertRequest = {
    type: "image" | "video" | "text";
    prompt: string;
    title?: string;
    canvasId?: string;
    /** Already generated image (key in the image store): the node is created with content instead of a prompt */
    image?: { storageKey: string; width: number; height: number; bytes: number; mimeType?: string };
    /** Already generated video (key in the media store) */
    video?: { storageKey: string; width: number; height: number; bytes: number; mimeType?: string; durationMs?: number };
};

export function setInsertRequest(request: CanvasInsertRequest) {
    try {
        sessionStorage.setItem(KEY, JSON.stringify(request));
    } catch {
        /* no storage */
    }
}

/** Returns and deletes the pending request for this canvas (or any if none was specified). */
export function takeInsertRequest(canvasId: string): CanvasInsertRequest | null {
    try {
        const raw = sessionStorage.getItem(KEY);
        if (!raw) return null;
        const request = JSON.parse(raw) as CanvasInsertRequest;
        if (request.canvasId && request.canvasId !== canvasId) return null;
        sessionStorage.removeItem(KEY);
        return request;
    } catch {
        return null;
    }
}
