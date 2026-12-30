// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// UGC Avatar (1.9.91+): prompts and pure calculations (with tests).
// Realism: fixed block for skin, hair, eyes and mouth, face and phone camera + an “Avoid” list; “hyperrealistic” and “flawless” are avoided.
// Exact identity from Image 1…N; scene and product numbered after it. Made-up person casting (1.9.94),
// AI product photo (1.9.96), empty scenes (1.9.100), Fish Audio intonation (1.9.100) and video with random
// human gestures per seed (1.9.102) with the voice anchored to the end (1.9.106). Sports note (1.9.134).
import { CHARS_PER_SECOND, languageName, WORDS_PER_SECOND } from "@/lib/dubbing/dub-plan";

/** Maximum script length (a single take of up to 15 s). */
export const UGC_MAX_SECONDS = 14.5;
export const UGC_MAX_PERSON_PHOTOS = 6;
export const UGC_MAX_PRODUCT_PHOTOS = 2;
/** Frame suggestions per batch. */
export const UGC_FRAME_COUNT = 3;
/** Calibration factor for the duration estimator (1.9.95: 36 EN words = 11.7 s; 42 ES words = 12.5 s). */
export const UGC_RATE_FACTOR = 1.25;

export type UgcFormat = "9:16" | "16:9" | "1:1";
export type UgcStyle = "selfie" | "seated" | "demo" | "walk";
export type UgcProductMode = "hand" | "table" | "apply";
export type UgcGender = "woman" | "man" | "any";

export type FramePromptInput = {
    personCount: number;
    hasScene: boolean;
    productCount: number;
    format: UgcFormat;
    style: UgcStyle;
    personDescription?: string;
    sceneDescription?: string;
    productName?: string;
    productMode?: UgcProductMode;
};

/** Numbering of the reference images: person (1…N), scene and product. */
function referenceLayout(input: Pick<FramePromptInput, "personCount" | "hasScene" | "productCount">) {
    const person = Array.from({ length: input.personCount }, (_, index) => index + 1);
    const scene = input.hasScene ? input.personCount + 1 : null;
    const firstProduct = input.personCount + (input.hasScene ? 1 : 0) + 1;
    const product = Array.from({ length: input.productCount }, (_, index) => firstProduct + index);
    return { person, scene, product, total: input.personCount + (input.hasScene ? 1 : 0) + input.productCount };
}

function imageRefs(numbers: number[]): string {
    if (!numbers.length) return "";
    return numbers.length === 1 ? `Image ${numbers[0]}` : `Images ${numbers.slice(0, -1).join(", ")} and ${numbers[numbers.length - 1]}`;
}

const REALISM_BLOCK = [
    "SKIN: real human skin with visible pores, fine vellus hair on cheeks and upper lip, subtle natural redness around nose and cheeks, slight unevenness of tone, tiny natural blemishes and moles kept, faint smile lines, natural matte finish with a soft healthy sheen only on the forehead and nose bridge; no makeup filter, no beauty retouching, no airbrushing, no waxy or plastic look, no glossy CGI sheen.",
    "HAIR: individual strands visible, natural flyaways and baby hairs along the hairline, a few loose strands across the forehead or shoulders, realistic volume and parting, natural roots; not a helmet, not perfectly symmetrical.",
    "EYES AND MOUTH: moist eyes with natural catchlights from the main light source, visible iris texture, slightly asymmetric eyelids, natural eyelashes (not doll-like), relaxed lips with natural texture and fine lines, real teeth (not overly white or uniform).",
    "FACE: natural asymmetry, real proportions, no face slimming, no enlarged eyes.",
    "CAMERA: shot on a recent smartphone, natural exposure, true-to-life colours, slight sensor noise in shadows, mild lens softness at the frame edges, realistic depth of field (background a bit softer, not heavily blurred), no HDR halo, no oversharpening, no cinematic colour grade.",
].join("\n");

const AVOID_BLOCK =
    "Avoid: hyperrealistic CGI look, 3D render, wax figure, porcelain or plastic skin, airbrushed or smoothed skin, beauty filter, glossy or oily highlights all over the face, uncanny symmetry, doll eyes, extra or missing fingers, deformed hands, warped product, altered or invented logo, unreadable or changed label text, text overlays, watermark, logos added, studio backdrop, ring-light reflections in the eyes, overly saturated colours.";

const STYLE_FRAMING: Record<UgcStyle, string> = {
    selfie: "Front-camera selfie at arm's length, phone held slightly above eye level, head and shoulders with a bit of upper body, the person looks straight into the lens; one arm partially visible at the frame edge holding the phone.",
    seated: "Phone on a tripod at eye level, medium close-up (chest up), the person sits comfortably and talks to the camera like a video call; both hands relaxed and partly visible.",
    demo: "Phone on a tripod at chest height, medium shot (waist up) so both hands and the product are clearly visible, the person looks into the lens.",
    walk: "Handheld front-camera selfie while walking slowly, medium close-up, natural motion in the background, the person looks into the lens.",
};

const STYLE_CAMERA_MOTION: Record<UgcStyle, string> = {
    selfie: "Handheld selfie: very slight natural arm sway and micro-shake, the framing stays on the face.",
    seated: "Static tripod camera, no camera movement; only the person moves.",
    demo: "Static tripod camera; the person uses natural hand gestures to show the product.",
    walk: "Handheld while walking slowly: gentle natural bounce and sway, background passes by slowly, the face stays in frame.",
};

/** A different expression per frame proposal. */
const FRAME_EXPRESSIONS = [
    "caught mid-sentence with a relaxed, friendly expression, lips slightly parted as if speaking",
    "engaged and enthusiastic, eyebrows slightly raised, mouth slightly open as if starting a word",
    "warm genuine smile with eyes smiling too (crow's feet), slight head tilt, about to speak",
];

const PRODUCT_MODES: Record<UgcProductMode, string> = {
    hand: "holds the product from {refs} in one hand at chest height, turned towards the camera so the front label is clearly visible and readable",
    table: "the product from {refs} stands on a surface in the foreground, clearly visible with its front label facing the camera, within arm's reach",
    apply: "holds the product from {refs} as if about to use it, front label visible to the camera",
};

/** Frame prompt (gpt-image with all references); `variant` picks the expression. */
export function buildFramePrompt(input: FramePromptInput, variant = 0): string {
    const refs = referenceLayout(input);
    const lines: string[] = [];
    lines.push(`Authentic UGC frame, ${input.format} ${input.format === "9:16" ? "vertical" : input.format === "16:9" ? "horizontal" : "square"} format, that looks like a real person filmed it on their own phone (not an ad production).`);
    if (refs.person.length)
        lines.push(
            `PERSON: exactly the same real person shown in ${imageRefs(refs.person)} (${refs.person.length > 1 ? "several photos of the same person" : "reference photo"}). Keep their identity precisely: face shape, eyes and eye colour, eyebrows, nose, lips, jawline, hairline, hair colour and length, skin tone, freckles, moles and any distinctive marks, apparent age and body build. Do not beautify, do not make them younger.${input.personDescription?.trim() ? ` Additional notes: ${input.personDescription.trim()}.` : ""}`,
        );
    else lines.push(`PERSON: ${input.personDescription?.trim() || "an approachable adult with a natural everyday look"}; an ordinary real person, not a model look.`);
    if (refs.scene) lines.push(`LOCATION: the place shown in Image ${refs.scene}: same space, materials, furniture and light direction, seen from a natural phone viewpoint.${input.sceneDescription?.trim() ? ` ${input.sceneDescription.trim()}.` : ""}`);
    else if (input.sceneDescription?.trim()) lines.push(`LOCATION: ${input.sceneDescription.trim()}; a real lived-in place with everyday details, soft natural light.`);
    else lines.push("LOCATION: a real, lived-in home interior with everyday details, soft natural window light.");
    if (refs.product.length) {
        const action = PRODUCT_MODES[input.productMode || "hand"].replace("{refs}", imageRefs(refs.product));
        lines.push(
            `PRODUCT${input.productName?.trim() ? ` (${input.productName.trim()})` : ""}: the person ${action}. Reproduce the product exactly as in the reference: same shape, proportions, colours, materials, cap and packaging, same logo and label text; realistic size relative to the hand; fingers wrap naturally around it (five fingers, correct anatomy).`,
        );
    } else if (input.productName?.trim()) lines.push(`PRODUCT: ${input.productName.trim()}, shown naturally in the person's hand with no visible brand unless described.`);
    const sportswear = sportswearNote(input.personDescription, input.productName, input.sceneDescription);
    if (sportswear) lines.push(sportswear);
    lines.push(`FRAMING: ${STYLE_FRAMING[input.style]}`);
    lines.push(`EXPRESSION: ${FRAME_EXPRESSIONS[variant % FRAME_EXPRESSIONS.length]}; eyes open and looking at the lens.`);
    lines.push("LIGHT: soft natural daylight from a window or outdoors, gentle real shadows, consistent with the location.");
    lines.push(REALISM_BLOCK);
    lines.push(AVOID_BLOCK);
    return lines.join("\n");
}

/** Seeded pseudo-random generator (each video take has its own: same gestures when repeated). */
function seededRandom(seed: number): () => number {
    let state = seed >>> 0 || 1;
    return () => {
        state = (state + 1831565813) >>> 0;
        let value = state;
        value = Math.imul(value ^ (value >>> 15), value | 1);
        value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
}

type HumanBeat = { id: string; text: string; hand?: boolean; styles?: UgcStyle[] };

/** 11 human gestures; each take picks 3 and the second in which they happen. */
const HUMAN_BEATS: HumanBeat[] = [
    { id: "hair", text: "brushes a loose strand of hair away from {their} face or tucks it behind the ear with the free hand, casually, without stopping talking", hand: true },
    { id: "glance", text: "glances briefly to the side as if remembering something, then looks back into the lens" },
    { id: "lean", text: "leans a little closer to the camera on the key point, then settles back" },
    { id: "posture", text: "shifts {their} posture slightly and relaxes {their} shoulders, like someone getting comfortable" },
    { id: "brows", text: "raises {their} eyebrows and widens {their} eyes slightly on the most surprising word" },
    { id: "smile", text: "smiles warmly while still talking (the smile reaches the eyes, crow's feet), without pausing the speech" },
    { id: "nod", text: "gives a small, quick nod as if agreeing with {themselves}" },
    { id: "touch", text: "lightly touches {their} cheek or chin with {their} fingertips for a moment", hand: true },
    { id: "shrug", text: "makes a tiny, relaxed shrug with one shoulder" },
    { id: "grip", text: "adjusts the grip on the phone so the framing shifts a little, then steadies", styles: ["selfie", "walk"] },
    { id: "tilt", text: "tilts {their} head slightly to one side while making a point, then back" },
];

/** Pronouns according to the invented person's gender (neutral with own photos). */
function applyPronouns(text: string, gender?: UgcGender): string {
    const p =
        gender === "woman"
            ? { they: "she", their: "her", themselves: "herself", s: "s" }
            : gender === "man"
              ? { they: "he", their: "his", themselves: "himself", s: "s" }
              : { they: "the person", their: "their", themselves: "themselves", s: "s" };
    return text
        .replace(/\{They\} behave\(s\)/g, `${p.they[0].toUpperCase()}${p.they.slice(1)} behave${p.s}`)
        .replace(/\{they\} show\(s\)/g, `${p.they} show${p.s}`)
        .replace(/\{they\} keep\(s\)/g, `${p.they} keep${p.s}`)
        .replace(/stop\(s\) talking, close\(s\) the mouth and hold\(s\)/g, `stop${p.s} talking, close${p.s} the mouth and hold${p.s}`)
        .replace(/\{they\}/g, p.they)
        .replace(/\{their\}/g, p.their)
        .replace(/\{themselves\}/g, p.themselves);
}

export const UGC_VIDEO_NEGATIVE =
    "robotic or mechanical movement, stiff frozen torso, mannequin stillness, rhythmic side-to-side swaying, repetitive looping gestures, metronomic nodding, eyes closed for a long time, sleepy half-closed eyes, no blinking, constant staring, exaggerated mouthing, lips out of sync, face morphing, identity change, plastic or waxy skin, beauty filter, flicker, jitter, warped hands, extra fingers, changed or unreadable label, text, subtitles, watermark";

export type VideoPromptBrief = {
    language: string;
    style: UgcStyle;
    gender?: UgcGender;
    productCount?: number;
    productName?: string;
    productMode?: UgcProductMode;
};

/**
 * Video prompt (lip sync with the voice): gestures chosen by seed, placed between 1.5 s and 2.5 s before the end of the voice,
 * the mouth articulates until the last word (`speechSeconds`, real voice duration) and then closes.
 */
export function buildVideoPrompt(brief: VideoPromptBrief, options: { seed?: number; seconds?: number; speechSeconds?: number } = {}): { prompt: string; negative: string; beats: string[] } {
    const language = languageName(brief.language);
    const seconds = Math.max(4, options.seconds || 10);
    const speech = Math.min(seconds, Math.max(2, options.speechSeconds || seconds - 0.7));
    const random = seededRandom(options.seed ?? 1);
    const hasProduct = !!(brief.productCount || brief.productName?.trim());
    const handsBusy = brief.style === "demo" && hasProduct && brief.productMode === "apply";
    const pool = HUMAN_BEATS.filter((beat) => (!beat.styles || beat.styles.includes(brief.style)) && !(beat.hand && handsBusy));
    const chosen: HumanBeat[] = [];
    while (chosen.length < 3 && pool.length) chosen.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
    const span = Math.max(1, speech - 4);
    const times = chosen.map((_, index) => 1.5 + (span / chosen.length) * (index + 0.2 + random() * 0.6)).map((value) => Math.round(value * 2) / 2);
    const productAt = Math.round(speech * (0.35 + random() * 0.2) * 2) / 2;
    const gestures = chosen.map((beat, index) => `around ${times[index].toFixed(1)} s {they} ${beat.text}`);
    const parts = [
        `Authentic UGC video filmed on a phone. The same person from the first frame talks directly to the camera in ${language}; lips, jaw and cheeks move precisely with the provided voice, mouth relaxed and closed in the pauses.`,
        `The voice lasts ${speech.toFixed(1)} s: {they} keep(s) articulating every syllable until the last word at ${speech.toFixed(1)} s (never a closed-mouth smile while the voice is still speaking), then stop(s) talking, close(s) the mouth and hold(s) a relaxed, natural expression until the end.`,
        "{They} behave(s) like a real person, not an avatar: natural, slightly imperfect and never repeating the same movement in a pattern.",
        "EYES: open almost all the time, alive and looking into the lens; quick natural blinks lasting a fraction of a second at irregular intervals (roughly every 2 to 6 seconds, sometimes a double blink); never keeps the eyes closed; small eye movements while thinking.",
        `GESTURES (once each, loosely timed): ${gestures.join("; ")}.`,
        hasProduct ? `Around ${productAt.toFixed(1)} s {they} show(s) the ${brief.productName?.trim() || "product"} to the camera for a moment, keeping its shape and label exactly as in the first frame; hands and fingers anatomically correct.` : "",
        "BODY: subtle breathing in the chest and shoulders, micro head movements that follow the speech rhythm, weight shifts; hair strands move with the head. Skin keeps its real texture and pores in every frame.",
        STYLE_CAMERA_MOTION[brief.style],
        "Constant natural light and exposure, same identity, clothing and location as the first frame. No cuts, no zoom jumps, no text, no subtitles, no music, no added sounds.",
    ].filter(Boolean);
    return { prompt: applyPronouns(parts.join(" "), brief.gender), negative: UGC_VIDEO_NEGATIVE, beats: chosen.map((beat) => beat.id) };
}

/** Estimated seconds of the script (not counting Fish tags); `speed` is the voice speed. */
export function estimateUgcSpeechSeconds(text: string, language: string, speed = 1): number {
    const spoken = stripFishTags(text);
    if (!spoken) return 0;
    const rate = Math.max(0.5, speed || 1);
    if (CHARS_PER_SECOND[language]) return spoken.replace(/\s+/g, "").length / CHARS_PER_SECOND[language] / rate;
    const words = spoken.split(/\s+/).filter(Boolean).length;
    const pauses = (spoken.match(/[,;:]/g) || []).length * 0.05 + (spoken.match(/[.!?…]/g) || []).length * 0.1;
    return (words / ((WORDS_PER_SECOND[language] || 2.5) * UGC_RATE_FACTOR) + pauses) / rate;
}

function scriptLengthHint(language: string, seconds: number): string {
    return CHARS_PER_SECOND[language] ? `about ${Math.round(CHARS_PER_SECOND[language] * seconds * 0.9)} characters` : `about ${Math.round((WORDS_PER_SECOND[language] || 2.5) * UGC_RATE_FACTOR * seconds * 0.85)} words`;
}

/** Request to the Director model for “With AI” (write from ideas) and “Adapt” (translate or adjust a draft). */
export function buildScriptRequest(input: { language: string; seconds: number; productName?: string; idea?: string; draft?: string; tone?: string }): { system: string; user: string } {
    const system = [
        `You write short scripts for authentic UGC videos (a real person talking to their phone camera), always in natural spoken ${languageName(input.language)} as a native speaker would say it.`,
        `The script must be said comfortably in ${input.seconds} seconds or less (${scriptLengthHint(input.language, input.seconds)}), with a hook in the first sentence, conversational rhythm, contractions and everyday words, a concrete benefit and a soft call to action at the end.`,
        "No hashtags, no emojis, no stage directions, no quotation marks, no speaker names, no exaggerated health or medical claims. Use only facts given by the user about the product.",
        "Answer ONLY with the script text.",
    ].join(" ");
    const user = [
        input.productName?.trim() ? `Product: ${input.productName.trim()}` : "",
        input.idea?.trim() ? `What it should say / key points: ${input.idea.trim()}` : "",
        input.draft?.trim() ? `Current draft to adapt (translate if needed, keep the meaning, fit the length): ${input.draft.trim()}` : "",
        input.tone?.trim() ? `Tone: ${input.tone.trim()}` : "Tone: warm, honest, enthusiastic but not salesy.",
    ]
        .filter(Boolean)
        .join("\n");
    return { system, user };
}

/** Cleans the model response (code blocks, “Script:”, quotes). */
export function cleanScript(text: string): string {
    return String(text || "")
        .replace(/^```[a-z]*\n?|```$/gim, "")
        .replace(/^\s*(script|guion|texto)\s*:\s*/i, "")
        .replace(/^["«“']+|["»”']+$/g, "")
        .trim();
}

/** Video size depending on the format. */
export function ugcVideoSize(format: UgcFormat): string {
    return format === "16:9" ? "1280x720" : format === "1:1" ? "960x960" : "720x1280";
}

/** Casting portraits per batch (“Invent 4 people”). */
export const UGC_CASTING_COUNT = 4;

const GENDER_WORD: Record<UgcGender, string> = { woman: "woman", man: "man", any: "person" };

/** Each casting option gets a different face shape and features (1.9.95: with minor features all 4 came out nearly identical). */
const CASTING_FEATURES = [
    "an oval face, a few natural freckles and slightly uneven eyebrows",
    "a rounder face with full cheeks, a small mole on one cheek and a slightly asymmetric smile",
    "a longer face with defined cheekbones, a straight nose and thinner lips",
    "a heart-shaped face with a narrower chin, a slight bump on the nose bridge and fuller lips",
];

const SWIM_CONTEXT_RE = /ba[ñn]ador|nadador|nataci[óo]n|piscina|swim|bikini|traje de ba[ñn]o|triatl|surf|playa|beach|maillot|costume da bagno|badeanzug|schwimm|купальн|плаван|泳/i;

/** 1.9.134: if the outfit, product or setting suggests swimming, pool or beach, competition swimsuit and framing above the chest. */
export function sportswearNote(...texts: Array<string | undefined>): string {
    return texts.some((text) => text && SWIM_CONTEXT_RE.test(text))
        ? "WARDROBE CONTEXT: sports advertising for swimming gear. Modest one-piece athletic competition swimsuit with a high neckline (or a swim parka or towel over the shoulders), no logos of real brands; sporty, natural, non-suggestive pose and expression; framing from mid-chest up."
        : "";
}

export type InventedPersonBrief = { gender: UgcGender; age: number; traits?: string; outfit?: string };

/** Short description of the invented person for the frame note (age, features and clothing). */
export function describeInvented(person: InventedPersonBrief): string {
    return [`${Math.round(Math.min(80, Math.max(18, person.age || 30)))}-year-old ${GENDER_WORD[person.gender] || "person"}`, person.traits?.trim(), person.outfit?.trim() ? `wearing ${person.outfit.trim()}` : ""].filter(Boolean).join(", ");
}

/** 3:4 casting portrait of an ordinary person who doesn't exist; `variant` picks the face shape. */
export function buildCastingPrompt(person: InventedPersonBrief, variant = 0): string {
    const age = Math.round(Math.min(80, Math.max(18, person.age || 30)));
    return [
        `Candid smartphone photo of an ordinary, real-looking ${age}-year-old ${GENDER_WORD[person.gender] || "person"} who does not exist (not a celebrity, not a model look; an everyday person you could meet in the street).${person.traits?.trim() ? ` Appearance: ${person.traits.trim()}.` : ""}`,
        person.outfit?.trim() ? `OUTFIT: ${person.outfit.trim()}, real fabric with natural creases.` : "OUTFIT: simple everyday clothes.",
        sportswearNote(person.outfit, person.traits),
        `Natural distinctive features (only where they don't contradict the appearance above): ${CASTING_FEATURES[variant % CASTING_FEATURES.length]}. Apparent age clearly ${age}, not younger.`,
        "FRAMING: vertical 3:4, head and shoulders down to mid-chest, face fully visible and sharp, looking straight at the camera with a relaxed, friendly expression, mouth closed or slightly smiling.",
        "LIGHT: soft daylight from a window, plain home wall softly out of focus behind.",
        "This photo is the identity reference for a UGC video: the face must be clear, unobstructed (no hands, no sunglasses, no hair over the eyes).",
        REALISM_BLOCK,
        AVOID_BLOCK,
    ]
        .filter(Boolean)
        .join("\n");
}

/** 1:1 packshot of the product with a legible label (so the packaging is the same in every frame). */
export function buildProductShotPrompt(productName: string): string {
    return [
        `Realistic product photo of: ${productName.trim()}.`,
        "Front view of the real retail packaging, centred, label facing the camera with short, correctly spelled, legible text (brand name and product type only), realistic materials, small natural reflections.",
        "Plain light neutral background, soft daylight, gentle shadow under the product. No hands, no people, no props, no extra text, no watermark.",
        "If the name includes a brand, use it exactly; if it is generic, invent a simple, fictional, believable brand.",
    ].join("\n");
}

/** Scenarios per batch (“Generate 4 scenarios”). */
export const UGC_SCENE_COUNT = 4;

/** Between versions only framing and light change. */
const SCENE_VARIATIONS = [
    "viewpoint straight on, soft morning daylight from a window on the left",
    "viewpoint slightly from the side, warm afternoon light, a few more everyday objects",
    "viewpoint a bit closer to the back wall, overcast soft daylight, calmer and tidier",
    "viewpoint showing a little more depth of the room, natural light mixed with a warm lamp",
];

/** Photo of the EMPTY location: camera-height viewpoint according to the style and a central gap for the person. */
export function buildScenePrompt(description: string, format: UgcFormat, style: UgcStyle, variant = 0): string {
    const formatLabel = format === "9:16" ? "vertical 9:16" : format === "16:9" ? "horizontal 16:9" : "square 1:1";
    const height =
        style === "selfie" || style === "walk" ? "at the height of a phone held at arm's length (about 1.5 m)" : style === "seated" ? "at the eye level of a seated person (about 1.1 m)" : "at chest height of a standing person (about 1.3 m)";
    return [
        `Candid smartphone photo, ${formatLabel}, of an EMPTY real place: ${description.trim()}.`,
        `This is the background plate for a UGC video: the camera is ${height}, and the middle of the frame leaves natural room where a person will later stand or sit in front of the camera. No people, no hands, no pets, no animals.`,
        `Same place as described; variation: ${SCENE_VARIATIONS[variant % SCENE_VARIATIONS.length]}.`,
        "Real lived-in details (slight clutter, real materials, natural imperfections), true-to-life colours, natural exposure, slight sensor noise in shadows, realistic depth of field, no HDR, no cinematic grade.",
        "Avoid: 3D render, CGI, showroom or catalogue look, perfectly symmetrical staging, text, signs with words, logos, watermark, people.",
    ].join("\n");
}

// Fish Audio intonation (docs.fish.audio, Emotions / Emotion control).
export const FISH_EMOTIONS = ["happy", "excited", "confident", "calm", "curious", "surprised", "satisfied", "delighted", "grateful", "empathetic", "relaxed", "proud", "sarcastic", "worried", "frustrated", "sad"];
export const FISH_EMOTIONS_ADVANCED = ["hopeful", "optimistic", "determined", "nostalgic", "sympathetic", "doubtful", "confused", "disappointed"];
export const FISH_TONES = ["whispering", "soft", "emphasis", "hurried", "shouting"];
export const FISH_EFFECTS = ["laughing", "chuckling", "sighing", "gasping", "clear throat"];
export const FISH_PAUSES = ["break", "long-break"];
const FISH_TAGS = new Set([...FISH_EMOTIONS, ...FISH_EMOTIONS_ADVANCED, ...FISH_TONES, ...FISH_EFFECTS, "break", "long-break"]);

export type FishTagKind = "emotion" | "tone" | "effect" | "pause";

/** S1 uses (parentheses); S2/S2.1, [brackets]. */
export function fishUsesParentheses(model: string | undefined): boolean {
    return /(^|[^a-z0-9])s1([^a-z0-9.]|$)/i.test(String(model || "")) && !/s2/i.test(String(model || ""));
}

export function fishTag(tag: string, model: string | undefined): string {
    return fishUsesParentheses(model) ? `(${tag})` : `[${tag}]`;
}

/** Inserts a tag: emotions at the start of the sentence where the cursor is; tones, effects and pauses at the cursor. */
export function insertFishTag(text: string, cursor: number, tag: string, kind: FishTagKind, model: string | undefined): { text: string; cursor: number } {
    const label = fishTag(tag, model);
    const at = Math.max(0, Math.min(text.length, cursor));
    if (kind === "emotion") {
        let start = 0;
        for (let index = at - 1; index >= 0; index--) {
            if (/[.!?…\n]/.test(text[index])) {
                start = index + 1;
                break;
            }
        }
        while (start < text.length && text[start] === " ") start++;
        const inserted = `${label} `;
        return { text: text.slice(0, start) + inserted + text.slice(start), cursor: at + inserted.length };
    }
    const before = text.slice(0, at);
    const after = text.slice(at);
    const leading = before && !/\s$/.test(before) ? " " : "";
    const trailing = after && !/^\s/.test(after) ? " " : "";
    const inserted = `${leading}${label}${trailing}`;
    return { text: before + inserted + after, cursor: at + inserted.length };
}

/** Spoken text without tags (tags don't count toward the duration). */
export function stripFishTags(text: string): string {
    return String(text || "")
        .replace(/\[[^\]\n]{1,60}\]/g, " ")
        .replace(/\((?:[a-z][a-z -]{1,30})\)/gi, (match) => (FISH_TAGS.has(match.slice(1, -1).toLowerCase()) ? " " : match))
        .replace(/\s+/g, " ")
        .trim();
}

function spokenWords(text: string): string {
    return stripFishTags(text)
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim();
}

/** Same words without tags? “Suggest with AI” only applies if nothing spoken changed. */
export function sameSpokenText(a: string, b: string): boolean {
    return spokenWords(a) === spokenWords(b);
}

/** “Suggest with AI”: Fish rules (emotion at the start, max 3 per sentence, less is more, tags in English, without changing words). */
export function buildIntonationRequest(input: { script: string; language: string; model?: string; tone?: string }): { system: string; user: string } {
    const parentheses = fishUsesParentheses(input.model);
    const open = parentheses ? "(" : "[";
    const close = parentheses ? ")" : "]";
    const tagRule = parentheses
        ? `Use ONLY these tags: ${[...FISH_TAGS].join(", ")}.`
        : `Prefer these tags: emotions ${[...FISH_EMOTIONS, ...FISH_EMOTIONS_ADVANCED].join(", ")}; tones ${FISH_TONES.join(", ")}; effects ${FISH_EFFECTS.join(", ")}; pauses break, long-break. A short natural-language cue (2-4 words, in English) is also allowed when it fits better, e.g. ${open}warm and reassuring${close}.`;
    const system = [
        `You add expressive delivery tags to a voice-over script for Fish Audio text-to-speech (${parentheses ? "S1 model, tags in (parentheses)" : "S2 model, tags in [square brackets]"}). The script is for an authentic UGC video of a real person talking to their phone.`,
        "Rules from the Fish Audio guide: an emotion tag goes at the BEGINNING of a sentence; tone tags (emphasis, soft, whispering…) and sound effects (laughing, sighing…) can go right before the word they affect; pauses with break / long-break where a natural pause helps; at most 3 tags per sentence; less is more — usually 1 tag per sentence and none on some sentences.",
        tagRule,
        "Tags are always written in English, whatever the script language. Do NOT change, add, remove, reorder or translate any word or punctuation of the script — only insert tags. Keep the effects subtle and believable for UGC (no shouting or screaming unless the script clearly asks for it).",
        "Answer ONLY with the tagged script.",
    ].join(" ");
    const user = [`Script language: ${languageName(input.language)}`, input.tone?.trim() ? `Intended delivery: ${input.tone.trim()}` : "", "Script:", input.script.trim()].filter(Boolean).join("\n");
    return { system, user };
}
