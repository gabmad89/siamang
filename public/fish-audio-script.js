// @utopia-script fishaudio v3
// Fish Audio · texto a voz (POST {base}/v1/tts). Fuente: docs.fish.audio/api-reference/endpoint/openapi-v1/text-to-speech (18-09-2026).
//   · The model goes in the `model` HEADER (s1 | s2-pro | s2.1-pro | s2.1-pro-free | drama-3-preview).
//   · The voice is `reference_id` (32-character ID from the Fish Audio library or one of your own cloned voices).
//   · Emotion/tone: S2 accepts natural-language cues in brackets at the start of the text ("[whispering, tense] …");
//     S1 uses fixed tags in parentheses ("(sad)(whispering) …"). Utopia converts the node's “instructions” into that cue.
//   · The API sends no CORS headers for POST: the call goes through Utopia's local server relay (/api-relay).
//   · Multi-speaker dialogue (S2 / drama): params.turns = [{ voice, text }] → text with <|speaker:n|> and reference_id as a list (index = speaker).
//   · Pronunciation: params.pronunciation = { "Zephyra": "Z EH1 F IH0 R AH0" } → pronunciation_dictionary inline (CMU Arpabet / pinyin / romaji).
//   · Pauses: write [break] / [long-break] in the text (S2). Expressiveness: params.temperature / params.topP (0–1).
// Variables disponibles: prompt, params { voice, format, speed, instructions, pronunciation, turns, temperature, topP }, model, baseUrl, apiKey, request, signal.

const isVoiceId = (v) => /^[0-9a-f]{32}$/i.test(String(v || "").trim());
const turns = Array.isArray(params.turns) ? params.turns.filter((t) => t && isVoiceId(t.voice) && String(t.text || "").trim()) : [];
const text = turns.length ? turns.map((t) => String(t.text).trim()).join(" ") : String(prompt || "").trim();
if (!text) throw new Error("Missing the text to convert to speech.");
const voice = String(params.voice || (turns[0] && turns[0].voice) || "").trim();
if (!isVoiceId(voice)) {
  throw new Error("Fish Audio needs a voice from its library (32-character ID). Pick one in the audio settings panel (search voice) or paste its ID.");
}

const base = String(baseUrl || "https://api.fish.audio").replace(/\/+$/, "").replace(/\/v\d+$/i, "");
const origin = (typeof window !== "undefined" && /^https?:/.test(window.location.origin)) ? window.location.origin : "";

// Is the local server relay available? Without it, the browser blocks the call (CORS).
let relay = false;
if (origin) {
  try {
    const info = await request({ method: "get", url: origin + "/api-relay", headers: { "Cache-Control": "no-store" }, signal });
    relay = !!(info && info.endpoint === "api-relay");
  } catch (e) { relay = false; }
}
if (!relay) {
  throw new Error("Fish Audio doesn't support direct calls from the browser, and the running SIAMANG local server doesn't have the API relay. " +
    "Close the black “SIAMANG (local server)” window (or press Ctrl+C in it), reopen “Iniciar SIAMANG.bat” and try again. In the desktop app, close it and open it again.");
}

// Formato: Fish admite mp3 | wav | pcm | opus. Otros (aac, flac) → mp3.
const wanted = String(params.format || "mp3").toLowerCase();
const format = ["mp3", "wav", "pcm", "opus"].includes(wanted) ? wanted : "mp3";
const mime = { mp3: "audio/mpeg", wav: "audio/wav", pcm: "audio/pcm", opus: "audio/opus" }[format];

// Velocidad: prosody.speed 0.5–2.0
let speed = Number(params.speed);
if (!Number.isFinite(speed) || speed <= 0) speed = 1;
speed = Math.max(0.5, Math.min(2, speed));

// Instructions → emotion/tone cue at the start of the text.
//  S2 / drama: "[…]" in natural language (limited to one short sentence: long rules would be read aloud).
//  S1: only known tags in parentheses.
const S1_TAGS = ["happy","sad","angry","excited","calm","nervous","confident","surprised","satisfied","delighted","scared","worried","upset","frustrated","depressed","empathetic","embarrassed","disgusted","moved","proud","relaxed","grateful","curious","sarcastic","disdainful","unhappy","anxious","hysterical","indifferent","uncertain","doubtful","confused","disappointed","regretful","guilty","ashamed","jealous","envious","hopeful","optimistic","pessimistic","nostalgic","lonely","bored","contemptuous","sympathetic","compassionate","determined","resigned","hurried","shouting","screaming","whispering","soft","emphasis"];
const modelName = String(model || "").toLowerCase();
const isS1 = /^s1\b/.test(modelName);
let cue = String(params.instructions || "").replace(/\s+/g, " ").trim();
// If the node already has the cue written in the text ("[…] …" or "(…) …"), it is not duplicated.
const alreadyCued = /^\s*[\[(]/.test(text);
let spoken = text;
if (cue && !alreadyCued) {
  // Utopia (Director) adds long general rules; we keep the useful part: the first short sentence and the line's delivery.
  const delivery = /Delivery for this line:\s*([^.]+)\./i.exec(cue);
  const head = cue.split(/(?<=\.)\s+/)[0] || cue;
  let short = delivery ? delivery[1].trim() : head.replace(/\.$/, "").trim();
  if (short.length > 120) short = short.slice(0, 117).replace(/\s+\S*$/, "") + "…";
  if (isS1) {
    const tags = S1_TAGS.filter((t) => new RegExp("\\b" + t + "\\b", "i").test(short)).slice(0, 2);
    if (tags.length) spoken = tags.map((t) => "(" + t + ")").join("") + " " + text;
  } else if (short) {
    spoken = "[" + short + "] " + text;
  }
}

let referenceId = voice;
if (turns.length) {
  // Dialogue in a single generation: <|speaker:n|> per turn; the index is the voice's position in reference_id.
  if (isS1) throw new Error("Multi-speaker dialogue in a single audio is only documented in s2-pro, s2.1-pro, s2.1-pro-free and drama-3-preview (not in s1).");
  const voices = [];
  const parts = [];
  for (const t of turns) {
    const id = String(t.voice).trim().toLowerCase();
    let index = voices.indexOf(id);
    if (index < 0) { voices.push(id); index = voices.length - 1; }
    let line = String(t.text).trim();
    const c = String(t.cue || "").replace(/\s+/g, " ").trim();
    if (c && !/^\s*[\[(]/.test(line)) line = "[" + c.slice(0, 120) + "] " + line;
    parts.push("<|speaker:" + index + "|>" + line);
  }
  spoken = parts.join("");
  referenceId = voices;
}

const body = {
  text: spoken,
  reference_id: referenceId,
  format,
  latency: "normal",
  normalize: true,
  prosody: { speed, volume: 0 },
};
if (format === "mp3") body.mp3_bitrate = 128;
// Expressiveness (documented: temperature and top_p between 0 and 1; default 0.7)
const temperature = Number(params.temperature);
if (Number.isFinite(temperature) && temperature >= 0 && temperature <= 1) body.temperature = temperature;
const topP = Number(params.topP);
if (Number.isFinite(topP) && topP >= 0 && topP <= 1) body.top_p = topP;
// Inline pronunciation dictionary (phonetic-alphabet values only: Arpabet "K UW2 B ER0", pinyin "chong2", accented romaji)
const pron = params.pronunciation && typeof params.pronunciation === "object" ? params.pronunciation : null;
if (pron) {
  const items = [];
  for (const key of Object.keys(pron)) {
    const value = String(pron[key] || "").trim();
    if (!key.trim() || !value) continue;
    const ok = /^[A-Z]{1,3}[0-2]?( [A-Z]{1,3}[0-2]?)+$/.test(value) || /^[a-zü]+[1-5]( [a-zü]+[1-5])*$/.test(value) || /^[a-zāīūēō]{2,24}$/.test(value);
    if (ok) items.push({ key: key.trim().slice(0, 256), value: value.slice(0, 1024), case_sensitive: false });
  }
  if (items.length) body.pronunciation_dictionary = [{ items }];
}

let data;
try {
  data = await request({
    method: "post",
    url: origin + "/api-relay?url=" + encodeURIComponent(base + "/v1/tts"),
    data: body,
    headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json", model: String(model || "s2.1-pro") },
    responseType: "blob",
    signal,
  });
} catch (e) {
  const r = e && e.response;
  let detail = (e && e.message) || "";
  if (r && r.data) {
    try { detail = typeof r.data === "string" ? r.data : (r.data instanceof Blob ? await r.data.text() : JSON.stringify(r.data)); } catch (_) { /* no details */ }
    try { const j = JSON.parse(detail); detail = j.message || j.detail || j.error || detail; } catch (_) { /* not JSON */ }
  }
  if (r && r.status === 402) throw new Error("Fish Audio: no API credits (402). Web plan credits don't apply to the API: top up “API credit” at fish.audio/app/developers or use the free model s2.1-pro-free.");
  if (r && r.status === 401) throw new Error("Fish Audio: invalid API key (401).");
  if (r && r.status === 503) throw new Error("Fish Audio: servidor saturado (503); reintenta en unos segundos.");
  throw new Error("Fish Audio: " + String(detail).slice(0, 300));
}
if (!(data instanceof Blob)) throw new Error("Fish Audio returned no audio.");
if (data.type && data.type.includes("json")) {
  let msg = "";
  try { const j = JSON.parse(await data.text()); msg = j.message || j.detail || j.error || ""; } catch (_) { /* no details */ }
  throw new Error("Fish Audio: " + (msg || "response without audio"));
}
if (data.size < 200) throw new Error("Fish Audio returned empty audio.");
return data.type && data.type.startsWith("audio/") ? data : new Blob([data], { type: mime });
