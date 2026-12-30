import { useEffect, useMemo, useState } from "react";
import { ArrowUp, Coins, LoaderCircle, Maximize2, Square, Volume2, VolumeX } from "lucide-react";
import { Button, Modal, Tooltip } from "antd";
import { useTranslation } from "react-i18next";

import { ModelPicker } from "@/components/model-picker";
import { defaultConfig, resolveModelForCapability, useConfigStore, useEffectiveConfig, type AiConfig } from "@/stores/use-config-store";
import { canvasThemes } from "@/lib/canvas-theme";
import { useThemeStore } from "@/stores/use-theme-store";
import { CanvasImageSettingsPopover } from "./canvas-image-settings-popover";
import { CanvasPromptLibrary } from "./canvas-prompt-library";
import { CanvasAudioSettingsPopover, type CanvasAudioSettingKey } from "./canvas-audio-settings-popover";
import { CanvasPromptChipInput } from "./canvas-prompt-chip-input";
import { CanvasVideoSettingsPopover } from "./canvas-video-settings-popover";
import { CanvasTextSettingsPopover } from "./canvas-text-settings-popover";
import { CanvasNodeType, type CanvasGenerationMode, type CanvasNodeData } from "@/types/canvas";
import type { CanvasResourceReference } from "@/lib/canvas/canvas-resource-references";
import type { NodeGenerationInput } from "./canvas-node-generation";
import { preflightFromInputs } from "@/lib/models/preflight-from-inputs";
import { preflightBlocks } from "@/lib/models/preflight";
import { PreflightNotice } from "@/components/models/preflight-notice";
import { selectableModelsByCapability, modelOptionName } from "@/stores/use-config-store";
import { estimateAudioCost, estimateImageCost, estimateVideoCost, formatCost, formatTimeRange } from "@/lib/models/pricing";
import { qualityTier } from "@/lib/images/output-estimate";
import { estimateGenerationTime } from "@/stores/use-generation-stats-store";

export type CanvasNodeGenerationMode = CanvasGenerationMode;

type CanvasNodePromptPanelProps = {
    node: CanvasNodeData;
    isRunning: boolean;
    onPromptChange: (nodeId: string, prompt: string) => void;
    onConfigChange: (nodeId: string, patch: Partial<CanvasNodeData["metadata"]>) => void;
    onGenerate: (nodeId: string, mode: CanvasNodeGenerationMode, prompt: string) => void;
    onStop: (nodeId: string) => void;
    mentionReferences?: CanvasResourceReference[];
    /** Connected references (images/videos/audios/texts) for the per-model pre-check */
    inputs?: NodeGenerationInput[];
    onImageSettingsOpenChange?: (open: boolean) => void;
    modeOverride?: CanvasNodeGenerationMode; // Plugin nodes set their generation type through useBuiltinPanel.mode.
};

export function CanvasNodePromptPanel({ node, isRunning, onPromptChange, onConfigChange, onGenerate, onStop, mentionReferences = [], inputs = [], onImageSettingsOpenChange, modeOverride }: CanvasNodePromptPanelProps) {
    const { t } = useTranslation();
    const globalConfig = useEffectiveConfig();
    const openConfigDialog = useConfigStore((state) => state.openConfigDialog);
    const theme = canvasThemes[useThemeStore((state) => state.theme)];
    const mode = modeOverride ?? defaultMode(node.type);
    const config = buildNodeConfig(globalConfig, node, mode);
    const hasTextContent = node.type === CanvasNodeType.Text && Boolean(node.metadata?.content?.trim());
    const hasImageContent = node.type === CanvasNodeType.Image && Boolean(node.metadata?.content);
    const isEditingExistingContent = hasTextContent || hasImageContent;
    const [prompt, setPrompt] = useState(node.metadata?.composerContent ?? node.metadata?.prompt ?? "");
    const [expanded, setExpanded] = useState(false);
    // Pre-check: what's connected against the selected model's spec
    const preflight = useMemo(() => (mode === "image" || mode === "video" ? preflightFromInputs(mode, config, inputs) : null), [mode, config, inputs]);
    const blocked = preflight ? preflightBlocks(preflight.issues) : false;
    // Estimated cost and time (1.9.37): chip “0.085 cr · $0.009 · ≈ 30 s–1.5 min” next to Generate.
    const estimate = useMemo(() => {
        const count = Math.max(1, Number(config.count) || 1);
        const cost =
            mode === "image"
                ? estimateImageCost({ model: config.model, tier: qualityTier(config.quality) ?? undefined, count, edit: inputs.some((input) => Boolean(input.image)) })
                : mode === "video"
                  ? estimateVideoCost({
                        model: config.model,
                        seconds: config.videoSeconds,
                        vquality: config.vquality,
                        audio: config.videoGenerateAudio === "true",
                        imageToVideo: inputs.some((input) => Boolean(input.image)),
                        referenceVideo: inputs.some((input) => Boolean(input.video)),
                    })
                  : mode === "audio"
                    ? estimateAudioCost({ model: config.model })
                    : null;
        const time = mode === "image" || mode === "video" || mode === "audio" ? estimateGenerationTime(mode, config.model, qualityTier(config.quality) ?? undefined) : null;
        return { cost, time };
    }, [mode, config.model, config.quality, config.count, config.videoSeconds, config.vquality, config.videoGenerateAudio, inputs]);
    const pickSuggestedModel = (name: string) => {
        const full = selectableModelsByCapability(config, mode === "video" ? "video" : "image").find((model) => modelOptionName(model).toLowerCase() === name.toLowerCase());
        if (full) onConfigChange(node.id, { model: full });
    };

    // Restore prompts only when switching nodes; preserve the current input after generation on the same node.
    useEffect(() => {
        setPrompt(node.metadata?.composerContent ?? node.metadata?.prompt ?? "");
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [node.id]);

    const updatePrompt = (value: string) => {
        setPrompt(value);
        if (isEditingExistingContent) onConfigChange(node.id, { composerContent: value });
        else onPromptChange(node.id, value);
    };

    const submit = () => {
        const text = prompt.trim();
        if (!text || isRunning || blocked) return;
        onGenerate(node.id, mode, text);
    };

    const openExpandedEditor = () => {
        setExpanded(true);
    };

    return (
        <div
            data-canvas-no-zoom
            data-canvas-prompt-panel={node.id}
            className="rounded-2xl border p-3 shadow-2xl backdrop-blur"
            style={{ background: theme.toolbar.panel, borderColor: theme.toolbar.border, color: theme.node.text }}
            onMouseDown={(event) => event.stopPropagation()}
            onPointerDown={(event) => event.stopPropagation()}
            onWheel={(event) => event.stopPropagation()}
        >
            <CanvasPromptChipInput
                value={prompt}
                references={mentionReferences}
                nodeId={node.id}
                onChange={updatePrompt}
                onSubmit={submit}
                className="thin-scrollbar h-40 w-full cursor-text resize-none rounded-xl px-3 py-2 text-sm leading-5 outline-none"
                style={{ background: "transparent", color: theme.node.text }}
                placeholder={t(`canvas.promptPanel.${mode === "image" && hasImageContent ? "editImage" : mode === "text" && hasTextContent ? "editText" : mode}`)}
            />

            {preflight ? <PreflightNotice issues={preflight.issues} suggestions={preflight.suggestions} onPickModel={pickSuggestedModel} className="mt-2" /> : null}
            {/* Row 1: model (takes the available width) + generation settings; in a narrow panel the settings wrap (1.9.136) */}
            <div className="mt-2 flex w-full min-w-0 flex-wrap items-center gap-2">
                {mode === "image" ? (
                    <>
                        <div className="min-w-[220px] flex-1">
                            <ModelPicker config={config} value={config.model} onChange={(model) => onConfigChange(node.id, { model })} capability="image" onMissingConfig={() => openConfigDialog(true)} fullWidth className="!h-9" refs={preflight?.refs} showCapabilities />
                        </div>
                        <CanvasImageSettingsPopover
                            config={config}
                            placement="topLeft"
                            buttonClassName="!h-9 !max-w-full shrink-0 !justify-start !rounded-full !px-3"
                            onConfigChange={(key, value) => onConfigChange(node.id, key === "count" ? { count: Number(value) || 1 } : { [key]: value })}
                            onMissingConfig={() => openConfigDialog(true)}
                            onOpenChange={onImageSettingsOpenChange}
                        />
                    </>
                ) : mode === "video" ? (
                    <>
                        <div className="min-w-[220px] flex-1">
                            <ModelPicker config={config} value={config.model} onChange={(model) => onConfigChange(node.id, { model })} capability="video" onMissingConfig={() => openConfigDialog(true)} fullWidth className="!h-9" refs={preflight?.refs} showCapabilities />
                        </div>
                        <CanvasVideoSettingsPopover config={config} buttonClassName="!h-9 !max-w-full shrink-0 !justify-start !rounded-full !px-3" onConfigChange={(key, value) => onConfigChange(node.id, videoConfigPatch(key, value))} />
                    </>
                ) : mode === "audio" ? (
                    <>
                        <div className="min-w-[220px] flex-1">
                            <ModelPicker config={config} value={config.model} onChange={(model) => onConfigChange(node.id, { model })} capability="audio" onMissingConfig={() => openConfigDialog(true)} fullWidth className="!h-9" />
                        </div>
                        <CanvasAudioSettingsPopover config={config} buttonClassName="!h-9 !max-w-full shrink-0 !justify-start !rounded-full !px-3" onConfigChange={(key, value) => onConfigChange(node.id, audioConfigPatch(key, value))} />
                    </>
                ) : (
                    <>
                        <div className="min-w-[220px] flex-1">
                            <ModelPicker config={config} value={config.model} onChange={(model) => onConfigChange(node.id, { model })} capability="text" onMissingConfig={() => openConfigDialog(true)} fullWidth className="!h-9" />
                        </div>
                        <CanvasTextSettingsPopover config={config} count={node.metadata?.textCount || 1} onConfigChange={(_, value) => onConfigChange(node.id, { reasoningEffort: value })} onCountChange={(textCount) => onConfigChange(node.id, { textCount })} />
                    </>
                )}
            </div>
            {/* Row 2: utilities on the left, main action (Generate / Stop) on the right, with its own space */}
            <div className="mt-2 flex min-w-0 items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-1">
                    <Tooltip title={t("canvas.promptPanel.expandEditor")}>
                        <Button type="text" className="!h-8 !w-8 !min-w-8 shrink-0 !rounded-full !bg-transparent !p-0" style={{ color: theme.node.text }} icon={<Maximize2 className="size-3.5" />} onClick={openExpandedEditor} aria-label={t("canvas.promptPanel.expandEditor")} />
                    </Tooltip>
                    <CanvasPromptLibrary onSelect={updatePrompt} />
                    {/* “With audio / No audio” (1.9.78): with “No audio” the clip is delivered without a sound track for any model. */}
                    {mode === "video" ? (
                        <Tooltip title={t(node.metadata?.silentVideo ? "canvas.promptPanel.audioOffHint" : "canvas.promptPanel.audioOnHint")}>
                            <button
                                type="button"
                                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border px-2.5 text-xs font-medium transition-colors"
                                style={node.metadata?.silentVideo ? { borderColor: theme.toolbar.border, color: theme.node.text, background: "transparent" } : { borderColor: "transparent", color: theme.node.text, background: theme.toolbar.border }}
                                aria-pressed={!node.metadata?.silentVideo}
                                aria-label={t(node.metadata?.silentVideo ? "canvas.promptPanel.audioOff" : "canvas.promptPanel.audioOn")}
                                onClick={() => onConfigChange(node.id, node.metadata?.silentVideo ? { silentVideo: false, generateAudio: "true" } : { silentVideo: true, generateAudio: "false" })}
                            >
                                {node.metadata?.silentVideo ? <VolumeX className="size-3.5" /> : <Volume2 className="size-3.5" />}
                                <span>{t(node.metadata?.silentVideo ? "canvas.promptPanel.audioOff" : "canvas.promptPanel.audioOn")}</span>
                            </button>
                        </Tooltip>
                    ) : null}
                    {!isRunning && (estimate.cost || estimate.time) ? (
                        <span
                            className="ml-1 inline-flex items-center gap-1 whitespace-nowrap text-[11px] tabular-nums opacity-70"
                            title={`${estimate.cost ? t("canvas.promptPanel.estimateCostHint", { model: estimate.cost.priceModel, spec: estimate.cost.spec }) : t("canvas.promptPanel.estimateNoPrice")}${estimate.time ? ` · ${estimate.time.measured ? t("canvas.progress.measured") : t("canvas.progress.estimated")}` : ""}`}
                        >
                            <Coins className="size-3 shrink-0" />
                            <span>
                                {estimate.cost ? `${estimate.cost.exact ? "" : "~"}${formatCost(estimate.cost)}` : t("canvas.promptPanel.estimateNoPrice")}
                                {estimate.time ? ` · ${formatTimeRange(estimate.time.range)}` : ""}
                            </span>
                        </span>
                    ) : null}
                    {isRunning ? (
                        <span className="ml-1 inline-flex min-w-0 items-center gap-1.5 truncate text-xs opacity-70">
                            <LoaderCircle className="size-3.5 shrink-0 animate-spin" />
                            <span className="truncate">{t("canvas.promptPanel.generating")}</span>
                        </span>
                    ) : null}
                </div>
                <Button
                    type="primary"
                    className="!h-9 shrink-0 !rounded-full !px-4"
                    danger={isRunning}
                    disabled={!isRunning && (!prompt.trim() || blocked)}
                    title={blocked ? t("models.preflight.blockedTitle") : undefined}
                    onClick={() => (isRunning ? onStop(node.id) : submit())}
                    aria-label={t(isRunning ? "canvas.promptPanel.stopGeneration" : "canvas.promptPanel.generate")}
                >
                    <span className="flex items-center gap-1.5">
                        {isRunning ? (
                            <>
                                <Square className="size-3 fill-current" />
                                <span className="text-xs font-medium">{t("canvas.promptPanel.stop")}</span>
                            </>
                        ) : (
                            <>
                                <ArrowUp className="size-4" />
                                <span className="text-xs font-medium">{t("canvas.promptPanel.generate")}</span>
                            </>
                        )}
                    </span>
                </Button>
            </div>
            <Modal title={t("canvas.promptPanel.editorTitle")} open={expanded} centered width={760} footer={null} onCancel={() => setExpanded(false)} destroyOnHidden>
                <div data-canvas-no-zoom className="pt-2" onWheelCapture={(event) => event.stopPropagation()}>
                    <CanvasPromptChipInput
                        value={prompt}
                        references={mentionReferences}
                        nodeId={node.id}
                        onChange={updatePrompt}
                        className="thin-scrollbar h-[52dvh] min-h-80 w-full cursor-text overflow-y-auto rounded-xl border p-4 text-[15px] leading-6 outline-none"
                        style={{ background: "transparent", borderColor: theme.toolbar.border, color: theme.node.text }}
                        placeholder={t(`canvas.promptPanel.${mode === "image" && hasImageContent ? "editImage" : mode === "text" && hasTextContent ? "editText" : mode}`)}
                    />
                </div>
            </Modal>
        </div>
    );
}

function defaultMode(type: CanvasNodeData["type"]): CanvasNodeGenerationMode {
    return type === CanvasNodeType.Text ? "text" : type === CanvasNodeType.Video ? "video" : type === CanvasNodeType.Audio ? "audio" : "image";
}

function buildNodeConfig(globalConfig: AiConfig, node: CanvasNodeData, mode: CanvasNodeGenerationMode): AiConfig {
    return {
        ...globalConfig,
        model: resolveModelForCapability(globalConfig, node.metadata?.model, mode),
        reasoningEffort: node.metadata?.reasoningEffort || globalConfig.reasoningEffort || defaultConfig.reasoningEffort,
        quality: node.metadata?.quality || globalConfig.quality || defaultConfig.quality,
        size: node.metadata?.size || globalConfig.size || defaultConfig.size,
        background: node.metadata?.background ?? globalConfig.background ?? defaultConfig.background,
        videoSeconds: node.metadata?.seconds || globalConfig.videoSeconds || defaultConfig.videoSeconds,
        vquality: node.metadata?.vquality || globalConfig.vquality || defaultConfig.vquality,
        videoGenerateAudio: node.metadata?.generateAudio || globalConfig.videoGenerateAudio || defaultConfig.videoGenerateAudio,
        videoWatermark: node.metadata?.watermark || globalConfig.videoWatermark || defaultConfig.videoWatermark,
        audioVoice: node.metadata?.audioVoice || globalConfig.audioVoice || defaultConfig.audioVoice,
        audioFormat: node.metadata?.audioFormat || globalConfig.audioFormat || defaultConfig.audioFormat,
        audioSpeed: node.metadata?.audioSpeed || globalConfig.audioSpeed || defaultConfig.audioSpeed,
        audioInstructions: node.metadata?.audioInstructions || globalConfig.audioInstructions || defaultConfig.audioInstructions,
        count: String(node.metadata?.count || (mode === "image" && globalConfig.canvasImageCount) || globalConfig.count || defaultConfig.count),
    };
}

function videoConfigPatch(key: keyof AiConfig, value: string) {
    if (key === "videoSeconds") return { seconds: value };
    if (key === "videoGenerateAudio") return { generateAudio: value };
    if (key === "videoWatermark") return { watermark: value };
    return { [key]: value };
}

function audioConfigPatch(key: CanvasAudioSettingKey, value: string) {
    if (key === "audioVoice") return { audioVoice: value };
    if (key === "audioFormat") return { audioFormat: value };
    if (key === "audioSpeed") return { audioSpeed: value };
    return { audioInstructions: value };
}
