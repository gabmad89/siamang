// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Listening to the generated voices: a model with AUDIO INPUT (Gemini through Media Gateway's native format, inlineData) scores naturalness, prosody, pronunciation, rhythm, emotional fit, artifacts
// (robotic, exaggerated breaths/filler words) and transcribes to check that the text is complete.
// It is a PERCEPTUAL and probabilistic evaluation. If there is no model that can listen, the result is "pending", never "approved".
import axios from "axios";

import i18n from "@/i18n";
import { parseLooseJson } from "@/lib/director/loose-json";
import { fishAudioChannel, transcribeWithFish } from "@/lib/providers/fish-audio";
import { modelOptionName, resolveModelRequestConfig, selectableModelsByCapability, useConfigStore, type AiConfig } from "@/stores/use-config-store";
import { currentDirectorProject, useDirectorStore, type BibleCharacter, type DirectorCanvasApi, type VoiceQc } from "@/stores/use-director-store";
import { CanvasNodeType, type CanvasNodeData } from "@/types/canvas";

export const VOICE_PASS_SCORE = 7;
export const VOICE_MAX_ARTIFACTS = 3;
export const VOICE_TRANSCRIPT_MIN = 8;

/**
 * Channel models that accept audio input through Media Gateway. Checked on 17-09-2026 against the API:
 *  · Gemini through the native format (`/v1beta/models/{m}:generateContent` + inlineData audio/mpeg|audio/wav): WORKS (gemini-3-flash-preview, gemini-2.5-flash).
 *  · gpt-4o-audio-preview through chat/completions `input_audio`: Media Gateway responds 400 "Bad request for dependent service" (not supported).
 * The strictest one observed is preferred (gemini-3-flash-preview); scores vary between models (4/10 versus 8/10 on the same line).
 */
export function findVoiceReviewModel(config: AiConfig = useConfigStore.getState().config): string | null {
    const candidates = selectableModelsByCapability(config, "text");
    const preferred = ["gemini-3-flash-preview", "gemini-3.5-flash", "gemini-2.5-flash", "gemini-3-pro-preview", "gemini-2.5-pro"];
    for (const name of preferred) {
        const exact = candidates.find((m) => modelOptionName(m).toLowerCase() === name);
        if (exact) return exact;
    }
    return candidates.find((m) => /^gemini-(2\.5|3)/i.test(modelOptionName(m)) && !/image|omni|nothinking|thinking/i.test(modelOptionName(m))) || null;
}

const parseJson = parseLooseJson;
const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : Number(value) || 0);

async function toBase64(blob: Blob): Promise<{ data: string; format: "wav" | "mp3" }> {
    const buffer = await blob.arrayBuffer();
    let binary = "";
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const format: "wav" | "mp3" = /wav/i.test(blob.type) ? "wav" : "mp3";
    return { data: btoa(binary), format };
}

/** Simple text similarity (shared words / expected words) as a deterministic integrity check. */
export function transcriptSimilarity(expected: string, heard: string): number {
    // Delivery cues ([tense], (whispering), <|speaker:n|>) are not spoken: they don't count as text
    const norm = (t: string) => t.replace(/\[[^\]]*\]|\([^)]*\)|<\|[^|]*\|>/g, " ").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9ñ\s]/g, " ").split(/\s+/).filter(Boolean);
    const a = norm(expected);
    const b = new Set(norm(heard));
    if (!a.length) return 10;
    const hits = a.filter((w) => b.has(w)).length;
    return Math.round((hits / a.length) * 10);
}

/**
 * Listens to a voice node. `expected` = expected text; `character` provides language/accent/register; `delivery` the intent of the line.
 * Returns a VoiceQc (pending:true if there is no model with audio input).
 */
export async function reviewVoice(node: CanvasNodeData, expected: string, character?: BibleCharacter, delivery?: string, signal?: AbortSignal): Promise<VoiceQc> {
    const config = useConfigStore.getState().config;
    const model = findVoiceReviewModel(config);
    const contentKey = node.metadata?.storageKey || node.metadata?.content;
    if (!node.metadata?.content) throw new Error("noContent");
    const blob = await (await fetch(node.metadata.content, { signal })).blob();
    // DETERMINISTIC transcription with Fish Audio (ASR) if a provider is available: complete text, actual duration and per-segment timings.
    // Complements (does not replace) the perceptual naturalness listening.
    let asr: Awaited<ReturnType<typeof transcribeWithFish>> | null = null;
    const fish = fishAudioChannel(config);
    if (fish) {
        try {
            asr = await transcribeWithFish(fish, blob, { timestamps: true, language: character?.voice?.language?.slice(0, 2) }, signal);
        } catch {
            asr = null;
        }
    }
    const asrExtras = asr ? { asrTranscript: asr.text, asrModel: "transcribe-1", durationSeconds: asr.duration, segments: asr.segments } : {};
    if (!model) {
        const transcriptMatch = asr ? transcriptSimilarity(expected, asr.text) : undefined;
        return { at: Date.now(), contentKey, pending: true, pass: false, notes: i18n.t("director.voiceQc.noModel"), transcript: asr?.text, transcriptMatch, language: asr?.language, ...asrExtras };
    }
    const request = resolveModelRequestConfig(config, model);
    const audio = await toBase64(blob);
    const voice = character?.voice;
    const prompt = `You are a dialogue editor and voice director reviewing an AI-generated line for a film. Listen to the audio and judge it as a human performance would be judged.
Expected text: "${expected}"
${voice?.language ? `Expected language: ${voice.language}.` : ""} ${voice?.accent ? `Expected accent: ${voice.accent}.` : ""} ${voice?.instructions ? `Voice register: ${voice.instructions}.` : ""} ${delivery ? `Intended delivery for this line: ${delivery}.` : ""}
Reply ONLY with JSON: {"transcript":"<what you hear, verbatim>","language":"<detected>","naturalness":0-10,"prosody":0-10,"pronunciation":0-10,"pacing":0-10,"emotionFit":0-10,"artifactLevel":0-10,"notes":"<one concrete line: what is wrong and how to fix it (instructions/speed)>"}
Scoring (10 = best, except artifactLevel): naturalness 10 = indistinguishable from a human actor; ≤5 = robotic/synthetic intonation or flat. prosody = natural intonation and stress. pronunciation = native pronunciation in the expected language/accent (mispronounced names count). pacing = rhythm and pauses fit the text and intention (not rushed, not mechanical). emotionFit = matches the intended delivery and scene. artifactLevel: 0 = clean; 4+ = audible robotic timbre, exaggerated breaths, filler sounds, forced gestures, glitches or clipping; 10 = unusable. Be strict.`;
    // Gemini native format through Media Gateway (the only one with audio input that Media Gateway accepts)
    const base = request.baseUrl.replace(/\/+$/, "").replace(/\/v\d+$/, "");
    const response = await axios.post(
        `${base}/v1beta/models/${encodeURIComponent(request.model)}:generateContent`,
        { contents: [{ role: "user", parts: [{ text: prompt }, { inlineData: { mimeType: audio.format === "wav" ? "audio/wav" : "audio/mpeg", data: audio.data } }] }] },
        { headers: { Authorization: `Bearer ${request.apiKey}`, "Content-Type": "application/json" }, signal },
    );
    const parts = (response.data?.candidates?.[0]?.content?.parts || []) as Array<{ text?: string; thought?: boolean }>;
    const text = parts.filter((part) => !part.thought && typeof part.text === "string").map((part) => part.text).join("\n");
    const data = parseJson(text);
    // If ASR is available, the full text is measured with the deterministic transcription (the perceptual model's stays as reference)
    const transcript = asr?.text || String(data.transcript || "");
    const transcriptMatch = transcriptSimilarity(expected, transcript);
    const naturalness = num(data.naturalness);
    const artifacts = num(data.artifactLevel ?? data.artifacts);
    const result: VoiceQc = {
        at: Date.now(),
        contentKey,
        pass: naturalness >= VOICE_PASS_SCORE && artifacts <= VOICE_MAX_ARTIFACTS && transcriptMatch >= VOICE_TRANSCRIPT_MIN,
        naturalness,
        prosody: num(data.prosody),
        pronunciation: num(data.pronunciation),
        pacing: num(data.pacing),
        emotionFit: num(data.emotionFit),
        artifacts,
        transcript,
        transcriptMatch,
        language: asr?.language || String(data.language || ""),
        notes: String(data.notes || ""),
        model: modelOptionName(model),
        ...asrExtras,
    };
    return result;
}

/** Runs the listen on a plan voice node and saves it to the project. */
export async function runVoiceQc(nodeId: string, api: DirectorCanvasApi): Promise<VoiceQc> {
    const state = useDirectorStore.getState();
    const project = currentDirectorProject(state);
    if (!project) throw new Error("no-project");
    const node = api.getSnapshot().nodes.find((n) => n.id === nodeId);
    if (!node || node.type !== CanvasNodeType.Audio) throw new Error("Audio node not found: " + nodeId);
    let expected = String(node.metadata?.prompt || "");
    let character: BibleCharacter | undefined;
    let delivery: string | undefined;
    for (const shot of project.shots || []) {
        const line = shot.dialogue?.find((l) => l.audioNodeId === nodeId);
        if (line) {
            expected = line.text;
            delivery = line.delivery;
            character = project.bible?.characters.find((c) => c.id === line.characterId);
        }
    }
    const previous = project.voiceQc?.[nodeId];
    const result = await reviewVoice(node, expected, character, delivery);
    result.attempts = (previous?.attempts || 0) + 1;
    useDirectorStore.getState().updateProject(project.id, { voiceQc: { ...(currentDirectorProject()?.voiceQc || {}), [nodeId]: result } });
    return result;
}

export function describeVoiceQc(result: VoiceQc): string {
    if (result.pending) return i18n.t("director.voiceQc.pending");
    const parts = [`${i18n.t("director.voiceQc.naturalness")} ${result.naturalness}/10`, `${i18n.t("director.voiceQc.pronunciation")} ${result.pronunciation}/10`, `${i18n.t("director.voiceQc.pacing")} ${result.pacing}/10`, `${i18n.t("director.voiceQc.artifacts")} ${result.artifacts}/10`, `${i18n.t("director.voiceQc.text")} ${result.transcriptMatch}/10`];
    if (result.notes) parts.push(result.notes);
    return parts.join(" · ");
}
