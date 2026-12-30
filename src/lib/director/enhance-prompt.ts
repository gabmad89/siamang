// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// "Improve with the Director": rewrites a short prompt in cinematic language using the Director model.
import { modelOptionName, resolveModelRequestConfig, selectableModelsByCapability, useConfigStore } from "@/stores/use-config-store";
import { useDirectorStore } from "@/stores/use-director-store";

const INSTRUCTIONS = {
    image: "You are a cinematographer. Rewrite the user's idea as ONE precise English image-generation prompt (max 90 words): subject and action, shot size, lens (mm) and aperture, camera angle, lighting (key/fill/backlight, time of day), color palette / film look, mood, aspect ratio if implied. No lists, no quotes, no explanations. Keep any explicit names, brands or text the user wrote.",
    video: "You are a film director. Rewrite the user's idea as ONE precise English video-generation prompt (max 90 words) for a single continuous shot: subject and action with a clear beginning and end, shot size, camera movement and speed, lens, lighting and time of day, color/film look, tempo. No lists, no quotes, no explanations. Keep any explicit names, brands or text the user wrote.",
};

function apiUrl(baseUrl: string, path: string) {
    const base = baseUrl.replace(/\/+$/, "");
    return /\/v\d+$/.test(base) ? `${base}${path}` : `${base}/v1${path}`;
}

/** Returns the rewritten prompt; throws if no Director model is configured. */
export async function enhancePrompt(text: string, kind: "image" | "video", signal?: AbortSignal): Promise<string> {
    return completeWithDirectorModel(INSTRUCTIONS[kind], text, signal);
}

/**
 * A text response from the Director model from a system instruction and a text; throws "no-model" if not configured.
 * `fallbackModel` is used when the Director has no model (e.g. the calling tool's); `maxTokens` = 400 by default.
 */
export async function completeWithDirectorModel(system: string, text: string, signal?: AbortSignal, options?: { fallbackModel?: string; maxTokens?: number }): Promise<string> {
    const modelValue = useDirectorStore.getState().model || options?.fallbackModel || "";
    if (!modelValue) throw new Error("no-model");
    return completeWithModel(modelValue, system, text, signal, options?.maxTokens);
}

/**
 * 1.9.155 · Short, mechanical text tasks (tagging the intonation of a script…): a FAST model instead of the Director's.
 * Measured on 27/10/2026 by the media gateway with the same request: claude-opus-5-5 5.1 s · claude-sonnet-5-5 4.4 s · claude-haiku-4-5 1.8 s,
 * with the same result. Order: Haiku 4.5 (no “thinking”) → Sonnet 5.5 → Director model.
 */
export async function completeWithFastModel(system: string, text: string, signal?: AbortSignal, options?: { maxTokens?: number }): Promise<string> {
    const config = useConfigStore.getState().config;
    const textModels = selectableModelsByCapability(config, "text");
    const find = (pattern: RegExp) => textModels.find((value) => pattern.test(modelOptionName(value)) && !/thinking/i.test(modelOptionName(value)));
    const fast = find(/^claude-haiku-4-5/i) || find(/^claude-sonnet-5-5$/i) || find(/^claude-sonnet-5$/i);
    if (fast) {
        try {
            return await completeWithModel(fast, system, text, signal, options?.maxTokens);
        } catch (error) {
            if (signal?.aborted) throw error;
            // if the fast model fails, the Director's model is used
        }
    }
    return completeWithDirectorModel(system, text, signal, options);
}

/** Text request to a specific model (Anthropic Messages for claude*, Responses for gpt-6*, chat/completions for the rest). */
async function completeWithModel(modelValue: string, system: string, text: string, signal?: AbortSignal, maxTokens = 400): Promise<string> {
    const request = resolveModelRequestConfig(useConfigStore.getState().config, modelValue);
    if (!request.baseUrl || !request.apiKey) throw new Error("no-model");
    const model = request.model;
    const headers = { Authorization: `Bearer ${request.apiKey}`, "Content-Type": "application/json" };

    if (/^claude/i.test(model)) {
        const response = await fetch(apiUrl(request.baseUrl, "/messages"), { method: "POST", headers: { ...headers, "x-api-key": request.apiKey, "anthropic-version": "2023-06-01" }, body: JSON.stringify({ model, max_tokens: maxTokens, system, messages: [{ role: "user", content: text }], stream: false }), signal });
        const data = (await response.json()) as { content?: Array<{ type: string; text?: string }>; error?: { message?: string } };
        if (!response.ok) throw new Error(data.error?.message || `HTTP ${response.status}`);
        return (data.content || []).map((b) => (b.type === "text" ? b.text || "" : "")).join("").trim();
    }
    if (/^gpt-6/i.test(model)) {
        const response = await fetch(apiUrl(request.baseUrl, "/responses"), { method: "POST", headers, body: JSON.stringify({ model, instructions: system, input: text, max_output_tokens: maxTokens, store: false }), signal });
        const data = (await response.json()) as { output_text?: string; output?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>; error?: { message?: string } };
        if (!response.ok) throw new Error(data.error?.message || `HTTP ${response.status}`);
        return (data.output_text || (data.output || []).flatMap((item) => (item.type === "message" ? (item.content || []).map((c) => c.text || "") : [])).join("")).trim();
    }
    const response = await fetch(apiUrl(request.baseUrl, "/chat/completions"), { method: "POST", headers, body: JSON.stringify({ model, messages: [{ role: "system", content: system }, { role: "user", content: text }], max_tokens: maxTokens, stream: false }), signal });
    const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }>; error?: { message?: string } };
    if (!response.ok) throw new Error(data.error?.message || `HTTP ${response.status}`);
    return (data.choices?.[0]?.message?.content || "").trim();
}
