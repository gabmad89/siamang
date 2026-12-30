// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Zoom and delete buttons on UGC Avatar thumbnails (1.9.134): round and opaque (white with border and shadow;
// dark in dark theme), 32 px (28 px on small thumbnails), always visible, with tooltip and confirmation before deleting.
import { Popconfirm, Tooltip } from "antd";
import { Trash2, ZoomIn } from "lucide-react";
import { useTranslation } from "react-i18next";

const BUTTON_CLASS =
    "flex items-center justify-center rounded-full bg-white/95 text-stone-800 shadow-md ring-1 ring-black/10 transition hover:scale-105 hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand,#9a6b12)] active:scale-95 dark:bg-stone-900/95 dark:text-stone-100 dark:ring-white/15 dark:hover:bg-stone-800";

type Props = {
    onZoom?: () => void;
    onRemove?: () => void;
    small?: boolean;
    vertical?: boolean;
    className?: string;
};

export function ThumbActions({ onZoom, onRemove, small, vertical, className = "" }: Props) {
    const { t } = useTranslation();
    const size = small ? "size-7" : "size-8";
    const iconSize = small ? "size-3.5" : "size-4";
    return (
        <div className={`absolute right-1.5 top-1.5 z-10 flex gap-1.5 ${vertical ? "flex-col" : ""} ${className}`} onClick={(event) => event.stopPropagation()}>
            {onZoom ? (
                <Tooltip title={t("ugc.zoom")}>
                    <button type="button" className={`${BUTTON_CLASS} ${size}`} onClick={onZoom} aria-label={t("ugc.zoom")}>
                        <ZoomIn className={iconSize} />
                    </button>
                </Tooltip>
            ) : null}
            {onRemove ? (
                <Popconfirm title={t("ugc.thumb.removeConfirm")} okText={t("ugc.remove")} cancelText={t("ugc.thumb.cancel")} okButtonProps={{ danger: true }} onConfirm={onRemove}>
                    <Tooltip title={t("ugc.remove")}>
                        <button type="button" className={`${BUTTON_CLASS} ${size} hover:!text-red-600`} aria-label={t("ugc.remove")}>
                            <Trash2 className={iconSize} />
                        </button>
                    </Tooltip>
                </Popconfirm>
            ) : null}
        </div>
    );
}
