// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// 1.9.168 · Simple assembler model: a sequence of shots (V1 track) with their entry transition, and audio
// tracks with a name (Dialogue, Ambience, Effects, Music…). The dialogue/ambience/effects audios are anchored to their shot
// and move with it; the music can last until the end. All operations are pure: they return a new snapshot.
import type { TimelinePlacement } from "@/lib/timeline-inbox";

import {
    AUDIO_TRACK_ORDER,
    DIALOGUE_TRACK,
    MONTAGE_ASPECTS,
    MONTAGE_FPS,
    MUSIC_TRACK,
    type MontageElement,
    type MontageFit,
    type MontageMedia,
    type MontageProject,
    type MontageSnapshot,
    type MontageTrack,
    type MontageTransition,
    type MontageTransitionType,
} from "./types";

const r2 = (n: number) => Math.round(n * 100) / 100;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
let idCounter = 0;
export const newElementId = () => `e${Date.now().toString(36)}${(idCounter++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export const IMAGE_DEFAULT_SECONDS = 4;
export const MIN_CLIP_SECONDS = 0.3;

/** Closest format to a width/height ratio */
export function nearestAspect(ratio: number): string {
    let best = "16:9";
    for (const [name, [w, h]] of Object.entries(MONTAGE_ASPECTS)) {
        if (Math.abs(w / h - ratio) < Math.abs(MONTAGE_ASPECTS[best][0] / MONTAGE_ASPECTS[best][1] - ratio)) best = name;
    }
    return best;
}

export function emptySnapshot(projectId: string, name: string, aspect = "16:9"): MontageSnapshot {
    const [width, height] = MONTAGE_ASPECTS[aspect] || MONTAGE_ASPECTS["16:9"];
    return {
        projectId,
        name,
        editor: "SIAMANG Montaje",
        canvas: { width, height, aspect, fps: MONTAGE_FPS },
        duration: 0,
        playhead: 0,
        tracks: [{ id: "V1", layer: "V1", name: "Video", type: "video", group: "main", elements: [] }],
        fit: "contain",
        montage: 2,
    };
}

const clone = <T>(value: T): T => (typeof structuredClone === "function" ? structuredClone(value) : JSON.parse(JSON.stringify(value)));

export function videoTrack(snapshot: MontageSnapshot): MontageTrack {
    let track = snapshot.tracks.find((t) => t.type === "video");
    if (!track) {
        track = { id: "V1", layer: "V1", name: "Video", type: "video", group: "main", elements: [] };
        snapshot.tracks.unshift(track);
    }
    return track;
}

export function audioTracks(snapshot: MontageSnapshot): MontageTrack[] {
    return snapshot.tracks
        .filter((t) => t.type === "audio")
        .sort((a, b) => {
            const ia = AUDIO_TRACK_ORDER.indexOf(a.name);
            const ib = AUDIO_TRACK_ORDER.indexOf(b.name);
            return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.layer.localeCompare(b.layer);
        });
}

export function getOrCreateAudioTrack(snapshot: MontageSnapshot, name: string): MontageTrack {
    const clean = name || "Audio";
    let track = snapshot.tracks.find((t) => t.type === "audio" && t.name === clean);
    if (!track) {
        const used = new Set(snapshot.tracks.map((t) => t.layer));
        let n = 1;
        while (used.has(`A${n}`)) n++;
        track = { id: `A${n}`, layer: `A${n}`, name: clean, type: "audio", group: "audio", elements: [] };
        snapshot.tracks.push(track);
    }
    return track;
}

export function findElement(snapshot: MontageSnapshot, id: string): { track: MontageTrack; element: MontageElement; index: number } | null {
    for (const track of snapshot.tracks) {
        const index = track.elements.findIndex((e) => e.id === id);
        if (index >= 0) return { track, element: track.elements[index], index };
    }
    return null;
}

/** Actual overlap of a crossfade between two shots (no more than half of each) */
export function dissolveOverlap(prev: MontageElement | undefined, clip: MontageElement): number {
    if (!prev || clip.transitionIn?.type !== "dissolve") return 0;
    return Math.max(0, Math.min(clip.transitionIn.seconds, prev.duration / 2, clip.duration / 2));
}

/**
 * Re-lays out the edit: shots back to back (with the crossfade overlap), audios anchored behind their shot,
 * music “to the end” fitted to the duration, and total duration. Returns the same snapshot (mutated).
 */
export function layoutSnapshot(snapshot: MontageSnapshot): MontageSnapshot {
    const clips = videoTrack(snapshot).elements;
    let cursor = 0;
    clips.forEach((clip, i) => {
        if (clip.type === "image") {
            clip.duration = Math.max(MIN_CLIP_SECONDS, clip.duration || IMAGE_DEFAULT_SECONDS);
            clip.in = 0;
        } else {
            const max = clip.sourceDuration ? Math.max(MIN_CLIP_SECONDS, clip.sourceDuration - (clip.in || 0)) : clip.duration;
            clip.duration = clamp(clip.duration || max, MIN_CLIP_SECONDS, max);
        }
        if (i === 0 && clip.transitionIn?.type === "dissolve") clip.transitionIn = { type: "fadeBlack", seconds: clip.transitionIn.seconds };
        const start = cursor - dissolveOverlap(clips[i - 1], clip);
        clip.start = r2(start);
        clip.end = r2(start + clip.duration);
        clip.duration = r2(clip.duration);
        clip.in = r2(clip.in || 0);
        clip.tailHandle = clip.sourceDuration ? r2(Math.max(0, clip.sourceDuration - clip.in - clip.duration)) : undefined;
        cursor = clip.end;
    });
    const clipById = new Map(clips.map((c) => [c.id, c]));
    const audios = snapshot.tracks.filter((t) => t.type === "audio").flatMap((t) => t.elements);
    // Duration: that of the shot sequence; with no shots, that of the longest audio
    for (const el of audios) {
        if (el.anchor) {
            const clip = clipById.get(el.anchor.clipId);
            if (clip) el.start = r2(clip.start + el.anchor.offset);
            else delete el.anchor;
        }
        el.start = r2(Math.max(0, el.start || 0));
    }
    const total = clips.length ? cursor : Math.max(0, ...audios.filter((a) => !a.toEnd).map((a) => a.start + a.duration));
    for (const el of audios) {
        const max = el.sourceDuration ? Math.max(0.1, el.sourceDuration - (el.in || 0)) : el.duration;
        if (el.toEnd && total > el.start) el.duration = Math.min(max, total - el.start);
        el.duration = r2(clamp(el.duration || max, 0.1, max));
        el.in = r2(el.in || 0);
        el.end = r2(el.start + el.duration);
        el.tailHandle = el.sourceDuration ? r2(Math.max(0, el.sourceDuration - el.in - el.duration)) : undefined;
    }
    for (const track of snapshot.tracks) if (track.type === "audio") track.elements.sort((a, b) => a.start - b.start);
    snapshot.duration = r2(total);
    snapshot.montage = 2;
    snapshot.editor = "SIAMANG Montaje";
    // empty audio tracks are removed
    snapshot.tracks = snapshot.tracks.filter((t) => t.type === "video" || t.elements.length);
    return snapshot;
}

/** Shot visible at second `t` (the top one if there's a crossfade) */
export function clipAt(snapshot: MontageSnapshot, t: number): MontageElement | null {
    const clips = videoTrack(snapshot).elements;
    for (let i = clips.length - 1; i >= 0; i--) if (t >= clips[i].start - 1e-6 && t < clips[i].end - 1e-6) return clips[i];
    return null;
}

// ───────────── Projects from the previous editor → edit ─────────────

const LEGACY_TRANSITIONS: Record<string, MontageTransitionType> = {
    cut: "cut",
    dissolve: "dissolve",
    crossfade: "dissolve",
    cross_dissolve: "dissolve",
    additive_dissolve: "dissolve",
    film_dissolve: "dissolve",
    fadeBlack: "fadeBlack",
    dipBlack: "fadeBlack",
    dip_to_black: "fadeBlack",
    fadeWhite: "fadeWhite",
    dipWhite: "fadeWhite",
    dip_to_white: "fadeWhite",
    flash: "fadeWhite",
};

/** Transition from the Director or the previous editor → one of the editor's 4 (effect ones become a crossfade). */
export function mapTransition(raw: { type?: string; seconds?: number } | undefined | null, dipWhite?: boolean): MontageTransition | undefined {
    if (!raw?.type || raw.type === "cut") return undefined;
    const type = dipWhite ? "fadeWhite" : LEGACY_TRANSITIONS[raw.type] || "dissolve";
    if (type === "cut") return undefined;
    const seconds = clamp(Number(raw.seconds) || (type === "dissolve" ? 0.5 : 0.6), 0.2, 2);
    return { type, seconds: r2(seconds) };
}

type LegacyElement = Partial<MontageElement> & { transitionIn?: { type?: string; seconds?: number }; muted?: boolean };
type LegacyTrack = { id?: string; layer?: string; name?: string; type?: string; group?: string; muted?: boolean; hidden?: boolean; elements?: LegacyElement[] };

/** Normalized snapshot of the edit (converts the previous editor's if needed). */
export function normalizeProject(project: MontageProject): MontageSnapshot {
    const legacy = project.snapshot as (MontageSnapshot & { tracks: LegacyTrack[] }) | undefined;
    if (legacy?.montage === 2) {
        const s = clone(legacy) as MontageSnapshot;
        s.projectId = project.id;
        s.name = project.name;
        return layoutSnapshot(s);
    }
    const width = legacy?.canvas?.width || project.width || 1920;
    const height = legacy?.canvas?.height || project.height || 1080;
    const s = emptySnapshot(project.id, project.name, nearestAspect(width / height));
    s.canvas = { width, height, aspect: legacy?.canvas?.aspect || nearestAspect(width / height), fps: legacy?.canvas?.fps || MONTAGE_FPS };
    if (!legacy?.tracks) return s;
    const mediaByName = new Map((project.media || []).map((m) => [m.fileName, m]));
    const isImage = (name?: string) => /^image\//.test(mediaByName.get(name || "")?.type || "") || /\.(png|jpe?g|webp|gif|avif)$/i.test(name || "");
    const legacyVideos = legacy.tracks
        .filter((t) => (t.type === "video" || t.group === "main" || t.group === "overlay") && t.group !== "audio" && !t.hidden)
        .flatMap((t) => (t.elements || []).map((e) => ({ e, layer: t.layer || "V1" })))
        .sort((a, b) => (a.e.start || 0) - (b.e.start || 0) || a.layer.localeCompare(b.layer));
    const clips: MontageElement[] = [];
    let prevEnd = 0;
    legacyVideos.forEach(({ e }, i) => {
        const media = mediaByName.get(e.name || "");
        const start = e.start || 0;
        const clip: MontageElement = {
            id: e.id ? `v${e.id}` : newElementId(),
            name: e.name || "",
            mediaKey: media?.key,
            type: isImage(e.name) ? "image" : "video",
            start,
            end: e.end || start + (e.duration || 0),
            duration: e.duration || Math.max(MIN_CLIP_SECONDS, (e.end || 0) - start),
            in: e.in || 0,
            sourceDuration: e.sourceDuration,
            volumeDb: e.volumeDb,
            muted: e.muted || undefined,
        };
        let transition = mapTransition(e.transitionIn || null);
        if (!transition && i > 0 && start < prevEnd - 0.05) transition = { type: "dissolve", seconds: r2(clamp(prevEnd - start, 0.2, 2)) };
        if (i === 0 && (e.animated || []).includes("opacity.opacity")) transition = { type: "fadeBlack", seconds: 0.6 };
        if (transition) clip.transitionIn = transition;
        if ((e.animated || []).includes("motion.scale")) clip.kenBurns = { from: 1, to: 1.06 };
        clips.push(clip);
        prevEnd = Math.max(prevEnd, clip.end);
    });
    const lastLegacy = legacyVideos[legacyVideos.length - 1]?.e;
    if (lastLegacy && legacyVideos.length > 1 && (lastLegacy.animated || []).includes("opacity.opacity")) s.ending = { type: "fadeBlack", seconds: 0.9 };
    videoTrack(s).elements = clips;
    const legacyDuration = legacy.duration || Math.max(0, ...clips.map((c) => c.end));
    // Audio: a shot's own audio (A1, same name and start) goes inside the shot; the rest, on its track
    for (const t of legacy.tracks.filter((track) => track.group === "audio" || track.type === "audio")) {
        const name = t.name && !/^A\d+$/.test(t.name) ? t.name : t.layer === "A1" ? "Audio" : t.name || "Audio";
        for (const e of t.elements || []) {
            const twin = clips.find((c) => c.name === e.name && Math.abs(c.start - (e.start || 0)) < 0.05);
            if (twin) {
                if (t.muted || e.muted) twin.muted = true;
                if (typeof e.volumeDb === "number") twin.volumeDb = e.volumeDb;
                continue;
            }
            const media = mediaByName.get(e.name || "");
            const start = e.start || 0;
            const el: MontageElement = {
                id: e.id ? `a${e.id}` : newElementId(),
                name: e.name || "",
                mediaKey: media?.key,
                type: "audio",
                start,
                end: e.end || start + (e.duration || 0),
                duration: e.duration || Math.max(0.1, (e.end || 0) - start),
                in: e.in || 0,
                sourceDuration: e.sourceDuration,
                volumeDb: e.volumeDb,
                muted: t.muted || e.muted || undefined,
            };
            if (name === MUSIC_TRACK) {
                if (Math.abs(el.end - legacyDuration) < 0.4) el.toEnd = true;
                el.duckDb = -9;
                el.fadeIn = 0.5;
                el.fadeOut = 1;
            } else {
                const host = clips.find((c) => start >= c.start - 0.01 && start < c.end - 0.01);
                if (host) el.anchor = { clipId: host.id, offset: r2(start - host.start) };
            }
            getOrCreateAudioTrack(s, name).elements.push(el);
        }
    }
    return layoutSnapshot(s);
}

// ───────────── Adding media (canvas tray / Director edit) ─────────────

export type IncomingEntry = {
    fileName: string;
    mediaKey: string;
    mime: string;
    /** Media duration (s); undefined for images */
    sourceDuration?: number;
    width?: number;
    height?: number;
    place?: TimelinePlacement;
};

/**
 * Places media in the edit. With Director placements (EDL): shots in order with their trims and transitions,
 * audios anchored to their shot (dialogue, effects, ambience) or across several shots (music). Without placement: the
 * videos and images are added at the end and the audios to the Music track.
 */
export function addEntries(input: MontageSnapshot, entries: IncomingEntry[]): MontageSnapshot {
    const s = clone(input);
    const v = videoTrack(s);
    const wasEmpty = !v.elements.length && !s.tracks.some((t) => t.type === "audio" && t.elements.length);
    const isVisual = (e: IncomingEntry) => (/^video\//.test(e.mime) && !e.place?.asAudio) || /^image\//.test(e.mime);
    const planned = entries.filter((e) => isVisual(e) && e.place?.track === "video");
    const loose = entries.filter((e) => isVisual(e) && e.place?.track !== "video");
    const audios = entries.filter((e) => !isVisual(e));

    // Format: that of the first video if the edit was empty
    const first = [...planned, ...loose].find((e) => e.width && e.height);
    if (wasEmpty && first?.width && first.height) {
        const aspect = nearestAspect(first.width / first.height);
        const [width, height] = MONTAGE_ASPECTS[aspect];
        s.canvas = { ...s.canvas, width, height, aspect };
    }

    const makeClip = (e: IncomingEntry): MontageElement => {
        const p = e.place;
        const image = /^image\//.test(e.mime);
        const trimStart = Math.max(0, p?.trimStartSeconds || 0);
        const available = image ? IMAGE_DEFAULT_SECONDS : Math.max(MIN_CLIP_SECONDS, (e.sourceDuration || IMAGE_DEFAULT_SECONDS) - trimStart);
        const trim = p?.trimEndSeconds;
        const duration = trim && trim > 0 ? (image ? trim : Math.min(trim, available)) : available;
        const clip: MontageElement = {
            id: newElementId(),
            name: e.fileName,
            mediaKey: e.mediaKey,
            type: image ? "image" : "video",
            start: 0,
            end: duration,
            duration,
            in: image ? 0 : trimStart,
            sourceDuration: image ? undefined : e.sourceDuration,
        };
        if (p?.muteSourceAudio) clip.muted = true;
        if (typeof p?.volumeDb === "number" && p.volumeDb) clip.volumeDb = p.volumeDb;
        if (p?.label) clip.label = p.label;
        const keys = p?.scaleKeys || [];
        if (keys.length >= 2 && Math.abs(keys[keys.length - 1].v - keys[0].v) > 0.005) clip.kenBurns = { from: keys[0].v, to: keys[keys.length - 1].v };
        const transition = mapTransition(p?.transition, p?.dipWhite);
        if (transition) clip.transitionIn = transition;
        return clip;
    };

    // Shots of the plan: in send order (names are prefixed with “01-”, “02-”…; anchorShot refers to that order)
    const plannedSorted = [...planned].sort((a, b) => a.fileName.localeCompare(b.fileName, undefined, { numeric: true }));
    const plannedClips = plannedSorted.map((e) => ({ e, clip: makeClip(e) }));
    // EDL overlaps without a declared transition → crossfade
    plannedClips.forEach(({ e, clip }, i) => {
        if (i === 0 || clip.transitionIn) return;
        const prev = plannedClips[i - 1];
        const prevEnd = (prev.e.place?.startSeconds ?? 0) + prev.clip.duration;
        const start = e.place?.startSeconds;
        if (typeof start === "number" && start < prevEnd - 0.05) clip.transitionIn = { type: "dissolve", seconds: r2(clamp(prevEnd - start, 0.2, 2)) };
    });
    // Fade in and out from the opacity keys of the first and last shot
    if (plannedClips.length) {
        const firstKeys = plannedClips[0].e.place?.opacityKeys || [];
        if (firstKeys.length >= 2 && firstKeys[0].v < 0.5) {
            const up = firstKeys.find((k) => k.v >= 0.99);
            plannedClips[0].clip.transitionIn = { type: plannedClips[0].e.place?.dipWhite ? "fadeWhite" : "fadeBlack", seconds: r2(clamp(up?.t || 0.6, 0.2, 2)) };
        }
        const last = plannedClips[plannedClips.length - 1];
        const lastKeys = last.e.place?.opacityKeys || [];
        if (plannedClips.length > 1 && lastKeys.length >= 2 && lastKeys[lastKeys.length - 1].v < 0.5) {
            const full = [...lastKeys].reverse().find((k) => k.v >= 0.99);
            s.ending = { type: "fadeBlack", seconds: r2(clamp(full ? last.clip.duration - full.t : 0.9, 0.2, 3)) };
        }
    }
    const shotClips = plannedClips.map((p) => p.clip);
    if (shotClips.length && !v.elements.length) v.elements = shotClips;
    else v.elements.push(...shotClips);
    for (const e of [...loose].sort((a, b) => a.fileName.localeCompare(b.fileName))) v.elements.push(makeClip(e));
    layoutSnapshot(s);

    // Audios
    const total = s.duration;
    for (const e of audios) {
        const p = e.place;
        const trackName = p && p.track && p.track !== "video" ? p.track : MUSIC_TRACK;
        const track = getOrCreateAudioTrack(s, trackName);
        const trimStart = Math.max(0, p?.trimStartSeconds || 0);
        const available = Math.max(0.1, (e.sourceDuration || 1) - trimStart);
        const el: MontageElement = {
            id: newElementId(),
            name: e.fileName,
            mediaKey: e.mediaKey,
            type: "audio",
            start: 0,
            end: 0,
            duration: available,
            in: trimStart,
            sourceDuration: e.sourceDuration,
        };
        if (p?.trimEndSeconds && p.trimEndSeconds > 0) el.duration = Math.min(available, p.trimEndSeconds);
        if (typeof p?.volumeDb === "number" && p.volumeDb) el.volumeDb = p.volumeDb;
        if (p?.fadeInSeconds) el.fadeIn = r2(p.fadeInSeconds);
        if (p?.fadeOutSeconds) el.fadeOut = r2(p.fadeOutSeconds);
        if ((p?.duck && p.duck.length) || (p?.duckAnchors && p.duckAnchors.length)) el.duckDb = p.duckDb ?? -9;
        if (p?.label) el.label = p.label;
        const anchorClip = typeof p?.anchorShot === "number" ? shotClips[p.anchorShot] : undefined;
        if (anchorClip) {
            el.start = anchorClip.start + (p?.offsetSeconds || 0);
            if (p?.spanShots) {
                const [firstShot, lastShot] = p.spanShots;
                const startClip = shotClips[firstShot] || anchorClip;
                if (lastShot >= shotClips.length - 1) el.toEnd = true;
                else {
                    const endClip = shotClips[Math.min(lastShot, shotClips.length - 1)];
                    el.duration = Math.max(0.5, Math.min(available, endClip.end - startClip.start));
                }
                if (trackName !== MUSIC_TRACK) el.anchor = { clipId: startClip.id, offset: r2(el.start - startClip.start) };
            } else {
                el.anchor = { clipId: anchorClip.id, offset: r2(p?.offsetSeconds || 0) };
                if (trackName === DIALOGUE_TRACK || trackName === "Efectos") el.duration = Math.min(el.duration, Math.max(0.5, anchorClip.end - el.start));
            }
        } else if (p && typeof p.startSeconds === "number") {
            el.start = p.startSeconds;
            if (trackName === MUSIC_TRACK && Math.abs(el.start + el.duration - total) < 0.5) el.toEnd = true;
        } else {
            // without placement: at the end of whatever that track already has
            el.start = Math.max(0, ...track.elements.map((x) => x.end));
        }
        track.elements.push(el);
    }
    return layoutSnapshot(s);
}

// ───────────── Editor operations ─────────────

export function reorderClip(input: MontageSnapshot, clipId: string, toIndex: number): MontageSnapshot {
    const s = clone(input);
    const clips = videoTrack(s).elements;
    const from = clips.findIndex((c) => c.id === clipId);
    if (from < 0) return input;
    const [clip] = clips.splice(from, 1);
    clips.splice(clamp(Math.round(toIndex), 0, clips.length), 0, clip);
    // the first one can't have a crossfade (there's no previous shot)
    if (clips[0]?.transitionIn?.type === "dissolve") delete clips[0].transitionIn;
    return layoutSnapshot(s);
}

/** Trim: entry point in the media and visible duration (both clamped to what the media offers) */
export function trimElement(input: MontageSnapshot, id: string, patch: { in?: number; duration?: number; out?: number }): MontageSnapshot {
    const s = clone(input);
    const found = findElement(s, id);
    if (!found) return input;
    const el = found.element;
    const src = el.sourceDuration;
    if (typeof patch.in === "number" && el.type !== "image") el.in = clamp(patch.in, 0, src ? Math.max(0, src - MIN_CLIP_SECONDS) : patch.in);
    if (typeof patch.out === "number") el.duration = patch.out - el.in;
    if (typeof patch.duration === "number") el.duration = patch.duration;
    el.duration = Math.max(el.type === "audio" ? 0.1 : MIN_CLIP_SECONDS, src ? Math.min(el.duration, src - el.in) : el.duration);
    if (el.type === "audio") el.toEnd = false;
    return layoutSnapshot(s);
}

export function setTransition(input: MontageSnapshot, clipId: string, type: MontageTransitionType, seconds?: number): MontageSnapshot {
    const s = clone(input);
    const found = findElement(s, clipId);
    if (!found || found.track.type !== "video") return input;
    if (type === "cut") delete found.element.transitionIn;
    else found.element.transitionIn = { type: found.index === 0 && type === "dissolve" ? "fadeBlack" : type, seconds: r2(clamp(seconds || found.element.transitionIn?.seconds || 0.5, 0.2, 2)) };
    return layoutSnapshot(s);
}

export function setEnding(input: MontageSnapshot, type: MontageTransitionType, seconds?: number): MontageSnapshot {
    const s = clone(input);
    if (type === "cut" || type === "dissolve") delete s.ending;
    else s.ending = { type, seconds: r2(clamp(seconds || s.ending?.seconds || 1, 0.2, 3)) };
    return s;
}

export function setAudioProps(input: MontageSnapshot, id: string, patch: { volumeDb?: number; muted?: boolean; fadeIn?: number; fadeOut?: number; duckDb?: number | null; toEnd?: boolean }): MontageSnapshot {
    const s = clone(input);
    const found = findElement(s, id);
    if (!found) return input;
    const el = found.element;
    if (typeof patch.volumeDb === "number") el.volumeDb = r2(clamp(patch.volumeDb, -60, 12));
    if (typeof patch.muted === "boolean") el.muted = patch.muted || undefined;
    if (typeof patch.fadeIn === "number") el.fadeIn = r2(clamp(patch.fadeIn, 0, 10)) || undefined;
    if (typeof patch.fadeOut === "number") el.fadeOut = r2(clamp(patch.fadeOut, 0, 10)) || undefined;
    if (patch.duckDb === null) delete el.duckDb;
    else if (typeof patch.duckDb === "number") el.duckDb = clamp(patch.duckDb, -30, 0);
    if (typeof patch.toEnd === "boolean") el.toEnd = patch.toEnd || undefined;
    return layoutSnapshot(s);
}

export function setKenBurns(input: MontageSnapshot, id: string, on: boolean): MontageSnapshot {
    const s = clone(input);
    const found = findElement(s, id);
    if (!found) return input;
    if (on) found.element.kenBurns = { from: 1, to: 1.08 };
    else delete found.element.kenBurns;
    return s;
}

/** Moves an audio to another second: it anchors to the shot that falls there (or stays free if it's music) */
export function moveAudio(input: MontageSnapshot, id: string, start: number): MontageSnapshot {
    const s = clone(input);
    const found = findElement(s, id);
    if (!found || found.track.type !== "audio") return input;
    const el = found.element;
    el.start = Math.max(0, start);
    el.toEnd = false;
    delete el.anchor;
    if (found.track.name !== MUSIC_TRACK) {
        const host = clipAt(s, el.start);
        if (host) el.anchor = { clipId: host.id, offset: r2(el.start - host.start) };
    }
    return layoutSnapshot(s);
}

/** Removes elements; removing a shot also removes the audios anchored to it (its voice, its ambience…) */
export function deleteElements(input: MontageSnapshot, ids: string[]): MontageSnapshot {
    const s = clone(input);
    const drop = new Set(ids);
    for (const track of s.tracks) for (const el of track.elements) if (el.anchor && drop.has(el.anchor.clipId)) drop.add(el.id);
    for (const track of s.tracks) track.elements = track.elements.filter((e) => !drop.has(e.id));
    const clips = videoTrack(s).elements;
    if (clips[0]?.transitionIn?.type === "dissolve") delete clips[0].transitionIn;
    return layoutSnapshot(s);
}

export function duplicateClip(input: MontageSnapshot, id: string): MontageSnapshot {
    const s = clone(input);
    const found = findElement(s, id);
    if (!found) return input;
    const copy: MontageElement = { ...clone(found.element), id: newElementId() };
    delete copy.anchor;
    if (copy.transitionIn?.type === "dissolve") delete copy.transitionIn;
    found.track.elements.splice(found.index + 1, 0, copy);
    return layoutSnapshot(s);
}

/** Splits a shot or audio at the absolute second `at` */
export function splitElement(input: MontageSnapshot, id: string, at: number): MontageSnapshot {
    const s = clone(input);
    const found = findElement(s, id);
    if (!found) return input;
    const el = found.element;
    const local = at - el.start;
    if (local < MIN_CLIP_SECONDS || el.duration - local < MIN_CLIP_SECONDS) return input;
    const second: MontageElement = { ...clone(el), id: newElementId(), in: r2(el.in + local), duration: r2(el.duration - local) };
    delete second.transitionIn;
    if (second.anchor) second.anchor = { clipId: second.anchor.clipId, offset: r2(second.anchor.offset + local) };
    if (el.type === "audio") {
        el.fadeOut = undefined;
        second.fadeIn = undefined;
    }
    el.duration = r2(local);
    el.toEnd = false;
    found.track.elements.splice(found.index + 1, 0, second);
    // anchored audios that start after the cut move to the second piece
    if (found.track.type === "video") {
        for (const track of s.tracks) for (const a of track.elements) if (a.anchor?.clipId === el.id && a.anchor.offset >= local) a.anchor = { clipId: second.id, offset: r2(a.anchor.offset - local) };
    }
    return layoutSnapshot(s);
}

export function setAspect(input: MontageSnapshot, aspect: string): MontageSnapshot {
    const size = MONTAGE_ASPECTS[aspect];
    if (!size) return input;
    const s = clone(input);
    s.canvas = { ...s.canvas, width: size[0], height: size[1], aspect };
    return s;
}

export function setFit(input: MontageSnapshot, fit: MontageFit): MontageSnapshot {
    return { ...clone(input), fit };
}

/** Readable name of an element: Director label or file name without number or extension */
export function displayName(el: Pick<MontageElement, "label" | "name">): string {
    if (el.label) return el.label;
    return (el.name || "").replace(/\.[a-z0-9]+$/i, "").replace(/^\d{2}-/, "").replace(/\s\(\d+\)$/, "").replace(/[-_]+/g, " ").trim() || el.name;
}

export function mediaForElement(media: MontageMedia[], el: Pick<MontageElement, "mediaKey" | "name">): MontageMedia | undefined {
    return (el.mediaKey && media.find((m) => m.key === el.mediaKey)) || media.find((m) => m.fileName === el.name);
}

export function summarize(project: MontageProject): { duration: number; aspect: string; clips: number; audioClips: number } {
    const s = project.snapshot;
    if (!s) return { duration: 0, aspect: "16:9", clips: 0, audioClips: 0 };
    const video = s.tracks.filter((t) => t.type === "video" || t.group === "main" || t.group === "overlay").flatMap((t) => t.elements);
    const audio = s.tracks.filter((t) => t.type === "audio" || t.group === "audio").flatMap((t) => t.elements);
    return { duration: s.duration || 0, aspect: s.canvas?.aspect || "16:9", clips: video.length, audioClips: audio.length };
}
