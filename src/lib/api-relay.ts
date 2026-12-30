// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// API relay of Utopia's local server (server.js → /api-relay). Some providers (Fish Audio) don't allow calls
// directly from the browser (no CORS headers); the local server forwards the request and returns the response.
import i18n from "@/i18n";

let probe: Promise<boolean> | null = null;

function origin(): string {
    return typeof window !== "undefined" && /^(https?|siamang):/.test(window.location.origin) ? window.location.origin : "";
}

/** true if the local server serving the app offers /api-relay (relay version). Checked once per session. */
export function relayAvailable(): Promise<boolean> {
    if (!probe) {
        probe = (async () => {
            const base = origin();
            if (!base) return false;
            try {
                const response = await fetch(`${base}/api-relay`, { cache: "no-store" });
                if (!response.ok) return false;
                const data = (await response.json()) as { endpoint?: string };
                return data?.endpoint === "api-relay";
            } catch {
                return false;
            }
        })();
    }
    return probe;
}

export function relayUrl(target: string): string {
    return `${origin()}/api-relay?url=${encodeURIComponent(target)}`;
}

/**
 * fetch through the relay if available; otherwise direct (may fail on CORS depending on the provider).
 * `requireRelay`: the provider doesn't allow direct calls → without a relay the user is told how to restart the local server.
 */
export async function relayFetch(target: string, init?: RequestInit, options?: { requireRelay?: boolean; preferDirect?: boolean }): Promise<Response> {
    if (options?.preferDirect) {
        // Routes with CORS on the provider (e.g. Fish Audio /model): direct; if the browser blocks it, it is tried through the relay.
        try {
            return await fetch(target, init);
        } catch (error) {
            if (await relayAvailable()) return fetch(relayUrl(target), init);
            throw error;
        }
    }
    const available = await relayAvailable();
    if (available) return fetch(relayUrl(target), init);
    if (options?.requireRelay) throw new Error(i18n.t("apiErrors.relayMissing"));
    return fetch(target, init);
}
