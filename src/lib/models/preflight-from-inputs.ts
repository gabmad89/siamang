// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Bridge between what is connected to a node (NodeGenerationInput) and the pre-check + model suggestion.
import type { NodeGenerationInput } from "@/components/canvas/canvas-node-generation";
import { bareModelName, findModelCapabilities, incompatibilities, type ModelCapabilities, type ReferenceSummary } from "@/lib/models/model-capabilities";
import { runPreflight, type PreflightImage, type PreflightIssue, type PreflightVideo } from "@/lib/models/preflight";
import { selectableModelsByCapability, type AiConfig } from "@/stores/use-config-store";

export type PreflightResult = { caps: ModelCapabilities | null; issues: PreflightIssue[]; suggestions: string[]; refs: ReferenceSummary };

export function summarizeInputs(inputs: NodeGenerationInput[]): ReferenceSummary {
    const roles = inputs.map((i) => i.image?.role).filter((role): role is string => Boolean(role));
    return { images: inputs.filter((i) => i.image).length, videos: inputs.filter((i) => i.video).length, audios: inputs.filter((i) => i.audio).length, roles: roles.length ? roles : undefined };
}

export function preflightFromInputs(kind: "image" | "video", config: AiConfig, inputs: NodeGenerationInput[]): PreflightResult {
    const caps = findModelCapabilities(config.model, kind);
    const images: PreflightImage[] = inputs.filter((i) => i.image).map((i) => ({ name: i.title || i.image!.name, width: i.image!.width, height: i.image!.height, bytes: i.image!.bytes, mimeType: i.image!.type, role: i.image!.role, subject: i.image!.subject }));
    const videos: PreflightVideo[] = inputs.filter((i) => i.video).map((i) => ({ name: i.title || i.video!.name, durationMs: i.video!.durationMs, bytes: i.video!.bytes, mimeType: i.video!.type }));
    const audios = inputs.filter((i) => i.audio).map((i) => ({ name: i.title || i.audio!.name, durationMs: i.audio!.durationMs }));
    const seconds = kind === "video" ? Number(config.videoSeconds) || undefined : undefined;
    const issues = runPreflight({ kind, caps, images, videos, audios, seconds, resolution: config.vquality, size: config.size, count: kind === "image" ? Number(config.count) || undefined : undefined, background: kind === "image" ? config.background : undefined });
    const refs = summarizeInputs(inputs);
    return { caps, issues, suggestions: suggestCompatibleModels(config, kind, refs, config.model), refs };
}

/** Provider models (same type) that accept the connected references, best first. */
export function suggestCompatibleModels(config: AiConfig, kind: "image" | "video", refs: ReferenceSummary, current?: string): string[] {
    const currentName = bareModelName(current || "").toLowerCase();
    const scored = selectableModelsByCapability(config, kind)
        .map((model) => ({ model, caps: findModelCapabilities(model, kind) }))
        .filter(({ model, caps }) => caps && bareModelName(model).toLowerCase() !== currentName && incompatibilities(caps, refs).length === 0)
        .map(({ model, caps }) => {
            let score = caps!.exact ? 2 : 0;
            if (refs.videos && caps!.video) score += 3 + (caps!.family === "klingOmni" ? 2 : 0);
            if (refs.images && caps!.image?.max) score += Math.min(3, caps!.image.max / 2) + (caps!.image.max >= refs.images ? 1 : 0);
            if (refs.audios && caps!.audio) score += 2;
            return { model, score };
        })
        .sort((a, b) => b.score - a.score);
    const seen = new Set<string>();
    return scored.map(({ model }) => bareModelName(model)).filter((name) => (seen.has(name) ? false : (seen.add(name), true)));
}
