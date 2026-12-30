<p align="center">
  <img src="public/siamang-logo.svg" alt="SIAMANG" width="120" />
</p>

<h1 align="center">SIAMANG</h1>

<p align="center">
  <strong>An open-source AI creative studio for film, video, and UGC.</strong><br />
  Infinite canvas · image &amp; video generation · AI voices · an AI “Director” agent · a built-in timeline editor
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-black.svg" /></a>
  <img alt="React 19" src="https://img.shields.io/badge/React-19-black.svg" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5-black.svg" />
  <img alt="Vite" src="https://img.shields.io/badge/Vite-7-black.svg" />
</p>

---

SIAMANG is a browser-first workspace where you plan, generate, and edit visual stories on an infinite canvas. Every image, video clip, voice line, and note is a node you can connect, remix, and send to the timeline. You bring your own API keys; SIAMANG never ships with credentials and never sends your keys anywhere except the providers you configure.

It runs as:

- a **web app / installable PWA** (desktop and mobile browsers),
- a **desktop app** (Electron) with a small local server for downloads, uploads, and exports,
- or a **self-hosted static site** (for example on Netlify, with the included edge functions).

<p align="center">
  <img src="docs/screenshots/prompt-library.png" alt="Prompt library with cinematography presets" width="100%" />
</p>
<p align="center">
  <img src="docs/screenshots/canvas-library.png" alt="Canvas library" width="49%" />
  <img src="docs/screenshots/timeline.png" alt="Timeline" width="49%" />
</p>

## In plain words

SIAMANG is a whiteboard for making videos with AI. You put ideas on a canvas, turn them into images, turn the images into video clips, give your characters voices, and edit everything into a finished video — or ask the **Director** to do it for you from a one-line idea.

**Typical workflow**

1. Connect your AI provider once (paste your API key in **Settings**).
2. Create a canvas and describe an image → **Generate**.
3. Connect that image to a video node → describe the motion → **Generate**.
4. Add a voice line and connect it for lip sync (on models that support it).
5. Send the clips to the **Timeline** and export an MP4.

New here? Start with the **[User guide](docs/USER_GUIDE.md)** — a simple tour of every feature.

## Features

- **Infinite canvas** — image, video, audio, and text nodes; connect nodes to pass references (first/last frames, characters, styles, voices) into the next generation.
- **Image studio** — text-to-image, reference-based editing, masked inpainting, AI upscaling, background removal, and layer separation (where the model supports it). Model-aware settings only show the sizes, resolutions, and options each model actually accepts.
- **Video studio** — text-to-video, image-to-video (first/last frame), multimodal references, video editing and extension, and native lip sync for models that support driving audio.
- **Voices** — text-to-speech, multi-speaker dialogue, voice library search, and voice cloning through [Fish Audio](https://fish.audio) or any OpenAI-compatible TTS endpoint.
- **Director** — an LLM agent that turns a brief into a production: a story bible (characters, locations, voices), a shot list, generated keyframes and clips, continuity checks, voice review, and automatic assembly on the timeline.
- **Timeline** — “send to timeline” from any canvas node, automatic assembly by the Director, and quick export. The full multi-track editor is an optional WebAssembly add-on served from `/timeline-editor/` (not included in this repository; see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#timeline-editor-add-on)).
- **UGC & motion tools** — one-click templates for avatar-style UGC clips, dubbing, and motion graphics.
- **Prompt library** — a curated cinematography library (shot sizes, camera moves, lighting, lenses, film looks) with translations.
- **Bring your own providers** — OpenAI-compatible APIs, the Gemini API, async “media gateway” APIs (task + polling), and Fish Audio. Each model can use a custom request script, so new providers can be added without rebuilding the app.
- **Local-first data** — projects, canvases, and settings live in your browser (IndexedDB/localStorage). Optional WebDAV backup.
- **7 UI languages** — US English (default), Spanish, French, German, Italian, Russian, and Simplified Chinese.

## Quick start

Requirements: **Node.js 20+** and npm.

```bash
git clone https://github.com/gabmad89/siamang.git
cd siamang
npm install --legacy-peer-deps
npm run dev
```

Open <http://localhost:3000>, open **Settings**, add a provider (base URL + your API key), and pick your default image, video, text, and audio models.

> Some media providers return files that browsers cannot download directly (no CORS headers), or only accept reference videos by public URL. For those features, run the app through the desktop app or the local server, or deploy it with the included edge functions. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

### Useful scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the Vite dev server on port 3000 |
| `npm run build` | Production build into `dist/` |
| `npm run build:web` | Web/PWA build (service worker, mobile UX) into `dist-web/` |
| `npm run typecheck` | TypeScript type check |
| `npm test` | Run the unit tests (Vitest) |
| `npm run format` | Format the code with Prettier |

## Configuration

All provider settings are entered in the app and stored locally in your browser. Build-time options are optional; copy [`.env.example`](.env.example) to `.env.local` to use them:

| Variable | Purpose |
|---|---|
| `VITE_MEDIA_GATEWAY_URL_PATTERN` | Case-insensitive regular expression matched against a provider base URL to enable the bundled async media-gateway request scripts (default: `gateway`). |
| `VITE_ANALYTICS_GA4_ID` | Optional Google Analytics 4 measurement ID. Analytics are disabled when empty. |
| `VITE_ANALYTICS_BAIDU_ID` | Optional Baidu Analytics site ID. |
| `VITE_DEV_PLUGINS` | Comma-separated plugin URLs loaded in development. |

## Documentation

- [User guide](docs/USER_GUIDE.md) — what you can do and how, step by step
- [Architecture](docs/ARCHITECTURE.md) — how the app is organized
- [Providers and request scripts](docs/PROVIDERS.md) — connecting AI providers and writing custom model scripts
- [Deployment](docs/DEPLOYMENT.md) — web, PWA, Netlify, local server, and desktop builds
- [Director agent](docs/DIRECTOR.md) — how the AI production agent works
- [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md)

## Privacy and security

- No API keys, tokens, or accounts are bundled. You add your own keys in **Settings**; they are stored only in your browser profile (or the desktop app’s profile).
- Requests go directly from your browser to the providers you configure. When a provider blocks browser requests (CORS), the optional local server or edge function relays the request without storing it.
- Temporary public hosting is used only when a provider requires a public URL for an input file (for example, a reference video). Those links expire after about one hour.

## Credits

SIAMANG builds on excellent open-source work:

- [Infinite Canvas](https://github.com/basketikun/infinite-canvas) (MIT) — the original canvas and studio foundation
- React, Vite, Tailwind CSS, shadcn/ui, Ant Design, Zustand, i18next, Mediabunny, and many other packages listed in `package.json`

See [NOTICE.md](NOTICE.md) for license details.

## License

[MIT](LICENSE) © 2026 SIAMANG contributors
