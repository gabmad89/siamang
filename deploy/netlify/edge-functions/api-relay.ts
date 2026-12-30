// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// API relay for providers that don't accept direct calls from the browser (no CORS), e.g. Fish Audio.
//   GET  /api-relay                         → { ok, endpoint: "api-relay", version }
//   *    /api-relay?url=https://api.fish.audio/v1/tts → forwards method, body and authorization/content headers.
// Same as the local server's /api-relay, but only to known AI provider APIs.
import { CORS, fromThisApp, isPublicTarget, json } from "../edge-shared/shared.ts";

const FORWARD = ["authorization", "content-type", "accept", "model", "x-api-key", "x-file-name", "x-goog-api-key", "anthropic-version"];
const ALLOWED_HOSTS = [/(^|\.)fish\.audio$/i, /(^|\.)gateway\.ai$/i, /(^|\.)openai\.com$/i, /(^|\.)anthropic\.com$/i, /(^|\.)googleapis\.com$/i, /(^|\.)x\.ai$/i, /(^|\.)deepseek\.com$/i, /(^|\.)bigmodel\.cn$/i, /(^|\.)openrouter\.ai$/i, /(^|\.)elevenlabs\.io$/i];

export default async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    const target = new URL(req.url).searchParams.get("url") || "";
    if (!target) return json(200, { ok: true, endpoint: "api-relay", version: 1, host: "web" });
    if (!fromThisApp(req)) return json(403, { error: "api-relay: forbidden" });
    if (!isPublicTarget(target, ["https:"])) return json(400, { error: "api-relay: only https destinations are allowed" });
    const host = new URL(target).hostname;
    if (!ALLOWED_HOSTS.some((re) => re.test(host))) return json(400, { error: `api-relay: destino no admitido (${host})` });
    try {
        const headers: Record<string, string> = {};
        for (const name of FORWARD) {
            const value = req.headers.get(name);
            if (value) headers[name] = value;
        }
        const hasBody = req.method !== "GET" && req.method !== "HEAD";
        const body = hasBody ? await req.arrayBuffer() : undefined;
        const upstream = await fetch(target, { method: req.method, headers, body, redirect: "follow" });
        return new Response(upstream.body, {
            status: upstream.status,
            headers: { ...CORS, "Content-Type": upstream.headers.get("content-type") || "application/octet-stream", "Cache-Control": "no-store" },
        });
    } catch (error) {
        return json(502, { error: "api-relay: " + (error instanceof Error ? error.message : String(error)) });
    }
};

export const config = { path: "/api-relay" };
