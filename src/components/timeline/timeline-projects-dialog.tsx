// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Note: an unlayered global rule (button { margin: 0; font-size: inherit; color: inherit }) overrides Tailwind utilities
// on <button>; that's why font size, margin and color carry “!”.
// 1.9.145 · Timeline project manager: all projects with thumbnail, duration, number of clips and date;
// open with one click, delete one (with confirmation on the card itself) or several at once.
import { Check, Film, FolderOpen, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";

export type TimelineProjectInfo = {
    id: string;
    name: string;
    createdAt?: string | number;
    updatedAt?: string | number;
    thumb?: string | null;
    duration?: number | null;
    aspect?: string | null;
    clips?: number;
    audioClips?: number;
    media?: number;
};

type Props = {
    open: boolean;
    projects: TimelineProjectInfo[];
    activeProjectId: string | null;
    busy: boolean;
    onClose: () => void;
    onOpenProject: (projectId: string) => void;
    onDeleteProjects: (projectIds: string[]) => Promise<void>;
    onRenameProject: (projectId: string, name: string) => Promise<void>;
    onCreateProject: () => void;
    loadThumbnail: (projectId: string) => Promise<string | null>;
};

/** 75.4 → “1:15” */
const formatDuration = (seconds?: number | null) => {
    if (typeof seconds !== "number" || !Number.isFinite(seconds)) return "";
    const total = Math.round(seconds);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

export function TimelineProjectsDialog({ open, projects, activeProjectId, busy, onClose, onOpenProject, onDeleteProjects, onRenameProject, onCreateProject, loadThumbnail }: Props) {
    const { t, i18n } = useTranslation();
    const [query, setQuery] = useState("");
    const [selected, setSelected] = useState<Set<string>>(new Set());
    /** Card with the delete confirmation visible */
    const [confirmId, setConfirmId] = useState<string | null>(null);
    const [confirmBulk, setConfirmBulk] = useState(false);
    const [thumbs, setThumbs] = useState<Record<string, string | null>>({});
    /** Card in name-editing mode: { id, provisional name } */
    const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);

    // On open: clear the selection and confirmations
    useEffect(() => {
        if (!open) return;
        setSelected(new Set());
        setConfirmId(null);
        setConfirmBulk(false);
        setRenaming(null);
        setQuery("");
    }, [open]);

    // Escape closes (or cancels the open confirmation)
    useEffect(() => {
        if (!open) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return;
            if (renaming) setRenaming(null);
            else if (confirmId || confirmBulk) {
                setConfirmId(null);
                setConfirmBulk(false);
            } else onClose();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [open, confirmId, confirmBulk, renaming, onClose]);

    // Missing thumbnails: requested from the editor one at a time (saved in the project for next time)
    useEffect(() => {
        if (!open) return;
        let alive = true;
        void (async () => {
            for (const project of projects) {
                if (!alive) return;
                if (project.thumb || project.id in thumbs) continue;
                const thumb = await loadThumbnail(project.id).catch(() => null);
                if (alive) setThumbs((current) => ({ ...current, [project.id]: thumb }));
            }
        })();
        return () => {
            alive = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, projects, loadThumbnail]);

    // The selection only keeps projects that still exist
    useEffect(() => {
        setSelected((current) => {
            const ids = new Set(projects.map((p) => p.id));
            const next = new Set([...current].filter((id) => ids.has(id)));
            return next.size === current.size ? current : next;
        });
    }, [projects]);

    const dateFormat = useMemo(() => new Intl.DateTimeFormat(i18n.resolvedLanguage || "es", { dateStyle: "medium", timeStyle: "short" }), [i18n.resolvedLanguage]);
    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();
        return q ? projects.filter((p) => p.name.toLowerCase().includes(q)) : projects;
    }, [projects, query]);

    if (!open) return null;

    const toggle = (id: string) =>
        setSelected((current) => {
            const next = new Set(current);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    const allVisibleSelected = visible.length > 0 && visible.every((p) => selected.has(p.id));
    const remove = async (ids: string[]) => {
        setConfirmId(null);
        setConfirmBulk(false);
        await onDeleteProjects(ids);
        setSelected((current) => new Set([...current].filter((id) => !ids.includes(id))));
    };

    const secondaryButton =
        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-stone-300 bg-background px-2.5 text-xs! font-medium text-stone-800! transition hover:border-stone-400 hover:bg-stone-100 disabled:cursor-not-allowed disabled:text-stone-400! dark:border-stone-700 dark:text-stone-200! dark:hover:bg-stone-900 dark:disabled:text-stone-500!";
    const dangerButton =
        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-red-600 px-2.5 text-xs! font-semibold text-white! transition hover:bg-red-700 disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-500! dark:disabled:bg-stone-800 dark:disabled:text-stone-400!";

    return createPortal(
        <div className="fixed inset-0 z-[1300] flex items-center justify-center bg-black/50 p-6 backdrop-blur-[2px]" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
            <div role="dialog" aria-modal="true" aria-label={t("timeline.manager.title")} className="flex max-h-full w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-stone-200 bg-background shadow-2xl dark:border-stone-800">
                {/* Header: title, search and close */}
                <div className="flex shrink-0 items-center gap-3 border-b border-stone-200 px-5 py-3 dark:border-stone-800">
                    <h2 className="text-sm font-semibold text-stone-950 dark:text-stone-50">
                        {t("timeline.manager.title")} <span className="font-normal text-stone-500 dark:text-stone-400">({projects.length})</span>
                    </h2>
                    <button type="button" className={secondaryButton} disabled={busy} onClick={onCreateProject}>
                        <Plus className="size-3.5" />
                        <span>{t("timeline.newProject")}</span>
                    </button>
                    <label className="ml-auto flex h-8 w-64 items-center gap-2 rounded-md border border-stone-300 px-2.5 text-xs focus-within:border-[var(--brand)] dark:border-stone-700">
                        <Search className="size-3.5 shrink-0 text-stone-500" aria-hidden />
                        <input
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            placeholder={t("timeline.manager.search")}
                            aria-label={t("timeline.manager.search")}
                            className="min-w-0 flex-1 bg-transparent text-stone-900! outline-none placeholder:text-stone-400 dark:text-stone-100!"
                        />
                    </label>
                    <button type="button" className={secondaryButton} onClick={onClose} aria-label={t("timeline.manager.close")} title={t("timeline.manager.close")}>
                        <X className="size-3.5" />
                    </button>
                </div>

                {/* Rejilla de proyectos */}
                <div className="min-h-0 flex-1 overflow-y-auto p-5">
                    {visible.length === 0 ? (
                        <p className="py-16 text-center text-sm text-stone-500 dark:text-stone-400">{projects.length ? t("timeline.manager.noResults") : t("timeline.manager.empty")}</p>
                    ) : (
                        <ul className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-4">
                            {visible.map((project) => {
                                const thumb = project.thumb || thumbs[project.id] || null;
                                const isActive = project.id === activeProjectId;
                                const isSelected = selected.has(project.id);
                                const updated = project.updatedAt ? dateFormat.format(new Date(project.updatedAt)) : "";
                                const meta = [formatDuration(project.duration), typeof project.clips === "number" ? t("timeline.manager.clips", { count: project.clips }) : "", project.aspect || ""].filter(Boolean).join(" · ");
                                return (
                                    <li
                                        key={project.id}
                                        className={`group relative flex flex-col overflow-hidden rounded-xl border bg-background transition ${isSelected ? "border-[var(--brand)] ring-1 ring-[var(--brand)]" : "border-stone-200 hover:border-stone-400 dark:border-stone-800 dark:hover:border-stone-600"}`}
                                    >
                                        <button
                                            type="button"
                                            className="relative block aspect-video w-full overflow-hidden bg-stone-100 dark:bg-stone-900"
                                            onClick={() => onOpenProject(project.id)}
                                            disabled={busy}
                                            title={t("timeline.manager.open")}
                                        >
                                            {thumb ? <img src={thumb} alt="" className="size-full object-cover" /> : <Film className="absolute left-1/2 top-1/2 size-7 -translate-x-1/2 -translate-y-1/2 text-stone-400" aria-hidden />}
                                            {isActive ? (
                                                <span className="absolute bottom-2 left-2 rounded-full bg-[var(--brand)] px-2 py-0.5 text-[10px] font-semibold text-[color:var(--brand-foreground)]!">{t("timeline.manager.current")}</span>
                                            ) : null}
                                        </button>
                                        {/* Selection checkbox */}
                                        <button
                                            type="button"
                                            role="checkbox"
                                            aria-checked={isSelected}
                                            aria-label={t("timeline.manager.select", { name: project.name })}
                                            onClick={() => toggle(project.id)}
                                            className={`absolute left-2 top-2 flex size-6 items-center justify-center rounded-md border shadow-sm transition ${isSelected ? "border-[var(--brand)] bg-[var(--brand)] text-[color:var(--brand-foreground)]!" : "border-stone-300 bg-white/90 text-transparent! opacity-0 group-hover:opacity-100 focus-visible:opacity-100 dark:border-stone-600 dark:bg-stone-900/90"} ${selected.size ? "opacity-100" : ""}`}
                                        >
                                            <Check className="size-3.5" />
                                        </button>
                                        <div className="flex min-w-0 flex-1 flex-col gap-1 px-3 py-2.5">
                                            {renaming?.id === project.id ? (
                                                <form
                                                    className="flex items-center gap-1"
                                                    onSubmit={(event) => {
                                                        event.preventDefault();
                                                        const name = renaming.name.trim();
                                                        setRenaming(null);
                                                        if (name && name !== project.name) void onRenameProject(project.id, name);
                                                    }}
                                                >
                                                    <input
                                                        autoFocus
                                                        value={renaming.name}
                                                        maxLength={80}
                                                        aria-label={t("timeline.projectName")}
                                                        onChange={(event) => setRenaming({ id: project.id, name: event.target.value })}
                                                        className="h-7 min-w-0 flex-1 rounded-md border border-[var(--brand)] bg-background px-2 text-sm text-stone-950! outline-none dark:text-stone-50!"
                                                    />
                                                    <button type="submit" className={secondaryButton} aria-label={t("timeline.save")} title={t("timeline.save")}>
                                                        <Check className="size-3.5" />
                                                    </button>
                                                </form>
                                            ) : (
                                                <button
                                                    type="button"
                                                    className="group/name flex min-w-0 items-center gap-1.5 text-left text-sm! font-medium text-stone-950! dark:text-stone-50!"
                                                    title={t("timeline.manager.rename")}
                                                    disabled={busy}
                                                    onClick={() => setRenaming({ id: project.id, name: project.name })}
                                                >
                                                    <span className="truncate">{project.name}</span>
                                                    <Pencil className="size-3 shrink-0 text-stone-400 opacity-0 transition group-hover/name:opacity-100" aria-hidden />
                                                </button>
                                            )}
                                            <p className="truncate text-[11px] text-stone-600 dark:text-stone-400">{meta || "—"}</p>
                                            {updated ? <p className="truncate text-[11px] text-stone-500 dark:text-stone-500">{t("timeline.manager.updated", { date: updated })}</p> : null}
                                            {confirmId === project.id ? (
                                                <div className="mt-1.5 flex items-center gap-1.5" role="alertdialog" aria-label={t("timeline.manager.deleteConfirm", { name: project.name })}>
                                                    <span className="min-w-0 flex-1 text-[11px] font-medium text-red-700 dark:text-red-400">{t("timeline.manager.deleteConfirmShort")}</span>
                                                    <button type="button" className={dangerButton} disabled={busy} onClick={() => void remove([project.id])}>
                                                        {t("timeline.manager.yes")}
                                                    </button>
                                                    <button type="button" className={secondaryButton} onClick={() => setConfirmId(null)}>
                                                        {t("timeline.manager.no")}
                                                    </button>
                                                </div>
                                            ) : (
                                                <div className="mt-1.5 flex items-center gap-1.5">
                                                    <button type="button" className={`${secondaryButton} flex-1 justify-center`} disabled={busy || isActive} onClick={() => onOpenProject(project.id)}>
                                                        <FolderOpen className="size-3.5" />
                                                        <span>{isActive ? t("timeline.manager.current") : t("timeline.manager.open")}</span>
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className={`${secondaryButton} hover:border-red-300 hover:bg-red-50 hover:text-red-700! dark:hover:border-red-900 dark:hover:bg-red-950/40 dark:hover:text-red-300!`}
                                                        disabled={busy}
                                                        onClick={() => setConfirmId(project.id)}
                                                        aria-label={t("timeline.manager.delete")}
                                                        title={t("timeline.manager.delete")}
                                                    >
                                                        <Trash2 className="size-3.5" />
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </div>

                {/* Footer: multiple selection */}
                <div className="flex shrink-0 items-center gap-2 border-t border-stone-200 px-5 py-3 text-xs text-stone-700 dark:border-stone-800 dark:text-stone-300">
                    <button
                        type="button"
                        className={secondaryButton}
                        disabled={!visible.length}
                        onClick={() => setSelected(allVisibleSelected ? new Set() : new Set([...selected, ...visible.map((p) => p.id)]))}
                    >
                        {allVisibleSelected ? t("timeline.manager.clearSelection") : t("timeline.manager.selectAll")}
                    </button>
                    <span className="text-stone-600 dark:text-stone-400">{selected.size ? t("timeline.manager.selected", { count: selected.size }) : t("timeline.manager.hint")}</span>
                    {confirmBulk ? (
                        <div className="ml-auto flex items-center gap-2" role="alertdialog">
                            <span className="font-medium text-red-700 dark:text-red-400">{t("timeline.manager.deleteSelectedConfirm", { count: selected.size })}</span>
                            <button type="button" className={dangerButton} disabled={busy} onClick={() => void remove([...selected])}>
                                {t("timeline.manager.yes")}
                            </button>
                            <button type="button" className={secondaryButton} onClick={() => setConfirmBulk(false)}>
                                {t("timeline.manager.no")}
                            </button>
                        </div>
                    ) : (
                        <button type="button" className={`${dangerButton} ml-auto!`} disabled={busy || !selected.size} onClick={() => setConfirmBulk(true)}>
                            <Trash2 className="size-3.5" />
                            <span>{selected.size ? t("timeline.manager.deleteSelected", { count: selected.size }) : t("timeline.manager.deleteSelectedNone")}</span>
                        </button>
                    )}
                </div>
            </div>
        </div>,
        document.body,
    );
}
