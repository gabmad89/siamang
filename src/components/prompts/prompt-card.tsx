// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
import { Copy, FileText, FolderPlus, Image as ImageIcon, Video, Wand2 } from "lucide-react";
import type { ReactNode } from "react";
import { Button, Card, Dropdown, Tag, Tooltip } from "antd";
import { useTranslation } from "react-i18next";

import { facetLabel, HIDDEN_TAGS, tagHint } from "@/lib/prompts/cinema-glossary";
import { formatPromptDate, type Prompt } from "@/services/api/prompts";

export type PromptUseType = "image" | "video";

export function PromptCard({
    item,
    onOpen,
    onCopy,
    onSave,
    onUse,
    actionLabel,
    actionIcon = <Copy className="size-3.5" />,
    actionType = "text",
    extraAction,
    compact = false,
}: {
    item: Prompt;
    onOpen: () => void;
    onCopy: () => void;
    onSave?: () => void;
    onUse?: (type: PromptUseType) => void;
    actionLabel?: string;
    actionIcon?: ReactNode;
    actionType?: "text" | "primary";
    extraAction?: ReactNode;
    compact?: boolean;
}) {
    const { i18n, t } = useTranslation();
    const locale = i18n.resolvedLanguage;
    const builtIn = item.sourceId === "utopia-cinema";
    const facet = item.description && facetLabel(item.description, locale) !== item.description ? item.description : "";
    const tags = item.tags.filter((tag) => !HIDDEN_TAGS.has(tag) && tag !== item.description);

    if (compact) {
        return (
            <Card hoverable className="group cursor-pointer overflow-hidden transition-transform duration-200 hover:-translate-y-1" styles={{ body: { padding: 0 } }} cover={<button type="button" className="block w-full cursor-pointer text-left" onClick={onOpen}>{item.coverUrl ? <img src={item.coverUrl} alt={item.title} className="aspect-square w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" loading="lazy" /> : <span className="grid aspect-square w-full place-items-center bg-stone-100 text-stone-400 dark:bg-stone-900 dark:text-stone-600"><FileText className="size-8" /></span>}</button>}>
                <button type="button" className="block w-full cursor-pointer text-left" onClick={onOpen}>
                    <div className="px-3 py-2.5">
                        <h2 className="line-clamp-1 text-sm font-semibold text-stone-950 dark:text-stone-100">{item.title}</h2>
                    </div>
                </button>
            </Card>
        );
    }

    const useMenu = {
        items: [
            { key: "image", icon: <ImageIcon className="size-4" />, label: t("prompts.useAsImage"), onClick: () => onUse?.("image") },
            { key: "video", icon: <Video className="size-4" />, label: t("prompts.useAsVideo"), onClick: () => onUse?.("video") },
        ],
    };

    return (
        <Card hoverable className="prompt-card group flex h-full flex-col overflow-hidden" styles={{ body: { display: "flex", flex: 1, flexDirection: "column", padding: 0 } }}>
            <button type="button" className="relative block w-full cursor-pointer text-left" onClick={onOpen} aria-label={item.title}>
                {item.coverUrl ? <img src={item.coverUrl} alt="" className="aspect-[4/3] w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" loading="lazy" /> : <span className="grid aspect-[4/3] w-full place-items-center bg-stone-100 text-stone-400 dark:bg-stone-900 dark:text-stone-600"><FileText className="size-8" /></span>}
                {facet ? <span className="absolute left-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-white backdrop-blur">{facetLabel(facet, locale)}</span> : null}
                {/* prompt excerpt on hover */}
                <span className="pointer-events-none absolute inset-x-0 bottom-0 line-clamp-3 bg-gradient-to-t from-black/80 to-black/0 px-3 pb-2 pt-8 text-[11px] leading-4 text-white opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">{item.prompt}</span>
            </button>
            <div className="flex flex-1 flex-col p-3">
                <button type="button" className="block w-full cursor-pointer text-left" onClick={onOpen}>
                    <h2 className="line-clamp-2 text-sm font-semibold leading-5 text-stone-950 dark:text-stone-100" title={item.title}>
                        {item.title}
                    </h2>
                </button>
                {!builtIn && item.updatedAt ? <span className="mt-1 text-[11px] text-stone-400 dark:text-stone-500">{formatPromptDate(item.updatedAt, locale)}</span> : null}
                {tags.length ? (
                    <div className="mt-2 flex flex-wrap gap-1">
                        {tags.slice(0, 4).map((tag) => (
                            <Tooltip key={tag} title={tagHint(tag, locale) || undefined}>
                                <Tag className="m-0 text-[11px]">{tag}</Tag>
                            </Tooltip>
                        ))}
                        {tags.length > 4 ? <span className="text-[11px] text-stone-400">+{tags.length - 4}</span> : null}
                    </div>
                ) : null}
                <div className="mt-auto flex items-center gap-1 pt-3">
                    {onUse ? (
                        <Dropdown menu={useMenu} trigger={["click"]}>
                            <Button type="primary" size="small" icon={<Wand2 className="size-3.5" />} className="flex-1">
                                {t("prompts.useInCanvas")}
                            </Button>
                        </Dropdown>
                    ) : (
                        <Button block={actionType === "primary"} type={actionType} size="small" icon={actionIcon} onClick={onCopy}>
                            {actionLabel || t("common.copy")}
                        </Button>
                    )}
                    {onUse ? (
                        <Tooltip title={t("common.copyPrompt")}>
                            <Button type="text" size="small" icon={<Copy className="size-3.5" />} onClick={onCopy} aria-label={t("common.copyPrompt")} />
                        </Tooltip>
                    ) : null}
                    {onSave ? (
                        <Tooltip title={t("common.addToAssets")}>
                            <Button type="text" size="small" icon={<FolderPlus className="size-3.5" />} onClick={onSave} aria-label={t("common.addToAssets")} />
                        </Tooltip>
                    ) : null}
                    {extraAction}
                </div>
            </div>
        </Card>
    );
}
