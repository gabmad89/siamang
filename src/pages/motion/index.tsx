// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// "Motion" page (1.9.123+), inspired by Higgsfield's "Motion" and improved. On the left, a step-by-step recipe: mode
// (Change character · Animate photo · Change objects) → reference video (looping preview of the chosen segment,
// upload or TikTok/Instagram URL) → photos (face with crop, character, or Persona/Product/Clothing references) → "What do you change?"
// → settings. Fixed bar with the pre-check and "Generate ≈ X cr". On the right, "This session" results (with filter by
// mode) or session "History" (Open / Delete).
import { App, Button, Input, Popconfirm, Popover, Segmented, Select, Slider, Switch, Tooltip } from "antd";
import {
    ArrowRight,
    Clapperboard,
    Crop,
    Download,
    Film,
    History,
    ImagePlus,
    Info,
    LayoutGrid,
    LoaderCircle,
    Package,
    PersonStanding,
    Plus,
    RefreshCw,
    Repeat2,
    ScanFace,
    Shirt,
    Sparkles,
    Trash2,
    TriangleAlert,
    Upload,
    UserRound,
    WandSparkles,
    X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { CanvasVideoPlayer } from "@/components/canvas/canvas-video-player";
import { MediaLightbox } from "@/components/canvas/media-lightbox";
import { SocialUrlInput } from "@/components/media/social-url-input";
import { humanizeProviderError } from "@/lib/models/error-humanizer";
import {
    applyTakeSettings,
    availableMotionModels,
    cancelMotion,
    DEFAULT_FACE_CROP,
    deleteMotionSession,
    deleteMotionTake,
    deliverInPro,
    estimateMotionCost,
    faceCropRect,
    hydrateMotionMedia,
    motionDurationLimits,
    motionPreflight,
    motionRange,
    motionSeconds,
    openMotionSession,
    openTakeInCanvas,
    resolveMotionModel,
    runMotion,
    sessionLabel,
    ugcStills,
    uploadMotionImage,
    uploadMotionVideo,
} from "@/lib/motion/run-motion";
import { resolveImageUrl } from "@/services/image-storage";
import { modelOptionName, useConfigStore } from "@/stores/use-config-store";
import { isDraftEmpty, MOTION_MAX_IMAGES, useMotionStore, type MotionCrop, type MotionImage, type MotionImageKind, type MotionMode, type MotionRange, type MotionSession, type MotionTake } from "@/stores/use-motion-store";

type Lightbox = { src: string; kind: "image" | "video"; title?: string };

function Section({ n, title, hint, right, children, done }: { n?: number; title: string; hint?: string; right?: ReactNode; children: ReactNode; done?: boolean }) {
    return (
        <section className="rounded-xl border border-stone-200 bg-card p-4 shadow-sm dark:border-stone-800">
            <div className="mb-3 flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-start gap-2.5">
                    {n ? <span className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white ${done ? "bg-emerald-600" : "bg-[var(--brand,#9a6b12)]"}`}>{n}</span> : null}
                    <div className="min-w-0">
                        <h2 className="text-[15px] font-semibold leading-6">{title}</h2>
                        {hint ? <p className="text-xs leading-5 text-stone-500 dark:text-stone-400">{hint}</p> : null}
                    </div>
                </div>
                {right}
            </div>
            {children}
        </section>
    );
}

/** Drag and drop files matching `accept`. */
function useFileDrop(onFiles: (files: File[]) => void, accept: (file: File) => boolean) {
    const [over, setOver] = useState(false);
    return {
        over,
        props: {
            onDragOver: (event: DragEvent) => {
                event.preventDefault();
                setOver(true);
            },
            onDragLeave: () => setOver(false),
            onDrop: (event: DragEvent) => {
                event.preventDefault();
                setOver(false);
                const files = Array.from(event.dataTransfer.files || []).filter(accept);
                if (files.length) onFiles(files);
            },
        },
    };
}

function formatDuration(ms?: number) {
    const seconds = (ms || 0) / 1000;
    return seconds >= 60 ? `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}` : `${seconds.toFixed(1)} s`;
}

/** Current time refreshed every second while `active` (elapsed time of the takes). */
function useNow(active: boolean) {
    const [now, setNow] = useState(Date.now());
    useEffect(() => {
        if (!active) return;
        const timer = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, [active]);
    return now;
}

export default function MotionPage() {
    const { t } = useTranslation();
    const { message } = App.useApp();
    const navigate = useNavigate();
    const config = useConfigStore((state) => state.config);
    const draft = useMotionStore((state) => state.draft);
    const takes = useMotionStore((state) => state.takes);
    const currentId = useMotionStore((state) => state.currentId);
    useMotionStore((state) => state.currentCreatedAt);
    const sessions = useMotionStore((state) => state.sessions);
    const newSession = useMotionStore((state) => state.newSession);
    const sessionTakes = useMemo(() => takes.filter((take) => take.sessionId === currentId), [takes, currentId]);
    const [view, setView] = useState<"session" | "history">("session");
    const setDraft = useMotionStore((state) => state.setDraft);
    // Images and videos are not drawn until the blob URLs are regenerated after reload.
    const [ready, setReady] = useState(false);
    const [uploading, setUploading] = useState<"video" | "image" | null>(null);
    const [lightbox, setLightbox] = useState<Lightbox | null>(null);
    const [filter, setFilter] = useState<"all" | MotionMode>("all");
    const videoInputRef = useRef<HTMLInputElement>(null);
    const imageInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        hydrateMotionMedia().finally(() => setReady(true));
    }, []);

    const models = useMemo(() => availableMotionModels(draft.mode), [config, draft.mode]);
    const model = resolveMotionModel(draft);
    const limits = motionDurationLimits({ ...draft, model });
    const issues = motionPreflight(draft);
    const blocking = issues.filter((issue) => issue.level === "block");
    const warnings = issues.filter((issue) => issue.level === "warn");
    const estimate = estimateMotionCost(draft);
    const range = motionRange({ ...draft, model });
    const maxImages = MOTION_MAX_IMAGES[draft.mode];
    /** Key of the text per mode (Animate photo uses the base one; the others, *Replace / *Swap). */
    const modeKey = (key: string) => (draft.mode === "motion" ? key : `${key}${draft.mode === "replace" ? "Replace" : "Swap"}`);
    const runningCount = takes.filter((take) => take.stage === "running").length;
    const alreadyNew = !sessionTakes.length && isDraftEmpty(draft);

    const startNewSession = () => {
        if (alreadyNew) return;
        newSession();
        setView("session");
        setFilter("all");
        message.success(t("motion.session.started"));
    };

    const now = useNow(runningCount > 0);

    const addVideo = async (files: File[]) => {
        const file = files.find((item) => item.type.startsWith("video/"));
        if (!file) return;
        setUploading("video");
        try {
            setDraft({ video: await uploadMotionVideo(file), range: null });
        } catch (error) {
            message.error(error instanceof Error ? error.message : String(error));
        } finally {
            setUploading(null);
        }
    };

    const addImages = async (files: File[]) => {
        const room = maxImages - draft.images.length;
        const images = files.filter((file) => file.type.startsWith("image/")).slice(0, Math.max(0, draft.mode === "motion" ? 1 : room));
        if (!images.length) return;
        setUploading("image");
        try {
            const uploaded = await Promise.all(images.map((file) => uploadMotionImage(file, file.name, "character")));
            setDraft({ images: draft.mode === "motion" ? uploaded.slice(0, 1) : [...draft.images, ...uploaded].slice(0, maxImages) });
        } catch (error) {
            message.error(error instanceof Error ? error.message : String(error));
        } finally {
            setUploading(null);
        }
    };

    const videoDrop = useFileDrop(
        (files) => {
            void addVideo(files);
        },
        (file) => file.type.startsWith("video/"),
    );
    const imageDrop = useFileDrop(
        (files) => {
            void addImages(files);
        },
        (file) => file.type.startsWith("image/"),
    );

    const changeMode = (mode: MotionMode) => {
        setDraft({ mode, model: null, images: draft.images.slice(0, MOTION_MAX_IMAGES[mode]) });
    };
    const setImageKind = (id: string, kind: MotionImageKind) => setDraft({ images: draft.images.map((image) => (image.id === id ? { ...image, kind } : image)) });

    const generate = () => {
        if (blocking.length) return;
        runMotion().then((takeId) => {
            const take = takeId ? useMotionStore.getState().takes.find((item) => item.id === takeId) : null;
            if (take?.stage === "done") message.success(t("motion.toast.done"));
            else if (take?.stage === "error") message.error(t("motion.toast.failed"));
        });
        message.info(t("motion.toast.started"));
    };

    const visibleTakes = sessionTakes.filter((take) => filter === "all" || take.mode === filter);
    const swapExamples = ["person", "product", "outfit"];
    const kindIcon = (kind: MotionImageKind) => (kind === "product" ? <Package className="size-3" /> : kind === "outfit" ? <Shirt className="size-3" /> : <UserRound className="size-3" />);

    return (
        <div className="flex h-full min-h-0 flex-col bg-background">
            <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 lg:flex-row lg:overflow-hidden">
                <aside className="scrollbar-thin flex w-full shrink-0 flex-col gap-3 lg:w-[400px] lg:overflow-y-auto lg:pb-4" aria-label={t("motion.recipe")}>
                    <div className="px-0.5">
                        <div className="flex items-center justify-between gap-2">
                            <h1 className="flex items-center gap-2 text-xl font-semibold">
                                <PersonStanding className="size-5 text-[var(--brand,#9a6b12)]" /> {t("motion.title")}
                            </h1>
                            <Tooltip title={t(alreadyNew ? "motion.session.alreadyNew" : "motion.session.newHint")}>
                                <Button icon={<Plus className="size-4" />} disabled={alreadyNew} onClick={startNewSession}>
                                    {t("motion.session.new")}
                                </Button>
                            </Tooltip>
                        </div>
                        <p className="text-xs leading-5 text-stone-500 dark:text-stone-400">{t("motion.subtitle")}</p>
                    </div>
                    <Segmented
                        block
                        value={draft.mode}
                        onChange={(value) => changeMode(value as MotionMode)}
                        options={[
                            {
                                value: "replace",
                                label: (
                                    <span className="flex items-center justify-center gap-1.5 py-1">
                                        <ScanFace className="size-4" />
                                        {t("motion.modes.replace")}
                                    </span>
                                ),
                            },
                            {
                                value: "motion",
                                label: (
                                    <span className="flex items-center justify-center gap-1.5 py-1">
                                        <Repeat2 className="size-4" />
                                        {t("motion.modes.motion")}
                                    </span>
                                ),
                            },
                            {
                                value: "swap",
                                label: (
                                    <span className="flex items-center justify-center gap-1.5 py-1">
                                        <WandSparkles className="size-4" />
                                        {t("motion.modes.swap")}
                                    </span>
                                ),
                            },
                        ]}
                    />
                    <p className="-mt-1 px-0.5 text-[11px] leading-4 text-stone-500 dark:text-stone-400">{t(`motion.modes.${draft.mode}Hint`)}</p>
                    {/* Motion only copies gestures; to make it talk, use UGC Avatar. */}
                    {draft.mode === "motion" ? (
                        <button
                            type="button"
                            onClick={() => navigate("/ugc")}
                            className="-mt-1 flex items-start gap-1.5 rounded-lg border border-amber-300/60 bg-amber-50 px-2.5 py-1.5 text-left text-[11px] leading-4 text-amber-800 transition hover:border-amber-400 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200"
                        >
                            <Info className="mt-px size-3 shrink-0" />
                            {t("motion.noTalking")}
                        </button>
                    ) : null}
                    <Section n={1} done={!!draft.video} title={t(modeKey("motion.video.title"))} hint={t("motion.video.hint", { min: limits.min, max: limits.max })}>
                        {draft.video ? (
                            <div className="group relative overflow-hidden rounded-lg border border-stone-200 bg-black dark:border-stone-800">
                                {ready ? <RangePreview src={draft.video.url} start={range.start} end={range.start + range.length} /> : <div className="h-40" />}
                                <div className="absolute left-2 top-2 flex gap-1">
                                    <span className="rounded bg-black/65 px-1.5 py-0.5 text-[11px] font-medium text-white">{formatDuration(draft.video.durationMs)}</span>
                                    {range.full ? null : (
                                        <span className="rounded bg-amber-500/90 px-1.5 py-0.5 text-[11px] font-medium text-black">{t("motion.range.badge", { from: formatDuration(range.start * 1000), seconds: range.length.toFixed(1) })}</span>
                                    )}
                                </div>
                                <div className="absolute right-2 top-2 flex gap-1 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                                    <Tooltip title={t("motion.replace")}>
                                        <button type="button" className="flex size-7 items-center justify-center rounded-md bg-black/65 text-white" onClick={() => videoInputRef.current?.click()} aria-label={t("motion.replace")}>
                                            <RefreshCw className="size-3.5" />
                                        </button>
                                    </Tooltip>
                                    <Tooltip title={t("motion.remove")}>
                                        <button type="button" className="flex size-7 items-center justify-center rounded-md bg-black/65 text-white" onClick={() => setDraft({ video: null })} aria-label={t("motion.remove")}>
                                            <Trash2 className="size-3.5" />
                                        </button>
                                    </Tooltip>
                                </div>
                                <div className="truncate bg-black/70 px-2 py-1 text-[11px] text-white/80">{draft.video.name}</div>
                            </div>
                        ) : (
                            <button
                                type="button"
                                {...videoDrop.props}
                                onClick={() => videoInputRef.current?.click()}
                                className={`flex w-full flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed px-3 py-7 text-center transition ${videoDrop.over ? "border-[var(--brand,#9a6b12)] bg-amber-50/60 dark:bg-amber-950/20" : "border-stone-300 hover:border-stone-400 dark:border-stone-700"}`}
                            >
                                {uploading === "video" ? <LoaderCircle className="size-6 animate-spin text-stone-400" /> : <Film className="size-6 text-stone-400" />}
                                <span className="text-sm font-medium">{t("motion.video.add")}</span>
                                <span className="text-[11px] text-stone-500">{t("motion.video.formats", { min: limits.min, max: limits.max })}</span>
                            </button>
                        )}
                        {draft.video ? <RangeControls range={range} min={limits.min} max={limits.max} onChange={(value) => setDraft({ range: value })} /> : null}
                        {draft.video ? null : <SocialUrlInput disabled={uploading !== null} onFile={(file) => addVideo([file])} />}
                        <input
                            ref={videoInputRef}
                            type="file"
                            accept="video/mp4,video/quicktime,video/*"
                            hidden
                            onChange={(event) => {
                                const files = Array.from(event.target.files || []);
                                event.target.value = "";
                                void addVideo(files);
                            }}
                        />
                        <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-4 text-stone-500 dark:text-stone-400">
                            <Info className="mt-px size-3 shrink-0" />
                            {t(modeKey("motion.video.tip"))}
                        </p>
                    </Section>
                    <Section
                        n={2}
                        done={draft.images.length > 0}
                        title={t(modeKey("motion.image.title"))}
                        hint={t(modeKey("motion.image.hint"), { max: maxImages })}
                        right={
                            <div className="flex items-center gap-2">
                                {draft.mode !== "swap" ? <UgcStillPicker onPick={(image) => setDraft({ images: draft.mode === "motion" ? [image] : [...draft.images.filter((item) => item.id !== image.id), image].slice(-maxImages) })} /> : null}
                                <span className="text-[11px] tabular-nums text-stone-500">
                                    {draft.images.length}/{maxImages}
                                </span>
                            </div>
                        }
                    >
                        <div {...imageDrop.props} className={`rounded-lg border border-dashed p-2 transition ${imageDrop.over ? "border-[var(--brand,#9a6b12)] bg-amber-50/60 dark:bg-amber-950/20" : "border-stone-300 dark:border-stone-700"}`}>
                            <div className={`grid gap-2 ${draft.mode === "motion" ? "grid-cols-2" : "grid-cols-3"}`}>
                                {draft.images.map((image, index) => (
                                    <div key={image.id} className="flex flex-col gap-1">
                                        <div className="group relative aspect-[3/4] overflow-hidden rounded-md border border-stone-200 bg-stone-100 dark:border-stone-800 dark:bg-stone-900">
                                            {ready ? draft.mode === "replace" ? <FaceCropPreview img={image} className="size-full" /> : <img src={image.url} alt={image.name} className="size-full object-cover" /> : null}
                                            {draft.mode !== "motion" ? <span className="absolute left-1 top-1 rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-medium text-white">{t("motion.image.ref", { n: index + 1 })}</span> : null}
                                            <button
                                                type="button"
                                                className="absolute right-1 top-1 flex size-7 items-center justify-center rounded-md bg-black/60 text-white opacity-0 transition group-hover:opacity-100 focus:opacity-100"
                                                onClick={() => setDraft({ images: draft.images.filter((item) => item.id !== image.id) })}
                                                aria-label={t("motion.remove")}
                                            >
                                                <Trash2 className="size-3.5" />
                                            </button>
                                        </div>
                                        {draft.mode === "replace" ? <FaceCropButton img={image} ready={ready} onChange={(crop) => setDraft({ images: draft.images.map((item) => (item.id === image.id ? { ...item, crop } : item)) })} /> : null}
                                        {draft.mode === "swap" ? (
                                            <Select
                                                size="small"
                                                value={image.kind || "character"}
                                                onChange={(kind) => setImageKind(image.id, kind)}
                                                options={(["character", "product", "outfit"] as MotionImageKind[]).map((kind) => ({
                                                    value: kind,
                                                    label: (
                                                        <span className="flex items-center gap-1">
                                                            {kindIcon(kind)}
                                                            {t(`motion.kinds.${kind}`)}
                                                        </span>
                                                    ),
                                                }))}
                                            />
                                        ) : null}
                                    </div>
                                ))}
                                {draft.images.length < maxImages ? (
                                    <button
                                        type="button"
                                        onClick={() => imageInputRef.current?.click()}
                                        className={`flex flex-col items-center justify-center gap-1 rounded-md border border-stone-200 bg-stone-50 p-2 text-center text-xs text-stone-500 transition hover:border-stone-400 hover:text-stone-800 dark:border-stone-800 dark:bg-stone-900 dark:hover:text-stone-200 ${draft.images.length ? "aspect-[3/4]" : `${draft.mode === "motion" ? "col-span-2" : "col-span-3"} min-h-28`}`}
                                    >
                                        {uploading === "image" ? <LoaderCircle className="size-5 animate-spin" /> : <ImagePlus className="size-5" />}
                                        <span className="font-medium">{t(modeKey("motion.image.add"))}</span>
                                        {draft.images.length ? null : <span className="text-[11px] opacity-80">{t("motion.dropHint")}</span>}
                                    </button>
                                ) : null}
                            </div>
                        </div>
                        <input
                            ref={imageInputRef}
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            multiple={draft.mode !== "motion"}
                            hidden
                            onChange={(event) => {
                                const files = Array.from(event.target.files || []);
                                event.target.value = "";
                                void addImages(files);
                            }}
                        />
                        {draft.mode !== "swap" ? (
                            <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-4 text-stone-500 dark:text-stone-400">
                                <Info className="mt-px size-3 shrink-0" />
                                {t(modeKey("motion.image.tip"))}
                            </p>
                        ) : null}
                    </Section>
                    {draft.mode === "swap" ? (
                        <Section n={3} done={!!draft.swapTarget.trim()} title={t("motion.swap.title")} hint={t("motion.swap.hint")}>
                            <Input.TextArea value={draft.swapTarget} onChange={(event) => setDraft({ swapTarget: event.target.value })} autoSize={{ minRows: 2, maxRows: 5 }} placeholder={t("motion.swap.placeholder")} maxLength={600} />
                            <div className="mt-2 flex flex-wrap gap-1.5">
                                {swapExamples.map((example) => (
                                    <button
                                        key={example}
                                        type="button"
                                        className="rounded-full border border-stone-200 px-2.5 py-1 text-[11px] text-stone-600 transition hover:border-stone-400 dark:border-stone-700 dark:text-stone-300"
                                        onClick={() => setDraft({ swapTarget: t(`motion.swap.examples.${example}`) })}
                                    >
                                        {t(`motion.swap.examples.${example}`)}
                                    </button>
                                ))}
                            </div>
                        </Section>
                    ) : null}
                    <Section title={t("motion.settings.title")}>
                        <div className="flex flex-col gap-3">
                            {draft.mode === "motion" ? (
                                <div>
                                    <div className="mb-1 flex items-center gap-1 text-xs font-medium">
                                        {t("motion.settings.orientation")}
                                        <Tooltip title={t("motion.settings.orientationHelp")}>
                                            <Info className="size-3 text-stone-400" />
                                        </Tooltip>
                                    </div>
                                    <Segmented
                                        block
                                        size="small"
                                        value={draft.orientation}
                                        onChange={(value) => setDraft({ orientation: value as "image" | "video" })}
                                        options={[
                                            { value: "video", label: t("motion.settings.orientationVideo") },
                                            { value: "image", label: t("motion.settings.orientationImage") },
                                        ]}
                                    />
                                </div>
                            ) : null}
                            <div>
                                <div className="mb-1 text-xs font-medium">{t("motion.settings.quality")}</div>
                                <Segmented
                                    block
                                    size="small"
                                    value={draft.quality}
                                    onChange={(value) => setDraft({ quality: value as "std" | "pro" })}
                                    options={[
                                        { value: "std", label: t("motion.settings.std") },
                                        { value: "pro", label: t("motion.settings.pro") },
                                    ]}
                                />
                            </div>
                            <label className="flex items-center justify-between gap-2 text-xs font-medium">
                                <span>
                                    {t("motion.settings.keepSound")}
                                    <span className="block text-[11px] font-normal text-stone-500">{t("motion.settings.keepSoundHint")}</span>
                                </span>
                                <Switch size="small" checked={draft.keepSound} onChange={(checked) => setDraft({ keepSound: checked })} />
                            </label>
                            <div>
                                <label className="flex items-center justify-between gap-2 text-xs font-medium">
                                    <span>
                                        {t("motion.settings.prompt")}
                                        <span className="block text-[11px] font-normal text-stone-500">{t("motion.settings.promptHint")}</span>
                                    </span>
                                    <Switch size="small" checked={draft.promptOn} onChange={(checked) => setDraft({ promptOn: checked })} />
                                </label>
                                {draft.promptOn ? (
                                    <Input.TextArea className="!mt-2" value={draft.prompt} onChange={(event) => setDraft({ prompt: event.target.value })} autoSize={{ minRows: 2, maxRows: 6 }} maxLength={1200} placeholder={t(modeKey("motion.settings.promptPlaceholder"))} />
                                ) : null}
                            </div>
                            {models.length > 1 ? (
                                <div>
                                    <div className="mb-1 text-xs font-medium">{t("motion.settings.model")}</div>
                                    <Select className="w-full" size="small" value={model || undefined} onChange={(value) => setDraft({ model: value })} options={models.map((value) => ({ value, label: modelOptionName(value) }))} />
                                </div>
                            ) : model ? (
                                <div className="text-[11px] text-stone-500">
                                    {t("motion.settings.model")}: <span className="font-mono">{modelOptionName(model)}</span>
                                </div>
                            ) : null}
                        </div>
                    </Section>
                    <div className="sticky bottom-0 z-10 -mx-1 rounded-xl border border-stone-200 bg-card/95 p-3 shadow-lg backdrop-blur dark:border-stone-800">
                        {blocking.length || warnings.length ? (
                            <ul className="mb-2 flex flex-col gap-1">
                                {[...blocking, ...warnings].slice(0, 3).map((issue) => (
                                    <li key={issue.key} className={`flex items-start gap-1.5 text-[11px] leading-4 ${issue.level === "block" ? "text-stone-600 dark:text-stone-300" : "text-amber-700 dark:text-amber-400"}`}>
                                        {issue.level === "block" ? <ArrowRight className="mt-px size-3 shrink-0" /> : <TriangleAlert className="mt-px size-3 shrink-0" />}
                                        {t(`motion.issues.${issue.key}`, issue.params)}
                                    </li>
                                ))}
                            </ul>
                        ) : null}
                        {model ? (
                            <Button type="primary" size="large" block disabled={blocking.length > 0} onClick={generate} icon={<Sparkles className="size-4" />}>
                                <span>{t("motion.generate")}</span>
                                {estimate ? <span className="ml-1 text-xs opacity-80">≈ {estimate.credits.toFixed(1)} cr</span> : null}
                            </Button>
                        ) : (
                            <Button block onClick={() => navigate("/config")}>
                                {t("motion.openSettings")}
                            </Button>
                        )}
                        {estimate && draft.video ? <p className="mt-1.5 text-center text-[11px] text-stone-500">{t("motion.costNote", { seconds: Math.ceil(motionSeconds(draft)) })}</p> : null}
                    </div>
                </aside>
                <main className="flex min-h-[32rem] min-w-0 flex-1 flex-col rounded-xl border lg:min-h-0 border-stone-200 bg-card shadow-sm dark:border-stone-800" aria-label={t("motion.results")}>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 px-4 py-3 dark:border-stone-800">
                        <div className="flex min-w-0 items-center gap-2">
                            <Segmented
                                value={view}
                                onChange={(value) => setView(value as "session" | "history")}
                                options={[
                                    {
                                        value: "session",
                                        label: (
                                            <span className="flex items-center gap-1.5">
                                                <LayoutGrid className="size-3.5" />
                                                {t("motion.session.current")}
                                                {sessionTakes.length ? <span className="tabular-nums opacity-60">{sessionTakes.length}</span> : null}
                                            </span>
                                        ),
                                    },
                                    {
                                        value: "history",
                                        label: (
                                            <span className="flex items-center gap-1.5">
                                                <History className="size-3.5" />
                                                {t("motion.session.history")}
                                                {sessions.length ? <span className="tabular-nums opacity-60">{sessions.length}</span> : null}
                                            </span>
                                        ),
                                    },
                                ]}
                            />
                            {runningCount ? (
                                <span className="flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                                    <LoaderCircle className="size-3 animate-spin" />
                                    {t("motion.runningCount", { n: runningCount })}
                                </span>
                            ) : null}
                        </div>
                        {view === "session" ? (
                            <Segmented
                                size="small"
                                value={filter}
                                onChange={(value) => setFilter(value as "all" | MotionMode)}
                                options={[
                                    { value: "all", label: t("motion.filters.all") },
                                    { value: "replace", label: t("motion.modes.replace") },
                                    { value: "motion", label: t("motion.modes.motion") },
                                    { value: "swap", label: t("motion.modes.swap") },
                                ]}
                            />
                        ) : null}
                    </div>
                    <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto p-4">
                        {view === "history" ? (
                            <HistoryList
                                ready={ready}
                                onOpened={() => {
                                    setView("session");
                                    setFilter("all");
                                    message.success(t("motion.session.opened"));
                                }}
                            />
                        ) : visibleTakes.length ? (
                            <div className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-4">
                                {visibleTakes.map((take) => (
                                    <TakeCard
                                        key={take.id}
                                        take={take}
                                        now={now}
                                        ready={ready}
                                        onOpen={(src, kind) => setLightbox({ src, kind })}
                                        onCanvas={() => {
                                            const canvasId = openTakeInCanvas(take);
                                            if (canvasId) navigate(`/canvas/${canvasId}`);
                                        }}
                                    />
                                ))}
                            </div>
                        ) : (
                            <EmptyState mode={draft.mode} />
                        )}
                    </div>
                </main>
            </div>
            {lightbox ? <MediaLightbox open src={lightbox.src} kind={lightbox.kind} title={lightbox.title} onClose={() => setLightbox(null)} /> : null}
        </div>
    );
}

/** “UGC still”: use the frame chosen in Avatar UGC as the photo. */
function UgcStillPicker({ onPick }: { onPick: (image: MotionImage) => void }) {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    const [stills, setStills] = useState<MotionImage[] | null>(null);
    useEffect(() => {
        if (open && !stills) ugcStills().then(setStills);
    }, [open, stills]);
    return (
        <Popover
            open={open}
            onOpenChange={setOpen}
            trigger="click"
            placement="bottomRight"
            title={t("motion.ugcStill.title")}
            content={
                <div className="w-64">
                    {stills === null ? (
                        <LoaderCircle className="mx-auto size-5 animate-spin text-stone-400" />
                    ) : stills.length ? (
                        <div className="grid grid-cols-3 gap-2">
                            {stills.map((still) => (
                                <button
                                    key={still.id}
                                    type="button"
                                    className="aspect-[3/4] overflow-hidden rounded-md border border-stone-200 transition hover:border-[var(--brand,#9a6b12)] dark:border-stone-700"
                                    onClick={() => {
                                        onPick(still);
                                        setOpen(false);
                                    }}
                                >
                                    <img src={still.url} alt="" className="size-full object-cover" />
                                </button>
                            ))}
                        </div>
                    ) : (
                        <p className="text-xs text-stone-500">{t("motion.ugcStill.empty")}</p>
                    )}
                    <p className="mt-2 text-[11px] leading-4 text-stone-500">{t("motion.ugcStill.hint")}</p>
                </div>
            }
        >
            <Button size="small" icon={<UserRound className="size-3.5" />}>
                {t("motion.ugcStill.button")}
            </Button>
        </Popover>
    );
}

/** Empty state with steps and tips per mode. */
function EmptyState({ mode }: { mode: MotionMode }) {
    const { t } = useTranslation();
    const steps = mode === "motion" ? ["s1", "s2", "s3"] : mode === "replace" ? ["r1", "r2", "r3"] : ["w1", "w2", "w3"];
    const icons = [<Film key="a" className="size-5" />, mode === "motion" ? <UserRound key="b" className="size-5" /> : mode === "replace" ? <ScanFace key="b" className="size-5" /> : <Package key="b" className="size-5" />, <Clapperboard key="c" className="size-5" />];
    const suffix = mode === "motion" ? "" : mode === "replace" ? "Replace" : "Swap";
    return (
        <div className="mx-auto flex max-w-2xl flex-col items-center gap-6 py-10 text-center">
            <div>
                <h3 className="text-2xl font-semibold tracking-tight">{t(`motion.empty.title${suffix}`)}</h3>
                <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">{t(`motion.empty.subtitle${suffix}`)}</p>
            </div>
            <ol className="grid w-full gap-3 sm:grid-cols-3">
                {steps.map((step, index) => (
                    <li key={step} className="flex flex-col items-center gap-2 rounded-xl border border-stone-200 bg-background p-4 dark:border-stone-800">
                        <span className="flex size-10 items-center justify-center rounded-full bg-[var(--brand,#9a6b12)]/10 text-[var(--brand,#9a6b12)]">{icons[index]}</span>
                        <span className="text-sm font-semibold">{t(`motion.empty.${step}`)}</span>
                        <span className="text-xs leading-5 text-stone-500 dark:text-stone-400">{t(`motion.empty.${step}Hint`)}</span>
                    </li>
                ))}
            </ol>
            <ul className="w-full rounded-xl border border-stone-200 bg-background p-4 text-left text-xs leading-5 text-stone-600 dark:border-stone-800 dark:text-stone-300">
                <li className="mb-1 font-semibold">{t("motion.empty.tipsTitle")}</li>
                {["t1", "t2", "t3"].map((tip) => (
                    <li key={tip} className="flex gap-1.5">
                        <span aria-hidden="true">·</span>
                        {t(`motion.empty.${tip}${suffix}`)}
                    </li>
                ))}
            </ul>
        </div>
    );
}

/** Preview that loops only the chosen segment. */
function RangePreview({ src, start, end }: { src: string; start: number; end: number }) {
    const videoRef = useRef<HTMLVideoElement>(null);
    useEffect(() => {
        const video = videoRef.current;
        if (video && (video.currentTime < start - 0.05 || video.currentTime > end)) video.currentTime = start;
    }, [start, end]);
    return (
        <video
            ref={videoRef}
            src={src}
            className="max-h-64 w-full object-contain"
            muted
            autoPlay
            playsInline
            onLoadedMetadata={(event) => {
                event.currentTarget.currentTime = start;
            }}
            onTimeUpdate={(event) => {
                const video = event.currentTarget;
                if (video.currentTime >= end || video.currentTime < start - 0.25) video.currentTime = start;
            }}
            onEnded={(event) => {
                event.currentTarget.currentTime = start;
                void event.currentTarget.play();
            }}
        />
    );
}

/** “Output video duration” (1.9.132): Duration (min–max of the mode) and From. */
function RangeControls({ range, min, max, onChange }: { range: { start: number; length: number; total: number }; min: number; max: number; onChange: (range: MotionRange) => void }) {
    const { t } = useTranslation();
    const total = Math.max(0.1, range.total);
    const longest = Math.min(max, total);
    if (total < min) return null;
    const update = (start: number, duration: number) => {
        const length = Math.max(Math.min(min, total), Math.min(longest, duration));
        const from = Math.max(0, Math.min(start, total - length));
        onChange({ start: Math.round(from * 10) / 10, duration: Math.round(length * 10) / 10 });
    };
    return (
        <div className="mt-2 rounded-lg border border-stone-200 p-2.5 dark:border-stone-800">
            <div className="mb-1 flex items-center justify-between text-xs font-medium">
                <span>{t("motion.range.title")}</span>
                <span className="tabular-nums text-stone-500">{t("motion.range.summary", { seconds: range.length.toFixed(1), from: formatDuration(range.start * 1000), to: formatDuration((range.start + range.length) * 1000) })}</span>
            </div>
            <p className="mb-1 text-[11px] leading-4 text-stone-500">{t("motion.range.hint", { min, max: Math.floor(longest) })}</p>
            <div className="text-[11px] font-medium">{t("motion.range.length")}</div>
            <Slider min={Math.min(min, total)} max={longest} step={0.5} value={range.length} onChange={(value) => update(range.start, value)} tooltip={{ formatter: (value) => `${value} s` }} />
            <div className="text-[11px] font-medium">{t("motion.range.from")}</div>
            <Slider
                min={0}
                max={Math.max(0, Math.round((total - range.length) * 10) / 10)}
                step={0.1}
                value={range.start}
                disabled={total - range.length < 0.1}
                onChange={(value) => update(value, range.length)}
                tooltip={{ formatter: (value) => formatDuration((value || 0) * 1000) }}
            />
        </div>
    );
}

/** Thumbnail of what gets sent: the square crop of the face. */
function FaceCropPreview({ img, crop, className = "" }: { img: MotionImage; crop?: MotionCrop; className?: string }) {
    const width = img.width || 1;
    const height = img.height || 1;
    const { x, y, side } = faceCropRect(width, height, crop || img.crop);
    const size = 100 / (side / width);
    const left = width - side > 0 ? (x / (width - side)) * 100 : 50;
    const top = height - side > 0 ? (y / (height - side)) * 100 : 50;
    return <div role="img" aria-label={img.name} className={`bg-stone-900 bg-no-repeat ${className}`} style={{ backgroundImage: `url("${img.url}")`, backgroundSize: `${size}% auto`, backgroundPosition: `${left}% ${top}%` }} />;
}

/** “Crop” button: size, height, side, preview and “Auto” (1.9.129). */
function FaceCropButton({ img, ready, onChange }: { img: MotionImage; ready: boolean; onChange: (crop: MotionCrop) => void }) {
    const { t } = useTranslation();
    const crop = img.crop || DEFAULT_FACE_CROP;
    const width = img.width || 1;
    const height = img.height || 1;
    const rect = faceCropRect(width, height, crop);
    const content = (
        <div className="flex w-64 flex-col gap-2">
            <p className="text-[11px] leading-4 text-stone-500">{t("motion.crop.hint")}</p>
            <div className="flex gap-2">
                <div className="relative w-28 shrink-0 overflow-hidden rounded bg-stone-900" style={{ aspectRatio: `${width} / ${height}` }}>
                    {ready ? <img src={img.url} alt="" className="size-full object-cover opacity-60" /> : null}
                    <div
                        className="absolute border-2 border-amber-400 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]"
                        style={{ left: `${(rect.x / width) * 100}%`, top: `${(rect.y / height) * 100}%`, width: `${(rect.side / width) * 100}%`, height: `${(rect.side / height) * 100}%` }}
                    />
                </div>
                <FaceCropPreview img={img} crop={crop} className="aspect-square w-28 rounded" />
            </div>
            <div>
                <div className="text-[11px] font-medium">{t("motion.crop.size")}</div>
                <Slider min={0.25} max={1} step={0.01} value={crop.size} onChange={(value) => onChange({ ...crop, size: value })} tooltip={{ formatter: null }} />
            </div>
            <div>
                <div className="text-[11px] font-medium">{t("motion.crop.height")}</div>
                <Slider min={0} max={0.8} step={0.01} value={crop.y} onChange={(value) => onChange({ ...crop, y: value })} tooltip={{ formatter: null }} />
            </div>
            <div>
                <div className="text-[11px] font-medium">{t("motion.crop.side")}</div>
                <Slider min={0} max={1} step={0.01} value={crop.x ?? (1 - Math.min(1, crop.size)) / 2} onChange={(value) => onChange({ ...crop, x: value })} tooltip={{ formatter: null }} />
            </div>
            <Button size="small" onClick={() => onChange({ ...DEFAULT_FACE_CROP })}>
                {t("motion.crop.auto")}
            </Button>
        </div>
    );
    return (
        <Popover trigger="click" placement="bottom" title={t("motion.crop.title")} content={content}>
            <Button size="small" icon={<Crop className="size-3.5" />}>
                {t("motion.crop.button")}
            </Button>
        </Popover>
    );
}

/** “History” view: cards per session. */
function HistoryList({ ready, onOpened }: { ready: boolean; onOpened: () => void }) {
    const { t } = useTranslation();
    const sessions = useMotionStore((state) => state.sessions);
    const takes = useMotionStore((state) => state.takes);
    if (!sessions.length)
        return (
            <div className="mx-auto flex max-w-md flex-col items-center gap-2 py-16 text-center">
                <span className="flex size-12 items-center justify-center rounded-full bg-[var(--brand,#9a6b12)]/10 text-[var(--brand,#9a6b12)]">
                    <History className="size-6" />
                </span>
                <h3 className="text-lg font-semibold">{t("motion.session.historyEmptyTitle")}</h3>
                <p className="text-sm text-stone-500 dark:text-stone-400">{t("motion.session.historyEmpty")}</p>
            </div>
        );
    return (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-4">
            {sessions.map((session) => (
                <SessionCard key={session.id} session={session} takes={takes.filter((take) => take.sessionId === session.id)} ready={ready} onOpened={onOpened} />
            ))}
        </div>
    );
}

/** Cover = first result or the photo; mode, video name, date, number of takes and “Generating”. */
function SessionCard({ session, takes, ready, onOpened }: { session: MotionSession; takes: MotionTake[]; ready: boolean; onOpened: () => void }) {
    const { t } = useTranslation();
    const [opening, setOpening] = useState(false);
    const cover = takes.find((take) => take.stage === "done" && take.media)?.media;
    const firstImage = session.draft.images[0];
    const [imageUrl, setImageUrl] = useState("");
    useEffect(() => {
        if (!cover && firstImage) resolveImageUrl(firstImage.storageKey, firstImage.url).then(setImageUrl);
    }, [cover, firstImage]);
    const running = takes.some((take) => take.stage === "running");
    const done = takes.filter((take) => take.stage === "done").length;
    const open = async () => {
        setOpening(true);
        try {
            await openMotionSession(session.id);
            onOpened();
        } finally {
            setOpening(false);
        }
    };
    return (
        <article className="group flex flex-col overflow-hidden rounded-xl border border-stone-200 bg-background dark:border-stone-800">
            <button
                type="button"
                onClick={() => {
                    void open();
                }}
                className="relative aspect-[4/5] w-full overflow-hidden bg-stone-900 text-left"
                aria-label={t("motion.session.open")}
            >
                {ready && cover ? (
                    <video src={`${cover.url}#t=0.5`} className="size-full object-cover" muted playsInline preload="metadata" />
                ) : imageUrl ? (
                    <img src={imageUrl} alt="" className="size-full object-cover opacity-80" />
                ) : (
                    <div className="flex size-full items-center justify-center text-stone-500">
                        <Film className="size-8" />
                    </div>
                )}
                <span className="absolute left-2 top-2 flex items-center gap-1 rounded bg-black/65 px-1.5 py-0.5 text-[11px] font-medium text-white">
                    {session.draft.mode === "motion" ? <Repeat2 className="size-3" /> : session.draft.mode === "replace" ? <ScanFace className="size-3" /> : <WandSparkles className="size-3" />}
                    {t(`motion.modes.${session.draft.mode}`)}
                </span>
                {running ? (
                    <span className="absolute right-2 top-2 flex items-center gap-1 rounded bg-amber-500/90 px-1.5 py-0.5 text-[11px] font-medium text-black">
                        <LoaderCircle className="size-3 animate-spin" />
                        {t("motion.session.running")}
                    </span>
                ) : null}
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-2 pb-1.5 pt-6 text-[11px] text-white/90">{t("motion.session.takes", { count: takes.length, done })}</span>
            </button>
            <div className="flex flex-col gap-1.5 p-2.5">
                <div className="truncate text-sm font-medium" title={sessionLabel(session.draft, session.createdAt)}>
                    {sessionLabel(session.draft, session.createdAt)}
                </div>
                <div className="text-[11px] text-stone-500">{new Date(session.updatedAt).toLocaleString()}</div>
                <div className="flex items-center gap-1.5">
                    <Button
                        size="small"
                        type="primary"
                        loading={opening}
                        onClick={() => {
                            void open();
                        }}
                    >
                        {t("motion.session.open")}
                    </Button>
                    <Popconfirm
                        title={t("motion.session.deleteTitle")}
                        description={t("motion.session.deleteText", { count: takes.length })}
                        okText={t("motion.session.delete")}
                        cancelText={t("motion.session.cancel")}
                        okButtonProps={{ danger: true }}
                        onConfirm={() => deleteMotionSession(session.id)}
                    >
                        <Button size="small" type="text" danger icon={<Trash2 className="size-3.5" />}>
                            {t("motion.session.delete")}
                        </Button>
                    </Popconfirm>
                </div>
            </div>
        </article>
    );
}

/** Card for a take: player, time, credits, references, Deliver in Pro, download, open in canvas, use settings and delete. */
function TakeCard({ take, now, ready, onOpen, onCanvas }: { take: MotionTake; now: number; ready: boolean; onOpen: (src: string, kind: "image" | "video") => void; onCanvas: () => void }) {
    const { t } = useTranslation();
    const elapsed = Math.max(0, Math.round(((take.stage === "running" ? now : take.finishedAt || now) - take.createdAt) / 1000));
    const aspect = take.media?.width && take.media?.height ? `${take.media.width} / ${take.media.height}` : "9 / 16";
    const humanError = humanizeProviderError(take.error);
    return (
        <article className="flex flex-col overflow-hidden rounded-xl border border-stone-200 bg-background dark:border-stone-800">
            <div className="relative bg-black" style={{ aspectRatio: aspect, maxHeight: 420 }}>
                {take.stage === "done" && take.media && ready ? (
                    <CanvasVideoPlayer src={take.media.url} className="!rounded-none" onExpand={() => onOpen(take.media!.url, "video")} />
                ) : take.stage === "running" ? (
                    <div className="flex size-full flex-col items-center justify-center gap-2 p-4 text-center text-white">
                        <LoaderCircle className="size-7 animate-spin opacity-80" />
                        <span className="text-sm font-medium">{t("motion.take.running")}</span>
                        <span className="text-xs tabular-nums opacity-70">
                            {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")} · {t("motion.take.canLeave")}
                        </span>
                    </div>
                ) : (
                    <div className="flex size-full flex-col items-center justify-center gap-2 p-4 text-center text-white">
                        <TriangleAlert className="size-6 text-amber-400" />
                        <span className="text-sm font-medium">{t("motion.take.failed")}</span>
                        {/* Safety-filter rejections explained (1.9.131). */}
                        <span className="line-clamp-5 text-[11px] leading-4 opacity-75">
                            {take.error === "interrupted" ? t("motion.take.interrupted") : humanError ? `${t(`models.errors.${humanError.code}.title`)}. ${t(`models.errors.${humanError.code}.hint`)}` : take.error}
                        </span>
                    </div>
                )}
                <div className="pointer-events-none absolute bottom-2 left-2 flex gap-1">
                    {take.imageThumbs.slice(0, 4).map((thumb) => (ready ? <img key={thumb.storageKey} src={thumb.url} alt="" className="size-8 rounded border border-white/60 object-cover shadow" /> : null))}
                </div>
            </div>
            <div className="flex flex-col gap-2 p-3">
                <div className="flex items-center justify-between gap-2 text-[11px] text-stone-500">
                    <span className="flex items-center gap-1 font-medium text-stone-700 dark:text-stone-200">
                        {take.mode === "motion" ? <Repeat2 className="size-3" /> : take.mode === "replace" ? <ScanFace className="size-3" /> : <WandSparkles className="size-3" />}
                        {t(`motion.modes.${take.mode}`)}
                    </span>
                    <span className="truncate font-mono">{modelOptionName(take.model)}</span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-stone-500">
                    <span>{new Date(take.createdAt).toLocaleString()}</span>
                    <span className={`rounded px-1 font-semibold ${take.quality === "pro" ? "bg-emerald-600 text-white" : "bg-stone-200 text-stone-700 dark:bg-stone-800 dark:text-stone-200"}`}>
                        {take.mode === "motion" ? take.quality.toUpperCase() : take.quality === "pro" ? "1080p" : "720p"}
                    </span>
                    {take.fallbackFrom ? (
                        <Tooltip title={t("motion.take.fallback", { from: modelOptionName(take.fallbackFrom) })}>
                            <span className="text-amber-600">· v2.6</span>
                        </Tooltip>
                    ) : null}
                    {take.stage !== "running" ? <span>· {elapsed}s</span> : null}
                    {typeof take.credits === "number" ? <span>· {take.credits.toFixed(1)} cr</span> : typeof take.estimatedCredits === "number" ? <span>· ≈ {take.estimatedCredits.toFixed(1)} cr</span> : null}
                </div>
                <div className="flex flex-wrap gap-1.5">
                    {take.stage === "running" ? (
                        <Button size="small" icon={<X className="size-3.5" />} onClick={() => cancelMotion(take.id)}>
                            {t("motion.take.cancel")}
                        </Button>
                    ) : null}
                    {take.stage === "done" && take.media && take.quality === "std" && take.inputs ? (
                        <Tooltip title={t("motion.take.deliverHint")}>
                            <Button
                                size="small"
                                type="primary"
                                icon={<Sparkles className="size-3.5" />}
                                onClick={() => {
                                    void deliverInPro(take);
                                }}
                            >
                                {t("motion.take.deliver")}
                            </Button>
                        </Tooltip>
                    ) : null}
                    {take.stage === "done" && take.media ? (
                        <>
                            <Button size="small" icon={<Download className="size-3.5" />} href={take.media.url} download={`motion-${take.id}.mp4`}>
                                {t("motion.take.download")}
                            </Button>
                            <Button size="small" icon={<Upload className="size-3.5" />} onClick={onCanvas}>
                                {t("motion.take.toCanvas")}
                            </Button>
                        </>
                    ) : null}
                    {take.stage !== "running" ? (
                        <>
                            <Tooltip title={t("motion.take.reuseHint")}>
                                <Button size="small" icon={<RefreshCw className="size-3.5" />} onClick={() => applyTakeSettings(take)}>
                                    {t("motion.take.reuse")}
                                </Button>
                            </Tooltip>
                            <Popconfirm title={t("motion.session.deleteTakeTitle")} okText={t("motion.session.delete")} cancelText={t("motion.session.cancel")} okButtonProps={{ danger: true }} onConfirm={() => deleteMotionTake(take.id)}>
                                <Tooltip title={t("motion.remove")}>
                                    <Button size="small" type="text" icon={<Trash2 className="size-3.5" />} aria-label={t("motion.remove")} />
                                </Tooltip>
                            </Popconfirm>
                        </>
                    ) : null}
                </div>
            </div>
        </article>
    );
}
