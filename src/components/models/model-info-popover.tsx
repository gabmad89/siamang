// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Model sheet ("i" button): what it's for, supported references and limits, output, rules to keep in mind.
import { Popover } from "antd";
import { ExternalLink, Info } from "lucide-react";
import { useTranslation } from "react-i18next";

import { durationLabel, findModelCapabilities, type ModelCapabilities } from "@/lib/models/model-capabilities";
import { ModelCapabilityChips } from "./model-capability-chips";

export function ModelInfoButton({ model, kind, className = "" }: { model?: string; kind: "image" | "video"; className?: string }) {
    const { t } = useTranslation();
    const caps = findModelCapabilities(model, kind);
    if (!caps) return null;
    return (
        <Popover
            content={<ModelInfoSheet caps={caps} />}
            trigger={["click", "hover"]}
            placement="top"
            overlayInnerStyle={{ padding: 0 }}
            getPopupContainer={() => document.body}
            mouseEnterDelay={0.35}
        >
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

export function ModelInfoSheet({ caps }: { caps: ModelCapabilities }) {
    const { t } = useTranslation();
    const fmt = (list: string[]) => list.map((item) => item.toUpperCase()).join(", ");
    const rows: Array<{ label: string; value: string }> = [];
    if (caps.image) {
        const parts = [caps.image.max ? t("models.info.upTo", { count: caps.image.max }) : t("models.info.yes")];
        if (caps.image.minPx || caps.image.maxPx) parts.push(`${caps.image.minPx || "…"}–${caps.image.maxPx || "…"} px`);
        if (caps.image.maxMB) parts.push(`≤ ${caps.image.maxMB} MB`);
        if (caps.image.formats.length) parts.push(fmt(caps.image.formats));
        rows.push({ label: t("models.info.images"), value: parts.join(" · ") });
    } else rows.push({ label: t("models.info.images"), value: t("models.info.notAccepted") });
    if (caps.kind === "video") {
        if (caps.video) {
            const parts = [t("models.info.upTo", { count: caps.video.max || 1 })];
            if (caps.video.minSeconds || caps.video.maxSeconds) parts.push(`${caps.video.minSeconds ?? "…"}–${caps.video.maxSeconds ?? "…"} s`);
            if (caps.video.maxMB) parts.push(`≤ ${caps.video.maxMB} MB`);
            if (caps.video.formats.length) parts.push(fmt(caps.video.formats));
            rows.push({ label: t("models.info.videos"), value: parts.join(" · ") });
        } else rows.push({ label: t("models.info.videos"), value: t("models.info.notAccepted") });
        rows.push({ label: t("models.info.audioIn"), value: caps.audio ? `${t("models.info.yes")}${caps.audio.maxSeconds ? ` · ≤ ${caps.audio.maxSeconds} s` : ""}` : t("models.info.notAccepted") });
        const duration = durationLabel(caps);
        if (duration) rows.push({ label: t("models.info.duration"), value: duration });
        if (caps.audioOut) rows.push({ label: t("models.info.audioOut"), value: caps.audioOut === "yes" ? t("models.info.yes") : caps.audioOut === "optional" ? t("models.info.optional") : t("models.info.no") });
        rows.push({ label: t("models.info.lipSync"), value: caps.lipSync === "documented" ? t("models.info.lipSyncDocumented") : caps.lipSync === "partial" ? t("models.info.lipSyncPartial") : t("models.info.no") });
    } else {
        if (caps.maxCount) rows.push({ label: t("models.info.count"), value: t("models.info.upTo", { count: caps.maxCount }) });
        if (caps.transparent) rows.push({ label: t("models.info.transparent"), value: t("models.info.yes") });
    }
    if (caps.resolutions.length) rows.push({ label: t("models.info.resolutions"), value: caps.resolutions.join(" · ") });
    if (caps.aspectRatios.length) rows.push({ label: t("models.info.aspects"), value: caps.aspectRatios.slice(0, 8).join(" · ") + (caps.aspectRatios.length > 8 ? " …" : "") });

    return (
        <div className="w-[320px] max-w-[calc(100vw-32px)] p-3 text-xs" onMouseDown={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()} onWheel={(event) => event.stopPropagation()}>
            <div className="flex items-start justify-between gap-2">
                <div>
                    <div className="text-sm font-semibold">{caps.id}</div>
                    <div className="mt-0.5 leading-5 text-stone-500">{t(`models.bestFor.${caps.bestFor}`)}</div>
                </div>
            </div>
            <ModelCapabilityChips caps={caps} className="mt-2" />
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
                            <span>{t(`models.notes.${code}`)}</span>
                        </li>
                    ))}
                </ul>
            ) : null}
            {!caps.exact ? <div className="mt-2 text-[11px] text-stone-500">{t("models.info.approx")}</div> : null}
            {caps.docUrl ? (
<a href={caps.docUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-[11px] text-stone-500 hover:underline">
                <ExternalLink className="size-3" /> {t("models.info.docs")}
            </a>
) : null}
        </div>
    );
}
