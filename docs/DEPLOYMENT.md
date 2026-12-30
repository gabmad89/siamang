# Deployment

SIAMANG is a static web app. You can run it locally, host it as a website/PWA, or package it as a desktop app.

## 1. Local development

```bash
npm install --legacy-peer-deps
npm run dev            # http://localhost:3000
```

The dev server is enough for providers that allow browser requests (CORS) and return downloadable files. For the same-origin helpers (`/proxy`, `/api-relay`, `/upload-temp`), use the local server below.

## 2. Local server (recommended for full functionality)

`desktop/server.js` is a dependency-free Node.js server that serves a production build and implements the helper endpoints.

```bash
npm run build                          # builds into dist/
cp -r dist desktop/dist                # or: cd desktop && npm run prepare-dist
node -e "require('./desktop/server').startServer({ port: 47123, distDir: 'desktop/dist', dataDir: '.siamang-data' })"
```

Then open <http://localhost:47123>. Use the same port every time: browser storage (canvases and settings) is tied to the origin.

| Endpoint | Description |
|---|---|
| `GET /proxy?url=https://…` | Fetches a remote file and returns it with CORS headers (used to download generated media). |
| `GET /api-relay` | Health check: `{ ok: true, endpoint: "api-relay" }`. |
| `POST\|GET\|PATCH\|DELETE /api-relay?url=https://…` | Forwards a request to an HTTPS API. Only these headers are forwarded: `authorization`, `content-type`, `accept`, `model`, `x-api-key`, `x-file-name`, `x-goog-api-key`, `anthropic-version`. |
| `POST /upload-temp` | Uploads the request body to a temporary public host (litterbox.catbox.moe, falling back to tmpfiles.org) and returns `{ url, host, expiresIn }`. Used only when a provider needs a public URL for an input file. |
| `GET /extract-video?url=…` | Optional: downloads a public Instagram/TikTok video with [yt-dlp](https://github.com/yt-dlp/yt-dlp) (must be installed or placed next to the server) so it can be used as a reference. Only use it with content you have the rights to use. |
| `POST /save-export` | Saves the body to `<exportDir>/<x-folder>/<x-file-name>` (desktop app: `Documents/SIAMANG/Exports`). |
| `POST /backup-config` | Desktop only: writes the exported settings to a local backup file. |
| `POST /apply-update` | Desktop only: installs a web build package (`.tgz` with `dist/index.html` and `dist/assets`) without reinstalling the app. |

> **Privacy note:** `/upload-temp` sends the file to a third-party public host for about one hour. Do not use features that require it with confidential media, or replace the hosts in `desktop/server.js` and `deploy/netlify/edge-functions/upload-temp.ts` with your own storage.

## 3. Hosted web app / PWA (Netlify)

```bash
npm run build:web                      # builds into dist-web/ (service worker + mobile UX)
```

The `deploy/` folder contains a ready-to-use Netlify setup:

```
deploy/
├─ netlify.toml                # SPA redirects, caching and security headers, edge functions
└─ netlify/
   ├─ edge-functions/          # proxy.ts, api-relay.ts, upload-temp.ts
   └─ edge-shared/shared.ts
```

To publish:

```bash
cp -r dist-web deploy/dist
cd deploy
npx netlify-cli deploy --prod          # first run: netlify login && netlify link
```

Any static host works for the app itself; only the helper endpoints need an edge/serverless runtime. If you host elsewhere, port the three edge functions (they are small and use only `fetch`).

Users can install the web app on iOS (Safari → Share → **Add to Home Screen**) and Android (Chrome → **Install app**).

## 4. Desktop app (Electron)

The desktop app wraps the same build with `desktop/server.js` on a fixed port (`47123`) so data persists between launches.

```bash
npm run build
cd desktop
npm install
npm run prepare-dist                   # copies ../dist into desktop/dist
npm start                              # run in development
npm run dist:win                       # Windows installer (NSIS)
npm run dist:mac                       # macOS zip (x64 + arm64)
```

Installers are written to `desktop/release/`. macOS builds are unsigned by default (`identity: null`); sign and notarize them for distribution.

Desktop data location: the Electron profile lives in the system app-data folder (`%APPDATA%\Utopia` on Windows, for compatibility with earlier versions). Exports are saved to `Documents/SIAMANG/Exports`.

## Timeline editor add-on

The **Timeline** page can embed a full multi-track video editor built separately as a WebAssembly app and served from `/timeline-editor/index.html`. It is **not included** in this repository. Without it, SIAMANG still supports sending clips to the timeline, Director auto-assembly, and quick MP4 export; the embedded editor view shows an empty state.

To add an editor, place its build in `public/timeline-editor/` before building. It communicates with SIAMANG through `postMessage` messages of type `utopia:timeline` and a shared IndexedDB database on the same origin.

## Environment variables

See [`.env.example`](../.env.example). All variables are optional and read at build time.
