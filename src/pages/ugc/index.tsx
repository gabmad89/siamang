// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// "Avatar UGC" page (/ugc, 1.9.91+): module to generate hyperrealistic UGC (natural blinking, hair, skin texture).
// On the left, the brief in 5 blocks: (1) Persona — your own photos or invent one (casting of 4 faces); (2) Setting — photo,
// quick environments, or text, plus several versions of the empty place; (3) Product — photos or "Create photo with AI", name and how it's
// shown; (4) Script and language — "With AI", "Adapt", seconds meter, Fish intonation and voice; (5) Style and format.
// On the right, the studio: A · Frame (proposals to choose from), B · Voice (takes), and C · Video (takes, spoken shot with
// seedance-2.5 if the provider has it). Fixed bar with the 4 steps and ONE next action. Several videos and avatars saved.
import { Alert, App, Button, Input, Popover, Progress, Segmented, Select, Slider, Tooltip } from "antd";
import type { TextAreaRef } from "antd/es/input/TextArea";
import {
    ArrowRight,
    Camera,
    Check,
    CircleCheck,
    Clapperboard,
    Download,
    Footprints,
    ImagePlus,
    LayoutGrid,
    LoaderCircle,
    Mic,
    Package,
    RefreshCw,
    Sofa,
    Sparkles,
    Trash2,
    Upload,
    UserRound,
    WandSparkles,
    X,
    ZoomIn,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { FishCloneVoiceHost } from "@/components/audio/fish-clone-voice-modal";
import { FishVoicePicker } from "@/components/audio/fish-voice-picker";
import { CanvasVideoPlayer } from "@/components/canvas/canvas-video-player";
import { MediaLightbox } from "@/components/canvas/media-lightbox";
import { SocialUrlInput } from "@/components/media/social-url-input";
import { FishIntonationBar } from "@/components/ugc/fish-intonation-bar";
import { ThumbActions } from "@/components/ugc/thumb-actions";
import { UgcAvatarLibrary } from "@/components/ugc/ugc-avatar-library";
import { UgcExportCanvas } from "@/components/ugc/ugc-export-canvas";
import { UgcProjectsMenu, ugcProjectTitle } from "@/components/ugc/ugc-projects-menu";
import { UgcSceneVariations } from "@/components/ugc/ugc-scene-variations";
import { DUB_LANGUAGES } from "@/lib/dubbing/dub-plan";
import { fishAudioChannel, useFishVoiceStore } from "@/lib/providers/fish-audio";
import {
    cancelUgc,
    cancelVideoTake,
    chooseInventedPerson,
    deleteVideoTake,
    deleteVoiceTake,
    estimateUgcCost,
    generateKeyframes,
    generateProductShot,
    generateTalkingVideo,
    generateVideo,
    generateVoice,
    hydrateUgcMedia,
    inventPersons,
    removeCastingCandidate,
    removeKeyframe,
    selectVideoTake,
    selectVoiceTake,
    setRefClip,
    suggestIntonation,
    talkingChecklist,
    ugcModels,
    uploadKeyframe,
    uploadUgcImage,
    voiceIsCurrent,
    writeScript,
} from "@/lib/ugc-avatar/run-ugc";
import { estimateUgcSpeechSeconds, UGC_MAX_PERSON_PHOTOS, UGC_MAX_PRODUCT_PHOTOS, UGC_MAX_SECONDS } from "@/lib/ugc-avatar/ugc-prompts";
import { modelOptionName, useConfigStore } from "@/stores/use-config-store";
import { activePersons, selectedVideoTake, useUgcAvatarStore, useUgcProject, type UgcDraft, type UgcImage } from "@/stores/use-ugc-avatar-store";

type Lightbox = { src: string; kind: "image" | "video"; title?: string; downloadName?: string };

const SCENE_PRESETS = ["bathroom", "kitchen", "living", "bedroom", "car", "gym", "terrace", "office"];
const TONE_PRESETS = ["warm", "excited", "calm", "funny", "expert"];

function BriefSection({ n, id, done, title, hint, children, optional }: { n: number; id: string; done?: boolean; title: string; hint?: string; children: ReactNode; optional?: string }) {
    return (
        <section id={id} className="scroll-mt-3 rounded-xl border border-stone-200 bg-card p-4 shadow-sm transition-shadow dark:border-stone-800">
            <div className="mb-3 flex items-start gap-3">
                <span className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white ${done ? "bg-emerald-600" : "bg-[var(--brand,#9a6b12)]"}`}>{done ? <Check className="size-3.5" /> : n}</span>
                <div className="min-w-0">
                    <h2 className="text-[15px] font-semibold leading-6">
                        {title}
                        {optional ? <span className="ml-2 text-xs font-normal text-stone-500">{optional}</span> : null}
                    </h2>
                    {hint ? <p className="text-xs leading-5 text-stone-500 dark:text-stone-400">{hint}</p> : null}
                </div>
            </div>
            {children}
        </section>
    );
}

type PhotoDropProps = {
    images: UgcImage[];
    max: number;
    onFiles: (files: File[]) => void;
    onRemove: (id: string) => void;
    onZoom?: (url: string) => void;
    inUseLabel?: string;
    label: string;
    emptyIcon: ReactNode;
    aspect?: string;
    single?: boolean;
};

/** Photo area: drag and drop, numbered, enlarge and remove. */
function PhotoDrop({ images, max, onFiles, onRemove, onZoom, inUseLabel, label, emptyIcon, aspect = "aspect-square", single }: PhotoDropProps) {
    const { t } = useTranslation();
    const inputRef = useRef<HTMLInputElement>(null);
    const [over, setOver] = useState(false);
    const drop = (event: DragEvent) => {
        event.preventDefault();
        setOver(false);
        const files = Array.from(event.dataTransfer.files || []).filter((file) => file.type.startsWith("image/"));
        if (files.length) onFiles(files);
    };
    const full = images.length >= max;
    return (
        <div
            className={`rounded-lg border border-dashed p-2 transition-colors ${over ? "border-[var(--brand,#9a6b12)] bg-amber-50/60 dark:bg-amber-950/20" : "border-stone-300 dark:border-stone-700"}`}
            onDragOver={(event) => {
                event.preventDefault();
                setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={drop}
        >
            <div className={`grid gap-2 ${single ? "grid-cols-1" : "grid-cols-3"}`}>
                {images.map((image, index) => (
                    <div key={image.id} className={`group relative overflow-hidden rounded-md border border-stone-200 bg-stone-100 dark:border-stone-800 dark:bg-stone-900 ${single ? "h-32" : aspect}`}>
                        {onZoom ? (
                            <button type="button" className="block size-full cursor-zoom-in" onClick={() => onZoom(image.url)} aria-label={t("ugc.zoom")}>
                                <img src={image.url} alt={image.name} className="size-full object-cover" />
                            </button>
                        ) : (
                            <img src={image.url} alt={image.name} className="size-full object-cover" />
                        )}
                        {single ? null : <span className="pointer-events-none absolute left-1.5 top-1.5 rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-medium text-white">{index + 1}</span>}
                        {inUseLabel ? (
                            <span className="pointer-events-none absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded-full bg-[var(--brand,#9a6b12)] px-2 py-0.5 text-[11px] font-medium text-white shadow">
                                <Check className="size-3" />
                                {inUseLabel}
                            </span>
                        ) : null}
                        <ThumbActions onZoom={onZoom ? () => onZoom(image.url) : undefined} onRemove={() => onRemove(image.id)} />
                    </div>
                ))}
                {full ? null : (
                    <button
                        type="button"
                        onClick={() => inputRef.current?.click()}
                        className={`flex flex-col items-center justify-center gap-1 rounded-md border border-stone-200 bg-stone-50 p-2 text-center text-xs text-stone-500 transition hover:border-stone-400 hover:text-stone-800 dark:border-stone-800 dark:bg-stone-900 dark:hover:text-stone-200 ${single ? "h-24" : images.length ? aspect : `${aspect} col-span-3 !aspect-auto min-h-28`}`}
                    >
                        {emptyIcon}
                        <span className="font-medium">{images.length ? t("ugc.addMore") : label}</span>
                        {images.length ? null : <span className="text-[11px] opacity-80">{t("ugc.dropHint")}</span>}
                    </button>
                )}
            </div>
            <input
                ref={inputRef}
                type="file"
                accept="image/*"
                multiple={!single}
                hidden
                onChange={(event) => {
                    const files = Array.from(event.target.files || []);
                    event.target.value = "";
                    if (files.length) onFiles(files);
                }}
            />
        </div>
    );
}

function StudioSection({ n, id, done, title, status, children, right }: { n: string; id: string; done?: boolean; title: string; status?: ReactNode; children: ReactNode; right?: ReactNode }) {
    return (
        <section id={id} className="scroll-mt-3 rounded-xl border border-stone-200 bg-card p-4 shadow-sm dark:border-stone-800">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                    <span className={`flex size-6 items-center justify-center rounded-full text-xs font-semibold text-white ${done ? "bg-emerald-600" : "bg-[var(--brand,#9a6b12)]"}`}>{done ? <Check className="size-3.5" /> : n}</span>
                    <h2 className="text-[15px] font-semibold">{title}</h2>
                    {status}
                </div>
                {right}
            </div>
            {children}
        </section>
    );
}

/** Seconds elapsed since `startedAt` while `running`. */
function useElapsed(startedAt: number | undefined, running: boolean) {
    const [now, setNow] = useState(Date.now());
    useEffect(() => {
        if (!running) return;
        const timer = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, [running]);
    return startedAt && running ? Math.max(0, Math.round((now - startedAt) / 1000)) : 0;
}

/** Reference UGC clip for the talking shot (1.9.125; optional since 1.9.135) + rights checkbox and no minors. */
function TalkingClip() {
    const { t } = useTranslation();
    const { message } = App.useApp();
    const project = useUgcProject();
    const setDraft = useUgcAvatarStore((state) => state.setDraft);
    const clip = project.draft.refClip;
    const inputRef = useRef<HTMLInputElement>(null);
    const [uploading, setUploading] = useState(false);
    const [over, setOver] = useState(false);
    const addClip = async (files: File[]) => {
        const file = files.find((item) => item.type.startsWith("video/"));
        if (!file) return;
        setUploading(true);
        try {
            await setRefClip(file, project.id);
        } catch (error) {
            message.error(error instanceof Error ? error.message : String(error));
        } finally {
            setUploading(false);
        }
    };
    return (
        <div className="mb-4 rounded-lg border border-stone-200 p-3 dark:border-stone-800">
            <div className="mb-2 flex items-start justify-between gap-2">
                <div>
                    <div className="text-sm font-medium">
                        {t("ugc.talking.clipTitle")} <span className="font-normal text-stone-500">· {t("ugc.optional")}</span>
                    </div>
                    <p className="text-[11px] leading-4 text-stone-500">{t("ugc.talking.clipHint")}</p>
                </div>
                <span className="shrink-0 rounded-full bg-stone-100 px-2 py-0.5 font-mono text-[10px] text-stone-600 dark:bg-stone-800 dark:text-stone-300">seedance-2.5</span>
            </div>
            {clip ? (
                <div className="flex items-start gap-3">
                    <video src={clip.url} className="h-40 max-w-[45%] rounded-md bg-black object-contain" muted loop autoPlay playsInline />
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5 text-xs">
                        <div className="truncate font-medium">{clip.name}</div>
                        <div className="text-stone-500">
                            {((clip.durationMs || 0) / 1000).toFixed(1)} s{clip.width && clip.height ? ` · ${clip.width}×${clip.height}` : ""}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                            <Button size="small" icon={<RefreshCw className="size-3.5" />} onClick={() => inputRef.current?.click()}>
                                {t("ugc.talking.clipReplace")}
                            </Button>
                            <Button size="small" type="text" icon={<Trash2 className="size-3.5" />} onClick={() => setDraft({ refClip: null }, project.id)}>
                                {t("ugc.remove")}
                            </Button>
                        </div>
                    </div>
                </div>
            ) : (
                <button
                    type="button"
                    onClick={() => inputRef.current?.click()}
                    onDragOver={(event) => {
                        event.preventDefault();
                        setOver(true);
                    }}
                    onDragLeave={() => setOver(false)}
                    onDrop={(event) => {
                        event.preventDefault();
                        setOver(false);
                        void addClip(Array.from(event.dataTransfer.files || []));
                    }}
                    className={`flex w-full flex-col items-center justify-center gap-1 rounded-md border border-dashed px-3 py-5 text-center text-xs transition ${over ? "border-[var(--brand,#9a6b12)] bg-amber-50/60 dark:bg-amber-950/20" : "border-stone-300 text-stone-500 hover:border-stone-400 dark:border-stone-700"}`}
                >
                    {uploading ? <LoaderCircle className="size-5 animate-spin" /> : <Upload className="size-5" />}
                    <span className="font-medium">{t("ugc.talking.clipAdd")}</span>
                    <span className="text-[11px] opacity-80">{t("ugc.talking.clipFormats")}</span>
                </button>
            )}
            {clip ? null : <SocialUrlInput size="small" disabled={uploading} onFile={(file) => addClip([file])} />}
            <label className="mt-2 flex cursor-pointer items-start gap-2 text-[11px] leading-4 text-stone-600 dark:text-stone-300">
                <input type="checkbox" className="mt-0.5" checked={!!project.draft.refClipRights} onChange={(event) => setDraft({ refClipRights: event.target.checked }, project.id)} />
                <span>{t("ugc.talking.rights")}</span>
            </label>
            <input
                ref={inputRef}
                type="file"
                accept="video/mp4,video/quicktime"
                hidden
                onChange={(event) => {
                    const files = Array.from(event.target.files || []);
                    event.target.value = "";
                    void addClip(files);
                }}
            />
        </div>
    );
}

type NextAction = { text: string; hint?: string; label?: string; run?: () => void; target?: string; busy?: boolean; done?: boolean };

export default function UgcAvatarPage() {
    const { t, i18n } = useTranslation();
    const { message } = App.useApp();
    const navigate = useNavigate();
    const config = useConfigStore((state) => state.config);
    const project = useUgcProject();
    const projectId = project.id;
    const draft = project.draft;
    const job = project.job;
    const setDraft = useUgcAvatarStore((state) => state.setDraft);
    const recentVoices = useFishVoiceStore((state) => state.recent);
    const avatars = useUgcAvatarStore((state) => state.avatars);
    const fishChannel = useMemo(() => fishAudioChannel(config), [config]);
    const models = useMemo(() => ugcModels(), [config]);
    const [lightbox, setLightbox] = useState<Lightbox | null>(null);
    const [idea, setIdea] = useState("");
    const [writing, setWriting] = useState(false);
    const [ideaOpen, setIdeaOpen] = useState(false);
    const [suggesting, setSuggesting] = useState(false);
    const scriptRef = useRef<TextAreaRef>(null);
    const frameInputRef = useRef<HTMLInputElement>(null);
    const cursorRef = useRef<number | null>(null);
    // The page isn't painted until blob URLs are regenerated after reload (1.9.93: avoids broken images for an instant).
    const [ready, setReady] = useState(false);

    useEffect(() => {
        hydrateUgcMedia().finally(() => setReady(true));
    }, []);

    // When opening a new video: the app language and the last voice used.
    useEffect(() => {
        const patch: Partial<UgcDraft> = {};
        if (!draft.script && !activePersons(draft).length && !draft.title) patch.language = (i18n.language || "es").slice(0, 2);
        if (!draft.voiceId && recentVoices[0]) patch.voiceId = recentVoices[0];
        if (Object.keys(patch).length) setDraft(patch);
        document.getElementById("ugc-brief")?.scrollTo({ top: 0 });
        document.getElementById("ugc-studio")?.scrollTo({ top: 0 });
    }, [projectId]);

    /** Scrolls to a section and highlights it for a moment. */
    const goTo = (id: string) => {
        const element = document.getElementById(id);
        if (!element) return;
        element.scrollIntoView({ behavior: "smooth", block: "start" });
        element.classList.add("ring-2", "ring-[var(--brand,#9a6b12)]");
        window.setTimeout(() => element.classList.remove("ring-2", "ring-[var(--brand,#9a6b12)]"), 1600);
    };

    const estimatedSeconds = estimateUgcSpeechSeconds(draft.script, draft.language, draft.speed);
    // Only the REAL duration of the voice blocks; the estimate only warns (1.9.92).
    const realSeconds = voiceIsCurrent() ? (job.voice.media?.durationMs || 0) / 1000 : 0;
    const speechSeconds = realSeconds || estimatedSeconds;
    const cost = estimateUgcCost(draft, speechSeconds);
    const chosenFrame = job.keyframes.candidates.find((frame) => frame.id === job.chosenId) || null;
    const videoTakes = job.videoTakes || [];
    const currentTake = selectedVideoTake(job);
    const runningTakes = videoTakes.filter((take) => take.stage === "running").length;
    const anyRunning = runningTakes > 0;
    const currentRunning = currentTake?.stage === "running";
    const elapsed = useElapsed(currentTake?.startedAt, currentRunning);
    const talking = models.talking;
    const missing = [models.image ? "" : t("ugc.missing.imageModel"), !talking && (!fishChannel || !models.tts) ? t("ugc.missing.fish") : "", !talking && !models.video ? t("ugc.missing.lipSync") : ""].filter(Boolean);
    const personNeeds = [draft.personMode === "invent" ? (draft.inventedPerson ? "" : t("ugc.need.invented")) : !draft.persons.length && !draft.personDescription.trim() ? t("ugc.need.person") : ""].filter(Boolean);
    const videoNeeds = talking
        ? talkingChecklist(draft, job).map((need) => t(`ugc.talking.need.${need}`))
        : [chosenFrame ? "" : t("ugc.need.frame"), draft.script.trim() ? "" : t("ugc.need.script"), draft.voiceId ? "" : t("ugc.need.voice"), realSeconds > UGC_MAX_SECONDS ? t("ugc.need.shorter", { max: UGC_MAX_SECONDS }) : ""].filter(Boolean);
    /** Wraps an action to show its errors (except cancellations). */
    const guard = (action: () => Promise<unknown>) => () => {
        action().catch((error) => {
            if (!(error instanceof Error && error.name === "AbortError")) message.error(error instanceof Error ? error.message : String(error));
        });
    };
    const personDone = activePersons(draft).length > 0 || (draft.personMode === "photos" && !!draft.personDescription.trim());
    const scriptDone = !!draft.script.trim();
    const voiceDone = !!draft.voiceId;
    const frameDone = !!chosenFrame;
    const videoDone = videoTakes.some((take) => take.media);

    // ONE next action, with its button; while something is generating it suggests what to do in parallel.
    const next: NextAction = missing.length
        ? { text: t("ugc.next.setup"), label: t("ugc.next.openSettings"), run: () => navigate("/config") }
        : anyRunning && !videoDone
          ? { text: job.voice.stage === "running" ? t("ugc.video.makingVoice") : t("ugc.video.making"), hint: t("ugc.next.canLeave"), busy: true, target: "ugc-video" }
          : videoDone
            ? { text: t("ugc.next.done"), hint: runningTakes ? t("ugc.takes.running", { n: runningTakes }) : t("ugc.next.doneHint"), label: t("ugc.next.seeVideo"), target: "ugc-video", done: true }
            : personDone
              ? scriptDone
                  ? !voiceDone && !talking
                      ? { text: t("ugc.next.voice"), label: t("ugc.next.go"), target: "ugc-script" }
                      : job.productShot?.stage === "running"
                        ? { text: t("ugc.next.productRunning"), hint: t("ugc.next.meanwhileVoice"), busy: true, target: "ugc-product" }
                        : job.keyframes.stage === "running"
                          ? { text: t("ugc.next.framesRunning"), hint: t("ugc.next.meanwhileVoice"), busy: true, target: "ugc-frames" }
                          : job.keyframes.candidates.length
                            ? chosenFrame
                                ? !talking && realSeconds > UGC_MAX_SECONDS
                                    ? { text: t("ugc.need.shorter", { max: UGC_MAX_SECONDS }), label: t("ugc.next.go"), target: "ugc-script" }
                                    : talking && videoNeeds.length
                                      ? { text: videoNeeds[0], label: t("ugc.next.go"), target: "ugc-video" }
                                      : { text: t("ugc.next.video"), hint: cost.video != null ? t("ugc.next.videoCost", { n: cost.video.toFixed(1) }) : undefined, label: t("ugc.video.generate"), run: guard(generateVideo) }
                                : { text: t("ugc.next.pickFrame"), label: t("ugc.next.go"), target: "ugc-frames" }
                            : { text: t("ugc.next.frames"), label: t("ugc.frames.generate"), run: guard(() => generateKeyframes()) }
                  : { text: t("ugc.next.script"), label: t("ugc.next.go"), target: "ugc-script" }
              : draft.personMode === "invent"
                ? job.casting.stage === "running"
                    ? { text: t("ugc.next.castingRunning"), hint: t("ugc.next.meanwhileScript"), busy: true, target: "ugc-person" }
                    : job.casting.candidates.length
                      ? { text: t("ugc.next.pickPerson"), label: t("ugc.next.go"), target: "ugc-person" }
                      : { text: t("ugc.next.invent"), label: t("ugc.invent.generate"), run: guard(() => inventPersons()) }
                : { text: t("ugc.next.addPerson"), label: t("ugc.next.go"), target: "ugc-person" };
    const steps = [
        { key: "person", label: t("ugc.steps.person"), done: personDone, target: "ugc-person" },
        { key: "script", label: t("ugc.steps.script"), done: scriptDone && voiceDone, target: "ugc-script" },
        { key: "frame", label: t("ugc.steps.frame"), done: frameDone, target: "ugc-frames" },
        { key: "video", label: t("ugc.steps.video"), done: videoDone, target: "ugc-video" },
    ];

    /** Person photos (up to 6), product (up to 2) or scene (1). */
    const addPhotos = async (files: File[], field: "persons" | "products" | "scene") => {
        try {
            const max = field === "persons" ? UGC_MAX_PERSON_PHOTOS : field === "products" ? UGC_MAX_PRODUCT_PHOTOS : 1;
            const current = field === "scene" ? [] : draft[field];
            const room = Math.max(0, max - current.length);
            if (files.length > room) message.info(t("ugc.tooManyPhotos", { max }));
            const uploaded = await Promise.all(files.slice(0, room || 1).map((file) => uploadUgcImage(file, file.name)));
            setDraft(field === "scene" ? { scene: uploaded[0] || null } : (latest) => ({ [field]: [...latest[field], ...uploaded], ...(field === "persons" ? { avatarId: null } : {}) }), projectId);
        } catch {
            message.error(t("ugc.errors.photo"));
        }
    };

    const suggest = async () => {
        setSuggesting(true);
        try {
            await suggestIntonation();
            message.success(t("ugc.intonation.done"));
        } catch (error) {
            if (!(error instanceof Error && error.name === "AbortError")) message.error(error instanceof Error ? error.message : String(error));
        } finally {
            setSuggesting(false);
        }
    };

    const scriptTextArea = () => scriptRef.current?.resizableTextArea?.textArea;

    const runWriteScript = async (adaptDraft: boolean) => {
        setWriting(true);
        try {
            await writeScript({ idea, adaptDraft });
            setIdeaOpen(false);
        } catch (error) {
            if (!(error instanceof Error && error.name === "AbortError")) message.error(error instanceof Error ? error.message : String(error));
        } finally {
            setWriting(false);
        }
    };

    const languageOptions = DUB_LANGUAGES.map((language) => ({ value: language.code, label: t(`dub.languages.${language.code}`) }));
    const meterPercent = Math.min(100, Math.round((speechSeconds / 15) * 100));
    const meterColor = speechSeconds > UGC_MAX_SECONDS ? "#dc2626" : speechSeconds > 13 ? "#d97706" : "#16a34a";
    const aspectClass = draft.format === "16:9" ? "aspect-video" : draft.format === "1:1" ? "aspect-square" : "aspect-[9/16]";
    const styleIcons: Record<string, ReactNode> = {
        selfie: <Camera className="size-4" />,
        seated: <Sofa className="size-4" />,
        demo: <Package className="size-4" />,
        walk: <Footprints className="size-4" />,
    };

    return (
        <div className="flex h-full flex-col overflow-hidden bg-stone-50 text-stone-900 dark:bg-stone-950 dark:text-stone-100">
            {fishChannel ? <FishCloneVoiceHost /> : null}
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 bg-card px-4 py-2.5 dark:border-stone-800">
                <div className="flex min-w-0 flex-wrap items-center gap-3">
                    <h1 className="flex shrink-0 items-center gap-2 text-lg font-semibold">
                        <UserRound className="size-5" />
                        {t("ugc.title")}
                    </h1>
                    <UgcProjectsMenu />
                </div>
                <div className="hidden flex-wrap items-center gap-2 text-xs text-stone-500 xl:flex">
                    {models.image ? <span className="rounded-full border border-stone-200 px-2 py-1 dark:border-stone-800">{t("ugc.modelImage", { model: modelOptionName(models.image) })}</span> : null}
                    {models.video ? <span className="rounded-full border border-stone-200 px-2 py-1 dark:border-stone-800">{t("ugc.modelVideo", { model: modelOptionName(models.video) })}</span> : null}
                </div>
            </header>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-stone-200 bg-amber-50/60 px-4 py-2 dark:border-stone-800 dark:bg-amber-950/20">
                <ol className="flex flex-wrap items-center gap-1.5 text-xs">
                    {steps.map((step, index) => (
                        <li key={step.key} className="flex items-center gap-1.5">
                            <button
                                type="button"
                                onClick={() => goTo(step.target)}
                                className={`flex items-center gap-1 rounded-full px-2 py-0.5 transition ${step.done ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300" : "bg-white text-stone-600 hover:bg-stone-100 dark:bg-stone-900 dark:text-stone-300"}`}
                            >
                                {step.done ? <CircleCheck className="size-3.5" /> : <span className="tabular-nums">{index + 1}</span>}
                                {step.label}
                            </button>
                            {index < steps.length - 1 ? <ArrowRight className="size-3 text-stone-400" /> : null}
                        </li>
                    ))}
                </ol>
                <div className="ml-auto flex min-w-0 items-center gap-3">
                    <div className="min-w-0 text-right">
                        <div className={`flex items-center justify-end gap-1.5 text-sm font-medium ${next.done ? "text-emerald-700 dark:text-emerald-400" : ""}`}>
                            {next.busy ? <LoaderCircle className="size-4 shrink-0 animate-spin" /> : null}
                            <span className="truncate">{next.text}</span>
                        </div>
                        {next.hint ? <div className="truncate text-[11px] text-stone-500">{next.hint}</div> : null}
                    </div>
                    {next.label ? (
                        <Button type={next.run ? "primary" : "default"} onClick={() => (next.run ? next.run() : next.target ? goTo(next.target) : undefined)} icon={next.run ? <Sparkles className="size-4" /> : <ArrowRight className="size-4" />}>
                            {next.label}
                        </Button>
                    ) : null}
                </div>
            </div>
            {missing.length ? <Alert className="!m-3 !mb-0" type="warning" showIcon message={t("ugc.missing.title")} description={missing.join(" · ")} /> : null}
            {ready ? null : (
                <div className="flex flex-1 items-center justify-center text-stone-500">
                    <LoaderCircle className="size-6 animate-spin" />
                </div>
            )}
            <main className={`${ready ? "grid" : "hidden"} min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto p-3 lg:grid-cols-[minmax(360px,440px)_minmax(0,1fr)] lg:overflow-hidden`}>
                <div id="ugc-brief" className="thin-scrollbar flex flex-col gap-3 lg:min-h-0 lg:overflow-y-auto lg:pr-1">
                    <BriefSection n={1} id="ugc-person" done={personDone} title={t("ugc.person.title")} hint={draft.personMode === "invent" ? t("ugc.invent.hint") : t("ugc.person.hint")}>
                        <Segmented
                            block
                            className="!mb-3"
                            value={draft.personMode}
                            onChange={(value) => setDraft({ personMode: value as UgcDraft["personMode"] })}
                            options={[
                                {
                                    value: "photos",
                                    label: (
                                        <span className="flex items-center justify-center gap-1.5">
                                            <Upload className="size-3.5" />
                                            {t("ugc.invent.modePhotos")}
                                        </span>
                                    ),
                                },
                                {
                                    value: "invent",
                                    label: (
                                        <span className="flex items-center justify-center gap-1.5">
                                            <Sparkles className="size-3.5" />
                                            {t("ugc.invent.modeInvent")}
                                        </span>
                                    ),
                                },
                            ]}
                        />
                        <UgcAvatarLibrary draft={draft} onSaved={(name) => message.success(t("ugc.avatars.saved", { name }))} />
                        {draft.personMode === "photos" ? (
                            <>
                                {draft.avatarId ? <p className="mb-2 text-xs text-emerald-700 dark:text-emerald-400">{t("ugc.avatars.inUse", { name: avatars.find((avatar) => avatar.id === draft.avatarId)?.name || "" })}</p> : null}
                                <PhotoDrop
                                    images={draft.persons}
                                    max={UGC_MAX_PERSON_PHOTOS}
                                    onFiles={(files) => {
                                        void addPhotos(files, "persons");
                                    }}
                                    onRemove={(id) => setDraft({ persons: draft.persons.filter((person) => person.id !== id), avatarId: null })}
                                    label={t("ugc.person.add")}
                                    emptyIcon={<UserRound className="size-6" />}
                                    aspect="aspect-[3/4]"
                                />
                                <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] leading-4 text-stone-500 dark:text-stone-400">
                                    <li>✓ {t("ugc.person.tip1")}</li>
                                    <li>✓ {t("ugc.person.tip2")}</li>
                                    <li>✓ {t("ugc.person.tip3")}</li>
                                    <li>✗ {t("ugc.person.tip4")}</li>
                                </ul>
                                <Input.TextArea
                                    className="!mt-3"
                                    autoSize={{ minRows: 2, maxRows: 4 }}
                                    value={draft.personDescription}
                                    onChange={(event) => setDraft({ personDescription: event.target.value })}
                                    placeholder={draft.persons.length ? t("ugc.person.notesPlaceholder") : t("ugc.person.describePlaceholder")}
                                />
                            </>
                        ) : (
                            <div className="flex flex-col gap-3">
                                <div className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2 text-xs">
                                    <span className="text-stone-500">{t("ugc.invent.gender")}</span>
                                    <Segmented
                                        size="small"
                                        value={draft.invent.gender}
                                        onChange={(value) => setDraft({ invent: { ...draft.invent, gender: value as UgcDraft["invent"]["gender"] } })}
                                        options={[
                                            { value: "woman", label: t("ugc.invent.woman") },
                                            { value: "man", label: t("ugc.invent.man") },
                                            { value: "any", label: t("ugc.invent.any") },
                                        ]}
                                    />
                                    <span className="text-stone-500">{t("ugc.invent.age")}</span>
                                    <div className="flex items-center gap-3">
                                        <Slider className="flex-1" min={18} max={75} value={draft.invent.age} onChange={(value) => setDraft({ invent: { ...draft.invent, age: value } })} />
                                        <span className="w-14 text-right text-sm font-medium tabular-nums">{t("ugc.invent.years", { n: draft.invent.age })}</span>
                                    </div>
                                </div>
                                <Input value={draft.invent.traits} onChange={(event) => setDraft({ invent: { ...draft.invent, traits: event.target.value } })} placeholder={t("ugc.invent.traitsPlaceholder")} />
                                <Input value={draft.invent.outfit} onChange={(event) => setDraft({ invent: { ...draft.invent, outfit: event.target.value } })} placeholder={t("ugc.invent.outfitPlaceholder")} />
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] leading-4 text-stone-500">{draft.inventedPerson ? t("ugc.invent.chosenHint") : t("ugc.invent.pickHint")}</span>
                                    {job.casting.stage === "running" ? (
                                        <Button danger size="small" icon={<X className="size-3.5" />} onClick={() => cancelUgc("casting")}>
                                            {t("ugc.cancel")}
                                        </Button>
                                    ) : (
                                        <Button type="primary" icon={<Sparkles className="size-4" />} disabled={!models.image} onClick={guard(() => inventPersons())}>
                                            {job.casting.candidates.length ? t("ugc.invent.more") : t("ugc.invent.generate")}
                                        </Button>
                                    )}
                                </div>
                                {job.casting.error && job.casting.stage !== "running" ? <Alert type={job.casting.candidates.length ? "warning" : "error"} showIcon message={job.casting.error === "interrupted" ? t("ugc.errors.interrupted") : job.casting.error} /> : null}
                                {job.casting.candidates.length || job.casting.pending ? (
                                    <div className="grid grid-cols-2 gap-2">
                                        {Array.from({ length: job.casting.pending }, (_, index) => (
                                            <div key={`c${index}`} className="flex aspect-[3/4] animate-pulse flex-col items-center justify-center gap-1 rounded-lg bg-stone-200 text-[11px] text-stone-500 dark:bg-stone-800">
                                                <LoaderCircle className="size-4 animate-spin" />
                                                {t("ugc.invent.creating")}
                                            </div>
                                        ))}
                                        {job.casting.candidates.map((candidate) => {
                                            const chosen = draft.inventedPerson?.id === candidate.id;
                                            return (
                                                <div key={candidate.id} className={`group relative overflow-hidden rounded-lg border-2 transition ${chosen ? "border-[var(--brand,#9a6b12)] shadow-md" : "border-transparent hover:border-stone-300 dark:hover:border-stone-700"}`}>
                                                    <button type="button" className="block aspect-[3/4] w-full bg-stone-100 dark:bg-stone-900" onClick={() => chooseInventedPerson(candidate.id)} aria-pressed={chosen} aria-label={t("ugc.invent.use")}>
                                                        <img src={candidate.url} alt="" className="size-full object-cover" />
                                                    </button>
                                                    {chosen ? (
                                                        <span className="absolute left-2 top-2 flex items-center gap-1 rounded-full bg-[var(--brand,#9a6b12)] px-2 py-0.5 text-[11px] font-medium text-white">
                                                            <Check className="size-3" />
                                                            {t("ugc.invent.chosen")}
                                                        </span>
                                                    ) : (
                                                        <span className="pointer-events-none absolute inset-x-2 bottom-2 rounded-full bg-black/70 py-1 text-center text-[11px] font-medium text-white">{t("ugc.invent.use")}</span>
                                                    )}
                                                    <ThumbActions onZoom={() => setLightbox({ src: candidate.url, kind: "image", title: t("ugc.invent.modeInvent") })} onRemove={() => removeCastingCandidate(candidate.id)} />
                                                </div>
                                            );
                                        })}
                                    </div>
                                ) : null}
                            </div>
                        )}
                    </BriefSection>
                    <BriefSection n={2} id="ugc-scene" done={!!(draft.scene || draft.sceneDescription.trim())} title={t("ugc.scene.title")} hint={t("ugc.scene.hint")} optional={t("ugc.optional")}>
                        <PhotoDrop
                            images={draft.scene ? [draft.scene] : []}
                            max={1}
                            single
                            onZoom={(url) => setLightbox({ src: url, kind: "image", title: t("ugc.scene.title") })}
                            onFiles={(files) => {
                                void addPhotos(files, "scene");
                            }}
                            onRemove={() => setDraft({ scene: null })}
                            label={t("ugc.scene.add")}
                            emptyIcon={<ImagePlus className="size-6" />}
                        />
                        <div className="mt-2 flex flex-wrap gap-1.5">
                            {SCENE_PRESETS.map((preset) => {
                                const description = t(`ugc.scene.presets.${preset}`);
                                const active = draft.sceneDescription === description;
                                return (
                                    <button
                                        key={preset}
                                        type="button"
                                        onClick={() => setDraft({ sceneDescription: active ? "" : description })}
                                        className={`rounded-full border px-2.5 py-1 text-xs transition ${active ? "border-[var(--brand,#9a6b12)] bg-amber-50 text-stone-900 dark:bg-amber-950/30 dark:text-stone-100" : "border-stone-200 text-stone-600 hover:border-stone-400 dark:border-stone-700 dark:text-stone-300"}`}
                                    >
                                        {t(`ugc.scene.presetLabels.${preset}`)}
                                    </button>
                                );
                            })}
                        </div>
                        <Input className="!mt-2" value={draft.sceneDescription} onChange={(event) => setDraft({ sceneDescription: event.target.value })} placeholder={t("ugc.scene.placeholder")} />
                        <UgcSceneVariations draft={draft} job={job} canGenerate={!!models.image} guard={guard} onZoom={(url) => setLightbox({ src: url, kind: "image", title: t("ugc.scene.title") })} />
                    </BriefSection>
                    <BriefSection n={3} id="ugc-product" done={!!(draft.products.length || draft.productName.trim())} title={t("ugc.product.title")} hint={t("ugc.product.hint")} optional={t("ugc.optional")}>
                        <PhotoDrop
                            images={draft.products}
                            max={UGC_MAX_PRODUCT_PHOTOS}
                            inUseLabel={t("ugc.thumb.inUse")}
                            onZoom={(url) => setLightbox({ src: url, kind: "image", title: t("ugc.product.title") })}
                            onFiles={(files) => {
                                void addPhotos(files, "products");
                            }}
                            onRemove={(id) => setDraft({ products: draft.products.filter((product) => product.id !== id) })}
                            label={t("ugc.product.add")}
                            emptyIcon={<Package className="size-6" />}
                        />
                        <Input className="!mt-2" value={draft.productName} onChange={(event) => setDraft({ productName: event.target.value })} placeholder={t("ugc.product.namePlaceholder")} />
                        {draft.productName.trim() && draft.products.length < UGC_MAX_PRODUCT_PHOTOS ? (
                            <div className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-stone-50 px-2.5 py-2 text-[11px] leading-4 text-stone-500 dark:bg-stone-900">
                                <span>{draft.products.length ? t("ugc.product.anotherHint") : t("ugc.product.noPhotoHint")}</span>
                                <Button size="small" icon={<Sparkles className="size-3.5" />} loading={job.productShot?.stage === "running"} disabled={!models.image} onClick={guard(() => generateProductShot())}>
                                    {t("ugc.product.createPhoto")}
                                </Button>
                            </div>
                        ) : null}
                        {job.productShot?.stage === "error" && job.productShot.error ? <Alert className="!mt-2" type="error" showIcon message={job.productShot.error} /> : null}
                        {draft.products.length || draft.productName.trim() ? (
                            <Segmented
                                className="!mt-2"
                                block
                                value={draft.productMode}
                                onChange={(value) => setDraft({ productMode: value as UgcDraft["productMode"] })}
                                options={["hand", "table", "apply"].map((mode) => ({ value: mode, label: t(`ugc.product.modes.${mode}`) }))}
                            />
                        ) : null}
                    </BriefSection>
                    <BriefSection n={4} id="ugc-script" done={scriptDone && (voiceDone || !!talking)} title={t("ugc.script.title")} hint={t(talking ? "ugc.talking.scriptHint" : "ugc.script.hint")}>
                        <div className="mb-2 grid grid-cols-[1fr_auto] items-center gap-2">
                            <Select showSearch optionFilterProp="label" value={draft.language} onChange={(value) => setDraft({ language: value })} options={languageOptions} aria-label={t("ugc.script.language")} />
                            <div className="flex gap-1">
                                <Popover
                                    open={ideaOpen}
                                    onOpenChange={setIdeaOpen}
                                    trigger="click"
                                    placement="bottomRight"
                                    content={
                                        <div className="flex w-72 flex-col gap-2">
                                            <span className="text-sm font-medium">{t("ugc.script.ideaTitle")}</span>
                                            <Input.TextArea autoSize={{ minRows: 3, maxRows: 6 }} value={idea} onChange={(event) => setIdea(event.target.value)} placeholder={t("ugc.script.ideaPlaceholder")} />
                                            <Button
                                                type="primary"
                                                loading={writing}
                                                disabled={!idea.trim() && !draft.productName.trim()}
                                                onClick={() => {
                                                    void runWriteScript(false);
                                                }}
                                            >
                                                {t("ugc.script.write")}
                                            </Button>
                                        </div>
                                    }
                                >
                                    <Tooltip title={t("ugc.script.writeHint")}>
                                        <Button icon={<Sparkles className="size-4" />}>{t("ugc.script.writeShort")}</Button>
                                    </Tooltip>
                                </Popover>
                                <Tooltip title={t("ugc.script.adaptHint")}>
                                    <Button
                                        icon={<WandSparkles className="size-4" />}
                                        loading={writing && !ideaOpen}
                                        disabled={!draft.script.trim()}
                                        onClick={() => {
                                            void runWriteScript(true);
                                        }}
                                        aria-label={t("ugc.script.adapt")}
                                    />
                                </Tooltip>
                            </div>
                        </div>
                        <Input.TextArea
                            ref={scriptRef}
                            autoSize={{ minRows: 4, maxRows: 9 }}
                            value={draft.script}
                            onChange={(event) => setDraft({ script: event.target.value })}
                            onSelect={(event) => (cursorRef.current = (event.target as HTMLTextAreaElement).selectionStart)}
                            onBlur={(event) => (cursorRef.current = event.target.selectionStart)}
                            placeholder={t("ugc.script.placeholder")}
                        />
                        <FishIntonationBar
                            text={draft.script}
                            model={models.tts || undefined}
                            disabled={writing}
                            suggesting={suggesting}
                            onSuggest={() => {
                                void suggest();
                            }}
                            getCursor={() => cursorRef.current ?? draft.script.length}
                            onChange={(text, cursor) => {
                                setDraft({ script: text });
                                cursorRef.current = cursor;
                                // The cursor stays behind the inserted tag (1.9.101).
                                window.setTimeout(() => {
                                    const textArea = scriptTextArea();
                                    if (textArea) {
                                        textArea.focus();
                                        textArea.setSelectionRange(cursor, cursor);
                                    }
                                }, 30);
                            }}
                        />
                        <div className="mt-2">
                            <div className="flex items-center justify-between text-[11px] text-stone-500">
                                <span>{realSeconds ? t("ugc.script.realDuration", { s: realSeconds.toFixed(1) }) : t("ugc.script.estimate", { s: estimatedSeconds.toFixed(1) })}</span>
                                <span>{t("ugc.script.max", { max: UGC_MAX_SECONDS })}</span>
                            </div>
                            <Progress percent={meterPercent} showInfo={false} size="small" strokeColor={meterColor} />
                            {realSeconds > UGC_MAX_SECONDS ? (
                                <p className="text-[11px] text-red-600">{t("ugc.script.tooLong")}</p>
                            ) : !realSeconds && estimatedSeconds > UGC_MAX_SECONDS ? (
                                <p className="text-[11px] text-amber-700 dark:text-amber-400">{t("ugc.script.maybeLong")}</p>
                            ) : null}
                        </div>
                        <div className="mt-4 flex items-center gap-2 text-sm font-medium">
                            <Mic className="size-4" />
                            {t("ugc.voice.title")}
                        </div>
                        <p className="mb-2 text-[11px] text-stone-500">{t("ugc.voice.hint")}</p>
                        {fishChannel ? (
                            <FishVoicePicker channel={fishChannel} value={draft.voiceId} onChange={(value) => setDraft({ voiceId: value })} model={models.tts || undefined} compact galleryLanguage={draft.language} />
                        ) : (
                            <Alert type="info" showIcon message={t("ugc.missing.fish")} />
                        )}
                        <div className="mt-3 flex flex-wrap gap-1.5">
                            {TONE_PRESETS.map((tone) => {
                                const value = t(`ugc.voice.tones.${tone}`);
                                const active = draft.voiceTone === value;
                                return (
                                    <button
                                        key={tone}
                                        type="button"
                                        onClick={() => setDraft({ voiceTone: active ? "" : value })}
                                        className={`rounded-full border px-2.5 py-1 text-xs transition ${active ? "border-[var(--brand,#9a6b12)] bg-amber-50 dark:bg-amber-950/30" : "border-stone-200 text-stone-600 hover:border-stone-400 dark:border-stone-700 dark:text-stone-300"}`}
                                    >
                                        {t(`ugc.voice.toneLabels.${tone}`)}
                                    </button>
                                );
                            })}
                        </div>
                        <div className="mt-3 grid grid-cols-[auto_1fr_auto] items-center gap-3 text-xs text-stone-500">
                            <span>{t("ugc.voice.speed")}</span>
                            <Slider min={0.85} max={1.2} step={0.05} value={draft.speed} onChange={(value) => setDraft({ speed: value })} tooltip={{ formatter: (value) => `${value}×` }} />
                            <span className="w-10 text-right tabular-nums">{draft.speed.toFixed(2)}×</span>
                        </div>
                        <div className="mt-3 rounded-lg border border-stone-200 p-2.5 dark:border-stone-800">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs text-stone-500">
                                    {job.voice.media ? (voiceIsCurrent() ? t("ugc.voiceStage.duration", { s: ((job.voice.media.durationMs || 0) / 1000).toFixed(1) }) : t("ugc.voiceStage.stale")) : t("ugc.voiceStage.empty")}
                                </span>
                                <Button size="small" icon={<Mic className="size-3.5" />} loading={job.voice.stage === "running"} disabled={!draft.script.trim() || !draft.voiceId || !models.tts} onClick={guard(() => generateVoice())}>
                                    {job.voice.media ? (voiceIsCurrent() ? t("ugc.voiceStage.again") : t("ugc.voiceStage.update")) : t("ugc.voiceStage.listen")}
                                </Button>
                            </div>
                            {(job.voiceTakes || []).length ? (
                                <div className="mt-2 flex flex-col gap-1.5">
                                    {(job.voiceTakes || []).map((take, index, takes) => {
                                        const selected = take.id === job.voiceTakeId;
                                        return (
                                            <div key={take.id} className={`group flex items-center gap-2 rounded-md border px-1.5 py-1 ${selected ? "border-[var(--brand,#9a6b12)] bg-amber-50/60 dark:bg-amber-950/20" : "border-transparent"}`}>
                                                <button
                                                    type="button"
                                                    onClick={() => selectVoiceTake(take.id)}
                                                    className={`flex size-5 shrink-0 items-center justify-center rounded-full border ${selected ? "border-[var(--brand,#9a6b12)] bg-[var(--brand,#9a6b12)] text-white" : "border-stone-300"}`}
                                                    aria-pressed={selected}
                                                    aria-label={t("ugc.takes.useVoice")}
                                                >
                                                    {selected ? <Check className="size-3" /> : null}
                                                </button>
                                                <span className="w-14 shrink-0 text-[11px] text-stone-500">
                                                    {t("ugc.takes.take", { n: takes.length - index })} · {((take.media.durationMs || 0) / 1000).toFixed(1)} s
                                                </span>
                                                <audio controls src={take.media.url} className="h-8 min-w-0 flex-1" />
                                                <button
                                                    type="button"
                                                    className="flex size-8 shrink-0 items-center justify-center rounded-full text-stone-500 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                                                    onClick={() => deleteVoiceTake(take.id)}
                                                    aria-label={t("ugc.remove")}
                                                    title={t("ugc.remove")}
                                                >
                                                    <Trash2 className="size-3.5" />
                                                </button>
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : null}
                            {job.voice.error === "tooLong" ? <p className="mt-1 text-[11px] text-red-600">{t("ugc.script.tooLong")}</p> : null}
                            {job.voice.stage === "error" && job.voice.error && job.voice.error !== "tooLong" ? <Alert className="!mt-2" type="error" showIcon message={job.voice.error === "interrupted" ? t("ugc.errors.interrupted") : job.voice.error} /> : null}
                        </div>
                    </BriefSection>
                    <BriefSection n={5} id="ugc-style" done title={t("ugc.style.title")} hint={t("ugc.style.hint")}>
                        <div className="grid grid-cols-2 gap-2">
                            {(["selfie", "seated", "demo", "walk"] as const).map((style) => {
                                const active = draft.style === style;
                                return (
                                    <button
                                        key={style}
                                        type="button"
                                        onClick={() => setDraft({ style })}
                                        className={`flex items-start gap-2 rounded-lg border p-2.5 text-left transition ${active ? "border-[var(--brand,#9a6b12)] bg-amber-50 ring-1 ring-[var(--brand,#9a6b12)] dark:bg-amber-950/30" : "border-stone-200 hover:border-stone-400 dark:border-stone-700"}`}
                                    >
                                        <span className="mt-0.5">{styleIcons[style]}</span>
                                        <span className="min-w-0">
                                            <span className="block text-sm font-medium">{t(`ugc.style.${style}`)}</span>
                                            <span className="block text-[11px] leading-4 text-stone-500">{t(`ugc.style.${style}Hint`)}</span>
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                        <div className="mt-3 flex items-center justify-between gap-3">
                            <span className="text-xs text-stone-500">{t("ugc.style.format")}</span>
                            <Segmented
                                value={draft.format}
                                onChange={(value) => setDraft({ format: value as UgcDraft["format"] })}
                                options={[
                                    { value: "9:16", label: t("ugc.style.vertical") },
                                    { value: "1:1", label: "1:1" },
                                    { value: "16:9", label: t("ugc.style.horizontal") },
                                ]}
                            />
                        </div>
                    </BriefSection>
                </div>
                <div id="ugc-studio" className="thin-scrollbar flex flex-col gap-3 lg:min-h-0 lg:overflow-y-auto lg:pr-1">
                    <StudioSection
                        n="6"
                        id="ugc-frames"
                        done={frameDone}
                        title={t("ugc.frames.title")}
                        status={job.keyframes.stage === "running" ? <LoaderCircle className="size-4 animate-spin text-stone-500" /> : null}
                        right={
                            <div className="flex flex-wrap gap-2">
                                <Tooltip title={t("ugc.frames.uploadHint")}>
                                    <Button icon={<Upload className="size-4" />} onClick={() => frameInputRef.current?.click()}>
                                        {t("ugc.frames.upload")}
                                    </Button>
                                </Tooltip>
                                {job.keyframes.stage === "running" ? (
                                    <Button danger icon={<X className="size-4" />} onClick={() => cancelUgc("keyframes")}>
                                        {t("ugc.cancel")}
                                    </Button>
                                ) : (
                                    <Button type="primary" icon={job.keyframes.candidates.length ? <RefreshCw className="size-4" /> : <Sparkles className="size-4" />} disabled={!!personNeeds.length || !models.image} onClick={guard(() => generateKeyframes())}>
                                        {job.keyframes.candidates.length ? t("ugc.frames.more") : t("ugc.frames.generate")}
                                        {cost.keyframes != null ? <span className="ml-1 opacity-80">· {t("ugc.credits", { n: cost.keyframes.toFixed(2) })}</span> : null}
                                    </Button>
                                )}
                            </div>
                        }
                    >
                        <input
                            ref={frameInputRef}
                            type="file"
                            accept="image/*"
                            hidden
                            onChange={(event) => {
                                const file = event.target.files?.[0];
                                event.target.value = "";
                                if (file) uploadKeyframe(file, file.name).catch(() => message.error(t("ugc.errors.photo")));
                            }}
                        />
                        {personNeeds.length ? <p className="mb-2 text-xs text-amber-700 dark:text-amber-400">{personNeeds.join(" · ")}</p> : null}
                        {job.keyframes.error && job.keyframes.stage !== "running" ? <Alert className="!mb-3" type={job.keyframes.candidates.length ? "warning" : "error"} showIcon message={job.keyframes.error === "interrupted" ? t("ugc.errors.interrupted") : job.keyframes.error} /> : null}
                        {job.keyframes.candidates.length || job.keyframes.pending ? (
                            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                                {Array.from({ length: job.keyframes.pending }, (_, index) => (
                                    <div key={`p${index}`} className={`${aspectClass} flex animate-pulse flex-col items-center justify-center gap-2 rounded-lg bg-stone-200 text-xs text-stone-500 dark:bg-stone-800`}>
                                        <LoaderCircle className="size-5 animate-spin" />
                                        {t("ugc.frames.creating")}
                                        <span className="px-2 text-center text-[11px] opacity-80">{t("ugc.frames.creatingHint")}</span>
                                    </div>
                                ))}
                                {job.keyframes.candidates.map((frame) => {
                                    const chosen = frame.id === job.chosenId;
                                    return (
                                        <div key={frame.id} className={`group relative overflow-hidden rounded-lg border-2 transition ${chosen ? "border-[var(--brand,#9a6b12)] shadow-md" : "border-transparent hover:border-stone-300 dark:hover:border-stone-700"}`}>
                                            <button type="button" className={`block w-full ${aspectClass} bg-stone-100 dark:bg-stone-900`} onClick={() => useUgcAvatarStore.getState().setJob({ chosenId: frame.id })} aria-pressed={chosen} aria-label={t("ugc.frames.choose")}>
                                                <img src={frame.url} alt="" className="size-full object-cover" />
                                            </button>
                                            {chosen ? (
                                                <span className="absolute left-2 top-2 flex items-center gap-1 rounded-full bg-[var(--brand,#9a6b12)] px-2 py-0.5 text-[11px] font-medium text-white">
                                                    <Check className="size-3" />
                                                    {t("ugc.frames.chosen")}
                                                </span>
                                            ) : null}
                                            <ThumbActions onZoom={() => setLightbox({ src: frame.url, kind: "image", title: t("ugc.frames.title") })} onRemove={() => removeKeyframe(frame.id)} />
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-stone-300 px-4 py-8 text-center text-sm text-stone-500 dark:border-stone-700">
                                <LayoutGrid className="size-6" />
                                <span className="max-w-md">{t("ugc.frames.empty")}</span>
                            </div>
                        )}
                        {job.keyframes.candidates.length ? <p className="mt-3 text-[11px] leading-4 text-stone-500">{t("ugc.frames.checklist")}</p> : null}
                    </StudioSection>
                    <StudioSection
                        n="7"
                        id="ugc-video"
                        done={videoDone}
                        title={t(talking ? "ugc.talking.stageTitle" : "ugc.video.title")}
                        status={
                            anyRunning ? (
                                <span className="flex items-center gap-1 text-xs text-stone-500">
                                    <LoaderCircle className="size-3.5 animate-spin" />
                                    {t("ugc.takes.running", { n: runningTakes })}
                                </span>
                            ) : null
                        }
                        right={
                            <Tooltip title={videoTakes.length ? t("ugc.takes.newHint") : ""}>
                                <Button type="primary" size="large" icon={<Clapperboard className="size-4" />} disabled={!!videoNeeds.length || !!missing.length} onClick={guard(generateVideo)}>
                                    {videoTakes.length ? t("ugc.takes.newVideo") : talking && !draft.refClip ? t("ugc.talking.generateFromFrame") : t("ugc.video.generate")}
                                    {cost.video != null ? <span className="ml-1 opacity-80">· {t("ugc.credits", { n: cost.video.toFixed(1) })}</span> : null}
                                </Button>
                            </Tooltip>
                        }
                    >
                        {videoNeeds.length ? (
                            <ul className="mb-3 space-y-0.5 text-xs text-stone-500">
                                {videoNeeds.map((need) => (
                                    <li key={need}>• {need}</li>
                                ))}
                            </ul>
                        ) : null}
                        {talking ? <TalkingClip /> : null}
                        <div className="grid gap-4 md:grid-cols-[minmax(0,320px)_1fr]">
                            <div className={`relative overflow-hidden rounded-lg bg-stone-200 dark:bg-stone-800 ${currentTake || chosenFrame ? aspectClass : "h-40"} ${draft.format === "9:16" ? "max-h-[70vh]" : ""}`}>
                                {currentTake?.media ? (
                                    <CanvasVideoPlayer key={currentTake.media.url} src={currentTake.media.url} className="!rounded-lg" onExpand={() => setLightbox({ src: currentTake.media!.url, kind: "video", title: ugcProjectTitle({ draft }, t("ugc.title")) })} />
                                ) : currentTake ? (
                                    <>
                                        {currentTake.frameUrl ? <img src={currentTake.frameUrl} alt="" className="size-full object-cover opacity-60" /> : null}
                                        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/30 p-4 text-center text-white">
                                            {currentRunning ? (
                                                <>
                                                    <LoaderCircle className="size-7 animate-spin" />
                                                    <span className="text-sm font-medium">{t("ugc.video.making")}</span>
                                                    <span className="text-xs tabular-nums opacity-90">{t("ugc.video.elapsed", { m: Math.floor(elapsed / 60), s: String(elapsed % 60).padStart(2, "0") })}</span>
                                                    <Button size="small" danger ghost onClick={() => cancelVideoTake(currentTake.id)}>
                                                        {t("ugc.cancel")}
                                                    </Button>
                                                </>
                                            ) : (
                                                <span className="text-sm">{t("ugc.video.failed")}</span>
                                            )}
                                        </div>
                                    </>
                                ) : chosenFrame ? (
                                    <img src={chosenFrame.url} alt="" className="size-full object-cover" />
                                ) : (
                                    <div className="flex size-full items-center justify-center p-4 text-center text-xs text-stone-500">{t("ugc.video.noFrame")}</div>
                                )}
                            </div>
                            <div className="flex min-w-0 flex-col gap-3 text-sm">
                                {currentTake?.stage === "error" && currentTake.error ? (
                                    <Alert
                                        type="error"
                                        showIcon
                                        message={t("ugc.video.failed")}
                                        description={currentTake.error === "interrupted" ? t("ugc.errors.interrupted") : currentTake.error}
                                        action={
                                            currentTake.talking ? (
                                                <Button size="small" onClick={guard(() => generateTalkingVideo({ repeatOf: currentTake.id }))}>
                                                    {t("ugc.talking.repeat")}
                                                </Button>
                                            ) : undefined
                                        }
                                    />
                                ) : null}
                                {currentTake?.media ? (
                                    <>
                                        <div className="flex flex-wrap gap-2">
                                            <UgcExportCanvas job={job} />
                                            <Button icon={<Download className="size-4" />} href={currentTake.media.url} download={`${ugcProjectTitle({ draft }, t("ugc.title")).replace(/[\\/:*?"<>|]+/g, "-")}.mp4`}>
                                                {t("ugc.video.download")}
                                            </Button>
                                            <Button icon={<ZoomIn className="size-4" />} onClick={() => setLightbox({ src: currentTake.media!.url, kind: "video", title: ugcProjectTitle({ draft }, t("ugc.title")) })}>
                                                {t("ugc.zoom")}
                                            </Button>
                                        </div>
                                        {currentTake.talking ? (
                                            <div className="flex flex-col gap-2 rounded-lg border border-stone-200 p-3 text-xs dark:border-stone-800">
                                                <div className="text-stone-500">{t("ugc.talking.takeInfo", { resolution: currentTake.resolution || "480p", seconds: currentTake.durationSeconds || "?" })}</div>
                                                <div className="flex flex-wrap gap-2">
                                                    {currentTake.resolution !== "1080p" ? (
                                                        <Tooltip title={t("ugc.talking.deliverHint")}>
                                                            <Button type="primary" icon={<Sparkles className="size-4" />} onClick={guard(() => generateTalkingVideo({ deliverFrom: currentTake.id }))}>
                                                                {t("ugc.talking.deliver")}
                                                                {cost.final != null ? <span className="ml-1 opacity-80">· {t("ugc.credits", { n: cost.final.toFixed(1) })}</span> : null}
                                                            </Button>
                                                        </Tooltip>
                                                    ) : null}
                                                    <Tooltip title={t("ugc.talking.repeatHint")}>
                                                        <Button icon={<RefreshCw className="size-4" />} onClick={guard(() => generateTalkingVideo({ repeatOf: currentTake.id }))}>
                                                            {t("ugc.talking.repeat")}
                                                        </Button>
                                                    </Tooltip>
                                                </div>
                                            </div>
                                        ) : null}
                                        {(job.exports || []).length ? (
                                            <p className="text-[11px] text-stone-500">
                                                {t("ugc.export.lastIn")}{" "}
                                                {(job.exports || []).slice(0, 3).map((item, index) => (
                                                    <span key={item.canvasId}>
                                                        {index ? ", " : ""}
                                                        <button type="button" className="underline" onClick={() => navigate(`/canvas/${item.canvasId}`)}>
                                                            {item.title}
                                                        </button>
                                                    </span>
                                                ))}
                                            </p>
                                        ) : null}
                                        {currentTake.beats?.length ? (
                                            <p className="text-[11px] leading-4 text-stone-500" title={t("ugc.video.beatsHint")}>
                                                {t("ugc.video.beatsLabel")} {currentTake.beats.map((beat) => t(`ugc.video.beats.${beat}`, { defaultValue: beat })).join(" · ")}
                                            </p>
                                        ) : null}
                                        <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 text-xs leading-5 text-stone-600 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300">
                                            <div className="mb-1 font-medium text-stone-800 dark:text-stone-100">{t("ugc.video.reviewTitle")}</div>
                                            <ul className="list-disc space-y-0.5 pl-4">
                                                <li>{t("ugc.video.review1")}</li>
                                                <li>{t("ugc.video.review2")}</li>
                                                <li>{t("ugc.video.review3")}</li>
                                                <li>{t("ugc.video.review4")}</li>
                                            </ul>
                                        </div>
                                    </>
                                ) : currentTake ? (
                                    currentRunning ? (
                                        <p className="text-xs leading-5 text-stone-500">{t("ugc.video.runningNote")}</p>
                                    ) : null
                                ) : talking ? (
                                    <p className="text-xs leading-5 text-stone-500">{draft.refClip ? t("ugc.talking.howItWorks", { seconds: cost.seconds }) : t("ugc.talking.howItWorksNoClip", { seconds: cost.seconds })}</p>
                                ) : (
                                    <>
                                        <p className="text-xs leading-5 text-stone-500">{t("ugc.video.howItWorks", { model: models.video ? modelOptionName(models.video) : "wan2.7", seconds: cost.seconds })}</p>
                                        <p className="text-xs leading-5 text-stone-500">{t("ugc.video.naturalHint")}</p>
                                    </>
                                )}
                            </div>
                        </div>
                        {videoTakes.length ? (
                            <div className="mt-4">
                                <div className="mb-2 text-xs font-medium text-stone-500">{t("ugc.takes.title", { n: videoTakes.length })}</div>
                                <div className="thin-scrollbar flex gap-2 overflow-x-auto pb-1">
                                    {videoTakes.map((take, index) => {
                                        const selected = take.id === job.videoTakeId;
                                        return (
                                            <div key={take.id} className={`group relative w-24 shrink-0 overflow-hidden rounded-lg border-2 ${selected ? "border-[var(--brand,#9a6b12)]" : "border-transparent hover:border-stone-300 dark:hover:border-stone-700"}`}>
                                                <button type="button" className={`block w-full ${aspectClass} bg-stone-200 dark:bg-stone-800`} onClick={() => selectVideoTake(take.id)} aria-pressed={selected} aria-label={t("ugc.takes.take", { n: videoTakes.length - index })}>
                                                    {take.frameUrl ? <img src={take.frameUrl} alt="" className={`size-full object-cover ${take.stage === "running" ? "opacity-50" : ""}`} /> : null}
                                                </button>
                                                <span className="pointer-events-none absolute bottom-1 right-1 rounded bg-black/70 px-1 text-[10px] text-white">{t("ugc.takes.take", { n: videoTakes.length - index })}</span>
                                                {take.talking && take.resolution ? (
                                                    <span className={`pointer-events-none absolute bottom-1 left-1 rounded px-1 text-[10px] font-semibold ${take.resolution === "1080p" ? "bg-emerald-600 text-white" : "bg-black/60 text-white"}`}>{take.resolution}</span>
                                                ) : null}
                                                {take.stage === "running" ? <LoaderCircle className="pointer-events-none absolute left-1/2 top-1/2 size-5 -translate-x-1/2 -translate-y-1/2 animate-spin text-white" /> : null}
                                                {take.stage === "error" ? <X className="pointer-events-none absolute left-1/2 top-1/2 size-5 -translate-x-1/2 -translate-y-1/2 text-red-500" /> : null}
                                                <ThumbActions small className="!right-1 !top-1" onRemove={() => deleteVideoTake(take.id)} />
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        ) : null}
                    </StudioSection>
                </div>
            </main>
            <MediaLightbox open={!!lightbox} src={lightbox?.src} kind={lightbox?.kind || "image"} title={lightbox?.title} onClose={() => setLightbox(null)} />
        </div>
    );
}
