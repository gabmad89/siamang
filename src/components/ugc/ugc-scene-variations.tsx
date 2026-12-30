// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Multiple scene versions (1.9.100): with a chosen or typed setting, “Generate 4 scenes” creates 4 photos of the
// EMPTY site with the same description (only framing and light change). Tapping one sets it as the scene photo. You can zoom,
// delete and “4 more” (they accumulate, up to 16). Warns if the frames made use the previous scene.
import { Alert, Button } from "antd";
import { Check, LoaderCircle, Sparkles } from "lucide-react";
import { useTranslation } from "react-i18next";

import { ThumbActions } from "@/components/ugc/thumb-actions";
import { cancelUgc, chooseScene, generateScenes, removeScene } from "@/lib/ugc-avatar/run-ugc";
import { UGC_SCENE_COUNT } from "@/lib/ugc-avatar/ugc-prompts";
import type { UgcDraft, UgcJob } from "@/stores/use-ugc-avatar-store";

type Props = {
    draft: UgcDraft;
    job: UgcJob;
    canGenerate: boolean;
    /** Wraps an action to display its errors. */
    guard: (action: () => Promise<unknown>) => () => void;
    onZoom: (url: string) => void;
};

export function UgcSceneVariations({ draft, job, canGenerate, guard, onZoom }: Props) {
    const { t } = useTranslation();
    const scenes = job.scenes || { stage: "idle", candidates: [], pending: 0 };
    const running = scenes.stage === "running";
    const hasDescription = !!draft.sceneDescription.trim();
    const aspect = draft.format === "16:9" ? "aspect-video" : draft.format === "1:1" ? "aspect-square" : "aspect-[9/16]";
    const columns = draft.format === "16:9" ? "grid-cols-2" : "grid-cols-4";
    return (
        <div className="mt-3 rounded-lg border border-stone-200 bg-stone-50 p-2.5 dark:border-stone-800 dark:bg-stone-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                    <div className="text-xs font-medium text-stone-700 dark:text-stone-200">{t("ugc.scenes.title")}</div>
                    <div className="text-[11px] leading-4 text-stone-500">{hasDescription ? t("ugc.scenes.hint", { n: UGC_SCENE_COUNT }) : t("ugc.scenes.needDescription")}</div>
                </div>
                {running ? (
                    <Button size="small" onClick={() => cancelUgc("scenes")}>
                        {t("ugc.cancel")}
                    </Button>
                ) : (
                    <Button size="small" type={scenes.candidates.length ? "default" : "primary"} icon={<Sparkles className="size-3.5" />} disabled={!canGenerate || !hasDescription} onClick={guard(() => generateScenes())}>
                        {scenes.candidates.length ? t("ugc.scenes.more", { n: UGC_SCENE_COUNT }) : t("ugc.scenes.generate", { n: UGC_SCENE_COUNT })}
                    </Button>
                )}
            </div>
            {scenes.error && !running ? <Alert className="!mt-2" type={scenes.candidates.length ? "warning" : "error"} showIcon message={scenes.error === "interrupted" ? t("ugc.errors.interrupted") : scenes.error} /> : null}
            {scenes.candidates.length || scenes.pending ? (
                <div className={`mt-2 grid gap-1.5 ${columns}`}>
                    {Array.from({ length: scenes.pending }, (_, index) => (
                        <div key={`p${index}`} className={`flex ${aspect} animate-pulse flex-col items-center justify-center gap-1 rounded-md bg-stone-200 text-[10px] text-stone-500 dark:bg-stone-800`}>
                            <LoaderCircle className="size-4 animate-spin" />
                            {t("ugc.scenes.creating")}
                        </div>
                    ))}
                    {scenes.candidates.map((scene) => {
                        const chosen = draft.scene?.id === scene.id;
                        return (
                            <div key={scene.id} className={`group relative overflow-hidden rounded-md border-2 transition ${chosen ? "border-[var(--brand,#9a6b12)] shadow-md" : "border-transparent hover:border-stone-300 dark:hover:border-stone-600"}`} data-scene-id={scene.id}>
                                <button type="button" className={`block ${aspect} w-full bg-stone-100 dark:bg-stone-900`} onClick={() => chooseScene(scene.id)} aria-pressed={chosen} aria-label={t("ugc.scenes.use")} title={t("ugc.scenes.use")}>
                                    <img src={scene.url} alt="" className="size-full object-cover" />
                                </button>
                                {chosen ? (
                                    <span className="absolute left-1 top-1 flex items-center gap-0.5 rounded-full bg-[var(--brand,#9a6b12)] px-1.5 py-0.5 text-[10px] font-medium text-white">
                                        <Check className="size-3" />
                                        {t("ugc.scenes.chosen")}
                                    </span>
                                ) : null}
                                <ThumbActions small vertical className="!right-1 !top-1" onZoom={() => onZoom(scene.url)} onRemove={() => removeScene(scene.id)} />
                            </div>
                        );
                    })}
                </div>
            ) : null}
            {scenes.candidates.length && !draft.scene ? <p className="mt-1.5 text-[11px] text-amber-700 dark:text-amber-400">{t("ugc.scenes.pick")}</p> : null}
            {draft.scene && job.keyframes.candidates.length && scenes.candidates.some((scene) => scene.id === draft.scene?.id) ? <p className="mt-1.5 text-[11px] text-stone-500">{t("ugc.scenes.framesHint")}</p> : null}
        </div>
    );
}
