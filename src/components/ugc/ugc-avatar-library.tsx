// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// “My avatars” (1.9.96): “Save” stores the face (photos or invented person), voice, tone, speed, language and
// notes under a name. One click applies the avatar to the open video. They can be renamed (double click or pencil) and deleted
// (videos using it don't change). Round thumbnails (1.9.98).
import { Button, Input, Popconfirm, Popover, Tooltip } from "antd";
import { BookmarkPlus, Check, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { activePersons, useUgcAvatarStore, type UgcDraft } from "@/stores/use-ugc-avatar-store";

type Props = {
    draft: UgcDraft;
    onSaved?: (name: string) => void;
};

export function UgcAvatarLibrary({ draft, onSaved }: Props) {
    const { t } = useTranslation();
    const avatars = useUgcAvatarStore((state) => state.avatars);
    const { applyAvatar, saveAvatar, deleteAvatar, renameAvatar } = useUgcAvatarStore.getState();
    const [saveOpen, setSaveOpen] = useState(false);
    const [name, setName] = useState("");
    const [renaming, setRenaming] = useState<string | null>(null);
    const persons = activePersons(draft);
    const canSave = persons.length > 0 && !draft.avatarId;

    return (
        <div className="mb-3 rounded-lg border border-stone-200 bg-stone-50 p-2.5 dark:border-stone-800 dark:bg-stone-900">
            <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-stone-600 dark:text-stone-300">{t("ugc.avatars.title", { count: avatars.length })}</span>
                <Popover
                    open={saveOpen}
                    onOpenChange={(open) => {
                        setSaveOpen(open);
                        if (open) setName("");
                    }}
                    trigger="click"
                    placement="bottomRight"
                    content={
                        <form
                            className="flex w-64 flex-col gap-2"
                            onSubmit={(event) => {
                                event.preventDefault();
                                const finalName = name.trim() || t("ugc.avatars.defaultName", { n: avatars.length + 1 });
                                if (saveAvatar(finalName)) {
                                    setSaveOpen(false);
                                    onSaved?.(finalName);
                                }
                            }}
                        >
                            <span className="text-sm font-medium">{t("ugc.avatars.saveTitle")}</span>
                            <span className="text-xs text-stone-500">{t("ugc.avatars.saveHint")}</span>
                            <Input autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder={t("ugc.avatars.namePlaceholder")} maxLength={40} />
                            <Button type="primary" htmlType="submit">
                                {t("ugc.avatars.save")}
                            </Button>
                        </form>
                    }
                >
                    <Tooltip title={canSave ? "" : persons.length ? t("ugc.avatars.alreadySaved") : t("ugc.avatars.needPerson")}>
                        <Button size="small" icon={<BookmarkPlus className="size-3.5" />} disabled={!canSave}>
                            {t("ugc.avatars.saveShort")}
                        </Button>
                    </Tooltip>
                </Popover>
            </div>
            {avatars.length ? (
                <div className="thin-scrollbar flex gap-2 overflow-x-auto pb-1">
                    {avatars.map((avatar) => {
                        const active = draft.avatarId === avatar.id;
                        return (
                            <div key={avatar.id} className="group relative flex w-16 shrink-0 flex-col items-center gap-1">
                                <button
                                    type="button"
                                    onClick={() => applyAvatar(avatar.id)}
                                    className={`relative size-14 overflow-hidden rounded-full border-2 transition ${active ? "border-[var(--brand,#9a6b12)]" : "border-transparent hover:border-stone-300 dark:hover:border-stone-600"}`}
                                    aria-pressed={active}
                                    aria-label={t("ugc.avatars.use", { name: avatar.name })}
                                    title={t("ugc.avatars.use", { name: avatar.name })}
                                >
                                    <img src={avatar.images[0]?.url} alt="" className="size-full rounded-full object-cover" />
                                    {active ? (
                                        <span className="absolute inset-x-0 bottom-0 flex justify-center bg-[var(--brand,#9a6b12)] py-0.5 text-white">
                                            <Check className="size-3" />
                                        </span>
                                    ) : null}
                                </button>
                                {renaming === avatar.id ? (
                                    <Input
                                        size="small"
                                        autoFocus
                                        defaultValue={avatar.name}
                                        className="!w-16 !px-1 !text-[11px]"
                                        onBlur={(event) => {
                                            renameAvatar(avatar.id, event.target.value);
                                            setRenaming(null);
                                        }}
                                        onPressEnter={(event) => {
                                            renameAvatar(avatar.id, (event.target as HTMLInputElement).value);
                                            setRenaming(null);
                                        }}
                                    />
                                ) : (
                                    <span className="w-full truncate text-center text-[11px]" onDoubleClick={() => setRenaming(avatar.id)}>
                                        {avatar.name}
                                    </span>
                                )}
                                <div className="absolute -right-1.5 -top-1.5 flex flex-col gap-1">
                                    <button
                                        type="button"
                                        className="flex size-7 items-center justify-center rounded-full bg-white text-stone-700 shadow-md ring-1 ring-black/10 transition hover:scale-105 dark:bg-stone-800 dark:text-stone-200"
                                        onClick={() => setRenaming(avatar.id)}
                                        aria-label={t("ugc.avatars.rename")}
                                    >
                                        <Pencil className="size-3.5" />
                                    </button>
                                    <Popconfirm title={t("ugc.avatars.deleteConfirm", { name: avatar.name })} okText={t("ugc.remove")} cancelText={t("ugc.cancel")} okButtonProps={{ danger: true }} onConfirm={() => deleteAvatar(avatar.id)}>
                                        <button type="button" className="flex size-7 items-center justify-center rounded-full bg-white text-red-600 shadow-md ring-1 ring-black/10 transition hover:scale-105 dark:bg-stone-800" aria-label={t("ugc.remove")}>
                                            <Trash2 className="size-3.5" />
                                        </button>
                                    </Popconfirm>
                                </div>
                            </div>
                        );
                    })}
                </div>
            ) : (
                <p className="text-[11px] leading-4 text-stone-500">{t("ugc.avatars.empty")}</p>
            )}
        </div>
    );
}
