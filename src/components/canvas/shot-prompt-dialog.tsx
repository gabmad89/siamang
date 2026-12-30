// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// "View prompt": technical sheet of the camera crew (DP, operator, focus puller, gaffer) inferred from an image or the first
// frame of a video, with a prompt ready to generate and the option to save it to "My prompts" in the Library.
import { App, Button, Input, Modal, Spin, Tag } from "antd";
import { Aperture, BookmarkPlus, Camera, Copy, Focus, Lightbulb, RefreshCw } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useCopyText } from "@/hooks/use-copy-text";
import { captureImageFrame, captureVideoFrames, makeCover } from "@/lib/vision/capture-frames";
import { analysisToText, analyzeShot, type ShotAnalysis } from "@/lib/vision/shot-analysis";
import { useMyPromptsStore } from "@/stores/use-my-prompts-store";
import { CanvasNodeType, type CanvasNodeData } from "@/types/canvas";

type Props = {
    node: CanvasNodeData | null;
    onClose: () => void;
    /** Saves the analysis in the node so you don't pay for the query again on reopen */
    onCache?: (nodeId: string, analysis: ShotAnalysis | undefined) => void;
};

export function ShotPromptDialog({ node, onClose, onCache }: Props) {
    const { t, i18n } = useTranslation();
    const { message } = App.useApp();
    const copyText = useCopyText();
    const addPrompt = useMyPromptsStore((state) => state.addPrompt);
    const [analysis, setAnalysis] = useState<ShotAnalysis | null>(null);
    const [frames, setFrames] = useState<string[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [title, setTitle] = useState("");
    const [prompt, setPrompt] = useState("");
    const [saved, setSaved] = useState(false);
    const abortRef = useRef<AbortController | null>(null);
    const kind: "image" | "video" = node?.type === CanvasNodeType.Video ? "video" : "image";
    const cached = node?.metadata?.shotAnalysis;

    const run = async (force = false) => {
        if (!node?.metadata?.content) return;
        abortRef.current?.abort();
        const controller = new AbortController();
        abortRef.current = controller;
        setLoading(true);
        setError("");
        setSaved(false);
        try {
            const captured = kind === "video" ? (await captureVideoFrames(node.metadata.content, [0, 0.45])).frames : [await captureImageFrame(node.metadata.content)];
            setFrames(captured);
            const reuse = !force && cached && cached.language === i18n.language ? cached : null;
            const result = reuse || (await analyzeShot(captured, kind, controller.signal));
            if (controller.signal.aborted) return;
            setAnalysis(result);
            setTitle(result.title);
            setPrompt(result.prompt);
            if (!reuse) onCache?.(node.id, result);
        } catch (err) {
            if (controller.signal.aborted) return;
            setError(err instanceof Error ? err.message : String(err));
        } finally {
            if (!controller.signal.aborted) setLoading(false);
        }
    };

    useEffect(() => {
        setAnalysis(null);
        setFrames([]);
        setError("");
        setSaved(false);
        if (node) void run(false);
        return () => abortRef.current?.abort();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [node?.id]);

    const sheet = useMemo(() => (analysis ? analysisToText(analysis) : ""), [analysis]);

    const save = async () => {
        if (!analysis || !prompt.trim()) return;
        const coverUrl = frames[0] ? await makeCover(frames[0]).catch(() => frames[0]) : "";
        addPrompt({ title: title.trim() || analysis.title || t("canvas.shotPrompt.untitled"), prompt: prompt.trim(), description: "", preview: sheet, coverUrl, tags: analysis.tags, kind });
        setSaved(true);
        message.success(t("canvas.shotPrompt.saved"));
    };

    const roles: Array<{ key: string; icon: React.ReactNode; rows: Array<{ label: string; value: string }> }> = analysis
        ? [
              {
                  key: "dp",
                  icon: <Camera className="size-4" />,
                  rows: (["camera", "lens", "lighting", "framing", "movement", "color"] as const).map((field) => ({ label: t(`canvas.shotPrompt.fields.${field}`), value: analysis.dp[field] })),
              },
              { key: "operator", icon: <Aperture className="size-4" />, rows: [{ label: "", value: analysis.operator }] },
              { key: "focus", icon: <Focus className="size-4" />, rows: [{ label: "", value: analysis.focus }] },
              { key: "gaffer", icon: <Lightbulb className="size-4" />, rows: [{ label: "", value: analysis.gaffer }] },
          ]
        : [];

    return (
        <Modal open={Boolean(node)} onCancel={onClose} footer={null} width={860} centered destroyOnHidden title={t("canvas.shotPrompt.title", { kind: t(kind === "video" ? "canvas.shotPrompt.sourceVideo" : "canvas.shotPrompt.sourceImage") })} styles={{ body: { maxHeight: "calc(88vh - 60px)", overflow: "auto" } }}>
            {loading ? (
                <div className="flex flex-col items-center gap-3 py-16 text-sm text-stone-500">
                    {frames[0] ? <img src={frames[0]} alt="" className="max-h-40 rounded-lg object-contain opacity-80" /> : null}
                    <Spin />
                    <span>{t("canvas.shotPrompt.analyzing")}</span>
                </div>
            ) : error ? (
                <div className="space-y-3 py-8 text-center text-sm">
                    <div className="text-red-500">{t("canvas.shotPrompt.error", { error })}</div>
                    <Button onClick={() => void run(true)} icon={<RefreshCw className="size-3.5" />}>
                        {t("canvas.shotPrompt.retry")}
                    </Button>
                </div>
            ) : analysis ? (
                <div className="grid gap-5 md:grid-cols-[260px_1fr]">
                    <div className="space-y-3">
                        <div className="flex gap-2 md:flex-col">
                            {frames.map((frame, index) => (
                                <img key={index} src={frame} alt="" className="max-h-44 min-w-0 flex-1 rounded-xl object-contain shadow-sm md:max-h-none md:w-full md:object-cover" />
                            ))}
                        </div>
                        {analysis.tags.length ? (
                            <div className="flex flex-wrap gap-1">
                                {analysis.tags.map((tag) => (
                                    <Tag key={tag} className="!m-0 !rounded-full !text-[11px]">
                                        {tag}
                                    </Tag>
                                ))}
                            </div>
                        ) : null}
                        <div className="text-[11px] text-stone-400">{t("canvas.shotPrompt.by", { model: analysis.model.split("::").pop() })}</div>
                    </div>
                    <div className="min-w-0 space-y-4">
                        <div className="space-y-1.5">
                            <div className="text-xs font-semibold uppercase tracking-widest text-stone-400">{t("canvas.shotPrompt.titleLabel")}</div>
                            <Input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={80} />
                        </div>
                        <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                                <div className="text-xs font-semibold uppercase tracking-widest text-stone-400">{t("canvas.shotPrompt.promptLabel")}</div>
                                <Button size="small" type="text" icon={<Copy className="size-3.5" />} onClick={() => copyText(prompt, t("common.promptCopied"))}>
                                    {t("common.copy")}
                                </Button>
                            </div>
                            <Input.TextArea value={prompt} onChange={(event) => setPrompt(event.target.value)} autoSize={{ minRows: 4, maxRows: 9 }} className="!font-mono !text-[12px] !leading-5" />
                        </div>
                        <div className="space-y-3 rounded-xl border p-3 text-[12.5px] leading-5" style={{ borderColor: "rgba(128,128,128,.25)" }}>
                            {roles.map((role) => (
                                <div key={role.key}>
                                    <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold" style={{ color: "var(--brand)" }}>
                                        {role.icon}
                                        {t(`canvas.shotPrompt.roles.${role.key}`)}
                                    </div>
                                    <dl className="space-y-1">
                                        {role.rows
                                            .filter((row) => row.value)
                                            .map((row, index) => (
                                                <div key={index} className={row.label ? "grid grid-cols-[110px_1fr] gap-2" : ""}>
                                                    {row.label ? <dt className="text-stone-500">{row.label}</dt> : null}
                                                    <dd className="min-w-0 whitespace-pre-line">{row.value}</dd>
                                                </div>
                                            ))}
                                    </dl>
                                </div>
                            ))}
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-2">
                            <Button type="text" icon={<RefreshCw className="size-3.5" />} onClick={() => void run(true)}>
                                {t("canvas.shotPrompt.reanalyze")}
                            </Button>
                            <Button icon={<Copy className="size-3.5" />} onClick={() => copyText(`${prompt}\n\n${sheet}`, t("common.promptCopied"))}>
                                {t("canvas.shotPrompt.copyAll")}
                            </Button>
                            <Button type="primary" icon={<BookmarkPlus className="size-3.5" />} disabled={saved} onClick={() => void save()}>
                                {saved ? t("canvas.shotPrompt.savedShort") : t("canvas.shotPrompt.save")}
                            </Button>
                        </div>
                    </div>
                </div>
            ) : null}
        </Modal>
    );
}
