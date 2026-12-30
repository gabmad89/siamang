# Providers and request scripts

SIAMANG does not include any AI service. You connect your own providers in **Settings** (add or edit a provider). Each provider (a “channel”) has:

- a **name**,
- a **base URL** (for example `https://api.openai.com/v1`),
- an **API key** (stored only in your browser profile),
- an **API format**: `openai` (OpenAI-compatible) or `gemini` (Google Gemini API),
- a list of **models**, each tagged with a capability: `text`, `image`, `video`, or `audio`.

Models can be fetched from the provider’s `/models` endpoint or added by hand. You then choose default models for each capability, and you can override the model per canvas node.

## Supported provider types

| Type | How SIAMANG talks to it |
|---|---|
| **OpenAI-compatible** | Chat Completions for text and the Director, `/images/generations` and `/images/edits` for images, `/audio/speech` for TTS, `/audio/transcriptions` for speech-to-text. |
| **Gemini API** | `generateContent` for text and image models that return inline images. |
| **Async media gateway** | APIs that accept a generation request, return a `task_id`, and expose a task-status endpoint (`GET /tasks/{id}`). The bundled scripts in `src/assets/media-gateway-*-script.js` implement image, video, and audio generation for this pattern, including per-model parameter rules. |
| **Fish Audio** | Text-to-speech with the voice library, voice cloning, multi-speaker dialogue, and speech-to-text. Uses `src/assets/fish-audio-script.js` and the `/api-relay` helper (the TTS endpoint does not allow browser requests). |

### Enabling the media gateway scripts

The bundled media gateway scripts are applied automatically to every model of a provider whose base URL matches `VITE_MEDIA_GATEWAY_URL_PATTERN` (a case-insensitive regular expression, default `gateway`). Set it in `.env.local` before building:

```bash
VITE_MEDIA_GATEWAY_URL_PATTERN="my-gateway\.example\.com"
```

The scripts expect these endpoints relative to the base URL:

| Endpoint | Used for |
|---|---|
| `POST /images/generations` | Image tasks (text-to-image, edits with `image_urls`, masks, upscaling, layer separation) |
| `POST /videos/generations` | Video tasks (text-to-video, first/last frames, references, edit, extend) |
| `POST /audio/speech` | Text-to-speech (binary response) |
| `POST /music/generations`, `GET /music/tasks/{task_id}` | Music and song tasks |
| `GET /tasks/{task_id}` | Image/video task status: `data.status` (`submitted`, `processing`, `completed`, `failed`) and `data.result` (`images[].url[]`, `videos[].url[]`) |
| `GET /models` | Optional model discovery (new models are added to the channel automatically, at most every 6 hours) |

Per-model rules (accepted sizes, resolution names, durations, maximum references, whether `n > 1` is allowed, and more) live in the `RULES` tables at the top of each script. If the provider still rejects a parameter, the script removes it and retries once.

## Request scripts

Any model can use a **request script**: a small async JavaScript function body that SIAMANG runs instead of its built-in client. This is how non-standard APIs are supported without rebuilding the app. Open **Settings**, edit a provider, and use **Request script** next to a model.

The script receives these locals:

| Name | Type | Description |
|---|---|---|
| `prompt` | `string` | The final prompt |
| `images` | `string[]` | Input images (URLs or data URLs), in node order |
| `messages` | `array` | Chat messages (text models) |
| `params` | `object` | Capability-specific options: size, quality, count, duration, resolution, references with roles, audio, voice, and more |
| `model`, `baseUrl`, `apiKey` | `string` | The current model and channel |
| `systemPrompt`, `reasoningEffort` | `string` | Text-model settings |
| `http` | object | Axios-like client bound to `baseUrl` with the `Authorization: Bearer <apiKey>` header (`http.get`, `http.post`, …) |
| `request` | function | Lower-level request helper for absolute URLs |
| `poll(request, extract, { intervalMs, timeoutMs })` | function | Calls `request()` until `extract(result)` returns a value |
| `sleep(ms)` | function | Abortable delay |
| `signal` | `AbortSignal` | Cancelled when the user stops the generation |
| `onDelta(text)` | function | Streams partial text back to the UI (text models) |

The script must `return` its result. Expected shapes:

| Capability | Return value |
|---|---|
| `image` | A URL/data-URL string, an object with `url`, `dataUrl`, or `b64_json`, or an array of those |
| `video` | A URL string, a `Blob`, or an object with `url` / `video_url` / `result_url` (or `blob`, plus optional `taskId`, `credits`, `actualSeconds`) |
| `audio` | A `Blob`, a URL/data-URL string, or an object with `url`, `data`, or `b64_json` (base64) |
| `text` | A string |

Example (an imaginary async image API):

```js
// @utopia-script image v1
const { data } = await http.post("/images/generations", {
  model,
  prompt,
  size: params.size || "1:1",
  image_urls: images,
});
const taskId = data.data[0].task_id;
const urls = await poll(
  () => http.get(`/tasks/${taskId}`).then((r) => r.data.data),
  (task) => (task.status === "completed" ? task.result.images.flatMap((i) => i.url) : task.status === "failed" ? Promise.reject(new Error(task.error?.message || "failed")) : null),
  { intervalMs: 3000, timeoutMs: 600000 },
);
return urls.map((url) => ({ url }));
```

The first line (`// @utopia-script <capability> v<N>`) lets SIAMANG update bundled scripts automatically: a newer bundled version replaces an older one, while scripts without this header are never overwritten.

## Pricing estimates

`src/lib/models/pricing-data.ts` contains rough per-request cost estimates used to show a price hint before generating. They are approximate and provider-specific; edit or remove them for your provider.
