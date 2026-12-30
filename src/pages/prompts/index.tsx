// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
import { ChevronDown, ChevronRight, Search, SlidersHorizontal, X } from "lucide-react";
import { type UIEvent, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { App, Badge, Button, Drawer, Empty, Input, Spin, Tag, Tooltip } from "antd";
import { useTranslation } from "react-i18next";

import { PromptCard, type PromptUseType } from "@/components/prompts/prompt-card";
import { usePromptList } from "@/components/prompts/use-prompt-list";
import { PromptDetailDialog } from "./components/prompt-detail-dialog";
import { useCopyText } from "@/hooks/use-copy-text";
import { setInsertRequest } from "@/lib/canvas/canvas-insert-request";
import { FACET_ORDER, facetLabel, HIDDEN_TAGS, tagHint } from "@/lib/prompts/cinema-glossary";
import { cn } from "@/lib/utils";
import { useAssetStore } from "@/stores/use-asset-store";
import { useMyPromptsStore } from "@/stores/use-my-prompts-store";
import { useCanvasStore } from "@/stores/canvas/use-canvas-store";
import { ALL_PROMPTS_OPTION, fetchPrompts, type Prompt } from "@/services/api/prompts";

type Facet = { name: string; tags: Array<{ tag: string; count: number }> };

/** Groups tags by facet (the "description" of each built-in prompt) with a count. */
function buildFacets(items: Prompt[]): Facet[] {
    const map = new Map<string, Map<string, number>>();
    const other = new Map<string, number>();
    for (const item of items) {
        const facet = item.description && FACET_ORDER.includes(item.description) ? item.description : "";
        for (const tag of item.tags) {
            if (HIDDEN_TAGS.has(tag) || tag === facet) continue;
            const bucket = facet ? (map.get(facet) ?? map.set(facet, new Map()).get(facet)!) : other;
            bucket.set(tag, (bucket.get(tag) || 0) + 1);
        }
    }
    const facets: Facet[] = FACET_ORDER.filter((name) => map.has(name)).map((name) => ({ name, tags: [...map.get(name)!].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)) }));
    if (other.size) facets.push({ name: "", tags: [...other].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)) });
    return facets;
}

export default function PromptsPage() {
    const { message } = App.useApp();
    const { t, i18n } = useTranslation();
    const navigate = useNavigate();
    const [titleKeyword, setTitleKeyword] = useState("");
    const [selectedTags, setSelectedTags] = useState<string[]>([]);
    const [selectedCategory, setSelectedCategory] = useState(ALL_PROMPTS_OPTION);
    const [selectedPrompt, setSelectedPrompt] = useState<Prompt | null>(null);
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
    const [allItems, setAllItems] = useState<Prompt[]>([]);
    const addAsset = useAssetStore((state) => state.addAsset);
    const removeMyPrompt = useMyPromptsStore((state) => state.removePrompt);
    const canvases = useCanvasStore((state) => state.projects);
    const createCanvas = useCanvasStore((state) => state.createProject);
    const copyText = useCopyText();
    const locale = i18n.resolvedLanguage;
    const { query, items: promptItems, categories: promptCategoryOptions, total: totalPrompts } = usePromptList({ keyword: titleKeyword, tags: selectedTags, category: selectedCategory });

    // full catalog (no filters) to build the facets with stable counts
    useEffect(() => {
        let alive = true;
        void fetchPrompts({ keyword: "", tag: [], category: ALL_PROMPTS_OPTION, page: 1, pageSize: 500 })
            .then((result) => alive && setAllItems(result.items))
            .catch(() => undefined);
        return () => {
            alive = false;
        };
    }, []);
    const facets = useMemo(() => buildFacets(allItems.filter((item) => selectedCategory === ALL_PROMPTS_OPTION || item.category === selectedCategory)), [allItems, selectedCategory]);

    useEffect(() => {
        if (query.isError) message.error(query.error instanceof Error ? query.error.message : t("prompts.loadFailed"));
    }, [message, query.error, query.isError, t]);

    const toggleTag = (tag: string) => setSelectedTags((items) => (items.includes(tag) ? items.filter((item) => item !== tag) : [...items, tag]));
    const clearFilters = () => {
        setSelectedTags([]);
        setSelectedCategory(ALL_PROMPTS_OPTION);
        setTitleKeyword("");
    };
    const activeCount = selectedTags.length + (selectedCategory !== ALL_PROMPTS_OPTION ? 1 : 0);

    const deleteMyPrompt = (item: Prompt) => {
        removeMyPrompt(item.id);
        setSelectedPrompt(null);
        setAllItems((items) => items.filter((entry) => entry.id !== item.id));
        void query.refetch();
        message.success(t("prompts.deletedMine"));
    };

    const savePromptAsset = (item: Prompt) => {
        addAsset({ kind: "text", title: item.title, coverUrl: item.coverUrl, tags: item.tags, source: item.category, data: { content: item.prompt }, metadata: { source: "prompt-library", promptId: item.id, githubUrl: item.githubUrl } });
        message.success(t("common.addedToAssets"));
    };

    /** Creates a node with the prompt in the last open canvas (or in a new one) and navigates to it. */
    const usePrompt = (item: Prompt, type: PromptUseType) => {
        const recent = [...canvases].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0];
        const canvasId = recent?.id || createCanvas(t("canvas.defaultTitle", { count: canvases.length + 1 }));
        setInsertRequest({ type, prompt: item.prompt, title: item.title, canvasId });
        setSelectedPrompt(null);
        message.success(t("prompts.usedInCanvas", { name: recent?.title || t("canvas.defaultTitle", { count: canvases.length + 1 }) }));
        navigate(`/canvas/${canvasId}`);
    };

    const handleListScroll = (event: UIEvent<HTMLDivElement>) => {
        const target = event.currentTarget;
        if (query.hasNextPage && !query.isFetchingNextPage && target.scrollTop + target.clientHeight >= target.scrollHeight - 160) void query.fetchNextPage();
    };

    const filters = (
        <div className="space-y-5">
            {promptCategoryOptions.length > 2 ? (
                <div>
                    <div className="mb-2 text-xs font-semibold uppercase tracking-widest text-stone-400 dark:text-stone-500">{t("prompts.category")}</div>
                    <div className="flex flex-wrap gap-1.5">
                        {promptCategoryOptions.map((option) => (
                            <Tag.CheckableTag key={option} checked={selectedCategory === option} className={cn("prompt-filter-tag", selectedCategory === option && "is-active")} onChange={() => setSelectedCategory(option)}>
                                {option === ALL_PROMPTS_OPTION ? t("common.all") : option}
                            </Tag.CheckableTag>
                        ))}
                    </div>
                </div>
            ) : null}
            {facets.map((facet) => {
                const key = facet.name || "other";
                const isCollapsed = collapsed[key];
                const activeInFacet = facet.tags.filter((entry) => selectedTags.includes(entry.tag)).length;
                return (
                    <div key={key}>
                        <button type="button" className="mb-2 flex w-full items-center gap-1 text-left text-xs font-semibold uppercase tracking-widest text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200" onClick={() => setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }))} aria-expanded={!isCollapsed}>
                            {isCollapsed ? <ChevronRight className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                            <span className="flex-1">{facet.name ? facetLabel(facet.name, locale) : t("prompts.otherTags")}</span>
                            {activeInFacet ? <span className="rounded-full bg-[var(--brand)] px-1.5 text-[10px] text-[color:var(--brand-foreground)]">{activeInFacet}</span> : <span className="text-[10px] font-normal opacity-60">{facet.tags.length}</span>}
                        </button>
                        {!isCollapsed ? (
                            <div className="flex flex-wrap gap-1.5">
                                {facet.tags.map(({ tag, count }) => {
                                    const active = selectedTags.includes(tag);
                                    const hint = tagHint(tag, locale);
                                    return (
                                        <Tooltip key={tag} title={hint || undefined}>
                                            <Tag.CheckableTag checked={active} className={cn("prompt-filter-tag", active && "is-active")} onChange={() => toggleTag(tag)}>
                                                {tag} <span className="opacity-50">{count}</span>
                                            </Tag.CheckableTag>
                                        </Tooltip>
                                    );
                                })}
                            </div>
                        ) : null}
                    </div>
                );
            })}
        </div>
    );

    return (
        <div className="flex h-full flex-col overflow-hidden bg-background text-stone-800 dark:text-stone-100">
            <main className="min-h-0 flex-1 overflow-y-auto bg-background px-4 pb-24 pt-6 sm:px-6 lg:pt-8" onScroll={handleListScroll}>
                <div className="mx-auto max-w-7xl">
                    <div className="flex flex-wrap items-end justify-between gap-4">
                        <div>
                            <p className="text-xs uppercase tracking-wide text-stone-500">{t("prompts.library")}</p>
                            <h1 className="mt-2 text-3xl font-semibold text-stone-950 dark:text-stone-100">{t("prompts.title")}</h1>
                            <p className="mt-1 max-w-2xl text-sm text-stone-500 dark:text-stone-400">{t("prompts.subtitle", { count: allItems.length || totalPrompts })}</p>
                        </div>
                        <div className="lg:hidden">
                            <Button icon={<SlidersHorizontal className="size-4" />} onClick={() => setFiltersOpen(true)}>
                                {t("prompts.filters")}
                                {activeCount ? <Badge count={activeCount} size="small" className="ml-1" /> : null}
                            </Button>
                        </div>
                    </div>
                    <div className="mt-5 grid items-start gap-5 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-6">
                        <aside className="thin-scrollbar hidden lg:sticky lg:top-0 lg:block lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:border-r lg:border-stone-200 lg:pb-8 lg:pr-5 dark:lg:border-stone-800">{filters}</aside>
                        <section className="min-w-0">
                            <Input size="large" allowClear prefix={<Search className="size-4 text-stone-400" />} value={titleKeyword} placeholder={t("prompts.search")} onChange={(event) => setTitleKeyword(event.target.value)} aria-label={t("prompts.search")} />
                            {activeCount || titleKeyword ? (
                                <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs" aria-live="polite">
                                    <span className="text-stone-500">{t("prompts.activeFilters", { count: promptItems.length })}</span>
                                    {selectedCategory !== ALL_PROMPTS_OPTION ? (
                                        <Tag closable onClose={() => setSelectedCategory(ALL_PROMPTS_OPTION)} className="m-0">
                                            {selectedCategory}
                                        </Tag>
                                    ) : null}
                                    {selectedTags.map((tag) => (
                                        <Tag key={tag} closable onClose={() => toggleTag(tag)} className="m-0">
                                            {tag}
                                        </Tag>
                                    ))}
                                    <Button type="link" size="small" icon={<X className="size-3" />} onClick={clearFilters}>
                                        {t("prompts.clearFilters")}
                                    </Button>
                                </div>
                            ) : null}
                            {query.isLoading ? (
                                <div className="flex h-60 items-center justify-center">
                                    <Spin />
                                </div>
                            ) : (
                                <div className="mt-5">
                                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                                        {promptItems.map((item) => (
                                            <PromptCard key={`${item.sourceId}:${item.id}`} item={item} onOpen={() => setSelectedPrompt(item)} onCopy={() => copyText(item.prompt, t("common.promptCopied"))} onSave={() => savePromptAsset(item)} onUse={(type) => usePrompt(item, type)} />
                                        ))}
                                    </div>
                                    {promptItems.length === 0 ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("prompts.empty")} className="py-16" /> : null}
                                </div>
                            )}
                            <div className="mt-6 text-center text-xs text-stone-500 dark:text-stone-400">{query.isFetchingNextPage ? t("prompts.loading") : query.hasNextPage ? t("prompts.loadMore") : promptItems.length > 0 ? t("prompts.end") : null}</div>
                        </section>
                    </div>
                </div>
            </main>

            <Drawer open={filtersOpen} onClose={() => setFiltersOpen(false)} title={t("prompts.filters")} placement="left" width={300}>
                {filters}
            </Drawer>

            <PromptDetailDialog prompt={selectedPrompt} onClose={() => setSelectedPrompt(null)} onCopy={(prompt) => copyText(prompt, t("common.promptCopied"))} onSaveAsset={savePromptAsset} onUse={(item, type) => usePrompt(item, type)} onDelete={deleteMyPrompt} />
        </div>
    );
}
