// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// UGC Avatar: several videos (store v3, 1.9.96) and “My avatars”. Each video (project) has its brief (`draft`) and its
// results (`job`): invented-person casting, scenarios, frames, product photo, voice takes and video takes
// (independent, 1.9.99), and where it was exported. Generations carry their project id, so you can switch video
// or page while it generates. On reload, whatever was “generating” is left as interrupted.
import { nanoid } from "nanoid";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import type { InventedPersonBrief, UgcFormat, UgcProductMode, UgcStyle } from "@/lib/ugc-avatar/ugc-prompts";

export type UgcStage = "idle" | "running" | "done" | "error";

/** Photo saved in the image store (person, scenario, product, casting, frame). */
export type UgcImage = {
    id: string;
    storageKey: string;
    url: string;
    name?: string;
    mimeType?: string;
    width?: number;
    height?: number;
    bytes?: number;
};

export type UgcKeyframe = UgcImage & { variant: number; prompt: string; model: string };

/** Voice or video saved in the media store. */
export type UgcMedia = {
    storageKey: string;
    url: string;
    mimeType?: string;
    bytes?: number;
    durationMs?: number;
    width?: number;
    height?: number;
};

/** UGC reference clip of the talking shot (1.9.125). */
export type UgcRefClip = UgcMedia & { name: string };

export type UgcDraft = {
    persons: UgcImage[];
    personDescription: string;
    personMode: "photos" | "invent";
    invent: InventedPersonBrief;
    inventedPerson: UgcImage | null;
    avatarId: string | null;
    scene: UgcImage | null;
    sceneDescription: string;
    products: UgcImage[];
    productName: string;
    productMode: UgcProductMode;
    style: UgcStyle;
    format: UgcFormat;
    language: string;
    script: string;
    voiceId: string;
    voiceTone: string;
    speed: number;
    title: string;
    refClip?: UgcRefClip | null;
    refClipRights?: boolean;
};

export type UgcCandidates<T = UgcImage> = { stage: UgcStage; candidates: T[]; pending: number; error?: string };

export type UgcVoiceTake = { id: string; media: UgcMedia; script: string; voiceId: string; speed: number; createdAt: number };

export type UgcVideoTake = {
    id: string;
    stage: UgcStage;
    media?: UgcMedia;
    startedAt: number;
    frameId: string;
    frameUrl?: string;
    prompt: string;
    model: string;
    credits?: number;
    voiceTakeId?: string;
    createdAt: number;
    error?: string;
    /** Chosen seed and gestures (1.9.102) */
    seed?: number;
    beats?: string[];
    /** Talking shot with seedance-2.5 (1.9.125): resolution, duration and clip, for “Deliver in 1080p” and “Repeat with the same still” */
    talking?: boolean;
    resolution?: "480p" | "1080p";
    durationSeconds?: number;
    refClip?: UgcRefClip;
    deliveredFrom?: string;
};

export type UgcVoiceState = { stage: UgcStage; media?: UgcMedia; script?: string; voiceId?: string; speed?: number; error?: string };

export type UgcVideoState = {
    stage: UgcStage;
    media?: UgcMedia;
    frameId?: string;
    prompt?: string;
    model?: string;
    credits?: number;
    startedAt?: number;
    error?: string;
};

export type UgcExport = { canvasId: string; title: string; at: number };

export type UgcJob = {
    keyframes: UgcCandidates<UgcKeyframe>;
    casting: UgcCandidates;
    scenes: UgcCandidates;
    productShot: { stage: UgcStage; error?: string };
    chosenId: string | null;
    voice: UgcVoiceState;
    video: UgcVideoState;
    voiceTakes: UgcVoiceTake[];
    voiceTakeId: string | null;
    videoTakes: UgcVideoTake[];
    videoTakeId: string | null;
    exports: UgcExport[];
    saveStage: UgcStage;
};

export type UgcProject = { id: string; createdAt: number; updatedAt: number; draft: UgcDraft; job: UgcJob };

export type UgcAvatar = {
    id: string;
    name: string;
    images: UgcImage[];
    description: string;
    invent?: InventedPersonBrief;
    invented: boolean;
    voiceId: string;
    voiceTone: string;
    speed: number;
    language: string;
    createdAt: number;
};

export type UgcProjectStatus = "working" | "ready" | "error" | "draft";

type Patch<T> = Partial<T> | ((current: T) => Partial<T>);

type UgcAvatarStore = {
    projects: Record<string, UgcProject>;
    order: string[];
    currentId: string;
    avatars: UgcAvatar[];
    setDraft: (patch: Patch<UgcDraft>, projectId?: string) => void;
    setJob: (patch: Patch<UgcJob>, projectId?: string) => void;
    newProject: (options?: { fromProject?: string; avatarId?: string }) => string;
    switchProject: (id: string) => void;
    duplicateProject: (id: string) => string;
    deleteProject: (id: string) => void;
    saveAvatar: (name: string, projectId?: string) => string | null;
    renameAvatar: (id: string, name: string) => void;
    deleteAvatar: (id: string) => void;
    applyAvatar: (id: string, projectId?: string) => void;
};

export const emptyDraft = (language = "es"): UgcDraft => ({
    persons: [],
    personDescription: "",
    personMode: "photos",
    invent: { gender: "woman", age: 30, traits: "", outfit: "" },
    inventedPerson: null,
    avatarId: null,
    scene: null,
    sceneDescription: "",
    products: [],
    productName: "",
    productMode: "hand",
    style: "selfie",
    format: "9:16",
    language,
    script: "",
    voiceId: "",
    voiceTone: "",
    speed: 1,
    title: "",
});

export const emptyJob = (): UgcJob => ({
    keyframes: { stage: "idle", candidates: [], pending: 0 },
    casting: { stage: "idle", candidates: [], pending: 0 },
    scenes: { stage: "idle", candidates: [], pending: 0 },
    productShot: { stage: "idle" },
    chosenId: null,
    voice: { stage: "idle" },
    video: { stage: "idle" },
    voiceTakes: [],
    voiceTakeId: null,
    videoTakes: [],
    videoTakeId: null,
    exports: [],
    saveStage: "idle",
});

const makeProject = (draft: UgcDraft, job: UgcJob = emptyJob()): UgcProject => ({ id: nanoid(10), createdAt: Date.now(), updatedAt: Date.now(), draft, job });

/** “New video with the same person and voice”: what is copied from the source video. */
function samePersonAndVoice(draft: UgcDraft): Partial<UgcDraft> {
    return {
        persons: draft.persons,
        personDescription: draft.personDescription,
        personMode: draft.personMode,
        invent: draft.invent,
        inventedPerson: draft.inventedPerson,
        avatarId: draft.avatarId,
        voiceId: draft.voiceId,
        voiceTone: draft.voiceTone,
        speed: draft.speed,
        language: draft.language,
    };
}

/** What a saved avatar applies (face, notes, voice, tone, speed and language). */
function avatarDraft(avatar: UgcAvatar): Partial<UgcDraft> {
    return {
        personMode: "photos",
        persons: avatar.images,
        personDescription: avatar.description,
        avatarId: avatar.id,
        inventedPerson: null,
        voiceId: avatar.voiceId,
        voiceTone: avatar.voiceTone,
        speed: avatar.speed || 1,
        language: avatar.language || "es",
    };
}

const initialProject = makeProject(emptyDraft());

export const useUgcAvatarStore = create<UgcAvatarStore>()(
    persist(
        (set, get) => ({
            projects: { [initialProject.id]: initialProject },
            order: [initialProject.id],
            currentId: initialProject.id,
            avatars: [],
            setDraft: (patch, projectId) =>
                set((state) => {
                    const id = projectId || state.currentId;
                    const project = state.projects[id];
                    if (!project) return {};
                    const next = typeof patch === "function" ? patch(project.draft) : patch;
                    return { projects: { ...state.projects, [id]: { ...project, updatedAt: Date.now(), draft: { ...project.draft, ...next } } } };
                }),
            setJob: (patch, projectId) =>
                set((state) => {
                    const id = projectId || state.currentId;
                    const project = state.projects[id];
                    if (!project) return {};
                    const next = typeof patch === "function" ? patch(project.job) : patch;
                    return { projects: { ...state.projects, [id]: { ...project, updatedAt: Date.now(), job: { ...project.job, ...next } } } };
                }),
            newProject: (options) => {
                const state = get();
                const source = options?.fromProject ? state.projects[options.fromProject] : null;
                const avatar = options?.avatarId ? state.avatars.find((item) => item.id === options.avatarId) : null;
                const language = state.projects[state.currentId]?.draft.language || "es";
                const draft = { ...emptyDraft(language), ...(source ? samePersonAndVoice(source.draft) : {}), ...(avatar ? avatarDraft(avatar) : {}) };
                // With the same invented person, their casting faces are kept.
                const job =
                    source && source.draft.personMode === "invent"
                        ? { ...emptyJob(), casting: { ...source.job.casting, stage: source.job.casting.stage === "running" ? ("idle" as const) : source.job.casting.stage, pending: 0 } }
                        : emptyJob();
                const project = makeProject(draft, job);
                set({ projects: { ...state.projects, [project.id]: project }, order: [project.id, ...state.order], currentId: project.id });
                return project.id;
            },
            switchProject: (id) => set((state) => (state.projects[id] ? { currentId: id } : {})),
            duplicateProject: (id) => {
                const state = get();
                const source = state.projects[id];
                if (!source) return state.currentId;
                // Same brief, no results (except casting faces and scenarios).
                const project = makeProject(
                    { ...source.draft, title: source.draft.title ? `${source.draft.title} (2)` : "" },
                    {
                        ...emptyJob(),
                        casting: { ...source.job.casting, stage: "idle", pending: 0 },
                        scenes: { ...(source.job.scenes || emptyJob().scenes), stage: "idle", pending: 0 },
                    },
                );
                set({ projects: { ...state.projects, [project.id]: project }, order: [project.id, ...state.order], currentId: project.id });
                return project.id;
            },
            deleteProject: (id) =>
                set((state) => {
                    const projects = { ...state.projects };
                    delete projects[id];
                    let order = state.order.filter((item) => item !== id);
                    if (!order.length) {
                        const blank = makeProject(emptyDraft(state.projects[id]?.draft.language || "es"));
                        projects[blank.id] = blank;
                        order = [blank.id];
                    }
                    return { projects, order, currentId: state.currentId === id ? order[0] : state.currentId };
                }),
            saveAvatar: (name, projectId) => {
                const state = get();
                const project = state.projects[projectId || state.currentId];
                if (!project) return null;
                const draft = project.draft;
                const images = draft.personMode === "invent" ? (draft.inventedPerson ? [draft.inventedPerson] : []) : draft.persons;
                if (!images.length) return null;
                const avatar: UgcAvatar = {
                    id: nanoid(10),
                    name: name.trim() || "Avatar",
                    images,
                    description: draft.personMode === "invent" ? [draft.invent.traits, draft.invent.outfit ? `ropa: ${draft.invent.outfit}` : ""].filter(Boolean).join(". ") : draft.personDescription,
                    invent: draft.personMode === "invent" ? draft.invent : undefined,
                    invented: draft.personMode === "invent",
                    voiceId: draft.voiceId,
                    voiceTone: draft.voiceTone,
                    speed: draft.speed,
                    language: draft.language,
                    createdAt: Date.now(),
                };
                set({ avatars: [avatar, ...state.avatars] });
                get().setDraft(avatarDraft(avatar), project.id);
                return avatar.id;
            },
            renameAvatar: (id, name) => set((state) => ({ avatars: state.avatars.map((avatar) => (avatar.id === id ? { ...avatar, name: name.trim() || avatar.name } : avatar)) })),
            // Videos that use it don't change: they're only unlinked.
            deleteAvatar: (id) =>
                set((state) => ({
                    avatars: state.avatars.filter((avatar) => avatar.id !== id),
                    projects: Object.fromEntries(Object.entries(state.projects).map(([key, project]) => [key, project.draft.avatarId === id ? { ...project, draft: { ...project.draft, avatarId: null } } : project])),
                })),
            applyAvatar: (id, projectId) => {
                const state = get();
                const avatar = state.avatars.find((item) => item.id === id);
                if (!avatar) return;
                const target = projectId || state.currentId;
                const project = state.projects[target];
                if (!project) return;
                const same = project.draft.avatarId === id;
                get().setDraft(avatarDraft(avatar), target);
                // Another face: the frames already made are no longer valid.
                if (!same) get().setJob((job) => ({ keyframes: { ...job.keyframes, candidates: [], stage: "idle", error: undefined }, chosenId: null }), target);
            },
        }),
        {
            name: "utopia:ugc_avatar",
            version: 3,
            storage: createJSONStorage(() => localStorage),
            partialize: (state) => ({ projects: state.projects, order: state.order, currentId: state.currentId, avatars: state.avatars }),
            migrate: (persisted, version) => {
                const data = (persisted || {}) as Partial<UgcAvatarStore> & { draft?: Partial<UgcDraft>; job?: Partial<UgcJob> };
                // v1/v2 had a single draft: it becomes the first video.
                if (version < 3 || !data.projects) {
                    const project = makeProject({ ...emptyDraft(), ...(data.draft || {}) }, { ...emptyJob(), ...(data.job || {}) });
                    return { projects: { [project.id]: project }, order: [project.id], currentId: project.id, avatars: [] };
                }
                return data;
            },
            onRehydrateStorage: () => (state) => {
                if (!state) return;
                const interrupted = (stage: UgcStage) => (stage === "running" ? "error" : stage);
                const fixJob = (stored: UgcJob): UgcJob => {
                    const job = { ...emptyJob(), ...stored };
                    // 1.9.99 migration: the previous voice and video become take 1.
                    if (!job.voiceTakes.length && job.voice.media) {
                        const take: UgcVoiceTake = { id: nanoid(8), media: job.voice.media, script: job.voice.script || "", voiceId: job.voice.voiceId || "", speed: job.voice.speed || 1, createdAt: Date.now() };
                        job.voiceTakes = [take];
                        job.voiceTakeId = take.id;
                    }
                    if (!job.videoTakes.length && job.video.media) {
                        const take: UgcVideoTake = {
                            id: nanoid(8),
                            stage: "done",
                            media: job.video.media,
                            startedAt: job.video.startedAt || Date.now(),
                            frameId: job.video.frameId || "",
                            prompt: job.video.prompt || "",
                            model: job.video.model || "",
                            credits: job.video.credits,
                            voiceTakeId: job.voiceTakeId || undefined,
                            createdAt: job.video.startedAt || Date.now(),
                        };
                        job.videoTakes = [take];
                        job.videoTakeId = take.id;
                    }
                    job.videoTakes = job.videoTakes.map((take) => (take.stage === "running" ? { ...take, stage: "error", error: "interrupted" } : take));
                    const casting = job.casting || emptyJob().casting;
                    const scenes = job.scenes || emptyJob().scenes;
                    return {
                        ...job,
                        casting: { ...casting, stage: interrupted(casting.stage), pending: 0, error: casting.stage === "running" ? "interrupted" : casting.error },
                        keyframes: { ...job.keyframes, stage: interrupted(job.keyframes.stage), pending: 0, error: job.keyframes.stage === "running" ? "interrupted" : job.keyframes.error },
                        scenes: { ...scenes, stage: interrupted(scenes.stage), pending: 0, error: scenes.stage === "running" ? "interrupted" : scenes.error },
                        productShot: { stage: interrupted(job.productShot?.stage || "idle") },
                        voice: { ...job.voice, stage: interrupted(job.voice.stage), error: job.voice.stage === "running" ? "interrupted" : job.voice.error },
                        video: { ...job.video, stage: interrupted(job.video.stage), error: job.video.stage === "running" ? "interrupted" : job.video.error },
                        saveStage: interrupted(job.saveStage),
                    };
                };
                state.projects = Object.fromEntries(Object.entries(state.projects || {}).map(([id, project]) => [id, { ...project, draft: { ...emptyDraft(), ...project.draft }, job: fixJob(project.job) }]));
                state.order = (state.order || []).filter((id) => state.projects[id]);
                if (!state.order.length || !state.projects[state.currentId]) {
                    if (!state.order.length) {
                        const blank = makeProject(emptyDraft());
                        state.projects[blank.id] = blank;
                        state.order = [blank.id];
                    }
                    state.currentId = state.order[0];
                }
            },
        },
    ),
);

/** The video open on the page. */
export const useUgcProject = () => useUgcAvatarStore((state) => state.projects[state.currentId]);

/** Identity photos in use: the chosen invented person or your own photos. */
export function activePersons(draft: UgcDraft): UgcImage[] {
    return draft.personMode === "invent" ? (draft.inventedPerson ? [draft.inventedPerson] : []) : draft.persons;
}

/** Status in "My videos": generating if something is in progress; ready if some take finished; error; or draft. */
export function projectStatus(project: UgcProject): UgcProjectStatus {
    const job = project.job;
    const takes = job.videoTakes || [];
    if ([job.casting.stage, job.scenes?.stage, job.keyframes.stage, job.voice.stage, job.productShot?.stage].includes("running") || takes.some((take) => take.stage === "running")) return "working";
    if (takes.some((take) => take.media)) return "ready";
    if (takes.some((take) => take.stage === "error")) return "error";
    return "draft";
}

export const selectedVideoTake = (job: UgcJob) => (job.videoTakes || []).find((take) => take.id === job.videoTakeId) || null;
export const selectedVoiceTake = (job: UgcJob) => (job.voiceTakes || []).find((take) => take.id === job.voiceTakeId) || null;

/** Video thumbnail: the chosen frame or the person's first photo. */
export function projectThumb(project: UgcProject): string | undefined {
    return project.job.keyframes.candidates.find((frame) => frame.id === project.job.chosenId)?.url || activePersons(project.draft)[0]?.url;
}
