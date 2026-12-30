// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Chips and sheet ("i") for AUDIO models: function (voice / music / transcription), voices, formats, lyrics and voice cloning.
import { Popover } from "antd";
import { AudioLines, ExternalLink, FileText, Info, Mic, Music, UserRoundCheck } from "lucide-react";
import { useTranslation } from "react-i18next";

import { findAudioCapabilities, type AudioModelCapabilities } from "@/lib/models/audio-capabilities";

export function AudioCapabilityChips({ caps, className = "", muted = false, variant = "chips" }: { caps: AudioModelCapabilities | null; className?: string; muted?: boolean; variant?: "chips" | "inline" }) {
    const { t } = useTranslation();
    if (!caps) return null;
    const chips: Array<{ icon: React.ReactNode; text: string; title: string; off?: boolean; strong?: boolean }> = [];
    chips.push({ icon: caps.category === "music" ? <Music className="size-3" /> : caps.category === "tts" ? <Mic className="size-3" /> : <FileText className="size-3" />, text: t(`models.audio.category.${caps.category}`), title: t(`models.audio.category.${caps.category}`) });
    if (caps.voices.length) chips.push({ icon: <AudioLines className="size-3" />, text: t("models.audio.voicesCount", { count: caps.voices.length }), title: caps.voices.join(", ") });
    else if (caps.voiceLibrary) chips.push({ icon: <AudioLines className="size-3" />, text: t("models.audio.voiceLibrary"), title: t("models.audio.voiceLibraryTitle") });
    if (caps.lyrics) chips.push({ icon: <FileText className="size-3" />, text: t("models.audio.lyrics"), title: t("models.audio.lyricsTitle") });
    if (caps.durationRange) chips.push({ icon: <Music className="size-3" />, text: `${caps.durationRange.min}–${caps.durationRange.max} s`, title: t("models.audio.duration") });
    chips.push({
        icon: <UserRoundCheck className="size-3" />,
        text: caps.voiceClone === "no" ? t("models.audio.clone.no") : caps.voiceClone === "documented" ? t("models.audio.clone.documented") : t("models.audio.clone.available"),
        title: caps.voiceCloneHow ? t(`models.audio.cloneHow.${caps.voiceCloneHow}`) : t("models.audio.clone.noTitle"),
        off: caps.voiceClone === "no",
        strong: caps.voiceClone !== "no",
    });
    if (variant === "inline") {
        return (
            <span className={`inline-flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] leading-4 ${muted ? "opacity-45" : "opacity-70"} ${className}`}>
                {chips.map((chip, index) => (
                    <span key={index} title={chip.title} className={`inline-flex items-center gap-1 ${chip.off ? "opacity-40" : ""} ${chip.strong ? "text-[var(--brand)]" : ""}`}>
                        {index > 0 ? <span className="mr-0.5 opacity-40" aria-hidden>·</span> : null}
                        {chip.icon}
                        {chip.text ? <span>{chip.text}</span> : null}
                    </span>
                ))}
            </span>
        );
    }
    return (
        <span className={`inline-flex flex-wrap items-center gap-1 ${className}`}>
            {chips.map((chip, index) => (
                <span key={index} title={chip.title} className={`inline-flex items-center gap-0.5 rounded-md border border-current/15 px-1 py-px text-[10px] leading-4 ${chip.off || muted ? "opacity-40" : "opacity-80"} ${chip.strong ? "text-[var(--brand)]" : ""}`}>
                    {chip.icon}
                    {chip.text ? <span>{chip.text}</span> : null}
                </span>
            ))}
        </span>
    );
}

export function AudioModelInfoButton({ model, className = "" }: { model?: string; className?: string }) {
    const { t } = useTranslation();
    const caps = findAudioCapabilities(model);
    if (!caps) return null;
    return (
        <Popover content={<AudioModelInfoSheet caps={caps} />} trigger={["click", "hover"]} placement="top" overlayInnerStyle={{ padding: 0 }} getPopupContainer={() => document.body} mouseEnterDelay={0.35}>
            <button
                type="button"
                className={`inline-flex size-7 shrink-0 items-center justify-center rounded-full opacity-60 transition hover:opacity-100 ${className}`}
                aria-label={t("models.info.button", { model: caps.id })}
                title={t("models.info.button", { model: caps.id })}
                onMouseDown={(event) => event.stopPropagation()}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => event.stopPropagation()}
            >
                <Info className="size-4" />
            </button>
        </Popover>
    );
}

export function AudioModelInfoSheet({ caps }: { caps: AudioModelCapabilities }) {
    const { t } = useTranslation();
    const rows: Array<{ label: string; value: string }> = [];
    rows.push({ label: t("models.audio.rows.function"), value: t(`models.audio.category.${caps.category}`) });
    rows.push({ label: t("models.audio.rows.endpoint"), value: caps.endpoint });
    if (caps.voices.length) rows.push({ label: t("models.audio.rows.voices"), value: caps.voices.join(", ") });
    else if (caps.voiceLibrary) rows.push({ label: t("models.audio.rows.voices"), value: t("models.audio.voiceLibraryTitle") });
    if (caps.maxChars) rows.push({ label: t("models.audio.rows.maxChars"), value: t("models.audio.rows.chars", { count: caps.maxChars }) });
    if (caps.speedRange) rows.push({ label: t("models.audio.rows.speed"), value: `${caps.speedRange.min}×–${caps.speedRange.max}×` });
    if (caps.category === "tts") rows.push({ label: t("models.audio.rows.instructions"), value: caps.instructions ? t("models.info.yes") : t("models.info.no") });
    if (caps.category === "music") {
        rows.push({ label: t("models.audio.rows.lyrics"), value: caps.lyrics ? t("models.info.yes") : t("models.info.no") });
        rows.push({ label: t("models.audio.rows.instrumental"), value: caps.instrumental ? t("models.info.yes") : t("models.audio.rows.notDocumented") });
    }
    if (caps.durationRange) rows.push({ label: t("models.audio.rows.duration"), value: `${caps.durationRange.min}–${caps.durationRange.max} s` });
    if (caps.formats.length) rows.push({ label: t("models.audio.rows.formats"), value: caps.formats.map((f) => f.toUpperCase()).join(", ") });
    rows.push({
        label: t("models.audio.rows.voiceClone"),
        value: caps.voiceClone === "no" ? t("models.audio.clone.noTitle") : `${caps.voiceClone === "documented" ? t("models.audio.clone.documented") : t("models.audio.clone.available")}${caps.voiceCloneHow ? ` — ${t(`models.audio.cloneHow.${caps.voiceCloneHow}`)}` : ""}`,
    });
    return (
        <div className="w-[340px] max-w-[calc(100vw-32px)] p-3 text-xs" onMouseDown={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()} onWheel={(event) => event.stopPropagation()}>
            <div className="text-sm font-semibold">{caps.id}</div>
            <div className="mt-0.5 leading-5 text-stone-500">{t(`models.audio.describe.${caps.describe}`)}</div>
            <AudioCapabilityChips caps={caps} className="mt-2" />
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
                {rows.map((row) => (
                    <div key={row.label} className="contents">
                        <dt className="text-stone-500">{row.label}</dt>
                        <dd className="min-w-0 break-words">{row.value}</dd>
                    </div>
                ))}
            </dl>
            {caps.notes.length ? (
                <ul className="mt-3 space-y-1 border-t pt-2 leading-5" style={{ borderColor: "rgba(128,128,128,.25)" }}>
                    {caps.notes.map((code) => (
                        <li key={code} className="flex gap-1.5">
                            <span aria-hidden>•</span>
                            <span>{t(`models.audio.notes.${code}`)}</span>
                        </li>
                    ))}
                </ul>
            ) : null}
            {!caps.documented ? <div className="mt-2 text-[11px] text-stone-500">{t("models.audio.notDocumentedModel")}</div> : null}
            {caps.docUrl ? (
<a href={caps.docUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-[11px] text-stone-500 hover:underline">
                <ExternalLink className="size-3" /> {t("models.info.docs")}
            </a>
) : null}
        </div>
    );
}
