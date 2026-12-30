// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Tray shared with the video editor (SIAMANG's own Timeline, /timeline-editor/): same IndexedDB, same origin.
// The app drops the generated media here; the editor bridge (bridge.js) imports it into the open project.
const DB_NAME = "utopia-timeline-inbox";
const STORE = "files";

export const TIMELINE_PATH = "/timeline";
// With an explicit index.html: the installed app's server doesn't always serve the index of subfolders.
// empty: starts with no sample project · norecover: no session recovery · fresh: no prior engine state
export const TIMELINE_EDITOR_URL = "/timeline-editor/index.html?empty&norecover&fresh";
/** Internal app route that opens a Timeline project directly. */
export const timelinePathFor = (projectId?: string) => (projectId ? `${TIMELINE_PATH}?project=${encodeURIComponent(projectId)}` : TIMELINE_PATH);
/** Editor URL for a specific project (or the last opened one). */
export const timelineEditorUrlFor = (projectId?: string) => (projectId ? `${TIMELINE_EDITOR_URL}&project=${encodeURIComponent(projectId)}` : TIMELINE_EDITOR_URL);

function openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
            if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: "id" });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

/** Animation key: time (s, relative to clip start) and value. */
export type TimelineKey = { t: number; v: number };

/**
 * Placement of a media item in the Timeline (interpreted by the editor bridge importer):
 *  · track: "video" (main track) or named audio track ("Diálogo", "Ambiente", "Efectos", "Música")
 *  · startSeconds: start; with `absolute` it is honored as-is (EDL assembly), otherwise the importer recalculates it with anchorShot
 *  · volumeDb, fadeInSeconds, fadeOutSeconds: level and fades (volume keyframes)
 *  · duck: ranges [start, end] (absolute seconds) where the track drops by `duckDb` (music under dialogue)
 *  · trimStartSeconds / trimEndSeconds: entry into the media and duration · muteSourceAudio: mutes the clip's native audio
 *  · videoTrack: "main" (V1) or "overlay" (V2) to overlap transitions · opacityKeys / scaleKeys: openings, closings and Ken Burns
 *  · transition: entry transition that the editor applies with its own engine · asAudio: a video clip used only as audio (ambience bed)
 */
export type TimelinePlacement = {
    track: "video" | string;
    /** Start (s). If there is anchorShot and it is not `absolute`, the importer recalculates it with the REAL duration of the video clips. */
    startSeconds?: number;
    /** Start and trims come from the EDL: they are not recalculated */
    absolute?: boolean;
    /** Index (on the video track) of the shot it is anchored to + offset within the shot */
    anchorShot?: number;
    offsetSeconds?: number;
    /** Shots [first, last] it covers (music/ambience): the trim is calculated with the real durations */
    spanShots?: [number, number];
    /** Ducking ranges anchored to shots (music under dialogue) */
    duckAnchors?: Array<{ shot: number; offset: number; length: number }>;
    volumeDb?: number;
    fadeInSeconds?: number;
    fadeOutSeconds?: number;
    duck?: Array<[number, number]>;
    duckDb?: number;
    /** Entry into the media (s): head trimmed by the EDL */
    trimStartSeconds?: number;
    trimEndSeconds?: number;
    muteSourceAudio?: boolean;
    /** Alternate video track of the EDL (V1/V2) */
    videoTrack?: "main" | "overlay";
    opacityKeys?: TimelineKey[];
    scaleKeys?: TimelineKey[];
    /** Entry transition (Director name: dissolve, fadeBlack, flash, glitch, lightLeak…) */
    transition?: { type: string; seconds: number };
    dipWhite?: boolean;
    /** Video clip imported only as audio (e.g. ambience bed from a neighboring shot) */
    asAudio?: boolean;
    label?: string;
};

export async function enqueueTimelineMedia(entry: { name: string; type: string; blob: Blob; place?: TimelinePlacement }) {
    const db = await openDb();
    try {
        await new Promise<void>((resolve, reject) => {
            const tx = db.transaction(STORE, "readwrite");
            tx.objectStore(STORE).put({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, createdAt: Date.now(), ...entry });
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
    } finally {
        db.close();
    }
}

/** Takes all media out of the tray (in arrival order) and empties it */
export async function takeTimelineInbox(): Promise<Array<{ id: string; createdAt: number; name: string; type: string; blob: Blob; place?: TimelinePlacement }>> {
    const db = await openDb();
    try {
        return await new Promise((resolve, reject) => {
            const tx = db.transaction(STORE, "readwrite");
            const store = tx.objectStore(STORE);
            const req = store.getAll();
            let items: Array<{ id: string; createdAt: number; name: string; type: string; blob: Blob; place?: TimelinePlacement }> = [];
            req.onsuccess = () => {
                items = (req.result || []).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || String(a.id).localeCompare(String(b.id)));
                store.clear();
            };
            tx.oncomplete = () => resolve(items);
            tx.onerror = () => reject(tx.error);
        });
    } finally {
        db.close();
    }
}

export async function countTimelineInbox(): Promise<number> {
    const db = await openDb();
    try {
        return await new Promise<number>((resolve, reject) => {
            const req = db.transaction(STORE, "readonly").objectStore(STORE).count();
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    } finally {
        db.close();
    }
}

/** Turns a node's content (data URL, blob URL or http URL) into a Blob. */
export async function nodeContentToBlob(content: string, fallbackType: string): Promise<Blob> {
    const res = await fetch(content);
    const blob = await res.blob();
    return blob.type ? blob : new Blob([blob], { type: fallbackType });
}
