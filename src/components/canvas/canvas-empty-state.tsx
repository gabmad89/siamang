// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
import { Image as ImageIcon, Sparkles, Type, Upload, Video } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { canvasThemes } from "@/lib/canvas-theme";
import { useThemeStore } from "@/stores/use-theme-store";

type Props = {
    onAddImage: () => void;
    onAddVideo: () => void;
    onAddText: () => void;
    onUpload: () => void;
    onOpenDirector: () => void;
};

/** Initial state of an empty canvas: large actions in the center; disappears with the first node. */
export function CanvasEmptyState({ onAddImage, onAddVideo, onAddText, onUpload, onOpenDirector }: Props) {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const colorTheme = useThemeStore((state) => state.theme);
    const theme = canvasThemes[colorTheme];
    const actions = [
        { key: "image", icon: ImageIcon, label: t("canvas.emptyState.image"), hint: t("canvas.emptyState.imageHint"), onClick: onAddImage },
        { key: "video", icon: Video, label: t("canvas.emptyState.video"), hint: t("canvas.emptyState.videoHint"), onClick: onAddVideo },
        { key: "text", icon: Type, label: t("canvas.emptyState.text"), hint: t("canvas.emptyState.textHint"), onClick: onAddText },
        { key: "upload", icon: Upload, label: t("canvas.emptyState.upload"), hint: t("canvas.emptyState.uploadHint"), onClick: onUpload },
    ];
    const cardStyle = { background: theme.toolbar.panel, borderColor: theme.toolbar.border, color: theme.toolbar.item };

    return (
        <div className="pointer-events-none absolute inset-x-0 bottom-[150px] top-16 z-30 flex items-center justify-center overflow-y-auto p-3 sm:inset-0 sm:p-6" aria-live="polite">
            <div className="pointer-events-auto my-auto w-full max-w-2xl rounded-2xl border p-4 text-center shadow-xl backdrop-blur sm:p-6" style={cardStyle} onMouseDown={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()}>
                <h2 className="text-lg font-semibold">{t("canvas.emptyState.title")}</h2>
                <p className="mx-auto mt-1 max-w-md text-sm opacity-65 max-sm:line-clamp-2 max-sm:text-xs">{t("canvas.emptyState.description")}</p>
                <div className="mt-4 grid grid-cols-2 gap-2 sm:mt-5 sm:grid-cols-4">
                    {actions.map((action) => (
                        <button
                            key={action.key}
                            type="button"
                            onClick={action.onClick}
                            className="group flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-sm transition sm:gap-2 sm:px-3 sm:py-4 hover:-translate-y-0.5 focus-visible:outline-2"
                            style={{ borderColor: theme.toolbar.border, background: theme.toolbar.itemHover }}
                        >
                            <span className="grid size-10 place-items-center rounded-full" style={{ background: theme.toolbar.accentBg, color: theme.toolbar.accent }}>
                                <action.icon className="size-5" aria-hidden="true" />
                            </span>
                            <span className="font-medium">{action.label}</span>
                            <span className="hidden text-xs opacity-55 sm:block">{action.hint}</span>
                        </button>
                    ))}
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    <button type="button" onClick={onOpenDirector} className="director-fab inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium shadow focus-visible:outline-2">
                        <Sparkles className="size-4" aria-hidden="true" />
                        {t("canvas.emptyState.director")}
                    </button>
                    <button type="button" onClick={() => navigate("/prompts")} className="rounded-full px-4 py-2 text-sm underline-offset-4 opacity-75 transition hover:underline hover:opacity-100">
                        {t("canvas.emptyState.prompts")}
                    </button>
                </div>
                <p className="mt-4 hidden text-xs opacity-50 sm:block">{t("canvas.emptyState.hint")}</p>
                <p className="mt-3 text-[11px] leading-snug opacity-55 sm:hidden">{t("mobile.canvasHint")}</p>
            </div>
        </div>
    );
}
