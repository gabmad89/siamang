// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button, Drawer, Dropdown, Input, Popconfirm, Progress, Select, Tooltip } from "antd";
import { AlertTriangle, Check, ChevronDown, ChevronRight, Clapperboard, Clock, Coins, ExternalLink, Film, FolderOpen, Image as ImageIcon, Link2, ListChecks, Loader2, Maximize2, Minimize2, PanelRightClose, Plus, RefreshCw, Send, Settings2, Sparkles, Square, Trash2, Type, Video, Wand2, X } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";

import { assembleAnyway, failedShotsRequest, readShotProgress, regenerateShotRequest, regenerateShotsRequest, useAutoAssembly } from "@/lib/director/auto-assembly";
import { describeQc, describeQcIssues, qcGrade } from "@/lib/director/continuity-check";
import { runDirectorTurn } from "@/lib/director/llm";
import { CanvasResourceMentionTextarea } from "@/components/canvas/canvas-resource-mention-textarea";
import { buildCanvasResourceReferences, type CanvasResourceReference } from "@/lib/canvas/canvas-resource-references";
import { expandDirectorMentions } from "@/lib/director/mentions";
import { TIMELINE_PATH, timelinePathFor } from "@/lib/timeline-inbox";
import { humanizeProviderError } from "@/lib/models/error-humanizer";
import { CREDIT_USD, formatCredits, formatUsd } from "@/lib/models/pricing";
import { cn } from "@/lib/utils";
import { useCanvasStore } from "@/stores/canvas/use-canvas-store";
import { modelOptionName, selectableModelsByCapability, useConfigStore } from "@/stores/use-config-store";
import { DEFAULT_DIRECTOR_PROMPT, type DirectorMessage, type DirectorProject, type ShotQc, useDirectorStore } from "@/stores/use-director-store";
import { useGenerationStatsStore } from "@/stores/use-generation-stats-store";
import { CanvasNodeType, type CanvasNodeData } from "@/types/canvas";

const DOCK_BREAKPOINT = 900;

/** Lightweight markdown rendering: **bold**, `code`, lists and line breaks. */
function RichText({ text }: { text: string }) {
    const lines = text.split("\n");
    return (
        <>
            {lines.map((line, index) => {
                const isList = /^\s*([-*•]|\d+[.)])\s+/.test(line);
                const clean = isList ? line.replace(/^\s*([-*•]|\d+[.)])\s+/, "") : line;
                const parts = clean.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) => {
                    if (part.startsWith("**") && part.endsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
                    if (part.startsWith("`") && part.endsWith("`")) return <code key={i} className="rounded bg-black/10 px-1 text-[0.85em] dark:bg-white/10">{part.slice(1, -1)}</code>;
                    return <span key={i}>{part}</span>;
                });
                return (
                    <div key={index} className={cn(isList && "flex gap-1.5 pl-1")}>
                        {isList ? <span className="opacity-60">•</span> : null}
                        <span className="min-w-0">{parts}</span>
                    </div>
                );
            })}
        </>
    );
}

const TOOL_ICON: Record<string, typeof Film> = {
    canvas_get_state: ListChecks,
    canvas_wait: Clock,
    canvas_add_text_node: Type,
    canvas_add_image_node: ImageIcon,
    canvas_add_video_node: Video,
    canvas_update_node: Wand2,
    canvas_connect_nodes: Link2,
    canvas_generate: Sparkles,
    canvas_delete_nodes: Trash2,
    project_set_plan: Clapperboard,
    timeline_list_projects: Film,
    timeline_create_project: Film,
    timeline_open_project: Film,
    timeline_send_nodes: Film,
    timeline_open: ExternalLink,
    timeline_get_state: Film,
    timeline_edit: Wand2,
    timeline_commands: ListChecks,
    timeline_run: Wand2,
    timeline_clip_detail: Film,
    timeline_delete_projects: Trash2,
    timeline_review_frames: ListChecks,
};

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** Human text for a tool call (without function names). */
function humanizeTool(message: DirectorMessage, t: Translate) {
    const name = message.tool?.name || "";
    let args: Record<string, unknown> = {};
    try {
        args = message.tool?.args ? (JSON.parse(message.tool.args) as Record<string, unknown>) : {};
    } catch {
        args = {};
    }
    const title = typeof args.title === "string" ? args.title : typeof args.name === "string" ? args.name : typeof args.prompt === "string" ? args.prompt.slice(0, 60) : "";
    const count = Array.isArray(args.nodeIds) ? args.nodeIds.length : Array.isArray(args.shotNodeIds) ? args.shotNodeIds.length : 0;
    const key = `director.tools.${name}`;
    const label = t(key, { title, count, defaultValue: name });
    return { label, title };
}

/** Group of consecutive tool calls, shown as a list of human actions. */
function ToolGroup({ items, t }: { items: DirectorMessage[]; t: Translate }) {
    const [open, setOpen] = useState(false);
    const [details, setDetails] = useState<string | null>(null);
    const failed = items.filter((m) => m.tool?.ok === false).length;
    const pending = items.filter((m) => m.tool?.ok !== false && !m.content).length;
    const summary = items.length === 1 ? humanizeTool(items[0], t).label : t("director.actions", { count: items.length });
    return (
        <div className={cn("max-w-[94%] rounded-lg border text-[12px]", failed ? "border-red-400/40 bg-red-500/5" : "border-border bg-muted/40")}>
            <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left" aria-expanded={open}>
                {open ? <ChevronDown className="size-3.5 shrink-0 opacity-60" /> : <ChevronRight className="size-3.5 shrink-0 opacity-60" />}
                {pending ? <Loader2 className="size-3.5 shrink-0 animate-spin text-amber-500" /> : failed ? <AlertTriangle className="size-3.5 shrink-0 text-red-500" /> : <Check className="size-3.5 shrink-0 text-emerald-500" />}
                <span className="min-w-0 flex-1 truncate">{summary}</span>
                {failed ? <span className="shrink-0 text-red-500">{t("director.failedCount", { count: failed })}</span> : null}
            </button>
            {open ? (
                <ul className="space-y-0.5 border-t border-border/60 px-2 py-1.5">
                    {items.map((m) => {
                        const Icon = TOOL_ICON[m.tool?.name || ""] || Wand2;
                        const ok = m.tool?.ok !== false;
                        const running = ok && !m.content;
                        const { label } = humanizeTool(m, t);
                        return (
                            <li key={m.id}>
                                <button type="button" onClick={() => setDetails(details === m.id ? null : m.id)} className={cn("flex w-full items-start gap-2 rounded px-1 py-0.5 text-left hover:bg-black/5 dark:hover:bg-white/5", !ok && "text-red-500")}>
                                    <Icon className="mt-0.5 size-3.5 shrink-0 opacity-70" aria-hidden="true" />
                                    <span className="min-w-0 flex-1">
                                        <span className="block">{label}</span>
                                        <span className="block text-[10px] opacity-60">{running ? t("director.running") : ok ? t("director.toolOk") : t("director.toolFailed")}</span>
                                        {details === m.id ? (
                                            <span className="mt-1 block whitespace-pre-wrap break-all font-mono text-[10px] opacity-70">
                                                {m.tool?.name}
                                                {m.tool?.args && m.tool.args !== "{}" ? `\n→ ${m.tool.args}` : ""}
                                                {m.content ? `\n${m.content}` : ""}
                                            </span>
                                        ) : null}
                                    </span>
                                </button>
                            </li>
                        );
                    })}
                </ul>
            ) : null}
        </div>
    );
}

function ErrorCard({ message, t, onRetry, onSettings }: { message: DirectorMessage; t: Translate; onRetry?: () => void; onSettings: () => void }) {
    const quota = /quota|balance|saldo|api key|clave|401|403|unauthorized|insufficient/i.test(message.content);
    // Provider errors translated into cause + action (as in the nodes); the original text stays collapsed
    const human = humanizeProviderError(message.content);
    const [showRaw, setShowRaw] = useState(false);
    return (
        <div className="max-w-[94%] rounded-xl border border-red-400/40 bg-red-500/5 px-3 py-2 text-sm" role="alert">
            <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-500" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                    <p className="font-medium text-red-600 dark:text-red-400">{human ? t(`models.errors.${human.code}.title`, human.params) : t("director.errorTitle")}</p>
                    {human ? (
                        <>
                            <p className="mt-0.5 break-words text-xs text-muted-foreground">{t(`models.errors.${human.code}.hint`, human.params)}</p>
                            <button type="button" className="mt-1 cursor-pointer text-[11px] underline opacity-70 hover:opacity-100" onClick={() => setShowRaw((v) => !v)}>
                                {showRaw ? t("models.errors.hideRaw") : t("models.errors.showRaw")}
                            </button>
                            {showRaw ? <p className="mt-1 break-words font-mono text-[11px] text-muted-foreground">{message.content}</p> : null}
                        </>
                    ) : (
                        <p className="mt-0.5 break-words text-xs text-muted-foreground">{message.content}</p>
                    )}
                    <div className="mt-2 flex flex-wrap gap-2">
                        {onRetry ? (
                            <Button size="small" icon={<RefreshCw className="size-3.5" />} onClick={onRetry}>
                                {t("director.retry")}
                            </Button>
                        ) : null}
                        {quota ? (
                            <Button size="small" type="link" className="!px-1" icon={<Settings2 className="size-3.5" />} onClick={onSettings}>
                                {t("director.openSettings")}
                            </Button>
                        ) : null}
                    </div>
                </div>
            </div>
        </div>
    );
}

const SHOT_RING: Record<string, string> = { success: "ring-emerald-500", loading: "ring-amber-500 animate-pulse", error: "ring-red-500", idle: "ring-border" };

/**
 * Floating button height: in narrow windows the canvas toolbar takes two rows and the full width, and the
 * button ended up covered. `[data-canvas-dock]` is measured and, if any row reaches the right edge, the button is placed above.
 */
function useFabBottom(active: boolean) {
    const [bottom, setBottom] = useState(16);
    useEffect(() => {
        if (!active) return;
        const measure = () => {
            const dock = document.querySelector("[data-canvas-dock]");
            if (!dock) {
                setBottom(16);
                return;
            }
            const rows = Array.from(dock.children)
                .map((child) => child.getBoundingClientRect())
                .filter((rect) => rect.width && rect.right > window.innerWidth - 176);
            if (!rows.length) {
                setBottom(16);
                return;
            }
            const top = Math.min(...rows.map((rect) => rect.top));
            setBottom(Math.round(window.innerHeight - top + 12));
        };
        measure();
        const observer = new ResizeObserver(measure);
        const dock = document.querySelector("[data-canvas-dock]");
        if (dock) observer.observe(dock);
        window.addEventListener("resize", measure);
        const timer = window.setInterval(measure, 1500);
        return () => {
            observer.disconnect();
            window.removeEventListener("resize", measure);
            window.clearInterval(timer);
        };
    }, [active]);
    return bottom;
}

/** Accumulated project cost: canvas generations + Director calls (estimate using the Media Gateway price table). */
function CostLine({ canvasId, projectId }: { canvasId: string; projectId: string }) {
    const { t } = useTranslation();
    const canvasSpend = useGenerationStatsStore((s) => s.spent[canvasId]);
    const directorSpend = useGenerationStatsStore((s) => s.spent[projectId]);
    const generationCredits = canvasSpend?.credits || 0;
    const directorCredits = directorSpend?.llmCredits || 0;
    const total = generationCredits + directorCredits;
    if (!canvasSpend?.count && !directorSpend?.llmCalls) return null;
    const detail = [
        t("director.cost.generations", { count: canvasSpend?.count || 0, credits: formatCredits(generationCredits) }),
        t("director.cost.director", { count: directorSpend?.llmCalls || 0, credits: formatCredits(directorCredits), tokens: Math.round(((directorSpend?.inputTokens || 0) + (directorSpend?.outputTokens || 0)) / 1000) }),
    ].join(" · ");
    return (
        <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-muted-foreground" title={`${detail}\n${t("director.cost.disclaimer")}`}>
            <Coins className="size-3 shrink-0" />
            <span className="truncate">{t("director.cost.total", { credits: formatCredits(total), usd: formatUsd(total * CREDIT_USD) })}</span>
        </div>
    );
}

/** System messages with tone: colored card with icon, first line in bold and detail below. */
const TONE_STYLE: Record<NonNullable<DirectorMessage["tone"]>, string> = {
    info: "border-sky-500/30 bg-sky-500/5 text-sky-700 dark:text-sky-300",
    success: "border-emerald-500/30 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300",
    warning: "border-orange-500/30 bg-orange-500/5 text-orange-700 dark:text-orange-300",
    error: "border-red-500/30 bg-red-500/5 text-red-700 dark:text-red-300",
};
/** Continuity review traffic light: red 0–4 · orange 5–6 · green 7–10 */
const GRADE_RING = { fail: "ring-red-500", weak: "ring-orange-400", good: "ring-emerald-500" };
const GRADE_BADGE = { fail: "bg-red-600", weak: "bg-orange-500", good: "bg-emerald-600" };

/**
 * Project shot strip (mini-storyboard) with status; click to focus the node on the canvas. With a current
 * continuity review (same contentKey as the current content) the ring and badge follow the traffic light; each shot with
 * a note carries ↻ (regenerate with the Director) and a checkbox to select several (“Regenerar elegidos”).
 */
function ShotStrip({ nodes, order, qc, onFocus, onRegenerate, onRegenerateMany, t }: { nodes: CanvasNodeData[]; order: string[]; qc?: Record<string, ShotQc>; onFocus: (id: string) => void; onRegenerate?: (node: CanvasNodeData) => void; onRegenerateMany?: (nodes: CanvasNodeData[]) => void; t: Translate }) {
    const [picked, setPicked] = useState<string[]>([]);
    const shots = order.map((id) => nodes.find((n) => n.id === id)).filter((n): n is CanvasNodeData => Boolean(n));
    if (!shots.length) return null;
    const hasCurrentQc = (node: CanvasNodeData) => {
        const result = qc?.[node.id];
        return Boolean(result && node.metadata?.status !== "loading" && result.contentKey === (node.metadata?.storageKey || node.metadata?.content));
    };
    const graded = shots.filter(hasCurrentQc);
    const pickedShots = graded.filter((node) => picked.includes(node.id));
    const togglePick = (id: string) => setPicked((list) => (list.includes(id) ? list.filter((v) => v !== id) : [...list, id]));
    return (
        <>
            <div className="mt-2 flex gap-2.5 overflow-x-auto px-1 pb-1.5 pt-1.5" role="list" aria-label={t("director.shots")}>
                {shots.map((node, index) => {
                    const status = node.metadata?.status || "idle";
                    const content = node.metadata?.content;
                    const result = qc?.[node.id];
                    const grade = hasCurrentQc(node) && result ? qcGrade(result) : null;
                    // “3→8”: the note changed after regenerating
                    const changed = grade && result && result.previousScore !== undefined && result.previousScore !== grade.score;
                    const number = String(index + 1).padStart(2, "0");
                    const title = `${number} · ${node.title} · ${grade && result ? `${t(`director.qc.grade.${grade.level}`)} ${changed ? `${result.previousScore} → ` : ""}${grade.score}/10${(result.version || 1) > 1 ? ` · v${result.version}` : ""} — ${describeQc(result)}` : t(status === "loading" && result ? "director.qc.regrading" : `canvas.sidePanel.status.${status === "idle" ? "loading" : status}`)}`;
                    const isPicked = picked.includes(node.id);
                    return (
                        <div key={node.id} role="listitem" className="group/shot relative shrink-0">
                            <button
                                type="button"
                                onClick={() => onFocus(node.id)}
                                title={title}
                                aria-label={title}
                                className={cn("relative h-[68px] w-12 overflow-hidden rounded-md bg-black/10 ring-2 transition hover:scale-105 dark:bg-white/10", grade ? GRADE_RING[grade.level] : SHOT_RING[status] || SHOT_RING.idle, isPicked && "outline outline-2 outline-offset-2 outline-[var(--brand)]")}
                            >
                                {content ? (
                                    node.type === CanvasNodeType.Video ? (
                                        <video
                                            src={content}
                                            muted
                                            playsInline
                                            preload="metadata"
                                            className="size-full object-cover"
                                            onLoadedMetadata={(e) => {
                                                e.currentTarget.currentTime = 0.1;
                                            }}
                                        />
                                    ) : (
                                        <img src={content} alt="" className="size-full object-cover" />
                                    )
                                ) : null}
                                <span className="absolute bottom-0 left-0 rounded-tr bg-black/70 px-1 text-[9px] font-semibold text-white">{number}</span>
                                {grade ? (
                                    <span className={cn("absolute right-0 top-0 rounded-bl px-1 text-[9px] font-semibold text-white", GRADE_BADGE[grade.level])}>
                                        {changed ? <span className="opacity-70">{result?.previousScore}→</span> : null}
                                        {grade.score}
                                    </span>
                                ) : null}
                                {status === "loading" ? (
                                    <span className="absolute inset-0 flex items-center justify-center bg-black/35">
                                        <Loader2 className="size-4 animate-spin text-white" aria-hidden="true" />
                                    </span>
                                ) : null}
                            </button>
                            {grade && onRegenerateMany ? (
                                <label className="absolute -left-1 -top-1 flex size-4 cursor-pointer items-center justify-center rounded bg-background/90 shadow ring-1 ring-border" title={t("director.qc.pick")}>
                                    <input type="checkbox" className="size-3 accent-[var(--brand)]" checked={isPicked} onChange={() => togglePick(node.id)} aria-label={`${t("director.qc.pick")} ${number}`} />
                                </label>
                            ) : null}
                            {grade && result && onRegenerate ? (
                                <Tooltip title={`${t("director.qc.regenerateShot")}: ${describeQcIssues(result)}`}>
                                    <button type="button" onClick={() => onRegenerate(node)} aria-label={t("director.qc.regenerateShot")} className={cn("absolute -bottom-1.5 -right-1.5 flex size-6 items-center justify-center rounded-full text-white shadow ring-2 ring-background transition hover:scale-110", GRADE_BADGE[grade.level])}>
                                        <RefreshCw className="size-3" />
                                    </button>
                                </Tooltip>
                            ) : null}
                        </div>
                    );
                })}
            </div>
            {graded.length ? (
                <div className="mt-1 flex flex-col gap-1.5">
                    <p className="text-[10px] leading-snug text-muted-foreground">{t("director.qc.legend")}</p>
                    {onRegenerateMany ? (
                        <span className="flex flex-wrap items-center gap-1">
                            <Button
                                size="small"
                                type="primary"
                                disabled={!pickedShots.length}
                                icon={<RefreshCw className="size-3" />}
                                onClick={() => {
                                    onRegenerateMany(pickedShots);
                                    setPicked([]);
                                }}
                            >
                                {t("director.qc.regeneratePicked", { count: pickedShots.length })}
                            </Button>
                            {/* “Mark reds and oranges” (toggle) */}
                            <Button size="small" type="text" className="!px-1 text-[11px]" onClick={() => setPicked(pickedShots.length === graded.filter((node) => qcGrade(qc![node.id]).level !== "good").length && pickedShots.length ? [] : graded.filter((node) => qcGrade(qc![node.id]).level !== "good").map((node) => node.id))}>
                                {t("director.qc.pickImprovable")}
                            </Button>
                        </span>
                    ) : null}
                </div>
            ) : null}
        </>
    );
}

const STATUS_STYLE: Record<DirectorProject["status"], string> = {
    planning: "bg-muted text-muted-foreground",
    generating: "bg-amber-500/15 text-amber-600 dark:text-amber-300",
    review: "bg-violet-500/15 text-violet-600 dark:text-violet-300",
    assembling: "bg-sky-500/15 text-sky-600 dark:text-sky-300",
    done: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300",
    error: "bg-red-500/15 text-red-500",
};

function useViewportWidth() {
    const [width, setWidth] = useState(() => (typeof window === "undefined" ? 1200 : window.innerWidth));
    useEffect(() => {
        const onResize = () => setWidth(window.innerWidth);
        window.addEventListener("resize", onResize);
        return () => window.removeEventListener("resize", onResize);
    }, []);
    return width;
}

/** Floating button + “Director” panel (docked on the right on large screens, drawer on small ones). */
export function DirectorPanel() {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { pathname } = useLocation();
    const open = useDirectorStore((s) => s.open);
    const setOpen = useDirectorStore((s) => s.setOpen);
    const panelWidth = useDirectorStore((s) => s.panelWidth);
    const setPanelWidth = useDirectorStore((s) => s.setPanelWidth);
    const model = useDirectorStore((s) => s.model);
    const setModel = useDirectorStore((s) => s.setModel);
    const systemPrompt = useDirectorStore((s) => s.systemPrompt);
    const setSystemPrompt = useDirectorStore((s) => s.setSystemPrompt);
    const projects = useDirectorStore((s) => s.projects);
    const currentProjectId = useDirectorStore((s) => s.currentProjectId);
    const selectProject = useDirectorStore((s) => s.selectProject);
    const createProject = useDirectorStore((s) => s.createProject);
    const deleteProject = useDirectorStore((s) => s.deleteProject);
    const busy = useDirectorStore((s) => s.busy);
    const setBusy = useDirectorStore((s) => s.setBusy);
    const pushMessage = useDirectorStore((s) => s.pushMessage);
    const canvasApi = useDirectorStore((s) => s.canvasApi);
    const config = useConfigStore((s) => s.config);
    const openConfigDialog = useConfigStore((s) => s.openConfigDialog);
    const createCanvas = useCanvasStore((s) => s.createProject);
    const canvases = useCanvasStore((s) => s.projects);
    const canvasesHydrated = useCanvasStore((s) => s.hydrated);
    const [draft, setDraft] = useState("");
    // “Image n / Video n / Audio n” mentions of the open canvas (recalculated while typing: the canvas changes while the Director works)
    const mentionReferences = useMemo(() => {
        const api = useDirectorStore.getState().canvasApi;
        if (!api) return [] as CanvasResourceReference[];
        try {
            return buildCanvasResourceReferences(api.getSnapshot().nodes);
        } catch {
            return [] as CanvasResourceReference[];
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [draft, canvasApi]);
    const [showSettings, setShowSettings] = useState(false);
    const [confirmDelete, setConfirmDelete] = useState(false);
    // Text box: grows with the content up to 40% of the window (75% when expanded) for long briefs
    const [inputExpanded, setInputExpanded] = useState(false);
    const inputMaxHeight = Math.max(160, Math.round((typeof window === "undefined" ? 800 : window.innerHeight) * (inputExpanded ? 0.75 : 0.4)));
    const [progress, setProgress] = useState<ReturnType<typeof readShotProgress>>(null);
    const [shotNodes, setShotNodes] = useState<CanvasNodeData[]>([]);
    const abortRef = useRef<AbortController | null>(null);
    const listRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<{ focus: () => void } | null>(null);
    const stickToBottomRef = useRef(true);
    const viewportWidth = useViewportWidth();
    const docked = viewportWidth >= DOCK_BREAKPOINT;

    const project = projects.find((p) => p.id === currentProjectId) || null;
    const messages = project?.messages || [];
    const canvasMatches = Boolean(project && canvasApi && canvasApi.canvasId === project.canvasId);
    const textModels = useMemo(() => selectableModelsByCapability(config, "text").map((value) => ({ value, label: modelOptionName(value) })), [config]);

    useAutoAssembly();

    // The Timeline editor (same-origin iframe) opens or toggles the Director via postMessage
    useEffect(() => {
        const onMessage = (event: MessageEvent) => {
            if (event.origin !== window.location.origin || !event.data || event.data.type !== "utopia:director") return;
            if (event.data.action === "toggle") setOpen(!useDirectorStore.getState().open);
            else if (event.data.action === "open") setOpen(true);
        };
        window.addEventListener("message", onMessage);
        return () => window.removeEventListener("message", onMessage);
    }, [setOpen]);

    // navigation requested by the tools (e.g. open the Timeline)
    useEffect(() => {
        const onNavigate = (event: Event) => navigate((event as CustomEvent<string>).detail);
        window.addEventListener("utopia:navigate", onNavigate);
        return () => window.removeEventListener("utopia:navigate", onNavigate);
    }, [navigate]);

    useEffect(() => {
        if (!model && textModels.length) {
            const preferred = textModels.find((m) => /gpt-6-astra/.test(m.label)) || textModels.find((m) => /claude-opus-5|claude-sonnet-5|gpt-5\.5/.test(m.label)) || textModels[0];
            setModel(preferred.value);
        }
    }, [model, setModel, textModels]);

    // automatic scroll only if the user is at the end of the conversation
    useEffect(() => {
        const el = listRef.current;
        if (!el) return;
        if (stickToBottomRef.current) el.scrollTo({ top: el.scrollHeight });
    }, [messages, open, busy]);
    const onListScroll = () => {
        const el = listRef.current;
        if (!el) return;
        stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
    };

    // focus on the text box on open
    useEffect(() => {
        if (open) window.setTimeout(() => inputRef.current?.focus(), 120);
    }, [open]);

    // shot progress and thumbnails (refreshed while the panel is open)
    useEffect(() => {
        if (!open) return;
        const tick = () => {
            setProgress(readShotProgress());
            const api = useDirectorStore.getState().canvasApi;
            const current = useDirectorStore.getState().projects.find((p) => p.id === useDirectorStore.getState().currentProjectId);
            setShotNodes(api && current && api.canvasId === current.canvasId && current.shotOrder.length ? api.getSnapshot().nodes.filter((n) => current.shotOrder.includes(n.id)) : []);
        };
        tick();
        const timer = window.setInterval(tick, 2000);
        return () => window.clearInterval(timer);
    }, [open, project?.status, project?.shotOrder, canvasApi]);

    // If the active project points to a deleted canvas, forget it
    useEffect(() => {
        if (canvasesHydrated && project && !canvases.some((c) => c.id === project.canvasId)) selectProject(null);
    }, [canvases, canvasesHydrated, project, selectProject]);

    const startNewProject = () => {
        const canvasId = createCanvas(t("director.untitledProject"));
        createProject({ canvasId });
        navigate(`/canvas/${canvasId}`);
    };

    const openProjectCanvas = (p: DirectorProject) => {
        selectProject(p.id);
        navigate(`/canvas/${p.canvasId}`);
    };

    const send = useCallback(
        async (textOverride?: string) => {
            const rawText = (textOverride ?? draft).trim();
            const state = useDirectorStore.getState();
            if (!rawText || state.busy) return;
            const text = textOverride ? rawText : expandDirectorMentions(rawText, mentionReferences);
            const current = state.projects.find((p) => p.id === state.currentProjectId) || null;
            if (!current) {
                // first message with no project: create canvas + project and wait for the canvas to register
                const canvasId = createCanvas(t("director.untitledProject"));
                createProject({ canvasId });
                navigate(`/canvas/${canvasId}`);
                const t0 = Date.now();
                while (useDirectorStore.getState().canvasApi?.canvasId !== canvasId && Date.now() - t0 < 6000) await new Promise((r) => setTimeout(r, 100));
            } else if (state.canvasApi?.canvasId !== current.canvasId && !pathname.startsWith(TIMELINE_PATH)) {
                // From the Timeline it doesn't jump to the canvas: if a tool needs it, it opens then (runDirectorTool)
                navigate(`/canvas/${current.canvasId}`);
                const t0 = Date.now();
                while (useDirectorStore.getState().canvasApi?.canvasId !== current.canvasId && Date.now() - t0 < 6000) await new Promise((r) => setTimeout(r, 100));
            }
            setDraft("");
            stickToBottomRef.current = true;
            setBusy(true);
            const controller = new AbortController();
            abortRef.current = controller;
            try {
                await runDirectorTurn(text, controller.signal);
            } catch (error) {
                if (controller.signal.aborted) pushMessage({ id: `sys-${Date.now()}`, role: "system", content: t("director.stopped"), createdAt: Date.now() });
                else pushMessage({ id: `err-${Date.now()}`, role: "assistant", error: true, retryText: text, content: error instanceof Error ? error.message : String(error), createdAt: Date.now() });
            } finally {
                setBusy(false);
                abortRef.current = null;
            }
        },
        [createCanvas, createProject, draft, mentionReferences, navigate, pathname, pushMessage, setBusy, t],
    );

    // resize the docked panel by dragging its left edge
    const startResize = (event: React.PointerEvent) => {
        event.preventDefault();
        const startX = event.clientX;
        const startWidth = panelWidth;
        const onMove = (e: PointerEvent) => setPanelWidth(startWidth + (startX - e.clientX));
        const onUp = () => {
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
    };

    const lastMessage = project?.messages?.[project.messages.length - 1];
    const stoppedByError = Boolean(lastMessage?.error) && !busy;
    // Traffic light summary: “4 green · 0 orange · 1 red (· N to review)”
    const qcSummary = useMemo(() => {
        if (!project?.qc || !project.shotOrder.length) return null;
        const counts = { good: 0, weak: 0, fail: 0, pending: 0 };
        for (const id of project.shotOrder) {
            const node = shotNodes.find((n) => n.id === id);
            const result = project.qc[id];
            if (!node || !result) continue;
            if (node.metadata?.status !== "loading" && result.contentKey === (node.metadata?.storageKey || node.metadata?.content)) counts[qcGrade(result).level] += 1;
            else counts.pending += 1;
        }
        return counts.good + counts.weak + counts.fail + counts.pending ? counts : null;
    }, [project, shotNodes]);
    const statusLabel = project ? (stoppedByError && project.status !== "error" ? t("director.status.stopped") : t(`director.status.${project.status}`)) : "";
    const percent = progress && progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
    const suggestions = [t("director.suggestion1"), t("director.suggestion2"), t("director.suggestion3")];
    const focusShot = (id: string) => {
        if (!canvasMatches && project) openProjectCanvas(project);
        window.setTimeout(() => useDirectorStore.getState().canvasApi?.focusNode?.(id), canvasMatches ? 0 : 400);
    };

    // agrupar llamadas a herramientas consecutivas
    const rendered: ReactNode[] = [];
    for (let i = 0; i < messages.length; i += 1) {
        const m = messages[i];
        if (m.role === "tool") {
            const group: DirectorMessage[] = [m];
            while (i + 1 < messages.length && messages[i + 1].role === "tool") group.push(messages[++i]);
            rendered.push(<ToolGroup key={m.id} items={group} t={t} />);
        } else if (m.role === "system") {
            // With tone: colored card with an icon and the first line in bold; older ones stay in dotted gray
            const [first, ...rest] = m.content.split("\n");
            const ToneIcon = m.tone === "success" ? Check : m.tone === "error" || m.tone === "warning" ? AlertTriangle : Loader2;
            rendered.push(
                <div key={m.id} className={cn("mx-auto w-full max-w-[95%] rounded-lg border px-3 py-1.5 text-[11px] leading-snug", m.tone ? TONE_STYLE[m.tone] : "border-dashed border-border text-center text-muted-foreground")}>
                    {m.tone ? (
                        <div className="flex items-start gap-1.5">
                            <ToneIcon className={cn("mt-0.5 size-3 shrink-0", m.tone === "info" && "animate-spin")} aria-hidden="true" />
                            <span className="font-medium">{first}</span>
                        </div>
                    ) : (
                        first
                    )}
                    {rest.length ? <div className="mt-1 space-y-0.5 whitespace-pre-line pl-4 text-[10.5px] opacity-90">{rest.join("\n")}</div> : null}
                </div>,
            );
        } else if (m.error) {
            const isLast = i === messages.length - 1;
            rendered.push(<ErrorCard key={m.id} message={m} t={t} onRetry={isLast && m.retryText && !busy ? () => void send(m.retryText) : undefined} onSettings={() => openConfigDialog(false)} />);
        } else {
            rendered.push(
                <div key={m.id} className={cn("max-w-[92%] break-words rounded-xl px-3 py-2 text-sm leading-relaxed", m.role === "user" ? "ml-auto bg-primary text-primary-foreground" : "bg-muted")}>
                    <RichText text={m.content} />
                </div>,
            );
        }
    }

    const header = (
        <div className="flex min-w-0 items-center gap-2">
            <Clapperboard className="size-4 shrink-0" aria-hidden="true" />
            <Dropdown
                trigger={["click"]}
                menu={{
                    items: [
                        { key: "new", icon: <Plus className="size-4" />, label: t("director.newProject"), onClick: startNewProject },
                        ...(projects.length ? [{ type: "divider" as const }] : []),
                        ...projects.slice(0, 12).map((p) => ({
                            key: p.id,
                            icon: p.id === currentProjectId ? <Check className="size-4" /> : <FolderOpen className="size-4" />,
                            label: (
                                <span className="flex items-center gap-2">
                                    <span className="max-w-[200px] truncate">{p.name || t("director.untitledProject")}</span>
                                    <span className={cn("rounded-full px-1.5 text-[10px]", STATUS_STYLE[p.status])}>{t(`director.status.${p.status}`)}</span>
                                </span>
                            ),
                            onClick: () => openProjectCanvas(p),
                        })),
                        { type: "divider" as const },
                        // Settings and delete project live in this menu (the narrow header has no room for more buttons)
                        { key: "settings", icon: <Settings2 className="size-4" />, label: t("director.settings"), onClick: () => setShowSettings((v) => !v) },
                        ...(project ? [{ key: "delete", icon: <Trash2 className="size-4" />, danger: true, label: t("director.deleteProject"), disabled: busy, onClick: () => setConfirmDelete(true) }] : []),
                    ],
                }}
            >
                <button type="button" className="flex min-w-0 items-center gap-1 truncate rounded-md px-1 text-left font-semibold hover:bg-black/5 dark:hover:bg-white/10" aria-label={t("director.projects")}>
                    <span className="truncate">{project ? project.name || t("director.untitledProject") : t("director.title")}</span>
                    <ChevronDown className="size-4 shrink-0 opacity-60" />
                </button>
            </Dropdown>
            {project ? (
                <Tooltip title={statusLabel}>
                    <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium", stoppedByError ? STATUS_STYLE.error : STATUS_STYLE[project.status], panelWidth < 420 && docked && "max-w-[96px] truncate")}>{statusLabel}</span>
                </Tooltip>
            ) : null}
        </div>
    );

    const headerActions = (
        <span className="flex items-center gap-0.5">
            <Tooltip title={t("director.newProject")}>
                <Button type="text" className="!h-8 !w-8 !p-0" aria-label={t("director.newProject")} icon={<Plus className="size-4" />} onClick={startNewProject} disabled={busy} />
            </Tooltip>
            {project ? (
                <Popconfirm
                    open={confirmDelete}
                    title={t("director.deleteProjectConfirm", { name: project.name })}
                    description={t("director.deleteProjectConfirmHint")}
                    okText={t("director.deleteProject")}
                    okButtonProps={{ danger: true }}
                    cancelText={t("common.cancel")}
                    onConfirm={() => {
                        setConfirmDelete(false);
                        deleteProject(project.id);
                    }}
                    onCancel={() => setConfirmDelete(false)}
                    placement="bottomRight"
                >
                    <span className="inline-block w-0" aria-hidden="true" />
                </Popconfirm>
            ) : null}
            <Tooltip title={t("director.collapse")}>
                <Button type="text" className="!h-8 !w-8 !p-0" aria-label={t("director.collapse")} icon={docked ? <PanelRightClose className="size-4" /> : <X className="size-4" />} onClick={() => setOpen(false)} />
            </Tooltip>
        </span>
    );

    const body = (
        <>
            {showSettings ? (
                <div className="space-y-2 rounded-lg border border-border p-2">
                    <Select className="w-full" size="small" showSearch value={model || undefined} placeholder={t("director.modelPlaceholder")} options={textModels} optionFilterProp="label" onChange={setModel} aria-label={t("director.model")} />
                    <p className="text-[11px] leading-snug text-muted-foreground">{t("director.modelHint")}</p>
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>{t("director.systemPrompt")}</span>
                        <Button type="link" size="small" onClick={() => setSystemPrompt(DEFAULT_DIRECTOR_PROMPT)}>
                            {t("director.restorePrompt")}
                        </Button>
                    </div>
                    <Input.TextArea value={systemPrompt} onChange={(e) => setSystemPrompt(e.target.value)} autoSize={{ minRows: 4, maxRows: 14 }} className="text-xs" />
                </div>
            ) : null}

            {project ? (
                <div className="rounded-lg border border-border px-3 py-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-start gap-1.5 text-muted-foreground">
                            <Film className="mt-0.5 size-3.5 shrink-0" />
                            <span className="line-clamp-2 leading-snug">
                                {project.status === "generating" && progress
                                    ? t("director.progressLine", { done: progress.done, total: progress.total })
                                    : project.status === "assembling"
                                      ? t("montage.assembling")
                                      : project.status === "done"
                                      ? t("montage.assembledLine", { count: project.shotOrder.length })
                                      : project.status === "error"
                                        ? t("director.errorLine")
                                        : project.status === "review"
                                          ? t("director.reviewLine", { count: project.shotOrder.filter((id) => project.qc?.[id] && !project.qc[id].pass).length })
                                          : t(stoppedByError ? "director.stoppedLine" : "director.planningLine")}
                            </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1">
                            {!canvasMatches ? (
                                <Button size="small" type="link" className="!px-1" onClick={() => openProjectCanvas(project)}>
                                    {t("director.openCanvas")}
                                </Button>
                            ) : null}
                            {project.status === "done" ? (
                                <Button size="small" type="link" className="!px-1" icon={<ExternalLink className="size-3" />} onClick={() => navigate(timelinePathFor(project?.timelineProjectId))}>
                                    {t("director.openTimeline")}
                                </Button>
                            ) : null}
                        </span>
                    </div>
                    {project.status === "generating" ? <Progress percent={percent} size="small" showInfo={false} status="active" className="!mb-0 !mt-1" /> : null}
                    {project.status === "assembling" ? <AssemblySteps step={project.assemblyStep} t={t} /> : null}
                    {qcSummary ? (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[10px]" aria-label={t("director.qc.summary")}>
                            <span className="rounded-full bg-emerald-500/15 px-1.5 py-px font-medium text-emerald-700 dark:text-emerald-300">{t("director.qc.countGood", { count: qcSummary.good })}</span>
                            <span className={cn("rounded-full px-1.5 py-px font-medium", qcSummary.weak ? "bg-orange-500/15 text-orange-700 dark:text-orange-300" : "bg-muted text-muted-foreground")}>{t("director.qc.countWeak", { count: qcSummary.weak })}</span>
                            <span className={cn("rounded-full px-1.5 py-px font-medium", qcSummary.fail ? "bg-red-500/15 text-red-600 dark:text-red-300" : "bg-muted text-muted-foreground")}>{t("director.qc.countFail", { count: qcSummary.fail })}</span>
                            {qcSummary.pending ? <span className="rounded-full bg-amber-500/15 px-1.5 py-px font-medium text-amber-700 dark:text-amber-300">{t("director.qc.countPending", { count: qcSummary.pending })}</span> : null}
                        </div>
                    ) : null}
                    {/* Continuity review failed: regenerate with the Director or assemble anyway */}
                    {project.status === "review" && !busy ? (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                            <Button size="small" type="primary" icon={<RefreshCw className="size-3" />} onClick={() => void send(failedShotsRequest(project))}>
                                {t("director.qc.regenerateButton")}
                            </Button>
                            <Button size="small" icon={<Clapperboard className="size-3" />} onClick={() => assembleAnyway()}>
                                {t("director.qc.assembleAnywayButton")}
                            </Button>
                        </div>
                    ) : null}
                    <ShotStrip nodes={shotNodes} order={project.shotOrder} qc={project.qc} onFocus={focusShot} onRegenerate={busy ? undefined : (node) => void send(regenerateShotRequest(project, node))} onRegenerateMany={busy ? undefined : (nodes) => void send(regenerateShotsRequest(project, nodes))} t={t} />
                    <CostLine canvasId={project.canvasId} projectId={project.id} />
                </div>
            ) : null}

            <div ref={listRef} onScroll={onListScroll} className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1" role="log" aria-live="polite">
                {messages.length === 0 ? (
                    <div className="px-1 py-6 text-center">
                        <Sparkles className="mx-auto mb-2 size-6 text-primary" aria-hidden="true" />
                        <p className="text-sm text-muted-foreground">{t("director.empty")}</p>
                        <div className="mt-4 flex flex-wrap justify-center gap-2">
                            {suggestions.map((s) => (
                                <button key={s} type="button" onClick={() => void send(s)} className="rounded-full border border-border px-3 py-1 text-xs transition hover:border-primary hover:text-primary">
                                    {s}
                                </button>
                            ))}
                        </div>
                    </div>
                ) : null}
                {rendered}
                {busy ? (
                    <div className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
                        <span className="size-1.5 animate-pulse rounded-full bg-primary" />
                        {t("director.thinking")}
                    </div>
                ) : null}
            </div>

            <div className="flex items-end gap-2">
                <CanvasResourceMentionTextarea
                    ref={inputRef as never}
                    value={draft}
                    references={mentionReferences}
                    onChange={setDraft}
                    onSubmit={() => void send()}
                    placeholder={project ? (mentionReferences.length ? t("director.placeholderMention") : t("director.placeholder")) : t("director.placeholderNew")}
                    rows={1}
                    disabled={busy}
                    aria-label={t("director.placeholder")}
                    autoGrow={{ minHeight: 44, maxHeight: inputMaxHeight }}
                    containerClassName="min-h-[44px] flex-1"
                    className="ant-input ant-input-outlined min-h-[44px] w-full resize-none rounded-lg border px-3 py-2.5 text-sm leading-[1.45]"
                    style={{ maxHeight: inputMaxHeight }}
                />
                <div className="flex shrink-0 flex-col gap-1">
                    {draft.length > 400 ? (
                        <Tooltip title={t(inputExpanded ? "director.inputCollapse" : "director.inputExpand")}>
                            <Button type="text" size="small" aria-label={t(inputExpanded ? "director.inputCollapse" : "director.inputExpand")} icon={inputExpanded ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />} onClick={() => setInputExpanded((v) => !v)} />
                        </Tooltip>
                    ) : null}
                    {busy ? (
                        <Tooltip title={t("director.stop")}>
                            <Button danger aria-label={t("director.stop")} icon={<Square className="size-4" />} onClick={() => abortRef.current?.abort()} />
                        </Tooltip>
                    ) : (
                        <Button type="primary" aria-label={t("director.send")} icon={<Send className="size-4" />} onClick={() => void send()} disabled={!draft.trim() || !model} />
                    )}
                </div>
            </div>
            <p className="flex items-center justify-between gap-2 px-1 text-[10px] text-muted-foreground">
                <span className="line-clamp-2 min-w-0 leading-snug">{pathname.startsWith("/canvas/") || pathname === TIMELINE_PATH ? t("director.hintAuto") : t("director.hintNew")}</span>
                {draft.length > 400 ? <span className="shrink-0 tabular-nums">{t("director.inputChars", { count: draft.length })}</span> : null}
            </p>
        </>
    );

    // In the Timeline editor (open project) the floating button covered the tracks and their scroll bar: it is hidden there
    const search = useLocation().search;
    // On mobile it is also hidden in the Timeline: it covered the shot strip (the Director stays on the canvas)
    const hideFab = pathname === TIMELINE_PATH && (/[?&]project=/.test(search) || viewportWidth < 768);
    const fabBottom = useFabBottom(!open && !hideFab);
    return (
        <>
            {!open && !hideFab ? (
                <Tooltip title={t("director.open")} placement="left">
                    <button type="button" onClick={() => setOpen(true)} aria-label={t("director.open")} className="director-fab fixed right-4 z-[60] flex h-12 items-center gap-2 rounded-full pl-3 pr-4 text-sm font-medium shadow-lg transition hover:scale-[1.03] focus-visible:outline-2" style={{ bottom: fabBottom === 16 ? "calc(16px + env(safe-area-inset-bottom, 0px))" : fabBottom }}>
                        <Sparkles className="size-5" aria-hidden="true" />
                        <span className="hidden sm:inline">{t("director.title")}</span>
                        {project?.status === "generating" && progress ? (
                            <span className="rounded-full bg-black/15 px-1.5 text-[11px]">
                                {progress.done}/{progress.total}
                            </span>
                        ) : null}
                    </button>
                </Tooltip>
            ) : null}
            {docked ? (
                open ? (
                    <aside className="relative flex h-full shrink-0 flex-col border-l border-border bg-background" style={{ width: panelWidth }} aria-label={t("director.title")}>
                        <div role="separator" aria-orientation="vertical" aria-label={t("director.resize")} onPointerDown={startResize} className="absolute inset-y-0 -left-1 z-10 w-2 cursor-col-resize hover:bg-primary/30" />
                        <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border px-3">
                            {header}
                            {headerActions}
                        </div>
                        <div className="flex min-h-0 flex-1 flex-col gap-2 p-3">{body}</div>
                    </aside>
                ) : null
            ) : (
                <Drawer open={open} onClose={() => setOpen(false)} width={Math.min(480, viewportWidth)} title={header} extra={headerActions} closable={false} className="[&_.ant-drawer-header-title]:min-w-0 [&_.ant-drawer-title]:min-w-0 [&_.ant-drawer-extra]:shrink-0" styles={{ header: { paddingTop: "max(16px, env(safe-area-inset-top, 0px))" }, body: { display: "flex", flexDirection: "column", padding: 12, paddingBottom: "calc(12px + env(safe-area-inset-bottom, 0px))", gap: 8 } }}>
                    {body}
                </Drawer>
            )}
        </>
    );
}

/** 1.9.168 · Clear notice for auto-assembly: 1 Analyze shots · 2 Decide the edit · 3 Go to the assembler */
function AssemblySteps({ step, t }: { step?: "analyzing" | "editing" | "importing"; t: (key: string) => string }) {
    const steps = ["analyzing", "editing", "importing"] as const;
    const current = Math.max(0, steps.indexOf(step || "analyzing"));
    return (
        <ol className="mt-1.5 flex items-center gap-1 text-[10px]" aria-label={t("montage.assembling")}>
            {steps.map((key, i) => (
                <li key={key} className={cn("flex min-w-0 flex-1 items-center gap-1 rounded-full px-1.5 py-0.5", i < current ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : i === current ? "animate-pulse bg-sky-500/15 font-medium text-sky-700 dark:text-sky-300" : "bg-muted text-muted-foreground")}>
                    <span className="shrink-0">{i < current ? "✓" : i + 1}</span>
                    <span className="truncate">{t(`montage.step.${key}`)}</span>
                </li>
            ))}
        </ol>
    );
}
