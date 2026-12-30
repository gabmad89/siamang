// @utopia-script video v37
// v37 (13/11/2026) · Kling (v4, v4-flash, v3-omni, video-o1) requires reference videos with sides of 720 to 2160 px: a WhatsApp video
// of 480×848 gave “An input file is in a format this model can't process”. It is upscaled before sending.
// v36 (13/11/2026) · Reference video below the model's minimum pixel count (seedance 2.x / MiniMax-H3: 409,600 px; e.g. WhatsApp 480×848)
// → it is upscaled in the browser before sending (previously: “Reference video #1 … Unsupported media format”).
// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Request script for Media Gateway VIDEO models in Infinite Canvas 0.16
// (grok-imagine-video, veo3.1, kling, sora-2, seedance, happyhorse, wan, hailuo, vidu, pixverse, etc.)
// Already applied to all video models from the Media Gateway provider. If you add a new one:
// Settings → Providers → Edit (Media Gateway) → model's "Request script" → paste → Save.
// Requires the app running with  node server.js 61155  (download proxy).

// v35 (11/11/2026) · Full review against the provider docs: the limits (duration, resolutions with their exact spelling, formats,
// number of references, input video duration) come from each model's spec sheet (params.limits) and no longer from fixed caps.
// New: kling-v4 (3–30 s, image_with_roles, audio_urls), kling-v4-flash (3–20 s, 720p, no format in I2V), viduq4, pixverse-v6-max,
// gemini-omni-1.2 (3–15 s), muse-video-ext. Fixes: Kling 2.6/3.0/Omni/O1 use mode std/pro/4k (not "resolution"); Hailuo in lowercase
// (768p/1080p, 02 = 5/10 s); MiniMax-H3-Max 480P/768P/1080P and 5–15 s; Omni preview/1.1 without "duration"; Seedance 2.x with "size";
// PixVerse v6 and Grok 1.5 ext with "size"; HappyHorse with first_frame_image and video_url; Veo official with first/last_frame_image;
// SkyReels with ref_videos; Vidu q3-pro/turbo without format when there is an image.

// http.post wrapper that returns Media Gateway's actual message when the request fails (instead of "status code 400")
const postJson = async (path, payload, opts) => {
  try { return await http.post(path, payload, opts); }
  catch (e) {
    const d = e && e.response && e.response.data;
    const msg = d && ((d.error && (d.error.message || d.error.code)) || d.message || d.msg);
    throw new Error("Media Gateway" + (e && e.response ? " (HTTP " + e.response.status + ")" : "") + ": " + (msg || (typeof d === "string" ? d.slice(0, 300) : e && e.message) || "error desconocido"));
  }
};


// ───────────── Reference image roles (Director continuity) ─────────────
// Utopia sends params.imageRoles aligned with `images`: role = first_frame | last_frame | character | location | style | "" (auto).
// Each Media Gateway family accepts different roles (the provider docs): this function translates the intent into the real fields
// and returns which references it could not use (so they aren't silently discarded).
function buildImageInputs(family, urls, roles) {
  const items = urls.map((url, i) => ({ url, role: (roles[i] && roles[i].role) || "", subject: (roles[i] && roles[i].subject) || "", name: (roles[i] && roles[i].name) || ("image " + (i + 1)) }));
  const explicit = items.some((it) => it.role);
  const first = items.find((it) => it.role === "first_frame");
  const last = items.find((it) => it.role === "last_frame");
  const refs = items.filter((it) => it.role !== "first_frame" && it.role !== "last_frame");
  const out = { body: {}, dropped: [], mode: "", elements: [] };
  const frames = [first, last].filter(Boolean).map((it) => it.url);
  const legacyFrames = () => { // no roles: 1 = first frame, 2 = first and last
    if (items.length === 1) return { first: items[0].url };
    if (items.length === 2) return { first: items[0].url, last: items[1].url };
    return null;
  };
  // Subjects (characters/locations) grouped by entity for Kling's element_list: 2–4 photos per subject, the first one frontal
  const subjects = [];
  for (const it of refs.filter((r) => r.role === "character")) {
    const key = it.subject || it.name;
    let slot = subjects.find((sj) => sj.key === key);
    if (!slot) { slot = { key, name: String(key).replace(/[^\w]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 32) || ("subject" + (subjects.length + 1)), urls: [] }; subjects.push(slot); }
    if (slot.urls.length < 4) slot.urls.push(it.url);
  }
  const drop = (list, why) => list.forEach((it) => out.dropped.push({ name: it.name, role: it.role, why }));
  switch (family) {
    case "seedance2":
    case "wanr2v": {
      const withRoles = [];
      if (first) withRoles.push({ url: first.url, role: "first_frame" });
      if (last && family === "seedance2") withRoles.push({ url: last.url, role: "last_frame" }); else if (last) drop([last], "wan2.7-r2v does not support a last frame");
      refs.slice(0, family === "wanr2v" ? 5 : 9).forEach((it) => withRoles.push({ url: it.url, role: "reference_image" }));
      drop(refs.slice(family === "wanr2v" ? 5 : 9), "reference limit");
      if (!explicit) { const lf = legacyFrames(); if (lf) { withRoles.length = 0; withRoles.push({ url: lf.first, role: "first_frame" }); if (lf.last) withRoles.push({ url: lf.last, role: "last_frame" }); } else { withRoles.length = 0; items.slice(0, 9).forEach((it) => withRoles.push({ url: it.url, role: "reference_image" })); } }
      out.body.image_with_roles = withRoles;
      out.mode = withRoles.some((w) => w.role !== "reference_image") ? "frames" : "reference";
      break;
    }
    case "seedance1": {
      const lf = explicit ? { first: first && first.url, last: last && last.url } : legacyFrames();
      const withRoles = [];
      if (lf && lf.first) withRoles.push({ url: lf.first, role: "first_frame" });
      if (lf && lf.last) withRoles.push({ url: lf.last, role: "last_frame" });
      if (!withRoles.length && refs.length) { withRoles.push({ url: refs[0].url, role: "first_frame" }); drop(refs.slice(1), "seedance 1.x only supports first/last frame"); }
      else drop(refs, "seedance 1.x only supports first/last frame");
      out.body.image_with_roles = withRoles; out.mode = "frames";
      break;
    }
    case "kling3":
    case "klingomni": {
      if (explicit) {
        if (first) out.body.image_urls = [first.url]; if (first && last) out.body.image_urls.push(last.url); else if (last) drop([last], "Kling requires a first frame along with the last");
        const usable = subjects.filter((sj) => sj.urls.length >= 2).slice(0, 3);
        subjects.filter((sj) => sj.urls.length < 2).forEach((sj) => {
          // A single portrait per subject: Kling requires 2–4 photos; in Omni it goes as a standalone reference, in v3 only if there is no frame
          if (family === "klingomni") { (out.body.image_with_roles ||= []).push({ url: sj.urls[0], role: "reference" }); }
          else if (!out.body.image_urls) out.body.image_urls = [sj.urls[0]];
          else out.dropped.push({ name: sj.key, role: "character", why: "Kling v3 needs 2–4 photos per character for element_list" });
        });
        if (usable.length) { out.body.element_list = usable.map((sj) => ({ name: sj.name, description: "the same person as in the reference photos: identical face, hair, skin tone, build and wardrobe", element_input_urls: sj.urls })); out.elements = usable.map((sj) => sj.name); }
        const others = refs.filter((r) => r.role !== "character");
        if (family === "klingomni" && others.length) { const w = (out.body.image_with_roles ||= []); if (out.body.image_urls) { out.body.image_urls.forEach((u, i) => w.unshift({ url: u, role: i === 0 ? "first_frame" : "last_frame" })); delete out.body.image_urls; } others.slice(0, 4).forEach((it) => w.push({ url: it.url, role: "reference" })); }
        else drop(others, "Kling v3 no admite referencias de escenario/estilo (usa un fotograma clave)");
        if (family === "klingomni" && out.body.image_urls && out.body.image_with_roles) { out.body.image_urls.forEach((u, i) => out.body.image_with_roles.unshift({ url: u, role: i === 0 ? "first_frame" : "last_frame" })); delete out.body.image_urls; }
      } else {
        const lf = legacyFrames();
        if (lf) { out.body.image_urls = [lf.first]; if (lf.last) out.body.image_urls.push(lf.last); }
        else out.body.image_urls = items.slice(0, family === "klingomni" ? 4 : 2).map((it) => it.url);
      }
      out.mode = out.body.element_list ? "elements" : "frames";
      break;
    }
    case "klingv4": {
      // kling-v4 / kling-v4-flash (the provider docs/kling-v4): image_with_roles first_frame / last_frame / keyframe (≤8) / reference_image (≤10).
      // v4-flash: I2V with exactly 1 first frame (no last frame) and ≤10 references.
      const flash = /flash/.test(String(roles && roles.__model || ""));
      const withRoles = [];
      const lf = explicit ? (first ? { first: first.url, last: last && last.url } : null) : legacyFrames();
      if (lf && lf.first) {
        withRoles.push({ url: lf.first, role: "first_frame" });
        if (lf.last && !flash) withRoles.push({ url: lf.last, role: "last_frame" }); else if (lf.last) out.dropped.push({ name: "last frame", role: "last_frame", why: "kling-v4-flash does not support a last frame" });
        if (explicit) drop(refs, "Kling V4: fotogramas y referencias son modos distintos");
        out.mode = "frames";
      } else {
        const list = explicit ? refs : items;
        list.slice(0, 10).forEach((it) => withRoles.push({ url: it.url, role: "reference_image" }));
        drop(list.slice(10), "Kling V4 supports 10 reference images");
        out.mode = "reference";
      }
      out.body.image_with_roles = withRoles;
      break;
    }
    case "klingturbo": {
      // kling-3.0-turbo (docs): first_frame_image only
      const lf = explicit ? { first: (first || refs[0] || {}).url } : { first: items[0].url };
      if (lf.first) out.body.first_frame_image = lf.first;
      drop(items.filter((it) => it.url !== lf.first), "kling-3.0-turbo only supports a first frame");
      out.mode = "frames";
      break;
    }
    case "veo": {
      if (explicit && frames.length) { out.body.image_urls = frames; out.body.generation_type = "frame"; drop(refs, "Veo 3.1 en modo fotogramas no admite referencias"); }
      else if (explicit && refs.length) { out.body.image_urls = refs.slice(0, 3).map((it) => it.url); out.body.generation_type = "reference"; drop(refs.slice(3), "Veo 3.1 admite 3 referencias"); }
      else { const lf = legacyFrames(); if (lf) { out.body.image_urls = [lf.first]; if (lf.last) out.body.image_urls.push(lf.last); out.body.generation_type = "frame"; } else { out.body.image_urls = items.slice(0, 3).map((it) => it.url); out.body.generation_type = "reference"; } }
      out.mode = out.body.generation_type;
      break;
    }
    case "veoofficial": {
      const lf = explicit ? { first: (first || refs[0] || {}).url, last: last && last.url } : legacyFrames() || { first: items[0].url };
      if (lf.first) out.body.first_frame_image = lf.first;
      if (lf.last) out.body.last_frame_image = lf.last;
      drop(items.filter((it) => it.url !== lf.first && it.url !== lf.last), "Veo 3.1 official only supports first/last frame");
      out.mode = "frames";
      break;
    }
    case "happyhorse":
    case "pixverse": {
      // HappyHorse / PixVerse (docs): one frame → first_frame_image (I2V; PixVerse v6 also supports last_frame_image); several → image_urls (references)
      const lf = explicit ? (frames.length ? { first: (first || {}).url, last: last && last.url } : null) : (items.length === 1 ? { first: items[0].url } : null);
      if (lf && lf.first) {
        out.body.first_frame_image = lf.first;
        if (lf.last && family === "pixverse") out.body.last_frame_image = lf.last;
        drop(items.filter((it) => it.url !== lf.first && it.url !== lf.last), "references are not used with an initial frame");
        out.mode = "frames";
      } else {
        const list = explicit ? refs : items;
        out.body.image_urls = list.slice(0, family === "pixverse" ? 7 : 9).map((it) => it.url);
        out.mode = "reference";
      }
      break;
    }
    case "hailuo": {
      const lf = explicit ? { first: (first || refs[0] || {}).url, last: last && last.url } : legacyFrames() || { first: items[0].url };
      if (lf.first) out.body.first_frame_image = lf.first;
      if (lf.last) out.body.last_frame_image = lf.last;
      drop(refs.filter((it) => it.url !== lf.first), "Hailuo only supports first/last frame");
      out.mode = "frames";
      break;
    }
    case "minimaxh3": {
      if (explicit && frames.length) { out.body.first_frame_image = frames[0]; if (last) out.body.last_frame_image = last.url; drop(refs, "MiniMax-H3: fotogramas y referencias son excluyentes"); out.mode = "frames"; }
      else if (explicit) { out.body.image_urls = refs.slice(0, 9).map((it) => it.url); drop(refs.slice(9), "limit of 9 references"); out.mode = "reference"; }
      else { const lf = legacyFrames(); if (lf) { out.body.first_frame_image = lf.first; if (lf.last) out.body.last_frame_image = lf.last; out.mode = "frames"; } else { out.body.image_urls = items.slice(0, 9).map((it) => it.url); out.mode = "reference"; } }
      break;
    }
    case "wan": {
      const lf = explicit ? { first: (first || refs[0] || {}).url, last: last && last.url } : legacyFrames() || { first: items[0].url };
      out.body.image_urls = [lf.first].concat(lf.last ? [lf.last] : []);
      drop(refs.filter((it) => it.url !== lf.first), "Wan 2.x only supports first/last frame");
      out.mode = "frames";
      break;
    }
    case "skyreels": {
      // SkyReels V4 (the provider docs/skyreels-v4): I2V = first_frame_image / end_frame_image; Omni = ref_images[{tag:"@Actor-1", type:"image", image_urls:[…]}]
      // (1–3 subjects, ≤5 photos each). I2V and Omni CANNOT be mixed. With reference audio (lip sync "Omni Audio Sync"), Omni is used (see audio block).
      const chars = refs.filter((it) => it.role === "character");
      const others = refs.filter((it) => it.role !== "character");
      if (explicit && chars.length && !frames.length) {
        const groups = [];
        for (const it of chars) { const key = it.subject || it.name; let g = groups.find((x) => x.key === key); if (!g) { g = { key, urls: [] }; groups.push(g); } g.urls.push(it.url); }
        out.body.ref_images = groups.slice(0, 3).map((g, i) => ({ tag: "@Actor-" + (i + 1), type: "image", image_urls: g.urls.slice(0, 5) }));
        out.elements = out.body.ref_images.map((r) => r.tag.slice(1));
        drop(groups.slice(3).flatMap((g) => chars.filter((it) => g.urls.includes(it.url))), "SkyReels admite 3 sujetos");
        drop(others, "SkyReels Omni only uses subjects (character); scene/style go in the prompt");
        out.mode = "reference";
      } else {
        const lf = explicit ? { first: (first || refs[0] || {}).url, last: last && last.url } : legacyFrames() || { first: items[0].url };
        if (lf.first) out.body.first_frame_image = lf.first;
        if (lf.last) out.body.end_frame_image = lf.last;
        drop(refs.filter((it) => it.url !== lf.first && it.url !== lf.last), "SkyReels I2V only supports first/last frame");
        out.mode = "frames";
      }
      break;
    }
    default: {
      // vidu, grok, sora, pixverse, happyhorse, omni…: image_urls en orden (fotogramas primero, luego referencias)
      const ordered = explicit ? frames.concat(refs.map((it) => it.url)) : items.map((it) => it.url);
      const cap = family === "sora" ? 1 : family === "vidu" ? 7 : 9;
      out.body.image_urls = ordered.slice(0, cap);
      if (ordered.length > cap) out.dropped.push({ name: "…", role: "", why: "limit of " + cap + " images" });
      out.mode = explicit && frames.length ? "frames" : "reference";
    }
  }
  return out;
}

const lower = String(model).toLowerCase();
const isHappyHorse = lower.includes("happyhorse");
const isVeo = lower.includes("veo");
const isSora = lower.includes("sora");
const isMinimaxH3 = lower.includes("minimax-h3");
const isHailuo = lower.includes("hailuo");
const isOmni = lower.includes("omni-flash") || lower.includes("gemini-omni");
const isWan = lower.startsWith("wan");
const isSeedance = lower.includes("seedance");
const isKlingEdit = /kling-v3-omni|kling-video-o1|kling-o1/i.test(lower);
const isWanEdit = /videoedit|video-edit/i.test(lower);
const isKlingV4 = /kling-v4/.test(lower);
// Kling 2.6 / 3.0 / 3.0 Omni / O1 (docs): quality is chosen with mode (std = 720p · pro = 1080p · 4k only v3/v3-omni), not with "resolution"
const isKlingMode = /kling-v3(-omni)?$|kling-v2-6$|kling-video-o1/.test(lower);
// v27 · Kling Motion Control (the provider docs/kling-v2-6/kling-v2-6-motion-control-generation): image_url + video_url +
// character_orientation ("image": 3–10 s video · "video": 3–30 s) + mode ("std" | "pro") + keep_original_sound ("yes" | "no")
const isMotion = /motion-control/i.test(lower);
const motion = (params && params.motion) || {};
const motionOrientation = motion.orientation === "image" ? "image" : "video";
// v28 · UGC talking shot with seedance-2.5 (the provider docs/seedance-2-5): image_urls = the face still (single identity),
// video_urls = real UGC reference clip (2–30 s; camera, light, shake and pauses), size, resolution 480p (test) | 1080p (delivery),
// duration 4–30 in a SINGLE pass; the prompt cites the inputs as @图片1 / @视频1.
const ugcReference = !!(params && params.ugcReference) && /seedance-2\.5/.test(lower);
// Motion · “Change character” (1.9.127): seedance-2.5 video editing (the provider docs/seedance-2-5:
// omni_reference_task_type "edit" → size "adaptive", duration -1, source video 4–30 s). The video is kept (scene, other people,
// objects, cuts and camera) and only the protagonist's face/identity changes to that of @图片1…
const replaceEdit = !!(motion && motion.replace) && /seedance-2\.5/.test(lower);
let uploadedImages = [];
// Video→video models: with an input video, reference photos are sent as-is (no reframing)
const hasRefVideos = Array.isArray(params && params.videos) && params.videos.length > 0;
const isVideoEdit = isWanEdit || isKlingEdit || /v2v|extend|continu/i.test(lower);
const nearest = (n, allowed) => allowed.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a));

const body = { model, prompt };
let seconds = Number(params && params.seconds) || 0;
const limits = (params && params.limits) || {};
const hasDurationSpec = (Array.isArray(limits.durations) && limits.durations.length) || !!limits.durationRange;
if (isVeo && !/official/.test(lower)) seconds = 0; // Veo 3.1 (unofficial) in Media Gateway: fixed 8 s duration
else if (hasDurationSpec) { /* the model spec takes precedence (see below) */ }
else if (isHappyHorse && seconds) seconds = Math.min(15, Math.max(3, Math.round(seconds)));
else if (isSora && seconds) seconds = nearest(seconds, [4, 8, 12, 16, 20]);
else if (isHailuo && seconds) seconds = nearest(seconds, [6, 10]); // Hailuo: only 6 or 10 s
else if (isMinimaxH3 && seconds) seconds = Math.min(15, Math.max(4, Math.round(seconds))); // MiniMax-H3: 4–15 s
else if (isOmni && seconds) seconds = lower.includes("omni-flash-ext") ? nearest(seconds, [4, 6, 8, 10]) : Math.min(10, Math.max(3, Math.round(seconds))); // Omni: 4/6/8/10 s (Ext) o 3–10 s
else if (isSeedance && seconds) seconds = /seedance-2\.5/.test(lower) ? Math.min(30, Math.max(4, Math.round(seconds))) : Math.min(/seedance-1/.test(lower) ? 12 : 15, Math.max(2, Math.round(seconds)));
// Model spec limits (sent by Utopia in params.limits): generic automatic adjustments
if (seconds && Array.isArray(limits.durations) && limits.durations.length && !limits.durations.includes(seconds)) seconds = nearest(seconds, limits.durations);
else if (seconds && limits.durationRange) seconds = Math.min(limits.durationRange.max, Math.max(limits.durationRange.min, Math.round(seconds)));
if (seconds) body.duration = seconds;
// Gemini Omni Flash preview / 1.1 Flash: no duration parameter (the model picks it)
if (/gemini-omni-flash-preview|gemini-omni-1\.1-flash$/.test(lower)) delete body.duration;
// Model native audio (node / Director plan "Audio" setting): only where Media Gateway documents the parameter.
//  · kling-v3 / kling-v3-omni: "audio" (boolean, default false)   · seedance-2.x: "generate_audio" (default true)
//  · wan2.6-i2v-flash: "audio" (false = silent video)   · wan2.5-preview: audio cannot be disabled   · Veo/Sora/others: no documented parameter
const wantsNativeAudio = String(params && params.generateAudio) !== "false";
// kling-v3 multi_shot (the provider docs/kling-v3): up to 6 shots, ≤512 characters per shot, the durations add up to the total (3–15 s).
// It is the only documented way for several shots to share the SAME native voice and continuity (a single generation).
const multiShot = Array.isArray(params && params.multiShot) ? params.multiShot.filter((s) => s && s.prompt).slice(0, 6) : [];
if (/kling-v3$/.test(lower) && multiShot.length >= 2) {
  const durations = multiShot.map((s) => Math.max(1, Math.round(Number(s.seconds) || 3)));
  let total = durations.reduce((a, b) => a + b, 0);
  if (total > 15) { const k = 15 / total; for (let i = 0; i < durations.length; i += 1) durations[i] = Math.max(1, Math.floor(durations[i] * k)); total = durations.reduce((a, b) => a + b, 0); }
  body.multi_shot = true;
  body.shot_type = "customize";
  body.multi_prompt = multiShot.map((s, i) => ({ index: i + 1, prompt: String(s.prompt).slice(0, 512), duration: durations[i] }));
  body.duration = total;
  seconds = total;
} else if (multiShot.length >= 2) console.warn("[Utopia] " + model + " does not document multi_shot: the shot sequence is ignored.");
if (/kling-v3/.test(lower)) body.audio = wantsNativeAudio;
else if (isSeedance && !/seedance-1/.test(lower)) body.generate_audio = wantsNativeAudio;
else if (/wan2\.6-i2v-flash/.test(lower)) body.audio = wantsNativeAudio;

const ratio = String((params && params.ratio) || "auto").trim().toLowerCase();
let aspect = "";
if (ratio && ratio !== "auto") {
  const specRatios = Array.isArray(limits.aspectRatios) ? limits.aspectRatios.filter((r) => /^\d+(\.\d+)?:\d+(\.\d+)?$/.test(r)) : [];
  const VIDEO_RATIOS = specRatios.length ? specRatios : ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9", "3:2", "2:3"];
  const rv = (r) => { const [a, b] = r.split(":").map(Number); return a / b; };
  const snap = (v) => VIDEO_RATIOS.reduce((best, r) => (Math.abs(Math.log(rv(r) / v)) < Math.abs(Math.log(rv(best) / v)) ? r : best), VIDEO_RATIOS[0]);
  let m;
  if ((m = ratio.match(/^(\d+)\s*[x×]\s*(\d+)$/))) aspect = snap(Number(m[1]) / Number(m[2]));
  else if ((m = ratio.match(/^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/))) aspect = VIDEO_RATIOS.includes(ratio) ? ratio : snap(Number(m[1]) / Number(m[2]));
  else aspect = ratio === "portrait" ? "9:16" : "16:9";
}
// Format parameter name by family (verified against the API: the video comes out vertical with 9:16):
//  · HappyHorse: "size"   · Wan: "size"+"aspect_ratio"   · Seedance: "ratio"+"aspect_ratio"   · resto (Grok, Veo, Kling, Sora, Vidu, PixVerse, SkyReels, Flux, Omni, MiniMax-H3): "aspect_ratio"
//  · Hailuo (MiniMax-Hailuo-*): does not accept format in text→video (always 16:9); for vertical, it needs a vertical first frame.
const applyAspect = (value) => {
  delete body.size; delete body.ratio; delete body.aspect_ratio;
  if (!value || isHailuo) return;
  if (isHappyHorse || /pixverse-v6$|grok-imagine-1\.5-video-ext/.test(lower)) body.size = value;
  else if (isSeedance && !/seedance-1/.test(lower)) { body.size = value; body.aspect_ratio = value; body.ratio = value; }
  else if (isWan) { body.size = value; body.aspect_ratio = value; }
  else if (isSeedance) { body.ratio = value; body.aspect_ratio = value; } // with "resolution" Media Gateway looks at aspect_ratio; without it, ratio
  else body.aspect_ratio = value;
};
applyAspect(aspect);

let resolution = params && params.resolution;
if (resolution) {
  if (isHappyHorse) resolution = resolution === "480p" ? "720P" : resolution.toUpperCase();
  if (isSora && !lower.includes("pro")) resolution = "720p";
  if (isHailuo) resolution = /1080|4k|2k/i.test(resolution) ? "1080P" : "768P"; // Hailuo: 768P o 1080P
  if (isMinimaxH3) resolution = /1080|4k|2k/i.test(resolution) ? "2K" : "768P"; // MiniMax-H3: 768P o 2K
  if (isWan && /480/.test(resolution)) resolution = "720p"; // Wan 2.6+: minimum 720p
  if (/^wan2\.7$/.test(lower)) resolution = /1080|2k|4k/i.test(resolution) ? "1080P" : "720P"; // wan2.7 (docs): "720P" | "1080P"
  // v35 · Exact value the model accepts per its spec (spelling included: "768p", "1080P", "2K"…); the closest one if not available
  if (Array.isArray(limits.resolutions) && limits.resolutions.length && !isKlingMode) {
    const height = (r) => { const t = String(r).toLowerCase(); if (t === "hd") return 720; if (t === "fhd") return 1080; const k = t.match(/^(\d+(?:\.\d+)?)k$/); if (k) return Number(k[1]) === 2 ? 1440 : Number(k[1]) * 540; return Number(t.replace(/[^\d.]/g, "")) || 0; };
    const want = String(params && params.resolution || resolution);
    const exact = limits.resolutions.find((r) => r.toLowerCase() === want.toLowerCase());
    resolution = exact || limits.resolutions.reduce((best, r) => (Math.abs(height(r) - height(want)) < Math.abs(height(best) - height(want)) ? r : best), limits.resolutions[0]);
  }
  body.resolution = resolution;
}
if (isKlingMode) {
  const want = String(params && params.resolution || "").toLowerCase();
  const can4k = /kling-v3(-omni)?$/.test(lower);
  body.mode = can4k && /4k|2160/.test(want) ? "4k" : /1080|2k|4k|1440|2160/.test(want) ? "pro" : "std";
  delete body.resolution;
}
// Kling V4: always with stereo audio (no parameter); "mode" → 400
if (isKlingV4) { delete body.audio; delete body.mode; }
// v26 · wan2.7 (the provider docs/wan2.7): negative_prompt (≤500 characters) and seed (integer) documented. Each UGC shot sends a
// different seed (variety between shots) and a list of things to avoid (robotic movement, eyes closed for a long time…).
if (/^wan2\.7$/.test(lower)) {
  const neg = String((params && params.negativePrompt) || "").trim();
  if (neg) body.negative_prompt = neg.slice(0, 500);
  const seed = Number(params && params.seed);
  if (Number.isInteger(seed) && seed >= 0) body.seed = seed;
}
// Media Gateway only accepts http(s) URLs in image_urls: we first upload the references (data URL) to /v1/uploads/images
if (Array.isArray(images) && images.length) {
  const dataUrlToBlob = async (d) => (await fetch(d)).blob();
  const uploaded = [];
  const imageList = limits.imageMax ? images.slice(0, limits.imageMax) : images; // too many references: the first ones are sent
  for (const img of imageList) {
    if (/^https?:\/\//.test(img)) { uploaded.push(img); continue; }
    const fd = new FormData();
    let blob = await dataUrlToBlob(img);
    // Media Gateway requires a real image type: we detect the format from the bytes (some images arrive as octet-stream)
    const head = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
    const hex = Array.from(head).map((b) => b.toString(16).padStart(2, "0")).join("");
    let ext = hex.startsWith("89504e47") ? "png" : hex.startsWith("ffd8ff") ? "jpg" : hex.startsWith("474946") ? "gif" : hex.startsWith("52494646") && hex.slice(16, 24) === "57454250" ? "webp" : "";
    if (!ext) {
      // Unknown format (e.g. AVIF/BMP): we convert to PNG with a canvas
      const bmp = await createImageBitmap(blob);
      const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height;
      c.getContext("2d").drawImage(bmp, 0, 0);
      blob = await new Promise((r) => c.toBlob(r, "image/png"));
      ext = "png";
    }
    let mime = ext === "jpg" ? "image/jpeg" : "image/" + ext;
    // With a reference image, models generate in the image's format and ignore the requested format.
    // If the user chose a specific format (not "auto"), we reframe the image to that format (center crop)
    // so the video comes out vertical/horizontal/square as requested.
    if (aspect && !(isVideoEdit && hasRefVideos)) {
      const [ra, rb] = aspect.split(":").map(Number);
      const target = ra / rb;
      const bmp = await createImageBitmap(blob);
      const current = bmp.width / bmp.height;
      if (Math.abs(current - target) / target > 0.02) {
        let w = bmp.width, h = bmp.height;
        if (current > target) w = Math.round(bmp.height * target); else h = Math.round(bmp.width / target);
        w = w - (w % 2); h = h - (h % 2);
        const c = document.createElement("canvas"); c.width = w; c.height = h;
        c.getContext("2d").drawImage(bmp, Math.round((bmp.width - w) / 2), Math.round((bmp.height - h) / 2), w, h, 0, 0, w, h);
        blob = await new Promise((r) => c.toBlob(r, "image/png"));
        ext = "png"; mime = "image/png";
      }
      bmp.close && bmp.close();
    }
    // Size and format per the model spec (applied AFTER the reframing so the crop doesn't shrink it again):
    // upscales if the shorter side is below the minimum, downscales if the longer side exceeds the maximum, and converts unsupported formats to PNG.
    // Kling (Omni/O1/3.0/2.6) exige JPG/PNG de al menos 300 px aunque no llegue ficha.
    const minPx = limits.imageMinPx || (/kling/i.test(lower) ? 300 : 0);
    const maxPx = limits.imageMaxPx || 0;
    const formats = Array.isArray(limits.imageFormats) && limits.imageFormats.length ? limits.imageFormats : (/kling/i.test(lower) ? ["jpg", "png"] : null);
    if (minPx || maxPx || formats) {
      const bmp = await createImageBitmap(blob);
      let scale = 1;
      if (minPx && Math.min(bmp.width, bmp.height) < minPx) scale = (minPx + 20) / Math.min(bmp.width, bmp.height);
      if (maxPx && Math.max(bmp.width, bmp.height) * scale > maxPx) scale = maxPx / Math.max(bmp.width, bmp.height);
      const badFormat = formats && !formats.includes(ext === "jpg" ? "jpg" : ext);
      if (scale !== 1 || badFormat) {
        const c = document.createElement("canvas"); c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
        c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
        blob = await new Promise((r) => c.toBlob(r, "image/png"));
        ext = "png"; mime = "image/png";
      }
      bmp.close && bmp.close();
    }
    // Size guard (v23): /uploads/images rejects bodies over 20 MB (HTTP 413) and no model needs more than 2048 px:
    // a camera photo (5755×3837, 12 MB) reframed to PNG went over 20 MB. It is reduced to ≤2048 px and JPEG (or PNG if the model doesn't accept JPEG).
    {
      const MAX_SIDE = 2048, MAX_BYTES = 3 * 1024 * 1024;
      const bmp = await createImageBitmap(blob);
      const longSide = Math.max(bmp.width, bmp.height);
      if (longSide > MAX_SIDE || blob.size > MAX_BYTES) {
        const scale = Math.min(1, MAX_SIDE / longSide);
        const c = document.createElement("canvas"); c.width = Math.max(2, Math.round(bmp.width * scale)); c.height = Math.max(2, Math.round(bmp.height * scale));
        c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
        const jpgOk = !formats || formats.includes("jpg") || formats.includes("jpeg");
        blob = await new Promise((r) => c.toBlob(r, jpgOk ? "image/jpeg" : "image/png", 0.9));
        ext = jpgOk ? "jpg" : "png"; mime = jpgOk ? "image/jpeg" : "image/png";
      }
      bmp.close && bmp.close();
    }
    if (blob.type !== mime) blob = new Blob([blob], { type: mime });
    fd.append("file", blob, "reference." + ext);
    const up = await postJson("/uploads/images", fd, { signal });
    const url = up && (up.url || (up.data && up.data.url));
    if (!url) throw new Error("Media Gateway: could not upload the reference image: " + JSON.stringify(up).slice(0, 200));
    uploaded.push(url);
  }
  // Wan (2.5/2.6/2.7 image→video): the format is set by the image; "size"/"aspect_ratio" are rejected
  if (isWan) { delete body.size; delete body.aspect_ratio; }
  const roleList = (Array.isArray(params && params.imageRoles) ? params.imageRoles : []).slice(0, imageList.length);
  const family = isHailuo ? "hailuo" : isMinimaxH3 ? "minimaxh3" : isSeedance ? (/seedance-1/.test(lower) ? "seedance1" : "seedance2") : /veo.*official/.test(lower) ? "veoofficial" : isVeo ? "veo"
    : isKlingV4 ? "klingv4" : /kling-3\.0-turbo/.test(lower) ? "klingturbo" : /kling-v3-omni|kling-video-o1/.test(lower) ? "klingomni" : /kling-v3|kling-v2-6/.test(lower) ? "kling3" : /wan2\.7-r2v/.test(lower) ? "wanr2v" : /^wan3/.test(lower) ? "generic" : isWan ? "wan"
    : isHappyHorse ? "happyhorse" : /pixverse/.test(lower) ? "pixverse" : /vidu/.test(lower) ? "vidu" : isSora ? "sora" : /skyreels/.test(lower) ? "skyreels" : "generic";
  if (/veo3\.1-lite/.test(lower)) { console.warn("[SIAMANG] veo3.1-lite does not support images (docs): generated from text only."); imageList.length = 0; uploaded.length = 0; }
  roleList.__model = lower;
  uploadedImages = uploaded;
  const mapped = buildImageInputs(family, uploaded, roleList);
  Object.assign(body, mapped.body);
  if (mapped.dropped.length) console.warn("[Utopia] references not used by " + model + ":", mapped.dropped);
  // With input frames, Seedance requires adaptive format (the video follows the first frame's format): 2.x uses "size", 1.x has no adaptive
  if (isSeedance && mapped.mode === "frames") { if (/seedance-1/.test(lower)) { delete body.ratio; } else { body.ratio = "adaptive"; body.size = "adaptive"; delete body.aspect_ratio; } }
  // kling-v4-flash in I2V rejects aspect_ratio/size (400); Vidu q3-pro/turbo reject aspect_ratio with an image; Wan with an image: the format is set by the image
  if ((/kling-v4-flash/.test(lower) && mapped.mode === "frames") || (/viduq3-(pro|turbo)/.test(lower))) { delete body.aspect_ratio; delete body.size; delete body.ratio; }
  // Kling element_list: each subject is cited as @name in the prompt
  if (mapped.elements.length) {
    let text = String(body.prompt);
    const missing = mapped.elements.filter((n) => !text.includes("@" + n));
    if (missing.length) text = missing.map((n) => "@" + n).join(" ") + " " + text;
    body.prompt = text;
  }
}

// ───────────────────────────── Reference videos (video→video models) ─────────────────────────────
// Wan 2.7 VideoEdit: video_urls (1 video, 2–10 s) + image_urls (≤4) · Kling v3 Omni / Video O1: base video_list (3–10 s)
// + element_list (subjects with 2–4 photos) or image_urls. Media Gateway only accepts http(s) URLs and does not allow uploading videos:
// if the video was generated by the provider itself we use its URL; otherwise the local server (server.js) hosts it on a
// temporary public host (~1 h). Videos longer than 10 s are trimmed in the browser (window.utopiaMedia, mediabunny).
const MAX_REF_SECONDS = isMotion ? (motionOrientation === "image" ? 10 : 30) : ugcReference || replaceEdit ? 30 : (params && params.limits && params.limits.videoMaxSeconds) || 10;
const TRIM_TO_SECONDS = MAX_REF_SECONDS - 0.25; // margin: the trim may end up a few tenths over
const videos = Array.isArray(params && params.videos) ? params.videos : [];
if (videos.length) {
  const hostLocally = async (blob, name) => {
    let hosted;
    // v32 · Temporary hosts (litterbox / tmpfiles) fail at times (HTTP 502 from the local server): retried
    // up to 3 times with increasing delay; if it still fails and the model accepts embedded video (Gemini Omni: data:video,
    // the provider docs/gemini-omni-flash-preview) and it's small, it is sent embedded.
    let lastErr = null;
    for (let attempt = 0; attempt < 3 && !hosted; attempt++) {
      try {
        hosted = await request({ method: "post", url: window.location.origin + "/upload-temp", data: blob, headers: { "Content-Type": blob.type || "video/mp4", "X-File-Name": encodeURIComponent(name || "video.mp4") }, signal });
      } catch (e) {
        lastErr = e;
        const st = e && e.response && e.response.status;
        if (st && st < 500) break; // client error: no point in retrying
        await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
      }
    }
    if (!hosted && /gemini-omni-flash/.test(lower) && blob.size <= 15 * 1024 * 1024) {
      const buf = new Uint8Array(await blob.arrayBuffer());
      let bin = "";
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      return "data:" + (blob.type && /^video\//.test(blob.type) ? blob.type : "video/mp4") + ";base64," + btoa(bin);
    }
    if (!hosted) {
      const e = lastErr;
      const d = e && e.response && e.response.data;
      const detail = (d && (d.error || (typeof d === "string" ? d.slice(0, 200) : ""))) || (e && e.message) || "";
      throw new Error("Could not temporarily host the video “" + (name || "video") + "” to send it to Media Gateway (3 attempts; the temporary hosting services are not responding right now, try again in a few minutes): " + detail);
    }
    if (hosted && hosted.url) return hosted.url;
    if (typeof hosted === "string" && /<!doctype html|<html/i.test(hosted)) {
      throw new Error("The local SIAMANG server currently running is an older version and does not know how to host reference videos. " +
        "Close the black window “SIAMANG (local server)” (or press Ctrl+C in it), reopen “Iniciar SIAMANG.bat” and try again.");
    }
    throw new Error("The local server did not return a URL for the reference video: " + JSON.stringify(hosted).slice(0, 200));
  };
  const urls = [];
  for (const v of videos.slice(0, 1)) { // all models accept a single input video
    if (!v || (!v.url && !v.localUrl)) throw new Error("Reference video has no content: reconnect it and try again.");
    const tooLong = Number(v.durationMs) > MAX_REF_SECONDS * 1000 + 50;
    const MIN_REF_PIXELS = /seedance-2|minimax-h3/i.test(lower) ? 409600 : 0;
    const MIN_REF_SIDE = /kling/i.test(lower) ? 720 : 0;
    if (v.url && !tooLong) { urls.push(v.url); continue; } // provider's own videos: already meet the minimums
    // We need the bytes: to trim or to host the video
    let blob;
    try {
      const src = v.localUrl || (window.location.origin + "/proxy?url=" + encodeURIComponent(v.url));
      blob = await (await fetch(src, { signal })).blob();
    } catch (e) { throw new Error("Could not read the reference video “" + (v.name || "video") + "»: " + (e && e.message)); }
    let name = v.name || "video.mp4";
    if (tooLong || !/mp4|quicktime/i.test(blob.type || "")) {
      const media = window.utopiaMedia;
      if (!media || !media.trimVideo) throw new Error("This model only supports videos up to " + MAX_REF_SECONDS + " s and the video is " + Math.round(Number(v.durationMs) / 1000) + " s long. Trim it in the Timeline (export a 10 s clip) and reconnect it.");
      try { blob = await media.trimVideo(blob, TRIM_TO_SECONDS); }
      catch (e) { throw new Error("Could not trim the reference video to " + MAX_REF_SECONDS + " s (" + (e && e.message) + "). Trim it in the Timeline and reconnect it."); }
      name = name.replace(/\.[a-z0-9]+$/i, "") + "-10s.mp4";
    }
    if ((MIN_REF_PIXELS || MIN_REF_SIDE) && window.utopiaMedia && window.utopiaMedia.upscaleVideo) {
      try { blob = await window.utopiaMedia.upscaleVideo(blob, MIN_REF_PIXELS, TRIM_TO_SECONDS, MIN_REF_SIDE); name = name.replace(/\.[a-z0-9]+$/i, "") + "-ref.mp4"; }
      catch (e) { console.warn("[SIAMANG] could not extend the reference video; sending it as is:", e); }
    }
    urls.push(await hostLocally(blob, name));
  }
  const refImages = Array.isArray(body.image_urls) ? body.image_urls : [];
  const keepSound = String(params && params.generateAudio) !== "false";
  // The prompt labels references as "Image N" / "Reference videos N" (or their Spanish equivalents in older canvases)
  const imageTokens = /\b(Imagen|Image|Bild|Immagine|Изображение|图片|图像)\s*(\d+)\b/g;
  if (isMotion) {
    const img = refImages[0];
    if (!img) throw new Error("Motion control needs a photo of the character (full or half body, well lit).");
    body.image_url = img;
    body.video_url = urls[0];
    body.character_orientation = motionOrientation;
    body.mode = motion.mode === "pro" ? "pro" : "std";
    body.keep_original_sound = keepSound ? "yes" : "no";
    body.watermark_info = { enabled: false };
    delete body.image_urls; delete body.duration; delete body.aspect_ratio; delete body.size; delete body.ratio; delete body.resolution; delete body.audio; delete body.generate_audio;
    if (!String(body.prompt || "").trim()) delete body.prompt;
  } else if (isWanEdit) {
    body.video_urls = urls;
    if (refImages.length) body.image_urls = refImages.slice(0, 4); else delete body.image_urls;
    body.resolution = /1080|2k|4k/i.test(String(resolution || "")) ? "1080P" : "720P";
    delete body.size; delete body.ratio; delete body.aspect_ratio; // the result follows the video's format
    body.duration = 0; // the full video duration (already trimmed to ≤10 s)
    body.metadata = Object.assign({}, body.metadata, { audio_setting: keepSound ? "origin" : "auto" });
  } else if (isKlingEdit) {
    body.video_list = [{ video_url: urls[0], refer_type: "base", keep_original_sound: keepSound ? "yes" : "no" }];
    body.mode = /1080|2k|4k/i.test(String(resolution || "")) ? "pro" : "std";
    delete body.duration; delete body.aspect_ratio; delete body.resolution; delete body.audio; delete body.image_urls;
    const isOmni = /kling-v3-omni/i.test(lower);
    if (isOmni && Array.isArray(body.element_list) && body.element_list.length) {
      // Subjects already come from the reference roles (element_list per character); only the prompt labels remain
      body.prompt = String(body.prompt).replace(imageTokens, "@" + body.element_list[0].name).replace(/[ \t]{2,}/g, " ");
    } else if (isOmni && refImages.length >= 2 && !motion.swap) {
      // Reference subject (character to insert): 2–4 photos, the first one frontal; cited as @element_subject
      body.element_list = [{ name: "element_subject", description: "the person to place in the video: same face, hair, skin tone and build as the reference photos", element_input_urls: refImages.slice(0, 4) }];
      let text = String(prompt).replace(imageTokens, "@element_subject").replace(/(@element_subject)(\s*@element_subject)+/g, "$1");
      if (!/@element_subject/.test(text)) text = "@element_subject " + text;
      body.prompt = text;
    } else if (refImages.length) {
      body.image_urls = refImages.slice(0, isOmni ? 4 : 2);
      const max = body.image_urls.length;
      body.prompt = String(prompt).replace(imageTokens, (m, w, n) => (Number(n) <= max ? "<<<image_" + n + ">>>" : "")).replace(/[ \t]{2,}/g, " ");
    }
  } else if (/grok/i.test(lower)) {
    body.video = { url: urls[0] }; // Grok Imagine: video editing with the "video" field (only model/prompt/video)
    delete body.duration; delete body.aspect_ratio; delete body.size; delete body.resolution; delete body.image_urls;
  } else if (isHappyHorse) {
    body.video_url = urls[0]; // HappyHorse EDIT: video_url (texto) + audio_setting
    body.audio_setting = keepSound ? "origin" : "auto";
  } else if (/skyreels/.test(lower)) {
    body.ref_videos = [{ tag: "@video1", type: "reference", video_url: urls[0] }];
    if (!String(body.prompt).includes("@video1")) body.prompt = "@video1 " + body.prompt;
  } else {
    body.video_urls = urls;
    // gemini-omni-1.2-flash-ext: with video it requires omni_reference_task_type (edit) and no duration; Omni-Flash-Ext: duration and video cannot be combined
    if (/gemini-omni-1\.2-flash-ext/.test(lower)) { body.omni_reference_task_type = "edit"; delete body.duration; }
    if (/omni-flash-ext|gemini-omni-1\.1-flash-ext/.test(lower)) delete body.duration;
  }
} else if (isMotion) {
  throw new Error("Motion control needs a reference video (3–30 s) with the motion you want to copy.");
} else if (isWanEdit) {
  throw new Error("This model edits an existing video: connect a video node as reference and try again.");
}

// ───────────────────────────── UGC hablado (seedance-2.5) ─────────────────────────────
if (ugcReference) {
  if (!uploadedImages.length) throw new Error("The talking shot needs the face still (a frame from gpt-image-2.5-flare).");
  const withClip = Array.isArray(body.video_urls) && body.video_urls.length > 0;
  delete body.image_with_roles; delete body.first_frame_image; delete body.last_frame_image; delete body.ratio; delete body.aspect_ratio; delete body.generate_audio; delete body.audio;
  if (withClip) {
    body.image_urls = uploadedImages.slice(0, 1);
    body.size = aspect || "9:16";
  } else {
    // 1.9.135 · without a reference clip: the video starts at the chosen frame (the provider docs/seedance-2-5: image_with_roles
    // first_frame → size "adaptive"; the voice is generated by the model itself, generate_audio defaults to true)
    delete body.image_urls; delete body.video_urls;
    body.image_with_roles = [{ url: uploadedImages[0], role: "first_frame" }];
    body.size = "adaptive";
  }
  const res = String(resolution || "").toLowerCase();
  body.resolution = /1080/.test(res) ? "1080p" : /720/.test(res) ? "720p" : "480p";
  body.duration = Math.min(30, Math.max(4, Math.round(Number(params && params.seconds) || 15)));
}

// ───────────────────────────── Motion · Change character (seedance-2.5, editing) ─────────────────────────────
if (replaceEdit) {
  if (!uploadedImages.length) throw new Error("Change character needs a photo of the person you'll put in the video.");
  if (!Array.isArray(body.video_urls) || !body.video_urls.length) throw new Error("Change character needs the video (4–30 s, mp4 or mov).");
  body.image_urls = uploadedImages.slice(0, 3);
  delete body.image_with_roles; delete body.first_frame_image; delete body.last_frame_image; delete body.ratio; delete body.aspect_ratio; delete body.audio;
  body.omni_reference_task_type = "edit";
  body.size = "adaptive";
  body.duration = -1;
  body.resolution = /1080/.test(String(resolution || "")) ? "1080p" : "720p";
  if (String(params && params.generateAudio) === "false") body.generate_audio = false; else delete body.generate_audio;
}

// ───────────────────────────── Reference audio (dialogue generated beforehand with TTS) ─────────────────────────────
// Models that document an audio input in the provider docs:
//  · wan2.5-preview / wan2.6-i2v-flash: audio_url (wav/mp3, 3–30 s, ≤15 MB; trimmed or padded with silence to the video duration)
//  · wan3.0-video: reference family (audio alongside reference_image; do not mix with first/last frame)
//  · seedance-2.0 / 2.5: audio_urls (≤3, ≤15 s total) ONLY alongside reference_image/video (not with first/last frame)
//  · skyreels-v4-std / -fast: "Omni Audio Sync" = ref_images[{tag,type:"image",image_urls,audio_url}] → “Digital human narration, audio-driven lip-sync”
//    (ONLY model in Media Gateway that documents lip sync; audio ≤15 s; with audio the image moves from first_frame to ref_images because I2V and Omni cannot be mixed)
//  · wan2.7: audio_url (wav/mp3, 2–30 s, ≤15 MB) “used as driving audio, synchronized with on-screen actions”
//  · MiniMax-H3 / H3-Max: audio_urls (≤3, 2–15 s each, ≤15 s total) alongside a reference image or video; the prompt cites “Voice references audio 1”
// Except for SkyReels, the documentation describes audio as accompaniment; lip sync is NOT guaranteed by the provider.
// In the remaining models the audio is not sent (console.warn) and Utopia places it on the Timeline as a dialogue track.
const refAudios = Array.isArray(params && params.audios) ? params.audios.filter((a) => a && a.localUrl) : [];
let audioUrlFallback = null; // v25: retry with the hosted URL if the provider rejects the embedded voice
if (refAudios.length) {
  const isSkyReels = /skyreels/.test(lower);
  const isMinimaxAudio = isMinimaxH3 && !/context-ir|regeneration/.test(lower);
  const isListAudio = /kling-v4$|viduq4/.test(lower); // kling-v4: audio_urls ≤3 (5–30 s) · viduq4-preview: audio_urls mp3 (3–12 s), reference mode only
  const supportsAudioIn = /wan2\.5|wan2\.6|wan3\.0|seedance-2/.test(lower) || (/wan2\.7$/.test(lower)) || isSkyReels || isMinimaxAudio || isListAudio;
  const withRoles = Array.isArray(body.image_with_roles) ? body.image_with_roles : [];
  const seedanceFrames = isSeedance && withRoles.some((w) => w.role === "first_frame" || w.role === "last_frame");
  if (!supportsAudioIn) {
    console.warn("[Utopia] " + model + " does not document audio input: dialogue will be assembled as a separate track in the Timeline.");
  } else if (seedanceFrames) {
    console.warn("[Utopia] seedance: audio_urls is not supported alongside first/last frame; dialogue will be assembled as a separate track.");
  } else {
    // Wan requires 3–30 s of audio: a short voice clip is padded with silence up to 3 s (16-bit PCM WAV) before hosting it
    const padToMinSeconds = async (blob, minSeconds) => {
      try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
        const rate = decoded.sampleRate;
        if (decoded.duration >= minSeconds) { ctx.close && ctx.close(); return blob; }
        const frames = Math.ceil(minSeconds * rate);
        const channels = Math.min(2, decoded.numberOfChannels);
        const data = [];
        for (let c = 0; c < channels; c += 1) { const src = decoded.getChannelData(c); const dst = new Float32Array(frames); dst.set(src.subarray(0, Math.min(src.length, frames))); data.push(dst); }
        const bytes = 44 + frames * channels * 2;
        const buf = new ArrayBuffer(bytes); const v = new DataView(buf);
        const w = (o, str) => { for (let i = 0; i < str.length; i += 1) v.setUint8(o + i, str.charCodeAt(i)); };
        w(0, "RIFF"); v.setUint32(4, bytes - 8, true); w(8, "WAVE"); w(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, channels, true); v.setUint32(24, rate, true); v.setUint32(28, rate * channels * 2, true); v.setUint16(32, channels * 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, frames * channels * 2, true);
        let o = 44;
        for (let i = 0; i < frames; i += 1) for (let c = 0; c < channels; c += 1) { const x = Math.max(-1, Math.min(1, data[c][i] || 0)); v.setInt16(o, x < 0 ? x * 0x8000 : x * 0x7fff, true); o += 2; }
        ctx.close && ctx.close();
        return new Blob([buf], { type: "audio/wav" });
      } catch (e) { return blob; }
    };
    const hostAudio = async (a) => {
      let blob = await (await fetch(a.localUrl, { signal })).blob();
      if (isWan) blob = await padToMinSeconds(blob, /wan2\.7$/.test(lower) ? 2 : 3);
      if (isMinimaxAudio) blob = await padToMinSeconds(blob, 2);
      if (/kling-v4$/.test(lower)) blob = await padToMinSeconds(blob, 5);
      if (/viduq4/.test(lower)) blob = await padToMinSeconds(blob, 3);
      const hosted = await request({ method: "post", url: window.location.origin + "/upload-temp", data: blob, headers: { "Content-Type": blob.type || "audio/mpeg", "X-File-Name": encodeURIComponent((a.name || "dialogue").replace(/\.[a-z0-9]+$/i, "") + (blob.type === "audio/wav" ? ".wav" : ".mp3")) }, signal });
      if (!hosted || !hosted.url) throw new Error("Could not temporarily host the reference audio “" + (a.name || "audio") + "” to send it to Media Gateway.");
      return hosted.url;
    };
    // v25 · Wan (Alibaba): its server does NOT download audio hosted on litterbox (“An input media URL could not be fetched
    // (404/410)”, 04/10). The EMBEDDED voice is sent first as a data URI (base64, without going through third parties); if the provider
    // if rejected, retry with the hosted URL.
    const toDataUrl = async (a) => {
      let blob = await (await fetch(a.localUrl, { signal })).blob();
      blob = await padToMinSeconds(blob, /wan2\.7$/.test(lower) ? 2 : 3);
      const type = blob.type && blob.type !== "application/octet-stream" ? blob.type : "audio/mpeg";
      const buf = new Uint8Array(await blob.arrayBuffer());
      let bin = "";
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      return "data:" + type + ";base64," + btoa(bin);
    };
    const urls = [];
    if (isWan && !isSeedance && !isMinimaxAudio && !isSkyReels) {
      urls.push(await toDataUrl(refAudios[0]));
      audioUrlFallback = () => hostAudio(refAudios[0]);
    } else for (const a of refAudios.slice(0, isSeedance || isMinimaxAudio || isListAudio ? 3 : 1)) urls.push(await hostAudio(a));
    if (isSeedance || isMinimaxAudio || isListAudio) body.audio_urls = urls;
    else if (isSkyReels) {
      // Omni Audio Sync: audio goes inside the subject (ref_images[0].audio_url). If the image came in as the first frame, it becomes subject @Actor-1.
      if (!Array.isArray(body.ref_images) || !body.ref_images.length) {
        const img = body.first_frame_image || body.end_frame_image;
        if (!img) throw new Error("SkyReels Omni Audio Sync needs an image of the character (portrait) in addition to the audio.");
        body.ref_images = [{ tag: "@Actor-1", type: "image", image_urls: [img] }];
        delete body.first_frame_image; delete body.end_frame_image; delete body.mid_frame_images;
      }
      body.ref_images[0].audio_url = urls[0];
      if (!String(body.prompt).includes(body.ref_images[0].tag)) body.prompt = body.ref_images[0].tag + " " + body.prompt;
    }
    else if (/wan2\.7$/.test(lower)) body.audio_url = urls[0];
    // wan2.5/2.6: the voice goes as audio_url and the video is generated with it (it ends up inside the clip). audio:true is not sent, which
    // would request generating its own audio (“Auto-generate matching audio”).
    else { body.audio_url = urls[0]; delete body.audio; }
    if (refAudios.length > urls.length) console.warn("[Utopia] only sending " + urls.length + " audio(s) de referencia a " + model);
  }
}

// Submit + wait. If the model rejects the requested format (e.g. 21:9 or 4:3 on a model that only supports 16:9/9:16),
// we retry once with the closest format it does support.
// v34 · Pending tasks: each task's id is saved when submitted. If the page reloads or closes while Media Gateway
// is generating, relaunching the SAME video (same model, text, duration, format and number of references) within the next 45 minutes
// resumes the task already in progress instead of paying for another one.
const PENDING_KEY = "siamang:pending-video-tasks";
const fingerprint = [model, String(body.prompt || "").slice(0, 600), body.duration, body.resolution, body.size || body.aspect_ratio || body.ratio,
  (Array.isArray(body.image_urls) ? body.image_urls.length : 0) + (Array.isArray(body.image_with_roles) ? body.image_with_roles.length : 0),
  Array.isArray(body.video_urls) ? body.video_urls.length : 0, body.audio_url || body.audio_urls ? 1 : 0].join("|");
const readPending = () => { try { return JSON.parse(localStorage.getItem(PENDING_KEY) || "{}") || {}; } catch (e) { return {}; } };
const writePending = (fn) => { try { const all = readPending(); fn(all); for (const k of Object.keys(all)) if (Date.now() - (all[k].at || 0) > 45 * 60000) delete all[k]; localStorage.setItem(PENDING_KEY, JSON.stringify(all)); } catch (e) {} };
const submitAndWait = async () => {
  let taskId = null;
  const previous = readPending()[fingerprint];
  if (previous && previous.id && Date.now() - previous.at < 45 * 60000) {
    taskId = previous.id;
    console.warn("[SIAMANG] resuming task " + taskId + " that was still in progress (not charged again)");
  } else {
    const submit = await postJson("/videos/generations", body, { signal });
    if (submit && submit.code && submit.code !== 200) throw new Error("Media Gateway: " + (submit.message || submit.msg || JSON.stringify(submit).slice(0, 300)));
    const first = Array.isArray(submit && submit.data) ? submit.data[0] : (submit && submit.data);
    taskId = first && (first.task_id || first.id);
    if (!taskId) throw new Error("Media Gateway returned no task_id: " + JSON.stringify(submit).slice(0, 300));
    writePending((all) => { all[fingerprint] = { id: taskId, at: Date.now(), model }; });
  }
  const reused = Boolean(previous && previous.id === taskId);
  return poll(
    async () => {
      try { return await http.get("/tasks/" + taskId, { signal }); }
      catch (e) { if (reused && !(signal && signal.aborted)) writePending((all) => { delete all[fingerprint]; }); throw e; }
    },
    (res) => {
      const d = res && res.data;
      if (!d) return null;
      if (d.status === "completed" || d.status === "succeeded" || d.status === "failed" || d.status === "error" || d.status === "cancelled") writePending((all) => { delete all[fingerprint]; });
      if (d.status === "failed" || d.status === "error" || d.status === "cancelled") {
        const e = d.error || d.message || d.fail_reason || d;
        const msg = typeof e === "string" ? e : (e && (e.message || e.msg)) || JSON.stringify(e).slice(0, 300);
        if (/video_urls/i.test(msg) && !body.video_urls) throw new Error("This model needs a reference video: connect a video node generated with Media Gateway and try again. (" + msg + ")");
        throw new Error("Media Gateway: video task failed — " + msg);
      }
      return d.status === "completed" || d.status === "succeeded" ? d : null;
    },
    { intervalMs: 5000, timeoutMs: 1800000 }
  );
};
let done;
try {
  done = await submitAndWait();
} catch (e) {
  const msg = String(e && e.message || "");
  const fallback = { "21:9": "16:9", "4:3": "16:9", "3:4": "9:16", "1:1": "16:9", "3:2": "16:9", "2:3": "9:16", "2:1": "16:9", "4:5": "9:16", "5:4": "16:9" }[aspect];
  const looksLikeFormat = /aspect|ratio|size|format|option isn't supported/i.test(msg);
  if (audioUrlFallback && /^data:/.test(String(body.audio_url || "")) && /audio|url|fetch|media|base64|invalid/i.test(msg)) {
    console.warn("[Utopia] the provider did not accept the embedded voice; retrying with the hosted URL: " + msg);
    body.audio_url = await audioUrlFallback();
    done = await submitAndWait();
  } else if (fallback && looksLikeFormat && !(Array.isArray(images) && images.length)) {
    applyAspect(fallback);
    done = await submitAndWait();
  } else {
    // v33 · Generic adaptation: if Media Gateway rejects a specific parameter, it is adjusted to the supported value given by the
    // message itself (e.g. “duration must be one of 5, 10”) or removed and retried (max. 3 times). prompt,
    // model and references are never touched.
    const OPTIONAL = ["duration", "resolution", "aspect_ratio", "size", "ratio", "quality", "mode", "generate_audio", "audio", "watermark", "negative_prompt", "seed", "camera_fixed", "fps", "style"];
    let lastErr = e;
    for (let attempt = 0; attempt < 3 && !done; attempt++) {
      const m = String((lastErr && lastErr.message) || "");
      if (!/\b(400|422)\b|invalid|not supported|unsupported|must be|not allowed|out of range/i.test(m)) throw lastErr;
      const key = OPTIONAL.find((k) => k in body && new RegExp("\\b" + k + "\\b", "i").test(m));
      if (!key) throw lastErr;
      const allowed = (m.match(/(?:one of|must be|allowed|supported)[^.]*?((?:\d+(?:\.\d+)?[a-z]*\s*(?:,|or|\/|\|)\s*)+\d+(?:\.\d+)?[a-z]*)/i) || [])[1];
      const nums = allowed ? allowed.split(/\s*(?:,|or|\/|\|)\s*/).filter(Boolean) : [];
      if (nums.length && key === "duration" && typeof body.duration === "number") {
        const values = nums.map(Number).filter((n) => !isNaN(n));
        body.duration = values.reduce((best, v) => (Math.abs(v - body.duration) < Math.abs(best - body.duration) ? v : best), values[0]);
      } else if (nums.length && typeof body[key] === "string" && nums.some((v) => /[a-z]/i.test(v))) {
        body[key] = nums[nums.length - 1];
      } else delete body[key];
      console.warn("[SIAMANG] " + model + " no admite " + key + " with that value; adjusting and retrying: " + m.slice(0, 160));
      try { done = await submitAndWait(); } catch (e2) { lastErr = e2; }
    }
    if (!done) throw lastErr;
  }
}

// Find the video URL in the result, whatever its exact shape
const found = [];
const walk = (v, depth) => {
  if (depth > 6 || v == null) return;
  if (typeof v === "string") { if (/^https?:\/\//.test(v)) found.push(v); return; }
  if (Array.isArray(v)) { v.forEach((x) => walk(x, depth + 1)); return; }
  if (typeof v === "object") Object.values(v).forEach((x) => walk(x, depth + 1));
};
walk(done.result || done, 0);
const videoUrl = found.find((u) => /\.(mp4|mov|webm)(\?|$)/i.test(u)) || found.find((u) => /video/i.test(u)) || found[0];
if (!videoUrl) throw new Error("Media Gateway: the task finished without a video URL: " + JSON.stringify(done).slice(0, 300));

// Download through the local proxy (the Media Gateway results server does not allow direct downloads)
const proxyUrl = window.location.origin + "/proxy?url=" + encodeURIComponent(videoUrl);
const blob = await request({ method: "get", url: proxyUrl, responseType: "blob", signal });
// We also return the remote URL: Utopia stores it so this video can be used as a video→video reference
// v22: ACTUAL cost and time returned by the task (credits_cost / cost / actual_time) and its id, to record the real spend and
// recover the result if the page closes before it finishes
return { blob, url: videoUrl, taskId: done.id, credits: typeof done.credits_cost === "number" ? done.credits_cost : undefined, cost: typeof done.cost === "number" ? done.cost : undefined, actualSeconds: typeof done.actual_time === "number" ? done.actual_time : undefined };
