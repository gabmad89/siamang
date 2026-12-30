// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
import { useEffect } from "react";
import i18n from "@/i18n";

import { audioContinuityCheck, buildAssemblyPlan } from "@/lib/director/audio-plan";
import { describeQc, qcGrade, runShotQc } from "@/lib/director/continuity-check";
import { analyzeProjectShots, analyzeShotForEdit, findEditAnalysisModel } from "@/lib/director/edit-analysis";
import { buildEdl, describeEdl, type EditStyle } from "@/lib/director/edl";
import { getHiddenTimelineApi } from "@/lib/director/hidden-timeline";
import { AUDIO_INPUT_MODEL_RE } from "@/lib/director/model-selection";
import { regenerateInPlaceOps } from "@/lib/director/regenerate-ops";
import { buildRegenerateRequest } from "@/lib/director/regenerate-request";
import { isStuck, planAudioNodeIds, recoverNode, resetRecoveryWatch, watchedNodes } from "@/lib/director/shot-recovery";
import { checkTimeline, readTimelineClips, type VoiceInVideo } from "@/lib/director/timeline-verify";
import { describeVoiceQc, runVoiceQc } from "@/lib/director/voice-review";
import { embedsReferenceAudio } from "@/lib/models/native-lipsync";
import { timelinePathFor } from "@/lib/timeline-inbox";
import { currentDirectorProject, useDirectorStore, type DirectorCanvasApi, type DirectorProject } from "@/stores/use-director-store";
import { CanvasNodeType } from "@/types/canvas";

export type ShotProgress = { total: number; done: number; failed: number; loading: number };

/** Progress of the current project plan's shots (only if its canvas is open). */
export function readShotProgress(): ShotProgress | null {
    const state = useDirectorStore.getState();
    const project = currentDirectorProject(state);
    const api = state.canvasApi;
    if (!project || !project.shotOrder.length || !api || api.canvasId !== project.canvasId) return null;
    const nodes = api.getSnapshot().nodes;
    let done = 0;
    let failed = 0;
    let loading = 0;
    // The plan includes the audio (dialogue, ambience, effects, music): the assembly waits for all of them
    const planIds = Array.from(new Set([...project.shotOrder, ...planAudioNodeIds(project)]));
    for (const id of planIds) {
        const node = nodes.find((n) => n.id === id);
        const status = node?.metadata?.status;
        if (!node) failed += 1;
        else if (status === "success" || (node.metadata?.content && status !== "loading" && status !== "error")) done += 1;
        else if (status === "error") failed += 1;
        else loading += 1;
    }
    return { total: planIds.length, done, failed, loading };
}

let assembling = false;
/** Automatic regenerations per shot when continuity fails (afterwards, a request to the Director) */
const MAX_QC_AUTO_RETRIES = 1;

/** “Assemble anyway”: assembles without checking continuity (= project_assemble). */
export function assembleAnyway(_project?: DirectorProject) {
    const state = useDirectorStore.getState();
    const project = currentDirectorProject(state);
    if (!project) return;
    state.updateProject(project.id, { continuityCheck: false, status: "generating" });
    void assembleCurrentProject();
}

/** Request to the Director to regenerate ONLY this shot, fixing the specific errors from its review (↻ button). */
export function regenerateShotRequest(project: DirectorProject, node: { id: string }) {
    return buildRegenerateRequest(project, useDirectorStore.getState().canvasApi?.getSnapshot() || null, [node.id]);
}

/** Request to the Director to regenerate the chosen shots (“Regenerate selected”). */
export function regenerateShotsRequest(project: DirectorProject, nodes: Array<{ id: string }>) {
    return buildRegenerateRequest(
        project,
        useDirectorStore.getState().canvasApi?.getSnapshot() || null,
        nodes.map((node) => node.id),
    );
}

/** Request to the Director with all the shots that fail the continuity review (“Regenerate with the Director”). */
export function failedShotsRequest(project: DirectorProject, _nodes?: Array<{ id: string; title?: string }>) {
    const failing = project.shotOrder.filter((id) => project.qc?.[id] && !project.qc[id].pass);
    return buildRegenerateRequest(project, useDirectorStore.getState().canvasApi?.getSnapshot() || null, failing);
}

/**
 * Automatic request to the Director (max. 2 per project): system messages don't reach the model,
 * so when something prevents assembling, a turn with the specific problem is sent.
 */
async function sendAutoFixRequest(project: DirectorProject, request: string) {
    const state = useDirectorStore.getState();
    if (state.busy || (project.autoFixCount || 0) >= 2) return;
    state.updateProject(project.id, { autoFixCount: (project.autoFixCount || 0) + 1 });
    state.setBusy(true);
    try {
        const { runDirectorTurn } = await import("@/lib/director/llm");
        await runDirectorTurn(`[SIAMANG automatic request] ${request}`);
    } catch (error) {
        useDirectorStore.getState().pushMessage({ id: `err-${Date.now()}`, role: "assistant", error: true, content: error instanceof Error ? error.message : String(error), createdAt: Date.now() });
    } finally {
        useDirectorStore.getState().setBusy(false);
    }
}

/**
 * Auto-assembly (AI Assembler): analysis of each shot → EDL with the project style → per-track plan →
 * Timeline tray → new project in the editor → verification of the real Timeline → open the Timeline.
 */
export async function assembleCurrentProject(): Promise<void> {
    if (assembling) return;
    const state = useDirectorStore.getState();
    const project = currentDirectorProject(state);
    const api = state.canvasApi;
    if (!project || !api || api.canvasId !== project.canvasId) return;
    assembling = true;
    state.updateProject(project.id, { status: "assembling", assemblyStep: "analyzing" });
    state.pushMessage({ id: `sys-${Date.now()}`, role: "system", tone: "info", content: i18n.t("director.assemblyStarted", { count: project.shotOrder.length }), createdAt: Date.now() });
    try {
        const style: EditStyle = project.editStyle || "smooth";
        const canAnalyze = !!findEditAnalysisModel();
        if (canAnalyze) useDirectorStore.getState().pushMessage({ id: `sys-${Date.now()}-an`, role: "system", tone: "info", content: i18n.t("director.edit.analyzing", { count: project.shotOrder.length }), createdAt: Date.now() });
        // (1) assembly analysis of each shot (cached by content) · (2) EDL
        const analyses = await analyzeProjectShots(api);
        const live = currentDirectorProject(useDirectorStore.getState()) || project;
        const nodes = api.getSnapshot().nodes;
        const edl = buildEdl({ project: live, nodes, analyses, style });
        useDirectorStore.getState().updateProject(project.id, { edl, assemblyStep: "editing" });
        const titles = Object.fromEntries(nodes.map((node) => [node.id, node.title]));
        const analysisErrors = Object.values(analyses).filter((analysis) => analysis.error && analysis.error !== "no-model").length;
        useDirectorStore.getState().pushMessage({
            id: `sys-${Date.now()}-edl`,
            role: "system",
            tone: edl.warnings.length ? "warning" : "success",
            content: `${i18n.t("director.edit.report", {
                style: i18n.t(`director.edit.style.${style}`),
                total: edl.totalSeconds,
                planned: edl.plannedSeconds,
                model: canAnalyze ? Object.values(analyses)[0]?.model || "" : i18n.t("director.edit.noModel"),
            })}\n${describeEdl(edl, titles)}${edl.warnings.length ? `\n${i18n.t("director.edit.warnings")}\n${edl.warnings.map((warning) => `• ${warning}`).join("\n")}` : ""}${
                analysisErrors ? `\n${i18n.t("director.edit.analysisFailed", { count: analysisErrors })}` : ""
            }`,
            createdAt: Date.now(),
        });

        // (3) Per-track assembly plan with the EDL: video with trims, V1/V2 tracks and transitions; dialogue/ambience/effects/music
        const plan = buildAssemblyPlan(live, nodes, edl);
        const order = plan.order.length ? plan.order : project.shotOrder;
        useDirectorStore.getState().updateProject(project.id, { assemblyStep: "importing" });
        // 1.9.168 · Simple assembler: the project first, then the shots and their direct import into THAT project
        // (before, a Timeline open in another project could keep the shots, or the hidden editor would lose the files).
        const timeline = state.timelineApi || (await getHiddenTimelineApi());
        const result = (await timeline.call("create-project", { name: project.name || i18n.t("director.untitledProject") })) as { projectId?: string };
        const sent = await api.sendNodesToTimeline(order, plan.placements);
        await timeline.call("inbox-wait", { projectId: result?.projectId, assembledBy: "director", timeoutMs: 180000 });
        const previousProjectId = project.timelineProjectId;
        const previousAssembledAt = project.timelineAssembledAt;
        useDirectorStore.getState().updateProject(project.id, { status: "done", assemblyStep: undefined, timelineProjectId: result?.projectId, timelineAssembledAt: Date.now() });

        // (4) Verification of the REAL Timeline (what ended up saved in the editor)
        if (result?.projectId) {
            try {
                const clips = await readTimelineClips(result.projectId);
                if (clips) {
                    const currentNodes = api.getSnapshot().nodes;
                    // Shots with the voice inside the clip (native lip sync): to detect overlapping voices
                    const voiceInVideo: VoiceInVideo[] = (live.shots || []).flatMap((spec) => {
                        const node = currentNodes.find((n) => n.id === spec.nodeId);
                        if (!node || !embedsReferenceAudio(String(node.metadata?.model || ""))) return [];
                        const seconds = Math.max(
                            0,
                            ...(spec.dialogue || []).filter((line) => line.lipSync && line.audioNodeId).map((line) => (currentNodes.find((n) => n.id === line.audioNodeId)?.metadata?.durationMs || 0) / 1000),
                        );
                        return seconds > 0 ? [{ match: node.title || spec.id, seconds }] : [];
                    });
                    useDirectorStore.getState().updateProject(project.id, { voiceInVideo });
                    const check = checkTimeline(clips, { expectedShots: live.shotOrder.length, targetSeconds: live.targetSeconds, voiceInVideo });
                    useDirectorStore.getState().pushMessage({
                        id: `sys-${Date.now()}-verify`,
                        role: "system",
                        tone: check.issues.length ? "warning" : "success",
                        content: check.issues.length
                            ? i18n.t("director.verify.issues", {
                                  total: check.totalSeconds,
                                  shots: check.videoClips,
                                  audios: check.audioClips,
                                  list: check.issues.map((issue) => `• ${issue}`).join("\n"),
                                  defaultValue: "Timeline revisado: {{total}} s · {{shots}} planos · {{audios}} audios. Problemas:\n{{list}}",
                              })
                            : i18n.t("director.verify.ok", {
                                  total: check.totalSeconds,
                                  shots: check.videoClips,
                                  audios: check.audioClips,
                                  defaultValue: "Timeline reviewed: {{total}} s · {{shots}} shots · {{audios}} audio items · no overlapping voices",
                              }),
                        createdAt: Date.now(),
                    });
                }
            } catch (error) {
                console.warn("[Utopia] Timeline verification", error);
            }
        }

        // Re-assemble: the previous auto-assembly is deleted if nobody edited it (saved < 2 min after assembling)
        if (previousProjectId && previousProjectId !== result?.projectId && previousAssembledAt) {
            try {
                const listed = (await timeline.call("list-projects")) as { projects?: Array<{ id: string; updatedAt?: string | number }> } | undefined;
                const previous = listed?.projects?.find((p) => p.id === previousProjectId);
                const updatedAt = previous?.updatedAt ? new Date(previous.updatedAt).getTime() : 0;
                if (previous && updatedAt && updatedAt - previousAssembledAt < 120000) await timeline.call("delete-project", { projectId: previousProjectId });
            } catch (error) {
                console.warn("[Utopia] the previous assembly was not deleted", error);
            }
        }

        useDirectorStore.getState().pushMessage({ id: `sys-${Date.now()}`, role: "system", content: i18n.t("director.assemblyDone", { count: sent, name: project.name }), tone: "success", createdAt: Date.now() });
        // The Director panel no longer closes when opening the Timeline (it remembers whether it was open)
        window.dispatchEvent(new CustomEvent("utopia:navigate", { detail: timelinePathFor(result?.projectId) }));
    } catch (error) {
        useDirectorStore.getState().updateProject(project.id, { status: "error", assemblyStep: undefined });
        useDirectorStore.getState().pushMessage({ id: `sys-${Date.now()}`, role: "system", content: i18n.t("director.assemblyFailed", { error: error instanceof Error ? error.message : String(error) }), tone: "error", createdAt: Date.now() });
    } finally {
        assembling = false;
    }
}

let recovering = false;

/** Auto-recovery: failed or stuck shots (and their reference images) → another model and relaunch. */
async function recoverFailedShots(project: DirectorProject, api: DirectorCanvasApi): Promise<{ retried: number; unrecoverable: number; stopped: boolean }> {
    const result = { retried: 0, unrecoverable: 0, stopped: false };
    if (recovering) return result;
    recovering = true;
    try {
        for (const node of watchedNodes(api, project.shotOrder, planAudioNodeIds(project))) {
            const status = node.metadata?.status;
            const stuck = status === "loading" && isStuck(node);
            if (status !== "error" && !stuck) continue;
            const outcome = await recoverNode(node, api, stuck);
            if (outcome === "retried") result.retried += 1;
            else if (outcome === "stopped") result.stopped = true;
            else result.unrecoverable += 1;
        }
    } finally {
        recovering = false;
    }
    return result;
}

let reviewing = false;
let regrading = false;

/**
 * Stale notes (1.9.45): if an already reviewed shot is regenerated outside the generate→review→assemble cycle
 * (e.g. with the project already assembled), when it finishes only that shot is reviewed again and the before/after note is published.
 */
async function regradeStaleShots(project: DirectorProject, api: DirectorCanvasApi) {
    if (regrading || reviewing) return;
    const hasVisualRefs = Boolean(project.bible?.characters.some((c) => c.masterNodeId || c.refNodeIds.length));
    if (!hasVisualRefs || project.continuityCheck === false) return;
    const nodes = api.getSnapshot().nodes;
    const stale = project.shotOrder.filter((id) => {
        const node = nodes.find((n) => n.id === id);
        const previous = project.qc?.[id];
        const contentKey = node?.metadata?.storageKey || node?.metadata?.content;
        return Boolean(node && previous && contentKey && node.metadata?.status !== "loading" && node.metadata?.status !== "error" && previous.contentKey !== contentKey);
    });
    if (!stale.length) return;
    regrading = true;
    try {
        for (const nodeId of stale) {
            const node = nodes.find((n) => n.id === nodeId);
            const before = project.qc?.[nodeId] ? qcGrade(project.qc[nodeId]).score : undefined;
            try {
                const result = await runShotQc(nodeId, api);
                const grade = qcGrade(result);
                useDirectorStore.getState().pushMessage({
                    id: `sys-${Date.now()}-${nodeId}`,
                    role: "system",
                    tone: grade.level === "fail" ? "error" : grade.level === "weak" ? "warning" : "success",
                    content: `${i18n.t("director.qc.regraded", { shot: node?.title || nodeId, before: before ?? "–", after: grade.score })}${grade.level !== "good" ? `\n${describeQc(result)}` : ""}`,
                    createdAt: Date.now(),
                });
            } catch (error) {
                useDirectorStore.getState().pushMessage({
                    id: `sys-${Date.now()}-${nodeId}`,
                    role: "system",
                    tone: "warning",
                    content: i18n.t("director.qc.failedToCheck", { shot: node?.title || nodeId, error: error instanceof Error ? error.message : String(error) }),
                    createdAt: Date.now(),
                });
            }
        }
    } finally {
        regrading = false;
    }
}

/** Checks the continuity of shots pending review; assembles if all pass, otherwise regenerates once or leaves the project in "review". */
async function reviewThenAssemble(project: DirectorProject, api: DirectorCanvasApi) {
    if (reviewing) return;
    reviewing = true;
    const store = useDirectorStore.getState();
    try {
        store.updateProject(project.id, { status: "review" });
        const nodes = api.getSnapshot().nodes;
        const visualRefs = Boolean(project.bible?.characters.some((c) => c.masterNodeId || c.refNodeIds.length));
        const pending = !visualRefs
            ? []
            : project.shotOrder.filter((id) => {
                  const node = nodes.find((n) => n.id === id);
                  const previous = project.qc?.[id];
                  // Reviewed if it has never been reviewed or if the node was regenerated after the last review (content changes)
                  return node && (!previous || previous.contentKey !== (node.metadata?.storageKey || node.metadata?.content));
              });
        if (pending.length) store.pushMessage({ id: `sys-${Date.now()}`, role: "system", content: i18n.t("director.qc.started", { count: pending.length }), tone: "info", createdAt: Date.now() });
        const reviewOne = async (nodeId: string) => {
            let networkRetries = 0;
            for (;;) {
                try {
                    const result = await runShotQc(nodeId, api);
                    // Regenerated shot: before → after note
                    if (result.previousScore !== undefined && (result.version || 1) > 1) {
                        const grade = qcGrade(result);
                        useDirectorStore.getState().pushMessage({
                            id: `sys-${Date.now()}-${nodeId}-re`,
                            role: "system",
                            tone: grade.level === "fail" ? "error" : grade.level === "weak" ? "warning" : "success",
                            content: i18n.t("director.qc.regraded", { shot: nodes.find((n) => n.id === nodeId)?.title || nodeId, before: result.previousScore, after: grade.score }),
                            createdAt: Date.now(),
                        });
                    }
                    return;
                } catch (error) {
                    const message = error instanceof Error ? error.message : String(error);
                    const node = nodes.find((n) => n.id === nodeId);
                    // The reviewing model (Gemini) refuses to analyze the frame due to its content policy: the shot is left “unverifiable”
                    // (doesn't block assembly) and it isn't retried until the video changes, so as not to pay for the same refusal every cycle.
                    if (/content policy|policy violation|safety|blocked/i.test(message)) {
                        const contentKey = node?.metadata?.storageKey || node?.metadata?.content;
                        useDirectorStore.getState().updateProject(project.id, {
                            qc: { ...(currentDirectorProject(useDirectorStore.getState())?.qc || {}), [nodeId]: { at: Date.now(), contentKey, pass: true, identity: [], notes: i18n.t("director.qc.policyBlocked") } },
                        });
                        useDirectorStore.getState().pushMessage({ id: `sys-${Date.now()}-${nodeId}`, role: "system", content: i18n.t("director.qc.policyBlockedLine", { shot: node?.title || nodeId }), createdAt: Date.now() });
                        return;
                    }
                    // 1 reintento ante error de red/JSON
                    if (networkRetries < 1 && /network|json|expected|unexpected token|timeout|5\d\d|429/i.test(message)) {
                        networkRetries += 1;
                        continue;
                    }
                    useDirectorStore.getState().pushMessage({ id: `sys-${Date.now()}-${nodeId}`, role: "system", content: i18n.t("director.qc.failedToCheck", { shot: node?.title || nodeId, error: message }), createdAt: Date.now() });
                    return;
                }
            }
        };
        // Continuity review in parallel (3 at a time)
        const queue = [...pending];
        const worker = async () => {
            while (queue.length) await reviewOne(queue.shift()!);
        };
        await Promise.all([worker(), worker(), worker()]);

        // Listening to new or regenerated voices (perceptual, in parallel): naturalness, diction, complete text. No audio model → pending (not approved).
        const voicePending = (project.shots || [])
            .flatMap((shot) => (shot.dialogue || []).map((line) => line.audioNodeId).filter((id): id is string => Boolean(id)))
            .filter((id) => {
                const node = nodes.find((n) => n.id === id);
                const previous = project.voiceQc?.[id];
                return node?.metadata?.content && (!previous || previous.contentKey !== (node.metadata.storageKey || node.metadata.content));
            });
        if (voicePending.length) useDirectorStore.getState().pushMessage({ id: `sys-${Date.now()}-v`, role: "system", content: i18n.t("director.voiceQc.started", { count: voicePending.length }), createdAt: Date.now() });
        await Promise.all(
            voicePending.map(async (nodeId) => {
                try {
                    const result = await runVoiceQc(nodeId, api);
                    if (!result.pass) useDirectorStore.getState().pushMessage({ id: `sys-${Date.now()}-${nodeId}`, role: "system", content: `${nodes.find((n) => n.id === nodeId)?.title || nodeId}: ${describeVoiceQc(result)}`, createdAt: Date.now() });
                } catch (error) {
                    useDirectorStore.getState().pushMessage({
                        id: `sys-${Date.now()}-${nodeId}`,
                        role: "system",
                        content: i18n.t("director.voiceQc.failedToCheck", { name: nodes.find((n) => n.id === nodeId)?.title || nodeId, error: error instanceof Error ? error.message : String(error) }),
                        createdAt: Date.now(),
                    });
                }
            }),
        );

        const live = currentDirectorProject(useDirectorStore.getState());
        if (!live || live.id !== project.id) return;
        const failing = live.shotOrder.filter((id) => live.qc?.[id] && !live.qc[id].pass);
        // SOUND continuity (deterministic): voices, audio present, durations, music per sequence
        const audioIssues = audioContinuityCheck(live, api.getSnapshot().nodes, (model) => AUDIO_INPUT_MODEL_RE.test(String(model || "").toLowerCase()));
        const audioBlocking = audioIssues.filter((i) => i.severity === "block");
        if (audioIssues.length)
            useDirectorStore.getState().pushMessage({
                id: `sys-${Date.now()}-audio`,
                role: "system",
                content: `${i18n.t(audioBlocking.length ? "director.audioQc.blocking" : "director.audioQc.warnings", { count: audioIssues.length })}\n${audioIssues.map((i) => `• ${i.shotId ? i.shotId + ": " : ""}${i18n.t(`director.audioQc.${i.code}`)} — ${i.detail}`).join("\n")}`,
                createdAt: Date.now(),
            });
        // While it was being reviewed, some shot was relaunched (or lost its content): it is watched again
        const currentNodes = api.getSnapshot().nodes;
        if (
            live.shotOrder.some((id) => {
                const node = currentNodes.find((n) => n.id === id);
                return !node?.metadata?.content || node.metadata.status === "loading";
            })
        ) {
            useDirectorStore.getState().updateProject(project.id, { status: "generating" });
            return;
        }
        if (!failing.length && !audioBlocking.length) {
            useDirectorStore.getState().pushMessage({ id: `sys-${Date.now()}`, role: "system", content: i18n.t("director.qc.allPassed", { count: live.shotOrder.length }), tone: "success", createdAt: Date.now() });
            useDirectorStore.getState().updateProject(project.id, { status: "generating" });
            await assembleCurrentProject();
            return;
        }
        // Sound problems that prevent assembling (without continuity failures): automatic assignment to the Director
        if (audioBlocking.length && !failing.length)
            void sendAutoFixRequest(
                live,
                `Sound review: ${audioBlocking.length} problem(s) preventing assembly. Fix each one and regenerate ONLY what is affected (if the voice is inside a lip-synced shot, also regenerate that shot with native lip sync (wan2.7) and the corrected voice connected). Don't assemble: SIAMANG will do it on its own.
${audioBlocking
                    .map((i) => `• ${i.shotId ? i.shotId + ": " : ""}${i18n.t(`director.audioQc.${i.code}`)} — ${i.detail}${i.nodeId ? ` (node ${i.nodeId})` : ""}`)
                    .join("\n")}`,
            );
        if (failing.length) {
            const lines = failing.map((id) => `• ${nodes.find((n) => n.id === id)?.title || id}: ${describeQc(live.qc![id])}`).join("\n");
            // The first time a video shot fails it is regenerated on its own (same model, references and prompt) and reviewed again
            const retry = audioBlocking.length ? [] : failing.filter((id) => (live.qcRetries?.[id] || 0) < MAX_QC_AUTO_RETRIES && nodes.some((n) => n.id === id && n.type === CanvasNodeType.Video));
            if (retry.length) {
                const qcRetries = { ...(live.qcRetries || {}) };
                for (const id of retry) qcRetries[id] = (qcRetries[id] || 0) + 1;
                useDirectorStore.getState().updateProject(project.id, { qcRetries, status: "generating" });
                useDirectorStore.getState().pushMessage({ id: `sys-${Date.now()}`, role: "system", content: `${i18n.t("director.qc.autoRetry", { count: retry.length })}\n${lines}`, tone: "warning", createdAt: Date.now() });
                api.applyOps(retry.flatMap((id) => regenerateInPlaceOps(nodes.find((n) => n.id === id)!)));
                return;
            }
            // If it fails again: the project stays in "review" and the Director is tasked with regenerating the shots with the specific reasons
            useDirectorStore.getState().pushMessage({ id: `sys-${Date.now()}`, role: "system", content: `${i18n.t("director.qc.someFailed", { count: failing.length })}\n${lines}`, tone: "error", createdAt: Date.now() });
            void sendAutoFixRequest(
                live,
                failedShotsRequest(
                    live,
                    nodes.map((n) => ({ id: n.id, title: n.title })),
                ),
            );
        }
        // The project stays in "review": the Director can regenerate (back to "generating" when relaunched) or assemble anyway (project_assemble)
    } finally {
        reviewing = false;
    }
}

/** Anticipated jobs in progress (node|content) and maximum concurrent */
const prefetching = new Set<string>();
const MAX_PREFETCH = 3;

/**
 * Anticipated work (1.9.119): each finished video shot is reviewed (continuity) and analyzed for assembly
 * while the others generate, so that when the last one finishes the assembly doesn't wait minutes.
 */
function prefetchFinishedShots(project: DirectorProject, api: DirectorCanvasApi) {
    const nodes = api.getSnapshot().nodes;
    const specs = new Map((project.shots || []).map((spec) => [spec.nodeId, spec]));
    const continuity = Boolean(project.bible?.characters.some((c) => c.masterNodeId || c.refNodeIds.length)) && project.continuityCheck !== false;
    const canAnalyze = !!findEditAnalysisModel();
    for (const nodeId of project.shotOrder) {
        if (prefetching.size >= MAX_PREFETCH) return;
        const node = nodes.find((n) => n.id === nodeId);
        if (!node?.metadata?.content || node.metadata.status === "loading" || node.metadata.status === "error" || node.type !== CanvasNodeType.Video) continue;
        const contentKey = node.metadata.storageKey || node.metadata.content;
        const key = `${nodeId}|${contentKey}`;
        if (prefetching.has(key)) continue;
        const needsQc = continuity && project.qc?.[nodeId]?.contentKey !== contentKey;
        const analysis = project.editAnalysis?.[nodeId];
        const needsAnalysis = canAnalyze && (!analysis || analysis.contentKey !== contentKey || !!analysis.error);
        if (!needsQc && !needsAnalysis) continue;
        prefetching.add(key);
        void Promise.allSettled([needsQc ? runShotQc(nodeId, api) : Promise.resolve(), needsAnalysis ? analyzeShotForEdit(node, specs.get(nodeId)) : Promise.resolve()]).finally(() => prefetching.delete(key));
    }
}

/** Watches the current project's generations: recovers failed shots and launches assembly when they finish. */
export function useAutoAssembly() {
    useEffect(() => {
        let lastProjectId: string | null = null;
        const timer = window.setInterval(() => {
            const state = useDirectorStore.getState();
            const project = currentDirectorProject(state);
            if (project?.id !== lastProjectId) {
                lastProjectId = project?.id ?? null;
                resetRecoveryWatch();
            }
            if (!project) return;
            const api = state.canvasApi;
            if (!api || api.canvasId !== project.canvasId) return;
            const progress = readShotProgress();
            if (!progress) return;
            // Project in error or review: if someone (the Director or the user) relaunches a shot, it is watched again
            if ((project.status === "error" || project.status === "review") && progress.loading > 0) {
                state.updateProject(project.id, { status: "generating" });
                return;
            }
            if (project.status !== "generating") {
                // Outside the cycle (e.g. already assembled): stale notes from regenerated shots
                if (progress.loading === 0) void regradeStaleShots(project, api);
                return;
            }
            if (progress.loading === 0 && progress.failed === 0 && progress.done === progress.total) {
                // Continuity gate: with a bible and checking active, each shot is reviewed against the portraits before assembling
                const hasVisualRefs = project.bible?.characters.some((c) => c.masterNodeId || c.refNodeIds.length);
                const hasAudioPlan = planAudioNodeIds(project).length > 0 || (project.shots || []).some((s) => s.dialogue?.length);
                if (project.continuityCheck !== false && (hasVisualRefs || hasAudioPlan)) void reviewThenAssemble(project, api);
                else void assembleCurrentProject();
                return;
            }
            prefetchFinishedShots(project, api);
            // Failed (or stuck) shots → automatic recovery with another model
            const needsRecovery = progress.failed > 0 || watchedNodes(api, project.shotOrder, planAudioNodeIds(project)).some((node) => node.metadata?.status === "error" || (node.metadata?.status === "loading" && isStuck(node)));
            if (!needsRecovery || recovering) return;
            void recoverFailedShots(project, api).then((outcome) => {
                if (outcome.retried > 0) return;
                if (outcome.stopped || outcome.unrecoverable > 0) {
                    const current = useDirectorStore.getState();
                    const live = currentDirectorProject(current);
                    if (!live || live.id !== project.id || live.status !== "generating") return;
                    const remaining = readShotProgress();
                    if (remaining && remaining.loading > 0) return; // other shots are still generating
                    current.updateProject(project.id, { status: "error" });
                    current.pushMessage({ id: `sys-${Date.now()}`, role: "system", content: i18n.t("director.shotsFailed", { count: remaining?.failed || outcome.unrecoverable || 1 }), createdAt: Date.now() });
                }
            });
        }, 4000);
        return () => window.clearInterval(timer);
    }, []);
}
