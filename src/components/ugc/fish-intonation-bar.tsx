// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Fish Audio intonation (1.9.100, docs.fish.audio Emotions / Emotion control): Emotion menus (16 basic + 8 advanced),
// Tone, Effect and Pause, with translated names and the real tag visible. Emotions are inserted at the start of the
// sentence where the cursor is; tones, effects and pauses at the cursor. “Suggest with AI” proposes them without changing words.
import { Button, Dropdown, Tooltip, type MenuProps } from "antd";
import { Drama, Pause, Smile, Sparkles, Volume2, WandSparkles } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { FISH_EFFECTS, FISH_EMOTIONS, FISH_EMOTIONS_ADVANCED, FISH_PAUSES, FISH_TONES, fishTag, insertFishTag, type FishTagKind } from "@/lib/ugc-avatar/ugc-prompts";

type Props = {
    text: string;
    getCursor: () => number;
    onChange: (text: string, cursor: number) => void;
    model?: string;
    onSuggest: () => void;
    suggesting?: boolean;
    disabled?: boolean;
};

export function FishIntonationBar({ text, getCursor, onChange, model, onSuggest, suggesting, disabled }: Props) {
    const { t } = useTranslation();
    const tagLabel = (tag: string) => t(`ugc.intonation.tags.${tag.replace(/\s+/g, "_").replace(/-/g, "_")}`, { defaultValue: tag });
    const insert = (tag: string, kind: FishTagKind) => {
        const result = insertFishTag(text, getCursor(), tag, kind, model);
        onChange(result.text, result.cursor);
    };
    const tagItem = (tag: string) => ({
        key: tag,
        label: (
            <span className="flex justify-between gap-4">
                <span>{tagLabel(tag)}</span>
                <code className="text-[10px] opacity-50">{fishTag(tag, model)}</code>
            </span>
        ),
    });
    const menu = (tags: string[], kind: FishTagKind, extra?: string[]): MenuProps => ({
        items: [...tags.map(tagItem), ...(extra?.length ? [{ type: "divider" as const }, ...extra.map(tagItem)] : [])],
        onClick: ({ key }) => insert(String(key), kind),
    });
    const menuButton = (icon: ReactNode, label: string, hint: string, items: MenuProps) => (
        <Dropdown menu={{ ...items, style: { maxHeight: 320, overflowY: "auto" } }} trigger={["click"]} disabled={disabled}>
            <Tooltip title={hint}>
                <Button size="small" icon={icon}>
                    {label}
                </Button>
            </Tooltip>
        </Dropdown>
    );
    return (
        <div className="mt-2 rounded-lg border border-stone-200 bg-stone-50 p-2 dark:border-stone-800 dark:bg-stone-900">
            <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-medium text-stone-700 dark:text-stone-200">
                    <Drama className="size-3.5" />
                    {t("ugc.intonation.title")}
                </span>
                <Tooltip title={t("ugc.intonation.suggestHint")}>
                    <Button size="small" type="primary" ghost icon={<WandSparkles className="size-3.5" />} loading={suggesting} disabled={disabled || !text.trim()} onClick={onSuggest}>
                        {t("ugc.intonation.suggest")}
                    </Button>
                </Tooltip>
            </div>
            <div className="flex flex-wrap gap-1">
                {menuButton(<Smile className="size-3.5" />, t("ugc.intonation.emotion"), t("ugc.intonation.emotionHint"), menu(FISH_EMOTIONS, "emotion", FISH_EMOTIONS_ADVANCED))}
                {menuButton(<Volume2 className="size-3.5" />, t("ugc.intonation.tone"), t("ugc.intonation.toneHint"), menu(FISH_TONES, "tone"))}
                {menuButton(<Sparkles className="size-3.5" />, t("ugc.intonation.effect"), t("ugc.intonation.effectHint"), menu(FISH_EFFECTS, "effect"))}
                {menuButton(<Pause className="size-3.5" />, t("ugc.intonation.pause"), t("ugc.intonation.pauseHint"), menu(FISH_PAUSES, "pause"))}
            </div>
            <p className="mt-1.5 text-[11px] leading-4 text-stone-500">{t("ugc.intonation.hint")}</p>
        </div>
    );
}
