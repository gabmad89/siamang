// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
import { useEffect, useMemo, useState } from "react";
import { Check, Clapperboard, Download, Film, ImageIcon, Music2, Pencil, Trash2, Type, X } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Button, Input, Tooltip } from "antd";
import { useTranslation } from "react-i18next";

import { cn } from "@/lib/utils";
import { useCanvasStore, type CanvasProject } from "@/stores/canvas/use-canvas-store";
import { useCanvasUiStore } from "@/stores/canvas/use-canvas-ui-store";
import { exportCanvasProjects } from "@/lib/canvas/canvas-export";
import { cachedPreviewUrl, formatRelativeTime, resolvePreviewUrl, summarizeProject, type ProjectPreview } from "@/lib/canvas/canvas-project-summary";

function PreviewTile({ preview }: { preview: ProjectPreview }) {
    // If the URL is already cached it's painted on first render (no skeleton or flicker)
    const [url, setUrl] = useState(() => cachedPreviewUrl(preview) || "");
    useEffect(() => {
        let alive = true;
        void resolvePreviewUrl(preview).then((value) => alive && setUrl(value));
        return () => {
            alive = false;
        };
    }, [preview]);
    if (!url) return <div className="h-full w-full animate-pulse bg-black/10 dark:bg-white/10" />;
    if (preview.kind === "video")
        return (
            <video
                src={url}
                muted
                playsInline
                preload="metadata"
                className="h-full w-full object-cover"
                aria-hidden="true"
                // Chrome doesn't paint the first frame until a position is seeked
                onLoadedMetadata={(event) => {
                    event.currentTarget.currentTime = 0.1;
                }}
            />
        );
    return <img src={url} alt="" loading="lazy" className="h-full w-full object-cover" />;
}

function PreviewStrip({ previews, empty }: { previews: ProjectPreview[]; empty: string }) {
    if (!previews.length) {
        return (
            <div className="canvas-card-empty flex h-full w-full flex-col items-center justify-center gap-2 text-xs">
                <Clapperboard className="size-6 opacity-60" aria-hidden="true" />
                <span>{empty}</span>
            </div>
        );
    }
    const layout = previews.length === 1 ? "grid-cols-1" : previews.length === 2 ? "grid-cols-2" : "grid-cols-2 grid-rows-2";
    return (
        <div className={cn("grid h-full w-full gap-0.5", layout)}>
            {previews.map((preview, index) => (
                <div key={preview.nodeId} className={cn("overflow-hidden", previews.length === 3 && index === 0 && "row-span-2")}>
                    <PreviewTile preview={preview} />
                </div>
            ))}
        </div>
    );
}

export function CanvasProjectCard({ project }: { project: CanvasProject }) {
    const { i18n, t } = useTranslation();
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const renameProject = useCanvasStore((state) => state.renameProject);
    const selectedIds = useCanvasUiStore((state) => state.selectedProjectIds);
    const editingId = useCanvasUiStore((state) => state.editingProjectId);
    const editingTitle = useCanvasUiStore((state) => state.editingProjectTitle);
    const startEditing = useCanvasUiStore((state) => state.startEditingProject);
    const setEditingTitle = useCanvasUiStore((state) => state.setEditingProjectTitle);
    const stopEditing = useCanvasUiStore((state) => state.stopEditingProject);
    const toggleSelected = useCanvasUiStore((state) => state.toggleSelectedProjectId);
    const setDeleteIds = useCanvasUiStore((state) => state.setDeleteProjectIds);
    const editing = editingId === project.id;
    const selected = selectedIds.includes(project.id);
    const selecting = selectedIds.length > 0;
    const summary = useMemo(() => summarizeProject(project), [project]);
    const locale = i18n.resolvedLanguage || "es";
    const open = () => navigate(`/canvas/${project.id}${searchParams.toString() ? `?${searchParams.toString()}` : ""}`);
    const saveTitle = () => {
        renameProject(project.id, editingTitle.trim() || project.title);
        stopEditing();
    };
    const parts = [
        summary.videos ? { icon: Film, label: t("canvas.project.videos", { count: summary.videos }) } : null,
        summary.images ? { icon: ImageIcon, label: t("canvas.project.images", { count: summary.images }) } : null,
        summary.texts ? { icon: Type, label: t("canvas.project.texts", { count: summary.texts }) } : null,
        summary.audios ? { icon: Music2, label: t("canvas.project.audios", { count: summary.audios }) } : null,
    ].filter((part): part is { icon: typeof Film; label: string } => Boolean(part));

    return (
        <article
            className={cn("canvas-card group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border transition focus-within:ring-2 focus-within:ring-[var(--ring)]", selected && "canvas-card-selected")}
            onClick={() => !editing && (selecting ? toggleSelected(project.id, !selected) : open())}
        >
            <div className="relative aspect-[16/9] w-full overflow-hidden bg-black/5 dark:bg-white/5">
                <PreviewStrip previews={summary.previews} empty={t("canvas.project.noMedia")} />
                <label
                    className={cn("absolute left-3 top-3 flex size-7 cursor-pointer items-center justify-center rounded-md border bg-white/90 text-stone-900 shadow transition dark:bg-stone-900/90 dark:text-stone-100", selected ? "opacity-100 border-[var(--brand)] bg-[var(--brand)] text-[color:var(--brand-foreground)]" : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100", selecting && "opacity-100")}
                    onClick={(event) => event.stopPropagation()}
                >
                    <input type="checkbox" className="sr-only" checked={selected} onChange={(event) => toggleSelected(project.id, event.target.checked)} aria-label={t("canvas.project.select", { name: project.title })} />
                    {selected ? <Check className="size-4" aria-hidden="true" /> : null}
                </label>
                {!editing ? (
                    <div className="absolute right-2 top-2 flex items-center gap-0.5 rounded-full bg-white/90 p-0.5 opacity-0 shadow transition group-hover:opacity-100 group-focus-within:opacity-100 dark:bg-stone-900/90" onClick={(event) => event.stopPropagation()}>
                        <Tooltip title={t("canvas.project.export")}>
                            <Button type="text" shape="circle" className="!h-8 !w-8" icon={<Download className="size-4" />} onClick={() => void exportCanvasProjects([project], project.title || t("canvas.title"))} aria-label={t("canvas.project.export")} />
                        </Tooltip>
                        <Tooltip title={t("canvas.project.rename")}>
                            <Button type="text" shape="circle" className="!h-8 !w-8" icon={<Pencil className="size-4" />} onClick={() => startEditing(project.id, project.title)} aria-label={t("canvas.project.rename")} />
                        </Tooltip>
                        <Tooltip title={t("canvas.project.delete")}>
                            <Button type="text" shape="circle" className="!ml-1 !h-8 !w-8" danger icon={<Trash2 className="size-4" />} onClick={() => setDeleteIds([project.id])} aria-label={t("canvas.project.delete")} />
                        </Tooltip>
                    </div>
                ) : null}
            </div>
            <div className="flex flex-1 flex-col gap-2 p-4">
                {editing ? (
                    <div className="flex items-center gap-1" onClick={(event) => event.stopPropagation()}>
                        <Input
                            className="min-w-0"
                            value={editingTitle}
                            onChange={(event) => setEditingTitle(event.target.value)}
                            onKeyDown={(event) => {
                                if (event.key === "Enter") saveTitle();
                                if (event.key === "Escape") stopEditing();
                            }}
                            autoFocus
                            aria-label={t("canvas.project.rename")}
                        />
                        <Button type="text" size="small" shape="circle" icon={<Check className="size-4" />} onClick={saveTitle} aria-label={t("canvas.project.saveName")} />
                        <Button type="text" size="small" shape="circle" icon={<X className="size-4" />} onClick={stopEditing} aria-label={t("canvas.project.cancelRename")} />
                    </div>
                ) : (
                    <button
                        type="button"
                        className="min-w-0 cursor-pointer text-left outline-none"
                        onClick={(event) => {
                            event.stopPropagation();
                            if (selecting) toggleSelected(project.id, !selected);
                            else open();
                        }}
                    >
                        <h2 className="truncate text-base font-semibold" title={project.title}>
                            {project.title || t("canvas.project.untitled")}
                        </h2>
                    </button>
                )}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-600 dark:text-stone-400">
                    {parts.length ? (
                        parts.map((part) => (
                            <span key={part.label} className="inline-flex items-center gap-1">
                                <part.icon className="size-3.5 opacity-70" aria-hidden="true" />
                                {part.label}
                            </span>
                        ))
                    ) : (
                        <span>{t("canvas.project.emptyCanvas")}</span>
                    )}
                    <span className="ml-auto text-stone-500" title={new Date(project.updatedAt).toLocaleString(locale)}>
                        {formatRelativeTime(project.updatedAt, locale)}
                    </span>
                </div>
            </div>
        </article>
    );
}
