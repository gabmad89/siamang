// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// 1.9.168 · What is seen and heard at each moment of the assembly. Used by the preview, the MP4 export and the
// frames the Director reviews, so all three match.
import { DIALOGUE_TRACK, type MontageElement, type MontageSnapshot } from "./types";
import { dissolveOverlap, videoTrack } from "./model";

export type MontageLayer = {
    el: MontageElement;
    /** Second within the media */
    srcTime: number;
    /** Opacidad 0–1 (fundido encadenado) */
    alpha: number;
    /** Escala (zoom suave) */
    scale: number;
};

export type MontageFrame = {
    /** De abajo arriba */
    layers: MontageLayer[];
    /** Black / white veil on top (fades to black or white) */
    black: number;
    white: number;
};

const EPS = 1e-6;
export const isActive = (el: MontageElement, t: number) => t >= el.start - EPS && t < el.end - EPS;

/** Layers visible at second `t` */
export function frameAt(snapshot: MontageSnapshot, t: number): MontageFrame {
    const clips = videoTrack(snapshot).elements;
    const layers: MontageLayer[] = [];
    let black = 0;
    let white = 0;
    const dip = (amount: number, type: string) => {
        if (type === "fadeWhite") white = Math.max(white, amount);
        else black = Math.max(black, amount);
    };
    clips.forEach((clip, i) => {
        // veil of the fades to black/white around the cut (half before, half after)
        const tr = clip.transitionIn;
        if (tr && (tr.type === "fadeBlack" || tr.type === "fadeWhite")) {
            if (i === 0) {
                if (t < clip.start + tr.seconds) dip(1 - Math.max(0, t - clip.start) / tr.seconds, tr.type);
            } else {
                const half = tr.seconds / 2;
                if (t >= clip.start - half && t < clip.start) dip((t - (clip.start - half)) / half, tr.type);
                else if (t >= clip.start && t < clip.start + half) dip(1 - (t - clip.start) / half, tr.type);
            }
        }
        if (!isActive(clip, t)) return;
        const overlap = dissolveOverlap(clips[i - 1], clip);
        const alpha = overlap > 0 && t < clip.start + overlap ? Math.max(0, Math.min(1, (t - clip.start) / overlap)) : 1;
        const progress = clip.duration > 0 ? Math.max(0, Math.min(1, (t - clip.start) / clip.duration)) : 0;
        const scale = clip.kenBurns ? clip.kenBurns.from + (clip.kenBurns.to - clip.kenBurns.from) * progress : 1;
        const srcTime = clip.type === "image" ? 0 : Math.max(0, Math.min((clip.sourceDuration || Infinity) - 0.001, clip.in + (t - clip.start)));
        layers.push({ el: clip, srcTime, alpha, scale });
    });
    const end = snapshot.ending;
    if (end && snapshot.duration > 0 && t > snapshot.duration - end.seconds) dip(Math.min(1, (t - (snapshot.duration - end.seconds)) / end.seconds), end.type);
    return { layers, black: Math.min(1, black), white: Math.min(1, white) };
}

const dbToGain = (db: number) => Math.pow(10, db / 20);

/** Segments (absolute) where a dialogue plays: the music ducks there */
export function dialogueRanges(snapshot: MontageSnapshot): Array<[number, number]> {
    return snapshot.tracks
        .filter((t) => t.type === "audio" && t.name === DIALOGUE_TRACK && !t.muted)
        .flatMap((t) => t.elements.filter((e) => !e.muted).map((e) => [e.start, e.end] as [number, number]));
}

/**
 * Linear gain of an element with sound at absolute second `t` (0 if it does not play): volume, its own fades,
 * transition fades (in the shot audio), ducking under dialogue and end of the assembly.
 */
export function gainAt(snapshot: MontageSnapshot, el: MontageElement, t: number, dialogue = dialogueRanges(snapshot)): number {
    if (el.muted || !isActive(el, t) || el.type === "image") return 0;
    let g = dbToGain(el.volumeDb || 0);
    const local = t - el.start;
    if (el.type === "video") {
        const clips = videoTrack(snapshot).elements;
        const i = clips.findIndex((c) => c.id === el.id);
        const next = clips[i + 1];
        const overlapIn = dissolveOverlap(clips[i - 1], el);
        const overlapOut = next ? dissolveOverlap(el, next) : 0;
        if (overlapIn > 0 && local < overlapIn) g *= local / overlapIn;
        if (overlapOut > 0 && el.end - t < overlapOut) g *= (el.end - t) / overlapOut;
        const tr = el.transitionIn;
        if (tr && tr.type !== "dissolve") {
            const span = i === 0 ? tr.seconds : tr.seconds / 2;
            if (local < span) g *= local / span;
        }
        const ntr = next?.transitionIn;
        if (ntr && ntr.type !== "dissolve" && el.end - t < ntr.seconds / 2) g *= (el.end - t) / (ntr.seconds / 2);
    } else {
        if (el.fadeIn && local < el.fadeIn) g *= local / el.fadeIn;
        if (el.fadeOut && el.end - t < el.fadeOut) g *= (el.end - t) / el.fadeOut;
        if (typeof el.duckDb === "number" && el.duckDb < 0) {
            // duck 0.3 s before the voice, rise 0.6 s after
            let duck = 0;
            for (const [a, b] of dialogue) {
                if (t >= a - 0.3 && t < a) duck = Math.max(duck, (t - (a - 0.3)) / 0.3);
                else if (t >= a && t < b) duck = 1;
                else if (t >= b && t < b + 0.6) duck = Math.max(duck, 1 - (t - b) / 0.6);
            }
            if (duck > 0) g *= dbToGain(el.duckDb * duck);
        }
    }
    const end = snapshot.ending;
    if (end && snapshot.duration > 0 && t > snapshot.duration - end.seconds) g *= Math.max(0, (snapshot.duration - t) / end.seconds);
    if (snapshot.duration > 0 && t >= snapshot.duration) return 0;
    return Math.max(0, g);
}

/** Elements with sound (the video clips' own audio + audio tracks) */
export function soundElements(snapshot: MontageSnapshot): MontageElement[] {
    const clips = videoTrack(snapshot).elements.filter((c) => c.type === "video" && !c.muted);
    const audios = snapshot.tracks.filter((t) => t.type === "audio" && !t.muted).flatMap((t) => t.elements.filter((e) => !e.muted));
    return [...clips, ...audios];
}

/** Draw rectangle of a media item in the frame (fit with bands or fill by cropping) with zoom around the center */
export function drawRect(srcW: number, srcH: number, frameW: number, frameH: number, fit: "contain" | "cover" = "contain", scale = 1) {
    const s = fit === "cover" ? Math.max(frameW / srcW, frameH / srcH) : Math.min(frameW / srcW, frameH / srcH);
    const w = srcW * s * scale;
    const h = srcH * s * scale;
    return { x: (frameW - w) / 2, y: (frameH - h) / 2, w, h };
}
