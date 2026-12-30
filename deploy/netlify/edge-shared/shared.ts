// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Shared utilities for the edge functions of the SIAMANG web version (equivalent to the local server routes).

export const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS", "Access-Control-Expose-Headers": "*" };

export function json(status: number, body: unknown): Response {
    return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });
}

/**
 * Only the app itself can use these routes: the browser marks the page's requests with Sec-Fetch-Site: same-origin.
 * (Without that header, Origin/Referer is compared against the app's domain.) So nobody can use them as an open proxy from another site.
 */
export function fromThisApp(req: Request): boolean {
    const site = req.headers.get("sec-fetch-site");
    if (site) return site === "same-origin" || site === "none";
    const host = new URL(req.url).host;
    for (const header of ["origin", "referer"]) {
        const value = req.headers.get(header);
        if (!value) continue;
        try {
            return new URL(value).host === host;
        } catch {
            return false;
        }
    }
    return false;
}

/** Public destinations only (nothing on the hosting internal network). */
export function isPublicTarget(target: string, protocols: string[] = ["https:", "http:"]): boolean {
    let url: URL;
    try {
        url = new URL(target);
    } catch {
        return false;
    }
    if (!protocols.includes(url.protocol)) return false;
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) return false;
    if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.)/.test(host)) return false;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return false;
    if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host)) return false;
    if (host === "::1" || host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80")) return false;
    return true;
}
