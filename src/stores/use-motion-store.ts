// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Motion (1.9.123): recipe (draft) and takes. Everything is saved (`utopia:motion`) and generations keep running even if you switch
// pages; if the app is closed midway, the take is left as interrupted.
// v2 (1.9.125): spec defaults (orientation “same as in the photo”, no original audio, std).
// v3 (1.9.127): “Change character” is the default mode. v4 (1.9.128): sessions (“New” and “History”), up to 200 takes.
import { nanoid } from "nanoid";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export type MotionMode = "replace" | "motion" | "swap";
export type MotionOrientation = "image" | "video";
export type MotionQuality = "std" | "pro";
export type MotionImageKind = "character" | "product" | "outfit";

/** Square crop of the face (“Change character”, 1.9.129): side relative to width, relative position. */
export type MotionCrop = { size: number; x?: number; y: number };

export type MotionImage = {
    id: string;
    storageKey: string;
    url: string;
    name?: string;
    mimeType?: string;
    width?: number;
    height?: number;
    bytes?: number;
    kind: MotionImageKind;
    crop?: MotionCrop;
};

export type MotionVideo = {
    id: string;
    storageKey: string;
    url: string;
    name: string;
    mimeType: string;
    bytes: number;
    durationMs: number;
    width?: number;
    height?: number;
};

/** Portion of the video that is sent (1.9.132): start and duration. */
export type MotionRange = { start: number; duration: number };

export type MotionDraft = {
    mode: MotionMode;
    video: MotionVideo | null;
    images: MotionImage[];
    orientation: MotionOrientation;
    quality: MotionQuality;
    keepSound: boolean;
    promptOn: boolean;
    prompt: string;
    swapTarget: string;
    model: string | null;
    range?: MotionRange | null;
};

export type MotionTakeInputs = { video: MotionVideo; images: MotionImage[]; keepSound: boolean; swapTarget: string; promptOn: boolean; prompt: string };

export type MotionTake = {
    id: string;
    sessionId?: string;
    mode: MotionMode;
    createdAt: number;
    finishedAt?: number;
    stage: "running" | "done" | "error";
    model: string;
    /** Whether kling-v3-motion-control responded HTTP 400 and it was retried with kling-v2-6 */
    fallbackFrom?: string;
    prompt: string;
    orientation: MotionOrientation;
    quality: MotionQuality;
    videoThumb?: { storageKey: string; url: string; name: string; durationMs: number };
    imageThumbs: Array<{ storageKey: string; url: string }>;
    estimatedCredits?: number;
    credits?: number;
    media?: { storageKey: string; url: string; mimeType: string; bytes: number; durationMs?: number; width?: number; height?: number };
    error?: string;
    inputs?: MotionTakeInputs;
    deliveredFrom?: string;
};

export type MotionSession = { id: string; createdAt: number; updatedAt: number; draft: MotionDraft };

/** Photos per mode: Change character 1–3 of the same face, Animate photo 1, Change objects up to 4. */
export const MOTION_MAX_IMAGES: Record<MotionMode, number> = { replace: 3, motion: 1, swap: 4 };

/** Is the recipe empty? (then “New” saves nothing to History). */
export const isDraftEmpty = (draft: MotionDraft) => !draft.video && !draft.images.length && !draft.swapTarget.trim() && !(draft.promptOn && draft.prompt.trim());

const emptyDraft = (): MotionDraft => ({
    mode: "replace",
    video: null,
    images: [],
    orientation: "image",
    quality: "std",
    keepSound: false,
    promptOn: false,
    prompt: "",
    swapTarget: "",
    model: null,
});

type MotionStore = {
    draft: MotionDraft;
    takes: MotionTake[];
    currentId: string;
    currentCreatedAt: number;
    sessions: MotionSession[];
    newSession: () => void;
    openSession: (id: string) => void;
    removeSession: (id: string) => MotionTake[];
    setDraft: (patch: Partial<MotionDraft>) => void;
    resetDraft: () => void;
    addTake: (take: MotionTake) => void;
    patchTake: (id: string, patch: Partial<MotionTake>) => void;
    removeTake: (id: string) => void;
    replaceAll: (state: Partial<MotionStore>) => void;
};

const currentSession = (state: MotionStore): MotionSession => ({ id: state.currentId, createdAt: state.currentCreatedAt, updatedAt: Date.now(), draft: state.draft });

export const useMotionStore = create<MotionStore>()(
    persist(
        (set, get) => ({
            draft: emptyDraft(),
            takes: [],
            currentId: nanoid(),
            currentCreatedAt: Date.now(),
            sessions: [],
            // Saves the current session (recipe + results) to History and leaves a clean recipe with the same mode.
            newSession: () =>
                set((state) => ({
                    sessions: state.takes.some((take) => take.sessionId === state.currentId) || !isDraftEmpty(state.draft) ? [currentSession(state), ...state.sessions] : state.sessions,
                    draft: { ...emptyDraft(), mode: state.draft.mode, quality: "std" },
                    currentId: nanoid(),
                    currentCreatedAt: Date.now(),
                })),
            // “Open” restores a session from History and archives the current one.
            openSession: (id) =>
                set((state) => {
                    const session = state.sessions.find((item) => item.id === id);
                    if (!session) return {};
                    const hasTakes = state.takes.some((take) => take.sessionId === state.currentId);
                    const rest = state.sessions.filter((item) => item.id !== id);
                    return { sessions: hasTakes || !isDraftEmpty(state.draft) ? [currentSession(state), ...rest] : rest, draft: session.draft, currentId: session.id, currentCreatedAt: session.createdAt };
                }),
            removeSession: (id) => {
                const removed = get().takes.filter((take) => take.sessionId === id);
                set((state) => ({ sessions: state.sessions.filter((item) => item.id !== id), takes: state.takes.filter((take) => take.sessionId !== id) }));
                return removed;
            },
            setDraft: (patch) => set((state) => ({ draft: { ...state.draft, ...patch } })),
            resetDraft: () => set({ draft: emptyDraft() }),
            addTake: (take) => set((state) => ({ takes: [{ ...take, sessionId: take.sessionId || state.currentId }, ...state.takes].slice(0, 200) })),
            patchTake: (id, patch) => set((state) => ({ takes: state.takes.map((take) => (take.id === id ? { ...take, ...patch } : take)) })),
            removeTake: (id) => set((state) => ({ takes: state.takes.filter((take) => take.id !== id) })),
            replaceAll: (state) => set(state),
        }),
        {
            name: "utopia:motion",
            storage: createJSONStorage(() => localStorage),
            version: 4,
            migrate: (persisted, version) => {
                const data = (persisted || {}) as Partial<MotionStore> & { draft?: MotionDraft & { mode: string } };
                if (version < 2 && data.draft) data.draft = { ...data.draft, orientation: "image", keepSound: false, quality: "std" };
                if (version < 3 && data.draft && data.draft.mode === "motion") data.draft = { ...data.draft, mode: "replace", model: null };
                if (version < 4) {
                    // The previous one stays in the current session.
                    data.currentId = nanoid();
                    data.currentCreatedAt = Math.min(Date.now(), ...(data.takes || []).map((take) => take.createdAt));
                    data.takes = (data.takes || []).map((take) => ({ ...take, sessionId: data.currentId }));
                    data.sessions = [];
                }
                return data as MotionStore;
            },
            partialize: (state) => ({ draft: state.draft, takes: state.takes, currentId: state.currentId, currentCreatedAt: state.currentCreatedAt, sessions: state.sessions }),
            onRehydrateStorage: () => (state) => {
                if (!state) return;
                if (state.takes.some((take) => take.stage === "running")) useMotionStore.setState({ takes: state.takes.map((take) => (take.stage === "running" ? { ...take, stage: "error", error: "interrupted" } : take)) });
            },
        },
    ),
);
