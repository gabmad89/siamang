// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// 1.9.168 · Assembler store: IndexedDB “siamang-timeline” (the same one the previous editor used):
//  · projects (clave id): { id, name, createdAt, updatedAt, media[{key, fileName, type}], snapshot, … }
//  · media (clave key): { key, fileName, type, blob }
import { emptySnapshot, summarize } from "./model";
import type { MontageMedia, MontageProject, MontageSummary } from "./types";

const DB_NAME = "siamang-timeline";
const ACTIVE_KEY = "siamang-montage:active";

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(DB_NAME);
        request.onsuccess = () => {
            const db = request.result;
            if (db.objectStoreNames.contains("projects") && db.objectStoreNames.contains("media")) {
                db.onversionchange = () => {
                    db.close();
                    dbPromise = null;
                };
                return resolve(db);
            }
            // new database (install with no previous Timeline): create the stores
            const version = db.version + 1;
            db.close();
            const upgrade = indexedDB.open(DB_NAME, version);
            upgrade.onupgradeneeded = () => {
                const udb = upgrade.result;
                if (!udb.objectStoreNames.contains("projects")) udb.createObjectStore("projects", { keyPath: "id" });
                if (!udb.objectStoreNames.contains("media")) udb.createObjectStore("media", { keyPath: "key" });
            };
            upgrade.onsuccess = () => resolve(upgrade.result);
            upgrade.onerror = () => reject(upgrade.error);
        };
        request.onerror = () => reject(request.error);
    }).catch((error) => {
        dbPromise = null;
        throw error;
    });
    return dbPromise;
}

function run<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest | void): Promise<T> {
    return openDb().then(
        (db) =>
            new Promise<T>((resolve, reject) => {
                const tx = db.transaction(store, mode);
                const req = fn(tx.objectStore(store));
                let result: unknown;
                if (req) req.onsuccess = () => (result = req.result);
                tx.oncomplete = () => resolve(result as T);
                tx.onerror = () => reject(tx.error);
                tx.onabort = () => reject(tx.error);
            }),
    );
}

export const listProjects = () => run<MontageProject[]>("projects", "readonly", (s) => s.getAll()).then((list) => (list || []).sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""))));
export const getProject = (id: string) => run<MontageProject | undefined>("projects", "readonly", (s) => s.get(id));

export async function saveProject(project: MontageProject, options: { touch?: boolean } = {}): Promise<MontageProject> {
    const next = { ...project, updatedAt: options.touch === false ? project.updatedAt : new Date().toISOString() };
    if (next.snapshot) {
        next.width = next.snapshot.canvas.width;
        next.height = next.snapshot.canvas.height;
        next.snapshot = { ...next.snapshot, projectId: next.id, name: next.name };
    }
    await run("projects", "readwrite", (s) => s.put(next));
    notifyChanged(next.id);
    return next;
}

export async function createProject(name: string, aspect?: string): Promise<MontageProject> {
    const id = `tl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const now = new Date().toISOString();
    const project: MontageProject = { id, name: name.trim() || "Montaje", createdAt: now, updatedAt: now, media: [], snapshot: emptySnapshot(id, name, aspect) };
    await run("projects", "readwrite", (s) => s.put(project));
    setActiveProjectId(id);
    notifyChanged(id);
    return project;
}

export const putMedia = (record: MontageMedia & { blob: Blob }) => run("media", "readwrite", (s) => s.put(record));
export const getMedia = (key: string) => run<(MontageMedia & { blob?: Blob }) | undefined>("media", "readonly", (s) => s.get(key));

/** All file names in use (the name is shown in the edit: they are kept unique) */
export async function usedFileNames(): Promise<Set<string>> {
    const projects = await listProjects();
    return new Set(projects.flatMap((p) => (p.media || []).map((m) => m.fileName)));
}

/** Deletes projects and the media not used by any other */
export async function deleteProjects(ids: string[]): Promise<number> {
    const drop = new Set(ids);
    const all = await listProjects();
    const keep = new Set(all.filter((p) => !drop.has(p.id)).flatMap((p) => (p.media || []).map((m) => m.key)));
    let deleted = 0;
    for (const project of all.filter((p) => drop.has(p.id))) {
        await run("projects", "readwrite", (s) => s.delete(project.id));
        for (const m of project.media || []) if (!keep.has(m.key)) await run("media", "readwrite", (s) => s.delete(m.key)).catch(() => undefined);
        deleted += 1;
    }
    if (drop.has(getStoredActiveId() || "")) setActiveProjectId(null);
    for (const id of ids) notifyChanged(id);
    return deleted;
}

function getStoredActiveId(): string | null {
    try {
        return localStorage.getItem(ACTIVE_KEY);
    } catch {
        return null;
    }
}

export function setActiveProjectId(id: string | null) {
    try {
        if (id) localStorage.setItem(ACTIVE_KEY, id);
        else localStorage.removeItem(ACTIVE_KEY);
    } catch {
        /* no storage */
    }
}

/** Active project: the last opened one or, if it no longer exists, the most recently modified */
export async function getActiveProjectId(): Promise<string | null> {
    const stored = getStoredActiveId();
    const all = await listProjects();
    if (stored && all.some((p) => p.id === stored)) return stored;
    return all[0]?.id || null;
}

export function toSummary(project: MontageProject): MontageSummary {
    const info = summarize(project);
    return { id: project.id, name: project.name, createdAt: project.createdAt, updatedAt: project.updatedAt, media: (project.media || []).length, thumb: project.thumb ?? null, ...info };
}

export const MONTAGE_CHANGED_EVENT = "siamang:montage-changed";
export function notifyChanged(projectId: string) {
    try {
        window.dispatchEvent(new CustomEvent(MONTAGE_CHANGED_EVENT, { detail: { projectId } }));
    } catch {
        /* no window (tests) */
    }
}
