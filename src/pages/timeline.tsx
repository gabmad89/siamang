// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// 1.9.168 · Simple editor. Replaces the professional editor (WASM): one preview, the strip of shots in order
// (drag to reorder, transition between shots), the audio tracks, and a panel with just what's needed for the selected
// shot. The Director assembles here directly; from the canvas, "Add to edit" adds the shot to the active edit.
import { Button, Dropdown, InputNumber, Segmented, Select, Slider, Switch, Tooltip } from "antd";
import { ChevronDown, ChevronLeft, ChevronRight, Copy, Download, Film, FolderUp, LayoutGrid, Music, Pause, Play, Plus, Redo2, Scissors, SkipBack, Trash2, Undo2, Volume2, VolumeX, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";

import { type TimelineProjectInfo, TimelineProjectsDialog } from "@/components/timeline/timeline-projects-dialog";
import { exportMontage } from "@/lib/montage/export";
import { clipThumbnail, renderMontageFrame } from "@/lib/montage/media";
import { importInboxInto } from "@/lib/montage/api";
import {
    deleteElements,
    displayName,
    duplicateClip,
    findElement,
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
    summarize,
    trimElement,
    videoTrack,
    MIN_CLIP_SECONDS,
} from "@/lib/montage/model";
import { blobForElement } from "@/lib/montage/media";
import { dialogueRanges, drawRect, frameAt, gainAt, soundElements } from "@/lib/montage/render";
import { createProject, deleteProjects, getActiveProjectId, getProject, listProjects, MONTAGE_CHANGED_EVENT, saveProject, setActiveProjectId, toSummary } from "@/lib/montage/store";
import { MONTAGE_ASPECTS, type MontageElement, type MontageProject, type MontageSnapshot, type MontageTransitionType } from "@/lib/montage/types";
import { countTimelineInbox, enqueueTimelineMedia } from "@/lib/timeline-inbox";
import { cn } from "@/lib/utils";
import { isHostedWeb } from "@/lib/runtime";

/** Minimum width (px) for the editor: below it the "desktop only" notice is shown. */
export const DESKTOP_MIN_WIDTH = 1024;

/** true if the window is at least DESKTOP_MIN_WIDTH wide (updates on resize). */
export function useIsDesktop() {
    const query = `(min-width: ${DESKTOP_MIN_WIDTH}px)`;
    const [isDesktop, setIsDesktop] = useState(() => (typeof window === "undefined" ? true : window.matchMedia(query).matches));
    useEffect(() => {
        const media = window.matchMedia(query);
        const update = () => setIsDesktop(media.matches);
        update();
        media.addEventListener("change", update);
        return () => media.removeEventListener("change", update);
    }, [query]);
    return isDesktop;
}

type Note = { kind: "ok" | "error" | "info"; text: string; action?: { label: string; run: () => void } };

const TRANSITIONS: MontageTransitionType[] = ["cut", "dissolve", "fadeBlack", "fadeWhite"];
const fmt = (s: number) => {
    const v = Math.max(0, s || 0);
    return `${Math.floor(v / 60)}:${(v % 60).toFixed(1).padStart(4, "0")}`;
};
const round2 = (v: number) => Math.round(v * 100) / 100;

export default function TimelinePage() {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { search } = useLocation();
    const requestedId = useMemo(() => new URLSearchParams(search).get("project") || undefined, [search]);

    const [project, setProject] = useState<MontageProject | null>(null);
    const [snapshot, setSnapshot] = useState<MontageSnapshot | null>(null);
    const [projects, setProjects] = useState<TimelineProjectInfo[]>([]);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [managerOpen, setManagerOpen] = useState(false);
    const [note, setNote] = useState<Note | null>(null);
    const [pending, setPending] = useState(0);
    const [exporting, setExporting] = useState<number | null>(null);
    const [busy, setBusy] = useState(false);
    const [playing, setPlaying] = useState(false);
    const [time, setTime] = useState(0);
    const [loading, setLoading] = useState(true);
    const [dropActive, setDropActive] = useState(false);

    const history = useRef<{ past: MontageSnapshot[]; future: MontageSnapshot[] }>({ past: [], future: [] });
    const saveTimer = useRef<number | null>(null);
    const ownSave = useRef(0);
    const projectRef = useRef<MontageProject | null>(null);
    const snapshotRef = useRef<MontageSnapshot | null>(null);
    const timeRef = useRef(0);
    projectRef.current = project;
    snapshotRef.current = snapshot;

    // ── Cargar
    const refreshProjects = useCallback(async () => {
        const list = await listProjects().catch(() => [] as MontageProject[]);
        setProjects(list.map(toSummary));
        return list;
    }, []);

    const openProject = useCallback(async (id: string | null) => {
        setLoading(true);
        try {
            const target = id ? await getProject(id) : undefined;
            if (!target) {
                setProject(null);
                setSnapshot(null);
                return;
            }
            setActiveProjectId(target.id);
            setProject(target);
            setSnapshot(normalizeProject(target));
            setSelectedId(null);
            setPlaying(false);
            timeRef.current = 0;
            setTime(0);
            history.current = { past: [], future: [] };
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void (async () => {
            await refreshProjects();
            const id = requestedId || (await getActiveProjectId());
            await openProject(id);
            const fresh = id ? await getProject(id) : undefined;
            if (fresh?.assembledBy && fresh.assembledAt && Date.now() - fresh.assembledAt < 15 * 60 * 1000) {
                const clips = summarize(fresh).clips;
                setNote({ kind: "ok", text: t(fresh.assembledBy === "dub" ? "montage.assembledByDub" : "montage.assembledByDirector", { count: clips }) });
            }
        })();
    }, [requestedId, openProject, refreshProjects, t]);

    // Pending tray (sent from the canvas with no montage open)
    useEffect(() => {
        let alive = true;
        const tick = () => void countTimelineInbox().then((n) => alive && setPending(n)).catch(() => undefined);
        tick();
        const id = window.setInterval(tick, 2500);
        return () => {
            alive = false;
            window.clearInterval(id);
        };
    }, []);

    // Changes made by the Director (or another tab) in the open montage
    useEffect(() => {
        const onChange = (event: Event) => {
            const changed = (event as CustomEvent<{ projectId?: string }>).detail?.projectId;
            void refreshProjects();
            if (!changed || changed !== projectRef.current?.id) return;
            if (Date.now() - ownSave.current < 800) return;
            void getProject(changed).then((fresh) => {
                if (!fresh) return;
                setProject(fresh);
                setSnapshot(normalizeProject(fresh));
            });
        };
        window.addEventListener(MONTAGE_CHANGED_EVENT, onChange);
        return () => window.removeEventListener(MONTAGE_CHANGED_EVENT, onChange);
    }, [refreshProjects]);

    // ── Edit (with undo and autosave)
    const persist = useCallback((next: MontageSnapshot, nextProject?: MontageProject) => {
        if (saveTimer.current) window.clearTimeout(saveTimer.current);
        saveTimer.current = window.setTimeout(() => {
            const base = nextProject || projectRef.current;
            if (!base) return;
            ownSave.current = Date.now();
            void saveProject({ ...base, snapshot: next, thumb: null }).then((saved) => {
                ownSave.current = Date.now();
                setProject(saved);
            });
        }, 400);
    }, []);

    const edit = useCallback(
        (fn: (s: MontageSnapshot) => MontageSnapshot) => {
            const current = snapshotRef.current;
            if (!current) return;
            let next: MontageSnapshot;
            try {
                next = fn(current);
            } catch (error) {
                setNote({ kind: "error", text: error instanceof Error ? error.message : String(error) });
                return;
            }
            if (next === current) return;
            history.current.past.push(current);
            if (history.current.past.length > 60) history.current.past.shift();
            history.current.future = [];
            setSnapshot(next);
            persist(next);
        },
        [persist],
    );

    const undo = useCallback(() => {
        const prev = history.current.past.pop();
        if (!prev || !snapshotRef.current) return;
        history.current.future.push(snapshotRef.current);
        setSnapshot(prev);
        persist(prev);
    }, [persist]);
    const redo = useCallback(() => {
        const next = history.current.future.pop();
        if (!next || !snapshotRef.current) return;
        history.current.past.push(snapshotRef.current);
        setSnapshot(next);
        persist(next);
    }, [persist]);

    // ── Proyectos
    const newProject = useCallback(async () => {
        const created = await createProject(t("montage.newName", { n: projects.length + 1 }));
        await refreshProjects();
        await openProject(created.id);
        navigate("/timeline", { replace: true });
    }, [navigate, openProject, projects.length, refreshProjects, t]);

    const importPending = useCallback(async () => {
        setBusy(true);
        try {
            const result = await importInboxInto(projectRef.current?.id, t("montage.newName", { n: projects.length + 1 }));
            await openProject(result.projectId);
            setNote({ kind: "ok", text: t("montage.imported", { count: result.imported }) });
            setPending(0);
        } catch (error) {
            setNote({ kind: "error", text: error instanceof Error ? error.message : String(error) });
        } finally {
            setBusy(false);
        }
    }, [openProject, projects.length, t]);

    const onDropFiles = useCallback(
        async (files: FileList | null) => {
            setDropActive(false);
            const list = Array.from(files || []).filter((f) => /^(video|image|audio)\//.test(f.type));
            if (!list.length) return;
            for (const file of list) await enqueueTimelineMedia({ name: file.name, type: file.type, blob: file });
            await importPending();
        },
        [importPending],
    );

    // Add files with the picker (on mobile you can't drag files)
    const fileInputRef = useRef<HTMLInputElement>(null);
    const pickFiles = useCallback(() => fileInputRef.current?.click(), []);

    const exportMp4 = useCallback(async () => {
        const current = projectRef.current;
        if (!current || exporting !== null) return;
        if (saveTimer.current) {
            window.clearTimeout(saveTimer.current);
            saveTimer.current = null;
            ownSave.current = Date.now();
            await saveProject({ ...current, snapshot: snapshotRef.current || current.snapshot });
        }
        setPlaying(false);
        setExporting(0);
        try {
            const result = await exportMontage(current.id, (p) => setExporting(p.stage === "audio" ? p.ratio * 0.1 : p.stage === "video" ? 0.1 + p.ratio * 0.88 : 1));
            setNote({ kind: "ok", text: result.path ? t("timeline.exported", { path: result.path }) : t("timeline.exportedNoPath") });
        } catch (error) {
            setNote({ kind: "error", text: `${t("montage.exportFailed")}: ${error instanceof Error ? error.message : String(error)}` });
        } finally {
            setExporting(null);
        }
    }, [exporting, t]);

    // ── Playback
    const duration = snapshot?.duration || 0;
    const seek = useCallback(
        (v: number) => {
            const clamped = Math.max(0, Math.min(duration, v));
            timeRef.current = clamped;
            setTime(clamped);
        },
        [duration],
    );

    // Atajos: espacio, suprimir, deshacer/rehacer
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            const target = e.target as HTMLElement | null;
            if (target && (target.closest("input, textarea, [contenteditable=true], .ant-select") || target.isContentEditable)) return;
            if (e.code === "Space") {
                e.preventDefault();
                setPlaying((p) => !p);
            } else if ((e.key === "Delete" || e.key === "Backspace") && selectedId) {
                e.preventDefault();
                edit((s) => deleteElements(s, [selectedId]));
                setSelectedId(null);
            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
                e.preventDefault();
                if (e.shiftKey) redo();
                else undo();
            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
                e.preventDefault();
                redo();
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [edit, redo, selectedId, undo]);

    const clips = snapshot ? videoTrack(snapshot).elements : [];
    const audioTracks = snapshot ? snapshot.tracks.filter((tr) => tr.type === "audio" && tr.elements.length) : [];
    const selected = snapshot && selectedId ? findElement(snapshot, selectedId) : null;
    const chip =
        "inline-flex h-7 min-w-0 items-center gap-1.5 rounded-md border border-stone-300/80 bg-transparent px-2 text-xs font-medium text-stone-800 transition hover:border-stone-400 hover:bg-stone-900/5 disabled:cursor-not-allowed disabled:text-stone-400 dark:border-white/15 dark:text-stone-200 dark:hover:border-white/30 dark:hover:bg-white/5";
    const icon =
        "inline-flex size-7 shrink-0 items-center justify-center rounded-md border border-stone-300/80 text-stone-700 transition hover:border-stone-400 hover:bg-stone-900/5 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/15 dark:text-stone-300 dark:hover:bg-white/5";
    const brand =
        "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md bg-[var(--brand)] px-3 text-xs font-semibold text-[color:var(--brand-foreground)] shadow-sm transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50";

    return (
        <div
            className="relative flex h-full min-h-0 flex-col bg-background"
            onDragOver={(e) => {
                if (Array.from(e.dataTransfer.types).includes("Files")) {
                    e.preventDefault();
                    setDropActive(true);
                }
            }}
            onDragLeave={(e) => {
                if (e.currentTarget === e.target) setDropActive(false);
            }}
            onDrop={(e) => {
                if (!e.dataTransfer.files?.length) return;
                e.preventDefault();
                void onDropFiles(e.dataTransfer.files);
            }}
        >
            {/* Barra: montaje · nuevo · deshacer/rehacer · formato · exportar */}
            <div className="hide-scrollbar flex h-11 shrink-0 items-center gap-1.5 overflow-x-auto border-b border-border px-3 [&>*]:shrink-0">
                <Film className="size-4 text-[var(--brand)]" aria-hidden />
                <span className="mr-1 hidden text-sm font-semibold sm:inline">{t("montage.title")}</span>
                <button
                    type="button"
                    className={chip}
                    onClick={() => {
                        setManagerOpen(true);
                        void refreshProjects();
                    }}
                    title={t("timeline.manager.buttonHint")}
                >
                    <LayoutGrid className="size-3.5 shrink-0 opacity-70" />
                    <span className="max-w-[120px] truncate sm:max-w-[260px]">{project?.name || t("montage.noProject")}</span>
                    {projects.length > 1 ? <span className="shrink-0 rounded-full bg-stone-900/10 px-1.5 text-[10px] font-semibold dark:bg-white/10">{projects.length}</span> : null}
                    <ChevronDown className="size-3.5 shrink-0 opacity-60" />
                </button>
                <button type="button" className={icon} onClick={() => void newProject()} title={t("timeline.newProject")} aria-label={t("timeline.newProject")}>
                    <Plus className="size-4" />
                </button>
                <button type="button" className={icon} onClick={pickFiles} title={t("mobile.timeline.addFiles")} aria-label={t("mobile.timeline.addFiles")}>
                    <FolderUp className="size-3.5" />
                </button>
                <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept="video/*,image/*,audio/*"
                    className="hidden"
                    onChange={(e) => {
                        void onDropFiles(e.target.files);
                        e.target.value = "";
                    }}
                />
                <span className="mx-1 h-5 w-px bg-border" />
                <button type="button" className={icon} disabled={!history.current.past.length} onClick={undo} title={t("montage.undo")} aria-label={t("montage.undo")}>
                    <Undo2 className="size-3.5" />
                </button>
                <button type="button" className={icon} disabled={!history.current.future.length} onClick={redo} title={t("montage.redo")} aria-label={t("montage.redo")}>
                    <Redo2 className="size-3.5" />
                </button>
                <div className="!shrink flex-1" />
                {snapshot ? (
                    <>
                        <Select
                            size="small"
                            className="w-[92px]"
                            value={snapshot.canvas.aspect}
                            onChange={(v) => edit((s) => setAspect(s, v))}
                            options={Object.keys(MONTAGE_ASPECTS).map((a) => ({ value: a, label: a }))}
                            aria-label={t("montage.aspect")}
                        />
                        <Tooltip title={t("montage.fitHint")}>
                            <Segmented
                                size="small"
                                value={snapshot.fit || "contain"}
                                onChange={(v) => edit((s) => setFit(s, v as "contain" | "cover"))}
                                options={[
                                    { value: "contain", label: t("montage.fitContain") },
                                    { value: "cover", label: t("montage.fitCover") },
                                ]}
                            />
                        </Tooltip>
                    </>
                ) : null}
                <button type="button" className={brand} disabled={!snapshot || !duration || exporting !== null} onClick={() => void exportMp4()} title={t("timeline.exportHint")}>
                    <Download className="size-3.5" />
                    <span>{exporting !== null ? `${t("timeline.exporting")} ${Math.round(exporting * 100)} %` : t("timeline.exportShort")}</span>
                </button>
            </div>

            {/* Avisos */}
            {pending > 0 ? (
                <div className="flex shrink-0 items-center justify-center gap-2 border-b border-sky-200 bg-sky-50 px-3 py-1.5 text-xs text-sky-900 dark:border-sky-900 dark:bg-sky-950/60 dark:text-sky-100" role="status">
                    <span>{t("montage.pending", { count: pending })}</span>
                    <Button size="small" type="primary" loading={busy} onClick={() => void importPending()}>
                        {t("montage.addPending", { name: project?.name || t("montage.newName", { n: projects.length + 1 }) })}
                    </Button>
                </div>
            ) : null}
            {note ? (
                <div
                    role="status"
                    className={cn(
                        "flex shrink-0 items-center justify-center gap-2 border-b px-3 py-1.5 text-xs font-medium",
                        note.kind === "ok" && "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-100",
                        note.kind === "error" && "border-red-200 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/60 dark:text-red-100",
                        note.kind === "info" && "border-border bg-muted text-foreground",
                    )}
                >
                    <span className="min-w-0 truncate" title={note.text}>
                        {note.text}
                    </span>
                    <button type="button" className="shrink-0 opacity-60 hover:opacity-100" onClick={() => setNote(null)} aria-label={t("common.close", { defaultValue: "Cerrar" })}>
                        <X className="size-3.5" />
                    </button>
                </div>
            ) : null}

            {!loading && (!snapshot || (!clips.length && !audioTracks.length)) ? (
                <EmptyState hasProject={!!snapshot} onNew={() => void newProject()} onCanvas={() => navigate("/")} onPickFiles={pickFiles} t={t} />
            ) : snapshot && project ? (
                <div className="flex min-h-0 flex-1 flex-col max-md:overflow-y-auto">
                    <div className="flex min-h-0 flex-col max-md:flex-none md:flex-1 md:flex-row">
                        <Preview project={project} snapshot={snapshot} playing={playing} setPlaying={setPlaying} timeRef={timeRef} time={time} setTime={setTime} seek={seek} t={t} />
                        <Inspector
                            snapshot={snapshot}
                            selected={selected}
                            time={time}
                            edit={edit}
                            onDeselect={() => setSelectedId(null)}
                            t={t}
                        />
                    </div>
                    <Strip project={project} snapshot={snapshot} selectedId={selectedId} onSelect={setSelectedId} time={time} seek={seek} edit={edit} t={t} />
                </div>
            ) : (
                <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">{t("timeline.loading")}</div>
            )}

            {dropActive ? (
                <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center border-2 border-dashed border-[var(--brand)] bg-background/70 text-sm font-semibold">{t("montage.dropHere")}</div>
            ) : null}

            <TimelineProjectsDialog
                open={managerOpen}
                projects={projects}
                activeProjectId={project?.id || null}
                busy={busy}
                onClose={() => setManagerOpen(false)}
                onOpenProject={(id) => {
                    setManagerOpen(false);
                    void openProject(id);
                    navigate("/timeline", { replace: true });
                }}
                onDeleteProjects={async (ids) => {
                    await deleteProjects(ids);
                    const list = await refreshProjects();
                    if (project && ids.includes(project.id)) await openProject(list.find((p) => !ids.includes(p.id))?.id || null);
                    setNote({ kind: "ok", text: t("timeline.manager.deleted", { count: ids.length }) });
                }}
                onRenameProject={async (id, name) => {
                    const target = await getProject(id);
                    if (!target) return;
                    const saved = await saveProject({ ...target, name });
                    if (project?.id === id) setProject(saved);
                    await refreshProjects();
                }}
                onCreateProject={() => {
                    setManagerOpen(false);
                    void newProject();
                }}
                loadThumbnail={async (id) => {
                    const target = await getProject(id);
                    if (!target) return null;
                    if (target.thumb) return target.thumb;
                    const snap = normalizeProject(target);
                    if (!(snap.duration > 0)) return null;
                    const frame = await renderMontageFrame(target, snap, Math.min(0.5, snap.duration / 2), 320).catch(() => null);
                    if (!frame) return null;
                    await saveProject({ ...target, thumb: frame.dataUrl }, { touch: false });
                    return frame.dataUrl;
                }}
            />
        </div>
    );
}

type T = (key: string, options?: Record<string, unknown>) => string;

function EmptyState({ hasProject, onNew, onCanvas, onPickFiles, t }: { hasProject: boolean; onNew: () => void; onCanvas: () => void; onPickFiles: () => void; t: T }) {
    // Web (mobile) version: no dragging and no Exports folder → its own texts
    const steps = [t("montage.help.step1"), t(isHostedWeb ? "mobile.timeline.step2" : "montage.help.step2"), t(isHostedWeb ? "mobile.timeline.step3" : "montage.help.step3")];
    return (
        <div className="flex flex-1 items-center justify-center p-6">
            <div className="w-full max-w-lg rounded-xl border border-border p-6 text-center">
                <Film className="mx-auto mb-2 size-8 text-[var(--brand)]" aria-hidden />
                <h2 className="text-base font-semibold">{t(hasProject ? "montage.emptyTitle" : "montage.noProjectTitle")}</h2>
                <ol className="mx-auto mt-4 max-w-sm space-y-2 text-left text-sm">
                    {steps.map((s, i) => (
                        <li key={i} className="flex gap-2">
                            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[var(--brand)] text-[11px] font-semibold text-[color:var(--brand-foreground)]">{i + 1}</span>
                            <span className="text-muted-foreground">{s}</span>
                        </li>
                    ))}
                </ol>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                    <Button type="primary" onClick={onCanvas}>
                        {t("montage.goCanvas")}
                    </Button>
                    {!hasProject ? <Button onClick={onNew}>{t("timeline.newProject")}</Button> : null}
                    <Button icon={<FolderUp className="size-4" />} onClick={onPickFiles}>
                        {t("mobile.timeline.addFiles")}
                    </Button>
                </div>
                <p className="mt-3 text-xs text-muted-foreground">{t(isHostedWeb ? "mobile.timeline.dropHint" : "montage.dropHint")}</p>
            </div>
        </div>
    );
}

// ── Preview: composes on a canvas the same thing it exports (frameAt) and mixes the sound with gainAt
type MediaEl = HTMLVideoElement | HTMLAudioElement | HTMLImageElement;

function Preview({
    project,
    snapshot,
    playing,
    setPlaying,
    timeRef,
    time,
    setTime,
    seek,
    t,
}: {
    project: MontageProject;
    snapshot: MontageSnapshot;
    playing: boolean;
    setPlaying: (v: boolean | ((p: boolean) => boolean)) => void;
    timeRef: React.MutableRefObject<number>;
    time: number;
    setTime: (v: number) => void;
    seek: (v: number) => void;
    t: T;
}) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const media = useRef(new Map<string, { el: MediaEl; url: string; key: string }>());
    const snapRef = useRef(snapshot);
    snapRef.current = snapshot;
    const playingRef = useRef(playing);
    playingRef.current = playing;

    // media element for each shot/audio (created when needed)
    const ensure = useCallback(
        (el: MontageElement): MediaEl | null => {
            const key = `${el.mediaKey || el.name}`;
            const existing = media.current.get(el.id);
            if (existing && existing.key === key) return existing.el;
            if (existing) {
                URL.revokeObjectURL(existing.url);
                media.current.delete(el.id);
            }
            const slot = { el: null as MediaEl | null, url: "", key };
            const created: MediaEl = el.type === "image" ? new Image() : el.type === "audio" ? new Audio() : document.createElement("video");
            if (created instanceof HTMLMediaElement) {
                created.preload = "auto";
                created.muted = false;
                if (created instanceof HTMLVideoElement) created.playsInline = true;
            }
            slot.el = created;
            media.current.set(el.id, slot as { el: MediaEl; url: string; key: string });
            void blobForElement(project, el).then((blob) => {
                if (!blob || media.current.get(el.id)?.el !== created) return;
                slot.url = URL.createObjectURL(blob);
                created.src = slot.url;
            });
            return created;
        },
        [project],
    );

    useEffect(() => {
        const map = media.current;
        return () => {
            for (const m of map.values()) {
                if (m.el instanceof HTMLMediaElement) m.el.pause();
                if (m.url) URL.revokeObjectURL(m.url);
            }
            map.clear();
        };
    }, [project.id]);

    // draw loop and sync
    useEffect(() => {
        let raf = 0;
        let last = performance.now();
        let lastUi = 0;
        const loop = (now: number) => {
            const snap = snapRef.current;
            const dt = (now - last) / 1000;
            last = now;
            if (playingRef.current) {
                timeRef.current += dt;
                if (timeRef.current >= snap.duration) {
                    timeRef.current = snap.duration;
                    setPlaying(false);
                }
            }
            const tNow = timeRef.current;
            if (now - lastUi > 80) {
                lastUi = now;
                setTime(tNow);
            }
            const canvas = canvasRef.current;
            const ctx = canvas?.getContext("2d");
            const frame = frameAt(snap, tNow);
            const visible = new Set(frame.layers.map((l) => l.el.id));
            const dialogue = dialogueRanges(snap);
            const sounding = new Map(soundElements(snap).map((el) => [el.id, el]));
            // sonido
            for (const [id, el] of sounding) {
                const g = playingRef.current ? gainAt(snap, el, tNow, dialogue) : 0;
                const active = tNow >= el.start && tNow < el.end;
                if (!active && !visible.has(id)) {
                    const m = media.current.get(id)?.el;
                    if (m instanceof HTMLMediaElement && !m.paused) m.pause();
                    continue;
                }
                const m = ensure(el);
                if (!(m instanceof HTMLMediaElement)) continue;
                m.volume = Math.max(0, Math.min(1, g));
                const target = (el.in || 0) + (tNow - el.start);
                if (playingRef.current && active) {
                    if (Math.abs(m.currentTime - target) > 0.3) m.currentTime = Math.max(0, target);
                    if (m.paused) void m.play().catch(() => undefined);
                } else if (!m.paused) m.pause();
            }
            // image
            if (canvas && ctx) {
                const W = canvas.width;
                const H = canvas.height;
                ctx.globalAlpha = 1;
                ctx.fillStyle = "#000";
                ctx.fillRect(0, 0, W, H);
                for (const layer of frame.layers) {
                    const m = ensure(layer.el);
                    if (!m) continue;
                    if (m instanceof HTMLVideoElement) {
                        const isSound = sounding.has(layer.el.id);
                        m.muted = !isSound;
                        if (playingRef.current) {
                            if (Math.abs(m.currentTime - layer.srcTime) > 0.3) m.currentTime = layer.srcTime;
                            if (m.paused) void m.play().catch(() => undefined);
                        } else {
                            if (!m.paused) m.pause();
                            if (Math.abs(m.currentTime - layer.srcTime) > 0.04 && !m.seeking) m.currentTime = layer.srcTime;
                        }
                        if (m.readyState < 2 || !m.videoWidth) continue;
                        const r = drawRect(m.videoWidth, m.videoHeight, W, H, snap.fit || "contain", layer.scale);
                        ctx.globalAlpha = layer.alpha;
                        ctx.drawImage(m, r.x, r.y, r.w, r.h);
                    } else if (m instanceof HTMLImageElement) {
                        if (!m.complete || !m.naturalWidth) continue;
                        const r = drawRect(m.naturalWidth, m.naturalHeight, W, H, snap.fit || "contain", layer.scale);
                        ctx.globalAlpha = layer.alpha;
                        ctx.drawImage(m, r.x, r.y, r.w, r.h);
                    }
                }
                ctx.globalAlpha = 1;
                if (frame.black > 0) {
                    ctx.fillStyle = `rgba(0,0,0,${frame.black})`;
                    ctx.fillRect(0, 0, W, H);
                }
                if (frame.white > 0) {
                    ctx.fillStyle = `rgba(255,255,255,${frame.white})`;
                    ctx.fillRect(0, 0, W, H);
                }
            }
            // pause videos that are no longer visible or audible
            for (const [id, m] of media.current) if (!visible.has(id) && !sounding.has(id) && m.el instanceof HTMLMediaElement && !m.el.paused) m.el.pause();
            raf = requestAnimationFrame(loop);
        };
        raf = requestAnimationFrame(loop);
        return () => cancelAnimationFrame(raf);
    }, [ensure, setPlaying, setTime, timeRef]);

    const { width, height } = snapshot.canvas;
    const k = Math.min(1, 960 / Math.max(width, height));
    return (
        <div className="flex min-w-0 flex-1 flex-col items-center justify-center gap-2 bg-stone-100 p-3 max-md:min-h-[44dvh] dark:bg-stone-950">
            <div className="flex min-h-0 w-full flex-1 items-center justify-center">
                <canvas
                    ref={canvasRef}
                    width={Math.round(width * k)}
                    height={Math.round(height * k)}
                    className="max-h-full max-w-full cursor-pointer rounded-md bg-black shadow"
                    style={{ aspectRatio: `${width} / ${height}` }}
                    onClick={() => setPlaying((p) => !p)}
                />
            </div>
            <div className="flex w-full max-w-3xl items-center gap-2">
                <button type="button" className="inline-flex size-8 items-center justify-center rounded-full hover:bg-stone-900/5 dark:hover:bg-white/10" onClick={() => seek(0)} aria-label={t("montage.toStart")}>
                    <SkipBack className="size-4" />
                </button>
                <button
                    type="button"
                    className="inline-flex size-9 items-center justify-center rounded-full bg-[var(--brand)] text-[color:var(--brand-foreground)]"
                    onClick={() => {
                        if (!playing && timeRef.current >= snapshot.duration - 0.05) seek(0);
                        setPlaying((p) => !p);
                    }}
                    aria-label={playing ? t("montage.pause") : t("montage.play")}
                >
                    {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
                </button>
                <span className="w-24 shrink-0 whitespace-nowrap text-center font-mono text-[11px] tabular-nums text-muted-foreground sm:w-28 sm:text-xs">
                    {fmt(time)} / {fmt(snapshot.duration)}
                </span>
                <Slider className="!m-0 flex-1" min={0} max={Math.max(0.01, snapshot.duration)} step={0.04} value={time} tooltip={{ formatter: (v) => fmt(v || 0) }} onChange={(v) => seek(v as number)} />
            </div>
        </div>
    );
}

// ── Tira de planos (orden + transiciones) y pistas de sonido
function Strip({
    project,
    snapshot,
    selectedId,
    onSelect,
    time,
    seek,
    edit,
    t,
}: {
    project: MontageProject;
    snapshot: MontageSnapshot;
    selectedId: string | null;
    onSelect: (id: string | null) => void;
    time: number;
    seek: (v: number) => void;
    edit: (fn: (s: MontageSnapshot) => MontageSnapshot) => void;
    t: T;
}) {
    const clips = videoTrack(snapshot).elements;
    const audio = snapshot.tracks.filter((tr) => tr.type === "audio" && tr.elements.length);
    const [dragId, setDragId] = useState<string | null>(null);
    const [overIndex, setOverIndex] = useState<number | null>(null);
    const duration = Math.max(0.01, snapshot.duration);
    const pct = (s: number) => `${(Math.max(0, Math.min(duration, s)) / duration) * 100}%`;

    return (
        <div className="shrink-0 border-t border-border bg-background max-md:sticky max-md:bottom-0 max-md:z-10" style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}>
            <div className="flex items-center justify-between px-3 pt-2 text-[11px] text-muted-foreground">
                <span className="font-medium">{t("montage.stripTitle", { count: clips.length })}</span>
                <span className="hidden md:inline">{t("montage.stripHint")}</span>
            </div>
            <div className="flex items-stretch gap-0 overflow-x-auto px-3 py-2" onDragEnd={() => (setDragId(null), setOverIndex(null))}>
                {clips.map((clip, i) => (
                    <div key={clip.id} className="flex shrink-0 items-stretch">
                        {i > 0 ? <TransitionChip clip={clip} onChange={(type) => edit((s) => setTransition(s, clip.id, type))} t={t} /> : null}
                        <div
                            draggable
                            onDragStart={(e) => {
                                setDragId(clip.id);
                                e.dataTransfer.effectAllowed = "move";
                                e.dataTransfer.setData("text/x-montage-clip", clip.id);
                            }}
                            onDragOver={(e) => {
                                if (!dragId) return;
                                e.preventDefault();
                                setOverIndex(i);
                            }}
                            onDrop={(e) => {
                                if (!dragId) return;
                                e.preventDefault();
                                e.stopPropagation();
                                edit((s) => reorderClip(s, dragId, i));
                                setDragId(null);
                                setOverIndex(null);
                            }}
                            onClick={() => {
                                onSelect(clip.id);
                                seek(clip.start + 0.01);
                            }}
                            className={cn(
                                "relative w-[124px] cursor-grab overflow-hidden rounded-md border-2 bg-stone-900 text-left active:cursor-grabbing",
                                selectedId === clip.id ? "border-[var(--brand)]" : "border-transparent hover:border-stone-400",
                                dragId === clip.id && "opacity-40",
                                overIndex === i && dragId && dragId !== clip.id && "ring-2 ring-sky-400",
                            )}
                            title={displayName(clip)}
                        >
                            <ClipThumb project={project} clip={clip} />
                            <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-gradient-to-t from-black/80 to-transparent px-1.5 pb-1 pt-3 text-[10px] text-white">
                                <span className="truncate font-medium">
                                    {i + 1}. {displayName(clip)}
                                </span>
                                <span className="shrink-0 tabular-nums opacity-80">{clip.duration.toFixed(1)}s</span>
                            </div>
                            {clip.type === "video" && clip.muted ? <VolumeX className="absolute right-1 top-1 size-3 text-white/80" /> : null}
                            {/* Move the selected clip (dragging isn't possible on phones) */}
                            {selectedId === clip.id && clips.length > 1 ? (
                                <div className="absolute inset-x-1 top-1 flex justify-between md:hidden">
                                    <button
                                        type="button"
                                        disabled={i === 0}
                                        className="grid size-7 place-items-center rounded-full bg-black/60 text-white disabled:opacity-30"
                                        aria-label={t("mobile.moveClipLeft")}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            edit((s) => reorderClip(s, clip.id, i - 1));
                                        }}
                                    >
                                        <ChevronLeft className="size-4" />
                                    </button>
                                    <button
                                        type="button"
                                        disabled={i === clips.length - 1}
                                        className="grid size-7 place-items-center rounded-full bg-black/60 text-white disabled:opacity-30"
                                        aria-label={t("mobile.moveClipRight")}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            edit((s) => reorderClip(s, clip.id, i + 1));
                                        }}
                                    >
                                        <ChevronRight className="size-4" />
                                    </button>
                                </div>
                            ) : null}
                            {time >= clip.start && time < clip.end ? <span className="absolute left-0 top-0 h-0.5 bg-[var(--brand)]" style={{ width: `${((time - clip.start) / clip.duration) * 100}%` }} /> : null}
                        </div>
                    </div>
                ))}
            </div>
            {audio.length ? (
                <div className="space-y-1 px-3 pb-2">
                    {audio.map((track) => (
                        <div key={track.id} className="flex items-center gap-2">
                            <span className="flex w-20 shrink-0 items-center gap-1 truncate text-[10px] text-muted-foreground">
                                <Music className="size-3" /> {track.name}
                            </span>
                            <div className="relative h-5 flex-1 rounded bg-muted">
                                {track.elements.map((el) => (
                                    <button
                                        key={el.id}
                                        type="button"
                                        onClick={() => onSelect(el.id)}
                                        className={cn(
                                            "absolute top-0 h-5 truncate rounded px-1 text-left text-[10px] leading-5 text-white",
                                            el.muted ? "bg-stone-400" : track.name === "Music" ? "bg-violet-500/80" : track.name === "Dialogue" ? "bg-sky-600/80" : "bg-emerald-600/80",
                                            selectedId === el.id && "ring-2 ring-[var(--brand)]",
                                        )}
                                        style={{ left: pct(el.start), width: `calc(${pct(el.end)} - ${pct(el.start)})` }}
                                        title={`${displayName(el)} · ${fmt(el.start)}–${fmt(el.end)}`}
                                    >
                                        {displayName(el)}
                                    </button>
                                ))}
                                <span className="pointer-events-none absolute inset-y-0 w-px bg-[var(--brand)]" style={{ left: pct(time) }} />
                            </div>
                        </div>
                    ))}
                </div>
            ) : null}
        </div>
    );
}

function ClipThumb({ project, clip }: { project: MontageProject; clip: MontageElement }) {
    const [src, setSrc] = useState<string | null>(null);
    useEffect(() => {
        let alive = true;
        void clipThumbnail(project, clip).then((url) => alive && setSrc(url));
        return () => {
            alive = false;
        };
    }, [project, clip.mediaKey, clip.name, clip.in]); // eslint-disable-line react-hooks/exhaustive-deps
    return <div className="aspect-video w-full bg-stone-800 bg-cover bg-center" style={src ? { backgroundImage: `url(${src})` } : undefined} />;
}

const TRANSITION_GLYPH: Record<MontageTransitionType, string> = { cut: "|", dissolve: "⨯", fadeBlack: "◐", fadeWhite: "○" };

function TransitionChip({ clip, onChange, t }: { clip: MontageElement; onChange: (type: MontageTransitionType) => void; t: T }) {
    const type = clip.transitionIn?.type || "cut";
    return (
        <Dropdown
            trigger={["click"]}
            menu={{ selectable: true, selectedKeys: [type], items: TRANSITIONS.map((v) => ({ key: v, label: `${TRANSITION_GLYPH[v]}  ${t(`montage.transition.${v}`)}` })), onClick: ({ key }) => onChange(key as MontageTransitionType) }}
        >
            <Tooltip title={`${t("montage.transitionLabel")}: ${t(`montage.transition.${type}`)}`}>
                <button
                    type="button"
                    className={cn("mx-1 inline-flex size-6 shrink-0 items-center justify-center self-center rounded-full border text-xs transition hover:scale-110", type === "cut" ? "border-border text-muted-foreground" : "border-[var(--brand)] bg-[var(--brand)]/10 text-[var(--brand)]")}
                    aria-label={t("montage.transitionLabel")}
                >
                    {TRANSITION_GLYPH[type]}
                </button>
            </Tooltip>
        </Dropdown>
    );
}

// ── Side panel: just what's needed for the selection (or the edit if nothing is selected)
function Inspector({
    snapshot,
    selected,
    time,
    edit,
    onDeselect,
    t,
}: {
    snapshot: MontageSnapshot;
    selected: ReturnType<typeof findElement>;
    time: number;
    edit: (fn: (s: MontageSnapshot) => MontageSnapshot) => void;
    onDeselect: () => void;
    t: T;
}) {
    const row = "flex items-center justify-between gap-2 text-xs";
    const label = "text-muted-foreground";
    // Mobile: the panel goes below the preview, full width
    const box = "w-full shrink-0 space-y-3 border-t border-border p-3 md:w-72 md:overflow-y-auto md:border-l md:border-t-0";

    if (!selected) {
        const ending = snapshot.ending?.type || "cut";
        return (
            <aside className={box}>
                <h3 className="text-sm font-semibold">{t("montage.projectPanel")}</h3>
                <div className={row}>
                    <span className={label}>{t("montage.ending")}</span>
                    <Select
                        size="small"
                        className="w-36"
                        value={ending}
                        onChange={(v) => edit((s) => setEnding(s, v, v === "cut" ? 0 : snapshot.ending?.seconds || 1))}
                        options={TRANSITIONS.filter((v) => v !== "dissolve").map((v) => ({ value: v, label: t(v === "cut" ? "montage.endingNone" : `montage.transition.${v}`) }))}
                    />
                </div>
                <div className="rounded-lg bg-muted p-3 text-xs leading-relaxed text-muted-foreground">
                    <p className="mb-1.5 font-medium text-foreground">{t("montage.help.title")}</p>
                    <ol className="list-decimal space-y-1 pl-4">
                        <li>{t("montage.help.step1")}</li>
                        <li>{t("montage.help.step2")}</li>
                        <li>{t("montage.help.step3")}</li>
                    </ol>
                    <p className="mt-2">{t("montage.help.keys")}</p>
                </div>
            </aside>
        );
    }

    const el = selected.element;
    const isClip = selected.track.type === "video";
    const header = (
        <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{isClip ? t("montage.clip", { n: selected.index + 1 }) : selected.track.name}</p>
                <h3 className="truncate text-sm font-semibold" title={displayName(el)}>
                    {displayName(el)}
                </h3>
            </div>
            <button type="button" className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted" onClick={onDeselect} aria-label={t("montage.deselect")}>
                <X className="size-3.5" />
            </button>
        </div>
    );
    const volume = (
        <div className="space-y-1">
            <div className={row}>
                <span className={cn(label, "flex items-center gap-1")}>{el.muted ? <VolumeX className="size-3.5" /> : <Volume2 className="size-3.5" />} {t(isClip ? "montage.clipSound" : "montage.sound")}</span>
                <Switch size="small" checked={!el.muted} onChange={(on) => edit((s) => setAudioProps(s, el.id, { muted: !on }))} />
            </div>
            {!el.muted ? (
                <div className="flex items-center gap-2">
                    <Slider className="!m-0 flex-1" min={-30} max={6} step={1} value={el.volumeDb || 0} onChange={(v) => edit((s) => setAudioProps(s, el.id, { volumeDb: v as number }))} tooltip={{ formatter: (v) => `${v} dB` }} />
                    <span className="w-10 text-right text-[11px] tabular-nums text-muted-foreground">{el.volumeDb || 0} dB</span>
                </div>
            ) : null}
        </div>
    );

    if (isClip) {
        const maxIn = Math.max(0, (el.sourceDuration ?? Infinity) - MIN_CLIP_SECONDS);
        const maxDur = el.type === "image" ? 60 : Math.max(MIN_CLIP_SECONDS, (el.sourceDuration ?? el.duration) - (el.in || 0));
        const canSplit = time > el.start + MIN_CLIP_SECONDS && time < el.end - MIN_CLIP_SECONDS;
        return (
            <aside className={box}>
                {header}
                <div className="space-y-2">
                    {el.type === "video" ? (
                        <div className={row}>
                            <span className={label}>{t("montage.trimStart")}</span>
                            <InputNumber size="small" className="!w-24" min={0} max={Number.isFinite(maxIn) ? round2(maxIn) : undefined} step={0.1} value={round2(el.in || 0)} addonAfter="s" onChange={(v) => typeof v === "number" && edit((s) => trimElement(s, el.id, { in: v }))} />
                        </div>
                    ) : null}
                    <div className={row}>
                        <span className={label}>{t("montage.duration")}</span>
                        <InputNumber size="small" className="!w-24" min={MIN_CLIP_SECONDS} max={round2(maxDur)} step={0.1} value={round2(el.duration)} addonAfter="s" onChange={(v) => typeof v === "number" && edit((s) => trimElement(s, el.id, { duration: v }))} />
                    </div>
                    {el.type === "video" && el.sourceDuration ? <p className="text-[10px] text-muted-foreground">{t("montage.sourceLength", { seconds: el.sourceDuration.toFixed(1) })}</p> : null}
                </div>
                {selected.index > 0 ? (
                    <div className={row}>
                        <span className={label}>{t("montage.transitionLabel")}</span>
                        <Select
                            size="small"
                            className="w-36"
                            value={el.transitionIn?.type || "cut"}
                            onChange={(v) => edit((s) => setTransition(s, el.id, v))}
                            options={TRANSITIONS.map((v) => ({ value: v, label: t(`montage.transition.${v}`) }))}
                        />
                    </div>
                ) : (
                    <div className={row}>
                        <span className={label}>{t("montage.opening")}</span>
                        <Select
                            size="small"
                            className="w-36"
                            value={el.transitionIn?.type === "dissolve" ? "cut" : el.transitionIn?.type || "cut"}
                            onChange={(v) => edit((s) => setTransition(s, el.id, v))}
                            options={TRANSITIONS.filter((v) => v !== "dissolve").map((v) => ({ value: v, label: t(v === "cut" ? "montage.openingNone" : `montage.transition.${v}`) }))}
                        />
                    </div>
                )}
                {el.type === "video" ? volume : null}
                <div className={row}>
                    <span className={label}>{t("montage.kenBurns")}</span>
                    <Switch size="small" checked={!!el.kenBurns} onChange={(on) => edit((s) => setKenBurns(s, el.id, on))} />
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                    <Button size="small" icon={<Copy className="size-3" />} onClick={() => edit((s) => duplicateClip(s, el.id))}>
                        {t("montage.duplicate")}
                    </Button>
                    <Tooltip title={canSplit ? undefined : t("montage.splitHint")}>
                        <Button size="small" icon={<Scissors className="size-3" />} disabled={!canSplit} onClick={() => edit((s) => splitElement(s, el.id, time))}>
                            {t("montage.split")}
                        </Button>
                    </Tooltip>
                    <Button
                        size="small"
                        danger
                        icon={<Trash2 className="size-3" />}
                        onClick={() => {
                            edit((s) => deleteElements(s, [el.id]));
                            onDeselect();
                        }}
                    >
                        {t("montage.delete")}
                    </Button>
                </div>
            </aside>
        );
    }

    // audio
    const ducked = typeof el.duckDb === "number" && el.duckDb < 0;
    return (
        <aside className={box}>
            {header}
            <div className={row}>
                <span className={label}>{t("montage.startsAt")}</span>
                <InputNumber size="small" className="!w-24" min={0} step={0.1} value={round2(el.start)} addonAfter="s" disabled={!!el.anchor} onChange={(v) => typeof v === "number" && edit((s) => moveAudio(s, el.id, v))} />
            </div>
            {el.anchor ? <p className="text-[10px] text-muted-foreground">{t("montage.anchoredHint")}</p> : null}
            {volume}
            <div className={row}>
                <span className={label}>{t("montage.fadeIn")}</span>
                <InputNumber size="small" className="!w-24" min={0} max={10} step={0.1} value={round2(el.fadeIn || 0)} addonAfter="s" onChange={(v) => typeof v === "number" && edit((s) => setAudioProps(s, el.id, { fadeIn: v }))} />
            </div>
            <div className={row}>
                <span className={label}>{t("montage.fadeOut")}</span>
                <InputNumber size="small" className="!w-24" min={0} max={10} step={0.1} value={round2(el.fadeOut || 0)} addonAfter="s" onChange={(v) => typeof v === "number" && edit((s) => setAudioProps(s, el.id, { fadeOut: v }))} />
            </div>
            {selected.track.name !== "Dialogue" ? (
                <div className={row}>
                    <Tooltip title={t("montage.duckHint")}>
                        <span className={label}>{t("montage.duck")}</span>
                    </Tooltip>
                    <Switch size="small" checked={ducked} onChange={(on) => edit((s) => setAudioProps(s, el.id, { duckDb: on ? -12 : null }))} />
                </div>
            ) : null}
            {selected.track.name === "Music" ? (
                <div className={row}>
                    <span className={label}>{t("montage.toEnd")}</span>
                    <Switch size="small" checked={!!el.toEnd} onChange={(on) => edit((s) => setAudioProps(s, el.id, { toEnd: on }))} />
                </div>
            ) : null}
            <Button
                size="small"
                danger
                icon={<Trash2 className="size-3" />}
                onClick={() => {
                    edit((s) => deleteElements(s, [el.id]));
                    onDeselect();
                }}
            >
                {t("montage.delete")}
            </Button>
        </aside>
    );
}
