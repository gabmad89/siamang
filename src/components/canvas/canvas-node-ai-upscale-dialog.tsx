// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// “AI Upscale” (1.9.170): upscaling with Nano Banana 3 (task "upscale") to 2K, 4K or 8K, with new detail and the same composition.
// Replaces the old “Super-resolution” (not implemented). Local resizing (free, no new detail) stays in “Resize”.
import { useEffect, useState } from "react";
import { Button, Modal } from "antd";
import { Sparkles } from "lucide-react";
import { useTranslation } from "react-i18next";

import { readImageMeta } from "@/lib/image-utils";
import { nb3UpscaleSize } from "@/lib/models/nano-banana-3";

export type AiUpscaleTier = "2k" | "4k" | "8k";
const TIERS: AiUpscaleTier[] = ["2k", "4k", "8k"];
/** 8K requires each source image to have more than 2,097,152 pixels (Media Gateway doc). */
const MIN_PIXELS_8K = 2097152;

export function CanvasNodeAiUpscaleDialog({ dataUrl, open, onClose, onConfirm }: { dataUrl: string; open: boolean; onClose: () => void; onConfirm: (tier: AiUpscaleTier) => void }) {
    const { t } = useTranslation();
    const [image, setImage] = useState<{ width: number; height: number } | null>(null);
    const [tier, setTier] = useState<AiUpscaleTier>("4k");

    useEffect(() => {
        if (!open) return;
        let cancelled = false;
        setImage(null);
        setTier("4k");
        void readImageMeta(dataUrl).then((meta) => !cancelled && setImage({ width: meta.width, height: meta.height }));
        return () => {
            cancelled = true;
        };
    }, [dataUrl, open]);

    const allows8k = Boolean(image && image.width * image.height > MIN_PIXELS_8K);
    const output = image ? nb3UpscaleSize(image.width, image.height, tier) : null;

    return (
        <Modal open={open} onCancel={onClose} centered width={460} title={t("nb3.upscale.title")} footer={null} destroyOnHidden>
            <div className="space-y-4">
                <p className="text-sm opacity-70">{t("nb3.upscale.intro")}</p>
                {image ? <div className="text-xs opacity-55">{`${image.width} × ${image.height} px`}</div> : null}
                <div className="grid grid-cols-3 gap-2">
                    {TIERS.map((value) => {
                        const disabled = value === "8k" && !allows8k;
                        return (
                            <button
                                key={value}
                                type="button"
                                disabled={disabled}
                                onClick={() => setTier(value)}
                                className={`flex h-16 flex-col items-center justify-center rounded-xl border text-sm transition disabled:cursor-not-allowed disabled:opacity-35 ${tier === value ? "border-[var(--brand)] bg-[var(--brand)]/10" : "border-stone-300 dark:border-stone-700"}`}
                            >
                                <span className="font-semibold">{value.toUpperCase()}</span>
                                <span className="text-[11px] opacity-65">{t(`nb3.upscale.sub${value}`)}</span>
                            </button>
                        );
                    })}
                </div>
                {output ? <div className="text-sm font-medium">{t("nb3.upscale.output", { width: output.width, height: output.height })}</div> : null}
                {image && !allows8k ? <div className="text-xs opacity-60">{t("nb3.upscale.tooSmall8k")}</div> : null}
                <div className="flex justify-end gap-2">
                    <Button onClick={onClose}>{t("common.cancel")}</Button>
                    <Button type="primary" icon={<Sparkles className="size-4" />} disabled={!image} onClick={() => onConfirm(tier)}>
                        {t("nb3.upscale.run")}
                    </Button>
                </div>
            </div>
        </Modal>
    );
}
