// @utopia-script audio v3
// v3 (11/11/2026) · Versions as selector models: suno-v6-wild / suno-v6-mini (version) and flowmusic-lyria-3.5 (model "flowmusic" + version "lyria-3.5", docs flow-music/music-lyria-3-5).
// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Request script for Media Gateway AUDIO models in Utopia:
//  · Voz (texto a voz): gpt-4o-mini-tts, tts-1, tts-1-hd… → POST /v1/audio/speech (respuesta binaria).
//  · Music and songs: suno, flowmusic → POST /v1/music/generations (async task) + GET /v1/music/tasks/{id}.
// Fuente: the provider docs/en/api-reference/audios/tts · audios/suno/generation · audios/flow-music/music
// Applied automatically to the audio models of the Media Gateway provider (Settings → Providers).

const lower = String(model).toLowerCase();
const isSuno = /^suno/.test(lower);
const isFlow = /flowmusic|flow-music/.test(lower);
const isMusic = isSuno || isFlow;

const postJson = async (path, payload, opts) => {
  try { return await http.post(path, payload, opts); }
  catch (e) {
    const d = e && e.response && e.response.data;
    const msg = d && ((d.error && (d.error.message || d.error.code)) || d.message || d.msg);
    throw new Error("Media Gateway" + (e && e.response ? " (HTTP " + e.response.status + ")" : "") + ": " + (msg || (typeof d === "string" ? d.slice(0, 300) : e && e.message) || "error desconocido"));
  }
};

// ───────────── Voz (texto a voz) ─────────────
if (!isMusic) {
  const format = String((params && params.format) || "mp3");
  const body = { model, input: String(prompt).slice(0, 4096), voice: (params && params.voice) || "alloy", response_format: format, speed: Number((params && params.speed) || 1) };
  // "instructions" (tone, style) is only documented for gpt-4o-mini-tts; omitted in tts-1
  if (params && params.instructions && /gpt-4o-mini-tts/.test(lower)) body.instructions = String(params.instructions);
  const blob = await postJson("/audio/speech", body, { responseType: "blob", signal });
  if (blob && blob.type && blob.type.includes("json")) {
    // Media Gateway returns JSON on error even when we request binary
    let msg = ""; try { const j = JSON.parse(await blob.text()); msg = (j.error && j.error.message) || j.msg || j.message || ""; } catch (e) { /* no JSON */ }
    throw new Error("Media Gateway: " + (msg || "the speech request returned no audio"));
  }
  return blob;
}

// ───────────── Music (Suno / FlowMusic) ─────────────
const text = String(prompt || "").trim();
// If the text has structure tags ([Verse], [Chorus]…) or several short lines, it's treated as LYRICS; otherwise as a style description.
const looksLikeLyrics = /\[(verse|chorus|intro|outro|bridge|estribillo|verso|hook)\b/i.test(text) || (text.split("\n").filter((l) => l.trim()).length >= 4 && text.length / Math.max(1, text.split("\n").length) < 60);
const seconds = Number(params && params.seconds) || 0;
const instrumental = String(params && params.instrumental) === "true";
let body;
if (isSuno) {
  // version required: v6 (standard), v6-wild or v6-mini (params.version); custom_model_id overrides it
  const aliasVersion = (lower.match(/^suno-(v6(?:-wild|-mini)?)$/) || [])[1];
  body = { model: "suno", version: aliasVersion || (/^(v6|v6-wild|v6-mini)$/.test(String(params && params.version)) ? String(params.version) : "v6"), custom: looksLikeLyrics, audio_format: /^(mp3|m4a|wav)$/.test(String(params && params.format)) ? String(params.format) : "mp3" };
  if (looksLikeLyrics) {
    body.prompt = text.slice(0, 5000);
    if (params && params.style) body.style = String(params.style).slice(0, 1000);
    if (params && params.title) body.title = String(params.title).slice(0, 80);
    if (seconds) body.duration = Math.min(360, Math.max(10, Math.round(seconds)));
  } else {
    body.prompt = text.slice(0, 3000);
  }
  if (instrumental) body.instrumental = true;
  if (params && params.vocalGender) body.vocal_gender = String(params.vocalGender);
  if (params && params.personaId) { body.custom = true; body.persona_id = String(params.personaId); }
  if (params && params.customModelId) { delete body.version; body.custom_model_id = String(params.customModelId); }
} else {
  body = { model: "flowmusic" };
  if (/lyria-3\.5/.test(lower) || String(params && params.version) === "lyria-3.5") body.version = "lyria-3.5";
  if (looksLikeLyrics) body.lyrics = text; else body.sound_prompt = text;
  if (params && params.style && looksLikeLyrics) body.sound_prompt = String(params.style);
  if (params && params.title) body.title = String(params.title);
  if (seconds) body.length = Math.min(240, Math.max(1, Math.round(seconds)));
}
const submit = await postJson("/music/generations", body, { signal });
if (submit && submit.code && submit.code !== 200) throw new Error("Media Gateway: " + (submit.message || submit.msg || JSON.stringify(submit).slice(0, 300)));
const first = Array.isArray(submit && submit.data) ? submit.data[0] : (submit && submit.data);
const taskId = first && (first.task_id || first.id);
if (!taskId) throw new Error("Media Gateway returned no task_id: " + JSON.stringify(submit).slice(0, 300));
const done = await poll(
  () => http.get("/music/tasks/" + taskId, { signal }),
  (res) => {
    const d = res && res.data;
    if (!d) return null;
    if (d.status === "failed" || d.status === "error" || d.status === "cancelled") {
      const e = d.error || d.message || d.fail_reason || d;
      const msg = typeof e === "string" ? e : (e && (e.message || e.msg)) || JSON.stringify(e).slice(0, 300);
      throw new Error("Media Gateway: music task failed — " + msg);
    }
    return d.status === "completed" || d.status === "succeeded" || d.status === "done" ? d : null;
  },
  { intervalMs: 4000, timeoutMs: 900000 }
);
// Find the audio URL in the result (mp3 / wav / m4a), whatever the exact shape
const found = [];
const walk = (v, depth) => {
  if (depth > 6 || v == null) return;
  if (typeof v === "string") { if (/^https?:\/\//.test(v)) found.push(v); return; }
  if (Array.isArray(v)) { v.forEach((x) => walk(x, depth + 1)); return; }
  if (typeof v === "object") Object.values(v).forEach((x) => walk(x, depth + 1));
};
walk(done.result || done, 0);
const audioUrl = found.find((u) => /\.(mp3|wav|m4a|aac|flac|ogg|opus)(\?|$)/i.test(u)) || found.find((u) => /audio/i.test(u));
if (!audioUrl) throw new Error("Media Gateway: the task finished without an audio URL: " + JSON.stringify(done).slice(0, 300));
const proxyUrl = window.location.origin + "/proxy?url=" + encodeURIComponent(audioUrl);
const blob = await request({ method: "get", url: proxyUrl, responseType: "blob", signal });
return blob;
