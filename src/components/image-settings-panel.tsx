import { type ReactNode, useState } from "react";
import { ConfigProvider, Switch } from "antd";
import { useTranslation } from "react-i18next";
import { Brain, ChevronRight, CircleAlert, CircleCheck, CircleHelp, Globe, Monitor, Printer, Smartphone } from "lucide-react";
import { findModelCapabilities } from "@/lib/models/model-capabilities";
import { isNanoBanana3, NB3_THINKING_LEVELS } from "@/lib/models/nano-banana-3";

import i18n from "@/i18n";
import { type CanvasTheme } from "@/lib/canvas-theme";
import { StepperInput } from "@/components/ui/stepper-input";
import { closestRatio, describeOutput, parseExactSize, parseRatio, qualityTier, sizeForRatio, supportedTiers, TIER_QUALITY, type ImageTier } from "@/lib/images/output-estimate";
import type { AiConfig } from "@/stores/use-config-store";

// 1.9.36: before, Quality, W×H Size and Aspect Ratio (“16:9(2k)”, “1:1(4k)”) wrote the same `size` and overwrote each other.
// Now: Format (aspect ratio only) + Resolution (Auto/1K/2K/4K → quality low/medium/high) + Estimated output,
// and the exact pixel size becomes a collapsed advanced option.
const DIMENSION_STEP = 16;
const BASE_TIERS: ImageTier[] = ["1k", "2k", "4k"];

const formatOptions = [
    { value: "1:1", label: "1:1", width: 1, height: 1 },
    { value: "16:9", label: "16:9", width: 16, height: 9 },
    { value: "9:16", label: "9:16", width: 9, height: 16 },
    { value: "4:5", label: "4:5", width: 4, height: 5 },
    { value: "3:2", label: "3:2", width: 3, height: 2 },
    { value: "2:3", label: "2:3", width: 2, height: 3 },
    { value: "4:3", label: "4:3", width: 4, height: 3 },
    { value: "3:4", label: "3:4", width: 3, height: 4 },
    { value: "21:9", label: "21:9", width: 21, height: 9 },
    { value: "2.39:1", label: "2.39:1", width: 2.39, height: 1 },
    { value: "1.85:1", label: "1.85:1", width: 1.85, height: 1 },
    { value: "5:4", label: "5:4", width: 5, height: 4 },
];

/** Sizes inherited from earlier versions (“2400x1008”…): still recognized as their format. */
const LEGACY_SIZES: Record<string, string> = {
    "2400x1008": "2.39:1",
    "1888x1024": "1.85:1",
    "1024x1280": "4:5",
    "2048x2048": "1:1",
    "2048x1152": "16:9",
    "1152x2048": "9:16",
    "3840x2160": "16:9",
    "2160x3840": "9:16",
};

export const imageAspectOptions = [...formatOptions.map((item) => ({ value: item.value, label: item.label }))];

/** What will be requested with the current configuration: format, level, actual pixels (same arithmetic as resolveSize) and usage estimate. */
export function describeImageOutput(config: Pick<AiConfig, "size" | "quality">) {
    const size = (config.size || "auto").trim();
    const quality = (config.quality || "auto").trim().toLowerCase();
    const tier = qualityTier(quality);
    const dimensions = parseExactSize(size);
    const ratios = formatOptions.map((item) => item.value);
    const custom = Boolean(dimensions);
    const ratio = dimensions ? LEGACY_SIZES[size] || closestRatio(dimensions.width, dimensions.height, ratios) : size.toLowerCase() === "auto" ? null : size;
    const pixels = dimensions || (ratio ? sizeForRatio(ratio, tier) : null);
    const estimate = pixels ? describeOutput(pixels.width, pixels.height) : null;
    return { size, quality, tier, ratio, custom, pixels, estimate, auto: !pixels };
}

type ImageSettingsPanelProps = {
    config: AiConfig;
    onConfigChange: (key: "quality" | "size" | "count" | "background" | "imageThinking" | "imageSearch", value: string) => void;
    theme: CanvasTheme;
    showTitle?: boolean;
    className?: string;
    maxCount?: number;
};

export function ImageSettingsPanel({ config, onConfigChange, theme, showTitle = true, className = "w-[320px] space-y-4 rounded-2xl px-1 py-0.5", maxCount = 30 }: ImageSettingsPanelProps) {
    const { t } = useTranslation();
    const [showExact, setShowExact] = useState(false);
    const [snapDimensionToStep, setSnapDimensionToStep] = useState(true);
    const count = Math.max(1, Math.min(maxCount, Math.floor(Math.abs(Number(config.count)) || 1)));
    const transparentBackground = config.background === "transparent";
    // Model sheet: does it support transparent background? true / false / not documented
    const caps = findModelCapabilities(config.model || config.imageModel, "image");
    const transparentSupport: "yes" | "no" | "unknown" = caps?.transparent === true ? "yes" : caps?.transparent === false ? "no" : "unknown";
    // Levels and formats documented by the model (null = not documented: nothing is dimmed)
    const modelTiers = supportedTiers(caps);
    const supportedRatios = caps?.aspectRatios?.length ? caps.aspectRatios.map((ratio) => ratio.toLowerCase()) : null;
    const output = describeImageOutput(config);
    const activeTier = output.custom && output.estimate ? output.estimate.tier : output.tier || "auto";
    // The selected level exceeds the model's maximum → warn showing the maximum
    const clampedTier = modelTiers && activeTier !== "auto" && !modelTiers.includes(activeTier) ? modelTiers[modelTiers.length - 1] : null;
    const dimensions = output.pixels || { width: 1024, height: 1024 };
    // 8K only appears if the model documents it (Nano Banana 3)
    const TIERS: ImageTier[] = modelTiers?.includes("8k") ? [...BASE_TIERS, "8k"] : BASE_TIERS;
    const nb3 = isNanoBanana3(config.model || config.imageModel);
    const thinking = (config.imageThinking || "medium").toLowerCase();
    const searchOn = config.imageSearch === "true";
    const selectFormat = (value: string) => {
        onConfigChange("size", value);
    };
    const selectTier = (tier: ImageTier | "auto") => {
        if (tier === "auto") {
            onConfigChange("quality", "auto");
            return;
        }
        onConfigChange("quality", TIER_QUALITY[tier]);
        // With an exact size, the pixels for the same format are recalculated for the new level
        if (output.custom && output.ratio) {
            const pixels = sizeForRatio(output.ratio, tier);
            if (pixels) onConfigChange("size", `${pixels.width}x${pixels.height}`);
        }
    };
    const updateDimension = (key: "width" | "height", value: number | null) => {
        const next = Math.max(1, Math.floor(value || dimensions[key] || 1024));
        const width = key === "width" ? next : dimensions.width;
        const height = key === "height" ? next : dimensions.height;
        onConfigChange("size", `${alignDimension(width, snapDimensionToStep)}x${alignDimension(height, snapDimensionToStep)}`);
    };
    const ratioSupported = (value: string) => !supportedRatios || supportedRatios.includes(value.toLowerCase());
    // 1.9.161: besides the usual formats, the ones the model documents (2:1, 1:4, 9:21, 8:1…)
    const allFormats = [
        ...formatOptions,
        ...(caps?.aspectRatios || [])
            .filter((r) => /^\d+(\.\d+)?:\d+(\.\d+)?$/.test(r) && !formatOptions.some((f) => f.value === r))
            .map((r) => { const [w, h] = r.split(":").map(Number); return { value: r, label: r, width: w, height: h }; }),
    ];

    return (
        <ImageSettingsTheme theme={theme}>
            <div
                className={className}
                style={{ color: theme.node.text }}
                onMouseDown={(event) => {
                    event.stopPropagation();
                    if (event.target instanceof HTMLInputElement) return;
                    if (document.activeElement instanceof HTMLInputElement && event.currentTarget.contains(document.activeElement)) document.activeElement.blur();
                }}
            >
                {showTitle ? <div className="text-lg font-semibold">{t("settingsPanels.image.title")}</div> : null}
                {/* Format: aspect ratios only; ratios the model doesn't document are dimmed */}
                <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                        <SettingTitle color={theme.node.muted}>{t("settingsPanels.image.format")}</SettingTitle>
                        {output.custom ? (
                            <span className="text-[11px]" style={{ color: theme.node.muted }}>
                                {t("settingsPanels.image.customFormat", { ratio: output.ratio || "" })}
                            </span>
                        ) : null}
                    </div>
                    <div className="grid grid-cols-6 gap-1.5">
                        {allFormats.map((item) => {
                            const selected = output.ratio === item.value;
                            const supported = ratioSupported(item.value);
                            return (
                                <button
                                    key={item.value}
                                    type="button"
                                    className="flex h-12 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg border bg-transparent text-[11px] transition hover:opacity-80"
                                    style={{ borderColor: selected ? theme.node.text : theme.node.stroke, color: theme.node.text, opacity: supported ? 1 : 0.4, background: selected ? `${theme.node.text}12` : "transparent" }}
                                    title={supported ? item.label : t("settingsPanels.image.ratioNotDocumented", { model: caps?.id || "" })}
                                    onMouseDown={(event) => event.stopPropagation()}
                                    onClick={() => selectFormat(item.value)}
                                >
                                    <AspectIcon width={item.width} height={item.height} color={theme.node.text} />
                                    <span className="leading-none">{item.label}</span>
                                </button>
                            );
                        })}
                    </div>
                    <button
                        type="button"
                        className="text-[11px] underline-offset-2 hover:underline"
                        style={{ color: theme.node.muted, opacity: output.auto ? 1 : 0.8 }}
                        onMouseDown={(event) => event.stopPropagation()}
                        onClick={() => onConfigChange("size", "auto")}
                    >
                        {output.auto ? `✓ ${t("settingsPanels.image.formatAuto")}` : t("settingsPanels.image.formatAuto")}
                    </button>
                </div>
                {/* Resolution: Auto/1K/2K/4K with their use; levels the model doesn't document are dimmed */}
                <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                        <SettingTitle color={theme.node.muted}>{t("settingsPanels.image.resolution")}</SettingTitle>
                        {modelTiers ? (
                            <span className="text-[11px]" style={{ color: theme.node.muted }}>
                                {t("settingsPanels.image.modelMax", { model: caps?.id || "", tier: modelTiers[modelTiers.length - 1].toUpperCase() })}
                            </span>
                        ) : null}
                    </div>
                    <div className={`grid gap-1.5 ${TIERS.length > 3 ? "grid-cols-5" : "grid-cols-4"}`}>
                        <TierPill selected={activeTier === "auto"} theme={theme} title={t("settingsPanels.image.tierAutoHint")} onClick={() => selectTier("auto")}>
                            <span className="text-sm font-medium">{t("settingsPanels.common.auto")}</span>
                            <span className="text-[10px] opacity-70">{t("settingsPanels.image.tierAutoSub")}</span>
                        </TierPill>
                        {TIERS.map((tier) => {
                            const supported = !modelTiers || modelTiers.includes(tier);
                            return (
                                <TierPill
                                    key={tier}
                                    selected={activeTier === tier}
                                    dimmed={!supported}
                                    theme={theme}
                                    title={supported ? t(`settingsPanels.image.tier${tier}Hint`) : t("settingsPanels.image.tierNotSupported", { model: caps?.id || "", tier: tier.toUpperCase() })}
                                    onClick={() => selectTier(tier)}
                                >
                                    <span className="text-sm font-medium">{t(`settingsPanels.image.tier${tier}`)}</span>
                                    <span className="text-[10px] opacity-70">{t(`settingsPanels.image.tier${tier}Sub`)}</span>
                                </TierPill>
                            );
                        })}
                    </div>
                </div>
                {/* Estimated output: real pixels, MP, recommended use and print size at 300/150 dpi */}
                <div className="rounded-xl border px-3 py-2 text-xs leading-5" style={{ borderColor: theme.node.stroke, background: theme.node.fill }}>
                    {output.estimate ? (
                        <>
                            <div className="flex items-center justify-between gap-2">
                                <span className="font-medium">
                                    {t("settingsPanels.image.output")}: {output.estimate.width} × {output.estimate.height} px · {output.estimate.megapixels} MP
                                </span>
                                <span className="inline-flex items-center gap-1" style={{ color: theme.node.muted }}>
                                    {output.estimate.use === "print" ? <Printer className="size-3.5" /> : output.estimate.use === "hd" ? <Monitor className="size-3.5" /> : <Smartphone className="size-3.5" />}
                                    {t(`settingsPanels.image.use.${output.estimate.use}`)}
                                </span>
                            </div>
                            <div style={{ color: theme.node.muted }}>
                                {t("settingsPanels.image.print", {
                                    w300: output.estimate.printCm300.width,
                                    h300: output.estimate.printCm300.height,
                                    w150: output.estimate.printCm150.width,
                                    h150: output.estimate.printCm150.height,
                                })}
                            </div>
                            {clampedTier ? (
                                <div className="flex items-center gap-1" style={{ color: "#d4a640" }}>
                                    <CircleAlert className="size-3 shrink-0" />
                                    <span>{t("settingsPanels.image.tierClamped", { model: caps?.id || "", tier: clampedTier.toUpperCase() })}</span>
                                </div>
                            ) : null}
                        </>
                    ) : (
                        <div style={{ color: theme.node.muted }}>{t("settingsPanels.image.outputAuto")}</div>
                    )}
                </div>
                {/* Exact size in pixels: collapsed advanced option (snapped to multiples of 16) */}
                <div className="space-y-2">
                    <button type="button" className="flex items-center gap-1 text-xs font-medium" style={{ color: theme.node.muted }} onMouseDown={(event) => event.stopPropagation()} onClick={() => setShowExact((value) => !value)}>
                        <ChevronRight className={`size-3.5 transition-transform ${showExact ? "rotate-90" : ""}`} />
                        {t("settingsPanels.image.exactSize")}
                        {output.custom ? (
                            <span className="ml-1 rounded-full px-1.5 text-[10px]" style={{ background: `${theme.node.text}14` }}>
                                {dimensions.width}×{dimensions.height}
                            </span>
                        ) : null}
                    </button>
                    {showExact ? (
                        <div className="space-y-2 pl-1">
                            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2.5">
                                <DimensionInput prefix="W" value={dimensions.width} disabled={false} theme={theme} alignToStep={snapDimensionToStep} onChange={(value) => updateDimension("width", value)} />
                                <span className="text-lg opacity-45">↔</span>
                                <DimensionInput prefix="H" value={dimensions.height} disabled={false} theme={theme} alignToStep={snapDimensionToStep} onChange={(value) => updateDimension("height", value)} />
                            </div>
                            <div className="flex items-center justify-between gap-2 text-[11px]" style={{ color: theme.node.muted }}>
                                <span>{t("settingsPanels.image.exactHint")}</span>
                                <span className="inline-flex items-center gap-1.5" title={t("settingsPanels.image.align16Hint")} onMouseDown={(event) => event.stopPropagation()}>
                                    {t("settingsPanels.image.align16")}
                                    <Switch size="small" checked={snapDimensionToStep} onChange={setSnapDimensionToStep} />
                                </span>
                            </div>
                        </div>
                    ) : null}
                </div>
                {/* Nano Banana 3: reasoning and Google search (shown only with this model) */}
                {nb3 ? (
                    <div className="space-y-3 rounded-xl border px-3 py-2.5" style={{ borderColor: theme.node.stroke }}>
                        <div className="space-y-1.5">
                            <div className="flex items-center gap-1.5">
                                <Brain className="size-3.5" style={{ color: theme.node.muted }} />
                                <SettingTitle color={theme.node.muted}>{t("nb3.thinking")}</SettingTitle>
                            </div>
                            <div className="grid grid-cols-3 gap-1.5">
                                {NB3_THINKING_LEVELS.map((level) => (
                                    <TierPill key={level} selected={thinking === level} theme={theme} title={t(`nb3.thinkingHint_${level}`)} onClick={() => onConfigChange("imageThinking", level)}>
                                        <span className="text-xs font-medium">{t(`nb3.thinking_${level}`)}</span>
                                    </TierPill>
                                ))}
                            </div>
                            <div className="text-[11px] leading-4" style={{ color: theme.node.muted, opacity: 0.8 }}>
                                {t("nb3.thinkingHint")}
                            </div>
                        </div>
                        <div className="flex items-center justify-between gap-3">
                            <div className="space-y-0.5">
                                <div className="flex items-center gap-1.5">
                                    <Globe className="size-3.5" style={{ color: theme.node.muted }} />
                                    <SettingTitle color={theme.node.muted}>{t("nb3.search")}</SettingTitle>
                                </div>
                                <div className="text-[11px] leading-4" style={{ color: theme.node.muted, opacity: 0.8 }}>
                                    {t("nb3.searchHint")}
                                </div>
                            </div>
                            <span onMouseDown={(event) => event.stopPropagation()}>
                                <Switch size="small" checked={searchOn} onChange={(checked) => onConfigChange("imageSearch", checked ? "true" : "")} />
                            </span>
                        </div>
                    </div>
                ) : null}
                <div className="flex items-center justify-between gap-3">
                    <div className="space-y-0.5">
                        <SettingTitle color={theme.node.muted}>{t("settingsPanels.image.transparent")}</SettingTitle>
                        {caps ? (
                            <div className="flex items-center gap-1 text-[11px] leading-4" style={{ color: transparentSupport === "yes" ? "#4ade80" : transparentSupport === "no" ? "#f87171" : "#d4a640" }}>
                                {transparentSupport === "yes" ? <CircleCheck className="size-3 shrink-0" /> : transparentSupport === "no" ? <CircleAlert className="size-3 shrink-0" /> : <CircleHelp className="size-3 shrink-0" />}
                                <span>{t(`models.transparent.${transparentSupport}`, { model: caps.id })}</span>
                            </div>
                        ) : (
                            <div className="text-[11px]" style={{ color: theme.node.muted, opacity: 0.75 }}>
                                {t("settingsPanels.image.transparentHint")}
                            </div>
                        )}
                    </div>
                    <span onMouseDown={(event) => event.stopPropagation()} title={transparentSupport === "no" ? t("models.transparent.no", { model: caps?.id || "" }) : undefined}>
                        <Switch size="small" checked={transparentBackground && transparentSupport !== "no"} disabled={transparentSupport === "no"} onChange={(checked) => onConfigChange("background", checked ? "transparent" : "")} />
                    </span>
                </div>
                {/* Number of images: runs of the same prompt (for different ideas, write “3 versions…” in the prompt) */}
                <div className="flex items-center justify-between gap-3">
                    <div className="space-y-0.5">
                        <SettingTitle color={theme.node.muted}>{t("settingsPanels.image.count")}</SettingTitle>
                        <div className="text-[11px]" style={{ color: theme.node.muted, opacity: 0.75 }}>
                            {t("settingsPanels.image.countHint")}
                        </div>
                    </div>
                    <div className="w-[150px]">
                        <StepperInput value={count} min={1} max={maxCount} theme={theme} suffix={t("settingsPanels.image.images", { count }).replace(/^\d+\s*/, "")} ariaLabel={t("settingsPanels.image.count")} onChange={(value) => onConfigChange("count", String(value))} />
                    </div>
                </div>
            </div>
        </ImageSettingsTheme>
    );
}

export function ImageSettingsTheme({ theme, children }: { theme: CanvasTheme; children: ReactNode }) {
    return (
        <ConfigProvider
            theme={{
                token: { colorBgContainer: theme.toolbar.panel, colorBgElevated: theme.toolbar.panel, colorBorder: theme.node.stroke, colorPrimary: theme.node.activeStroke, colorText: theme.node.text, colorTextLightSolid: theme.node.panel },
                components: { Button: { defaultBg: theme.toolbar.panel, defaultBorderColor: theme.node.stroke, defaultColor: theme.node.text } },
            }}
        >
            {children}
        </ConfigProvider>
    );
}

/** “4K”, “2K”… or “Auto” (the legacy low/medium/high values are shown as their level). */
export function imageQualityLabel(value: string) {
    const tier = qualityTier(value);
    if (tier) return tier.toUpperCase();
    return value === "auto" || !value ? i18n.t("settingsPanels.common.auto") : value;
}

export function imageSizeLabel(size: string) {
    const value = (size || "auto").trim();
    if (value.toLowerCase() === "auto") return i18n.t("settingsPanels.common.auto");
    if (LEGACY_SIZES[value]) return LEGACY_SIZES[value];
    const dimensions = parseExactSize(value);
    if (dimensions) return `${dimensions.width}×${dimensions.height}`;
    // Aspect ratio (“16:9”) or any other value: as is
    if (parseRatio(value)) return value;
    return value;
}

/** Summary for the settings button: “16:9 · 4K” or “1824×1024” with exact size. */
export function imageSettingsSummary(config: Pick<AiConfig, "size" | "quality">) {
    const output = describeImageOutput(config);
    return output.custom && output.pixels ? `${output.pixels.width}×${output.pixels.height}` : `${imageSizeLabel(output.size)} · ${imageQualityLabel(output.quality)}`;
}

function TierPill({ selected, dimmed, theme, title, onClick, children }: { selected: boolean; dimmed?: boolean; theme: CanvasTheme; title?: string; onClick: () => void; children: ReactNode }) {
    return (
        <button
            type="button"
            className="flex h-12 cursor-pointer flex-col items-center justify-center rounded-lg border px-1 transition hover:opacity-80"
            style={{ background: selected ? `${theme.node.text}12` : "transparent", borderColor: selected ? theme.node.text : theme.node.stroke, color: theme.node.text, opacity: dimmed ? 0.4 : 1 }}
            title={title}
            onMouseDown={(event) => event.stopPropagation()}
            onClick={onClick}
        >
            {children}
        </button>
    );
}

function DimensionInput({ prefix, value, disabled, theme, alignToStep, onChange }: { prefix: string; value: number; disabled: boolean; theme: CanvasTheme; alignToStep: boolean; onChange: (value: number | null) => void }) {
    const commit = (input: HTMLInputElement) => {
        const next = alignDimension(Math.max(1, Math.floor(Number(input.value) || value || 1024)), alignToStep);
        input.value = String(next);
        onChange(next);
    };

    return (
        <label className="flex h-9 overflow-hidden rounded-xl text-sm" style={{ background: theme.node.fill, color: theme.node.text, opacity: disabled ? 0.55 : 1 }}>
            <span className="grid w-9 place-items-center" style={{ color: theme.node.muted }}>
                {prefix}
            </span>
            <input
                type="number"
                min={1}
                disabled={disabled}
                className="min-w-0 flex-1 bg-transparent px-2 outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                defaultValue={value || ""}
                key={`${prefix}-${value}`}
                onBlur={(event) => commit(event.currentTarget)}
                onKeyDown={(event) => {
                    if (event.key === "Enter") event.currentTarget.blur();
                }}
                onMouseDown={(event) => event.stopPropagation()}
            />
        </label>
    );
}

function AspectIcon({ width, height, color }: { width: number; height: number; color: string }) {
    const ratio = width / Math.max(0.01, height);
    const boxWidth = ratio >= 1 ? 22 : Math.max(8, 22 * ratio);
    const boxHeight = ratio >= 1 ? Math.max(8, 22 / ratio) : 22;
    return (
        <span className="grid h-6 w-7 place-items-center">
            <span className="rounded-[2px] border-[1.5px]" style={{ width: boxWidth, height: boxHeight, borderColor: color }} />
        </span>
    );
}

function SettingTitle({ children, color }: { children: string; color: string }) {
    return (
        <div className="text-xs font-medium" style={{ color }}>
            {children}
        </div>
    );
}

function alignDimension(value: number, enabled: boolean) {
    return enabled ? Math.ceil(value / DIMENSION_STEP) * DIMENSION_STEP : value;
}
