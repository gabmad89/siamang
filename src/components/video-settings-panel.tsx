import { type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import i18n from "@/i18n";
import { ImageSettingsTheme } from "@/components/image-settings-panel";
import { type CanvasTheme } from "@/lib/canvas-theme";
import { StepperInput } from "@/components/ui/stepper-input";
import { type AiConfig } from "@/stores/use-config-store";
import { durationLabel, findModelCapabilities, type ModelCapabilities } from "@/lib/models/model-capabilities";

const resolutionOptions = [
    { value: "480", label: "480p" },
    { value: "720", label: "720p" },
    { value: "1080", label: "1080p" },
    { value: "2k", label: "2K" },
    { value: "4k", label: "4K" },
];

// 1.9.161 · Options according to the chosen model's sheet (the provider docs): REAL resolutions, formats and durations for each model.
// Without a sheet (new or undocumented model) all options are shown and the provider decides.
function resolutionValue(raw: string) {
    const r = String(raw).trim().toLowerCase();
    if (r === "hd") return "720";
    if (r === "fhd") return "1080";
    if (/^\d+k$/.test(r)) return r;
    return r.replace(/p$/, "");
}
function resolutionText(value: string) {
    return /k$/i.test(value) ? value.toUpperCase() : `${value}p`;
}
function modelResolutionOptions(caps: ModelCapabilities | null) {
    if (!caps || !caps.resolutions.length) return resolutionOptions;
    const values = Array.from(new Set(caps.resolutions.map(resolutionValue)));
    const order = (v: string) => (/k$/i.test(v) ? Number(v.replace(/k$/i, "")) * 1000 : Number(v) || 0);
    return values.sort((a, b) => order(a) - order(b)).map((value) => ({ value, label: resolutionText(value) }));
}
const RATIO_PRESET: Record<string, { value: string; width: number; height: number; labelKey?: string }> = {
    "16:9": { value: "1280x720", width: 1280, height: 720, labelKey: "landscape" },
    "9:16": { value: "720x1280", width: 720, height: 1280, labelKey: "portrait" },
    "1:1": { value: "1024x1024", width: 1024, height: 1024, labelKey: "square" },
    "21:9": { value: "21:9", width: 2352, height: 1008, labelKey: "cinemascope" },
};
function ratioOption(ratio: string) {
    const preset = RATIO_PRESET[ratio];
    if (preset) return { value: preset.value, labelKey: preset.labelKey, ratio, width: preset.width, height: preset.height };
    const [a, b] = ratio.split(":").map(Number);
    const w = a >= b ? 1200 : Math.round((1200 * a) / b);
    const h = a >= b ? Math.round((1200 * b) / a) : 1200;
    return { value: ratio, labelKey: undefined as string | undefined, ratio, width: w, height: h };
}
function modelSizeOptions(caps: ModelCapabilities | null) {
    const ratios = caps && caps.aspectRatios.length ? caps.aspectRatios : ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9", "3:2", "2:3"];
    const list = ratios.filter((r) => /^\d+(\.\d+)?:\d+(\.\d+)?$/.test(r)).map(ratioOption);
    return [...list, { value: "auto", labelKey: "auto" as string | undefined, ratio: "", width: 0, height: 0 }];
}
function modelSecondOptions(caps: ModelCapabilities | null) {
    if (caps?.durations?.length) return { pills: caps.durations, min: Math.min(...caps.durations), max: Math.max(...caps.durations), fixed: true };
    if (caps?.durationRange) {
        const { min, max } = caps.durationRange;
        const pills = Array.from(new Set([min, 5, 8, 10, 15, 20, 30, max].filter((v) => v >= min && v <= max))).sort((a, b) => a - b);
        return { pills, min, max, fixed: false };
    }
    return { pills: [5, 10, 15, 20, 30], min: 1, max: 60, fixed: false };
}

const sizeOptions = [
    { value: "1280x720", labelKey: "landscape", ratio: "16:9", width: 1280, height: 720 },
    { value: "720x1280", labelKey: "portrait", ratio: "9:16", width: 720, height: 1280 },
    { value: "21:9", labelKey: "cinemascope", ratio: "21:9", width: 2352, height: 1008 },
    { value: "1024x1024", labelKey: "square", ratio: "1:1", width: 1024, height: 1024 },
    { value: "1792x1024", labelKey: "widescreen", ratio: "7:4", width: 1792, height: 1024 },
    { value: "1024x1792", labelKey: "tall", ratio: "4:7", width: 1024, height: 1792 },
    { value: "auto", labelKey: "auto", ratio: "", width: 0, height: 0 },
];

const secondOptions = [5, 10, 15, 20, 30];

export const videoResolutionOptions = resolutionOptions.map((item) => ({ value: item.value, label: item.label }));
export const videoSizeOptions = sizeOptions.map((item) => ({ value: item.value, get label() { return i18n.t(`settingsPanels.video.sizes.${item.labelKey}`); } }));
export const videoSecondOptions = secondOptions.map((value) => String(value));

type VideoSettingsPanelProps = {
    config: AiConfig;
    onConfigChange: (key: "vquality" | "size" | "videoSeconds" | "videoGenerateAudio" | "videoWatermark", value: string) => void;
    theme: CanvasTheme;
    showTitle?: boolean;
    className?: string;
};

export function VideoSettingsPanel({ config, onConfigChange, theme, showTitle = true, className = "w-[320px] space-y-4 rounded-2xl px-1 py-0.5" }: VideoSettingsPanelProps) {
    const { t } = useTranslation();
    const seconds = config.videoSeconds || "6";
    const caps = findModelCapabilities((config as AiConfig & { model?: string }).model || config.videoModel, "video");
    const resOptions = modelResolutionOptions(caps);
    const sizeChoices = modelSizeOptions(caps);
    const secondsInfo = modelSecondOptions(caps);
    const rangeText = caps ? [durationLabel(caps), caps.resolutions.length ? resOptions.map((o) => o.label).join("/") : ""].filter(Boolean).join(" · ") : "";
    const size = normalizeVideoSizeValue(config.size);
    const dimensions = readSizeDimensions(size);
    const resolution = normalizeVideoResolutionValue(config.vquality);
    const updateDimension = (key: "width" | "height", value: number | null) => {
        const next = Math.max(1, Math.floor(value || dimensions[key] || 720));
        onConfigChange("size", `${key === "width" ? next : dimensions.width}x${key === "height" ? next : dimensions.height}`);
    };

    return (
        <ImageSettingsTheme theme={theme}>
            <div className={className} style={{ color: theme.node.text }} onMouseDown={(event) => event.stopPropagation()}>
                {showTitle ? <div className="text-lg font-semibold">{t("settingsPanels.video.title")}</div> : null}
                <div className="text-xs" style={{ color: theme.node.muted }}>
                    {caps ? t("settingsPanels.video.modelRange", { range: `${caps.id}${rangeText ? ` · ${rangeText}` : ""}` }) : t("settingsPanels.video.modelUnknown")}
                </div>
                <SettingGroup title={t("settingsPanels.video.quality")} color={theme.node.muted}>
                    <div className="grid grid-cols-5 gap-2">
                        {resOptions.map((item) => (
                            <OptionPill key={item.value} selected={resolution === item.value} theme={theme} onClick={() => onConfigChange("vquality", item.value)}>
                                {item.label}
                            </OptionPill>
                        ))}
                        <ResolutionInput value={resOptions.some((item) => item.value === resolution) ? "" : resolution} placeholder={t("settingsPanels.video.otherResolution")} theme={theme} onChange={(value) => onConfigChange("vquality", value)} />
                    </div>
                </SettingGroup>
                <SettingGroup title={t("settingsPanels.video.size")} color={theme.node.muted}>
                    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2.5">
                        <DimensionInput prefix="W" value={dimensions.width} disabled={size === "auto"} theme={theme} onChange={(value) => updateDimension("width", value)} />
                        <span className="text-lg opacity-45">↔</span>
                        <DimensionInput prefix="H" value={dimensions.height} disabled={size === "auto"} theme={theme} onChange={(value) => updateDimension("height", value)} />
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                        {sizeChoices.map((item) => (
                            <button
                                key={item.value}
                                type="button"
                                title={`${item.labelKey ? t(`settingsPanels.video.sizes.${item.labelKey}`) : item.ratio}${item.value === "auto" ? "" : ` · ${item.value}`}`}
                                className="flex h-14 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border bg-transparent text-xs transition hover:opacity-80"
                                style={{ borderColor: size === item.value ? theme.node.text : theme.node.stroke, color: theme.node.text }}
                                onMouseDown={(event) => event.stopPropagation()}
                                onClick={() => onConfigChange("size", item.value)}
                            >
                                <SizePreview width={item.width} height={item.height} color={theme.node.text} />
                                <span className="leading-none">{item.ratio || t(`settingsPanels.video.sizes.${item.labelKey || "auto"}`)}</span>
                            </button>
                        ))}
                    </div>
                </SettingGroup>
                <SettingGroup title={t("settingsPanels.video.seconds")} color={theme.node.muted}>
                    <div className="flex flex-wrap items-center gap-2">
                        {secondsInfo.pills.map((value) => (
                            <OptionPill key={value} selected={seconds === String(value)} theme={theme} onClick={() => onConfigChange("videoSeconds", String(value))}>
                                {value}s
                            </OptionPill>
                        ))}
                        {secondsInfo.fixed ? null : <div className="w-[120px]">
                            <StepperInput value={Number(seconds) || 6} min={secondsInfo.min} max={secondsInfo.max} theme={theme} suffix="s" ariaLabel={t("settingsPanels.video.seconds")} onChange={(value) => onConfigChange("videoSeconds", String(value))} />
                        </div>}
                    </div>
                </SettingGroup>
            </div>
        </ImageSettingsTheme>
    );
}

export function videoResolutionLabel(value: string) {
    return resolutionText(normalizeVideoResolutionValue(value));
}

export function videoSizeLabel(value: string) {
    if (value === "adaptive" || value === "auto") return i18n.t("settingsPanels.video.adaptive");
    const size = normalizeVideoSizeValue(value);
    const option = sizeOptions.find((item) => item.value === size);
    return option ? i18n.t(`settingsPanels.video.sizes.${option.labelKey}`) : size;
}

export function videoSecondsLabel(value: string) {
    if (String(value).trim() === "-1") return i18n.t("settingsPanels.video.smart");
    return `${value || "6"}s`;
}

export function normalizeVideoSizeValue(value: string) {
    if (value === "auto") return "auto";
    if (/^\d+x\d+$/.test(value || "")) return value;
    if (/^\d+(\.\d+)?:\d+(\.\d+)?$/.test(value || "")) return value === "16:9" ? "1280x720" : value === "9:16" ? "720x1280" : value === "1:1" ? "1024x1024" : value;
    return "1280x720";
}

export function normalizeVideoResolutionValue(value: string) {
    if (value === "480p" || value === "low") return "480";
    if (value === "720p" || value === "auto" || value === "high" || value === "medium") return "720";
    if (/^\d+k$/i.test(value || "")) return value.toLowerCase();
    return value.replace(/p$/i, "") || "720";
}

function OptionPill({ selected, disabled = false, theme, onClick, children }: { selected: boolean; disabled?: boolean; theme: CanvasTheme; onClick: () => void; children: ReactNode }) {
    return (
        <button type="button" disabled={disabled} className="h-9 cursor-pointer rounded-full border px-2 text-sm transition hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-35" style={{ background: "transparent", borderColor: selected ? theme.node.text : theme.node.stroke, color: theme.node.text }} onMouseDown={(event) => event.stopPropagation()} onClick={onClick}>
            {children}
        </button>
    );
}

function SettingGroup({ title, color, children }: { title: string; color: string; children: ReactNode }) {
    return (
        <div className="space-y-2.5">
            <div className="text-xs font-medium" style={{ color }}>
                {title}
            </div>
            {children}
        </div>
    );
}

function ResolutionInput({ value, placeholder, theme, onChange }: { value: string; placeholder?: string; theme: CanvasTheme; onChange: (value: string) => void }) {
    return (
        <label className="col-span-2 flex h-9 min-w-[96px] overflow-hidden rounded-full border text-sm" style={{ borderColor: value ? theme.node.text : theme.node.stroke, color: theme.node.text }}>
            <input type="number" min={1} placeholder={placeholder} className="min-w-0 flex-1 bg-transparent px-2 text-center outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" value={value} onChange={(event) => event.target.value && onChange(event.target.value)} onMouseDown={(event) => event.stopPropagation()} />
            <span className="grid w-7 place-items-center pr-1" style={{ color: theme.node.muted }}>
                p
            </span>
        </label>
    );
}

function DimensionInput({ prefix, value, disabled, theme, onChange }: { prefix: string; value: number; disabled: boolean; theme: CanvasTheme; onChange: (value: number | null) => void }) {
    return (
        <label className="flex h-9 overflow-hidden rounded-xl text-sm" style={{ background: theme.node.fill, color: theme.node.text, opacity: disabled ? 0.55 : 1 }}>
            <span className="grid w-9 place-items-center" style={{ color: theme.node.muted }}>
                {prefix}
            </span>
            <input type="number" min={1} disabled={disabled} className="min-w-0 flex-1 bg-transparent px-2 outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" value={value || ""} onChange={(event) => onChange(Number(event.target.value) || null)} onMouseDown={(event) => event.stopPropagation()} />
        </label>
    );
}


function SizePreview({ width, height, color }: { width: number; height: number; color: string }) {
    if (!width || !height) return null;
    const longSide = Math.max(width, height);
    const previewWidth = Math.max(10, Math.round((width / longSide) * 26));
    const previewHeight = Math.max(10, Math.round((height / longSide) * 26));
    return <span className="rounded-[3px] border-2" style={{ width: previewWidth, height: previewHeight, borderColor: color }} />;
}

function readSizeDimensions(size: string) {
    if (size === "auto") return { width: 0, height: 0 };
    const match = size.match(/^(\d+)x(\d+)$/);
    return { width: Number(match?.[1]) || 1280, height: Number(match?.[2]) || 720 };
}
