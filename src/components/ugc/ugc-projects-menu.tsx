// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// “My videos (N)” and “New video” of the UGC Avatar (1.9.96): list with thumbnail, status (draft, generating, ready, failed),
// relative date, rename, duplicate (same brief, no results) and delete. “New video” offers blank, with the same
// person and voice, or with one of my avatars. The name is inferred from the product if none is entered.
import { Button, Input, Popconfirm, Popover, Tooltip } from "antd";
import { ChevronDown, Copy, Film, LoaderCircle, Pencil, Plus, Trash2, UserRound } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { projectStatus, projectThumb, useUgcAvatarStore, type UgcProject } from "@/stores/use-ugc-avatar-store";

/** “5 minutes ago”, “yesterday”… */
function relativeTime(timestamp: number, language: string) {
    const seconds = (Date.now() - timestamp) / 1000;
    const format = new Intl.RelativeTimeFormat(language, { numeric: "auto" });
    if (seconds < 60) return format.format(0, "second");
    if (seconds < 3600) return format.format(-Math.round(seconds / 60), "minute");
    if (seconds < 86400) return format.format(-Math.round(seconds / 3600), "hour");
    return format.format(-Math.round(seconds / 86400), "day");
}

/** Video name: the entered one or “UGC · <product>”. */
export function ugcProjectTitle(project: Pick<UgcProject, "draft">, fallback: string) {
    return project.draft.title.trim() || (project.draft.productName.trim() ? `UGC · ${project.draft.productName.trim().slice(0, 40)}` : fallback);
}

export function UgcProjectsMenu() {
    const { t, i18n } = useTranslation();
    const projects = useUgcAvatarStore((state) => state.projects);
    const order = useUgcAvatarStore((state) => state.order);
    const currentId = useUgcAvatarStore((state) => state.currentId);
    const avatars = useUgcAvatarStore((state) => state.avatars);
    const { switchProject, newProject, duplicateProject, deleteProject, setDraft } = useUgcAvatarStore.getState();
    const [listOpen, setListOpen] = useState(false);
    const [newOpen, setNewOpen] = useState(false);
    const [renaming, setRenaming] = useState<string | null>(null);
    const current = projects[currentId];

    const statusLabel = (project: UgcProject) => {
        const status = projectStatus(project);
        if (status === "working")
            return (
                <span className="flex items-center gap-1 text-amber-700 dark:text-amber-400">
                    <LoaderCircle className="size-3 animate-spin" />
                    {t("ugc.projects.working")}
                </span>
            );
        if (status === "ready") return <span className="text-emerald-700 dark:text-emerald-400">{t("ugc.projects.ready")}</span>;
        if (status === "error") return <span className="text-red-600">{t("ugc.projects.error")}</span>;
        return <span className="text-stone-500">{t("ugc.projects.draft")}</span>;
    };

    return (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Popover
                open={listOpen}
                onOpenChange={setListOpen}
                trigger="click"
                placement="bottomLeft"
                content={
                    <div className="thin-scrollbar flex max-h-[60vh] w-80 flex-col gap-1 overflow-y-auto">
                        <span className="px-1 pb-1 text-xs font-medium text-stone-500">{t("ugc.projects.title", { count: order.length })}</span>
                        {order.map((id) => {
                            const project = projects[id];
                            if (!project) return null;
                            const thumb = projectThumb(project);
                            const active = id === currentId;
                            return (
                                <div key={id} className={`group flex items-center gap-2 rounded-lg p-1.5 ${active ? "bg-amber-50 dark:bg-amber-950/30" : "hover:bg-stone-100 dark:hover:bg-stone-800"}`}>
                                    <button
                                        type="button"
                                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                                        onClick={() => {
                                            if (renaming === id) return;
                                            switchProject(id);
                                            setListOpen(false);
                                        }}
                                    >
                                        <span className="flex h-12 w-9 shrink-0 items-center justify-center overflow-hidden rounded bg-stone-200 dark:bg-stone-800">
                                            {thumb ? <img src={thumb} alt="" className="size-full object-cover" /> : <Film className="size-4 text-stone-400" />}
                                        </span>
                                        <span className="min-w-0 flex-1">
                                            {renaming === id ? (
                                                <Input
                                                    size="small"
                                                    autoFocus
                                                    defaultValue={project.draft.title || ugcProjectTitle(project, "")}
                                                    placeholder={t("ugc.style.titlePlaceholder")}
                                                    onClick={(event) => event.stopPropagation()}
                                                    onBlur={(event) => {
                                                        setDraft({ title: event.target.value.trim() }, id);
                                                        setRenaming(null);
                                                    }}
                                                    onPressEnter={(event) => {
                                                        setDraft({ title: (event.target as HTMLInputElement).value.trim() }, id);
                                                        setRenaming(null);
                                                    }}
                                                />
                                            ) : (
                                                <span className="block truncate text-sm font-medium">{ugcProjectTitle(project, t("ugc.untitled"))}</span>
                                            )}
                                            <span className="flex gap-2 text-[11px]">
                                                {statusLabel(project)}
                                                <span className="text-stone-400">{relativeTime(project.updatedAt, i18n.language)}</span>
                                            </span>
                                        </span>
                                    </button>
                                    <div className="flex shrink-0 opacity-70 transition group-hover:opacity-100 focus-within:opacity-100">
                                        <Tooltip title={t("ugc.projects.rename")}>
                                            <Button size="small" type="text" icon={<Pencil className="size-3.5" />} onClick={() => setRenaming(id)} aria-label={t("ugc.projects.rename")} />
                                        </Tooltip>
                                        <Tooltip title={t("ugc.projects.duplicate")}>
                                            <Button
                                                size="small"
                                                type="text"
                                                icon={<Copy className="size-3.5" />}
                                                onClick={() => {
                                                    duplicateProject(id);
                                                    setListOpen(false);
                                                }}
                                                aria-label={t("ugc.projects.duplicate")}
                                            />
                                        </Tooltip>
                                        <Popconfirm title={t("ugc.projects.deleteConfirm")} okText={t("ugc.remove")} cancelText={t("ugc.cancel")} okButtonProps={{ danger: true }} onConfirm={() => deleteProject(id)}>
                                            <Button size="small" type="text" danger icon={<Trash2 className="size-3.5" />} aria-label={t("ugc.remove")} />
                                        </Popconfirm>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                }
            >
                <Button className="max-w-[min(60vw,320px)]" icon={<Film className="size-4" />}>
                    <span className="truncate">{current ? ugcProjectTitle(current, t("ugc.untitled")) : t("ugc.untitled")}</span>
                    <span className="text-stone-400">· {order.length}</span>
                    <ChevronDown className="size-3.5" />
                </Button>
            </Popover>
            <Popover
                open={newOpen}
                onOpenChange={setNewOpen}
                trigger="click"
                placement="bottomLeft"
                content={
                    <div className="flex w-72 flex-col gap-2">
                        <span className="text-sm font-medium">{t("ugc.projects.newTitle")}</span>
                        <Button
                            block
                            icon={<Plus className="size-4" />}
                            onClick={() => {
                                newProject();
                                setNewOpen(false);
                            }}
                        >
                            {t("ugc.projects.blank")}
                        </Button>
                        <Button
                            block
                            icon={<UserRound className="size-4" />}
                            disabled={!current}
                            onClick={() => {
                                newProject({ fromProject: currentId });
                                setNewOpen(false);
                            }}
                        >
                            {t("ugc.projects.samePerson")}
                        </Button>
                        {avatars.length ? (
                            <>
                                <span className="pt-1 text-xs text-stone-500">{t("ugc.projects.withAvatar")}</span>
                                <div className="grid grid-cols-4 gap-2">
                                    {avatars.slice(0, 8).map((avatar) => (
                                        <button
                                            key={avatar.id}
                                            type="button"
                                            className="flex flex-col items-center gap-1 rounded-lg p-1 text-[11px] hover:bg-stone-100 dark:hover:bg-stone-800"
                                            onClick={() => {
                                                newProject({ avatarId: avatar.id });
                                                setNewOpen(false);
                                            }}
                                        >
                                            <img src={avatar.images[0]?.url} alt="" className="size-12 rounded-full object-cover" />
                                            <span className="w-full truncate text-center">{avatar.name}</span>
                                        </button>
                                    ))}
                                </div>
                            </>
                        ) : null}
                    </div>
                }
            >
                <Button type="primary" icon={<Plus className="size-4" />}>
                    {t("ugc.projects.new")}
                </Button>
            </Popover>
        </div>
    );
}
