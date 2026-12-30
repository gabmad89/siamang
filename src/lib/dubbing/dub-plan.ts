// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Dubbing with lip sync (1.9.87): pure plan, no effects (with tests).
// - Sections of ≤ 14 s built from the Fish ASR segments, cut at pauses or sentence ends.
// - Translation request to the Director model asking for the SAME duration (words/s or characters/s per language).
// - Video clip duration per section (Wan: 5/10/15 s) and approximate cost.

/** Maximum duration of a section (one video clip per section; Wan goes up to 15 s). */
export const MAX_CHUNK_SECONDS = 14;

export const DUB_LANGUAGES = [
    { code: "en", english: "English" },
    { code: "es", english: "Spanish (Spain)" },
    { code: "fr", english: "French" },
    { code: "de", english: "German" },
    { code: "it", english: "Italian" },
    { code: "pt", english: "Portuguese" },
    { code: "ru", english: "Russian" },
    { code: "zh", english: "Mandarin Chinese" },
    { code: "ja", english: "Japanese" },
    { code: "ko", english: "Korean" },
    { code: "ar", english: "Arabic" },
    { code: "hi", english: "Hindi" },
    { code: "nl", english: "Dutch" },
    { code: "pl", english: "Polish" },
    { code: "tr", english: "Turkish" },
];

export type AsrSegment = { start: number; end: number; text: string };
export type DubChunk = { index: number; start: number; end: number; text: string };

/** English name of the language (for the prompt); if it isn't in the list, the text the user typed itself. */
export function languageName(code: string): string {
    return DUB_LANGUAGES.find((language) => language.code === code)?.english || code;
}

/** Groups the ASR segments into sections of up to `maxSeconds`, cutting at the last pause (≥ 0.35 s) or sentence end. */
export function planDubChunks(segments: AsrSegment[], maxSeconds = MAX_CHUNK_SECONDS): DubChunk[] {
    const sorted = segments.filter((segment) => segment && typeof segment.start === "number" && typeof segment.end === "number" && String(segment.text || "").trim()).sort((a, b) => a.start - b.start);
    const chunks: DubChunk[] = [];
    let current: AsrSegment[] = [];
    const flush = () => {
        if (!current.length) return;
        chunks.push({ index: chunks.length, start: current[0].start, end: current[current.length - 1].end, text: joinSegmentTexts(current.map((segment) => segment.text)) });
        current = [];
    };
    for (let index = 0; index < sorted.length; index += 1) {
        const segment = sorted[index];
        if (current.length && segment.end - current[0].start > maxSeconds) {
            let cut = -1;
            for (let at = current.length - 1; at > 0; at -= 1) {
                if (current[at].start - current[at - 1].end >= 0.35 || /[.?!…;:]$/.test(current[at - 1].text.trim())) {
                    cut = at;
                    break;
                }
            }
            // It only cuts at the pause if that leaves a section of at least 3 s; otherwise the whole section is closed.
            if (cut > 0 && current[cut - 1].end - current[0].start >= 3) {
                const rest = current.slice(cut);
                current = current.slice(0, cut);
                flush();
                current = rest;
            } else flush();
        }
        current.push(segment);
    }
    flush();
    return chunks;
}

/** Joins the segment texts with no spaces before punctuation or after opening marks. */
export function joinSegmentTexts(texts: string[]): string {
    return texts
        .map((text) => text.trim())
        .filter(Boolean)
        .join(" ")
        .replace(/\s+([,.;:!?…»)\]])/g, "$1")
        .replace(/([¿¡«(\[])\s+/g, "$1")
        .replace(/\s{2,}/g, " ")
        .trim();
}

/** Spoken words per second in each language (and characters per second in Chinese, Japanese and Korean). */
export const WORDS_PER_SECOND: Record<string, number> = { en: 2.6, es: 2.7, fr: 2.6, de: 2.2, it: 2.6, pt: 2.6, ru: 2.1, nl: 2.4, pl: 2.1, tr: 2.1, ar: 2, hi: 2.4 };
export const CHARS_PER_SECOND: Record<string, number> = { zh: 4.5, ja: 6.5, ko: 5.5 };

/** Length hint for the translator: “about N words” (or characters) so it takes the same time to say. */
export function lengthHint(language: string, seconds: number): string {
    const duration = Math.max(1, seconds);
    return CHARS_PER_SECOND[language] ? `about ${Math.round(CHARS_PER_SECOND[language] * duration)} characters` : `about ${Math.max(2, Math.round((WORDS_PER_SECOND[language] || 2.5) * duration))} words`;
}

export function buildTranslationRequest(chunks: DubChunk[], target: string, sourceLanguage?: string): { system: string; user: string } {
    const targetName = languageName(target);
    const system = [
        "You are a professional dubbing translator and adapter.",
        `Translate each numbered line into natural, spoken ${targetName} as a native speaker would say it on camera (not a literal translation).`,
        "Each line must take about the SAME TIME to say as the original (lip-sync dubbing): follow the length hint, compress or expand wording, keep the meaning, tone and intent.",
        "Keep names and brand names. No stage directions, no quotes, no notes.",
        'Answer ONLY with JSON: {"lines":[{"i":0,"text":"..."}, ...]} with exactly one entry per input line, same order.',
    ].join(" ");
    const user = [`Source language: ${sourceLanguage || "auto-detect"}. Target: ${targetName}.`, ...chunks.map((chunk) => `${chunk.index}. [${(chunk.end - chunk.start).toFixed(1)} s, ${lengthHint(target, chunk.end - chunk.start)}] ${chunk.text}`)].join("\n");
    return { system, user };
}

/** Reads the response JSON; null if any line is missing (retried). */
export function parseTranslation(answer: string, count: number): string[] | null {
    const match = String(answer || "").match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
        const parsed = JSON.parse(match[0]) as { lines?: Array<{ i?: number; text?: unknown }> };
        const lines = new Array<string>(count).fill("");
        (parsed.lines || []).forEach((line, position) => {
            const index = typeof line.i === "number" ? line.i : position;
            if (index >= 0 && index < count && typeof line.text === "string") lines[index] = line.text.trim();
        });
        return lines.every(Boolean) ? lines : null;
    } catch {
        return null;
    }
}

/** Video clip duration for a voice of `seconds` (Wan: 5/10/15 s, the smallest one it fits in). */
export function dubClipSeconds(seconds: number): number {
    const needed = Math.max(0, seconds) + 0.3;
    return [5, 10, 15].find((value) => value >= needed) ?? 15;
}

/** Approximate cost in credits (0.5 cr per second of clip, with a 5% margin over the original voice). */
export function estimateDubCredits(chunks: DubChunk[]): number {
    return chunks.reduce((sum, chunk) => sum + dubClipSeconds((chunk.end - chunk.start) * 1.05) * 0.5, 0);
}
