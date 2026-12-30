// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// AI Assembler · per-shot analysis: each clip is downscaled in the browser (≤480 px, 8 fps, no audio) and sent to Gemini via the
// formato nativo de Media Gateway (`POST {base}/v1beta/models/{m}:generateContent`, `inlineData video/mp4` + `videoMetadata.fps: 5`).
// Returns duration, frozen head, degraded tail, best window, cuts in motion, artifacts, shot size and
// camera movement. It is stored in `project.editAnalysis[nodeId]` (content cache; retried if it errored).
import axios from "axios";

import { parseLooseJson } from "@/lib/director/loose-json";
import { shrinkVideoForAnalysis } from "@/lib/media/trim-video";
import { nodeContentToBlob } from "@/lib/timeline-inbox";
import { modelOptionName, resolveModelRequestConfig, selectableModelsByCapability, useConfigStore, type AiConfig } from "@/stores/use-config-store";
import { currentDirectorProject, useDirectorStore, type DirectorCanvasApi, type EditAnalysis, type ShotSpec } from "@/stores/use-director-store";
import type { CanvasNodeData } from "@/types/canvas";

export type { EditAnalysis };

/** Assembly analysis model: Gemini with video input, the fastest available. */
export function findEditAnalysisModel(config: AiConfig = useConfigStore.getState().config): string | null {
    const models = selectableModelsByCapability(config, "text");
    const preferred = ["gemini-3.8-flash", "gemini-3.7-flash", "gemini-3.6-flash", "gemini-3.5-flash", "gemini-3-flash-preview", "gemini-2.5-flash", "gemini-3.1-pro-preview", "gemini-3-pro-preview"];
    for (const name of preferred) {
        const hit = models.find((value) => modelOptionName(value).toLowerCase() === name);
        if (hit) return hit;
    }
    return models.find((value) => /^gemini-(2\.5|3)/i.test(modelOptionName(value)) && !/image|omni|nothinking|thinking|lite/i.test(modelOptionName(value))) || null;
}

async function blobToBase64(blob: Blob): Promise<string> {
    const buffer = await blob.arrayBuffer();
    let binary = "";
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return btoa(binary);
}

/** Gemini sometimes returns times like "00:06" or "6.5s": accepts numbers, “6.5s” and “mm:ss”. */
const parseSeconds = (value: unknown, fallback = 0): number => {
    if (typeof value === "number") return Number.isFinite(value) ? value : fallback;
    const text = String(value ?? "")
        .trim()
        .replace(/s(ec(onds?)?)?$/i, "")
        .trim();
    if (/^\d{1,2}:\d{1,2}(\.\d+)?$/.test(text)) {
        const [minutes, seconds] = text.split(":");
        return parseInt(minutes, 10) * 60 + parseFloat(seconds);
    }
    const parsed = parseFloat(text);
    return Number.isFinite(parsed) ? parsed : fallback;
};
const num = (value: unknown, fallback = 0) => parseSeconds(value, fallback);

const SHOT_SIZE_CODES: Array<[RegExp, string]> = [
    [/extreme close|^ecu$/i, "ECU"],
    [/medium close|^mcu$/i, "MCU"],
    [/close|^cu$/i, "CU"],
    [/medium long|^mls$/i, "MLS"],
    [/extreme long|extreme wide|^els$/i, "ELS"],
    [/medium|^ms$/i, "MS"],
    [/long|wide|^ls$/i, "LS"],
];
/** Normalizes shot size (“medium shot” → MS). */
const shotSizeCode = (value: unknown): string | undefined => {
    const text = String(value || "").trim();
    if (!text) return undefined;
    for (const [pattern, code] of SHOT_SIZE_CODES) if (pattern.test(text)) return code;
    return text.toUpperCase().slice(0, 4);
};

const parseJson = parseLooseJson;

function contentKeyOf(node: CanvasNodeData) {
    return node.metadata?.storageKey || node.metadata?.content;
}

/** Analyzes a shot (no in-memory cache; the project's is respected if the content didn't change and it didn't error). */
async function analyzeShot(node: CanvasNodeData, spec: ShotSpec | undefined, signal?: AbortSignal): Promise<EditAnalysis> {
    const contentKey = contentKeyOf(node);
    const cached = currentDirectorProject()?.editAnalysis?.[node.id];
    if (cached && cached.contentKey === contentKey && !cached.error) return cached;
    const config = useConfigStore.getState().config;
    const model = findEditAnalysisModel(config);
    const fallbackSeconds = (node.metadata?.durationMs || 0) / 1000 || spec?.seconds || 5;
    const base: EditAnalysis = { at: Date.now(), contentKey, model: model || undefined, durationSeconds: fallbackSeconds, frozenHeadSeconds: 0, degradedTailSeconds: 0, cutOnAction: [], artifacts: [] };
    if (!model || !node.metadata?.content) return { ...base, error: model ? "no-content" : "no-model" };
    try {
        const original = await nodeContentToBlob(node.metadata.content, node.metadata.mimeType || "video/mp4");
        // Downscale capped at 25 s: if it takes longer, the original is sent
        const reduced = await Promise.race([shrinkVideoForAnalysis(original), new Promise<Blob>((resolve) => window.setTimeout(() => resolve(original), 25000))]);
        const data = await blobToBase64(reduced);
        const request = resolveModelRequestConfig(config, model);
        const startedAt = Date.now();
        console.info(`[Utopia] assembly analysis ${node.id}: ${request.model}, original ${(original.size / 1e6).toFixed(1)} MB → enviado ${(reduced.size / 1e6).toFixed(2)} MB`);
        const root = request.baseUrl.replace(/\/+$/, "").replace(/\/v\d+$/, "");
        const planned = spec?.seconds ? `Planned duration in the edit: ${spec.seconds} s.` : "";
        const action = spec?.action ? `Planned action: "${spec.action}".` : "";
        const prompt = `You are a film editor preparing an AI-generated clip for the cut. Watch the whole clip. ${planned} ${action}
Reply ONLY with JSON. Every time value is a plain number of seconds with one decimal (e.g. 2.4), never mm:ss, measured from the start of the clip:
{"durationSeconds":n,"frozenHeadSeconds":n,"degradedTailSeconds":n,"bestWindow":{"in":s,"out":s,"why":"<why this window>"},"cutOnAction":[{"t":s,"what":"<movement that makes a natural cut point>"}],"artifacts":[{"t":s,"severity":1-5,"what":""}],"shotSize":"<ECU|CU|MCU|MS|MLS|LS|ELS>","cameraMove":"<static|pan|tilt|dolly|handheld|zoom|orbit|crane>"}
frozenHeadSeconds = seconds at the start with no motion or a warm-up/morph before the action settles (0 if clean). degradedTailSeconds = seconds at the end where the image collapses, freezes or loops (0 if clean). bestWindow = the continuous window of the planned duration (or the whole clip if it is shorter) that best shows the planned action with the fewest artifacts. cutOnAction = up to 4 instants where a cut on movement would feel natural. Be precise with timestamps.`;
        const response = await axios.post(
            `${root}/v1beta/models/${encodeURIComponent(request.model)}:generateContent`,
            {
                contents: [{ role: "user", parts: [{ text: prompt }, { inlineData: { mimeType: "video/mp4", data }, videoMetadata: { fps: 5 } }] }],
                generationConfig: { temperature: 0.2 },
            },
            { headers: { Authorization: `Bearer ${request.apiKey}`, "Content-Type": "application/json" }, signal, timeout: 150000 },
        );
        const text = String(response.data?.candidates?.[0]?.content?.parts?.map((part: { text?: string }) => part.text || "").join("") || "");
        console.info(`[Utopia] assembly analysis ${node.id}: respuesta en ${((Date.now() - startedAt) / 1000).toFixed(1)} s, ${response.data?.usageMetadata?.totalTokenCount ?? "?"} tokens`);
        const json = parseJson(text) as Record<string, any>;
        const realSeconds = (node.metadata?.durationMs || 0) / 1000;
        const reportedSeconds = num(json.durationSeconds, 0);
        const duration = realSeconds || reportedSeconds || fallbackSeconds;
        // If the model measures a different duration (sampling fps), its times are rescaled to the real duration
        const scale = realSeconds && reportedSeconds > 0 && Math.abs(reportedSeconds - realSeconds) > 0.2 ? realSeconds / reportedSeconds : 1;
        const time = (value: unknown, fallback = 0) => num(value, fallback) * scale;
        const window_ = json.bestWindow && typeof json.bestWindow === "object" ? json.bestWindow : null;
        const result: EditAnalysis = {
            ...base,
            durationSeconds: duration,
            frozenHeadSeconds: Math.max(0, Math.min(2, num(json.frozenHeadSeconds))),
            degradedTailSeconds: Math.max(0, Math.min(2, num(json.degradedTailSeconds))),
            bestWindow: window_ ? { in: Math.max(0, time(window_.in)), out: Math.min(duration, time(window_.out, duration)), why: String(window_.why || "") } : undefined,
            cutOnAction: (Array.isArray(json.cutOnAction) ? json.cutOnAction : [])
                .map((item: Record<string, unknown>) => ({ t: time(item.t), what: String(item.what || "") }))
                .filter((item: { t: number }) => item.t >= 0 && item.t <= duration)
                .slice(0, 6),
            artifacts: (Array.isArray(json.artifacts) ? json.artifacts : []).map((item: Record<string, unknown>) => ({ t: time(item.t), severity: Math.max(1, Math.min(5, num(item.severity, 2))), what: String(item.what || "") })).slice(0, 8),
            shotSize: shotSizeCode(json.shotSize),
            cameraMove: json.cameraMove ? String(json.cameraMove).toLowerCase() : undefined,
        };
        if (result.bestWindow && result.bestWindow.out <= result.bestWindow.in) result.bestWindow = undefined;
        return result;
    } catch (error) {
        return { ...base, error: error instanceof Error ? error.message : String(error) };
    }
}

/** Analysis in progress per node + content (two requests for the same shot share the same one). */
const inFlight = new Map<string, Promise<EditAnalysis>>();

/** Analyzes a shot and saves it to the project (cap of 200 s per shot). */
export function analyzeShotForEdit(node: CanvasNodeData, spec?: ShotSpec, signal?: AbortSignal): Promise<EditAnalysis> {
    const cached = currentDirectorProject(useDirectorStore.getState())?.editAnalysis?.[node.id];
    if (cached && cached.contentKey === contentKeyOf(node) && !cached.error) return Promise.resolve(cached);
    const key = `${node.id}|${contentKeyOf(node)}`;
    const pending = inFlight.get(key);
    if (pending) return pending;
    const promise = Promise.race([
        analyzeShot(node, spec, signal),
        new Promise<EditAnalysis>((resolve) =>
            window.setTimeout(() => resolve({ at: Date.now(), contentKey: contentKeyOf(node), durationSeconds: (node.metadata?.durationMs || 0) / 1000 || spec?.seconds || 5, frozenHeadSeconds: 0, degradedTailSeconds: 0, cutOnAction: [], artifacts: [], error: "timeout" }), 200000),
        ),
    ])
        .then((result) => {
            const project = currentDirectorProject(useDirectorStore.getState());
            if (project) useDirectorStore.getState().updateProject(project.id, { editAnalysis: { ...(project.editAnalysis || {}), [node.id]: result } });
            return result;
        })
        .finally(() => inFlight.delete(key));
    inFlight.set(key, promise);
    return promise;
}

/** Analyzes the shots of the plan that have no current analysis (4 at a time). Returns the nodeId → analysis map. */
export async function analyzeProjectShots(api: DirectorCanvasApi, _options?: unknown, signal?: AbortSignal): Promise<Record<string, EditAnalysis>> {
    const project = currentDirectorProject(useDirectorStore.getState());
    if (!project) return {};
    const nodes = api.getSnapshot().nodes;
    const specs = new Map<string, ShotSpec>((project.shots || []).map((shot) => [shot.nodeId, shot]));
    const queue = [
        ...project.shotOrder.filter((id) => {
            const node = nodes.find((n) => n.id === id);
            const analysis = project.editAnalysis?.[id];
            return node?.metadata?.content && (!analysis || analysis.contentKey !== contentKeyOf(node) || Boolean(analysis.error));
        }),
    ];
    const worker = async () => {
        while (queue.length) {
            const id = queue.shift()!;
            const node = nodes.find((n) => n.id === id);
            if (node) await analyzeShotForEdit(node, specs.get(id), signal);
        }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    return currentDirectorProject(useDirectorStore.getState())?.editAnalysis || {};
}
