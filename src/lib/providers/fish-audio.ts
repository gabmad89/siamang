// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Fish Audio as a voice provider (TTS + voice library + cloning). Source: docs.fish.audio (checked on 18-09-2026).
//   · Base:   https://api.fish.audio
//   · TTS:    POST /v1/tts  (cabecera `model`: s1 | s2-pro | s2.1-pro | s2.1-pro-free | drama-3-preview; cuerpo JSON: text, reference_id, format, prosody…)
//   · Voces:  GET  /model?title=&language=&self=&sort_by=  → { total, items:[{ _id, title, languages, tags, author, samples… }] }
//   · Clonar: POST /model (multipart: type=tts, title, train_mode=fast, voices[], visibility=private)
//   · Saldo:  GET  /wallet/self/api-credit
//   · ASR:    POST /v1/asr (multipart audio, model header transcribe-1 | transcribe-1-pro; ignore_timestamps=false → segments with timings)
//   · Design: POST /v1/voice-design (model header voice-design-1; instruction → candidates with audio_base64 and id) → POST /model with voice_design_signatures
// The API does not send CORS headers for POST: calls go through the local server relay (/api-relay).
// Documented prices (pricing-and-rate-limits, 18-09-2026): TTS s2.1-pro/s2-pro/s1 $15/M UTF-8 bytes, s2.1-pro-free $0; ASR $0.36/hour; voice-design $0.01/request.
import { create } from "zustand";
import { persist } from "zustand/middleware";

import { relayFetch } from "@/lib/api-relay";
import { resolveModelChannel, type AiConfig } from "@/stores/use-config-store";

import { FISH_AUDIO_BASE_URL, isFishAudioBaseUrl, isFishVoiceId } from "@/lib/providers/fish-audio-constants";

export { FISH_AUDIO_BASE_URL, FISH_AUDIO_MODELS, isFishAudioBaseUrl, isFishAudioModelName, isFishVoiceId } from "@/lib/providers/fish-audio-constants";
export const FISH_VOICE_LANGUAGES = ["es", "en", "fr", "de", "it", "pt", "ru", "zh", "ja", "ko", "ar", "nl", "pl"];

export type FishVoice = {
    id: string;
    title: string;
    languages: string[];
    tags: string[];
    author?: string;
    /** URL of the audio sample (samples[0].audio) if the library publishes it */
    sample?: string;
    taskCount?: number;
    likeCount?: number;
    /** User-created (cloned) voice */
    own?: boolean;
    description?: string;
    /** Voice cover (cover_image from the library; relative paths are served from public-platform.r2.fish.audio) */
    cover?: string;
};

/** The chosen model (`channel::model` value) belongs to a Fish Audio provider. */
export function isFishAudioModel(config: AiConfig, value: string | undefined): boolean {
    if (!value) return false;
    return isFishAudioBaseUrl(resolveModelChannel(config, value).baseUrl);
}

/** Base without /v1 (the voice library hangs off the root: /model). */
export function fishApiRoot(baseUrl: string | undefined): string {
    const base = (baseUrl || FISH_AUDIO_BASE_URL).trim().replace(/\/+$/, "").replace(/\/v\d+$/i, "");
    return base || FISH_AUDIO_BASE_URL;
}

function authHeaders(apiKey: string): Record<string, string> {
    return { Authorization: `Bearer ${apiKey}` };
}

type RawVoice = { _id?: string; title?: string; languages?: string[]; tags?: string[]; author?: { nickname?: string } | null; samples?: Array<{ audio?: string }>; task_count?: number; like_count?: number; description?: string; cover_image?: string };

function toVoice(raw: RawVoice, own = false): FishVoice | null {
    if (!raw?._id) return null;
    return {
        id: raw._id,
        title: raw.title || raw._id,
        languages: Array.isArray(raw.languages) ? raw.languages : [],
        tags: Array.isArray(raw.tags) ? raw.tags : [],
        author: raw.author?.nickname || undefined,
        sample: raw.samples?.[0]?.audio || undefined,
        taskCount: raw.task_count,
        likeCount: raw.like_count,
        own,
        description: raw.description || undefined,
        // Verified in practice (1.9.100): the relative cover is served from https://public-platform.r2.fish.audio/<ruta>
        cover: raw.cover_image ? (/^https?:/i.test(raw.cover_image) ? raw.cover_image : `https://public-platform.r2.fish.audio/${raw.cover_image.replace(/^\/+/, "")}`) : undefined,
    };
}

async function readError(response: Response): Promise<string> {
    const text = await response.text().catch(() => "");
    try {
        const data = JSON.parse(text) as { message?: string; detail?: unknown; error?: string };
        const detail = typeof data.detail === "string" ? data.detail : Array.isArray(data.detail) ? JSON.stringify(data.detail) : "";
        return data.message || detail || data.error || text.slice(0, 200) || `HTTP ${response.status}`;
    } catch {
        return text.slice(0, 200) || `HTTP ${response.status}`;
    }
}

export type FishVoiceSearch = { title?: string; language?: string; tag?: string; self?: boolean; page?: number; pageSize?: number; sortBy?: "score" | "task_count" | "created_at" };

/** Searches voices in the Fish Audio library (or the user's own with self:true). */
export async function searchFishVoices(channel: { baseUrl: string; apiKey: string }, search: FishVoiceSearch = {}, signal?: AbortSignal): Promise<{ total: number; voices: FishVoice[] }> {
    const params = new URLSearchParams();
    params.set("page_size", String(search.pageSize || 20));
    params.set("page_number", String(search.page || 1));
    params.set("sort_by", search.sortBy || "task_count");
    if (search.title?.trim()) params.set("title", search.title.trim());
    if (search.language) params.set("language", search.language);
    if (search.tag) params.set("tag", search.tag);
    if (search.self) params.set("self", "true");
    const response = await relayFetch(`${fishApiRoot(channel.baseUrl)}/model?${params.toString()}`, { headers: authHeaders(channel.apiKey), signal });
    if (!response.ok) throw new Error(await readError(response));
    const data = (await response.json()) as { total?: number; items?: RawVoice[] };
    const voices = (data.items || []).map((raw) => toVoice(raw, Boolean(search.self))).filter((v): v is FishVoice => Boolean(v));
    useFishVoiceStore.getState().remember(voices);
    return { total: data.total || voices.length, voices };
}

/** Voice details by ID (to show the name of a manually pasted ID). */
export async function fetchFishVoice(channel: { baseUrl: string; apiKey: string }, id: string, signal?: AbortSignal): Promise<FishVoice | null> {
    const response = await relayFetch(`${fishApiRoot(channel.baseUrl)}/model/${encodeURIComponent(id)}`, { headers: authHeaders(channel.apiKey), signal });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(await readError(response));
    const voice = toVoice((await response.json()) as RawVoice);
    if (voice) useFishVoiceStore.getState().remember([voice]);
    return voice;
}

/**
 * Clones a voice from 1–20 audio samples (train_mode "fast": available instantly, private).
 * Fish recommends clean samples of 10–30 s; `texts` (transcriptions) is optional: if missing, Fish transcribes.
 */
export async function createFishVoice(channel: { baseUrl: string; apiKey: string }, input: { title: string; samples: Blob[]; texts?: string[]; description?: string; tags?: string[]; enhance?: boolean }, signal?: AbortSignal): Promise<FishVoice> {
    if (!input.title.trim()) throw new Error("title");
    if (!input.samples.length) throw new Error("samples");
    const form = new FormData();
    form.append("type", "tts");
    form.append("train_mode", "fast");
    form.append("visibility", "private");
    form.append("title", input.title.trim());
    if (input.description) form.append("description", input.description);
    form.append("enhance_audio_quality", input.enhance === false ? "false" : "true");
    input.samples.forEach((blob, index) => form.append("voices", blob, `sample-${index + 1}.${blob.type.includes("wav") ? "wav" : "mp3"}`));
    (input.texts || []).forEach((text) => form.append("texts", text));
    (input.tags || []).forEach((tag) => form.append("tags", tag));
    // Verified 18-09-2026: POST /model responds with CORS headers → works directly from the browser (no relay).
    const response = await relayFetch(`${fishApiRoot(channel.baseUrl)}/model`, { method: "POST", headers: authHeaders(channel.apiKey), body: form, signal }, { preferDirect: true });
    if (!response.ok) throw new Error(await readError(response));
    const voice = toVoice((await response.json()) as RawVoice, true);
    if (!voice) throw new Error("Fish Audio: response without _id");
    useFishVoiceStore.getState().remember([voice]);
    return voice;
}

/**
 * Account balance. Fish has TWO wallets (verified 18-09-2026 against the API):
 *  · `GET /wallet/self/api-credit` → `credit`: top-up API credits (pay per use);
 *  · `GET /wallet/self/package` → `balance`/`total` of the subscription plan (e.g. "plus", 250,000 a month, `finished_at` = end of the period).
 * VERIFIED 18-09-2026 with a real call: the API ONLY consumes API credits ("API credit is managed independently from platform credit",
 * 402 with the Plus plan full). Plan credits belong to the fish.audio website and do NOT work for the API. `total` = API credits (the usable ones).
 */
export type FishBalance = { total: number; apiCredit: number; packageBalance: number; packageTotal: number; packageType?: string; packageEndsAt?: string };
export async function fetchFishBalance(channel: { baseUrl: string; apiKey: string }, signal?: AbortSignal): Promise<FishBalance | null> {
    const root = fishApiRoot(channel.baseUrl);
    const creditResponse = await relayFetch(`${root}/wallet/self/api-credit`, { headers: authHeaders(channel.apiKey), signal });
    if (!creditResponse.ok) return null;
    const creditData = (await creditResponse.json()) as { credit?: string | number };
    const apiCredit = Number(creditData.credit);
    let packageBalance = 0;
    let packageTotal = 0;
    let packageType: string | undefined;
    let packageEndsAt: string | undefined;
    try {
        const packageResponse = await relayFetch(`${root}/wallet/self/package`, { headers: authHeaders(channel.apiKey), signal });
        if (packageResponse.ok) {
            const data = (await packageResponse.json()) as { balance?: number | string; extra_balance?: number | string; total?: number | string; type?: string; finished_at?: string };
            packageBalance = (Number(data.balance) || 0) + (Number(data.extra_balance) || 0);
            packageTotal = Number(data.total) || 0;
            packageType = typeof data.type === "string" ? data.type : undefined;
            packageEndsAt = typeof data.finished_at === "string" ? data.finished_at : undefined;
        }
    } catch {
        /* no plan: API credits only */
    }
    const credit = Number.isFinite(apiCredit) ? apiCredit : 0;
    return { total: credit, apiCredit: credit, packageBalance, packageTotal, packageType, packageEndsAt };
}

/** Usable API credits (plan ones don't count for the API), or null if the key is invalid. */
export async function fetchFishCredit(channel: { baseUrl: string; apiKey: string }, signal?: AbortSignal): Promise<number | null> {
    const balance = await fetchFishBalance(channel, signal);
    return balance ? balance.total : null;
}

/** Configured Fish Audio channel (the first with a fish.audio base and key), or null. */
export function fishAudioChannel(config: AiConfig): { baseUrl: string; apiKey: string; id: string } | null {
    const channel = config.channels.find((c) => isFishAudioBaseUrl(c.baseUrl) && c.apiKey.trim());
    return channel ? { baseUrl: channel.baseUrl, apiKey: channel.apiKey, id: channel.id } : null;
}

// ─── Voice cache (names of seen/chosen IDs, for labels and for the Director) ───
type FishVoiceStore = {
    voices: Record<string, FishVoice>;
    /** Recently used IDs (most recent first) */
    recent: string[];
    remember: (voices: FishVoice[]) => void;
    markUsed: (id: string) => void;
};

export const useFishVoiceStore = create<FishVoiceStore>()(
    persist(
        (set) => ({
            voices: {},
            recent: [],
            remember: (voices) =>
                set((state) => {
                    const next = { ...state.voices };
                    for (const voice of voices) next[voice.id] = { ...next[voice.id], ...voice };
                    // Limit to keep it from growing without end: recent ones and the last 400 seen are kept
                    const keys = Object.keys(next);
                    if (keys.length > 400) for (const key of keys.slice(0, keys.length - 400)) if (!state.recent.includes(key)) delete next[key];
                    return { voices: next };
                }),
            markUsed: (id) => set((state) => (isFishVoiceId(id) ? { recent: [id, ...state.recent.filter((v) => v !== id)].slice(0, 30) } : {})),
        }),
        { name: "utopia:fish_voices" },
    ),
);

/** Readable name of a Fish voice (cached title or abbreviated ID). */
export function fishVoiceLabel(id: string): string {
    const voice = useFishVoiceStore.getState().voices[id];
    return voice?.title || `${id.slice(0, 6)}…`;
}

// ─── Transcription (ASR) ───
export type FishTranscript = { text: string; duration: number; language: string; segments: Array<{ text: string; start: number; end: number }> };

/**
 * Transcribes an audio with Fish Audio (`POST /v1/asr`). `timestamps` returns segments with start/end in seconds.
 * `pro` (transcribe-1-pro) adds speaker tags <|speaker:n|> and emotion tags [happy] to the text.
 */
export async function transcribeWithFish(channel: { baseUrl: string; apiKey: string }, audio: Blob, options: { language?: string; timestamps?: boolean; pro?: boolean } = {}, signal?: AbortSignal): Promise<FishTranscript> {
    const form = new FormData();
    form.append("audio", audio, audio.type.includes("wav") ? "audio.wav" : "audio.mp3");
    if (options.language) form.append("language", options.language);
    form.append("ignore_timestamps", options.timestamps ? "false" : "true");
    const response = await relayFetch(`${fishApiRoot(channel.baseUrl)}/v1/asr`, { method: "POST", headers: { ...authHeaders(channel.apiKey), model: options.pro ? "transcribe-1-pro" : "transcribe-1" }, body: form, signal }, { requireRelay: true });
    if (!response.ok) throw new Error(await readError(response));
    const data = (await response.json()) as { text?: string; duration?: number; language_code?: string; language?: string; segments?: Array<{ text?: string; start?: number; end?: number }> };
    return {
        text: String(data.text || ""),
        duration: Number(data.duration) || 0,
        language: String(data.language_code || data.language || ""),
        segments: (data.segments || []).map((s) => ({ text: String(s.text || ""), start: Number(s.start) || 0, end: Number(s.end) || 0 })),
    };
}

// ─── Voice design (text → voice) ───
export type FishVoiceCandidate = { id: string; audioBase64: string; sampleRate: number; durationMs: number; index: number };

/** Generates 1–4 candidate voices from a description (`POST /v1/voice-design`, model voice-design-1). Billed per request. */
export async function designFishVoice(channel: { baseUrl: string; apiKey: string }, input: { instruction: string; language?: string; referenceText?: string; n?: number; speed?: number; seed?: number }, signal?: AbortSignal): Promise<FishVoiceCandidate[]> {
    const body: Record<string, unknown> = { instruction: input.instruction.slice(0, 2000), n: Math.max(1, Math.min(4, input.n || 2)) };
    if (input.language) body.language = input.language;
    if (input.referenceText) body.reference_text = input.referenceText.slice(0, 150);
    if (typeof input.speed === "number") body.speed = Math.max(0, Math.min(3, input.speed));
    if (typeof input.seed === "number") body.seed = input.seed;
    const response = await relayFetch(`${fishApiRoot(channel.baseUrl)}/v1/voice-design`, { method: "POST", headers: { ...authHeaders(channel.apiKey), "Content-Type": "application/json", model: "voice-design-1" }, body: JSON.stringify(body), signal }, { requireRelay: true });
    if (!response.ok) throw new Error(await readError(response));
    const data = (await response.json()) as { candidates?: Array<{ id?: string; signature?: string; audio_base64?: string; sample_rate?: number; duration_ms?: number; index?: number }> };
    // The valid signature to save the voice is `signature` (“v1:…”); `id` is only audio_token_sha256 (1.9.112). `id` is used if there is no signature.
    return (data.candidates || []).filter((c) => (c.signature || c.id) && c.audio_base64).map((c, i) => ({ id: String(c.signature || c.id), audioBase64: String(c.audio_base64), sampleRate: Number(c.sample_rate) || 0, durationMs: Number(c.duration_ms) || 0, index: typeof c.index === "number" ? c.index : i }));
}

/**
 * Turns a design candidate into a reusable voice (`POST /model` with voice_design_signatures).
 * Fish requires uploading the candidate's audio in `voices` alongside the signature (create-model docs); verified live (1.9.112–1.9.113): 201.
 */
export async function createFishVoiceFromDesign(channel: { baseUrl: string; apiKey: string }, input: { title: string; signature: string; sample: Blob; description?: string; tags?: string[] }, signal?: AbortSignal): Promise<FishVoice> {
    const form = new FormData();
    form.append("voices", input.sample, "voice-design.wav");
    form.append("type", "tts");
    form.append("train_mode", "fast");
    form.append("visibility", "private");
    form.append("title", input.title.trim());
    form.append("voice_design_signatures", input.signature);
    if (input.description) form.append("description", input.description);
    (input.tags || []).forEach((tag) => form.append("tags", tag));
    // Verified 18-09-2026: POST /model responds with CORS headers → works directly from the browser (no relay).
    const response = await relayFetch(`${fishApiRoot(channel.baseUrl)}/model`, { method: "POST", headers: authHeaders(channel.apiKey), body: form, signal }, { preferDirect: true });
    if (!response.ok) throw new Error(await readError(response));
    const voice = toVoice((await response.json()) as RawVoice, true);
    if (!voice) throw new Error("Fish Audio: response without _id");
    useFishVoiceStore.getState().remember([voice]);
    return voice;
}

/** Fish inline pronunciation dictionary: only values in a supported phonetic alphabet are sent (CMU Arpabet, pinyin with tones, romaji with accents). */
export function fishPronunciationItems(pronunciation: Record<string, string> | undefined): Array<{ key: string; value: string; case_sensitive: boolean }> {
    if (!pronunciation) return [];
    const arpabet = /^[A-Z]{1,3}[0-2]?( [A-Z]{1,3}[0-2]?)+$/;
    const pinyin = /^[a-zü]+[1-5]( [a-zü]+[1-5])*$/;
    const romaji = /^[a-zāīūēō]{2,24}$/; // a single romaji word (with macrons); prose contains spaces and is discarded
    return Object.entries(pronunciation)
        .filter(([key, value]) => key.trim() && (arpabet.test(value.trim()) || pinyin.test(value.trim()) || romaji.test(value.trim())))
        .slice(0, 5000)
        .map(([key, value]) => ({ key: key.trim().slice(0, 256), value: value.trim().slice(0, 1024), case_sensitive: false }));
}

// ─── Voices that impersonate (1.9.111) ───
// In the first test the Director chose cartoon characters, movie characters and branded narrators:
// `audio_search_voices` discards voices tagged character-voice, brands/franchises, or an actor credit “(First Last)” in the title.
const IMITATION_BRANDS =
    /disney|pixar|dreamworks|nickelodeon|cartoon network|nat ?geo|national geographic|netflix|marvel|star wars|warner|bob esponja|spongebob|arenita|calamardo|patricio|gumball|hatsune|miku|padm[eé]|goku|shrek|simpson|homer|pok[eé]mon|pikachu|mickey|minnie|peppa|doraemon|shin ?chan|pocoyo|elsa|olaf|buzz|woody/i;
const ACTOR_CREDIT = /\(\s*[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+)+\s*\)/;

/** true if the voice imitates a character, a brand or a real actor (the user's own voices are never filtered). */
export function isImitationVoice(voice: FishVoice): boolean {
    if (voice.own) return false;
    if (voice.tags.some((tag) => /character[-_ ]?voice|celebrity|impression|parody/i.test(tag))) return true;
    const text = `${voice.title} ${voice.description || ""}`;
    return IMITATION_BRANDS.test(text) || ACTOR_CREDIT.test(voice.title);
}
