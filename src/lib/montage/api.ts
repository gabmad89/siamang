// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// 1.9.168 · Assembler API with the same commands the previous editor's bridge used (create-project,
// inbox-wait, get-timeline, edit-timeline, render-frames…): so the Director's automatic assembly, dubbing and the
// Director tools keep working, but with no iframe and no hidden editor. The calls run in a queue
// (one after another) so two assemblies don't mix.
import { takeTimelineInbox } from "@/lib/timeline-inbox";

import { exportMontage } from "./export";
import { clipThumbnail, probeMedia, renderMontageFrame } from "./media";
import {
    addEntries,
    deleteElements,
    duplicateClip,
    findElement,
    type IncomingEntry,
    mapTransition,
    moveAudio,
    normalizeProject,
    reorderClip,
    setAspect,
    setAudioProps,
    setEnding,
    setFit,
    setKenBurns,
    setTransition,
    splitElement,
    trimElement,
    videoTrack,
} from "./model";
import { createProject, deleteProjects, getActiveProjectId, getProject, listProjects, putMedia, saveProject, setActiveProjectId, toSummary, usedFileNames } from "./store";
import type { MontageProject, MontageSnapshot, MontageTransitionType } from "./types";

type Args = Record<string, unknown>;

let queue: Promise<unknown> = Promise.resolve();
function serial<T>(task: () => Promise<T>): Promise<T> {
    const next = queue.then(task, task);
    queue = next.catch(() => undefined);
    return next;
}

async function resolveProject(projectId?: unknown): Promise<MontageProject> {
    const id = typeof projectId === "string" && projectId ? projectId : await getActiveProjectId();
    const project = id ? await getProject(id) : undefined;
    if (!project) throw new Error("No assembly is open");
    return project;
}

/** View of the assembly for the Director (and for verification) */
export function describeSnapshot(project: MontageProject, snapshot: MontageSnapshot) {
    return {
        projectId: project.id,
        name: project.name,
        editor: "SIAMANG Montaje",
        canvas: snapshot.canvas,
        fit: snapshot.fit || "contain",
        duration: snapshot.duration,
        ending: snapshot.ending || null,
        tracks: snapshot.tracks.map((track) => ({
            layer: track.layer,
            name: track.name,
            type: track.type,
            elements: track.elements.map((el, index) => ({
                id: el.id,
                ...(track.type === "video" ? { index } : {}),
                name: el.name,
                label: el.label,
                type: el.type,
                start: el.start,
                end: el.end,
                duration: el.duration,
                in: el.in,
                sourceDuration: el.sourceDuration,
                tailHandle: el.tailHandle,
                volumeDb: el.volumeDb ?? 0,
                muted: !!el.muted,
                ...(track.type === "video" ? { transitionIn: el.transitionIn || { type: "cut" }, kenBurns: el.kenBurns || null } : { anchor: el.anchor || null, toEnd: !!el.toEnd, fadeIn: el.fadeIn || 0, fadeOut: el.fadeOut || 0, duckDb: el.duckDb ?? null }),
            })),
        })),
        transitionTypes: ["cut", "dissolve", "fadeBlack", "fadeWhite"],
        aspects: ["16:9", "9:16", "1:1", "4:3", "4:5", "21:9"],
    };
}

/** Imports the inbox (what was sent from the canvas or by the Director) into the given assembly or the active one (or into a new one). */
export async function importInboxInto(projectId?: string, fallbackName = "Montaje", assembledBy?: "director" | "dub"): Promise<{ projectId: string; imported: number }> {
    const entries = await takeTimelineInbox();
    let project = projectId ? await getProject(projectId) : undefined;
    if (!project) {
        const active = await getActiveProjectId();
        project = active ? await getProject(active) : undefined;
    }
    if (!project) project = await createProject(fallbackName);
    if (!entries.length) return { projectId: project.id, imported: 0 };
    const used = await usedFileNames();
    const incoming: IncomingEntry[] = [];
    const media = [...(project.media || [])];
    for (const entry of entries) {
        const base = String(entry.name || "medio").replace(/[\\/:*?"<>|]+/g, "-");
        let fileName = base;
        for (let n = 2; used.has(fileName); n++) fileName = base.replace(/(\.[^.]+)?$/, (ext) => ` (${n})${ext || ""}`);
        used.add(fileName);
        const mime = entry.type || entry.blob.type || "application/octet-stream";
        const key = `${project.id}:${entry.id}`;
        await putMedia({ key, fileName, type: mime, blob: entry.blob });
        media.push({ key, fileName, type: mime });
        const info = await probeMedia(entry.blob, mime);
        incoming.push({ fileName, mediaKey: key, mime, sourceDuration: info.duration, width: info.width, height: info.height, place: entry.place });
    }
    const snapshot = addEntries(normalizeProject(project), incoming);
    await saveProject({ ...project, media, snapshot, thumb: null, ...(assembledBy ? { assembledBy, assembledAt: Date.now() } : {}) });
    return { projectId: project.id, imported: entries.length };
}

function transitionType(raw: unknown): MontageTransitionType {
    const type = String(raw || "cut");
    if (type === "cut") return "cut";
    return mapTransition({ type, seconds: 0.5 })?.type || "dissolve";
}

/** Applies the Director's (or the UI's) operations onto the edit snapshot */
export function applyOps(input: MontageSnapshot, ops: Args[]): { snapshot: MontageSnapshot; results: Array<{ op: string; ok: boolean; error?: string }> } {
    let s = input;
    const results: Array<{ op: string; ok: boolean; error?: string }> = [];
    for (const op of ops) {
        const name = String(op.op || "");
        const id = op.id != null ? String(op.id) : "";
        try {
            const needs = () => {
                if (!id || !findElement(s, id)) throw new Error(`No such element ${id}`);
            };
            switch (name) {
                case "transition":
                    needs();
                    s = setTransition(s, id, transitionType(op.type), typeof op.seconds === "number" ? op.seconds : undefined);
                    break;
                case "trim":
                    needs();
                    s = trimElement(s, id, { in: typeof op.in === "number" ? op.in : undefined, duration: typeof op.duration === "number" ? op.duration : undefined, out: typeof op.out === "number" ? op.out : undefined });
                    break;
                case "move": {
                    needs();
                    const found = findElement(s, id)!;
                    if (found.track.type === "video") {
                        let index = typeof op.index === "number" ? op.index : -1;
                        if (index < 0 && typeof op.start === "number") {
                            const clips = videoTrack(s).elements.filter((c) => c.id !== id);
                            index = clips.filter((c) => c.start + c.duration / 2 <= (op.start as number)).length;
                        }
                        if (index < 0) throw new Error("move necesita index o start");
                        s = reorderClip(s, id, index);
                    } else {
                        if (typeof op.start !== "number") throw new Error("move necesita start");
                        s = moveAudio(s, id, op.start);
                    }
                    break;
                }
                case "split":
                    needs();
                    if (typeof op.at !== "number") throw new Error("split necesita at");
                    s = splitElement(s, id, op.at);
                    break;
                case "delete": {
                    const ids = Array.isArray(op.ids) ? op.ids.map(String) : id ? [id] : [];
                    if (!ids.length) throw new Error("delete necesita ids");
                    s = deleteElements(s, ids);
                    break;
                }
                case "duplicate":
                    needs();
                    s = duplicateClip(s, id);
                    break;
                case "volume":
                    needs();
                    s = setAudioProps(s, id, {
                        volumeDb: typeof op.db === "number" ? op.db : undefined,
                        muted: typeof op.muted === "boolean" ? op.muted : undefined,
                        fadeIn: typeof op.fadeIn === "number" ? op.fadeIn : undefined,
                        fadeOut: typeof op.fadeOut === "number" ? op.fadeOut : undefined,
                        duckDb: op.duck === false ? null : typeof op.duckDb === "number" ? op.duckDb : op.duck === true ? -9 : undefined,
                        toEnd: typeof op.toEnd === "boolean" ? op.toEnd : undefined,
                    });
                    break;
                case "kenburns":
                    needs();
                    s = setKenBurns(s, id, op.on !== false);
                    break;
                case "aspect":
                    s = setAspect(s, String(op.ratio || ""));
                    break;
                case "fit":
                    s = setFit(s, op.mode === "cover" ? "cover" : "contain");
                    break;
                case "ending":
                    s = setEnding(s, transitionType(op.type), typeof op.seconds === "number" ? op.seconds : undefined);
                    break;
                case "seek":
                    break;
                default:
                    throw new Error(`Unknown operation: ${name}`);
            }
            results.push({ op: name, ok: true });
        } catch (error) {
            results.push({ op: name, ok: false, error: error instanceof Error ? error.message : String(error) });
        }
    }
    return { snapshot: s, results };
}

async function projectThumb(project: MontageProject): Promise<string | null> {
    if (project.thumb) return project.thumb;
    const snapshot = normalizeProject(project);
    const first = videoTrack(snapshot).elements[0];
    if (!first) return null;
    const thumb = await clipThumbnail(project, first, 320).catch(() => null);
    if (thumb) await saveProject({ ...project, thumb }, { touch: false });
    return thumb;
}

const UNAVAILABLE = "Not available: the Timeline is now a simple assembler (use timeline_get_state and timeline_edit).";

async function handle(cmd: string, args: Args): Promise<unknown> {
    switch (cmd) {
        case "ping":
            return { ok: true, editor: "SIAMANG Montaje" };
        case "list-projects": {
            const projects = await listProjects();
            return { projects: projects.map(toSummary), activeProjectId: await getActiveProjectId() };
        }
        case "create-project": {
            const project = await createProject(String(args.name || "Montaje"), typeof args.aspect === "string" ? args.aspect : undefined);
            return { ok: true, projectId: project.id, id: project.id, name: project.name };
        }
        case "open-project": {
            const project = await getProject(String(args.projectId || ""));
            if (!project) throw new Error("No such assembly " + String(args.projectId || ""));
            setActiveProjectId(project.id);
            return { ok: true, projectId: project.id };
        }
        case "active-project": {
            const id = await getActiveProjectId();
            const project = id ? await getProject(id) : undefined;
            return project ? { id: project.id, name: project.name } : null;
        }
        case "rename-project": {
            const project = await resolveProject(args.projectId);
            const name = String(args.name || "").trim();
            if (!name) throw new Error("Empty name");
            await saveProject({ ...project, name });
            return { ok: true };
        }
        case "inbox-wait":
        case "import-inbox":
            return { ...(await importInboxInto(typeof args.projectId === "string" ? args.projectId : undefined, "Montaje", args.assembledBy === "director" || args.assembledBy === "dub" ? args.assembledBy : undefined)), missingMedia: 0 };
        case "close-project":
            return { ok: true };
        case "delete-project":
            return { deletedCount: await deleteProjects([String(args.projectId || "")]) };
        case "delete-projects":
            return { deletedCount: await deleteProjects((Array.isArray(args.projectIds) ? args.projectIds : []).map(String)) };
        case "get-timeline": {
            const project = await resolveProject(args.projectId);
            return describeSnapshot(project, normalizeProject(project));
        }
        case "edit-timeline": {
            const project = await resolveProject(args.projectId);
            const ops = (Array.isArray(args.ops) ? args.ops : []).filter((op): op is Args => !!op && typeof op === "object");
            const { snapshot, results } = applyOps(normalizeProject(project), ops);
            const saved = await saveProject({ ...project, snapshot, thumb: null });
            return { ok: results.every((r) => r.ok), results, timeline: describeSnapshot(saved, snapshot) };
        }
        case "render-frames": {
            const project = await resolveProject(args.projectId);
            const snapshot = normalizeProject(project);
            const times = (Array.isArray(args.times) ? args.times : []).map(Number).filter((n) => Number.isFinite(n)).slice(0, 8);
            const maxSide = typeof args.maxSide === "number" ? args.maxSide : 768;
            const frames = [];
            for (const seconds of times) {
                try {
                    frames.push({ seconds, ...(await renderMontageFrame(project, snapshot, Math.max(0, Math.min(snapshot.duration - 0.01, seconds)), maxSide)) });
                } catch (error) {
                    frames.push({ seconds, error: error instanceof Error ? error.message : String(error) });
                }
            }
            return { frames };
        }
        case "project-thumbnail": {
            const project = await getProject(String(args.projectId || ""));
            return { thumb: project ? await projectThumb(project) : null };
        }
        case "export-to-folder": {
            const project = await resolveProject(args.projectId);
            return exportMontage(project.id);
        }
        case "engine-commands":
        case "engine-run":
        case "clip-detail":
            throw new Error(UNAVAILABLE);
        default:
            throw new Error("Unknown assembly command: " + cmd);
    }
}

/** API compatible with `DirectorTimelineApi` */
export const montageApi = {
    call: (cmd: string, args: Args = {}) => serial(() => handle(cmd, args)),
};
