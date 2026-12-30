// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Independent variations (1.9.35). “generate 3 images of a husky in different settings” ended up as a collage
// (the model puts all three into one image) or, with the “3 images” selector, in three nearly identical runs of the same prompt.
// `detectVariationRequest` recognizes a request for N versions/variations/images/videos/settings… (2–8; digits and
// words in es/en/fr/de/it/ru/zh) and `planVariations` asks the Director model (or, if there isn't one, the canvas text
// model) for N complete, independent prompts in JSON: same subject, change what was asked, never a grid.
import { completeWithDirectorModel } from "@/lib/director/enhance-prompt";

/** Numbers written out as words (2–8) in all 7 languages */
const NUMBER_WORDS: Record<string, number> = {
    dos: 2,
    tres: 3,
    cuatro: 4,
    cinco: 5,
    seis: 6,
    siete: 7,
    ocho: 8,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    deux: 2,
    trois: 3,
    quatre: 4,
    cinq: 5,
    zwei: 2,
    drei: 3,
    vier: 4,
    fünf: 5,
    due: 2,
    tre: 3,
    quattro: 4,
    cinque: 5,
    два: 2,
    две: 2,
    три: 3,
    четыре: 4,
    пять: 5,
    两: 2,
    二: 2,
    三: 3,
    四: 4,
    五: 5
};

/** Nouns that indicate distinct pieces (“3 versions”, “two images”, “三张”…) */
const VARIATION_NOUNS =
    /(versiones?|variaciones|variantes?|im[aá]ge?n(?:es)?|fotos?|fotograf[ií]as?|ilustraciones|v[ií]deos?|clips?|tomas?|escenarios?|opciones|propuestas|estilos|ambientes|versions?|variations?|variants?|images?|pictures?|photos?|illustrations|videos?|shots?|scenarios?|options|proposals|styles|settings|Versionen|Varianten|Bilder|Fotos|Videos|Szenarien|versioni|varianti|immagini|scenari|варианта?|версии|изображени[яй]|видео|сценари[яев]+|个版本|张|种|个)/i;

/** Maximum variations per request */
export const MAX_VARIATIONS = 8;

/** If a mosaic/collage/triptych is requested, it's ONE image: not variations */
const SINGLE_IMAGE_LAYOUT =
    /\b(collage|mosaico|mosaic|grid|cuadr[ií]cula|contact sheet|storyboard|tira|strip|en una (?:sola|misma) imagen|in (?:a|one) single image|split[- ]screen|d[ií]ptico|tr[ií]ptico|diptych|triptych)\b/i;

/** With the quantity selector > 1, “different/distinct…” is enough */
const DIFFERENT_WORDS =
    /\b(diferentes?|distint[oa]s?|variaciones|variantes|versiones|different|distinct|variations|variants|versions|verschieden\w*|Varianten|diverse|differenti|varianti|разн\w+|вариант\w*|不同)\b/i;

/**
 * Number of independent variations the prompt asks for (2–8) or null. It doesn't trigger on “collage/mosaic/triptych” nor
 * on quantities that aren't variations (“3-year-old husky”, “4 people”).
 */
/** Canvas reference labels (“Image 3”, “Reference videos 1”, “Audio 2”…): they are not quantities */
const REFERENCE_LABELS = /(?:im[aá]gen(?:es)?|images?|bild(?:er)?|immagin[ei]|изображени[ея]|图片|图像|v[ií]deos?(?:\s+de\s+referencia)?|videos?|видео|视频|audios?|аудио|音频|textos?|texts?)\s*\d+/giu;

/** A long, detailed prompt describes ONE piece (e.g. a single take with “four students”): it is not interpreted as variations */
const MAX_REQUEST_CHARS = 400;

export function detectVariationRequest(prompt: string, selectorCount = 1): number | null {
    // 1.9.163: “Image 2, Image 3 and Reference videos 1” was read as “3 … videos” and launched 3 variations of a shot
    const text = prompt.trim().replace(REFERENCE_LABELS, " ");
    if (!text || SINGLE_IMAGE_LAYOUT.test(text) || text.length > MAX_REQUEST_CHARS) return null;
    const match = new RegExp(
        `(?:^|[^\\p{L}\\d]|(?<=\\p{Script=Han}))(\\d{1,2}|${Object.keys(NUMBER_WORDS).join("|")})(?:\\s+\\p{L}+){0,2}?\\s*${VARIATION_NOUNS.source}(?!(?!\\p{Script=Han})\\p{L})`,
        "iu",
    ).exec(text);
    if (match) {
        const token = match[1].toLowerCase();
        const count = /^\d+$/.test(token) ? Number(token) : NUMBER_WORDS[token];
        if (count >= 2 && count <= MAX_VARIATIONS) return count;
        return count > MAX_VARIATIONS ? MAX_VARIATIONS : null;
    }
    return selectorCount >= 2 && DIFFERENT_WORDS.test(text) ? Math.min(selectorCount, MAX_VARIATIONS) : null;
}

function variationsInstruction(kind: "image" | "video", count: number) {
    const noun = kind === "image" ? "image" : "video";
    return `You split one creative request into ${count} INDEPENDENT ${noun}-generation prompts.
Rules:
- The user asked for ${count} distinct ${noun}s of the same idea. Write exactly ${count} prompts, each describing ONE single ${noun} (never a grid, collage, mosaic, split-screen or "three views").
- Keep the core subject identical and consistent across all prompts (same character/product/animal, same identity, breed, colors, clothing); vary what the user asked to vary (scenario, setting, style, angle, moment). If the user did not say what to vary, vary the setting and lighting.
- Each prompt must be self-contained in English, 25–70 words, concrete and visual (shot size, lighting, mood${kind === "video" ? ", camera movement, a clear action with beginning and end" : ""}). Keep any explicit names, brands, colors or on-screen text the user wrote. Do not write "version 1", "variation" or numbering inside the prompts.
- Output ONLY a JSON array of ${count} strings. No markdown, no keys, no explanations.`;
}

/** Parses the model's response: JSON array of texts (or of objects with `prompt`); otherwise one line per prompt. */
export function parseVariationPrompts(raw: string, count: number): string[] {
    const text = raw
        .replace(/^```(?:json)?/i, "")
        .replace(/```$/, "")
        .trim();
    const start = text.indexOf("[");
    const end = text.lastIndexOf("]");
    let parsed: unknown = null;
    if (start >= 0 && end > start) {
        try {
            parsed = JSON.parse(text.slice(start, end + 1));
        } catch {
            parsed = null;
        }
    }
    let prompts = Array.isArray(parsed)
        ? parsed
              .map((item) => (typeof item === "string" ? item : typeof item === "object" && item && "prompt" in item ? String((item as { prompt: unknown }).prompt) : ""))
              .map((item) => item.trim())
              .filter(Boolean)
        : [];
    if (!prompts.length)
        prompts = text
            .split(/\n+/)
            .map((line) =>
                line
                    .replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "")
                    .replace(/^"|"$/g, "")
                    .trim(),
            )
            .filter((line) => line.length > 15);
    return prompts.slice(0, count);
}

/** Asks the Director's model (or the canvas text model as fallback) for N independent prompts. */
export async function planVariations(prompt: string, kind: "image" | "video", count: number, signal?: AbortSignal, fallbackModel?: string): Promise<string[]> {
    const raw = await completeWithDirectorModel(variationsInstruction(kind, count), prompt, signal, { maxTokens: 220 * count + 200, fallbackModel });
    const prompts = parseVariationPrompts(raw, count);
    if (prompts.length < 2) throw new Error("variations-parse");
    return prompts;
}
