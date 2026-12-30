// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Cards for the AUDIO models (the media gateway and Fish Audio): what each is for, what it supports and whether it can clone voices.
// Sources: the provider docs (17-09-2026) and docs.fish.audio (18-09-2026). Only what the official documentation describes is stated.
import { bareModelName } from "@/lib/models/model-capabilities";

/** Functional category (groups the dropdown): voice (text to speech), music/songs, transcription. */
export type AudioCategory = "tts" | "music" | "transcription";

/**
 * Voice cloning:
 *  · "no": the provider doesn't document any way to use your own voice.
 *  · "documented": the API documents a voice cloning/profile endpoint, but Utopia doesn't expose it in the UI yet.
 *  · "available": Utopia lets you use it from the app.
 */
export type VoiceCloneStatus = "no" | "documented" | "available";

export type AudioModelCapabilities = {
    id: string;
    exact: boolean;
    category: AudioCategory;
    models: string[];
    docUrl: string;
    /** i18n code for the functional description (models.audio.<code>) */
    describe: string;
    endpoint: string;
    voices: string[];
    /** Maximum text per request (characters) */
    maxChars: number | null;
    /** Provider's voice library (voices aren't a fixed list: they're looked up by ID) */
    voiceLibrary?: boolean;
    formats: string[];
    speedRange: { min: number; max: number } | null;
    instructions: boolean;
    lyrics: boolean;
    instrumental: boolean;
    durationRange: { min: number; max: number } | null;
    voiceClone: VoiceCloneStatus;
    /** i18n code explaining how it's cloned (models.audio.clone.<code>) */
    voiceCloneHow: string | null;
    notes: string[];
    /** true if the official card mentions the model by its exact name; false if inferred by family */
    documented: boolean;
};

type Entry = Omit<AudioModelCapabilities, "id" | "exact" | "documented"> & { documentedModels: string[] };

const OPENAI_VOICES = ["alloy", "echo", "fable", "onyx", "nova", "shimmer"];

const ENTRIES: Entry[] = [
    {
        category: "tts",
        models: ["gpt-4o-mini-tts", "gpt-4o-mini-tts-2025-03-20", "gpt-4o-mini-tts-2025-12-15"],
        documentedModels: ["gpt-4o-mini-tts"],
        docUrl: "",
        describe: "gptTts",
        endpoint: "/v1/audio/speech",
        voices: OPENAI_VOICES,
        maxChars: 4096,
        formats: ["mp3", "wav", "opus", "aac", "flac", "pcm"],
        speedRange: { min: 0.25, max: 4 },
        instructions: true,
        lyrics: false,
        instrumental: false,
        durationRange: null,
        voiceClone: "no",
        voiceCloneHow: null,
        notes: ["ttsPresetVoicesOnly", "ttsDatedVariants"],
    },
    {
        category: "tts",
        models: ["tts-1", "tts-1-1106", "tts-1-hd", "tts-1-hd-1106"],
        documentedModels: [],
        docUrl: "",
        describe: "tts1",
        endpoint: "/v1/audio/speech",
        voices: OPENAI_VOICES,
        maxChars: 4096,
        formats: ["mp3", "wav", "opus", "aac", "flac", "pcm"],
        speedRange: { min: 0.25, max: 4 },
        instructions: false,
        lyrics: false,
        instrumental: false,
        durationRange: null,
        voiceClone: "no",
        voiceCloneHow: null,
        notes: ["ttsPresetVoicesOnly", "ttsNotListedInDocs", "ttsNoInstructions"],
    },
    // ── Fish Audio (docs.fish.audio, 18-09-2026): TTS with a voice library (reference_id ID) and instant cloning ──
    {
        category: "tts",
        models: ["s2.1-pro"],
        documentedModels: ["s2.1-pro"],
        docUrl: "https://docs.fish.audio/api-reference/endpoint/openapi-v1/text-to-speech",
        describe: "fishS21",
        endpoint: "/v1/tts",
        voices: [],
        voiceLibrary: true,
        maxChars: null,
        formats: ["mp3", "wav", "pcm", "opus"],
        speedRange: { min: 0.5, max: 2 },
        instructions: true,
        lyrics: false,
        instrumental: false,
        durationRange: null,
        voiceClone: "available",
        voiceCloneHow: "fishCreateModel",
        notes: ["fishLibrary", "fishBrackets", "fishMultiSpeaker", "fishRelay", "fishCredits"],
    },
    {
        category: "tts",
        models: ["s2.1-pro-free"],
        documentedModels: ["s2.1-pro-free"],
        docUrl: "https://docs.fish.audio/developer-guide/models-pricing/models-overview",
        describe: "fishS21Free",
        endpoint: "/v1/tts",
        voices: [],
        voiceLibrary: true,
        maxChars: null,
        formats: ["mp3", "wav", "pcm", "opus"],
        speedRange: { min: 0.5, max: 2 },
        instructions: true,
        lyrics: false,
        instrumental: false,
        durationRange: null,
        voiceClone: "available",
        voiceCloneHow: "fishCreateModel",
        notes: ["fishLibrary", "fishBrackets", "fishFree", "fishRelay"],
    },
    {
        category: "tts",
        models: ["s2-pro"],
        documentedModels: ["s2-pro"],
        docUrl: "https://docs.fish.audio/developer-guide/models-pricing/models-overview",
        describe: "fishS2",
        endpoint: "/v1/tts",
        voices: [],
        voiceLibrary: true,
        maxChars: null,
        formats: ["mp3", "wav", "pcm", "opus"],
        speedRange: { min: 0.5, max: 2 },
        instructions: true,
        lyrics: false,
        instrumental: false,
        durationRange: null,
        voiceClone: "available",
        voiceCloneHow: "fishCreateModel",
        notes: ["fishLibrary", "fishBrackets", "fishMultiSpeaker", "fishRelay", "fishCredits"],
    },
    {
        category: "tts",
        models: ["s1"],
        documentedModels: ["s1"],
        docUrl: "https://docs.fish.audio/developer-guide/models-pricing/models-overview",
        describe: "fishS1",
        endpoint: "/v1/tts",
        voices: [],
        voiceLibrary: true,
        maxChars: null,
        formats: ["mp3", "wav", "pcm", "opus"],
        speedRange: { min: 0.5, max: 2 },
        instructions: true,
        lyrics: false,
        instrumental: false,
        durationRange: null,
        voiceClone: "available",
        voiceCloneHow: "fishCreateModel",
        notes: ["fishLibrary", "fishParentheses", "fishS1Languages", "fishRelay", "fishCredits"],
    },
    {
        category: "tts",
        models: ["drama-3-preview"],
        documentedModels: ["drama-3-preview"],
        docUrl: "https://docs.fish.audio/api-reference/endpoint/openapi-v1/text-to-speech",
        describe: "fishDrama",
        endpoint: "/v1/tts",
        voices: [],
        voiceLibrary: true,
        maxChars: null,
        formats: ["mp3", "wav", "pcm", "opus"],
        speedRange: { min: 0.5, max: 2 },
        instructions: true,
        lyrics: false,
        instrumental: false,
        durationRange: null,
        voiceClone: "available",
        voiceCloneHow: "fishCreateModel",
        notes: ["fishLibrary", "fishBrackets", "fishMultiSpeaker", "fishPreview", "fishRelay", "fishCredits"],
    },
    {
        category: "music",
        models: ["suno", "suno-v6-wild", "suno-v6-mini"],
        documentedModels: ["suno"],
        docUrl: "",
        describe: "suno",
        endpoint: "/v1/music/generations",
        voices: [],
        maxChars: 5000,
        formats: ["mp3", "m4a", "wav"],
        speedRange: null,
        instructions: false,
        lyrics: true,
        instrumental: true,
        durationRange: { min: 10, max: 360 },
        voiceClone: "documented",
        voiceCloneHow: "sunoCreateVoice",
        notes: ["sunoModes", "sunoVocalGender", "sunoPersona", "sunoCustomModel", "sunoAsync"],
    },
    {
        category: "music",
        models: ["flowmusic", "flowmusic-lyria-3.5"],
        documentedModels: ["flowmusic"],
        docUrl: "",
        describe: "flowmusic",
        endpoint: "/v1/music/generations",
        voices: [],
        maxChars: null,
        formats: ["m4a", "wav"],
        speedRange: null,
        instructions: false,
        lyrics: true,
        instrumental: false,
        durationRange: { min: 1, max: 240 },
        voiceClone: "no",
        voiceCloneHow: null,
        notes: ["flowmusicInputs", "flowmusicSeed", "sunoAsync"],
    },
    {
        category: "transcription",
        models: ["whisper-1"],
        documentedModels: ["whisper-1"],
        docUrl: "",
        describe: "whisper",
        endpoint: "/v1/audio/transcriptions",
        voices: [],
        maxChars: null,
        formats: ["mp3", "mp4", "wav", "webm"],
        speedRange: null,
        instructions: false,
        lyrics: false,
        instrumental: false,
        durationRange: null,
        voiceClone: "no",
        voiceCloneHow: null,
        notes: ["whisperNotGeneration"],
    },
];

const CATEGORY_ORDER: AudioCategory[] = ["tts", "music", "transcription"];

/** Audio model card (exact by name; otherwise by family: tts-*, gpt-*-tts, suno*, flowmusic*, whisper*). */
export function findAudioCapabilities(model: string | undefined): AudioModelCapabilities | null {
    if (!model) return null;
    const id = bareModelName(model);
    const lower = id.toLowerCase();
    const exact = ENTRIES.find((entry) => entry.models.some((name) => name.toLowerCase() === lower));
    const entry = exact || ENTRIES.find((candidate) => candidate.models.some((name) => lower.startsWith(name.toLowerCase().split("-")[0]) && (candidate.category !== "tts" || /tts/.test(lower))));
    if (!entry) return null;
    const { documentedModels, ...rest } = entry;
    return { ...rest, id, exact: Boolean(exact), documented: documentedModels.some((name) => name.toLowerCase() === lower) };
}

/** Functional category of the model (to group the dropdown). No card → "tts" if the name suggests it, otherwise null. */
export function audioCategoryOf(model: string | undefined): AudioCategory | null {
    const caps = findAudioCapabilities(model);
    if (caps) return caps.category;
    const lower = (model || "").toLowerCase();
    if (/tts|speech|voice/.test(lower)) return "tts";
    if (/music|song|lyria|udio/.test(lower)) return "music";
    if (/whisper|transcri/.test(lower)) return "transcription";
    return null;
}

export function audioCategoryRank(category: AudioCategory | null): number {
    return category ? CATEGORY_ORDER.indexOf(category) : CATEGORY_ORDER.length;
}

/** Transcription models don't generate audio: they aren't offered for generation. */
export function isAudioGenerationModel(model: string | undefined): boolean {
    return audioCategoryOf(model) !== "transcription";
}
