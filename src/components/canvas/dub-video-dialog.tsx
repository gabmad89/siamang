// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// “Dub” a canvas video (1.9.87): 3 steps — (1) target language and voice (the cloned voice of the person
// in the video or one from the Fish library); (2) review/fix each segment's translation, with approximate cost; (3) dub.
// The window can be closed: dubbing continues and notifies on completion with “Open in Timeline”. It doesn't close on outside click.
import { Alert, App, Button, Input, Modal, Progress, Radio, Select, Steps } from "antd";
import { Check, Languages, LoaderCircle } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { FishVoicePicker } from "@/components/audio/fish-voice-picker";
import { DUB_LANGUAGES, estimateDubCredits } from "@/lib/dubbing/dub-plan";
import { analyzeDubVideo, cloneDubVoice, dubModels, openDubTimeline, runDub, translateDub, type DubAnalysis, type DubProgress, type DubRunState } from "@/lib/dubbing/run-dub";
import { fishAudioChannel } from "@/lib/providers/fish-audio";
import { modelOptionName, useConfigStore } from "@/stores/use-config-store";
import type { CanvasNodeData } from "@/types/canvas";

type Phase = "setup" | "analyzing" | "review" | "running" | "done" | "error";

type Props = {
    node: CanvasNodeData | null;
    onClose: () => void;
};

const PROGRESS_STEPS = ["voice", "frames", "speech", "video", "timeline"] as const;

export function DubVideoDialog({ node, onClose }: Props) {
    const { t, i18n } = useTranslation();
    const config = useConfigStore((state) => state.config);
    const channel = useMemo(() => fishAudioChannel(config), [config]);
    const models = useMemo(() => dubModels(), [config]);
    const [language, setLanguage] = useState("en");
    const [otherLanguage, setOtherLanguage] = useState("");
    const [voiceMode, setVoiceMode] = useState<"clone" | "library">("clone");
    const [libraryVoice, setLibraryVoice] = useState("");
    const [phase, setPhase] = useState<Phase>("setup");
    const [analysis, setAnalysis] = useState<DubAnalysis | null>(null);
    const [translations, setTranslations] = useState<string[]>([]);
    const [progress, setProgress] = useState<DubProgress | null>(null);
    const [error, setError] = useState("");
    const [timelineProjectId, setTimelineProjectId] = useState<string | undefined>();
    const controllerRef = useRef<AbortController | null>(null);
    const openRef = useRef(false);
    const { notification } = App.useApp();
    openRef.current = !!node;
    // Node with a dub in progress (reopening the window for the same video doesn't restart it) and status for “Retry”.
    const runningNodeRef = useRef<string | null>(null);
    const runStateRef = useRef<DubRunState | null>(null);

    useEffect(() => {
        if (!node || runningNodeRef.current === node.id) return;
        setPhase("setup");
        setAnalysis(null);
        setTranslations([]);
        setProgress(null);
        setError("");
        setTimelineProjectId(undefined);
        runStateRef.current = null;
        setLanguage(i18n.language?.startsWith("en") ? "es" : "en");
    }, [node?.id]);

    const target = language === "other" ? otherLanguage.trim() || "en" : language;
    const blocker = channel && models.tts ? (models.video ? "" : t("dub.errors.noLipSyncModel")) : t("dub.errors.noFish");

    const close = () => {
        if (phase === "analyzing") controllerRef.current?.abort();
        onClose();
    };

    const analyze = async () => {
        if (!node) return;
        const controller = new AbortController();
        controllerRef.current = controller;
        setPhase("analyzing");
        setError("");
        try {
            const result = await analyzeDubVideo(node, controller.signal);
            setAnalysis(result);
            const lines = await translateDub(result, target, controller.signal);
            setTranslations(lines);
            setPhase("review");
        } catch (err) {
            if (controller.signal.aborted) return;
            setError(err instanceof Error ? err.message : String(err));
            setPhase("error");
        }
    };

    const start = async () => {
        if (!node || !analysis) return;
        const controller = new AbortController();
        controllerRef.current = controller;
        setPhase("running");
        setError("");
        runningNodeRef.current = node.id;
        try {
            setProgress({ step: "voice" });
            const voiceId = voiceMode === "clone" ? await cloneDubVoice(node, controller.signal) : libraryVoice;
            if (!voiceId) throw new Error(t("dub.errors.noVoice"));
            const result = await runDub({
                node,
                analysis,
                translations,
                target,
                voiceId,
                onProgress: setProgress,
                onState: (state) => (runStateRef.current = state),
                resume: runStateRef.current,
                signal: controller.signal,
            });
            setTimelineProjectId(result.timelineProjectId);
            setPhase("done");
            runningNodeRef.current = null;
            // Window closed: notice on completion with “Open in Timeline”.
            if (!openRef.current) {
                const key = `dub-${node.id}`;
                notification.success({
                    key,
                    message: t("dub.doneBackground", { lang: target.toUpperCase() }),
                    duration: 0,
                    btn: (
                        <Button
                            type="primary"
                            size="small"
                            onClick={() => {
                                notification.destroy(key);
                                openDubTimeline(result.timelineProjectId);
                            }}
                        >
                            {t("dub.openTimeline")}
                        </Button>
                    ),
                });
            }
        } catch (err) {
            runningNodeRef.current = null;
            if (controller.signal.aborted) return;
            if (!openRef.current) notification.error({ message: t("dub.failed"), description: err instanceof Error ? err.message : String(err) });
            setError(err instanceof Error ? err.message : String(err));
            setPhase("error");
        }
    };

    const credits = analysis ? estimateDubCredits(analysis.chunks) : 0;
    const stepIndex = phase === "setup" || phase === "analyzing" ? 0 : phase === "review" ? 1 : 2;

    return (
        <Modal
            open={!!node}
            onCancel={close}
            width={720}
            centered
            maskClosable={false}
            title={
                <span className="flex items-center gap-2">
                    <Languages className="size-4" />
                    {t("dub.title")}
                </span>
            }
            footer={null}
            destroyOnHidden
        >
            <Steps size="small" current={stepIndex} className="!mb-4" items={[{ title: t("dub.steps.setup") }, { title: t("dub.steps.review") }, { title: t("dub.steps.dub") }]} />
            {blocker ? <Alert type="warning" showIcon className="!mb-3" message={blocker} /> : null}
            {phase === "setup" || phase === "analyzing" ? (
                <div className="flex flex-col gap-4">
                    <p className="text-sm opacity-80">{t("dub.intro")}</p>
                    <div className="grid gap-3 sm:grid-cols-2">
                        <label className="flex flex-col gap-1 text-sm">
                            <span className="font-medium">{t("dub.target")}</span>
                            <Select
                                value={language}
                                onChange={setLanguage}
                                showSearch
                                optionFilterProp="label"
                                options={[...DUB_LANGUAGES.map((item) => ({ value: item.code, label: t(`dub.languages.${item.code}`) })), { value: "other", label: t("dub.otherLanguage") }]}
                            />
                            {language === "other" ? <Input placeholder={t("dub.otherPlaceholder")} value={otherLanguage} onChange={(event) => setOtherLanguage(event.target.value)} /> : null}
                        </label>
                        <div className="flex flex-col gap-1 text-sm">
                            <span className="font-medium">{t("dub.voice")}</span>
                            <Radio.Group value={voiceMode} onChange={(event) => setVoiceMode(event.target.value)} className="flex flex-col gap-1">
                                <Radio value="clone">{t("dub.voiceClone")}</Radio>
                                <Radio value="library">{t("dub.voiceLibrary")}</Radio>
                            </Radio.Group>
                        </div>
                    </div>
                    {voiceMode === "library" && channel ? <FishVoicePicker channel={channel} value={libraryVoice} onChange={setLibraryVoice} model={models.tts || undefined} compact /> : null}
                    <p className="text-xs opacity-70">{t("dub.howItWorks", { model: models.video ? modelOptionName(models.video) : "wan2.6" })}</p>
                    <div className="flex justify-end">
                        <Button type="primary" disabled={!!blocker || (voiceMode === "library" && !libraryVoice)} loading={phase === "analyzing"} onClick={analyze}>
                            {t(phase === "analyzing" ? "dub.analyzing" : "dub.analyze")}
                        </Button>
                    </div>
                </div>
            ) : null}
            {phase === "review" && analysis ? (
                <div className="flex flex-col gap-3">
                    <p className="text-sm opacity-80">{t("dub.reviewIntro", { count: analysis.chunks.length, language: (analysis.language || "?").toUpperCase(), target: target.toUpperCase() })}</p>
                    <div className="thin-scrollbar flex max-h-[46vh] flex-col gap-3 overflow-y-auto pr-1">
                        {analysis.chunks.map((chunk, index) => (
                            <div key={chunk.index} className="rounded-xl border p-3" style={{ borderColor: "var(--border, rgba(0,0,0,0.1))" }}>
                                <div className="mb-1 text-xs opacity-60">{t("dub.segment", { n: index + 1, from: chunk.start.toFixed(1), to: chunk.end.toFixed(1) })}</div>
                                <div className="mb-2 text-sm opacity-80">{chunk.text}</div>
                                <Input.TextArea autoSize={{ minRows: 2, maxRows: 6 }} value={translations[index]} onChange={(event) => setTranslations((current) => current.map((line, at) => (at === index ? event.target.value : line)))} />
                            </div>
                        ))}
                    </div>
                    <Alert type="info" showIcon message={t("dub.costNote", { credits: credits.toFixed(1), clips: analysis.chunks.length })} description={t("dub.limitNote")} />
                    <div className="flex justify-between gap-2">
                        <Button onClick={() => setPhase("setup")}>{t("dub.back")}</Button>
                        <Button type="primary" disabled={translations.some((line) => !line.trim())} onClick={start}>
                            {t("dub.start")}
                        </Button>
                    </div>
                </div>
            ) : null}
            {phase === "running" || phase === "done" ? (
                <div className="flex flex-col gap-2">
                    {PROGRESS_STEPS.map((step) => {
                        const currentIndex = progress ? PROGRESS_STEPS.indexOf(progress.step as (typeof PROGRESS_STEPS)[number]) : -1;
                        const index = PROGRESS_STEPS.indexOf(step);
                        const done = phase === "done" || index < currentIndex;
                        const active = phase === "running" && index === currentIndex;
                        if (step === "voice" && voiceMode === "library") return null;
                        return (
                            <div key={step} className="flex items-center gap-2 text-sm" style={{ opacity: done || active ? 1 : 0.5 }}>
                                {done ? <Check className="size-4 text-emerald-600" /> : active ? <LoaderCircle className="size-4 animate-spin" /> : <span className="inline-block size-4" />}
                                <span>{t(`dub.progress.${step}`)}</span>
                                {active && progress?.total ? <span className="opacity-60">{`${progress.done || 0}/${progress.total}`}</span> : null}
                                {active && progress?.detail === "retry-safety" ? <span className="text-xs text-amber-700">{t("dub.progress.retrySafety")}</span> : null}
                            </div>
                        );
                    })}
                    {phase === "running" && progress?.step === "video" && progress.total ? <Progress percent={Math.round(((progress.done || 0) / progress.total) * 100)} size="small" /> : null}
                    {phase === "running" ? (
                        <p className="text-xs opacity-70">
                            {t("dub.runningNote")} {t("dub.closeKeepsRunning")}
                        </p>
                    ) : null}
                    {phase === "done" ? (
                        <div className="mt-2 flex justify-end gap-2">
                            <Button onClick={onClose}>{t("dub.stayOnCanvas")}</Button>
                            <Button
                                type="primary"
                                onClick={() => {
                                    onClose();
                                    openDubTimeline(timelineProjectId);
                                }}
                            >
                                {t("dub.openTimeline")}
                            </Button>
                        </div>
                    ) : null}
                </div>
            ) : null}
            {phase === "error" ? (
                <div className="flex flex-col gap-3">
                    <Alert type="error" showIcon message={t("dub.failed")} description={error} />
                    <div className="flex justify-end gap-2">
                        <Button onClick={onClose}>{t("common.close")}</Button>
                        <Button type="primary" onClick={() => setPhase(analysis ? "review" : "setup")}>
                            {t("dub.retry")}
                        </Button>
                    </div>
                </div>
            ) : null}
        </Modal>
    );
}
