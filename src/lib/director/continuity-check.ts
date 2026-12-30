// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Continuity check of a generated shot against the project's bible.
//  · Deterministic: the node has content, duration ≥ requested − 0.25 s, plan format.
//  · Probabilistic: a vision model compares frames (start/middle/end) with the canonical portraits and scores
//    identity, number of characters, wardrobe, setting and style. It is an estimate: 7/10 threshold and human review possible.
import i18n from "@/i18n";
import { parseLooseJson } from "@/lib/director/loose-json";
import { captureImageFrame, captureVideoFrames } from "@/lib/vision/capture-frames";
import { requestImageQuestion, type AiTextMessage } from "@/services/api/image";
import { resolveModelForCapability, useConfigStore } from "@/stores/use-config-store";
import { currentDirectorProject, useDirectorStore, type BibleCharacter, type DirectorCanvasApi, type ShotQc, type ShotSpec } from "@/stores/use-director-store";
import { CanvasNodeType, type CanvasNodeData } from "@/types/canvas";

export const QC_PASS_SCORE = 7;

/** The vision model's JSON responses are repaired (fences, commas, truncation) before being deemed wrong. */
const parseJson = parseLooseJson;

/**
 * Wide / aerial / establishing shot, or detail/insert without a face: facial identity can't be checked and must not
 * block the assembly.
 */
export function isWideShot(spec?: ShotSpec): boolean {
    const text = `${spec?.size || ""} ${spec?.camera || ""}`;
    if (!text.trim()) return false;
    // Detail / insert (hands, object…) with no face: there is no face to compare
    if (/\b(PD|PPP|detalle|detail|insert|macro|ECU|extreme close)\b/i.test(text) && !/\b(rostro|cara|face|ojos|eyes)\b/i.test(text)) return true;
    if (/\b(PP|PM|PMC|close|medium|medio|primer(?:ísimo)? plano)\b/i.test(text) && !/\bgran\b/i.test(text)) return false;
    return /\b(PG|GPG|PGL|wide|general|aéreo|aerial|establishing|establecimiento|drone|dron|extreme long|long shot|master)\b/i.test(text);
}

const num = (value: unknown, fallback = 0) => (typeof value === "number" && Number.isFinite(value) ? value : Number(value) || fallback);

/** Deterministic checks (no model): content, duration and format. */
export function technicalCheck(node: CanvasNodeData, spec?: ShotSpec): string[] {
    const problems: string[] = [];
    if (!node.metadata?.content) problems.push("noContent");
    const wanted = spec?.seconds || Number(node.metadata?.seconds) || 0;
    const actual = (node.metadata?.durationMs || 0) / 1000;
    // Tolerance: 1 s or 25 % of what was requested (models round the duration and the edit trims head and tail)
    if (wanted && actual && actual < wanted - Math.max(1, wanted * 0.25)) problems.push(`short:${actual.toFixed(1)}/${wanted}`);
    return problems;
}

/**
 * Evaluates a shot with the vision model. `characters` = characters from the bible that should appear (with canonical portrait).
 * Returns null if there is nothing to compare (no bible and no frames).
 */
export async function reviewShot(node: CanvasNodeData, api: DirectorCanvasApi, characters: BibleCharacter[], spec?: ShotSpec, signal?: AbortSignal): Promise<ShotQc> {
    const config = useConfigStore.getState().config;
    const model = resolveModelForCapability(config, undefined, "text");
    if (!model) throw new Error(i18n.t("canvas.shotPrompt.noModel"));
    if (!node.metadata?.content) throw new Error("noContent");
    const nodes = api.getSnapshot().nodes;
    const frames = node.type === CanvasNodeType.Video ? (await captureVideoFrames(node.metadata.content, [0.02, 0.5, 0.95])).frames : [await captureImageFrame(node.metadata.content)];
    const refs: Array<{ subject: string; dataUrl: string }> = [];
    for (const character of characters) {
        const master = nodes.find((n) => n.id === (character.masterNodeId || character.refNodeIds[0]));
        if (master?.metadata?.content && master.type === CanvasNodeType.Image) refs.push({ subject: character.name, dataUrl: await captureImageFrame(master.metadata.content) });
    }
    const content: AiTextMessage["content"] = [];
    refs.forEach((ref) => content.push({ type: "text", text: `REFERENCE portrait of character "${ref.subject}":` }, { type: "image_url", image_url: { url: ref.dataUrl } }));
    frames.forEach((frame, index) => content.push({ type: "text", text: `SHOT frame ${index + 1} of ${frames.length}${index === 0 ? " (start)" : index === frames.length - 1 ? " (end)" : " (middle)"}:` }, { type: "image_url", image_url: { url: frame } }));
    const expected = characters.map((c) => c.name);
    const brief = [spec?.action ? `Planned action: ${spec.action}` : "", spec?.size || spec?.camera ? `Planned framing: ${[spec?.size, spec?.camera].filter(Boolean).join(", ")}` : "", spec?.continuity ? `Continuity notes: ${spec.continuity}` : ""].filter(Boolean).join("\n");
    const system = `You are a film continuity supervisor checking an AI-generated shot against the project bible. Compare the SHOT frames with the REFERENCE portraits. Expected characters in this shot: ${expected.length ? expected.join(", ") : "none (no identifiable person is required; return an empty identity list)"}.
${brief}
Reply ONLY with JSON: {"identity":[{"subject":"<name>","score":0-10,"issues":"<short>"}], "charactersSeen": <int>, "wardrobe": 0-10, "location": 0-10, "style": 0-10, "framing": 0-10, "notes": "<one line>"}.
Scoring: identity 10 = unmistakably the same person (face, hair, skin tone, build) in every frame; 7 = same person with minor drift; ≤4 = different person or face changes between frames. wardrobe: same clothes/accessories as the portrait (10) vs changed (≤4). location/style: internal consistency of the frames (start/middle/end) and plausibility with the planned setting. framing: matches the planned framing/action. Be strict and concrete.`;
    const messages: AiTextMessage[] = [
        { role: "system", content: system },
        { role: "user", content },
    ];
    const answer = await requestImageQuestion({ ...config, model, textModel: model }, messages, () => undefined, { signal });
    const data = parseJson(answer);
    const identity = Array.isArray(data.identity) ? (data.identity as Array<Record<string, unknown>>).map((item) => ({ subject: String(item.subject || ""), score: num(item.score), issues: String(item.issues || "") })) : [];
    const seen = data.charactersSeen === undefined ? undefined : num(data.charactersSeen);
    // In wide/aerial shots the face is not identifiable: identity, count and wardrobe are indicative, they do not block.
    const wide = isWideShot(spec);
    const identityOk = wide || !expected.length || identity.every((item) => item.score >= QC_PASS_SCORE);
    // More people than expected (extras, background) does not fail; fewer does
    const countOk = wide || seen === undefined || !expected.length || seen >= expected.length;
    const wardrobe = data.wardrobe === undefined ? undefined : num(data.wardrobe);
    const wardrobeOk = wide || !expected.length || wardrobe === undefined || wardrobe >= QC_PASS_SCORE - 1;
    const result: ShotQc = {
        at: Date.now(),
        contentKey: node.metadata?.storageKey || node.metadata?.content,
        pass: identityOk && countOk && wardrobeOk,
        identity: expected.length ? identity : [],
        charactersSeen: seen,
        charactersExpected: expected.length || undefined,
        wardrobe,
        location: data.location === undefined ? undefined : num(data.location),
        style: data.style === undefined ? undefined : num(data.style),
        framing: data.framing === undefined ? undefined : num(data.framing),
        notes: String(data.notes || ""),
        model,
    };
    return result;
}

/** Characters from the bible that should appear in the shot (per the plan; if there is no plan, all of those with a portrait). */
export function charactersForShot(nodeId: string): { characters: BibleCharacter[]; spec?: ShotSpec } {
    const project = currentDirectorProject();
    const bible = project?.bible;
    const spec = project?.shots?.find((shot) => shot.nodeId === nodeId);
    if (!bible) return { characters: [], spec };
    // With a plan: only the listed characters (an empty list means "no recognizable character", e.g. a wide crowd shot).
    // Without a plan: all of those with a portrait.
    const ids = spec ? spec.characters || [] : undefined;
    const characters = bible.characters.filter((c) => (ids ? ids.includes(c.id) || ids.includes(c.name) : true) && (c.masterNodeId || c.refNodeIds.length));
    return { characters, spec };
}

/** Revisions in progress per node + content: two simultaneous requests for the same shot share the same revision. */
const inFlight = new Map<string, Promise<ShotQc>>();

/** Runs the check for a shot and saves it to the project. Returns the result. */
export function runShotQc(nodeId: string, api: DirectorCanvasApi): Promise<ShotQc> {
    const node = api.getSnapshot().nodes.find((n) => n.id === nodeId);
    const key = `${nodeId}|${node?.metadata?.storageKey || node?.metadata?.content || ""}`;
    const pending = inFlight.get(key);
    if (pending) return pending;
    const promise = runShotQcNow(nodeId, api).finally(() => inFlight.delete(key));
    inFlight.set(key, promise);
    return promise;
}

async function runShotQcNow(nodeId: string, api: DirectorCanvasApi): Promise<ShotQc> {
    const state = useDirectorStore.getState();
    const project = currentDirectorProject(state);
    if (!project) throw new Error("no-project");
    const node = api.getSnapshot().nodes.find((n) => n.id === nodeId);
    if (!node) throw new Error("Node not found: " + nodeId);
    const { characters, spec } = charactersForShot(nodeId);
    const technical = technicalCheck(node, spec);
    if (technical.includes("noContent")) throw new Error("noContent");
    // With no characters to compare, the vision model is not called: the shot passes (only the technical checks count)
    const result: ShotQc = characters.length
        ? await reviewShot(node, api, characters, spec)
        : { at: Date.now(), contentKey: node.metadata?.storageKey || node.metadata?.content, pass: true, identity: [], notes: i18n.t("director.qc.noCharacters", { defaultValue: "no characters: identity not reviewed" }) };
    if (technical.length) {
        result.pass = false;
        result.notes = `${technical.join(", ")}${result.notes ? " · " + result.notes : ""}`;
    }
    // Note that updates itself: if the content changed, the previous note is saved and the version goes up
    const previous = currentDirectorProject()?.qc?.[nodeId];
    if (previous && previous.contentKey !== result.contentKey) {
        result.previousScore = qcGrade(previous).score;
        result.version = (previous.version || 1) + 1;
    } else if (previous) {
        result.previousScore = previous.previousScore;
        result.version = previous.version || 1;
    } else result.version = 1;
    useDirectorStore.getState().updateProject(project.id, { qc: { ...(currentDirectorProject()?.qc || {}), [nodeId]: result } });
    return result;
}

export type QcLevel = "fail" | "weak" | "good";

/**
 * Traffic light for a reviewed shot: the note is the WORST score (identity per character, wardrobe, setting, style,
 * framing; no scores = 10). Red 0–4 · orange 5–6 · green 7–10 (7 matches the editing threshold).
 */
export function qcGrade(result: ShotQc): { level: QcLevel; score: number } {
    const scores = [...result.identity.map((item) => item.score), result.wardrobe, result.location, result.style, result.framing].filter((value): value is number => typeof value === "number" && Number.isFinite(value));
    const score = scores.length ? Math.min(...scores) : 10;
    return { level: score <= 4 ? "fail" : score <= 6 ? "weak" : "good", score };
}

/** Only what is below the threshold (< 7) and the notes: basis for the regeneration request. */
export function describeQcIssues(result: ShotQc): string {
    const parts = result.identity.filter((item) => item.score < QC_PASS_SCORE).map((item) => `${item.subject} ${item.score}/10${item.issues ? ` (${item.issues})` : ""}`);
    if (result.charactersExpected && result.charactersSeen !== undefined && result.charactersSeen !== result.charactersExpected) parts.push(i18n.t("director.qc.count", { seen: result.charactersSeen, expected: result.charactersExpected }));
    if (result.wardrobe !== undefined && result.wardrobe < QC_PASS_SCORE) parts.push(`${i18n.t("director.qc.wardrobe")} ${result.wardrobe}/10`);
    if (result.location !== undefined && result.location < QC_PASS_SCORE) parts.push(`${i18n.t("director.qc.location")} ${result.location}/10`);
    if (result.framing !== undefined && result.framing < QC_PASS_SCORE) parts.push(`${i18n.t("director.qc.framing")} ${result.framing}/10`);
    if (result.notes) parts.push(result.notes);
    return parts.join(" · ") || describeQc(result);
}

/** Readable summary of a result (system messages and tool responses). */
export function describeQc(result: ShotQc): string {
    const parts = result.identity.map((item) => `${item.subject} ${item.score}/10${item.issues ? ` (${item.issues})` : ""}`);
    if (result.charactersExpected && result.charactersSeen !== undefined && result.charactersSeen !== result.charactersExpected) parts.push(i18n.t("director.qc.count", { seen: result.charactersSeen, expected: result.charactersExpected }));
    if (result.wardrobe !== undefined) parts.push(`${i18n.t("director.qc.wardrobe")} ${result.wardrobe}/10`);
    if (result.notes) parts.push(result.notes);
    return parts.join(" · ");
}
