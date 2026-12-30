// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// CONCRETE regeneration request for the Director (↻ on a shot, “Regenerate selected”, “Regenerate with the Director”).
// Per shot: nodeId, model, duration, current prompt, actually connected references (read from the canvas
// connections) and keyframe, planned framing/action, review errors < 7 and, for each failing character, the
// LITERAL identity and wardrobe block from the bible, the references already connected and those still to connect; plus setting,
// framing, wardrobe and count. Ends with the exact steps (texts `director.qc.fix.*`).
import i18n from "@/i18n";
import type { CanvasAgentSnapshot } from "@/lib/canvas/canvas-agent-ops";
import { describeQcIssues } from "@/lib/director/continuity-check";
import type { BibleCharacter, DirectorProject } from "@/stores/use-director-store";
import type { CanvasNodeData } from "@/types/canvas";

const normalize = (text: string) => text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Matches the review subject with a bible character by name (“Rocky (puppy)” → rocky). */
export function matchCharacter(subject: string, characters: BibleCharacter[]): BibleCharacter | undefined {
    const wanted = normalize(subject);
    return characters.find((c) => wanted === normalize(c.name)) || characters.find((c) => wanted.includes(normalize(c.name)) || normalize(c.name).includes(wanted.split(/[\s(]/)[0] || "\0"));
}

/** Nodes connected as input to `nodeId` (its real references). */
function incomingNodes(snapshot: CanvasAgentSnapshot, nodeId: string): CanvasNodeData[] {
    return snapshot.connections
        .filter((connection) => connection.toNodeId === nodeId)
        .map((connection) => snapshot.nodes.find((node) => node.id === connection.fromNodeId))
        .filter((node): node is CanvasNodeData => !!node);
}

const refLabel = (node: CanvasNodeData) => `[${node.id}] «${node.title}»${node.metadata?.referenceRole ? ` (${node.metadata.referenceRole}${node.metadata.referenceSubject ? ` · ${node.metadata.referenceSubject}` : ""})` : ""}`;

/** Brief block for a shot. */
export function shotFixBlock(project: DirectorProject, snapshot: CanvasAgentSnapshot, nodeId: string): string {
    const t = (key: string, options?: Record<string, unknown>) => i18n.t(`director.qc.fix.${key}`, options);
    const node = snapshot.nodes.find((n) => n.id === nodeId);
    if (!node) return `- nodeId ${nodeId}: ${t("missingNode")}`;
    const spec = project.shots?.find((shot) => shot.nodeId === nodeId);
    const qc = project.qc?.[nodeId];
    const refs = incomingNodes(snapshot, nodeId);
    const characters = project.bible?.characters || [];
    const locations = project.bible?.locations || [];
    const lines: string[] = [];
    lines.push(`### ${node.title} — nodeId ${nodeId}${node.metadata?.model ? ` · ${t("model")} ${node.metadata.model}` : ""}${spec?.seconds ? ` · ${spec.seconds} s` : ""}${spec?.size ? ` · ${spec.size}` : ""}`);
    lines.push(`${t("prompt")}: "${String(node.metadata?.prompt || "").slice(0, 900)}"`);
    lines.push(`${t("refs")}: ${refs.length ? refs.map(refLabel).join(", ") : t("none")}${spec?.keyframeNodeId ? ` · ${t("keyframe")} [${spec.keyframeNodeId}]` : ""}`);
    if (spec?.camera || spec?.action) lines.push(`${t("planned")}: ${[spec.size, spec.camera, spec.action].filter(Boolean).join(" · ")}`);
    lines.push(`${t("issues")}: ${qc ? describeQcIssues(qc) : t("none")}`);
    const connected = new Set(refs.map((ref) => ref.id));
    const seen = new Set<string>();
    for (const item of qc?.identity || []) {
        if (item.score >= 7) continue;
        const character = matchCharacter(item.subject, characters);
        if (!character || seen.has(character.id)) continue;
        seen.add(character.id);
        const all = [character.masterNodeId, ...character.refNodeIds].filter((id): id is string => !!id);
        const missing = all.filter((id) => !connected.has(id) && snapshot.nodes.some((n) => n.id === id));
        const ok = all.filter((id) => connected.has(id));
        lines.push(`  • ${t("fixCharacter", { name: character.name, id: character.id, score: item.score })}`);
        lines.push(`    ${t("identity")}: "${character.identity}"${character.wardrobe ? ` · ${t("wardrobe")}: "${character.wardrobe}"` : ""}`);
        if (ok.length) lines.push(`    ${t("refsOk", { ids: ok.map((id) => `[${id}]`).join(" ") })}`);
        if (missing.length) lines.push(`    ${t("refsMissing", { ids: missing.map((id) => `[${id}]`).join(" "), id: character.id })}`);
        if (!all.length) lines.push(`    ${t("refsNone", { name: character.name })}`);
    }
    if (qc?.location !== undefined && qc.location < 7) {
        const location = locations.find((l) => l.id === spec?.location) || locations[0];
        if (location) lines.push(`  • ${t("fixLocation", { name: location.name, score: qc.location, description: location.description, lighting: location.lighting || "", ids: location.refNodeIds.map((id) => `[${id}]`).join(" ") || "-" })}`);
    }
    if (qc?.framing !== undefined && qc.framing < 7) lines.push(`  • ${t("fixFraming", { score: qc.framing, camera: [spec?.size, spec?.camera].filter(Boolean).join(" · ") || "-" })}`);
    if (qc?.wardrobe !== undefined && qc.wardrobe < 7) lines.push(`  • ${t("fixWardrobe", { score: qc.wardrobe })}`);
    if (qc?.charactersExpected && qc.charactersSeen !== undefined && qc.charactersSeen !== qc.charactersExpected) lines.push(`  • ${t("fixCount", { seen: qc.charactersSeen, expected: qc.charactersExpected, names: (spec?.characters || []).map((id) => characters.find((c) => c.id === id)?.name || id).join(", ") })}`);
    return lines.join("\n");
}

/** Full brief for one or more shots (no open canvas: just the list of nodeId). */
export function buildRegenerateRequest(project: DirectorProject, snapshot: CanvasAgentSnapshot | null | undefined, nodeIds: string[]): string {
    const t = (key: string, options?: Record<string, unknown>) => i18n.t(`director.qc.fix.${key}`, options);
    if (!snapshot) return `${t("header", { count: nodeIds.length })}\n${nodeIds.map((id) => `- nodeId ${id}`).join("\n")}\n${t("steps")}`;
    return [t("header", { count: nodeIds.length }), ...nodeIds.map((id) => shotFixBlock(project, snapshot, id)), t("steps")].join("\n\n");
}
