// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Automatic names (1.9.40). Generated items used to be titled with the first 32 characters of the prompt (“A striking
// black-and-white Siber”). Now `heuristicTitle` instantly sets 3–5 meaningful words (no articles or
// “generate/create”) and, when generation finishes, `suggestTitle` asks the Director model (or the canvas text model)
// for a 2–4 word name in the prompt's language (~100 tokens). It's only applied if the node still has the
// provisional name (if the user renamed it in the meantime, that is respected).
import { completeWithDirectorModel } from "@/lib/director/enhance-prompt";

/** Stop words (articles, prepositions, “generate/create”, “image/video”…) that don't work as a name */
const STOP_WORDS = new Set([
    "a", "an", "the", "of", "in", "on", "at", "with", "and", "or", "for", "to",
    "by", "from", "into", "over", "under", "un", "una", "unos", "unas", "el", "la", "los",
    "las", "de", "del", "en", "con", "y", "o", "para", "por", "al", "sobre", "que",
    "se", "su", "sus", "le", "des", "et", "der", "die", "das", "und", "mit", "ein",
    "eine", "il", "lo", "gli", "di", "e", "con", "photo", "image", "picture", "shot", "foto",
    "imagen", "genera", "generate", "create", "crea", "make", "haz", "video", "video", "clip",
]);

/** Provisional title: up to `maxWords` meaningful words from the prompt, not exceeding `maxChars` characters. */
export function heuristicTitle(prompt: string, maxWords = 5, maxChars = 40) {
    const words = prompt
        .replace(/\[[^\]]*\]/g, " ")
        .split(/[^\p{L}\p{N}'’-]+/u)
        .filter((word) => word && !STOP_WORDS.has(word.toLowerCase()) && word.length > 1);
    const picked: string[] = [];
    for (const word of words) {
        if (picked.length >= maxWords || picked.join(" ").length + word.length + 1 > maxChars) break;
        picked.push(word);
    }
    const title = picked.join(" ").trim();
    return title ? title.charAt(0).toUpperCase() + title.slice(1) : prompt.trim().slice(0, maxChars);
}

const TITLE_INSTRUCTION =
    "Give a SHORT NAME (2 to 4 words) for a generated media file, in the same language as the description, like a film still label: main subject + one distinctive detail (place, action or style). No quotes, no punctuation at the end, no numbering, no words like 'image', 'photo' or 'video'. Output only the name.";

/** Short name suggested by the model; throws if there's no model or the response doesn't look like a name. */
export async function suggestTitle(prompt: string, signal?: AbortSignal, fallbackModel?: string): Promise<string> {
    const raw = await completeWithDirectorModel(TITLE_INSTRUCTION, prompt.slice(0, 600), signal, { maxTokens: 24, fallbackModel });
    const title = raw
        .split("\n")[0]
        .replace(/^["«“'\s]+|["»”'.\s]+$/g, "")
        .trim();
    if (!title || title.length > 48 || title.split(/\s+/).length > 6) throw new Error("bad-title");
    return title;
}
