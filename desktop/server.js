// SIAMANG internal server (formerly Utopia): serves the built app (dist), acts as a download proxy for the
// results from the media gateway (its server does not allow direct downloads from the browser) and saves
// backups of the settings in the user data folder.
const http = require("http");
const fs = require("fs");
const path = require("path");

const MIME = {
    ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
    ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".svg": "image/svg+xml", ".ico": "image/x-icon",
    ".webp": "image/webp", ".woff": "font/woff", ".woff2": "font/woff2", ".txt": "text/plain", ".md": "text/markdown", ".wasm": "application/wasm", ".avif": "image/avif", ".xml": "application/xml", ".mp4": "video/mp4", ".webm": "video/webm", ".mp3": "audio/mpeg", ".ttf": "font/ttf", ".otf": "font/otf", ".webmanifest": "application/manifest+json",
};

async function proxy(req, res, target) {
    if (!/^https?:\/\//i.test(target)) { res.writeHead(400); return res.end("invalid url"); }
    try {
        const upstream = await fetch(target, { redirect: "follow" });
        const headers = {
            "Access-Control-Allow-Origin": "*",
            "Content-Type": upstream.headers.get("content-type") || "application/octet-stream",
            "Cache-Control": "no-store",
        };
        const len = upstream.headers.get("content-length");
        if (len) headers["Content-Length"] = len;
        res.writeHead(upstream.status, headers);
        const buf = Buffer.from(await upstream.arrayBuffer());
        res.end(buf);
    } catch (err) {
        res.writeHead(502, { "Access-Control-Allow-Origin": "*", "Content-Type": "text/plain" });
        res.end("proxy error: " + err.message);
    }
}

// Temporary hosting for reference videos. the media gateway only accepts videos by public http(s) URL and does not allow
// file uploads, so the video is uploaded to a temporary public host (expires on its own) and the URL is returned.
// POST /upload-temp  (body: video bytes; optional X-File-Name header)  →  { url, host, expiresIn }
const TEMP_HOSTS = [
    {
        name: "litterbox", expiresIn: "1h", max: 1000e6,
        upload: async (blob, name) => {
            const fd = new FormData();
            fd.append("reqtype", "fileupload");
            fd.append("time", "1h");
            fd.append("fileToUpload", blob, name);
            const r = await fetch("https://litterbox.catbox.moe/resources/internals/api.php", { method: "POST", body: fd });
            const text = (await r.text()).trim();
            if (!r.ok || !/^https?:\/\//.test(text)) throw new Error("litterbox: " + text.slice(0, 200));
            // 1.9.133 · the link is checked to make sure it serves the file before handing it to the provider (otherwise the provider returns 404/410)
            const head = await fetch(text, { headers: { Range: "bytes=0-1023" } });
            const type = head.headers.get("content-type") || "";
            try { await head.body?.cancel(); } catch {}
            if (!head.ok || /text\/html/i.test(type)) throw new Error("litterbox: the link does not return the file (" + head.status + " " + type + ")");
            return text;
        },
    },
    {
        name: "tmpfiles", expiresIn: "60m", max: 100e6,
        upload: async (blob, name) => {
            const fd = new FormData();
            fd.append("file", blob, name);
            const r = await fetch("https://tmpfiles.org/api/v1/upload", { method: "POST", body: fd });
            const json = await r.json();
            const url = json && json.data && json.data.url;
            if (!url) throw new Error("tmpfiles: " + JSON.stringify(json).slice(0, 200));
            // 1.9.133 · tmpfiles no longer serves the file at /dl/<id>/<name> (it returns its HTML page): the direct link is signed
            // inside that page (<a class="download" href="https://tmpfiles.org/dl/<signature>/<id>/<name>">). It is read and checked.
            const page = url.replace(/^http:/, "https:");
            const html = await (await fetch(page)).text();
            const m = html.match(/<a[^>]+class="download"[^>]+href="([^"]+)"/i) || html.match(/href="(https:\/\/tmpfiles\.org\/dl\/[^"]+)"/i);
            if (!m) throw new Error("tmpfiles: download link not found");
            const direct = m[1];
            const head = await fetch(direct, { headers: { Range: "bytes=0-1023" } });
            const type = head.headers.get("content-type") || "";
            try { await head.body?.cancel(); } catch {}
            if (!head.ok || /text\/html/i.test(type)) throw new Error("tmpfiles: the direct link does not return the file (" + head.status + " " + type + ")");
            return direct;
        },
    },
];

// API relay for providers whose API doesn't accept direct calls from the browser (no CORS), e.g. Fish Audio.
//   GET  /api-relay                              → { ok, endpoint: "api-relay", version }
//   POST|GET|DELETE|PATCH /api-relay?url=https://api.fish.audio/v1/tts
//        forwards method, body and auth/content headers; returns status, type and body with CORS.
// https destinations only. The server only listens on this machine, so only the local app can use it.
const RELAY_FORWARD_HEADERS = ["authorization", "content-type", "accept", "model", "x-api-key", "x-file-name", "x-goog-api-key", "anthropic-version"];
function apiRelay(req, res, target) {
    const reply = (code, body) => { res.writeHead(code, { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
    if (!target) return reply(200, { ok: true, endpoint: "api-relay", version: 1 });
    if (!/^https:\/\//i.test(target)) return reply(400, { error: "api-relay: only https destinations are allowed" });
    const chunks = [];
    let size = 0;
    req.on("data", (c) => { chunks.push(c); size += c.length; if (size > 200e6) req.destroy(); });
    req.on("end", async () => {
        try {
            const headers = {};
            for (const name of RELAY_FORWARD_HEADERS) if (req.headers[name]) headers[name] = req.headers[name];
            const body = chunks.length ? Buffer.concat(chunks) : undefined;
            const upstream = await fetch(target, { method: req.method, headers, body: body && req.method !== "GET" && req.method !== "HEAD" ? body : undefined, redirect: "follow" });
            const buf = Buffer.from(await upstream.arrayBuffer());
            res.writeHead(upstream.status, {
                "Access-Control-Allow-Origin": "*",
                "Access-Control-Expose-Headers": "*",
                "Content-Type": upstream.headers.get("content-type") || "application/octet-stream",
                "Content-Length": buf.length,
                "Cache-Control": "no-store",
            });
            res.end(buf);
        } catch (err) {
            reply(502, { error: "api-relay: " + err.message });
        }
    });
}

function uploadTemp(req, res) {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => { chunks.push(c); size += c.length; if (size > 1000e6) req.destroy(); });
    req.on("end", async () => {
        const name = decodeURIComponent(req.headers["x-file-name"] || "video.mp4").replace(/[^\w.\- ]+/g, "_") || "video.mp4";
        const blob = new Blob([Buffer.concat(chunks)], { type: req.headers["content-type"] || "video/mp4" });
        const errors = [];
        for (const host of TEMP_HOSTS) {
            if (blob.size > host.max) continue;
            try {
                const url = await host.upload(blob, name);
                res.writeHead(200, { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" });
                return res.end(JSON.stringify({ url, host: host.name, expiresIn: host.expiresIn, skipped: errors }));
            } catch (err) { errors.push(err.message); }
        }
        res.writeHead(502, { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Could not host the video temporarily: " + errors.join(" | ") }));
    });
}

// Utopia update without an installer: a web-x.y.z.tgz package (dist/ folder) is uploaded from Settings → Updates
// and the server extracts it over the app folder. That way no new .exe runs and Windows/Mac show no warnings.
//   GET  /app-info      → { version, date, source, platform }
//   POST /apply-update  (body: .tgz bytes) → { ok, version }
const zlib = require("zlib");

function readVersionInfo(dir) {
    try { return JSON.parse(fs.readFileSync(path.join(dir, "version.json"), "utf8")); } catch { return { version: "0.0.0", date: "" }; }
}
function compareVersions(a, b) {
    const pa = String(a || "0").split(".").map((n) => parseInt(n, 10) || 0);
    const pb = String(b || "0").split(".").map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0); }
    return 0;
}
function parseTar(buf) {
    const entries = [];
    const text = (o, l) => buf.subarray(o, o + l).toString("utf8").replace(/\0[\s\S]*$/, "");
    let pos = 0, longName = null;
    while (pos + 512 <= buf.length) {
        const h = buf.subarray(pos, pos + 512);
        if (h.every((b) => b === 0)) break;
        let name = text(pos, 100);
        const size = parseInt(text(pos + 124, 12).trim() || "0", 8) || 0;
        const type = String.fromCharCode(h[156] || 48);
        const prefix = text(pos + 257, 6) === "ustar" ? text(pos + 345, 155) : "";
        const data = buf.subarray(pos + 512, pos + 512 + size);
        pos += 512 + Math.ceil(size / 512) * 512;
        if (type === "L") { longName = data.toString("utf8").replace(/\0+$/, ""); continue; }
        if (longName) { name = longName; longName = null; } else if (prefix) name = prefix + "/" + name;
        if (type === "x" || type === "g") continue; // cabeceras pax
        entries.push({ name, type, data });
    }
    return entries;
}
function applyUpdate(req, res, targetDir, onApplied) {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => { chunks.push(c); size += c.length; if (size > 300e6) req.destroy(); });
    req.on("end", () => {
        const reply = (code, body) => { res.writeHead(code, { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
        try {
            const entries = parseTar(zlib.gunzipSync(Buffer.concat(chunks)));
            const files = entries.filter((e) => e.type === "0" || e.type === "\0").map((e) => ({ rel: e.name.replace(/^\.?\/?/, "").replace(/^dist\//, ""), data: e.data }));
            if (!files.some((f) => f.rel === "index.html") || !files.some((f) => /^assets\/index-.*\.js$/.test(f.rel))) {
                return reply(400, { error: "The file is not a SIAMANG update package (it must contain dist/index.html and dist/assets)." });
            }
            const versionFile = files.find((f) => f.rel === "version.json");
            const next = versionFile ? JSON.parse(versionFile.data.toString("utf8")) : { version: "" };
            fs.mkdirSync(targetDir, { recursive: true });
            for (const f of files) {
                if (!f.rel || f.rel.includes("..") || path.isAbsolute(f.rel)) continue;
                const out = path.join(targetDir, f.rel);
                fs.mkdirSync(path.dirname(out), { recursive: true });
                fs.writeFileSync(out, f.data);
            }
            // Cleans old bundles from assets/ (only the ones from the new package remain)
            try {
                const keep = new Set(files.filter((f) => f.rel.startsWith("assets/")).map((f) => path.basename(f.rel)));
                for (const name of fs.readdirSync(path.join(targetDir, "assets"))) if (!keep.has(name)) fs.unlinkSync(path.join(targetDir, "assets", name));
            } catch { /* no previous assets */ }
            if (onApplied) onApplied(targetDir);
            reply(200, { ok: true, version: next.version || "", files: files.length });
        } catch (err) {
            reply(400, { error: "Could not apply the update: " + err.message });
        }
    });
}

// Video editor (Timeline, based on OpenCut): static export in dist/editor, served under /editor/.
// `dirs` = [updated folder, folder bundled with the app]: whatever isn't in the update (e.g. the editor,
// which doesn't travel in the update packages) is served from the bundled copy.
function findFile(dirs, rel) {
    for (const dir of dirs) {
        const file = path.normalize(path.join(dir, rel));
        if (file.startsWith(dir) && fs.existsSync(file) && fs.statSync(file).isFile()) return file;
    }
    return null;
}
function serveEditor(res, dirs, pathname) {
    const rel = decodeURIComponent(pathname.replace(/^\/editor\/?/, ""));
    if (rel.includes("..")) { res.writeHead(403); return res.end(); }
    const file = findFile(dirs, path.join("editor", rel)) || findFile(dirs, path.join("editor", rel, "index.html")) || findFile(dirs, path.join("editor", "projects", "index.html"));
    if (!file) { res.writeHead(404); return res.end(); }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream", "Cache-Control": ext === ".html" ? "no-store" : "public, max-age=3600" });
    fs.createReadStream(file).pipe(res);
}

function serveStatic(res, dirs, pathname) {
    const rel = decodeURIComponent(pathname);
    if (rel.includes("..")) { res.writeHead(403); return res.end(); }
    // public video editor resources (fonts, icons) referenced from the root; otherwise SPA (index.html)
    const file = findFile(dirs, rel) || (rel.endsWith("/") && rel.length > 1 ? findFile(dirs, path.join(rel, "index.html")) : null) || findFile(dirs, path.join("editor", rel)) || findFile(dirs, "index.html");
    if (!file) { res.writeHead(404); return res.end(); }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream", "Cache-Control": ext === ".html" ? "no-store" : "public, max-age=3600" });
    fs.createReadStream(file).pipe(res);
}

function backupConfig(req, res, dataDir) {
    let raw = "";
    req.on("data", (c) => { raw += c; if (raw.length > 20e6) req.destroy(); });
    req.on("end", () => {
        try {
            JSON.parse(raw);
            const dir = path.join(dataDir, "backups");
            fs.mkdirSync(dir, { recursive: true });
            const stamp = new Date().toISOString().replace(/[:.]/g, "-");
            fs.writeFileSync(path.join(dataDir, "utopia-config.json"), raw);
            fs.writeFileSync(path.join(dir, `utopia-config-${stamp}.json`), raw);
            // keep only the 20 most recent copies
            fs.readdirSync(dir).filter((f) => f.startsWith("utopia-config-")).sort().slice(0, -20).forEach((f) => fs.unlinkSync(path.join(dir, f)));
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ ok: true }));
        } catch (err) {
            res.writeHead(400, { "Content-Type": "text/plain" });
            res.end("backup error: " + err.message);
        }
    });
}


// Local network addresses (non-internal IPv4): to open SIAMANG from a phone/tablet on the same wifi (Settings → Open on mobile)

/** Fixed addresses by MACHINE NAME (they don't change when switching wifi): http://NAME:port (Windows/Android on most
 *  routers) and http://name.local:port (iPhone/iPad/Mac via Bonjour/mDNS). */
function hostUrls(port) {
    try {
        const host = String(require("os").hostname() || "").trim();
        if (!host) return [];
        const short = host.split(".")[0].toLowerCase();
        return [`http://${short}.local:${port}`, `http://${short}:${port}`];
    } catch (e) { return []; }
}

function lanUrls(port) {
    const out = [];
    try {
        const ifaces = require("os").networkInterfaces();
        for (const name of Object.keys(ifaces)) {
            for (const info of ifaces[name] || []) {
                const family = typeof info.family === "string" ? info.family : info.family === 4 ? "IPv4" : "IPv6";
                if (family !== "IPv4" || info.internal) continue;
                if (/^169\.254\./.test(info.address)) continue;
                const virtual = /virtual|vmware|vbox|hyper-v|wsl|docker|vEthernet/i.test(name);
                out.push({ url: `http://${info.address}:${port}`, virtual });
            }
        }
    } catch { /* no interfaces */ }
    return out.sort((a, b) => Number(a.virtual) - Number(b.virtual)).map((x) => x.url);
}

// ── Extract video from TikTok / Instagram (1.9.126) ─────────────────────────────────────────────────────────────
// Uses yt-dlp installed on this PC (winget install yt-dlp). The browser can't download it alone (the platforms block it).
//   GET /extract-video            → { ok, ytdlp: "version" | null }
//   GET /extract-video?url=<url>  → video bytes (mp4) | { error, detail }
const { execFile } = require("child_process");
const EXTRACT_HOSTS = /(^|\.)(tiktok\.com|instagram\.com|instagr\.am)$/i;
// Desktop app: yt-dlp.exe is looked for next to the executable (resources), in the app's data folder, in the folder
// “Downloads\infinite-canvas” (where the browser version has it), in WinGet and in PATH.
let YTDLP_EXTRA_DIRS = [];
function ytdlpCandidates() {
    const home = process.env.USERPROFILE || process.env.HOME || "";
    const list = [process.resourcesPath, ...YTDLP_EXTRA_DIRS, home && path.join(home, "Downloads", "infinite-canvas")].filter(Boolean).map((d) => path.join(d, "yt-dlp.exe"));
    if (process.env.LOCALAPPDATA) list.push(path.join(process.env.LOCALAPPDATA, "Microsoft", "WinGet", "Links", "yt-dlp.exe"));
    return list.filter((c) => { try { return fs.existsSync(c); } catch { return false; } }).concat(["yt-dlp"]);
}
function runYtdlp(args, timeout) {
    const cands = ytdlpCandidates();
    return new Promise((resolve, reject) => {
        const tryAt = (i) => {
            if (i >= cands.length) return reject(Object.assign(new Error("yt-dlp is not installed"), { code: "no_ytdlp" }));
            execFile(cands[i], args, { timeout, windowsHide: true, maxBuffer: 8e6 }, (err, stdout, stderr) => {
                if (err && err.code === "ENOENT") return tryAt(i + 1);
                if (err) return reject(Object.assign(new Error(String(stderr || err.message).trim().slice(-800)), { code: err.killed ? "timeout" : "failed" }));
                resolve(String(stdout));
            });
        };
        tryAt(0);
    });
}
function extractErrorCode(err) {
    if (err.code === "no_ytdlp" || err.code === "timeout") return err.code;
    const m = String(err.message || "");
    if (/login|logged.in|cookies|rate.limit/i.test(m)) return "login_required";
    if (/private|not available|unavailable|removed|blocked|404/i.test(m)) return "unavailable";
    if (/larger than max|max.filesize/i.test(m)) return "too_big";
    if (/unsupported url/i.test(m)) return "unsupported_site";
    return "failed";
}
async function extractVideo(req, res, url) {
    const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Expose-Headers": "X-File-Name, X-Video-Title" };
    const json = (status, body) => { res.writeHead(status, { ...cors, "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
    const target = (url.searchParams.get("url") || "").trim();
    if (!target) {
        try { return json(200, { ok: true, ytdlp: (await runYtdlp(["--version"], 20000)).trim() || null }); }
        catch { return json(200, { ok: true, ytdlp: null }); }
    }
    let parsed;
    try { parsed = new URL(target); } catch { return json(400, { error: "bad_url" }); }
    if (!/^https?:$/.test(parsed.protocol) || !EXTRACT_HOSTS.test(parsed.hostname)) return json(400, { error: "unsupported_site" });
    const dir = fs.mkdtempSync(path.join(require("os").tmpdir(), "siamang-extract-"));
    try {
        const out = await runYtdlp([
            "--no-playlist", "--no-progress", "--no-warnings", "--no-simulate", "--restrict-filenames", "--max-filesize", "200M",
            "-f", "b[ext=mp4][vcodec~='^(avc|h264)']/b[ext=mp4]/b",
            "-o", path.join(dir, "%(id)s.%(ext)s"), "--print", "after_move:title", "--", parsed.href,
        ], 180000);
        const file = fs.readdirSync(dir).filter((f) => !/\.(part|ytdl|tmp)$/i.test(f)).map((f) => path.join(dir, f)).find((f) => fs.statSync(f).isFile());
        if (!file) return json(502, { error: "failed", detail: "no file" });
        const ext = path.extname(file).slice(1).toLowerCase();
        const type = ext === "webm" ? "video/webm" : ext === "mov" ? "video/quicktime" : "video/mp4";
        const site = /instagr/i.test(parsed.hostname) ? "instagram" : "tiktok";
        const buf = fs.readFileSync(file);
        res.writeHead(200, { ...cors, "Content-Type": type, "Content-Length": buf.length, "Cache-Control": "no-store",
            "X-File-Name": `${site}-${path.basename(file)}`, "X-Video-Title": encodeURIComponent(String(out).trim().split(/\r?\n/).pop() || "").slice(0, 600) });
        res.end(buf);
    } catch (err) {
        json(502, { error: extractErrorCode(err), detail: String(err.message || "").slice(-400) });
    } finally {
        try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
    }
}

// Export to disk: saves a file (body = bytes) to <exportDir>/<folder>/<name> (Documents/Utopia/Exports in the desktop app).
//   POST /save-export  cabeceras x-folder y x-file-name → { ok, path }
function saveExport(req, res, exportDir) {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => { chunks.push(c); size += c.length; if (size > 2000e6) req.destroy(); });
    req.on("end", () => {
        const clean = (v, fallback) => (decodeURIComponent(v || "").replace(/[\\/:*?"<>|]+/g, "-").replace(/\.\.+/g, ".").trim() || fallback);
        const folder = clean(req.headers["x-folder"], "export");
        const name = clean(req.headers["x-file-name"], "archivo.bin");
        const dir = path.join(exportDir, folder);
        try {
            fs.mkdirSync(dir, { recursive: true });
            const out = path.join(dir, name);
            fs.writeFileSync(out, Buffer.concat(chunks));
            res.writeHead(200, { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" });
            res.end(JSON.stringify({ ok: true, path: out, bytes: size }));
        } catch (err) {
            res.writeHead(500, { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: String((err && err.message) || err) }));
        }
    });
}

function startServer({ port, distDir, dataDir, updateDir, bundledDir, bundledVersion, exportDir }) {
    // The served folder can change on the fly when an update is applied (updateDir = userData/app/dist)
    if (dataDir) YTDLP_EXTRA_DIRS = [dataDir];
    const ctx = { distDir, source: updateDir && distDir === updateDir ? "updated" : "bundled" };
    const dirs = () => (bundledDir && bundledDir !== ctx.distDir ? [ctx.distDir, bundledDir] : [ctx.distDir]);
    return new Promise((resolve, reject) => {
        const server = http.createServer((req, res) => {
            const url = new URL(req.url, `http://localhost:${port}`);
            if (req.method === "OPTIONS") {
                res.writeHead(204, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS" });
                return res.end();
            }
            if (url.pathname === "/api-relay") return apiRelay(req, res, url.searchParams.get("url") || "");
            if (url.pathname === "/proxy") return proxy(req, res, url.searchParams.get("url") || "");
            if (url.pathname === "/extract-video") return extractVideo(req, res, url);
            if (url.pathname === "/upload-temp" && req.method === "POST") return uploadTemp(req, res);
            if (url.pathname === "/app-info") {
                const info = readVersionInfo(ctx.distDir);
                res.writeHead(200, { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" });
                return res.end(JSON.stringify({ version: info.version, date: info.date || "", source: ctx.source, bundledVersion: bundledVersion || "", platform: process.platform, canUpdate: Boolean(updateDir), lanUrls: lanUrls(port), hostUrls: hostUrls(port) }));
            }
            if (url.pathname === "/apply-update" && req.method === "POST" && updateDir) return applyUpdate(req, res, updateDir, () => { ctx.distDir = updateDir; ctx.source = "updated"; });
            if (url.pathname === "/upload-temp") { res.writeHead(200, { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" }); return res.end(JSON.stringify({ ok: true, endpoint: "upload-temp", version: 2 })); }
            if (url.pathname === "/backup-config" && req.method === "POST") return backupConfig(req, res, dataDir);
            if (url.pathname === "/save-export" && req.method === "POST") return saveExport(req, res, exportDir || path.join(dataDir, "Exports"));
            if (url.pathname === "/editor" || url.pathname.startsWith("/editor/")) return serveEditor(res, dirs(), url.pathname);
            serveStatic(res, dirs(), url.pathname);
        });
        server.on("error", reject);
        server.listen(port, "0.0.0.0", () => resolve(server));
    });
}

module.exports = { startServer, readVersionInfo, compareVersions };

// Direct use (without Electron): node server.js [port] — serves ./dist and saves backups in ./data
if (require.main === module) {
    const port = Number(process.argv[2]) || 47123;
    startServer({ port, distDir: path.join(__dirname, "dist"), dataDir: path.join(__dirname, "data") }).then(() =>
        console.log(`SIAMANG lista en http://localhost:${port}`),
    );
}
