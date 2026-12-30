// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Full Fish Audio voice gallery (1.9.100): Library or My voices, search by name, language, order and tags
// most frequent; cards with cover (plays the sample), author, languages, uses and tags. “Load more” 24 at a time.
// Only documented parameters of `GET /model`.
import { Button, Input, Modal, Segmented, Select, Spin, Tag } from "antd";
import { Check, Play, Search, Square, UserRound } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { FISH_VOICE_LANGUAGES, searchFishVoices, useFishVoiceStore, type FishVoice, type FishVoiceSearch } from "@/lib/providers/fish-audio";

const PAGE_SIZE = 24;
const ALL_LANGUAGES = "__all__";

type SortBy = NonNullable<FishVoiceSearch["sortBy"]>;
type Scope = "library" | "own";

function initials(title: string) {
    return title
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((word) => word[0]?.toUpperCase())
        .join("");
}

/** Voice cover (cover_image); if missing or failing to load, the name's initials. */
function VoiceCover({ voice }: { voice: FishVoice }) {
    const [failed, setFailed] = useState(false);
    if (voice.cover && !failed) return <img src={voice.cover} alt="" loading="lazy" className="size-full object-cover" onError={() => setFailed(true)} />;
    return <span className="text-sm font-semibold text-stone-500">{initials(voice.title) || <UserRound className="size-4" />}</span>;
}

type Props = {
    open: boolean;
    onClose: () => void;
    channel: { baseUrl: string; apiKey: string };
    /** Currently chosen voice (marked as “Chosen”) */
    value: string;
    onChoose: (voiceId: string) => void;
    /** Initial filter language (defaults to the script's or the interface's) */
    initialLanguage?: string;
};

export function FishVoiceGallery({ open, onClose, channel, value, onChoose, initialLanguage }: Props) {
    const { t, i18n } = useTranslation();
    const [titleInput, setTitleInput] = useState("");
    const [title, setTitle] = useState("");
    const [language, setLanguage] = useState<string>(ALL_LANGUAGES);
    const [tag, setTag] = useState<string | null>(null);
    const [sortBy, setSortBy] = useState<SortBy>("task_count");
    const [scope, setScope] = useState<Scope>("library");
    const [voices, setVoices] = useState<FishVoice[]>([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(1);
    const [reachedEnd, setReachedEnd] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [playing, setPlaying] = useState<string | null>(null);
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const requestRef = useRef(0);
    const tagCountsRef = useRef(new Map<string, number>());
    const [topTags, setTopTags] = useState<string[]>([]);

    // On open: script language (or interface language) if Fish has it; otherwise “All”
    useEffect(() => {
        if (!open) return;
        const code = (initialLanguage || i18n.language || "es").slice(0, 2).toLowerCase();
        setLanguage(FISH_VOICE_LANGUAGES.includes(code) ? code : ALL_LANGUAGES);
    }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

    const stop = useCallback(() => {
        audioRef.current?.pause();
        audioRef.current = null;
        setPlaying(null);
    }, []);
    useEffect(() => {
        if (!open) stop();
    }, [open, stop]);
    useEffect(() => stop, [stop]);

    const load = useCallback(
        async (nextPage: number) => {
            const requestId = ++requestRef.current;
            setLoading(true);
            setError("");
            try {
                const own = scope === "own";
                const result = await searchFishVoices(channel, {
                    title: title || undefined,
                    language: own || language === ALL_LANGUAGES ? undefined : language,
                    tag: own ? undefined : tag || undefined,
                    self: own,
                    sortBy,
                    page: nextPage,
                    pageSize: PAGE_SIZE,
                });
                // A response from an earlier search does not overwrite the current one
                if (requestId !== requestRef.current) return;
                setVoices((prev) => (nextPage === 1 ? result.voices : [...prev, ...result.voices.filter((voice) => !prev.some((item) => item.id === voice.id))]));
                // Most frequent tags among the seen voices → filter
                for (const voice of result.voices) for (const voiceTag of voice.tags) tagCountsRef.current.set(voiceTag, (tagCountsRef.current.get(voiceTag) || 0) + 1);
                setTopTags(
                    [...tagCountsRef.current.entries()]
                        .sort((a, b) => b[1] - a[1])
                        .slice(0, 16)
                        .map(([name]) => name),
                );
                setTotal(result.total);
                setPage(nextPage);
                // Fish's `total` doesn't reflect the tag filter: stop when an incomplete page arrives (1.9.101)
                setReachedEnd(result.voices.length < PAGE_SIZE);
            } catch (err) {
                if (requestId === requestRef.current) setError(err instanceof Error ? err.message : String(err));
            } finally {
                if (requestId === requestRef.current) setLoading(false);
            }
        },
        [channel, title, language, tag, sortBy, scope],
    );

    useEffect(() => {
        if (open) void load(1);
    }, [open, load]);

    const play = (voice: FishVoice) => {
        if (!voice.sample) return;
        if (playing === voice.id) return stop();
        stop();
        const audio = new Audio(voice.sample);
        audioRef.current = audio;
        setPlaying(voice.id);
        audio.onended = () => setPlaying(null);
        audio.onerror = () => setPlaying(null);
        void audio.play().catch(() => setPlaying(null));
    };

    const choose = (voice: FishVoice) => {
        useFishVoiceStore.getState().markUsed(voice.id);
        onChoose(voice.id.toLowerCase());
        stop();
        onClose();
    };

    const languageOptions = useMemo(() => [{ value: ALL_LANGUAGES, label: t("fishAudio.gallery.allLanguages") }, ...FISH_VOICE_LANGUAGES.map((code) => ({ value: code, label: t(`fishAudio.languages.${code}`, { defaultValue: code }) }))], [t]);
    const hasMore = voices.length < total && !reachedEnd;
    const own = scope === "own";

    return (
        <Modal open={open} onCancel={onClose} footer={null} width={960} centered destroyOnHidden title={t("fishAudio.gallery.title")} styles={{ body: { paddingTop: 4 } }}>
            <div className="flex flex-col gap-3" onMouseDown={(event) => event.stopPropagation()}>
                <div className="flex flex-wrap items-center gap-2">
                    <Segmented
                        size="small"
                        value={scope}
                        onChange={(next) => setScope(next as Scope)}
                        options={[
                            { value: "library", label: t("fishAudio.gallery.library") },
                            { value: "own", label: t("fishAudio.gallery.mine") },
                        ]}
                    />
                    <Input
                        size="small"
                        allowClear
                        className="min-w-[160px] flex-1"
                        prefix={<Search className="size-3.5 text-stone-400" />}
                        value={titleInput}
                        placeholder={t("fishAudio.gallery.searchPlaceholder")}
                        onChange={(event) => {
                            setTitleInput(event.target.value);
                            if (!event.target.value) setTitle("");
                        }}
                        onPressEnter={() => setTitle(titleInput.trim())}
                    />
                    <Select size="small" className="w-[130px]" value={language} options={languageOptions} onChange={setLanguage} disabled={own} aria-label={t("fishAudio.gallery.language")} />
                    <Select
                        size="small"
                        className="w-[150px]"
                        value={sortBy}
                        onChange={setSortBy}
                        aria-label={t("fishAudio.gallery.sort")}
                        options={[
                            { value: "task_count", label: t("fishAudio.gallery.sortPopular") },
                            { value: "score", label: t("fishAudio.gallery.sortScore") },
                            { value: "created_at", label: t("fishAudio.gallery.sortNew") },
                        ]}
                    />
                </div>
                {!own && topTags.length ? (
                    <div className="flex flex-wrap items-center gap-1">
                        <span className="mr-1 text-[11px] text-stone-500">{t("fishAudio.gallery.tags")}</span>
                        {tag && !topTags.includes(tag) ? (
                            <Tag.CheckableTag checked onChange={() => setTag(null)}>
                                {tag}
                            </Tag.CheckableTag>
                        ) : null}
                        {topTags.map((name) => (
                            <Tag.CheckableTag key={name} checked={tag === name} onChange={(checked) => setTag(checked ? name : null)}>
                                {name}
                            </Tag.CheckableTag>
                        ))}
                    </div>
                ) : null}
                <div className="flex items-center justify-between text-[11px] text-stone-500">
                    <span>{loading && page === 1 ? t("fishAudio.gallery.loading") : t("fishAudio.gallery.count", { shown: voices.length.toLocaleString(i18n.language), total: total.toLocaleString(i18n.language) })}</span>
                    {tag || title ? (
                        <button
                            type="button"
                            className="underline"
                            onClick={() => {
                                setTag(null);
                                setTitleInput("");
                                setTitle("");
                            }}
                        >
                            {t("fishAudio.gallery.clear")}
                        </button>
                    ) : null}
                </div>
                {error ? <div className="rounded-md bg-red-50 px-2 py-1.5 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">{error}</div> : null}
                <div className="thin-scrollbar max-h-[58vh] overflow-y-auto pr-1">
                    {voices.length ? (
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                            {voices.map((voice) => {
                                const chosen = value.toLowerCase() === voice.id.toLowerCase();
                                return (
                                    <div
                                        key={voice.id}
                                        className={`flex gap-2.5 rounded-xl border p-2 transition ${chosen ? "border-[var(--brand,#9a6b12)] bg-amber-50/60 dark:bg-amber-950/20" : "border-stone-200 hover:border-stone-300 dark:border-stone-800 dark:hover:border-stone-700"}`}
                                        data-voice-id={voice.id}
                                    >
                                        {/* The cover plays the sample */}
                                        <button
                                            type="button"
                                            onClick={() => play(voice)}
                                            disabled={!voice.sample}
                                            className="relative flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-stone-100 dark:bg-stone-800"
                                            aria-label={t("fishAudio.gallery.listen", { name: voice.title })}
                                            title={voice.sample ? t("fishAudio.gallery.listen", { name: voice.title }) : t("fishAudio.gallery.noSample")}
                                        >
                                            <VoiceCover voice={voice} />
                                            {voice.sample ? <span className="absolute inset-0 flex items-center justify-center bg-black/25 text-white opacity-90">{playing === voice.id ? <Square className="size-4" /> : <Play className="size-4" />}</span> : null}
                                        </button>
                                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                                            <span className="truncate text-sm font-medium" title={voice.title}>
                                                {voice.title}
                                            </span>
                                            <span className="truncate text-[11px] text-stone-500">
                                                {[voice.author, voice.languages.map((code) => code.toUpperCase()).join("/"), voice.taskCount ? t("fishAudio.gallery.uses", { n: voice.taskCount.toLocaleString(i18n.language) }) : ""].filter(Boolean).join(" · ")}
                                            </span>
                                            {voice.tags.length ? <span className="truncate text-[11px] text-stone-400">{voice.tags.slice(0, 4).join(", ")}</span> : null}
                                            <div className="mt-auto flex justify-end">
                                                <Button size="small" type={chosen ? "default" : "primary"} icon={chosen ? <Check className="size-3.5" /> : undefined} onClick={() => choose(voice)}>
                                                    {chosen ? t("fishAudio.gallery.chosen") : t("fishAudio.gallery.choose")}
                                                </Button>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    ) : loading ? (
                        <div className="flex justify-center py-10">
                            <Spin />
                        </div>
                    ) : error ? null : (
                        <div className="py-10 text-center text-sm text-stone-500">{t("fishAudio.noResults")}</div>
                    )}
                    {hasMore && voices.length ? (
                        <div className="flex justify-center py-3">
                            <Button loading={loading} onClick={() => void load(page + 1)}>
                                {t("fishAudio.gallery.more")}
                            </Button>
                        </div>
                    ) : null}
                </div>
            </div>
        </Modal>
    );
}
