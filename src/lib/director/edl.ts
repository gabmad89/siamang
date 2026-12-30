// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// EDL (assembly decision list) from the AI Assembler (Assembly 2.0, 1.9.48): from the plan's shots and the
// analysis of each clip (edit-analysis.ts), decides each shot's useful in/out, its position, the V1/V2 track
// and the in transition according to the project's assembly style (cut · smooth · cinematic).
import type { EditAnalysis } from "@/lib/director/edit-analysis";
import { embedsReferenceAudio } from "@/lib/models/native-lipsync";
import type { DirectorProject, ShotSpec } from "@/stores/use-director-store";
import type { CanvasNodeData } from "@/types/canvas";

export type EditStyle = "cut" | "smooth" | "cinematic";

/** Shot in transition (Director names: cut, crossfade, dipBlack, dipWhite, slide*, push*, zoom*, wipe*, iris, inkBleed…). */
export type EdlTransition = { type: string; seconds: number };

export type EdlShot = {
    nodeId: string;
    shotId?: string;
    /** In and out within the clip (s) */
    in: number;
    out: number;
    /** Start in the Timeline (s) */
    start: number;
    /** Alternate track to allow overlapping transitions */
    videoTrack: "main" | "overlay";
    transitionIn: EdlTransition;
    /** J-cut: the shot's audio comes in before the image (s) */
    audioLead: number;
    audioTail: number;
    kenBurns?: { from: number; to: number };
    /** Reason for the decision (shown in the Director's report) */
    why: string;
};

export type Edl = {
    at: number;
    style: EditStyle;
    shots: EdlShot[];
    totalSeconds: number;
    plannedSeconds: number;
    headBlackSeconds: number;
    tailBlackSeconds: number;
    musicTailSeconds: number;
    /** Exact requested duration (project_set_shots.targetSeconds); 0/absent = free */
    targetSeconds?: number;
    warnings: string[];
};

/** Head trim per model family (typical model startup/morph) */
const HEAD_TRIM_BY_MODEL: Array<[RegExp, number]> = [
    [/kling/i, 0.35],
    [/seedance|bytedance/i, 0.3],
    [/wan/i, 0.3],
    [/hailuo|minimax/i, 0.3],
    [/veo/i, 0.2],
    [/sora/i, 0.2],
    [/grok/i, 0.25],
];
const DEFAULT_HEAD_TRIM = 0.25;
const MIN_TAIL_TRIM = 0.15;
/** Minimum shot duration in the assembly (s) */
export const MIN_SHOT_SECONDS = 1.2;

type StyleRules = {
    sceneChange: EdlTransition;
    ellipsis: EdlTransition;
    jumpCut: EdlTransition;
    /** Black start: 0 on all of them (the editor forces the first clip to start at 0; the fade does the opening) */
    headBlack: number;
    tailBlack: number;
    fadeIn: number;
    fadeOut: number;
    musicTail: number;
    jCut: number;
    kenBurns: boolean;
};

const STYLES: Record<EditStyle, StyleRules> = {
    cut: {
        sceneChange: { type: "cut", seconds: 0 },
        ellipsis: { type: "cut", seconds: 0 },
        jumpCut: { type: "cut", seconds: 0 },
        headBlack: 0,
        tailBlack: 0,
        fadeIn: 0,
        fadeOut: 0,
        musicTail: 0,
        jCut: 0,
        kenBurns: false,
    },
    smooth: {
        sceneChange: { type: "crossfade", seconds: 0.5 },
        ellipsis: { type: "crossfade", seconds: 0.4 },
        jumpCut: { type: "crossfade", seconds: 0.3 },
        headBlack: 0,
        tailBlack: 0.6,
        fadeIn: 0.5,
        fadeOut: 0.8,
        musicTail: 1.5,
        jCut: 0.5,
        kenBurns: false,
    },
    cinematic: {
        sceneChange: { type: "dipBlack", seconds: 0.6 },
        ellipsis: { type: "crossfade", seconds: 0.5 },
        jumpCut: { type: "crossfade", seconds: 0.3 },
        headBlack: 0,
        tailBlack: 1,
        fadeIn: 0.8,
        fadeOut: 1.2,
        musicTail: 2,
        jCut: 0.5,
        kenBurns: true,
    },
};

/** Time jumps (ellipsis) in the continuity or the shot's intent */
const ELLIPSIS_RE =
    /elipsis|ellipsis|later|más tarde|mas tarde|después|despues|horas|hours|days|días|dias|next day|al día siguiente|time skip|salto temporal|flashback|dream|sueño|ensoñaci/i;
/** Reverie / memory → dip to white */
const DREAM_RE = /flashback|dream|sueño|ensoñaci|recuerdo|memory/i;

/** The transition overlaps the two shots at the cut (crossfades and wipes; dips and the cut do not). */
export function overlapsAtCut(transition: EdlTransition): boolean {
    return transition.type === "crossfade" || /^(slide|push|zoom|wipe|iris|inkBleed)/.test(transition.type);
}

/** EDL transition → editor transition (placement.transition); null = cut. */
export function toEditorTransition(transition: EdlTransition): { type: string; seconds: number } | null {
    if (transition.type === "cut" || !transition.seconds) return null;
    if (transition.type === "crossfade" || transition.type === "dipWhite") return { type: "dissolve", seconds: transition.seconds };
    if (transition.type === "dipBlack") return { type: "fadeBlack", seconds: transition.seconds };
    return { type: transition.type, seconds: transition.seconds };
}

function headTrimFor(model: unknown): number {
    const name = String(model || "");
    for (const [re, seconds] of HEAD_TRIM_BY_MODEL) if (re.test(name)) return seconds;
    return DEFAULT_HEAD_TRIM;
}

/** Lip-synced shot (the voice is inside the clip from second 0): the head is not trimmed. */
function isLipSyncShot(spec: ShotSpec | undefined, node: CanvasNodeData | undefined): boolean {
    const voiceMode = spec?.audio?.voiceMode ? String(spec.audio.voiceMode) : "";
    return /lipsync/i.test(voiceMode) || /skyreels/i.test(String(node?.metadata?.model || ""));
}

function hasDialogueAudio(spec: ShotSpec | undefined): boolean {
    return Boolean(spec?.dialogue?.some((line) => line.audioNodeId));
}

const round1 = (value: number) => Math.round(value * 10) / 10;

/** Duration (s) of the shot's longest synced voice (0 if none). */
function lipSyncVoiceSeconds(spec: ShotSpec | undefined, nodesById: Map<string, CanvasNodeData>): number {
    return Math.max(
        0,
        ...(spec?.dialogue || []).filter((line) => line.lipSync && line.audioNodeId).map((line) => (nodesById.get(line.audioNodeId!)?.metadata?.durationMs || 0) / 1000),
    );
}

/** Builds the project EDL with the requested style. With targetSeconds it matches the EXACT duration. */
export function buildEdl({ project, nodes, analyses, style }: { project: DirectorProject; nodes: CanvasNodeData[]; analyses: Record<string, EditAnalysis>; style: EditStyle }): Edl {
    const rules = STYLES[style] || STYLES.smooth;
    const nodesById = new Map(nodes.map((node) => [node.id, node]));
    const specsByNode = new Map((project.shots || []).map((spec) => [spec.nodeId, spec]));
    const warnings: string[] = [];
    const shots: EdlShot[] = [];
    let plannedSeconds = 0;
    let previous: { spec?: ShotSpec; analysis?: EditAnalysis; shot: EdlShot } | null = null;
    let cursor = rules.headBlack;
    /** Margin per shot to match the exact duration */
    const room: Array<{ maxOut: number; minLength: number; minIn: number }> = [];

    for (const nodeId of project.shotOrder) {
        const node = nodesById.get(nodeId);
        if (!node?.metadata?.content) continue;
        const spec = specsByNode.get(nodeId);
        const analysis = analyses[nodeId];
        const clipSeconds = analysis?.durationSeconds || (node.metadata.durationMs || 0) / 1000 || spec?.seconds || 5;
        const wanted = spec?.seconds || clipSeconds;
        plannedSeconds += wanted;
        const lipSync = isLipSyncShot(spec, node);
        // Head: model startup + initial freeze (never on synced shots: the voice starts at 0)
        let headTrim = lipSync ? 0 : Math.max(headTrimFor(node.metadata.model), analysis?.frozenHeadSeconds || 0);
        let tailTrim = Math.max(MIN_TAIL_TRIM, analysis?.degradedTailSeconds || 0);
        if (clipSeconds - headTrim - tailTrim < MIN_SHOT_SECONDS) {
            headTrim = Math.min(headTrim, Math.max(0, (clipSeconds - MIN_SHOT_SECONDS) / 2));
            tailTrim = Math.min(tailTrim, Math.max(0, (clipSeconds - MIN_SHOT_SECONDS) / 2));
        }
        const usable = Math.max(MIN_SHOT_SECONDS, clipSeconds - headTrim - tailTrim);
        const length = Math.min(wanted, usable);
        if (wanted > usable + 0.3) warnings.push(`${spec?.id || node.title}: the usable clip lasts ${round1(usable)} s and the plan asked for ${round1(wanted)} s`);

        // Useful window of the analysis (centered if it is longer than the shot)
        let inPoint = headTrim;
        if (analysis?.bestWindow && !lipSync) {
            const windowLength = analysis.bestWindow.out - analysis.bestWindow.in;
            const center = analysis.bestWindow.in + windowLength / 2;
            inPoint = windowLength >= length ? Math.max(headTrim, analysis.bestWindow.in) : Math.max(headTrim, center - length / 2);
        }
        inPoint = Math.min(inPoint, Math.max(headTrim, clipSeconds - tailTrim - length));
        let outPoint = Math.min(clipSeconds - tailTrim, inPoint + length);

        // Wan with lip sync (5/10/15 s): cuts 0.6 s after the last word
        if (lipSync && embedsReferenceAudio(node.metadata.model)) {
            const voice = lipSyncVoiceSeconds(spec, nodesById);
            if (voice > 0 && voice + 0.6 < outPoint) outPoint = Math.max(inPoint + MIN_SHOT_SECONDS, voice + 0.6);
        }
        // A shot with synchronized voice is never cut before the end of the voice
        if (lipSync) {
            const voice = lipSyncVoiceSeconds(spec, nodesById);
            if (voice > 0 && outPoint < voice + 0.3) outPoint = Math.min(clipSeconds - 0.04, voice + 0.3);
        }
        // Cut on motion: if there is a natural instant at ≤ 0.4 s from the exit, cut there
        if (analysis?.cutOnAction?.length && !lipSync) {
            const cutAt = analysis.cutOnAction
                .map((cut) => cut.t)
                .filter((t) => t > inPoint + MIN_SHOT_SECONDS && t <= clipSeconds - tailTrim && Math.abs(t - outPoint) <= 0.4)
                .sort((a, b) => Math.abs(a - outPoint) - Math.abs(b - outPoint))[0];
            if (cutAt !== undefined) outPoint = cutAt;
        }
        // Artefactos graves (≥ 4): cerca de un extremo (≤ 1,5 s) se recorta alrededor; en medio, aviso
        for (const artifact of (analysis?.artifacts || []).filter((a) => a.severity >= 4).sort((a, b) => a.t - b.t)) {
            if (artifact.t < inPoint || artifact.t > outPoint) continue;
            const fromIn = artifact.t - inPoint;
            const toOut = outPoint - artifact.t;
            if (!lipSync && toOut <= 1.5 && artifact.t - 0.2 - inPoint >= MIN_SHOT_SECONDS) {
                outPoint = artifact.t - 0.2;
                warnings.push(`${spec?.id || node.title}: cut before the artifact at ${round1(artifact.t)} s (${artifact.what})`);
            } else if (!lipSync && fromIn <= 1.5 && outPoint - (artifact.t + 0.2) >= MIN_SHOT_SECONDS) {
                inPoint = artifact.t + 0.2;
                warnings.push(`${spec?.id || node.title}: start after the artifact at ${round1(artifact.t)} s (${artifact.what})`);
            } else {
                warnings.push(`${spec?.id || node.title}: artefacto visible a ${round1(artifact.t - inPoint)} s (${artifact.what})`);
            }
        }

        // Entry transition
        let transition: EdlTransition = { type: "cut", seconds: 0 };
        let why = "corte";
        if (!previous) {
            transition = rules.fadeIn ? { type: "dipBlack", seconds: rules.fadeIn } : { type: "cut", seconds: 0 };
            why = rules.fadeIn ? "opening from black" : "primer plano";
        } else {
            const sceneChange = Boolean(spec && previous.spec && (spec.scene !== previous.spec.scene || (spec.location && previous.spec.location && spec.location !== previous.spec.location)));
            const ellipsis = Boolean(spec?.continuity && ELLIPSIS_RE.test(spec.continuity)) || Boolean(spec?.intent && ELLIPSIS_RE.test(spec.intent));
            const dream = Boolean(spec?.intent && DREAM_RE.test(spec.intent));
            const jumpCut = Boolean(
                !sceneChange &&
                    analysis?.shotSize &&
                    previous.analysis?.shotSize &&
                    analysis.shotSize === previous.analysis.shotSize &&
                    (analysis.cameraMove || "static") === "static" &&
                    (previous.analysis.cameraMove || "static") === "static" &&
                    spec?.size &&
                    previous.spec?.size &&
                    spec.size === previous.spec.size,
            );
            if (dream && style !== "cut") {
                transition = { type: "dipWhite", seconds: 0.4 };
                why = "daydream / flashback";
            } else if (sceneChange) {
                transition = rules.sceneChange;
                why = "cambio de escena";
            } else if (ellipsis) {
                transition = rules.ellipsis;
                why = "elipsis";
            } else if (jumpCut) {
                transition = rules.jumpCut;
                why = "same size and angle as the previous one (softened jump cut)";
                warnings.push(`${previous.spec?.id || "plano"} → ${spec?.id || node.title}: same shot size and static camera; consider intercutting another size`);
            }
        }
        // The transition requested in the plan (project_set_shots.shots[].transition) takes precedence
        if (previous && spec?.transition?.type) {
            const type = spec.transition.type;
            const seconds = typeof spec.transition.seconds === "number" ? spec.transition.seconds : type === "fadeBlack" ? 0.8 : 0.5;
            transition =
                type === "cut"
                    ? { type: "cut", seconds: 0 }
                    : type === "dissolve"
                      ? { type: "crossfade", seconds }
                      : type === "fadeBlack"
                        ? { type: "dipBlack", seconds }
                        : { type, seconds };
            why = `transition from the plan (${type})`;
        }
        // Never more than 25 % of the shorter of the two shots
        const shortest = Math.min(outPoint - inPoint, previous ? previous.shot.out - previous.shot.in : Number.POSITIVE_INFINITY);
        if (transition.seconds > shortest * 0.25) transition = { ...transition, seconds: round1(Math.max(0.2, shortest * 0.25)) };

        const overlap = overlapsAtCut(transition) ? transition.seconds : 0;
        const start = Math.max(0, cursor - overlap);
        // J-cut: the dialogue comes in before the image (not with a crossfade or in shots with lip sync)
        const audioLead = hasDialogueAudio(spec) && previous && rules.jCut && !lipSync ? Math.min(rules.jCut, transition.type === "crossfade" ? 0 : rules.jCut) : 0;
        const shot: EdlShot = {
            nodeId,
            shotId: spec?.id,
            in: round1(inPoint),
            out: round1(outPoint),
            start: round1(start),
            videoTrack: shots.length % 2 === 0 ? "main" : "overlay",
            transitionIn: transition,
            audioLead,
            audioTail: 0,
            kenBurns: rules.kenBurns && (analysis?.cameraMove || "") === "static" && !hasDialogueAudio(spec) ? { from: 1, to: 1.05 } : undefined,
            why,
        };
        shots.push(shot);

        // Margin for the exact duration: lengthen up to the useful end (without going past a degraded tail or a severe artifact);
        // shorten without dropping below 1.2 s or cutting a synchronized voice
        const voice = lipSync ? lipSyncVoiceSeconds(spec, nodesById) : 0;
        const artifactLimits = (analysis?.artifacts || []).filter((a) => a.severity >= 4 && a.t > shot.out).map((a) => a.t - 0.2);
        const maxOut = Math.min(clipSeconds - Math.max(0.05, analysis?.degradedTailSeconds || 0), ...artifactLimits);
        room.push({ maxOut: Math.max(shot.out, maxOut), minLength: Math.max(MIN_SHOT_SECONDS, voice ? voice + 0.3 - shot.in : 0), minIn: lipSync ? shot.in : 0 });

        cursor = start + (shot.out - shot.in);
        previous = { spec, analysis, shot };
    }

    const targetSeconds = project.targetSeconds && project.targetSeconds > 0 ? project.targetSeconds : 0;
    if (targetSeconds && shots.length) {
        // Repositions the shots in order with their overlaps and returns the end of the edit
        const layout = () => {
            let end = rules.headBlack;
            for (const shot of shots) {
                const overlap = overlapsAtCut(shot.transitionIn) ? shot.transitionIn.seconds : 0;
                shot.start = Math.max(0, end - overlap);
                end = shot.start + (shot.out - shot.in);
            }
            return end;
        };
        // 1) Distributes the difference among the shots according to their margin (several passes)
        for (let pass = 0; pass < 6; pass++) {
            const diff = targetSeconds - layout();
            if (Math.abs(diff) < 0.01) break;
            const margins = shots.map((shot, i) => (diff > 0 ? Math.max(0, room[i].maxOut - shot.out) : Math.max(0, shot.out - shot.in - room[i].minLength)));
            const totalMargin = margins.reduce((sum, margin) => sum + margin, 0);
            if (totalMargin < 0.01) break;
            const factor = Math.min(1, Math.abs(diff) / totalMargin);
            shots.forEach((shot, i) => {
                shot.out += Math.sign(diff) * margins[i] * factor;
            });
        }
        // 2) Duration still missing: part of the trimmed head is recovered (except lip sync)
        let missing = targetSeconds - layout();
        if (missing > 0.01) {
            const heads = shots.map((shot, i) => Math.max(0, shot.in - room[i].minIn));
            const totalHeads = heads.reduce((sum, head) => sum + head, 0);
            if (totalHeads > 0.01) {
                const factor = Math.min(1, missing / totalHeads);
                shots.forEach((shot, i) => {
                    shot.in -= heads[i] * factor;
                });
                warnings.push("Exact duration: part of the trimmed head of some shots has been recovered");
            }
            missing = targetSeconds - layout();
        }
        // 3) Still missing: the crossfades become cuts (they stop overlapping)
        if (missing > 0.01)
            for (const shot of shots) {
                if (missing <= 0.01) break;
                if (shot.transitionIn.type === "crossfade") {
                    missing -= shot.transitionIn.seconds;
                    shot.transitionIn = { type: "cut", seconds: 0 };
                    shot.why = `${shot.why} → cut (exact duration)`;
                }
            }
        // Rounds to hundredths (with tenths ~0.6 s was lost) and the residue goes to the shot with the largest margin
        const round2 = (value: number) => Math.round(value * 100) / 100;
        for (const shot of shots) {
            shot.out = round2(shot.out);
            shot.in = round2(shot.in);
        }
        const residual = round2(targetSeconds - layout());
        if (Math.abs(residual) >= 0.05) {
            const best = shots
                .map((shot, i) => ({ i, room: residual > 0 ? room[i].maxOut - shot.out : shot.out - shot.in - room[i].minLength }))
                .sort((a, b) => b.room - a.room)[0];
            if (best && best.room >= Math.abs(residual) - 0.001) shots[best.i].out = round2(shots[best.i].out + residual);
        }
        const total = layout();
        for (const shot of shots) shot.start = round2(shot.start);
        if (Math.abs(total - targetSeconds) >= 0.05)
            warnings.push(
                `Could not match the exact duration: ${round1(total)} s frente a ${targetSeconds} s. The clips do not have enough usable material (frozen or degraded tails): regenerate the most trimmed shot or lengthen another one.`,
            );
        // Exact duration: no trailing black or musical tail (the music is trimmed at targetSeconds)
        return {
            at: Date.now(),
            style,
            shots,
            totalSeconds: Math.abs(total - targetSeconds) < 0.05 ? targetSeconds : round1(total),
            plannedSeconds: round1(plannedSeconds),
            headBlackSeconds: rules.headBlack,
            tailBlackSeconds: 0,
            musicTailSeconds: 0,
            targetSeconds,
            warnings,
        };
    }

    const end = cursor;
    const totalSeconds = round1(end + rules.tailBlack);
    if (plannedSeconds && Math.abs(end - rules.headBlack - plannedSeconds) > plannedSeconds * 0.1)
        warnings.push(`Assembled duration ${round1(end - rules.headBlack)} s frente a ${round1(plannedSeconds)} s previstos`);
    return {
        at: Date.now(),
        style,
        shots,
        totalSeconds,
        plannedSeconds: round1(plannedSeconds),
        headBlackSeconds: rules.headBlack,
        tailBlackSeconds: rules.tailBlack,
        musicTailSeconds: rules.musicTail,
        warnings,
    };
}

/**
 * Opacity keys (t relative to the start of the clip) of shot `index`: in/out of crossfades on the overlay track,
 * dips to black/white (half in each shot; the whole opening in the first one) and closing fade of the last shot.
 */
export function opacityKeysForShot(edl: Edl, index: number): Array<{ t: number; v: number }> {
    const shot = edl.shots[index];
    const next = edl.shots[index + 1];
    const length = shot.out - shot.in;
    const keys: Array<{ t: number; v: number }> = [];
    const incoming = shot.transitionIn;
    if (incoming.type === "crossfade" && shot.videoTrack === "overlay") keys.push({ t: 0, v: 0 }, { t: incoming.seconds, v: 1 });
    else if (incoming.type === "dipBlack" || incoming.type === "dipWhite") keys.push({ t: 0, v: 0 }, { t: index === 0 ? incoming.seconds : incoming.seconds / 2, v: 1 });
    if (next) {
        const outgoing = next.transitionIn;
        if (outgoing.type === "crossfade" && shot.videoTrack === "overlay") keys.push({ t: Math.max(0, length - outgoing.seconds), v: 1 }, { t: length, v: 0 });
        else if (outgoing.type === "dipBlack" || outgoing.type === "dipWhite") keys.push({ t: Math.max(0, length - outgoing.seconds / 2), v: 1 }, { t: length, v: 0 });
    } else if (edl.tailBlackSeconds > 0 || edl.targetSeconds) {
        const fade = Math.min(length / 2, edl.style === "cinematic" ? 1.2 : 0.8);
        keys.push({ t: Math.max(0, length - fade), v: 1 }, { t: length, v: 0 });
    }
    return keys;
}

/** Readable EDL list for the Director's message (one shot per line). */
export function describeEdl(edl: Edl, titles: Record<string, string>): string {
    return edl.shots
        .map((shot, i) => {
            const transition = shot.transitionIn.type === "cut" ? "corte" : `${shot.transitionIn.type} ${shot.transitionIn.seconds}s`;
            const extras = [shot.audioLead ? `J-cut ${shot.audioLead}s` : "", shot.kenBurns ? "Ken Burns" : ""].filter(Boolean).join(", ");
            return `${String(i + 1).padStart(2, "0")} ${shot.shotId || titles[shot.nodeId] || shot.nodeId}: ${shot.in}–${shot.out}s (${Math.round((shot.out - shot.in) * 10) / 10}s) · ${transition} (${shot.why})${extras ? ` · ${extras}` : ""}`;
        })
        .join("\n");
}
