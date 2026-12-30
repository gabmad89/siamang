// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// "View prompt": technical analysis of an image or of the first frame of a video with the text (vision) model,
// in the role of the camera crew (director of photography, operator, focus puller, gaffer), plus a prompt ready to generate.
import i18n from "@/i18n";
import { requestImageQuestion, type AiTextMessage } from "@/services/api/image";
import { resolveModelForCapability, useConfigStore } from "@/stores/use-config-store";

export type ShotAnalysis = {
    title: string;
    /** English prompt ready to generate (image or video) */
    prompt: string;
    dp: { camera: string; lens: string; lighting: string; framing: string; movement: string; color: string };
    operator: string;
    focus: string;
    gaffer: string;
    tags: string[];
    /** Language of the breakdown (the breakdown is written in the UI language) */
    language: string;
    kind: "image" | "video";
    analyzedAt: string;
    model: string;
};

const LANGUAGE_NAMES: Record<string, string> = { "es-ES": "Spanish", "en-US": "English", "fr-FR": "French", "de-DE": "German", "it-IT": "Italian", "ru-RU": "Russian", "zh-CN": "Simplified Chinese" };

function instructions(kind: "image" | "video", language: string) {
    const frameNote =
        kind === "video"
            ? "You receive the FIRST frame of a video shot and a second frame from later in the same shot: use the difference between them to deduce the camera movement (dolly, track, pan, tilt, crane, handheld, static, zoom, speed) and the subject's motion."
            : "You receive a single still frame.";
    return `You are the camera department of a film crew analysing a frame with maximum technical precision. ${frameNote}
Reply ONLY with a JSON object (no markdown, no code fences) with exactly these keys:
{
 "title": "short evocative title of the shot (max 6 words, in ${language})",
 "prompt": "ONE English generation prompt (max 130 words, no lists) that would recreate this frame: subject and action, shot size, camera height and angle, lens focal length and aperture, camera movement, lighting setup and time of day, colour palette and film look, texture/grain, aspect ratio. Never name real people, brands or copyrighted characters: describe them physically instead.",
 "dp": {
   "camera": "Director of photography — camera and format: sensor/film format (35 mm, full frame, 16 mm, digital large format…), aspect ratio, resolution feel, frame rate impression, shutter/motion blur, film stock or digital look",
   "lens": "optics: focal length in mm (or range), wide/normal/tele, aperture (f-stop) and depth of field, anamorphic or spherical, distortion, flares, filtration (diffusion, ND, polariser)",
   "lighting": "lighting design: key/fill/back sources, direction and height, hard or soft, ratios and contrast, practicals, colour temperature in Kelvin, time of day, atmosphere (haze, smoke)",
   "framing": "framing, perspective, camera height and angle: shot size (ECU/CU/MCU/MS/MLS/LS/ELS), composition (rule of thirds, centre, headroom, lead room, symmetry), camera height (eye level, low, high, top), angle (frontal, 3/4, profile, dutch), perspective/vanishing points",
   "movement": "camera movement: static/handheld/steadicam/dolly/track/crane/gimbal/zoom, direction, speed, motivation; for a still image, the movement that would suit it",
   "color": "colour and exposure: exposure placement (skin, highlights, shadows), dynamic range, contrast curve, saturation, palette (2–4 dominant colours with hex), colour grading style / LUT feel, black level, white balance"
 },
 "operator": "Camera operator — how to physically execute the frame and the movement: rig (tripod, dolly, gimbal, handheld), start and end frame, pacing, headroom and lead room to keep, eyeline",
 "focus": "1st AC / focus puller — focus plane and distance, depth of field in metres/centimetres, focus pulls (from → to, timing), aperture/ISO/ND interplay, marks",
 "gaffer": "Gaffer — practical lighting plan to reproduce it: each source with type (HMI, LED panel, tungsten, practical, natural), approximate power, position (clock position and height), modifiers (softbox, book light, diffusion, flags, negative fill), gels/CTB/CTO, ratios",
 "tags": ["5–8 short keywords in ${language} (shot size, lighting type, genre look, movement…)"]
}
Write every value except "prompt" in ${language}. Values must start directly with the content: never repeat the role or field name (no "Director of photography —", no "Optics:"). Be concrete and quantitative (mm, f-stops, Kelvin, metres, ratios) — estimate when not certain and say "approx.". Do not mention that you are an AI.`;
}

function parseJson(text: string): Record<string, unknown> {
    const cleaned = text.replace(/```json|```/gi, "").trim();
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start < 0 || end < 0) throw new Error("no-json");
    return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
}

const str = (value: unknown) => (typeof value === "string" ? value.trim() : "");
/** Strips prefixes like "Optics:" / "Director of photography —" that some models repeat despite the instruction. */
const LABEL_WORDS = /photograph|fotograf|optic|óptic|ottic|optik|lens|lighting|iluminaci|éclairage|beleucht|licht|illuminaz|framing|encuadre|cadrage|kadrier|inquadrat|movement|movimiento|mouvement|bewegung|colou?r|couleur|farbe|operator|operador|opérateur|cadreur|focus|foco|foquista|pointeur|schärfe|fuochista|gaffer|eléctric|electric|elettric|camera|cámara|caméra|kamera|1st ac|dop\b|оператор|свет|оптик|фокус|камер|摄影|镜头|布光|灯光|跟焦/iu;
const clean = (value: unknown) => {
    const text = str(value);
    const match = text.match(/^([^.:—–\n]{2,70}?)\s*([:—–])\s+(?=\S)/u);
    if (!match) return text;
    const words = match[1].trim().split(/\s+/).length;
    const isLabel = LABEL_WORDS.test(match[1]) && (match[2] !== ":" || match[1].includes(",") ? words <= 8 : words <= 3);
    return isLabel ? text.slice(match[0].length).trim() : text;
};

/** Analyzes the frames (JPEG data URLs) with the default text model (with vision). */
export async function analyzeShot(frames: string[], kind: "image" | "video", signal?: AbortSignal): Promise<ShotAnalysis> {
    const config = useConfigStore.getState().config;
    const model = resolveModelForCapability(config, undefined, "text");
    if (!model) throw new Error(i18n.t("canvas.shotPrompt.noModel"));
    const language = LANGUAGE_NAMES[i18n.language] || "English";
    const content: AiTextMessage["content"] = [
        { type: "text", text: kind === "video" ? "Frame 1 = first frame of the shot; frame 2 = later in the same shot." : "Analyse this frame." },
        ...frames.map((url) => ({ type: "image_url" as const, image_url: { url } })),
    ];
    const messages: AiTextMessage[] = [
        { role: "system", content: instructions(kind, language) },
        { role: "user", content },
    ];
    const answer = await requestImageQuestion({ ...config, model, textModel: model }, messages, () => undefined, { signal });
    const data = parseJson(answer);
    const dp = (data.dp && typeof data.dp === "object" ? data.dp : {}) as Record<string, unknown>;
    const result: ShotAnalysis = {
        title: str(data.title),
        prompt: str(data.prompt),
        dp: { camera: clean(dp.camera), lens: clean(dp.lens), lighting: clean(dp.lighting), framing: clean(dp.framing), movement: clean(dp.movement), color: clean(dp.color) },
        operator: clean(data.operator),
        focus: clean(data.focus),
        gaffer: clean(data.gaffer),
        tags: Array.isArray(data.tags) ? data.tags.map(str).filter(Boolean).slice(0, 10) : [],
        language: i18n.language,
        kind,
        analyzedAt: new Date().toISOString(),
        model,
    };
    if (!result.prompt) throw new Error("no-prompt");
    return result;
}

/** Full card as text (to copy or save as a description). */
export function analysisToText(analysis: ShotAnalysis) {
    const t = (key: string) => i18n.t(`canvas.shotPrompt.${key}`);
    const lines = [
        `${t("roles.dp")}`,
        `· ${t("fields.camera")}: ${analysis.dp.camera}`,
        `· ${t("fields.lens")}: ${analysis.dp.lens}`,
        `· ${t("fields.lighting")}: ${analysis.dp.lighting}`,
        `· ${t("fields.framing")}: ${analysis.dp.framing}`,
        `· ${t("fields.movement")}: ${analysis.dp.movement}`,
        `· ${t("fields.color")}: ${analysis.dp.color}`,
        `${t("roles.operator")}: ${analysis.operator}`,
        `${t("roles.focus")}: ${analysis.focus}`,
        `${t("roles.gaffer")}: ${analysis.gaffer}`,
    ];
    return lines.filter((line) => !/: $/.test(line)).join("\n");
}
