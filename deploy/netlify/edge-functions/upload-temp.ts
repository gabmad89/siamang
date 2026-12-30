// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// POST /upload-temp → hosts a video/audio for ~1 h on a public service (litterbox; if it fails, tmpfiles) and returns the URL
// so it can be passed to the provider as a reference. GET → { ok, endpoint, version }. Same as the local server's /upload-temp.
import { CORS, fromThisApp, json } from "../edge-shared/shared.ts";

type Host = { name: string; expiresIn: string; max: number; upload: (blob: Blob, name: string) => Promise<string> };

async function servesFile(url: string): Promise<{ ok: boolean; status: number; type: string }> {
    const head = await fetch(url, { headers: { Range: "bytes=0-1023" } });
    const type = head.headers.get("content-type") || "";
    try {
        await head.body?.cancel();
    } catch {
        /* nada */
    }
    return { ok: head.ok && !/text\/html/i.test(type), status: head.status, type };
}

const HOSTS: Host[] = [
    {
        name: "litterbox",
        expiresIn: "1h",
        max: 1000e6,
        upload: async (blob, name) => {
            const fd = new FormData();
            fd.append("reqtype", "fileupload");
            fd.append("time", "1h");
            fd.append("fileToUpload", blob, name);
            const r = await fetch("https://litterbox.catbox.moe/resources/internals/api.php", { method: "POST", body: fd });
            const text = (await r.text()).trim();
            if (!r.ok || !/^https?:\/\//.test(text)) throw new Error("litterbox: " + text.slice(0, 200));
            const check = await servesFile(text);
            if (!check.ok) throw new Error(`litterbox: the link does not return the file (${check.status} ${check.type})`);
            return text;
        },
    },
    {
        name: "tmpfiles",
        expiresIn: "60m",
        max: 100e6,
        upload: async (blob, name) => {
            const fd = new FormData();
            fd.append("file", blob, name);
            const r = await fetch("https://tmpfiles.org/api/v1/upload", { method: "POST", body: fd });
            const data = await r.json();
            const url: string | undefined = data?.data?.url;
            if (!url) throw new Error("tmpfiles: " + JSON.stringify(data).slice(0, 200));
            const html = await (await fetch(url.replace(/^http:/, "https:"))).text();
            const m = html.match(/<a[^>]+class="download"[^>]+href="([^"]+)"/i) || html.match(/href="(https:\/\/tmpfiles\.org\/dl\/[^"]+)"/i);
            if (!m) throw new Error("tmpfiles: download link not found");
            const check = await servesFile(m[1]);
            if (!check.ok) throw new Error(`tmpfiles: the direct link does not return the file (${check.status} ${check.type})`);
            return m[1];
        },
    },
];

export default async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (req.method !== "POST") return json(200, { ok: true, endpoint: "upload-temp", version: 2, host: "web" });
    if (!fromThisApp(req)) return json(403, { error: "upload-temp: forbidden" });
    let name = "video.mp4";
    try {
        name = decodeURIComponent(req.headers.get("x-file-name") || "video.mp4");
    } catch {
        /* default name */
    }
    name = name.replace(/[^\w.\- ]+/g, "_") || "video.mp4";
    const type = req.headers.get("content-type") || "video/mp4";
    const blob = new Blob([await req.arrayBuffer()], { type });
    const errors: string[] = [];
    for (const host of HOSTS) {
        if (blob.size > host.max) continue;
        try {
            const url = await host.upload(blob, name);
            return json(200, { url, host: host.name, expiresIn: host.expiresIn, skipped: errors });
        } catch (error) {
            errors.push(error instanceof Error ? error.message : String(error));
        }
    }
    return json(502, { error: "Could not host the video temporarily: " + errors.join(" | ") });
};

export const config = { path: "/upload-temp" };
