// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// 1.9.168 · Simple assembler: replaces the Timeline's professional (WASM) editor.
// The edit is saved in the same IndexedDB as the previous editor (“siamang-timeline”, projects/media stores) and with
// the same “snapshot” format (tracks with items in seconds), so old projects open here,
// the Director's verification still works and direct export understands them.

export type MontageTransitionType = "cut" | "dissolve" | "fadeBlack" | "fadeWhite";
export type MontageTransition = { type: MontageTransitionType; seconds: number };

export type MontageElementType = "video" | "image" | "audio";

export type MontageElement = {
    id: string;
    /** Media file name (link with project.media[].fileName) */
    name: string;
    /** Media key in the “media” store (if missing, it is looked up by name) */
    mediaKey?: string;
    type: MontageElementType;
    /** Start and end in the sequence (s) */
    start: number;
    end: number;
    /** Visible duration (s) */
    duration: number;
    /** In point inside the media (s) */
    in: number;
    /** Total media duration (s); undefined for images */
    sourceDuration?: number;
    /** Footage left after the out point (s) */
    tailHandle?: number;
    /** Audio volume (dB): the clip's own for videos, the file's for audio items */
    volumeDb?: number;
    /** Video: clip sound off · Audio: item muted */
    muted?: boolean;
    /** Video: entry transition (on the first clip, opening from black/white) */
    transitionIn?: MontageTransition;
    /** Video/image: gentle zoom from start to end (1 = 100 %) */
    kenBurns?: { from: number; to: number };
    /** Audio: fade in and fade out (s) */
    fadeIn?: number;
    fadeOut?: number;
    /** Audio: drops these dB while dialogue plays (music under the voice) */
    duckDb?: number;
    /** Audio anchored to a clip: moves with it when reordering or trimming */
    anchor?: { clipId: string; offset: number };
    /** Audio that runs to the end of the edit (background music) */
    toEnd?: boolean;
    /** Readable label (Director shot code) */
    label?: string;
    /** Compatibility with the previous editor's snapshot (animated parameters) */
    animated?: string[];
    speed?: number;
};

export type MontageTrack = {
    id: string;
    /** V1 (video) · A1, A2… (audio) */
    layer: string;
    /** Dialogue, Ambience, Effects, Music, Audio… */
    name: string;
    type: "video" | "audio";
    group: "main" | "overlay" | "audio";
    muted?: boolean;
    hidden?: boolean;
    elements: MontageElement[];
};

export type MontageFit = "contain" | "cover";

export type MontageSnapshot = {
    projectId: string;
    name: string;
    editor: string;
    canvas: { width: number; height: number; aspect: string; fps: number };
    duration: number;
    playhead: number;
    tracks: MontageTrack[];
    /** End of the edit (fade to black/white) */
    ending?: MontageTransition;
    /** Fit the whole clip (bands) or fill the frame (by cropping) */
    fit?: MontageFit;
    /** 2 = simple assembler edit (normalized) */
    montage?: number;
};

export type MontageMedia = { key: string; fileName: string; type?: string };

export type MontageProject = {
    id: string;
    name: string;
    createdAt: string;
    updatedAt: string;
    media: MontageMedia[];
    snapshot?: MontageSnapshot;
    /** Previous editor file (no longer used; kept) */
    fcproj?: unknown;
    width?: number;
    height?: number;
    /** Miniatura (data URL) */
    thumb?: string | null;
    /** Assembled automatically by the Director */
    assembledBy?: "director" | "dub";
    assembledAt?: number;
};

export type MontageSummary = {
    id: string;
    name: string;
    createdAt?: string;
    updatedAt?: string;
    duration: number;
    aspect: string;
    clips: number;
    audioClips: number;
    media: number;
    thumb?: string | null;
};

export const MONTAGE_FPS = 24;

export const MONTAGE_ASPECTS: Record<string, [number, number]> = {
    "16:9": [1920, 1080],
    "9:16": [1080, 1920],
    "1:1": [1080, 1080],
    "4:3": [1440, 1080],
    "4:5": [1080, 1350],
    "21:9": [2560, 1080],
};

export const DIALOGUE_TRACK = "Dialogue";
export const MUSIC_TRACK = "Music";
/** Order of the audio tracks on screen */
export const AUDIO_TRACK_ORDER = ["Dialogue", "Ambiente", "Efectos", "Music", "Audio"];
