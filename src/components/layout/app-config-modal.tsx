import { App, Button, Form, Input, Modal, Popconfirm, Segmented, Select, Tabs, Tooltip } from "antd";
import type { TFunction } from "i18next";
import { AlertTriangle, CheckCircle2, Download, Moon, Pencil, Plus, Sparkles, Sun, Trash2, Upload, Wifi } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { ModelPicker } from "@/components/model-picker";
import { ChannelEditorDrawer } from "@/components/layout/channel-editor-drawer";
import { ConfigLocalStorage } from "@/components/layout/config-local-storage";
import { ConfigUpdates } from "@/components/layout/config-updates";
import { ConfigMobileAccess } from "@/components/layout/config-mobile-access";
import { ConfigInstallApp } from "@/components/layout/config-install-app";
import { isHostedWeb } from "@/lib/runtime";
import { APP_LOCALES, changeAppLocale, LOCALE_LABEL_KEYS, type AppLocale } from "@/i18n";
import { useThemeStore } from "@/stores/use-theme-store";
import { useDirectorStore } from "@/stores/use-director-store";
import { fetchChannelModels } from "@/services/api/image";
import { exportAppConfig, importAppConfig } from "@/services/config-file";
import { audioFormatOptions, audioVoiceOptions, normalizeAudioSpeedValue } from "@/lib/audio-generation";
import { FishVoicePicker } from "@/components/audio/fish-voice-picker";
import { isFishAudioModel } from "@/lib/providers/fish-audio";
import { createModelChannel, modelOptionName, modelOptionsFromChannels, normalizeModelOptionValue, resolveModelChannel, selectableModelsByCapability, useConfigStore, type AiConfig, type ApiCallFormat, type ConfigTabKey, type ModelCapability, type ModelChannel } from "@/stores/use-config-store";

type ModelGroup = {
    capability: ModelCapability;
    modelKey: "imageModel" | "videoModel" | "textModel" | "audioModel";
    labelKey: string;
};


const modelGroups: ModelGroup[] = [
    { capability: "image", modelKey: "imageModel", labelKey: "config.preferences.defaultImageModel" },
    { capability: "video", modelKey: "videoModel", labelKey: "config.preferences.defaultVideoModel" },
    { capability: "text", modelKey: "textModel", labelKey: "config.preferences.defaultTextModel" },
    { capability: "audio", modelKey: "audioModel", labelKey: "config.preferences.defaultAudioModel" },
];


export function AppConfigPanel({ showDoneButton = false, initialTab = "channels" }: { showDoneButton?: boolean; initialTab?: ConfigTabKey }) {
    const { message } = App.useApp();
    const { i18n, t } = useTranslation();
    const configInputRef = useRef<HTMLInputElement>(null);
    const [activeTab, setActiveTab] = useState<ConfigTabKey>(initialTab);
    const [editingChannelId, setEditingChannelId] = useState("");
    const config = useConfigStore((state) => state.config);
    const updateConfig = useConfigStore((state) => state.updateConfig);
    const shouldPromptContinue = useConfigStore((state) => state.shouldPromptContinue);
    const setConfigDialogOpen = useConfigStore((state) => state.setConfigDialogOpen);
    const clearPromptContinue = useConfigStore((state) => state.clearPromptContinue);
    const editingChannel = config.channels.find((channel) => channel.id === editingChannelId) || null;
    const locale = i18n.resolvedLanguage as AppLocale;
    const theme = useThemeStore((state) => state.theme);
    const setTheme = useThemeStore((state) => state.setTheme);
    const directorModel = useDirectorStore((state) => state.model);
    const setDirectorModel = useDirectorStore((state) => state.setModel);
    const [testing, setTesting] = useState<Record<string, "ok" | "error" | "loading" | undefined>>({});
    const testChannel = async (channel: ModelChannel) => {
        setTesting((prev) => ({ ...prev, [channel.id]: "loading" }));
        try {
            const models = await fetchChannelModels(channel);
            setTesting((prev) => ({ ...prev, [channel.id]: "ok" }));
            message.success(t("config.channels.testOk", { count: models.length }));
        } catch (error) {
            setTesting((prev) => ({ ...prev, [channel.id]: "error" }));
            message.error(t("config.channels.testFailed", { error: error instanceof Error ? error.message : String(error) }));
        }
    };
    const capabilityCounts = (channel: ModelChannel) =>
        (["image", "video", "text", "audio"] as ModelCapability[])
            .map((capability) => ({ capability, count: channel.models.filter((model) => model.capability === capability).length }))
            .filter((entry) => entry.count > 0)
            .map((entry) => `${entry.count} ${t(`config.channelEditor.capabilities.${entry.capability}`).toLowerCase()}`)
            .join(" · ");
    useEffect(() => setActiveTab(initialTab), [initialTab]);

    const saveConfig = (nextConfig: AiConfig) => {
        (Object.keys(nextConfig) as Array<keyof AiConfig>).forEach((key) => updateConfig(key, nextConfig[key]));
    };

    const finishConfig = () => {
        const ready = config.channels.some((channel) => channel.baseUrl.trim() && channel.apiKey.trim() && channel.models.length);
        setConfigDialogOpen(false);
        if (!ready) return;
        message.success(t(shouldPromptContinue ? "config.savedContinue" : "config.saved"));
        clearPromptContinue();
    };

    const loadConfigFile = async (file: File) => {
        try {
            await importAppConfig(file);
            message.success(t("config.imported"));
        } catch (error) {
            message.error(error instanceof Error ? error.message : t("config.importFailed"));
        } finally {
            if (configInputRef.current) configInputRef.current.value = "";
        }
    };

    const updateChannels = (channels: ModelChannel[]) => saveConfig(withChannels(config, channels));

    const addChannel = () => {
        const channel = createModelChannel({ name: t("config.channels.numberedName", { count: config.channels.length + 1 }) });
        updateChannels([...config.channels, channel]);
        setEditingChannelId(channel.id);
    };

    const deleteChannel = (id: string) => {
        if (config.channels.length <= 1) {
            message.warning(t("config.channels.keepOne"));
            return;
        }
        updateChannels(config.channels.filter((channel) => channel.id !== id));
    };

    const saveChannel = (channel: ModelChannel) => {
        updateChannels(config.channels.map((item) => (item.id === channel.id ? channel : item)));
    };


    return (
        <>
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-200 pb-3 dark:border-stone-800">
                <div className="flex flex-col items-start gap-1 sm:ml-auto sm:items-end">
                    <div className="flex gap-2">
                        <Button icon={<Upload className="size-4" />} onClick={() => configInputRef.current?.click()}>
                            {t("config.import")}
                        </Button>
                        <Button icon={<Download className="size-4" />} onClick={exportAppConfig}>
                            {t("config.export")}
                        </Button>
                        <input ref={configInputRef} type="file" accept="application/json,.json" className="hidden" onChange={(event) => event.target.files?.[0] && void loadConfigFile(event.target.files[0])} />
                    </div>
                    <div className="text-[11px] text-stone-500">{t("config.fileSecurity")}</div>
                </div>
            </div>
            <Tabs
                activeKey={activeTab}
                onChange={(key) => setActiveTab(key as ConfigTabKey)}
                items={[
                    {
                        key: "channels",
                        label: t("config.tabs.channels"),
                        children: (
                            <div>
                                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                                    <div className="text-xs text-stone-500">{t("config.channels.description")}</div>
                                    <Button type="primary" icon={<Plus className="size-4" />} onClick={addChannel}>
                                        {t("config.channels.add")}
                                    </Button>
                                </div>
                                <div className="space-y-2">
                                    {config.channels.map((channel, index) => {
                                        const hasKey = Boolean(channel.apiKey.trim());
                                        const hasUrl = Boolean(channel.baseUrl.trim());
                                        const status = testing[channel.id];
                                        return (
                                            <div key={channel.id} className="canvas-card flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3">
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <span className="truncate text-sm font-semibold">{channel.name || t("config.channels.unnamed")}</span>
                                                        {/* `text-[color:...]`: with `text-[var(...)]` Tailwind took it as font size */}
                                                        {index === 0 ? <span className="rounded-full bg-[var(--brand)] px-2 py-0.5 text-[10px] font-medium text-[color:var(--brand-foreground)]">{t("config.channels.defaultBadge")}</span> : null}
                                                        {hasKey && hasUrl ? (
                                                            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400">
                                                                <CheckCircle2 className="size-3.5" /> {t("config.channels.keyReady")}
                                                            </span>
                                                        ) : (
                                                            <span className="inline-flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400">
                                                                <AlertTriangle className="size-3.5" /> {hasUrl ? t("config.channels.keyMissing") : t("config.channels.missingUrl")}
                                                            </span>
                                                        )}
                                                        {status === "ok" ? <span className="text-[11px] text-emerald-700 dark:text-emerald-400">{t("config.channels.connected")}</span> : status === "error" ? <span className="text-[11px] text-red-500">{t("config.channels.connectionError")}</span> : null}
                                                    </div>
                                                    <div className="mt-1 truncate text-xs text-stone-500">
                                                        {apiFormatLabel(channel.apiFormat)} · {channel.models.length ? capabilityCounts(channel) : t("config.channels.modelCount", { count: 0 })} · {channel.baseUrl || t("config.channels.missingUrl")}
                                                    </div>
                                                </div>
                                                <div className="flex shrink-0 items-center gap-1.5">
                                                    <Tooltip title={t("config.channels.testHint")} trigger={["hover"]}>
                                                        <Button size="small" icon={<Wifi className="size-3.5" />} loading={status === "loading"} disabled={!hasKey || !hasUrl} onClick={() => void testChannel(channel)}>
                                                            {t("config.channels.test")}
                                                        </Button>
                                                    </Tooltip>
                                                    <Button size="small" icon={<Pencil className="size-3.5" />} onClick={() => setEditingChannelId(channel.id)}>
                                                        {t("common.edit")}
                                                    </Button>
                                                    <Popconfirm placement="topRight" title={t("config.channels.deleteConfirm", { name: channel.name })} okText={t("common.delete")} cancelText={t("common.cancel")} okButtonProps={{ danger: true }} onConfirm={() => deleteChannel(channel.id)}>
                                                        <Button danger type="text" className="!h-8 !w-8 !p-0" icon={<Trash2 className="size-4" />} aria-label={t("common.delete")} title={t("common.delete")} />
                                                    </Popconfirm>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        ),
                    },
                    {
                        key: "preferences",
                        label: t("config.tabs.preferences"),
                        children: (
                            <Form layout="vertical" requiredMark={false} className="space-y-4">
                                <PrefSection title={t("config.preferences.interface")} description={t("config.preferences.interfaceDescription")}>
                                    <div className="grid gap-4 md:grid-cols-2">
                                        <Form.Item label={t("config.preferences.language")} extra={t("config.preferences.languageDescription")} className="mb-0">
                                            <Select value={locale} options={APP_LOCALES.map((value) => ({ value, label: t(LOCALE_LABEL_KEYS[value]) }))} onChange={(value) => void changeAppLocale(value as AppLocale)} />
                                        </Form.Item>
                                        <Form.Item label={t("config.preferences.theme")} className="mb-0 md:col-span-2">
                                            {/* 1.9.38: pink theme removed; only Light/Dark */}
                                            <Segmented
                                                block
                                                value={theme}
                                                onChange={(value) => setTheme(value as typeof theme)}
                                                options={[
                                                    { value: "light", label: <span className="inline-flex items-center gap-1"><Sun className="size-3.5" />{t("canvas.toolbar.light")}</span> },
                                                    { value: "dark", label: <span className="inline-flex items-center gap-1"><Moon className="size-3.5" />{t("canvas.toolbar.dark")}</span> },
                                                ]}
                                            />
                                        </Form.Item>
                                    </div>
                                </PrefSection>
                                <PrefSection title={t("config.preferences.defaultModels")} description={t("config.preferences.defaultModelsDescription")}>
                                    <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-4">
                                        {modelGroups.map((group) => (
                                            <Form.Item key={group.modelKey} label={t(group.labelKey)} className="mb-0">
                                                <ModelPicker config={config} value={config[group.modelKey]} onChange={(model) => updateConfig(group.modelKey, model)} capability={group.capability} fullWidth />
                                            </Form.Item>
                                        ))}
                                    </div>
                                    <Form.Item label={<span className="inline-flex items-center gap-1.5"><Sparkles className="size-3.5" />{t("config.preferences.directorModel")}</span>} extra={t("config.preferences.directorModelDescription")} className="mb-0 mt-4">
                                        <ModelPicker config={config} value={directorModel} onChange={setDirectorModel} capability="text" fullWidth />
                                    </Form.Item>
                                </PrefSection>
                                <PrefSection title={t("config.preferences.generation")} description={t("config.preferences.generationDescription")}>
                                    <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-4">
                                        <Form.Item label={t("config.preferences.canvasImageCount")} extra={t("config.preferences.canvasImageCountDescription")} className="mb-0">
                                            <Input
                                                type="number"
                                                min={1}
                                                max={15}
                                                value={config.canvasImageCount}
                                                onChange={(event) => updateConfig("canvasImageCount", event.target.value)}
                                                onBlur={(event) => updateConfig("canvasImageCount", normalizeImageCount(event.target.value))}
                                            />
                                        </Form.Item>
                                        {/* Fish Audio: the voice selector (search, preview, cloning) needs full width; in the 4-column grid it got cramped */}
                                        <Form.Item label={t("config.preferences.audioVoice")} className={isFishAudioModel(config, config.audioModel) ? "mb-0 md:col-span-2 md:row-span-2" : "mb-0"}>
                                            {isFishAudioModel(config, config.audioModel) ? (
                                                <FishVoicePicker channel={resolveModelChannel(config, config.audioModel)} value={config.audioVoice || ""} onChange={(value) => updateConfig("audioVoice", value)} model={modelOptionName(config.audioModel)} />
                                            ) : (
                                                <Select value={config.audioVoice} options={audioVoiceOptions} onChange={(value) => updateConfig("audioVoice", value)} />
                                            )}
                                        </Form.Item>
                                        <Form.Item label={t("config.preferences.audioFormat")} className="mb-0">
                                            <Select value={config.audioFormat} options={audioFormatOptions} onChange={(value) => updateConfig("audioFormat", value)} />
                                        </Form.Item>
                                        <Form.Item label={t("config.preferences.audioSpeed")} className="mb-0">
                                            <Input
                                                type="number"
                                                min={0.25}
                                                max={4}
                                                step={0.05}
                                                value={config.audioSpeed}
                                                onChange={(event) => updateConfig("audioSpeed", event.target.value)}
                                                onBlur={(event) => updateConfig("audioSpeed", normalizeAudioSpeedValue(event.target.value))}
                                            />
                                        </Form.Item>
                                    </div>
                                    <Form.Item label={t("config.preferences.audioInstructions")} className="mb-0 mt-4">
                                        <Input.TextArea rows={2} value={config.audioInstructions} placeholder={t("config.preferences.audioInstructionsPlaceholder")} onChange={(event) => updateConfig("audioInstructions", event.target.value)} />
                                    </Form.Item>
                                </PrefSection>
                                <PrefSection title={t("config.preferences.systemPrompt")} description={t("config.preferences.systemPromptDescription")}>
                                    <Form.Item className="mb-0">
                                        <Input.TextArea rows={4} value={config.systemPrompt} placeholder={t("config.preferences.systemPromptPlaceholder")} onChange={(event) => updateConfig("systemPrompt", event.target.value)} />
                                    </Form.Item>
                                </PrefSection>
                            </Form>
                        ),
                    },
                    {
                        key: "local-storage",
                        label: t("config.tabs.localStorage"),
                        children: <ConfigLocalStorage active={activeTab === "local-storage"} />,
                    },
                    isHostedWeb
                        ? {
                              // Web version: updates itself; instead, how to install it on mobile
                              key: "updates",
                              label: t("mobile.install.tab"),
                              children: <ConfigInstallApp active={activeTab === "updates"} />,
                          }
                        : {
                              key: "updates",
                              label: t("config.tabs.updates"),
                              children: (
                                  <div className="space-y-4">
                                      <ConfigUpdates active={activeTab === "updates"} />
                                      <ConfigMobileAccess active={activeTab === "updates"} />
                                  </div>
                              ),
                          },
                ]}
            />
            {showDoneButton ? (
                <div className="mt-4 flex justify-end">
                    <Button type="primary" onClick={finishConfig}>
                        {t("common.done")}
                    </Button>
                </div>
            ) : null}
            <ChannelEditorDrawer open={Boolean(editingChannel)} channel={editingChannel} onSave={saveChannel} onClose={() => setEditingChannelId("")} />
        </>
    );
}

export function AppConfigModal() {
    const { t } = useTranslation();
    const isConfigOpen = useConfigStore((state) => state.isConfigOpen);
    const configTab = useConfigStore((state) => state.configTab);
    const setConfigDialogOpen = useConfigStore((state) => state.setConfigDialogOpen);
    return (
        <Modal
            title={
                <div>
                    <div className="text-lg font-semibold">{t("config.title")}</div>
                    <div className="mt-1 text-xs font-normal text-stone-500">{t("config.modalDescription")}</div>
                </div>
            }
            open={isConfigOpen}
            width={980}
            centered
            onCancel={() => setConfigDialogOpen(false)}
            styles={{ body: { maxHeight: "72vh", overflowY: "auto", paddingRight: 12 } }}
            footer={null}
        >
            <AppConfigPanel showDoneButton initialTab={configTab} />
        </Modal>
    );
}

function PrefSection({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
    return (
        <section className="canvas-card rounded-xl border p-4">
            <h3 className="text-sm font-semibold">{title}</h3>
            {description ? <p className="mb-3 mt-0.5 text-xs text-stone-500">{description}</p> : <div className="mb-3" />}
            {children}
        </section>
    );
}

function withChannels(config: AiConfig, channels: ModelChannel[]): AiConfig {
    const next: AiConfig = {
        ...config,
        channels,
        models: modelOptionsFromChannels(channels),
        baseUrl: channels[0]?.baseUrl || config.baseUrl,
        apiKey: channels[0]?.apiKey || config.apiKey,
        apiFormat: channels[0]?.apiFormat || config.apiFormat,
    };
    return {
        ...next,
        imageModel: pickDefaultModel(next, "image", config.imageModel),
        videoModel: pickDefaultModel(next, "video", config.videoModel),
        textModel: pickDefaultModel(next, "text", config.textModel),
        audioModel: pickDefaultModel(next, "audio", config.audioModel),
    };
}

function pickDefaultModel(config: AiConfig, capability: ModelCapability, current: string) {
    const options = selectableModelsByCapability(config, capability);
    const normalized = normalizeModelOptionValue(current, config.channels);
    return options.includes(normalized) ? normalized : options[0] || "";
}

function normalizeImageCount(value: string) {
    return String(Math.max(1, Math.min(15, Math.floor(Math.abs(Number(value)) || 3))));
}

function apiFormatLabel(apiFormat: ApiCallFormat) {
    if (apiFormat === "gemini") return "Gemini";
    return "OpenAI";
}

