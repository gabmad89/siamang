// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Web version (iPhone / Android / browser): replaces in the browser itself the local server routes that don't exist on the
// hosting. /proxy, /api-relay and /upload-temp do exist (edge functions of the hosting) and are left alone.
//   POST /save-export   → the file is handed to the user (“Share” sheet on iPhone, download on Android) → { ok, path }
//   GET  /app-info      → { version, platform: "web", canUpdate: false, lanUrls: [], hostUrls: [] }
//   POST /backup-config → { ok: true } (the config lives on the phone itself; it is exported from Settings)
//   GET  /extract-video → 501 { error: "web_unavailable" } (necesita yt-dlp en un ordenador)
//   POST /apply-update  → 404 (the web version updates itself when published)
// Also, on iPhone downloads (<a download>, file-saver) open the “Share” sheet so they can be saved to Photos or Files.
import { deliverFile, downloadBlob, nativeAnchorClick, shareFile } from "@/lib/runtime/deliver-file";
import { isHostedWeb, isIOS } from "@/lib/runtime";

declare const __APP_VERSION__: string;

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function localPath(input: RequestInfo | URL): string | null {
    try {
        const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        const url = new URL(raw, window.location.href);
        if (url.origin !== window.location.origin) return null;
        return url.pathname;
    } catch {
        return null;
    }
}

function headerOf(init: RequestInit | undefined, input: RequestInfo | URL, name: string): string {
    const fromInit = init?.headers ? new Headers(init.headers).get(name) : null;
    if (fromInit != null) return fromInit;
    if (typeof input === "object" && "headers" in input && input.headers) return input.headers.get(name) || "";
    return "";
}

async function bodyBlob(input: RequestInfo | URL, init?: RequestInit): Promise<Blob> {
    const body = init?.body;
    if (body instanceof Blob) return body;
    if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) return new Blob([body as BlobPart]);
    if (typeof body === "string") return new Blob([body]);
    if (body) return new Response(body as BodyInit).blob();
    if (typeof input === "object" && "blob" in input) return (input as Request).blob();
    return new Blob([]);
}

function decode(value: string): string {
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
}

let installed = false;

export function installWebShim() {
    if (installed || !isHostedWeb || typeof window === "undefined") return;
    installed = true;

    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
        const path = localPath(input);
        if (path) {
            const method = (init?.method || (typeof input === "object" && "method" in input ? input.method : "GET") || "GET").toUpperCase();
            if (path === "/save-export" && method === "POST") {
                const name = decode(headerOf(init, input, "x-file-name")) || "SIAMANG.mp4";
                const folder = decode(headerOf(init, input, "x-folder")) || undefined;
                const type = headerOf(init, input, "content-type");
                let blob = await bodyBlob(input, init);
                if (type && !blob.type) blob = new Blob([blob], { type });
                const result = await deliverFile(blob, name.replace(/[\\/:*?"<>|]+/g, "-"), { folder });
                return json(200, { ok: true, path: result.path, bytes: blob.size, pending: result.pending, delivered: true });
            }
            if (path === "/app-info") {
                type VersionInfo = { version?: string; date?: string };
                const info: VersionInfo = await originalFetch("/version.json", { cache: "no-store" })
                    .then((response) => (response.ok ? (response.json() as Promise<VersionInfo>) : ({} as VersionInfo)))
                    .catch(() => ({}) as VersionInfo);
                return json(200, { version: info.version || (typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : ""), date: info.date || "", source: "web", platform: "web", canUpdate: false, lanUrls: [], hostUrls: [] });
            }
            if (path === "/backup-config") return json(200, { ok: true, skipped: "web" });
            if (path === "/extract-video") {
                // no url: availability check (the UI asks whether yt-dlp is available)
                if (!new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, window.location.href).searchParams.get("url")) return json(200, { ok: true, ytdlp: null, web: true });
                return json(501, { error: "web_unavailable" });
            }
            if (path === "/apply-update") return json(404, { error: "web_unavailable" });
        }
        return originalFetch(input, init);
    };

    if (isIOS()) {
        // Downloads → “Share” sheet (Save video / Save image / Save to Files)
        const handleDownload = (anchor: HTMLAnchorElement): boolean => {
            const href = anchor.href || "";
            if (!anchor.hasAttribute("download") || !/^(blob:|data:)/.test(href)) return false;
            const name = anchor.getAttribute("download") || "SIAMANG";
            void (async () => {
                try {
                    const blob = await (await originalFetch(href)).blob();
                    const result = await shareFile(blob, name);
                    if (result === "blocked") await deliverFile(blob, name);
                    else if (result === "unsupported") downloadBlob(blob, name);
                } catch {
                    nativeAnchorClick.call(anchor);
                }
            })();
            return true;
        };
        HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
            if (handleDownload(this)) return;
            nativeAnchorClick.call(this);
        };
        const nativeDispatch = EventTarget.prototype.dispatchEvent;
        HTMLAnchorElement.prototype.dispatchEvent = function (this: HTMLAnchorElement, event: Event) {
            if (event.type === "click" && handleDownload(this)) return false;
            return nativeDispatch.call(this, event);
        };
    }
}
