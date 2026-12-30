// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Compact chips showing what a model supports: 🖼 ×4 · 🎬 ≤10 s · 🎵 · 5–15 s · 720p/1080p
import { Clock, Film, ImageIcon, Music, Monitor, Volume2 } from "lucide-react";
import { useTranslation } from "react-i18next";

import { durationLabel, resolutionLabel, type ModelCapabilities } from "@/lib/models/model-capabilities";

/** Lips (lip sync): custom icon, lucide doesn't have it. */
export function LipsIcon({ className = "" }: { className?: string }) {
    return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
            <path d="M2 12c3-4 6-6 8-6 1 0 1.5.6 2 1 .5-.4 1-1 2-1 2 0 5 2 8 6-3 4-6 6-10 6S5 16 2 12Z" />
            <path d="M2 12h20" />
        </svg>
    );
}

export function ModelCapabilityChips({ caps, className = "", muted = false, variant = "chips" }: { caps: ModelCapabilities | null; className?: string; muted?: boolean; variant?: "chips" | "inline" }) {
    const { t } = useTranslation();
    if (!caps) return null;
    const chips: Array<{ icon: React.ReactNode; text: string; title: string; off?: boolean }> = [];
    chips.push({
        icon: <ImageIcon className="size-3" />,
        text: caps.image ? (caps.image.max ? `×${caps.image.max}` : "✓") : "—",
        title: caps.image ? t("models.chips.images", { count: caps.image.max || 0 }) : t("models.chips.noImages"),
        off: !caps.image,
    });
    if (caps.kind === "video") {
        chips.push({
            icon: <Film className="size-3" />,
            text: caps.video ? (caps.video.maxSeconds ? `≤${caps.video.maxSeconds} s` : "✓") : "—",
            title: caps.video ? t("models.chips.video", { max: caps.video.maxSeconds || "" }) : t("models.chips.noVideo"),
            off: !caps.video,
        });
        chips.push({ icon: <Music className="size-3" />, text: caps.audio ? "✓" : "—", title: caps.audio ? t("models.chips.audio") : t("models.chips.noAudio"), off: !caps.audio });
        const duration = durationLabel(caps);
        if (duration) chips.push({ icon: <Clock className="size-3" />, text: duration, title: t("models.chips.duration") });
        if (caps.audioOut === "yes" || caps.audioOut === "optional") chips.push({ icon: <Volume2 className="size-3" />, text: "", title: t("models.chips.audioOut") });
        if (caps.lipSync === "documented") chips.push({ icon: <LipsIcon className="size-3" />, text: "", title: t("models.chips.lipSync") });
        else if (caps.lipSync === "partial") chips.push({ icon: <LipsIcon className="size-3 opacity-60" />, text: "~", title: t("models.chips.lipSyncPartial") });
    } else if (caps.maxCount) {
        chips.push({ icon: <Clock className="size-3" />, text: `n≤${caps.maxCount}`, title: t("models.chips.count", { max: caps.maxCount }) });
    }
    const resolution = resolutionLabel(caps);
    if (resolution) chips.push({ icon: <Monitor className="size-3" />, text: resolution, title: t("models.chips.resolution") });
    if (variant === "inline") {
        // Subtle line: icon + value separated by middle dots (no boxes)
        return (
            <span className={`inline-flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] leading-4 ${muted ? "opacity-45" : "opacity-70"} ${className}`}>
                {chips.map((chip, index) => (
                    <span key={index} title={chip.title} className={`inline-flex items-center gap-1 ${chip.off ? "opacity-40" : ""}`}>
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
                <span key={index} title={chip.title} className={`inline-flex items-center gap-0.5 rounded-md border border-current/15 px-1 py-px text-[10px] leading-4 ${chip.off || muted ? "opacity-40" : "opacity-80"}`}>
                    {chip.icon}
                    {chip.text ? <span>{chip.text}</span> : null}
                </span>
            ))}
        </span>
    );
}
