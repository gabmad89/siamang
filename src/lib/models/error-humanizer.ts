// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Translates raw provider errors into a human message with the cause and suggested action.
// Returns null when it doesn't recognize the error (the original text is shown).
export type HumanError = { code: string; params?: Record<string, string | number>; suggestModels?: boolean };

const RULES: Array<{ test: RegExp; build: (m: RegExpMatchArray) => HumanError }> = [
    { test: /image\s*#?(\d+)?:?\s*width and height must be between (\d+)px and (\d+)px \(got (\d+)x(\d+)\)/i, build: (m) => ({ code: "imageSize", params: { index: m[1] || "", minPx: m[2], maxPx: m[3], w: m[4], h: m[5] } }) },
    { test: /invalid image content/i, build: () => ({ code: "invalidImage" }) },
    { test: /unsupported image type:?\s*([\w/-]+)/i, build: (m) => ({ code: "imageFormat", params: { format: m[1] } }) },
    { test: /video_urls|video url|reference video must be|video.*(2|3)\s*[-–]\s*10\s*s/i, build: () => ({ code: "videoRules", suggestModels: true }) },
    { test: /requires ['"]?video_urls/i, build: () => ({ code: "videoRequired", suggestModels: true }) },
    { test: /requested option isn't supported|option is not supported by the upstream/i, build: () => ({ code: "optionUnsupported", suggestModels: true }) },
    { test: /parameter "?(\w+)"? is not supported/i, build: (m) => ({ code: "paramUnsupported", params: { param: m[1] } }) },
    { test: /aspect|ratio.*not supported|size.*not supported/i, build: () => ({ code: "aspectUnsupported" }) },
    { test: /duration.*(not supported|invalid|must be|between)/i, build: () => ({ code: "durationUnsupported" }) },
    { test: /insufficient api credit|sin saldo \(402\)/i, build: () => ({ code: "fishApiCredit" }) },
    { test: /insufficient balance \(current: [\d.]+ USD/i, build: () => ({ code: "llmBalance" }) },
    { test: /pre-consume quota|insufficient (balance|quota)|quota exceeded|余额/i, build: () => ({ code: "quota" }) },
    { test: /rate limit|too many requests|429/i, build: () => ({ code: "rateLimit" }) },
    // Provider safety filter rejection (“Your request did not pass content safety review”): own message (1.9.131), before moderation
    { test: /content safety review|did not pass (the )?(content )?safety/i, build: () => ({ code: "safetyReview" }) },
    { test: /content (policy|moderation)|nsfw|sensitive|violat|rejected by (the )?safety|flagged/i, build: () => ({ code: "moderation" }) },
    { test: /timeout|timed out|tarea.*sin terminar/i, build: () => ({ code: "timeout" }) },
    // Old local server without /api-relay (Fish Audio TTS/ASR): message from the script or lib/api-relay in any of the 7 languages
    { test: /relé de API|api[- ]relay|relais d'API|relay API|API-Relay|ретранслятор|中继|no admite llamadas directas/i, build: () => ({ code: "relayMissing" }) },
    { test: /no se pudo alojar|upload-temp|servidor local/i, build: () => ({ code: "localServer" }) },
    { test: /task.*failed|tarea de vídeo fallida|tarea fallida/i, build: () => ({ code: "taskFailed", suggestModels: true }) },
];

export function humanizeProviderError(message: string | undefined | null): HumanError | null {
    const text = String(message || "");
    if (!text) return null;
    for (const rule of RULES) {
        const match = text.match(rule.test);
        if (match) return rule.build(match);
    }
    return null;
}
