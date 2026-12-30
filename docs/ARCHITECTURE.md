# Architecture

SIAMANG is a single-page React application (React 19, TypeScript, Vite, Tailwind CSS v4, shadcn/ui and Ant Design). All user data lives in the browser; there is no SIAMANG backend. Optional helpers (a local Node.js server or edge functions) only relay requests that browsers cannot make on their own.

```
┌──────────────────────────── Browser / Electron window ────────────────────────────┐
│  React app (src/)                                                                 │
│   ├─ pages/         Canvas, Assets, Prompts, UGC, Motion, Timeline, Settings      │
│   ├─ components/    canvas nodes & panels, director, timeline, model pickers      │
│   ├─ stores/        Zustand stores (persisted to IndexedDB / localStorage)         │
│   ├─ services/api/  image / video / audio / text calls + request-script runner    │
│   ├─ lib/           director agent, models & pricing data, media utils, runtime   │
│   └─ assets/        bundled request scripts (media gateway, Fish Audio)           │
└───────────────┬──────────────────────────────────────────────┬────────────────────┘
                │ direct HTTPS (CORS-friendly providers)         │ same-origin helpers
                ▼                                                ▼
        AI providers (OpenAI-compatible,          /proxy · /api-relay · /upload-temp · /save-export
        Gemini, media gateways, Fish Audio)       (desktop/server.js or deploy/netlify edge functions)
```

## Source layout

| Path | Contents |
|---|---|
| `src/pages/` | Route-level screens. `/canvas` and `/canvas/:id` are the main workspace; `/config` is Settings. |
| `src/components/canvas/` | Canvas nodes (image, video, audio, text, config), node panels, connection handling, upscale/mask dialogs. |
| `src/components/director/` | The Director panel (chat, plan review, shot list, voice review). |
| `src/components/timeline/` | Timeline page integration and the bridge to the timeline editor add-on. |
| `src/stores/` | Zustand stores: providers and models (`use-config-store`), canvases, Director projects (`use-director-store`), themes, prompt sources. |
| `src/services/api/` | Capability calls (`image.ts`, `video.ts`, `audio.ts`, text/LLM) and `model-plugin.ts`, which runs per-model request scripts. |
| `src/lib/models/` | Model capability data (sizes, durations, references, lip sync), pricing estimates, provider model sync. |
| `src/lib/director/` | Director tools, LLM loop, model selection, audio planning, continuity checks, edit decision lists, auto-assembly. |
| `src/lib/media/`, `src/lib/images/` | Client-side media utilities: trimming, frame extraction, resizing, output-size estimates. |
| `src/lib/runtime/` | Platform detection (desktop vs. web), file delivery, service worker registration, web shims. |
| `src/i18n/` | i18next setup and locale files (en-US is the default and the reference locale). |
| `src/assets/` | Request scripts bundled into the app (`media-gateway-*-script.js`, `fish-audio-script.js`). |
| `public/` | Static files: icons, PWA manifest, service worker, prompt library, and copies of the request scripts. |
| `deploy/` | Netlify configuration and edge functions (`proxy`, `api-relay`, `upload-temp`). |
| `desktop/` | Electron shell (`main.js`) and the local server (`server.js`). |

## Data and persistence

- **Settings and providers** are persisted with Zustand to `localStorage` (`infinite-canvas:ai_config_store`). API keys stay in the browser profile.
- **Canvases, media, and Director projects** are stored in IndexedDB through `localforage` (`infinite-canvas` database).
- **Backups**: Settings → Import/Export settings, optional WebDAV sync, and (desktop only) an automatic local backup of the configuration file.

Storage is tied to the page origin. The desktop app therefore always serves the UI from the same fixed port (`http://localhost:47123`).

## Request pipeline

1. A node or the Director asks a capability service (for example `services/api/image.ts`) to generate something.
2. The service resolves the selected model and its provider channel (base URL, API key, API format).
3. If the model has a **request script**, `runModelPlugin` executes it with a small, sandboxed set of helpers (`http`, `request`, `poll`, `sleep`, `signal`, `onDelta`). Otherwise the built-in OpenAI-compatible or Gemini client is used.
4. Results are normalized (image URLs, video URLs, audio blobs, text) and written back to the canvas.

See [PROVIDERS.md](PROVIDERS.md) for the request-script contract.

## Same-origin helpers

Some providers do not allow browser downloads (no CORS headers), require a public URL for input files, or reject browser preflight requests. SIAMANG uses four optional same-origin endpoints:

| Endpoint | Purpose |
|---|---|
| `GET /proxy?url=…` | Downloads a remote file and returns it with CORS headers. |
| `/api-relay?url=…` | Forwards an API request (selected headers only) to an HTTPS endpoint for providers that block browser requests. |
| `POST /upload-temp` | Hosts a file temporarily (about one hour) on a public file host and returns its URL. |
| `POST /save-export` | Desktop only: saves an exported file to `Documents/SIAMANG/Exports/<folder>`. |

They are implemented twice: in `desktop/server.js` (desktop app and local server) and in `deploy/netlify/edge-functions/` (hosted web version).

## Testing

Unit tests live in `src/__tests__/` and run with Vitest in a jsdom environment. They cover request-script behavior (parameter mapping per model, retries, role handling), model capability rules, Director helpers, and audio/voice logic.

```bash
npm test
npm run typecheck
```
