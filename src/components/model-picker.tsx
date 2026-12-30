import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Cpu, Search } from "lucide-react";
import { useTranslation } from "react-i18next";

import i18n from "@/i18n";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { findModelCapabilities, incompatibilities, type ReferenceSummary } from "@/lib/models/model-capabilities";
import { ModelCapabilityChips } from "@/components/models/model-capability-chips";
import { ModelInfoButton } from "@/components/models/model-info-popover";
import { AudioCapabilityChips, AudioModelInfoButton } from "@/components/models/audio-model-info";
import { audioCategoryOf, audioCategoryRank, findAudioCapabilities } from "@/lib/models/audio-capabilities";
import { modelOptionLabel, modelOptionName, selectableModelsByCapability, type AiConfig, type ModelCapability } from "@/stores/use-config-store";

type ModelPickerProps = {
    config: AiConfig;
    value?: string;
    onChange: (model: string) => void;
    capability?: ModelCapability;
    className?: string;
    fullWidth?: boolean;
    placeholder?: string;
    onMissingConfig?: () => void;
    /** Connected references: models that don't support them are dimmed with the reason */
    refs?: ReferenceSummary;
    /** Shows capability chips in the list and the "i" button with the model sheet */
    showCapabilities?: boolean;
};

export function ModelPicker({ config, value, onChange, capability, className, fullWidth = false, placeholder, onMissingConfig, refs, showCapabilities = false }: ModelPickerProps) {
    const { t } = useTranslation();
    const pickerId = useId();
    const [open, setOpen] = useState(false);
    const options = useMemo(() => Array.from(new Set([...(config.channelMode === "local" && !capability ? [value] : []), ...selectableModelsByCapability(config, capability)].filter((model): model is string => Boolean(model)))), [capability, config, value]);
    const current = value || "";
    const pickerPlaceholder = placeholder || t("settingsPanels.model.select");
    const capsKind = capability === "image" || capability === "video" ? capability : undefined;
    // Search box inside the dropdown (from 6 models up)
    const [query, setQuery] = useState("");
    const searchRef = useRef<HTMLInputElement>(null);
    const searchable = options.length > 6;
    useEffect(() => {
        if (!open) setQuery("");
        else if (searchable) window.setTimeout(() => searchRef.current?.focus({ preventScroll: true }), 150);
    }, [open, searchable]);
    // Radix returns focus to the list when the options change: we take it back to keep typing
    useEffect(() => {
        if (open && searchable && query) window.setTimeout(() => searchRef.current?.focus({ preventScroll: true }), 0);
    }, [query, open, searchable]);
    const sortedOptions = useMemo(() => {
        const q = query.trim().toLowerCase();
        const filtered = q ? options.filter((model) => modelOptionLabel(config, model).toLowerCase().includes(q) || modelOptionName(model).toLowerCase().includes(q)) : options;
        if (!refs || !capsKind) return filtered;
        // Compatibles primero, incompatibles al final (atenuados)
        const score = (model: string) => (incompatibilities(findModelCapabilities(model, capsKind), refs).length ? 1 : 0);
        return [...filtered].sort((a, b) => score(a) - score(b));
    }, [options, refs, capsKind, query, config]);
    const multiChannel = config.channels.length > 1;
    // Grouped by family (Kling, Seedance, GPT Image…) when the list is long and not searching
    const isAudio = capability === "audio";
    const groupedOptions = useMemo<Array<{ label: string; models: string[] }>>(() => {
        if (isAudio && !query.trim() && sortedOptions.length > 1) {
            // Audio: grouped by function (voice · music · transcription), not by family
            const ordered = [...sortedOptions].sort((a, b) => audioCategoryRank(audioCategoryOf(modelOptionName(a))) - audioCategoryRank(audioCategoryOf(modelOptionName(b))) || a.localeCompare(b));
            const groups = new Map<string, string[]>();
            for (const model of ordered) {
                const category = audioCategoryOf(modelOptionName(model));
                const key = category ? t(`models.audio.group.${category}`) : t("models.audio.group.other");
                groups.set(key, [...(groups.get(key) || []), model]);
            }
            return [...groups.entries()].map(([label, models]) => ({ label, models }));
        }
        if (!searchable || query.trim() || sortedOptions.length < 10) return [{ label: "", models: sortedOptions }];
        const compatible = (model: string) => !(refs && capsKind && incompatibilities(findModelCapabilities(model, capsKind), refs).length);
        const groups = new Map<string, string[]>();
        for (const model of sortedOptions) {
            const key = compatible(model) ? familyLabel(modelOptionName(model)) : t("models.picker.incompatibleGroup");
            groups.set(key, [...(groups.get(key) || []), model]);
        }
        return [...groups.entries()].map(([label, models]) => ({ label, models }));
    }, [sortedOptions, searchable, query, refs, capsKind, t, isAudio]);

    useEffect(() => {
        const closeOtherPicker = (event: Event) => {
            if ((event as CustomEvent<string>).detail !== pickerId) setOpen(false);
        };
        window.addEventListener("model-picker-open", closeOtherPicker);
        return () => window.removeEventListener("model-picker-open", closeOtherPicker);
    }, [pickerId]);

    const select = (
        <Select
            open={open}
            value={current}
            onOpenChange={(nextOpen) => {
                if (nextOpen && !options.length && config.channelMode === "local") onMissingConfig?.();
                if (nextOpen) window.dispatchEvent(new CustomEvent("model-picker-open", { detail: pickerId }));
                setOpen(nextOpen);
            }}
            onValueChange={onChange}
        >
            <SelectTrigger
                className={cn(
                    "canvas-composer-model-picker h-8 w-fit max-w-full gap-2 rounded-full border border-input bg-transparent px-3 text-sm font-normal shadow-sm transition-colors",
                    fullWidth ? "w-full min-w-0 justify-start" : "min-w-[9rem] justify-start",
                    "data-[state=open]:border-ring data-[state=open]:ring-2 data-[state=open]:ring-ring/20",
                    className,
                )}
                onMouseDown={(event) => event.stopPropagation()}
                onPointerDown={(event) => event.stopPropagation()}
                title={current ? modelOptionLabel(config, current) : pickerPlaceholder}
            >
                <ModelIcon model={current} />
                <span className="canvas-model-picker-text min-w-0 flex-1 truncate text-left">{current ? modelOptionLabel(config, current) : pickerPlaceholder}</span>
            </SelectTrigger>
            <SelectContent
                data-canvas-no-zoom
                className="z-[1200] w-[360px] max-w-[calc(100vw-24px)] overflow-hidden rounded-2xl border border-border/60 bg-popover p-0 shadow-2xl"
                position="popper"
                align="start"
                side="bottom"
                sideOffset={8}
                onPointerDown={(event) => event.stopPropagation()}
                onMouseDown={(event) => event.stopPropagation()}
                onKeyDownCapture={(event) => {
                    if (!searchable || event.target === searchRef.current) return;
                    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
                        event.preventDefault();
                        event.stopPropagation();
                        setQuery((value) => value + event.key);
                        searchRef.current?.focus({ preventScroll: true });
                    }
                }}
            >
                {searchable ? (
                    <div className="sticky top-0 z-10 border-b border-border/50 bg-popover/95 px-3 pb-2 pt-2.5 backdrop-blur" onKeyDown={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()}>
                        <div className="flex items-center gap-2">
                            <Search className="size-4 shrink-0 text-muted-foreground" />
                            <input
                                ref={searchRef}
                                value={query}
                                onChange={(event) => setQuery(event.target.value)}
                                placeholder={t("models.picker.searchAmong", { count: options.length })}
                                className="h-7 w-full min-w-0 bg-transparent text-sm placeholder:text-muted-foreground/70"
                                style={{ outline: "none", boxShadow: "none", border: 0 }}
                                aria-label={t("models.picker.search")}
                                onKeyDown={(event) => {
                                    event.stopPropagation();
                                    event.nativeEvent.stopImmediatePropagation();
                                    if (event.key === "Escape") setQuery("");
                                    if (event.key === "Enter" && sortedOptions.length === 1) {
                                        onChange(sortedOptions[0]);
                                        setOpen(false);
                                    }
                                }}
                            />
                            {query ? (
                                <button type="button" className="shrink-0 rounded-full px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-muted-foreground hover:bg-accent" onClick={() => setQuery("")} aria-label={t("models.picker.search")}>
                                    {sortedOptions.length} · Esc
                                </button>
                            ) : (
                                <span className="shrink-0 text-[10px] uppercase tracking-wide text-muted-foreground/70">{options.length}</span>
                            )}
                        </div>
                    </div>
                ) : null}
                <div className="thin-scrollbar max-h-[340px] overflow-y-auto px-1.5 py-1.5">
                    {options.length && !sortedOptions.length ? <div className="px-3 py-6 text-center text-xs text-muted-foreground">{t("models.picker.noResultsFor", { query })}</div> : null}
                    {options.length ? (
                        groupedOptions.map((group) => (
                            <div key={group.label || "_"}>
                                {group.label ? <div className="px-2.5 pb-1 pt-2.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/70">{group.label}</div> : null}
                                {group.models.map((model) => {
                                    const caps = capsKind ? findModelCapabilities(model, capsKind) : null;
                                    const reasons = refs && caps ? incompatibilities(caps, refs) : [];
                                    const name = modelOptionName(model);
                                    const channelName = multiChannel ? modelOptionLabel(config, model).replace(`${name} · `, "") : "";
                                    return (
                                        <SelectItem
                                            key={model}
                                            value={model}
                                            textValue={modelOptionLabel(config, model)}
                                            className={cn("rounded-lg px-2.5 py-2 pr-9 transition-colors focus:bg-accent/70", reasons.length && "opacity-45")}
                                            title={reasons.length ? reasons.map((code) => t(`models.incompatible.${code}`)).join(" · ") : undefined}
                                        >
                                            <span className="flex min-w-0 flex-col gap-0.5">
                                                <span className="flex min-w-0 items-center gap-2">
                                                    <ModelIcon model={model} />
                                                    <span className="min-w-0 truncate text-sm font-medium">{highlight(name, query)}</span>
                                                    {channelName ? <span className="ml-auto shrink-0 truncate text-[11px] text-muted-foreground">{channelName}</span> : null}
                                                </span>
                                                {showCapabilities && caps ? (
                                                    <span className="flex min-w-0 flex-wrap items-center gap-x-2 pl-6">
                                                        <ModelCapabilityChips caps={caps} muted={reasons.length > 0} variant="inline" />
                                                        {reasons.length ? <span className="text-[11px] text-red-400/90">{reasons.map((code) => t(`models.incompatible.${code}`)).join(" · ")}</span> : null}
                                                    </span>
                                                ) : null}
                                                {isAudio ? <AudioCapabilityChips caps={findAudioCapabilities(name)} variant="inline" className="pl-6" /> : null}
                                            </span>
                                        </SelectItem>
                                    );
                                })}
                            </div>
                        ))
                    ) : (
                        <SelectItem value="__empty__" disabled>
                            {emptyModelLabel(config, capability)}
                        </SelectItem>
                    )}
                </div>
            </SelectContent>
        </Select>
    );
    if (isAudio) {
        return (
            <span className={cn("inline-flex min-w-0 items-center gap-0.5", fullWidth && "w-full flex-1")}>
                <span className="min-w-0 flex-1">{select}</span>
                <AudioModelInfoButton model={modelOptionName(current)} className="shrink-0" />
            </span>
        );
    }
    if (!showCapabilities || !capsKind) return select;
    return (
        <span className={cn("inline-flex min-w-0 items-center gap-0.5", fullWidth && "w-full flex-1")}>
            <span className="min-w-0 flex-1">{select}</span>
            <ModelInfoButton model={current} kind={capsKind} className="shrink-0" />
        </span>
    );
}

function emptyModelLabel(config: AiConfig, capability?: ModelCapability) {
    const label = capability ? i18n.t(`settingsPanels.model.capabilities.${capability}`) : "";
    if (capability && config.models.length) return i18n.t("settingsPanels.model.assign", { capability: label });
    return config.models.length ? i18n.t("settingsPanels.model.noMatch", { capability: label }) : i18n.t("settingsPanels.model.addFirst");
}

function ModelLabel({ config, model }: { config: AiConfig; model: string }) {
    return (
        <span className="flex min-w-0 items-center gap-2">
            <ModelIcon model={model} />
            <span className="truncate">{modelOptionLabel(config, model)}</span>
        </span>
    );
}

function ModelIcon({ model }: { model: string }) {
    const icon = resolveModelIcon(modelOptionName(model));
    return icon ? <img src={icon} alt="" className="size-4 shrink-0 dark:invert" /> : <Cpu className="size-4 shrink-0 opacity-70" />;
}

function resolveModelIcon(model: string) {
    const name = model.toLowerCase();
    if (name.includes("claude") || name.includes("anthropic")) return "/icons/claude.svg";
    if (name.includes("gemini") || name.includes("google")) return "/icons/gemini.svg";
    if (name.includes("gpt") || name.includes("openai")) return "/icons/openai.svg";
    if (name.includes("grok") || name.includes("grok")) return "/icons/grok.svg";
    if (name.includes("deepseek") || name.includes("deepseek")) return "/icons/deepseek.svg";
    if (name.includes("glm") || name.includes("glm")) return "/icons/glm.svg";
    return "";
}

const FAMILY_NAMES: Record<string, string> = { gpt: "GPT", minimax: "MiniMax", veo: "Veo", wan: "Wan", kling: "Kling", seedance: "Seedance", seedream: "Seedream", grok: "Grok", flux: "Flux", gemini: "Gemini", nano: "Nano Banana", sora: "Sora", vidu: "Vidu", pixverse: "PixVerse", skyreels: "SkyReels", happyhorse: "HappyHorse", omni: "Omni", ltx: "LTX", qwen: "Qwen", imagen: "Image", midjourney: "Midjourney", claude: "Claude", deepseek: "DeepSeek", glm: "GLM", doubao: "Doubao", z: "Z-Image", hy: "Hunyuan", mai: "MAI", muse: "Muse", viduq3: "Vidu", viduq4: "Vidu", suno: "Suno", flowmusic: "Flow Music", tts: "TTS" };

/** "kling-v3-omni" → "Kling", "gpt-image-2" → "GPT", "MiniMax-Hailuo-2.3" → "MiniMax" */
function familyLabel(name: string) {
    const first = name.toLowerCase().split(/[-_.\s]/)[0] || name;
    return FAMILY_NAMES[first] || first.charAt(0).toUpperCase() + first.slice(1);
}

/** Highlights the part of the name that matches the search. */
function highlight(text: string, query: string) {
    const q = query.trim().toLowerCase();
    if (!q) return text;
    const index = text.toLowerCase().indexOf(q);
    if (index < 0) return text;
    return (
        <>
            {text.slice(0, index)}
            <mark className="rounded-sm bg-transparent px-0 text-[var(--brand)]">{text.slice(index, index + q.length)}</mark>
            {text.slice(index + q.length)}
        </>
    );
}
