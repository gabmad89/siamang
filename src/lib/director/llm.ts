// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
import { nanoid } from "nanoid";
import i18n from "@/i18n";

import { DIRECTOR_TOOLS, runDirectorTool } from "@/lib/director/tools";
import { estimateLlmCost } from "@/lib/models/pricing";
import { resolveModelRequestConfig, useConfigStore } from "@/stores/use-config-store";
import { currentDirectorProject, DEFAULT_DIRECTOR_PROMPT, useDirectorStore } from "@/stores/use-director-store";
import { useGenerationStatsStore } from "@/stores/use-generation-stats-store";

// A full flow (bible + views + plates + voices + keyframes + videos + plan) needs many rounds of tool calls;
// episodes (series bible + script + 10–15 shots) reached 40 rounds.
const MAX_TOOL_ROUNDS = 60;

/** When the rounds run out no error is thrown: the turn closes with a warning and the history stays coherent for "continue". */
function stopForRounds() {
    useDirectorStore.getState().pushMessage({ id: nanoid(), role: "system", content: i18n.t("director.roundsExhausted", { count: MAX_TOOL_ROUNDS }), createdAt: Date.now() });
}

type ChatMessage = { role: "system" | "user" | "assistant" | "tool"; content: string | null; tool_calls?: Array<{ id: string; type: "function"; function: { name: string; arguments: string } }>; tool_call_id?: string };
type AnthropicBlock = { type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: unknown } | { type: "tool_result"; tool_use_id: string; content: string };
/** Token usage as returned by the three APIs (Messages, chat/completions, Responses). */
type LlmUsage = {
    input_tokens?: number;
    output_tokens?: number;
    prompt_tokens?: number;
    completion_tokens?: number;
    cache_read_input_tokens?: number;
    prompt_tokens_details?: { cached_tokens?: number };
    input_tokens_details?: { cached_tokens?: number };
};
type AnthropicMessage = { role: "user" | "assistant"; content: string | AnthropicBlock[] };
type ResponsesItem = { type?: string; role?: string; content?: unknown; call_id?: string; name?: string; arguments?: string; output?: string; id?: string };

function buildApiUrl(baseUrl: string, path: string) {
    const base = baseUrl.replace(/\/+$/, "");
    return /\/v\d+$/.test(base) ? `${base}${path}` : `${base}/v1${path}`;
}

/** GPT-6 (Astra…) only accepts tools through the Responses API on the media gateway; the rest through chat/completions. */
function usesResponsesApi(model: string) {
    return /^gpt-6/i.test(model);
}

/** Claude models use Anthropic's native Messages API: the provider's OpenAI→Anthropic conversion loses tool_use and demands quota for max_tokens. */
function usesAnthropicApi(model: string) {
    return /^claude/i.test(model);
}

// 4096 was too short for project_set_shots with 8–10 shots (dialogue + audio + prompts): the JSON got cut off, the provider
// returned `input: {}` (+ `_input_parse_error`) and the Director repeated the call in a loop. 8192 covers a plan of ~10 shots.
const MAX_OUTPUT_TOKENS = 8192;
/** After N consecutive failures of the SAME tool with the SAME error the turn stops (avoids loops that burn balance). */
const MAX_SAME_TOOL_FAILURES = 3;
/** Message the model receives when its response was cut off by length. */
const TRUNCATED_HINT = "Your response was cut off by length (max_tokens) and the arguments of this call did not arrive complete. Repeat the call in SMALLER BATCHES: project_set_shots supports append:true (send 3–4 shots per call and musicCues in the last one); in the other tools, shorten the texts.";

/**
 * Leaves each Messages API block with only the fields the API accepts when RESENDING it. Providers return blocks
 * with extra fields (signature, cache_control, citations, thinking…) and, if they are stored as-is in the history and resent,
 * the API responds “tool_use._input_parse_error: Extra inputs are not permitted”. It also discards empty text blocks.
 */
export function sanitizeAnthropicBlocks(blocks: unknown): AnthropicBlock[] {
    if (!Array.isArray(blocks)) return [];
    const out: AnthropicBlock[] = [];
    for (const raw of blocks as Array<Record<string, unknown>>) {
        if (!raw || typeof raw !== "object") continue;
        if (raw.type === "text") {
            const text = typeof raw.text === "string" ? raw.text : "";
            if (text.trim()) out.push({ type: "text", text });
        } else if (raw.type === "tool_use") {
            // Some providers return the call with unterminated JSON in `_partial_json` (+ `_input_parse_error`): whatever can be recovered is recovered
            let input: unknown = raw.input && typeof raw.input === "object" ? raw.input : typeof raw.input === "string" ? safeParseArgs(raw.input) : {};
            if ((!input || !Object.keys(input as object).length) && typeof raw._partial_json === "string") input = safeParseArgs(raw._partial_json);
            out.push({ type: "tool_use", id: String(raw.id || ""), name: String(raw.name || ""), input });
        } else if (raw.type === "tool_result") {
            const content = typeof raw.content === "string" ? raw.content : Array.isArray(raw.content) ? (raw.content as Array<{ text?: string }>).map((c) => (c && typeof c.text === "string" ? c.text : "")).join("") : JSON.stringify(raw.content ?? "");
            out.push({ type: "tool_result", tool_use_id: String(raw.tool_use_id || ""), content });
        }
    }
    return out;
}

/** Messages API message with the sanitized content (string as-is; blocks only with accepted fields). */
function sanitizeAnthropicMessage(raw: AnthropicMessage): AnthropicMessage | null {
    if (typeof raw.content === "string") return raw.content.trim() ? { role: raw.role, content: raw.content } : null;
    const content = sanitizeAnthropicBlocks(raw.content);
    return content.length ? { role: raw.role, content } : null;
}

type HistoryKind = "chat" | "responses" | "anthropic";

/** Returns only the history items compatible with the chosen API (the user can change models within a project). */
function historyFor(kind: HistoryKind, history: unknown[]): unknown[] {
    return history.filter((raw) => {
        const item = raw as { role?: string; type?: string; content?: unknown; tool_calls?: unknown; tool_call_id?: string };
        if (!item || typeof item !== "object") return false;
        const blocks = Array.isArray(item.content) ? (item.content as Array<{ type?: string }>) : null;
        const isAnthropic = Boolean(blocks && blocks.some((b) => b.type === "tool_use" || b.type === "tool_result" || b.type === "text"));
        const isResponses = item.type === "function_call" || item.type === "function_call_output";
        const isChatTool = item.role === "tool" || Boolean(item.tool_calls);
        if (kind === "anthropic") return (item.role === "user" || item.role === "assistant") && !isResponses && !isChatTool && (isAnthropic || typeof item.content === "string");
        if (kind === "responses") return isResponses || ((item.role === "user" || item.role === "assistant") && !isAnthropic && !isChatTool);
        return (item.role === "user" || item.role === "assistant" || item.role === "tool") && !isResponses && !isAnthropic;
    });
}

/**
 * Repairs the history before sending it: when trimming it (last 80 items) or after an interrupted turn there may be
 * tool results without their call (or calls without a result), and all three APIs reject that.
 *  · anthropic: each tool_result must follow a tool_use from the previous message; each tool_use must have a tool_result
 *  · chat: each role:"tool" message must follow an assistant with tool_calls; each tool_call must have its tool
 *  · responses: each function_call_output must have a previous function_call; and vice versa
 */
export function repairHistory(kind: HistoryKind, history: unknown[]): unknown[] {
    const items = [...history];
    if (kind === "anthropic") {
        // 1) The conversation must start with a "real" user message (not with tool results or the assistant)
        const isResultOnly = (m: AnthropicMessage) => m.role === "user" && Array.isArray(m.content) && m.content.every((b) => b.type === "tool_result");
        while (items.length && ((items[0] as AnthropicMessage).role !== "user" || isResultOnly(items[0] as AnthropicMessage))) items.shift();
        const out: AnthropicMessage[] = [];
        for (const original of items as AnthropicMessage[]) {
            const raw = sanitizeAnthropicMessage(original);
            if (!raw) continue;
            const blocks = Array.isArray(raw.content) ? raw.content : null;
            if (raw.role === "user" && blocks?.some((b) => b.type === "tool_result")) {
                const prev = out[out.length - 1];
                const prevBlocks = prev && prev.role === "assistant" && Array.isArray(prev.content) ? prev.content : [];
                const ids = new Set(prevBlocks.filter((b): b is Extract<AnthropicBlock, { type: "tool_use" }> => b.type === "tool_use").map((b) => b.id));
                const kept = blocks.filter((b) => b.type !== "tool_result" || ids.has(b.tool_use_id));
                if (!kept.length) continue; // orphan results: discarded
                out.push({ ...raw, content: kept });
                continue;
            }
            out.push(raw);
        }
        // tool_use without result (interrupted turn): a synthetic result is added
        for (let i = 0; i < out.length; i += 1) {
            const msg = out[i];
            if (msg.role !== "assistant" || !Array.isArray(msg.content)) continue;
            const uses = msg.content.filter((b): b is Extract<AnthropicBlock, { type: "tool_use" }> => b.type === "tool_use");
            if (!uses.length) continue;
            const next = out[i + 1];
            const have = new Set(next && next.role === "user" && Array.isArray(next.content) ? next.content.filter((b): b is Extract<AnthropicBlock, { type: "tool_result" }> => b.type === "tool_result").map((b) => b.tool_use_id) : []);
            const missing = uses.filter((u) => !have.has(u.id));
            if (!missing.length) continue;
            const results: AnthropicBlock[] = missing.map((u) => ({ type: "tool_result", tool_use_id: u.id, content: JSON.stringify({ error: "interrupted" }) }));
            if (next && next.role === "user" && Array.isArray(next.content)) out[i + 1] = { ...next, content: [...results, ...next.content] };
            else out.splice(i + 1, 0, { role: "user", content: results });
        }
        return out;
    }
    if (kind === "chat") {
        const out: ChatMessage[] = [];
        for (const raw of items as ChatMessage[]) {
            if (raw.role === "tool") {
                const prev = [...out].reverse().find((m) => m.role === "assistant" && m.tool_calls?.length);
                const ids = new Set(prev?.tool_calls?.map((c) => c.id) || []);
                if (!raw.tool_call_id || !ids.has(raw.tool_call_id)) continue;
            }
            out.push(raw);
        }
        for (let i = 0; i < out.length; i += 1) {
            const msg = out[i];
            if (msg.role !== "assistant" || !msg.tool_calls?.length) continue;
            const have = new Set<string>();
            for (let j = i + 1; j < out.length && out[j].role === "tool"; j += 1) if (out[j].tool_call_id) have.add(out[j].tool_call_id!);
            const missing = msg.tool_calls.filter((c) => !have.has(c.id));
            if (missing.length) out.splice(i + 1, 0, ...missing.map((c): ChatMessage => ({ role: "tool", tool_call_id: c.id, content: JSON.stringify({ error: "interrupted" }) })));
        }
        return out;
    }
    const out: ResponsesItem[] = [];
    const calls = new Set<string>();
    for (const raw of items as ResponsesItem[]) {
        if (raw.type === "function_call" && raw.call_id) calls.add(raw.call_id);
        if (raw.type === "function_call_output" && (!raw.call_id || !calls.has(raw.call_id))) continue;
        out.push(raw);
    }
    const answered = new Set(out.filter((r) => r.type === "function_call_output").map((r) => r.call_id));
    const fixed: ResponsesItem[] = [];
    for (const item of out) {
        fixed.push(item);
        if (item.type === "function_call" && item.call_id && !answered.has(item.call_id)) fixed.push({ type: "function_call_output", call_id: item.call_id, output: JSON.stringify({ error: "interrupted" }) });
    }
    return fixed;
}

/** Joins the SSE events of the Messages API (in case the provider ignores stream:false). */
function mergeAnthropicSse(text: string) {
    const content: AnthropicBlock[] = [];
    let stopReason = "end_turn";
    const usage: LlmUsage = {};
    const partialJson: Record<number, string> = {};
    for (const line of text.split("\n")) {
        if (!line.startsWith("data:")) continue;
        try {
            const ev = JSON.parse(line.slice(5).trim());
            // Usage arrives split between message_start (input, cache) and message_delta (output)
            if (ev.type === "message_start" && ev.message?.usage) Object.assign(usage, ev.message.usage);
            if (ev.type === "message_delta" && ev.usage) Object.assign(usage, ev.usage);
            if (ev.type === "content_block_start" && ev.content_block) {
                content[ev.index] = ev.content_block.type === "tool_use" ? { type: "tool_use", id: ev.content_block.id, name: ev.content_block.name, input: {} } : { type: "text", text: ev.content_block.text || "" };
            } else if (ev.type === "content_block_delta" && ev.delta) {
                const block = content[ev.index];
                if (ev.delta.type === "text_delta" && block?.type === "text") block.text += ev.delta.text || "";
                if (ev.delta.type === "input_json_delta") partialJson[ev.index] = (partialJson[ev.index] || "") + (ev.delta.partial_json || "");
            } else if (ev.type === "message_delta" && ev.delta?.stop_reason) stopReason = ev.delta.stop_reason;
        } catch {
            /* evento incompleto */
        }
    }
    for (const [index, json] of Object.entries(partialJson)) {
        const block = content[Number(index)];
        if (block?.type === "tool_use") block.input = safeParseArgs(json);
    }
    return { content: content.filter(Boolean), stop_reason: stopReason, usage };
}

/**
 * Prompt cache (Messages API): each turn was resending ~33k tokens (system + tools + history) at full price.
 * `cache_control: ephemeral` is set on the system, on the last tool and on the last message.
 */
function withCacheOnLastMessage(messages: AnthropicMessage[]): unknown[] {
    if (!messages.length) return messages;
    const last = messages[messages.length - 1];
    const cached =
        typeof last.content === "string"
            ? { role: last.role, content: [{ type: "text", text: last.content, cache_control: { type: "ephemeral" } }] }
            : { role: last.role, content: last.content.map((block, index) => (index === last.content.length - 1 ? { ...block, cache_control: { type: "ephemeral" } } : block)) };
    return [...messages.slice(0, -1), cached];
}

/** Records the cost of the call (tokens and credits estimated with the media gateway's price table) in the project statistics. */
function recordUsage(projectId: string, model: string, usage: LlmUsage | undefined) {
    if (!usage) return;
    const input = Number(usage.input_tokens ?? usage.prompt_tokens ?? 0);
    const output = Number(usage.output_tokens ?? usage.completion_tokens ?? 0);
    const cached = Number(usage.cache_read_input_tokens ?? usage.prompt_tokens_details?.cached_tokens ?? usage.input_tokens_details?.cached_tokens ?? 0);
    if (!input && !output) return;
    // In the Messages API input_tokens does NOT include what was read from cache; in the others it does
    const totalInput = usage.cache_read_input_tokens !== undefined ? input + cached : input;
    const cost = estimateLlmCost(model, totalInput, output, cached);
    useGenerationStatsStore.getState().recordLlm(projectId, cost?.credits || 0, input, output);
}

const NETWORK_RETRIES = 3;
const RETRY_DELAYS_MS = [1500, 4000, 8000];

/** Transient errors (network down, proxy, momentary quota) that deserve automatic retry. */
function isTransientError(error: unknown, status?: number): boolean {
    if (status && (status === 408 || status === 429 || status >= 500)) return true;
    const message = error instanceof Error ? error.message : String(error);
    return /failed to fetch|networkerror|network request failed|load failed|ECONNRESET|ETIMEDOUT|socket hang up|fetch failed/i.test(message);
}

const wait = (ms: number, signal?: AbortSignal) =>
    new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, ms);
        signal?.addEventListener("abort", () => {
            clearTimeout(timer);
            reject(new DOMException("Aborted", "AbortError"));
        }, { once: true });
    });

/** POST with retries on network failures or 429/5xx (the Director's request is long and a one-off drop must not kill the turn). */
async function postJson<T>(url: string, apiKey: string, body: unknown, signal?: AbortSignal, extraHeaders: Record<string, string> = {}, sse: (text: string) => unknown = mergeSse): Promise<T> {
    for (let attempt = 0; ; attempt += 1) {
        try {
            return await postJsonOnce<T>(url, apiKey, body, signal, extraHeaders, sse);
        } catch (error) {
            if (signal?.aborted || (error instanceof DOMException && error.name === "AbortError")) throw error;
            const status = (error as { status?: number }).status;
            if (attempt >= NETWORK_RETRIES || !isTransientError(error, status)) throw error;
            useDirectorStore.getState().pushMessage({ id: nanoid(), role: "system", content: i18n.t("director.retrying", { attempt: attempt + 1, total: NETWORK_RETRIES, error: error instanceof Error ? error.message : String(error) }), createdAt: Date.now() });
            await wait(RETRY_DELAYS_MS[attempt] || 8000, signal);
        }
    }
}

async function postJsonOnce<T>(url: string, apiKey: string, body: unknown, signal?: AbortSignal, extraHeaders: Record<string, string> = {}, sse: (text: string) => unknown = mergeSse): Promise<T> {
    const response = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", ...extraHeaders }, body: JSON.stringify(body), signal });
    const text = await response.text();
    let data: unknown = null;
    try {
        data = JSON.parse(text);
    } catch {
        // SSE streaming response (some providers ignore stream:false): rebuild the message
        if (/^(data|event):/.test(text)) data = sse(text);
    }
    if (!response.ok) {
        const err = data as { error?: { message?: string } } | null;
        const failure = new Error(err?.error?.message || `HTTP ${response.status}: ${text.slice(0, 200)}`) as Error & { status?: number };
        failure.status = response.status;
        throw failure;
    }
    return data as T;
}

/** Joins the SSE chunks of chat/completions into a single response object. */
function mergeSse(text: string) {
    const message: ChatMessage = { role: "assistant", content: "" };
    const calls: Record<number, { id: string; type: "function"; function: { name: string; arguments: string } }> = {};
    for (const line of text.split("\n")) {
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
            const chunk = JSON.parse(payload);
            const delta = chunk.choices?.[0]?.delta;
            if (!delta) continue;
            if (typeof delta.content === "string") message.content = (message.content || "") + delta.content;
            for (const tc of delta.tool_calls || []) {
                const slot = (calls[tc.index] ||= { id: tc.id || "", type: "function", function: { name: "", arguments: "" } });
                if (tc.id) slot.id = tc.id;
                if (tc.function?.name) slot.function.name += tc.function.name;
                if (tc.function?.arguments) slot.function.arguments += tc.function.arguments;
            }
        } catch {
            /* chunk incompleto */
        }
    }
    const toolCalls = Object.values(calls);
    if (toolCalls.length) message.tool_calls = toolCalls;
    return { choices: [{ message }] };
}

function safeParseArgs(raw: string | undefined) {
    if (!raw) return {};
    try {
        return JSON.parse(raw) as Record<string, unknown>;
    } catch {
        return {};
    }
}

/** Counter of consecutive failures per tool+error (reset on every success). */
const sameFailure = { key: "", count: 0 };
class RepeatedToolFailure extends Error {}

async function executeTool(name: string, rawArgs: string | undefined, options?: { truncated?: boolean }) {
    const store = useDirectorStore.getState();
    const args = safeParseArgs(rawArgs);
    const id = nanoid();
    if (options?.truncated && !Object.keys(args).length) {
        // The call arrived empty because the model ran out of tokens: it is not executed (it would fail with a misleading error) and the model is told how to split it
        store.pushMessage({ id, role: "tool", content: TRUNCATED_HINT, tool: { name, ok: false, args: "{}" }, createdAt: Date.now() });
        return JSON.stringify({ error: TRUNCATED_HINT });
    }
    store.pushMessage({ id, role: "tool", content: "", tool: { name, ok: true, args: JSON.stringify(args).slice(0, 400) }, createdAt: Date.now() });
    try {
        const result = await runDirectorTool(name, args);
        const text = JSON.stringify(result ?? { ok: true });
        store.updateMessage(id, { content: text.slice(0, 600) });
        sameFailure.key = "";
        sameFailure.count = 0;
        return text.slice(0, 40000);
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        store.updateMessage(id, { content: message, tool: { name, ok: false, args: JSON.stringify(args).slice(0, 400) } });
        const key = `${name}:${message.slice(0, 120)}`;
        sameFailure.count = sameFailure.key === key ? sameFailure.count + 1 : 1;
        sameFailure.key = key;
        if (sameFailure.count >= MAX_SAME_TOOL_FAILURES) throw new RepeatedToolFailure(i18n.t("director.repeatedToolFailure", { tool: name, count: sameFailure.count, error: message.slice(0, 200) }));
        return JSON.stringify({ error: message + (options?.truncated ? " · " + TRUNCATED_HINT : "") });
    }
}

/** Sends a user turn and runs the tool loop until the model's final response is obtained. */
export async function runDirectorTurn(userText: string, signal?: AbortSignal): Promise<void> {
    const store = useDirectorStore.getState();
    const config = useConfigStore.getState().config;
    const modelValue = store.model;
    if (!modelValue) throw new Error("Choose a text model for the Director.");
    const request = resolveModelRequestConfig(config, modelValue);
    if (!request.baseUrl || !request.apiKey) throw new Error("The model provider has no API URL or key configured.");
    const model = request.model;

    const project = currentDirectorProject(store);
    if (!project) throw new Error("No active project: create one with “New project”.");
    const apiHistory = project.apiHistory;
    store.pushMessage({ id: nanoid(), role: "user", content: userText, createdAt: Date.now() });
    // A user message (not an automatic task) resets the automatic-correction counter
    if (!/^\[Encargo automático de (Utopia|SIAMANG)\]/.test(userText) && project.autoFixCount) store.updateProject(project.id, { autoFixCount: 0 });

    if (usesAnthropicApi(model)) {
        const tools = DIRECTOR_TOOLS.map((t, index) => ({ name: t.name, description: t.description, input_schema: t.parameters, ...(index === DIRECTOR_TOOLS.length - 1 ? { cache_control: { type: "ephemeral" } } : {}) }));
        const system = [{ type: "text", text: (store.systemPrompt.trim() ? store.systemPrompt : DEFAULT_DIRECTOR_PROMPT), cache_control: { type: "ephemeral" } }];
        let messages: AnthropicMessage[] = [...(repairHistory("anthropic", historyFor("anthropic", apiHistory)) as AnthropicMessage[]), { role: "user", content: userText }];
        const headers = { "x-api-key": request.apiKey, "anthropic-version": "2023-06-01" };
        for (let round = 0; round <= MAX_TOOL_ROUNDS; round += 1) {
            const data = await postJson<{ content?: AnthropicBlock[]; stop_reason?: string; usage?: LlmUsage }>(buildApiUrl(request.baseUrl, "/messages"), request.apiKey, { model, max_tokens: MAX_OUTPUT_TOKENS, system, messages: withCacheOnLastMessage(messages), tools, stream: false }, signal, headers, mergeAnthropicSse);
            recordUsage(project.id, model, data.usage);
            const rawBlocks = (data.content || []).filter((b) => b && (b.type === "text" || b.type === "tool_use"));
            if (!rawBlocks.length) throw new Error("The model returned no response.");
            const truncated = data.stop_reason === "max_tokens";
            // Blocks with truncated JSON or marked by the provider as unparseable (_input_parse_error): treated as truncated
            const broken = new Set(rawBlocks.filter((b) => b.type === "tool_use" && ((b as unknown as { _input_parse_error?: unknown })._input_parse_error || truncated)).map((b) => (b as Extract<AnthropicBlock, { type: "tool_use" }>).id));
            const blocks = sanitizeAnthropicBlocks(rawBlocks);
            const text = blocks.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
            const calls = blocks.filter((b): b is Extract<AnthropicBlock, { type: "tool_use" }> => b.type === "tool_use");
            messages = [...messages, { role: "assistant", content: blocks.length ? blocks : [{ type: "text", text: "…" }] }];
            if (text) store.pushMessage({ id: nanoid(), role: "assistant", content: text, createdAt: Date.now() });
            if (!calls.length) {
                store.setApiHistory(messages);
                if (truncated) store.pushMessage({ id: nanoid(), role: "system", content: i18n.t("director.truncated"), createdAt: Date.now() });
                return;
            }
            const results: AnthropicBlock[] = [];
            for (const call of calls) results.push({ type: "tool_result", tool_use_id: call.id, content: await executeTool(call.name, JSON.stringify(call.input ?? {}), { truncated: broken.has(call.id) }) });
            messages.push({ role: "user", content: results });
            store.setApiHistory(messages);
        }
        stopForRounds();
        return;
    }

    if (usesResponsesApi(model)) {
        const tools = DIRECTOR_TOOLS.map((t) => ({ type: "function", name: t.name, description: t.description, parameters: t.parameters }));
        const history = repairHistory("responses", historyFor("responses", apiHistory)) as ResponsesItem[];
        let input: ResponsesItem[] = [...history, { role: "user", content: userText }];
        for (let round = 0; round <= MAX_TOOL_ROUNDS; round += 1) {
            const data = await postJson<{ output?: ResponsesItem[]; output_text?: string; usage?: LlmUsage }>(buildApiUrl(request.baseUrl, "/responses"), request.apiKey, { model, instructions: (store.systemPrompt.trim() ? store.systemPrompt : DEFAULT_DIRECTOR_PROMPT), input, tools, tool_choice: "auto", store: false, max_output_tokens: MAX_OUTPUT_TOKENS }, signal);
            recordUsage(project.id, model, data.usage);
            const output = data.output || [];
            const calls = output.filter((item) => item.type === "function_call");
            const textParts = output
                .filter((item) => item.type === "message")
                .flatMap((item) => (Array.isArray(item.content) ? (item.content as Array<{ type?: string; text?: string }>).filter((c) => c.type === "output_text").map((c) => c.text || "") : []));
            const text = data.output_text || textParts.join("\n");
            // keep only what can be replayed in the history (messages and calls)
            const kept: ResponsesItem[] = [];
            for (const item of output) {
                if (item.type === "function_call") kept.push({ type: "function_call", call_id: item.call_id, name: item.name, arguments: item.arguments });
                else if (item.type === "message") kept.push({ role: "assistant", content: text });
            }
            input = [...input, ...kept];
            if (!calls.length) {
                if (text) store.pushMessage({ id: nanoid(), role: "assistant", content: text, createdAt: Date.now() });
                store.setApiHistory(input);
                return;
            }
            if (text) store.pushMessage({ id: nanoid(), role: "assistant", content: text, createdAt: Date.now() });
            for (const call of calls) {
                const result = await executeTool(call.name || "", call.arguments);
                input.push({ type: "function_call_output", call_id: call.call_id, output: result });
            }
            store.setApiHistory(input);
        }
        stopForRounds();
        return;
    }

    const tools = DIRECTOR_TOOLS.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.parameters } }));
    const history = repairHistory("chat", historyFor("chat", apiHistory)) as ChatMessage[];
    let messages: ChatMessage[] = [{ role: "system", content: (store.systemPrompt.trim() ? store.systemPrompt : DEFAULT_DIRECTOR_PROMPT) }, ...history, { role: "user", content: userText }];
    for (let round = 0; round <= MAX_TOOL_ROUNDS; round += 1) {
        const data = await postJson<{ choices?: Array<{ message?: ChatMessage; finish_reason?: string }>; usage?: LlmUsage }>(buildApiUrl(request.baseUrl, "/chat/completions"), request.apiKey, { model, messages, tools, tool_choice: "auto", stream: false, max_tokens: MAX_OUTPUT_TOKENS }, signal);
        recordUsage(project.id, model, data.usage);
        const message = data.choices?.[0]?.message;
        const truncated = data.choices?.[0]?.finish_reason === "length";
        if (!message) throw new Error("The model returned no response.");
        const content = typeof message.content === "string" ? message.content : Array.isArray(message.content) ? (message.content as Array<{ text?: string }>).map((c) => c.text || "").join("") : "";
        const calls = message.tool_calls || [];
        messages = [...messages, { role: "assistant", content: content || "", tool_calls: calls.length ? calls : undefined }];
        if (content) store.pushMessage({ id: nanoid(), role: "assistant", content, createdAt: Date.now() });
        if (!calls.length) {
            store.setApiHistory(messages.slice(1));
            return;
        }
        for (const call of calls) {
            const result = await executeTool(call.function?.name || "", call.function?.arguments, { truncated });
            messages.push({ role: "tool", tool_call_id: call.id, content: result });
        }
        store.setApiHistory(messages.slice(1));
    }
    stopForRounds();
}
