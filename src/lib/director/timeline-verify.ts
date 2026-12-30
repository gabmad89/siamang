// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Verification of the REAL Timeline after assembly: the project saved by the editor is read (same IndexedDB, same origin)
// and what actually ended up there is checked (shots, duration, overlapping voices, voice on another track, missing files…).
// First SIAMANG's own Timeline (IndexedDB “siamang-timeline”, snapshot of the assembly saved by the bridge);
// if there is none, the previous editor (OpenCut: “video-editor-projects”, times in ticks).

/** Ticks per second of OpenCut times */
const OPENCUT_TICKS_PER_SECOND = 120000;

export type TimelineClip = {
    /** Track name (or layer V1/A2… if it has none) */
    track: string;
    kind: "video" | "audio";
    name: string;
    start: number;
    end: number;
    muted: boolean;
    /** The video clip keeps its own audio */
    sourceAudio: boolean;
    /** The clip has no file in the project library (it would show black or silent) */
    missingMedia?: boolean;
};

/** Shot whose voice goes INSIDE the clip (native lip sync): `match` is part of the clip name and `seconds` the voice duration. */
export type VoiceInVideo = { match: string; seconds: number };

export type TimelineCheck = {
    totalSeconds: number;
    videoClips: number;
    audioClips: number;
    clips: TimelineClip[];
    issues: string[];
};

/** Clips of the Timeline project (SIAMANG or, if not, OpenCut); null if not found. */
export async function readTimelineClips(projectId: string): Promise<TimelineClip[] | null> {
    const clips = await readSiamangTimelineClips(projectId).catch(() => null);
    return clips || readOpenCutTimelineClips(projectId);
}

type SiamangSnapshotTrack = {
    name?: string;
    layer?: string;
    group?: string;
    hidden?: boolean;
    muted?: boolean;
    elements?: Array<{ name?: string; start?: number; end?: number; muted?: boolean }>;
};

async function readSiamangTimelineClips(projectId: string): Promise<TimelineClip[] | null> {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open("siamang-timeline");
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
    try {
        if (!db.objectStoreNames.contains("projects")) return null;
        const record = await new Promise<{ snapshot?: { tracks?: SiamangSnapshotTrack[] } } | undefined>((resolve, reject) => {
            const req = db.transaction("projects").objectStore("projects").get(projectId);
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
        if (!record?.snapshot?.tracks) return null;
        const clips: TimelineClip[] = [];
        const tracks = record.snapshot.tracks;
        // A video clip's own audio also appears in A1 with the same name and start: it is not counted twice
        const videoKeys = new Set<string>();
        for (const track of tracks) if (track.group !== "audio") for (const element of track.elements || []) videoKeys.add(`${element.name}@${element.start}`);
        for (const track of tracks) {
            const kind = track.group === "audio" ? "audio" : "video";
            if (track.hidden) continue;
            for (const element of track.elements || []) {
                if (kind === "audio" && track.layer === "A1" && videoKeys.has(`${element.name}@${element.start}`)) continue;
                clips.push({
                    track: track.name || track.layer || "",
                    kind,
                    name: element.name || "",
                    start: element.start || 0,
                    end: element.end || 0,
                    muted: !!(track.muted || element.muted),
                    sourceAudio: true,
                });
            }
        }
        return clips;
    } finally {
        db.close();
    }
}

type OpenCutElement = {
    type?: string;
    name?: string;
    hidden?: boolean;
    muted?: boolean;
    startTime?: number;
    duration?: number;
    mediaId?: string;
    isSourceAudioEnabled?: boolean;
};
type OpenCutTrack = { name?: string; muted?: boolean; elements?: OpenCutElement[] };
type OpenCutScene = { id: string; isMain?: boolean; tracks?: Record<string, OpenCutTrack | OpenCutTrack[]> };

async function readOpenCutTimelineClips(projectId: string): Promise<TimelineClip[] | null> {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open("video-editor-projects");
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
    try {
        if (!db.objectStoreNames.contains("projects")) return null;
        const project = await new Promise<{ scenes?: OpenCutScene[]; currentSceneId?: string } | undefined>((resolve, reject) => {
            const req = db.transaction("projects").objectStore("projects").get(projectId);
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
        if (!project?.scenes?.length) return null;
        const mediaIds = await readOpenCutMediaIds(projectId);
        const scene = project.scenes.find((s) => s.id === project.currentSceneId) || project.scenes.find((s) => s.isMain) || project.scenes[0];
        const clips: TimelineClip[] = [];
        for (const [key, value] of Object.entries(scene.tracks || {})) {
            const tracks = Array.isArray(value) ? value : [value];
            for (const track of tracks)
                for (const element of track.elements || []) {
                    if (element.hidden || (element.type && element.type !== "video" && element.type !== "image" && element.type !== "audio")) continue;
                    const start = (element.startTime || 0) / OPENCUT_TICKS_PER_SECOND;
                    const end = start + (element.duration || 0) / OPENCUT_TICKS_PER_SECOND;
                    const kind = element.type === "video" || key === "main" || key === "overlay" ? "video" : "audio";
                    clips.push({
                        track: track.name || key,
                        kind,
                        name: element.name || "",
                        start,
                        end,
                        muted: !!(track.muted || element.muted),
                        sourceAudio: element.isSourceAudioEnabled !== false,
                        missingMedia: !!(mediaIds && element.mediaId && !mediaIds.has(element.mediaId)),
                    });
                }
        }
        return clips;
    } finally {
        db.close();
    }
}

/** Ids of the OpenCut project's media library (null if it can't be read). */
async function readOpenCutMediaIds(projectId: string): Promise<Set<string> | null> {
    try {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
            const req = indexedDB.open(`video-editor-media-${projectId}`);
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
        try {
            if (!db.objectStoreNames.contains("media-metadata")) return new Set();
            const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
                const req = db.transaction("media-metadata").objectStore("media-metadata").getAllKeys();
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => reject(req.error);
            });
            return new Set(keys.map(String));
        } finally {
            db.close();
        }
    } catch {
        return null;
    }
}

/**
 * Checks the actual edit: number of shots vs. the plan, duration vs. targetSeconds, overlapping voices (> 0.15 s;
 * includes the voice inside lip-sync clips), a shot's voice placed on another track, clips without a file
 * and audio still playing after the last shot.
 */
export function checkTimeline(
    clips: TimelineClip[],
    options: { expectedShots: number; targetSeconds?: number; dialogueTrack?: string; voiceInVideo: VoiceInVideo[] },
): TimelineCheck {
    const issues: string[] = [];
    const videos = clips.filter((clip) => clip.kind === "video");
    const audios = clips.filter((clip) => clip.kind === "audio");
    const totalSeconds = Math.round(Math.max(0, ...videos.map((clip) => clip.end)) * 100) / 100;
    if (videos.length !== options.expectedShots) issues.push(`hay ${videos.length} shots in the Timeline and the plan has ${options.expectedShots}`);
    if (options.targetSeconds && Math.abs(totalSeconds - options.targetSeconds) > 0.1) issues.push(`dura ${totalSeconds} s and it was supposed to last ${options.targetSeconds} s`);

    const dialogueTrack = options.dialogueTrack || "Dialogue";
    const voices: Array<{ name: string; start: number; end: number }> = [];
    for (const clip of audios) if (clip.track === dialogueTrack && !clip.muted) voices.push({ name: clip.name, start: clip.start, end: clip.end });
    for (const clip of videos) {
        if (clip.muted || !clip.sourceAudio) continue;
        const voice = options.voiceInVideo.find((v) => clip.name.includes(v.match));
        if (voice) voices.push({ name: clip.name, start: clip.start, end: Math.min(clip.end, clip.start + voice.seconds) });
    }
    voices.sort((a, b) => a.start - b.start);
    for (let i = 1; i < voices.length; i++) {
        const overlap = voices[i - 1].end - voices[i].start;
        if (overlap > 0.15) issues.push(`se pisan dos voces ${overlap.toFixed(1)} s in the ${voices[i].start.toFixed(1)} s (${voices[i - 1].name} / ${voices[i].name})`);
    }
    for (const clip of audios) {
        if (clip.track === dialogueTrack) continue;
        if (options.voiceInVideo.find((v) => clip.name.includes(v.match)) && !clip.muted) issues.push(`the track “${clip.track}” contains audio from ${clip.name}, which carries a voice`);
    }
    const missing = clips.filter((clip) => clip.missingMedia);
    if (missing.length)
        issues.push(
            `missing the files for ${missing.length} clip(s) in the Timeline (they would show up black or silent): ${missing
                .slice(0, 6)
                .map((clip) => clip.name)
                .join(", ")}${missing.length > 6 ? "…" : ""}`,
        );
    for (const clip of audios) if (clip.end > totalSeconds + 0.3) issues.push(`«${clip.name}» (${clip.track}) sigue sonando ${(clip.end - totalSeconds).toFixed(1)} s after the last shot`);
    return { totalSeconds, videoClips: videos.length, audioClips: audios.length, clips, issues };
}
