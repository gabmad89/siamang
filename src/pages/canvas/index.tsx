// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { App, Button, Dropdown, Input, Segmented } from "antd";
import { Clapperboard, Download, FileUp, MoreHorizontal, Plus, Search, Sparkles, Trash2, X } from "lucide-react";
import { useTranslation } from "react-i18next";

import { readZip } from "@/lib/zip";
import { setMediaBlob } from "@/services/file-storage";
import { setImageBlob } from "@/services/image-storage";
import { CanvasDeleteProjectsDialog } from "@/components/canvas/canvas-delete-projects-dialog";
import { CanvasProjectCard } from "@/components/canvas/canvas-project-card";
import type { CanvasExportFile } from "@/types/canvas-export";
import { useCanvasStore } from "@/stores/canvas/use-canvas-store";
import { useCanvasUiStore } from "@/stores/canvas/use-canvas-ui-store";
import { useDirectorStore } from "@/stores/use-director-store";
import { exportCanvasProjects } from "@/lib/canvas/canvas-export";

const SEARCH_THRESHOLD = 6;
type SortMode = "updated" | "name";

export default function CanvasPage() {
    const { message } = App.useApp();
    const { t } = useTranslation();
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const inputRef = useRef<HTMLInputElement>(null);
    const autoOpenRef = useRef(false);
    const hydrated = useCanvasStore((state) => state.hydrated);
    const projects = useCanvasStore((state) => state.projects);
    const createProject = useCanvasStore((state) => state.createProject);
    const importProject = useCanvasStore((state) => state.importProject);
    const selectedIds = useCanvasUiStore((state) => state.selectedProjectIds);
    const setSelectedIds = useCanvasUiStore((state) => state.setSelectedProjectIds);
    const setDeleteIds = useCanvasUiStore((state) => state.setDeleteProjectIds);
    const openDirector = useDirectorStore((state) => state.setOpen);
    const [query, setQuery] = useState("");
    const [sort, setSort] = useState<SortMode>("updated");

    const mode = searchParams.get("mode");
    const agentMode = mode === "new" || mode === "recent" || mode === "choose";
    const agentQuery = agentMode ? `?${searchParams.toString()}` : "";
    const enterProject = (id: string) => {
        navigate(`/canvas/${id}${agentQuery}`);
    };
    const createAndEnter = () => enterProject(createProject(t("canvas.defaultTitle", { count: projects.length + 1 })));
    const importCanvas = async (file?: File) => {
        if (!file) return;
        try {
            const zip = await readZip(file);
            const projectFile = zip.get("projects.json");
            if (!projectFile) throw new Error("missing projects.json");
            const data = JSON.parse(await projectFile.text()) as CanvasExportFile;
            await Promise.all(
                data.projects.flatMap((project) =>
                    project.files.map(async (item) => {
                        const blob = zip.get(item.path);
                        if (!blob) return;
                        const typedBlob = blob.type ? blob : blob.slice(0, blob.size, item.mimeType);
                        await (item.storageKey.startsWith("image:") ? setImageBlob(item.storageKey, typedBlob) : setMediaBlob(item.storageKey, typedBlob));
                    }),
                ),
            );
            data.projects.forEach((item) => importProject(item.project));
            message.success(t("canvas.imported", { count: data.projects.length }));
        } catch {
            message.error(t("canvas.importFailed"));
        } finally {
            if (inputRef.current) inputRef.current.value = "";
        }
    };

    useEffect(() => {
        if (!hydrated || autoOpenRef.current || (mode !== "new" && mode !== "recent")) return;
        autoOpenRef.current = true;
        enterProject(mode === "new" ? createProject(t("canvas.defaultTitle", { count: projects.length + 1 })) : projects[0]?.id || createProject(t("canvas.defaultTitle", { count: projects.length + 1 })));
    }, [createProject, hydrated, mode, projects, t]);

    // clear the selection when leaving the page
    useEffect(() => () => setSelectedIds([]), [setSelectedIds]);

    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();
        const list = q ? projects.filter((project) => project.title.toLowerCase().includes(q)) : projects.slice();
        if (sort === "name") list.sort((a, b) => a.title.localeCompare(b.title));
        else list.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
        return list;
    }, [projects, query, sort]);

    if (hydrated && (mode === "new" || mode === "recent")) return <main className="flex h-full items-center justify-center bg-background text-sm text-stone-500">{t("canvas.opening")}</main>;

    const showTools = projects.length >= SEARCH_THRESHOLD;
    const selectedProjects = projects.filter((project) => selectedIds.includes(project.id));

    return (
        <main className="h-full overflow-auto bg-background text-stone-950 dark:text-stone-100">
            <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 pb-24 pt-8 sm:px-6 sm:pt-10">
                <header className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                        <p className="text-xs uppercase tracking-wide text-stone-500">{t("canvas.library")}</p>
                        <h1 className="mt-2 text-3xl font-semibold">{t("canvas.title")}</h1>
                        {hydrated && projects.length ? <p className="mt-1 text-sm text-stone-500">{t("canvas.count", { count: projects.length })}</p> : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button disabled={!hydrated} icon={<FileUp className="size-4" />} onClick={() => inputRef.current?.click()}>
                            {t("canvas.import")}
                        </Button>
                        <Button disabled={!hydrated} icon={<Sparkles className="size-4" />} onClick={() => openDirector(true)}>
                            {t("canvas.talkToDirector")}
                        </Button>
                        <Button disabled={!hydrated} type="primary" icon={<Plus className="size-4" />} onClick={createAndEnter}>
                            {t("canvas.create")}
                        </Button>
                        {projects.length ? (
                            <Dropdown
                                trigger={["click"]}
                                menu={{
                                    items: [
                                        { key: "export-all", icon: <Download className="size-4" />, label: t("canvas.exportAll"), onClick: () => void exportCanvasProjects(projects, t("canvas.title")) },
                                        { type: "divider" },
                                        { key: "delete-all", danger: true, icon: <Trash2 className="size-4" />, label: t("canvas.deleteAll"), onClick: () => setDeleteIds(projects.map((project) => project.id)) },
                                    ],
                                }}
                            >
                                <Button disabled={!hydrated} icon={<MoreHorizontal className="size-4" />} aria-label={t("canvas.moreActions")} />
                            </Dropdown>
                        ) : null}
                    </div>
                </header>

                {showTools ? (
                    <div className="flex flex-wrap items-center gap-3">
                        <Input allowClear prefix={<Search className="size-4 text-stone-400" />} placeholder={t("canvas.search")} value={query} onChange={(event) => setQuery(event.target.value)} className="max-w-xs" aria-label={t("canvas.search")} />
                        <Segmented<SortMode> value={sort} onChange={setSort} options={[{ value: "updated", label: t("canvas.sortUpdated") }, { value: "name", label: t("canvas.sortName") }]} aria-label={t("canvas.sort")} />
                    </div>
                ) : null}

                {selectedIds.length ? (
                    <div className="sticky top-2 z-20 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--brand)]/40 bg-[var(--card)] px-4 py-2 shadow-lg" role="region" aria-live="polite" aria-label={t("canvas.selectionBar")}>
                        <span className="text-sm font-medium">{t("canvas.selectedCount", { count: selectedIds.length })}</span>
                        <Button size="small" type="link" onClick={() => setSelectedIds(projects.map((project) => project.id))}>
                            {t("canvas.selectAll")}
                        </Button>
                        <div className="ml-auto flex items-center gap-2">
                            <Button size="small" icon={<Download className="size-4" />} onClick={() => void exportCanvasProjects(selectedProjects, `${t("canvas.title")}-${selectedIds.length}`)}>
                                {t("canvas.exportSelected")}
                            </Button>
                            <Button size="small" danger icon={<Trash2 className="size-4" />} onClick={() => setDeleteIds(selectedIds)}>
                                {t("canvas.deleteSelected")}
                            </Button>
                            <Button size="small" type="text" icon={<X className="size-4" />} onClick={() => setSelectedIds([])} aria-label={t("canvas.cancelSelection")}>
                                {t("canvas.cancelSelection")}
                            </Button>
                        </div>
                    </div>
                ) : null}

                {!hydrated ? (
                    <section className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label={t("canvas.loading")}>
                        {[0, 1, 2].map((index) => (
                            <div key={index} className="canvas-card animate-pulse overflow-hidden rounded-2xl border">
                                <div className="aspect-[16/9] bg-black/5 dark:bg-white/5" />
                                <div className="space-y-2 p-4">
                                    <div className="h-4 w-2/3 rounded bg-black/10 dark:bg-white/10" />
                                    <div className="h-3 w-1/2 rounded bg-black/10 dark:bg-white/10" />
                                </div>
                            </div>
                        ))}
                    </section>
                ) : projects.length ? (
                    visible.length ? (
                        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                            {visible.map((project) => (
                                <CanvasProjectCard key={project.id} project={project} />
                            ))}
                        </div>
                    ) : (
                        <section className="flex min-h-[240px] flex-col items-center justify-center rounded-2xl border border-dashed border-stone-300 text-center dark:border-stone-700">
                            <p className="text-sm text-stone-500">{t("canvas.noResults", { query })}</p>
                            <Button type="link" onClick={() => setQuery("")}>
                                {t("canvas.clearSearch")}
                            </Button>
                        </section>
                    )
                ) : (
                    <section className="canvas-card flex min-h-[420px] flex-col items-center justify-center rounded-2xl border border-dashed px-6 text-center">
                        <div className="canvas-card-empty flex size-20 items-center justify-center rounded-full">
                            <Clapperboard className="size-9" aria-hidden="true" />
                        </div>
                        <h2 className="mt-6 text-xl font-semibold">{t("canvas.empty")}</h2>
                        <p className="mt-2 max-w-md text-sm text-stone-500">{t("canvas.emptyDescription")}</p>
                        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
                            <Button type="primary" icon={<Plus className="size-4" />} onClick={createAndEnter}>
                                {t("canvas.create")}
                            </Button>
                            <Button icon={<Sparkles className="size-4" />} onClick={() => openDirector(true)}>
                                {t("canvas.talkToDirector")}
                            </Button>
                        </div>
                        <p className="mt-8 text-xs text-stone-500">{t("canvas.emptyHint")}</p>
                    </section>
                )}
            </div>

            <input ref={inputRef} type="file" accept="application/zip,.zip" className="hidden" onChange={(event) => void importCanvas(event.target.files?.[0])} />
            <CanvasDeleteProjectsDialog />
        </main>
    );
}
