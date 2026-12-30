// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Fish Audio voice picker: search its library (title, language, own voices), play the sample, paste an ID and clone a voice.
// 1.9.100: “See full voice gallery” button (FishVoiceGallery).
import { Button, Input, Select, Switch, Tooltip, message } from "antd";
import { Copy, LayoutGrid, Mic, Play, Search, Square } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { FishCloneVoiceModal } from "@/components/audio/fish-clone-voice-modal";
import { FishVoiceGallery } from "@/components/audio/fish-voice-gallery";
import { relayAvailable } from "@/lib/api-relay";
import { FISH_VOICE_LANGUAGES, fetchFishBalance, fetchFishVoice, isFishVoiceId, searchFishVoices, useFishVoiceStore, type FishBalance, type FishVoice } from "@/lib/providers/fish-audio";

type Props = {
    channel: { baseUrl: string; apiKey: string };
    value: string;
    onChange: (voiceId: string) => void;
    /** Selected model (to warn about balance with paid models) */
    model?: string;
    compact?: boolean;
    /** Initial language for the gallery filter (e.g. the UGC script's); defaults to the picker's */
    galleryLanguage?: string;
};

export function FishVoicePicker({ channel, value, onChange, model, compact, galleryLanguage }: Props) {
    const { t, i18n } = useTranslation();
    const cache = useFishVoiceStore((state) => state.voices);
    const recent = useFishVoiceStore((state) => state.recent);
    const [title, setTitle] = useState("");
    const [language, setLanguage] = useState<string>(() => (i18n.language || "es").slice(0, 2));
    const [own, setOwn] = useState(false);
    const [loading, setLoading] = useState(false);
    const [results, setResults] = useState<FishVoice[]>([]);
    const [total, setTotal] = useState<number | null>(null);
    const [manual, setManual] = useState("");
    const [balance, setBalance] = useState<FishBalance | null | undefined>(undefined);
    const credit = balance === undefined ? undefined : balance === null ? null : balance.total;
    const [playing, setPlaying] = useState<string | null>(null);
    const [cloneOpen, setCloneOpen] = useState(false);
    const [galleryOpen, setGalleryOpen] = useState(false);
    const [relay, setRelay] = useState<boolean | null>(null);
    useEffect(() => {
        let alive = true;
        relayAvailable().then((ok) => alive && setRelay(ok));
        return () => {
            alive = false;
        };
    }, []);
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const selected = isFishVoiceId(value) ? cache[value.toLowerCase()] : undefined;
    const freeModel = /free/i.test(model || "");

    useEffect(() => {
        let alive = true;
        fetchFishBalance(channel).then((b) => alive && setBalance(b)).catch(() => alive && setBalance(null));
        return () => {
            alive = false;
        };
    }, [channel.apiKey, channel.baseUrl]);

    // If a selected voice has no cached name, its details are fetched
    useEffect(() => {
        if (!isFishVoiceId(value) || cache[value.toLowerCase()]) return;
        fetchFishVoice(channel, value.toLowerCase()).catch(() => undefined);
    }, [value, cache, channel]);

    const search = async (page = 1) => {
        setLoading(true);
        try {
            const result = await searchFishVoices(channel, { title, language: own ? undefined : language || undefined, self: own, page, pageSize: 20 });
            setResults(result.voices);
            setTotal(result.total);
        } catch (error) {
            message.error(error instanceof Error ? error.message : String(error));
        } finally {
            setLoading(false);
        }
    };

    const stop = () => {
        audioRef.current?.pause();
        audioRef.current = null;
        setPlaying(null);
    };
    const play = (voice: FishVoice) => {
        if (!voice.sample) return;
        if (playing === voice.id) return stop();
        stop();
        const audio = new Audio(voice.sample);
        audioRef.current = audio;
        setPlaying(voice.id);
        audio.onended = () => setPlaying(null);
        audio.onerror = () => {
            setPlaying(null);
            message.warning(t("fishAudio.sampleFailed"));
        };
        void audio.play().catch(() => setPlaying(null));
    };
    useEffect(() => stop, []);

    const choose = (id: string) => {
        useFishVoiceStore.getState().markUsed(id);
        onChange(id.toLowerCase());
    };

    const useManual = () => {
        const id = manual.trim().toLowerCase();
        if (!isFishVoiceId(id)) return message.error(t("fishAudio.invalidId"));
        choose(id);
        setManual("");
    };

    const recentVoices = useMemo(() => recent.map((id) => cache[id]).filter((v): v is FishVoice => Boolean(v)).slice(0, 6), [recent, cache]);
    const languageOptions = FISH_VOICE_LANGUAGES.map((code) => ({ value: code, label: t(`fishAudio.languages.${code}`, { defaultValue: code }) }));

    const row = (voice: FishVoice) => {
        const active = value.toLowerCase() === voice.id;
        return (
            <div key={voice.id} className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left ${active ? "border-current/60" : "border-transparent"}`}>
                <button type="button" className="min-w-0 flex-1 cursor-pointer text-left" onClick={() => choose(voice.id)} onMouseDown={(event) => event.stopPropagation()}>
                    <div className="truncate text-sm font-medium">
                        {voice.title}
                        {voice.own ? <span className="ml-1 text-[10px] uppercase opacity-60">{t("fishAudio.own")}</span> : null}
                    </div>
                    <div className="truncate text-[11px] opacity-70">{[voice.languages.join("/"), voice.tags.slice(0, 4).join(", "), voice.author].filter(Boolean).join(" · ")}</div>
                </button>
                {voice.sample ? (
                    <Button size="small" type="text" icon={playing === voice.id ? <Square className="size-3.5" /> : <Play className="size-3.5" />} onMouseDown={(event) => event.stopPropagation()} onClick={() => play(voice)} />
                ) : null}
            </div>
        );
    };

    return (
        <div className="space-y-2.5" onMouseDown={(event) => event.stopPropagation()}>
            <div className="rounded-lg border border-current/20 px-2 py-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                    <span className="truncate">
                        {t("fishAudio.selected")}: <b>{selected ? selected.title : isFishVoiceId(value) ? `${value.slice(0, 8)}…` : t("fishAudio.none")}</b>
                    </span>
                    {isFishVoiceId(value) ? (
                        <Tooltip title={value}>
                            <Button size="small" type="text" icon={<Copy className="size-3.5" />} onClick={() => void navigator.clipboard?.writeText(value)} />
                        </Tooltip>
                    ) : null}
                </div>
                {relay === false ? <div className="mt-1 rounded-md bg-amber-500/15 px-1.5 py-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">{t("fishAudio.relayWarning")}</div> : null}
                {credit !== undefined ? (
                    <div className={`mt-0.5 ${credit === 0 && !freeModel ? "font-medium" : "opacity-70"}`}>
                        {credit === null || !balance
                            ? t("fishAudio.creditUnknown")
                            : balance.packageBalance > 0
                              ? t("fishAudio.creditPlan", { credit: balance.apiCredit.toLocaleString(i18n.language), plan: balance.packageType || "", packageBalance: balance.packageBalance.toLocaleString(i18n.language) })
                              : t("fishAudio.credit", { credit: balance.total.toLocaleString(i18n.language) })}
                        {credit === 0 && !freeModel ? ` · ${t("fishAudio.noCreditHint")}` : ""}
                    </div>
                ) : null}
            </div>
            {recentVoices.length && !results.length ? (
                <div>
                    <div className="mb-1 text-[11px] uppercase tracking-wide opacity-60">{t("fishAudio.recent")}</div>
                    <div className="space-y-1">{recentVoices.map(row)}</div>
                </div>
            ) : null}
            <Button size="small" block type="dashed" icon={<LayoutGrid className="size-3.5" />} onClick={() => setGalleryOpen(true)}>
                {t("fishAudio.gallery.open")}
            </Button>
            <FishVoiceGallery open={galleryOpen} onClose={() => setGalleryOpen(false)} channel={channel} value={value} onChoose={choose} initialLanguage={galleryLanguage || language} />
            <div className="flex flex-wrap items-center gap-1.5">
                <Input size="small" className="min-w-[120px] flex-1" value={title} placeholder={t("fishAudio.searchPlaceholder")} onChange={(event) => setTitle(event.target.value)} onPressEnter={() => void search()} />
                <Select size="small" className="w-[92px]" value={language} options={languageOptions} onChange={setLanguage} disabled={own} />
                <Tooltip title={t("fishAudio.ownOnly")}>
                    <label className="flex cursor-pointer items-center gap-1 text-[11px]">
                        <Switch size="small" checked={own} onChange={setOwn} aria-label={t("fishAudio.ownOnly")} />
                        <span>{t("fishAudio.own")}</span>
                    </label>
                </Tooltip>
                <Button size="small" icon={<Search className="size-3.5" />} loading={loading} onClick={() => void search()}>
                    {compact ? null : t("fishAudio.search")}
                </Button>
            </div>
            {results.length ? (
                <div>
                    <div className="mb-1 text-[11px] opacity-60">{t("fishAudio.results", { count: results.length, total: total ?? results.length })}</div>
                    <div className="thin-scrollbar max-h-[200px] space-y-1 overflow-y-auto pr-1">{results.map(row)}</div>
                </div>
            ) : total === 0 ? (
                <div className="text-xs opacity-70">{t("fishAudio.noResults")}</div>
            ) : null}
            <div className="flex items-center gap-1.5">
                <Input size="small" className="flex-1 font-mono" value={manual} placeholder={t("fishAudio.pasteId")} onChange={(event) => setManual(event.target.value)} onPressEnter={useManual} />
                <Button size="small" onClick={useManual}>
                    {t("fishAudio.useId")}
                </Button>
            </div>
            <div>
                <Button size="small" icon={<Mic className="size-3.5" />} onClick={() => setCloneOpen(true)}>
                    {t("fishAudio.clone")}
                </Button>
                <FishCloneVoiceModal open={cloneOpen} onClose={() => setCloneOpen(false)} onDone={(id) => choose(id)} />
            </div>
        </div>
    );
}
