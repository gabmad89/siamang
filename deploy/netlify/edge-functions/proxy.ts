// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// GET /proxy?url=https://…  → downloads the provider's result (their servers don't allow downloads from the browser)
// and returns it with CORS, streamed (works for large videos). Same as the local server's /proxy.
import { CORS, fromThisApp, isPublicTarget } from "../edge-shared/shared.ts";

export default async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("method not allowed", { status: 405, headers: CORS });
    if (!fromThisApp(req)) return new Response("forbidden", { status: 403, headers: CORS });
    const target = new URL(req.url).searchParams.get("url") || "";
    if (!isPublicTarget(target)) return new Response("invalid url", { status: 400, headers: CORS });
    try {
        const headers: Record<string, string> = { "User-Agent": "Mozilla/5.0 (SIAMANG)" };
        const range = req.headers.get("range");
        if (range) headers.Range = range;
        const upstream = await fetch(target, { redirect: "follow", headers });
        const out = new Headers({ ...CORS, "Content-Type": upstream.headers.get("content-type") || "application/octet-stream", "Cache-Control": "no-store" });
        for (const name of ["content-length", "content-range", "accept-ranges"]) {
            const value = upstream.headers.get(name);
            if (value) out.set(name, value);
        }
        return new Response(req.method === "HEAD" ? null : upstream.body, { status: upstream.status, headers: out });
    } catch (error) {
        return new Response("proxy error: " + (error instanceof Error ? error.message : String(error)), { status: 502, headers: { ...CORS, "Content-Type": "text/plain" } });
    }
};

export const config = { path: "/proxy" };
