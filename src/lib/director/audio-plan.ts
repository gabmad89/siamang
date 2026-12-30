// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Director sound planning (pure functions, no provider):
//  · estimated speech duration and dialogue ↔ shot fitting
//  · DETERMINISTIC sound continuity checks (stable voice, audio present, durations, music per sequence)
//  · assembly plan: which medium goes on which track, when it starts, at what volume, fades and ducking under dialogue
import { opacityKeysForShot, toEditorTransition, type Edl } from "@/lib/director/edl";
import { embedsReferenceAudio } from "@/lib/models/native-lipsync";
import { isFishAudioModelName } from "@/lib/providers/fish-audio-constants";
import type { TimelinePlacement } from "@/lib/timeline-inbox";
import type { BibleCharacter, DialogueLine, DirectorProject, MusicCue, ShotSpec } from "@/stores/use-director-store";
import { CanvasNodeType, type CanvasNodeData } from "@/types/canvas";

/** Speech rate used to size shots: ~2.3 words/s (Spanish/English, normal diction) + 0.6 s of pause. */
export const WORDS_PER_SECOND = 2.3;
export const SPEECH_PADDING_SECONDS = 0.6;
export const TRACK_DIALOGUE = "Dialogue";
export const TRACK_AMBIENCE = "Ambiente";
export const TRACK_SFX = "Efectos";
export const TRACK_MUSIC = "Music";
/** Music ducking under dialogue (dB) and default fades */
export const DEFAULT_DUCK_DB = -9;
export const DEFAULT_MUSIC_DB = -12;
export const DEFAULT_AMBIENCE_DB = -18;
export const DEFAULT_SFX_DB = -6;
export const DEFAULT_FADE_SECONDS = 1.5;
export const DEFAULT_CROSSFADE_SECONDS = 1;

/** Delivery profiles: target resolution, aspect and fps of the assembly (configurable; the Timeline exports with them). */
export const DELIVERY_PROFILES: Record<string, { label: string; width: number; height: number; fps: number; sampleRate: number; loudnessLufs: number }> = {
    "web-16-9": { label: "Web 16:9 1080p", width: 1920, height: 1080, fps: 24, sampleRate: 48000, loudnessLufs: -16 },
    "social-9-16": { label: "Redes 9:16", width: 1080, height: 1920, fps: 30, sampleRate: 48000, loudnessLufs: -14 },
    "cinema-2-39": { label: "Cine 2.39", width: 2048, height: 858, fps: 24, sampleRate: 48000, loudnessLufs: -23 },
};
export const DEFAULT_DELIVERY_PROFILE = "web-16-9";

/** Natural delivery rules added to every bible voice (gpt-4o-mini-tts follows them via `instructions`). */
export const NATURAL_DELIVERY_RULES = "Sound like a real actor in a film scene: natural conversational intonation, subtle emotion, natural pauses at punctuation, no robotic evenness, no exaggerated breaths, sighs, filler sounds or over-acted gestures.";

export function estimateSpeechSeconds(text: string, speed = 1): number {
    const words = String(text || "").trim().split(/\s+/).filter(Boolean).length;
    if (!words) return 0;
    const pauses = (String(text).match(/[.!?…;:]/g) || []).length * 0.35;
    return (words / (WORDS_PER_SECOND * (speed || 1)) + pauses + SPEECH_PADDING_SECONDS) * 1;
}

/**
 * Minimum seconds a shot needs so all its lines fit (in sequence, with their pauses).
 * `audioSeconds` (nodeId → actual duration) replaces the estimate once the voice has been generated.
 */
export function requiredShotSeconds(shot: ShotSpec, voices?: Record<string, { speed?: number }>, audioSeconds?: Record<string, number>): number {
    const lines = shot.dialogue || [];
    if (!lines.length) return shot.seconds || 0;
    let end = 0;
    let cursor = 0;
    for (const line of lines) {
        const start = typeof line.at === "number" ? line.at : cursor;
        const length = (line.audioNodeId ? audioSeconds?.[line.audioNodeId] : undefined) || estimateSpeechSeconds(line.text, voices?.[line.characterId]?.speed);
        end = Math.max(end, start + length);
        cursor = start + length + 0.4;
    }
    return Math.ceil(end * 2) / 2; // redondeo a medio segundo
}

export type AudioIssue = { code: string; shotId?: string; lineId?: string; nodeId?: string; severity: "block" | "warn"; detail: string };

/**
 * Deterministic checks of the project's sound (no models):
 *  · dialogueTooLong (block): estimated speech doesn't fit in the shot duration
 *  · dialogueMissingAudio (block): line without a generated audio node
 *  · voiceMismatch (block): a line's audio node doesn't use the bible voice (model/voice)
 *  · voiceStale (warn): the character's voice changed version after generating the line
 *  · audioLongerThanShot (warn): the actual audio exceeds the shot duration
 *  · nativeAudioWithDialogue (warn): the model generates full native audio and there is TTS dialogue → duplicate voices
 *  · musicMissing / musicShort (warn): cue without a node or shorter than the sequence
 *  · lipSyncUnsupported (warn): lip sync was requested on a model with no documented audio input
 */
export function audioContinuityCheck(project: DirectorProject, nodes: CanvasNodeData[], audioInModels: (model: string | undefined) => boolean = () => false): AudioIssue[] {
    const issues: AudioIssue[] = [];
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const characters = new Map((project.bible?.characters || []).map((c) => [c.id, c]));
    const voices: Record<string, { speed?: number }> = {};
    for (const c of characters.values()) if (c.voice) voices[c.id] = { speed: c.voice.speed };
    for (const shot of project.shots || []) {
        const lines = shot.dialogue || [];
        // Actual duration of the already generated voices (the word-based estimate only holds before generating)
        const realSeconds: Record<string, number> = {};
        for (const line of lines) {
            const audio = line.audioNodeId ? byId.get(line.audioNodeId) : undefined;
            if (audio?.metadata?.durationMs) realSeconds[line.audioNodeId!] = audio.metadata.durationMs / 1000;
        }
        const need = requiredShotSeconds(shot, voices, realSeconds);
        if (lines.length && shot.seconds && need > shot.seconds + 0.25) issues.push({ code: "dialogueTooLong", shotId: shot.id, severity: "block", detail: `${need.toFixed(1)} s de habla en un plano de ${shot.seconds} s` });
        if (lines.length && shot.audio?.native === "full") issues.push({ code: "nativeAudioWithDialogue", shotId: shot.id, severity: "warn", detail: "full native audio + TTS dialogue: possible duplicate voices" });
        for (const line of lines) {
            const character = characters.get(line.characterId);
            const node = line.audioNodeId ? byId.get(line.audioNodeId) : undefined;
            if (!node || node.type !== CanvasNodeType.Audio || !node.metadata?.content) {
                issues.push({ code: "dialogueMissingAudio", shotId: shot.id, lineId: line.id, severity: "block", detail: `«${line.text.slice(0, 40)}” without generated audio` });
                continue;
            }
            if (character?.voice) {
                const model = String(node.metadata.model || "").split("::").pop() || "";
                // Multi-speaker dialogue: the voice of this line is that of its turn, not that of the node
                const turn = node.metadata.audioTurns?.find((t) => t.lineId === line.id || t.characterId === line.characterId);
                const voiceId = String(turn?.voice || node.metadata.audioVoice || "");
                if ((model && model !== character.voice.model) || (voiceId && voiceId !== character.voice.voiceId)) issues.push({ code: "voiceMismatch", shotId: shot.id, lineId: line.id, nodeId: node.id, severity: "block", detail: `${character.name}: audio with ${model || "?"}/${voiceId || "?"}, biblia ${character.voice.model}/${character.voice.voiceId}` });
                if (line.voiceVersion !== undefined && line.voiceVersion !== character.voice.version) issues.push({ code: "voiceStale", shotId: shot.id, lineId: line.id, nodeId: node.id, severity: "warn", detail: `${character.name}: the voice changed (v${line.voiceVersion} → v${character.voice.version})` });
            }
            const audioSeconds = (node.metadata.durationMs || 0) / 1000;
            if (shot.seconds && audioSeconds && (line.at || 0) + audioSeconds > shot.seconds + 0.25) issues.push({ code: "audioLongerThanShot", shotId: shot.id, lineId: line.id, nodeId: node.id, severity: "warn", detail: `audio de ${audioSeconds.toFixed(1)} s since ${line.at || 0} s en un plano de ${shot.seconds} s` });
            // Lip sync only makes sense with the speaker ON CAMERA: never for off-screen narration or characters out of frame
            if (line.lipSync && (line.characterId === "narrator" || (shot.characters && !shot.characters.includes(line.characterId)))) issues.push({ code: "lipSyncOffCamera", shotId: shot.id, lineId: line.id, severity: "warn", detail: `${line.characterId} is not on camera in ${shot.id}: lip sync is not applied` });
            const seedanceWithFrames = /seedance-2/.test(String(shot.model || "").toLowerCase()) && Boolean(shot.keyframeNodeId);
            if (line.lipSync && (!audioInModels(shot.model) || seedanceWithFrames)) issues.push({ code: "lipSyncUnsupported", shotId: shot.id, lineId: line.id, severity: "warn", detail: seedanceWithFrames ? `${shot.model}: audio_urls is not allowed together with the keyframe; dialogue goes on the dialogue track` : `${shot.model || "modelo"} does not document an audio input: lip sync is not guaranteed` });
        }
    }
    // Model's native voice across several shots of the same character: vocal identity is not preserved between generations
    const nativeSpeakers = new Map<string, string[]>();
    for (const shot of project.shots || []) {
        if (shot.audio?.voiceMode !== "native" && shot.audio?.native !== "full") continue;
        for (const line of shot.dialogue || []) nativeSpeakers.set(line.characterId, [...(nativeSpeakers.get(line.characterId) || []), shot.id]);
    }
    for (const [characterId, shotIds] of nativeSpeakers) {
        const unique = Array.from(new Set(shotIds));
        if (unique.length >= 2) issues.push({ code: "nativeVoiceAcrossShots", severity: "warn", detail: `${characterId} speaks with the model's native voice in ${unique.join(", ")}: the timbre will change between shots (it is only kept within the same kling-v3 multi_shot generation)` });
    }
    // Voice listening (perceptual): a robotic voice or incomplete text blocks; no listening possible → pending (warning)
    for (const shot of project.shots || []) {
        for (const line of shot.dialogue || []) {
            if (!line.audioNodeId) continue;
            const qc = project.voiceQc?.[line.audioNodeId];
            const node = byId.get(line.audioNodeId);
            if (!qc || qc.contentKey !== (node?.metadata?.storageKey || node?.metadata?.content)) continue; // not listened to yet (the gate runs it)
            if (qc.pending) issues.push({ code: "voiceUnverified", shotId: shot.id, lineId: line.id, nodeId: line.audioNodeId, severity: "warn", detail: "no model that can listen: naturalness not validated" });
            // Only serious issues block (incomplete text, strong artifacts or a very robotic voice); the rest is a warning and doesn't stop the edit
            else if (!qc.pass) issues.push({ code: "voiceUnnatural", shotId: shot.id, lineId: line.id, nodeId: line.audioNodeId, severity: (qc.transcriptMatch ?? 0) < 7 || (qc.artifacts ?? 0) >= 6 || (qc.naturalness ?? 10) <= 3 ? "block" : "warn", detail: `naturalidad ${qc.naturalness}/10, artefactos ${qc.artifacts}/10, texto ${qc.transcriptMatch}/10${qc.notes ? " — " + qc.notes : ""}` });
        }
    }
    for (const cue of project.musicCues || []) {
        const node = cue.audioNodeId ? byId.get(cue.audioNodeId) : undefined;
        if (!node || !node.metadata?.content) {
            issues.push({ code: "musicMissing", severity: "warn", detail: `cue «${cue.id}” without generated music` });
            continue;
        }
        const span = cue.shotIds.reduce((sum, id) => sum + ((project.shots || []).find((s) => s.id === id)?.seconds || 0), 0);
        const audioSeconds = (node.metadata.durationMs || 0) / 1000;
        if (span && audioSeconds && audioSeconds + 0.5 < span) issues.push({ code: "musicShort", nodeId: node.id, severity: "warn", detail: `cue «${cue.id}” lasts ${audioSeconds.toFixed(0)} s for ${span} s of sequence (it will be repeated or cut)` });
    }
    return issues;
}

export type AssemblyEntry = { nodeId: string; placement: TimelinePlacement };
export type AssemblyPlan = { order: string[]; placements: Record<string, TimelinePlacement>; totalSeconds: number; shotStarts: Record<string, number>; notes: string[] };

function shotSeconds(shot: ShotSpec | undefined, node: CanvasNodeData | undefined) {
    const real = (node?.metadata?.durationMs || 0) / 1000;
    return real || shot?.seconds || Number(node?.metadata?.seconds) || 5;
}

/**
 * Assembly plan: videos on the main track (sequential), dialogue on its track at the actual start of each line,
 * ambience per scene (one node covers contiguous shots of the same setting, with fades), effects at their instant,
 * music per cue (fade in/out, ducking under dialogue). The video's native audio is muted when the shot
 * carries TTS dialogue (avoids duplicate voices) or when the plan asks for native:"none".
 * With `edl` (AI Assembler) each shot carries its usable window (in/out), absolute position, main/overlay track,
 * transition, opacity and scale keyframes (Ken Burns) and dialogue J-cut; without EDL it is assembled in sequence.
 * Native lip sync: if the voice is INSIDE the clip (wan2.x with audio_url or voice muxed later) it is not placed on the dialogue track.
 */
export function buildAssemblyPlan(project: DirectorProject, nodes: CanvasNodeData[], edl?: Edl): AssemblyPlan {
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const shots = project.shots || [];
    const specByNode = new Map(shots.map((s) => [s.nodeId, s]));
    const order: string[] = [];
    const placements: Record<string, TimelinePlacement> = {};
    const shotStarts: Record<string, number> = {};
    const notes: string[] = [];
    let cursor = edl ? edl.headBlackSeconds : 0;
    const dialogueSpans: Array<[number, number]> = [];
    const dialogueAnchors: Array<{ shot: number; offset: number; length: number }> = [];
    const shotIndex: Record<string, number> = {};
    const shotLengths: Record<string, number> = {};
    let index = 0;
    const edlByNode = new Map((edl?.shots || []).map((shot, i) => [shot.nodeId, { shot, index: i }]));
    // 1) Videos in order (sequential on the main track; with EDL, absolute position and usable window)
    for (const nodeId of project.shotOrder) {
        const node = byId.get(nodeId);
        const spec = specByNode.get(nodeId);
        if (!node) continue;
        const cut = edlByNode.get(nodeId);
        const seconds = cut ? cut.shot.out - cut.shot.in : shotSeconds(spec, node);
        if (cut) cursor = cut.shot.start;
        const hasTts = Boolean(spec?.dialogue?.some((l) => l.audioNodeId && byId.get(l.audioNodeId)?.metadata?.content));
        const lipSyncPlan = spec?.audio?.voiceMode === "externalLipSync" && Boolean(spec?.dialogue?.some((l) => l.lipSync && l.audioNodeId));
        const lipSyncAudioIds = new Set((spec?.dialogue || []).filter((l) => l.lipSync && l.audioNodeId).map((l) => l.audioNodeId as string));
        // The voice is already inside the clip: muxed in the browser (voiceMuxedFrom) or generated with native lip sync
        const voiceInClip = Boolean(node.metadata?.voiceMuxedFrom) || (lipSyncPlan && embedsReferenceAudio(node.metadata?.model));
        const embeddedAudioIds = new Set<string>([...(node.metadata?.voiceMuxedFrom ? [node.metadata.voiceMuxedFrom] : []), ...(voiceInClip ? lipSyncAudioIds : [])]);
        const mute = !voiceInClip && (spec?.audio?.native === "none" || (hasTts && spec?.audio?.native !== "full"));
        if (voiceInClip) notes.push(`${spec?.id}: the voice is inside the clip (native audio)`);
        const voiceOffset = Math.max(0, (node.metadata?.voiceOffsetSeconds ?? 0) - (cut?.shot.in ?? 0));
        if (!voiceInClip && lipSyncPlan) notes.push(`${spec?.id}: lip sync → the voice starts at ${voiceOffset.toFixed(2)} s into the clip`);
        order.push(nodeId);
        if (cut) {
            const first = cut.index === 0;
            const last = cut.index === edl!.shots.length - 1;
            // Opacity keyframes: only the opening and closing fades (the editor handles the other transitions)
            const opacityKeys = opacityKeysForShot(edl!, cut.index).filter((key) => (first && key.t <= cut.shot.transitionIn.seconds + 0.001) || (last && key.t >= seconds - 1.3));
            const transition = first ? null : toEditorTransition(cut.shot.transitionIn);
            const next = edl!.shots[cut.index + 1];
            placements[nodeId] = {
                track: "video",
                absolute: true,
                startSeconds: cursor,
                trimStartSeconds: cut.shot.in,
                trimEndSeconds: seconds,
                videoTrack: cut.shot.videoTrack,
                opacityKeys: opacityKeys.length ? opacityKeys : undefined,
                transition: transition || undefined,
                scaleKeys: cut.shot.kenBurns
                    ? [
                          { t: 0, v: cut.shot.kenBurns.from },
                          { t: seconds, v: cut.shot.kenBurns.to },
                      ]
                    : undefined,
                dipWhite: undefined,
                anchorShot: index,
                offsetSeconds: 0,
                muteSourceAudio: mute,
                fadeInSeconds: mute || cut.shot.transitionIn.type === "cut" ? undefined : cut.shot.transitionIn.seconds,
                fadeOutSeconds: mute ? undefined : ((next?.transitionIn.type === "cut" ? undefined : next?.transitionIn.seconds) ?? (edl!.tailBlackSeconds ? 0.8 : undefined)),
                label: spec?.id,
            };
        } else placements[nodeId] = { track: "video", startSeconds: cursor, anchorShot: index, offsetSeconds: 0, muteSourceAudio: mute, label: spec?.id };
        if (spec) {
            shotStarts[spec.id] = cursor;
            shotIndex[spec.id] = index;
            shotLengths[spec.id] = seconds;
        }
        // 2) Dialogue: anchored to the shot's actual start
        let lineCursor = 0;
        for (const line of spec?.dialogue || []) {
            const audio = line.audioNodeId ? byId.get(line.audioNodeId) : undefined;
            // Multi-speaker dialogue (Fish S2): several lines share the same node → placed only once
            if (!audio?.metadata?.content || order.includes(audio.id)) continue;
            const at = typeof line.at === "number" ? line.at : lineCursor;
            const length = (audio.metadata.durationMs || 0) / 1000 || estimateSpeechSeconds(line.text);
            const lipSyncLead = lipSyncPlan && line.lipSync && lineCursor === 0;
            const embedded = Boolean(line.audioNodeId && embeddedAudioIds.has(line.audioNodeId));
            const offset = embedded ? (node.metadata?.voiceMuxedFrom ? voiceOffset : 0) : lipSyncLead ? voiceOffset : at;
            if (!embedded && line.lipSync && lipSyncPlan) {
                // A voice is never synced in the Timeline: if it doesn't come inside the clip, the shot must be regenerated
                notes.push(`${spec?.id}: the lip-synced voice is not inside the clip (${node.metadata?.model || "modelo"}); regenerate the shot with native lip sync (wan2.6 + connected voice). It is not synced in the Timeline.`);
                lineCursor = at + length + 0.4;
                continue;
            }
            if (embedded) {
                // The voice plays from the clip itself: it only counts for ducking the music and detecting overlaps
                dialogueSpans.push([cursor + offset, cursor + offset + length]);
                dialogueAnchors.push({ shot: index, offset, length });
                lineCursor = offset + length + 0.4;
                continue;
            }
            order.push(audio.id);
            // J-cut: the shot's first line comes in a little before the cut
            const lead = cut && lineCursor === 0 && index > 0 && !lipSyncLead ? Math.min(cut.shot.audioLead, Math.max(0, cursor + offset)) : 0;
            placements[audio.id] = { track: TRACK_DIALOGUE, startSeconds: cursor + offset - lead, anchorShot: index, offsetSeconds: offset - lead, volumeDb: 0, fadeInSeconds: lipSyncLead ? 0 : 0.05, fadeOutSeconds: 0.1, trimEndSeconds: Math.min(length, Math.max(0.5, seconds - offset + lead)), label: `${spec?.id} · ${line.characterId}` };
            dialogueSpans.push([cursor + offset, cursor + offset + length]);
            dialogueAnchors.push({ shot: index, offset, length });
            lineCursor = offset + length + 0.4;
        }
        // 3) Efectos
        for (const fx of spec?.audio?.sfx || []) {
            const audio = fx.audioNodeId ? byId.get(fx.audioNodeId) : undefined;
            if (!audio?.metadata?.content) continue;
            order.push(audio.id);
            placements[audio.id] = { track: TRACK_SFX, startSeconds: cursor + (fx.at || 0), anchorShot: index, offsetSeconds: fx.at || 0, volumeDb: DEFAULT_SFX_DB, fadeInSeconds: 0.02, fadeOutSeconds: 0.2, label: `${spec?.id} · ${fx.description}` };
        }
        cursor += seconds;
        index += 1;
    }
    const total = edl ? edl.totalSeconds : cursor;
    // 3b) Ambience bed: a silent shot with no ambience of its own takes the native audio from a neighboring shot of the same scene
    //     (ambience only, no voices) as an audio track, in faded segments if the shot is longer than the source clip
    const videoIds = order.filter((id) => byId.get(id)?.type === CanvasNodeType.Video && placements[id]?.track === "video");
    videoIds.forEach((nodeId, position) => {
        const placement = placements[nodeId];
        const spec = specByNode.get(nodeId);
        if (!placement.muteSourceAudio || spec?.audio?.ambienceNodeId || spec?.audio?.silence) return;
        const source = [videoIds[position - 1], videoIds[position + 1], ...videoIds.filter((_, i) => Math.abs(i - position) > 1)].filter(Boolean).find((candidate) => {
            const other = placements[candidate];
            const otherSpec = specByNode.get(candidate);
            const hasVoice = Boolean(otherSpec?.dialogue?.length) || otherSpec?.audio?.voiceMode === "native" || otherSpec?.audio?.voiceMode === "externalLipSync" || embedsReferenceAudio(String(byId.get(candidate)?.metadata?.model || ""));
            return other && !other.muteSourceAudio && !hasVoice && otherSpec?.audio?.native === "ambience" && (byId.get(candidate)?.metadata?.durationMs || 0) > 1500 && (!spec?.scene || !otherSpec?.scene || otherSpec.scene === spec.scene);
        });
        if (!source) return;
        const sourceSeconds = (byId.get(source)?.metadata?.durationMs || 0) / 1000;
        const sourceIn = placements[source].trimStartSeconds || 0;
        const usable = Math.max(0.5, sourceSeconds - sourceIn - 0.1);
        const need = placement.trimEndSeconds || shotLengths[spec?.id || ""] || 0;
        if (need < 0.5) return;
        let covered = 0;
        let pieces = 0;
        while (covered < need - 0.05 && pieces < 6) {
            const length = Math.min(usable, need - covered + (pieces ? 0.3 : 0));
            const bedId = `${source}#bed-${position}-${pieces}`;
            order.push(bedId);
            placements[bedId] = { track: TRACK_AMBIENCE, asAudio: true, absolute: true, startSeconds: (placement.startSeconds || 0) + covered - (pieces ? 0.3 : 0), trimStartSeconds: sourceIn, trimEndSeconds: length, volumeDb: -16, fadeInSeconds: pieces ? 0.3 : 0.4, fadeOutSeconds: 0.4, label: `${spec?.id || nodeId} · ambiente de ${specByNode.get(source)?.id || source}` };
            covered += length - (pieces ? 0.3 : 0);
            pieces += 1;
        }
        notes.push(`${spec?.id || nodeId}: cama de ambiente tomada de ${specByNode.get(source)?.id || source}${pieces > 1 ? ` (${pieces} tramos)` : ""}`);
    });
    // 4) Ambience per scene: each ambience node covers the contiguous shots that share it
    let ambienceStart: number | null = null;
    let ambienceNode: string | null = null;
    let ambienceEnd = 0;
    let ambienceFirst = 0;
    let ambienceLast = 0;
    const flushAmbience = () => {
        if (ambienceNode && ambienceStart !== null) {
            order.push(ambienceNode);
            placements[ambienceNode] = { track: TRACK_AMBIENCE, startSeconds: ambienceStart, anchorShot: ambienceFirst, offsetSeconds: 0, spanShots: [ambienceFirst, ambienceLast], volumeDb: DEFAULT_AMBIENCE_DB, fadeInSeconds: DEFAULT_CROSSFADE_SECONDS, fadeOutSeconds: DEFAULT_CROSSFADE_SECONDS, trimEndSeconds: ambienceEnd - ambienceStart, label: "ambiente" };
        }
        ambienceStart = null;
        ambienceNode = null;
    };
    for (const nodeId of project.shotOrder) {
        const spec = specByNode.get(nodeId);
        const start = spec ? shotStarts[spec.id] : undefined;
        const nodeAmb = spec?.audio?.ambienceNodeId && byId.get(spec.audio.ambienceNodeId)?.metadata?.content ? spec.audio.ambienceNodeId : null;
        if (start === undefined || !spec) continue;
        const end = start + (shotLengths[spec.id] ?? shotSeconds(spec, byId.get(nodeId)));
        if (nodeAmb && nodeAmb === ambienceNode) {
            ambienceEnd = end;
            ambienceLast = shotIndex[spec.id];
            continue;
        }
        flushAmbience();
        if (nodeAmb) {
            ambienceStart = start;
            ambienceNode = nodeAmb;
            ambienceEnd = end;
            ambienceFirst = shotIndex[spec.id];
            ambienceLast = shotIndex[spec.id];
        }
    }
    flushAmbience();
    // 5) Music per cue (with EDL: up to the target duration and with a music tail)
    for (const cue of project.musicCues || []) {
        const audio = cue.audioNodeId ? byId.get(cue.audioNodeId) : undefined;
        if (!audio?.metadata?.content) {
            notes.push(`cue ${cue.id} without music`);
            continue;
        }
        const starts = cue.shotIds.map((id) => shotStarts[id]).filter((v): v is number => typeof v === "number");
        if (!starts.length) continue;
        const start = Math.min(...starts);
        const end = Math.min(
            edl?.targetSeconds || Number.POSITIVE_INFINITY,
            Math.max(
                ...cue.shotIds.map((id) => {
                    const s = shots.find((x) => x.id === id);
                    return s ? shotStarts[s.id] + (shotLengths[s.id] ?? shotSeconds(s, byId.get(s.nodeId))) : 0;
                }),
            ) + (edl?.musicTailSeconds || 0),
        );
        const duck = dialogueSpans.filter(([a, b]) => b > start && a < end).map(([a, b]) => [Math.max(a, start) - start, Math.min(b, end) - start] as [number, number]);
        const indices = cue.shotIds.map((id) => shotIndex[id]).filter((v): v is number => typeof v === "number");
        const first = Math.min(...indices);
        const last = Math.max(...indices);
        const duckAnchors = dialogueAnchors.filter((d) => d.shot >= first && d.shot <= last);
        order.push(audio.id);
        placements[audio.id] = { track: TRACK_MUSIC, startSeconds: start, anchorShot: first, offsetSeconds: 0, spanShots: [first, last], volumeDb: cue.volumeDb ?? DEFAULT_MUSIC_DB, fadeInSeconds: cue.fadeInSeconds ?? DEFAULT_FADE_SECONDS, fadeOutSeconds: cue.fadeOutSeconds ?? DEFAULT_FADE_SECONDS * 2, trimEndSeconds: end - start, duck, duckDb: cue.duckDb ?? DEFAULT_DUCK_DB, duckAnchors, label: `music · ${cue.id}` };
    }
    // 6) Solapes de voces (aviso)
    const spans = [...dialogueSpans].sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < spans.length; i++) {
        const overlap = spans[i - 1][1] - spans[i][0];
        if (overlap > 0.15) notes.push(`solape de voces de ${overlap.toFixed(1)} s at ${spans[i][0].toFixed(1)} s`);
    }
    return { order, placements, totalSeconds: total, shotStarts, notes };
}

/** A character's voice as audio node parameters (identity + performance of the line). */
export function voiceParamsFor(character: BibleCharacter | undefined, line?: Pick<DialogueLine, "delivery">): { audioVoice?: string; audioSpeed?: string; audioInstructions?: string; model?: string } {
    const voice = character?.voice;
    if (!voice) return {};
    // Fish Audio: instructions become a short bracketed hint at the start of the text (S2) or tags (S1);
    // long rules would be read aloud. Only base register + delivery of the line. The model detects the language.
    if (isFishAudioModelName(voice.model)) {
        const cue = [voice.instructions, line?.delivery].map((v) => (v || "").trim().replace(/\.$/, "")).filter(Boolean).join("; ");
        return { audioVoice: voice.voiceId, audioSpeed: voice.speed ? String(voice.speed) : undefined, audioInstructions: cue || undefined, model: voice.model };
    }
    const base = [voice.instructions, voice.accent ? `Accent: ${voice.accent}.` : "", voice.language ? `Language: ${voice.language}; native pronunciation.` : "", NATURAL_DELIVERY_RULES].filter(Boolean).join(" ");
    const pron = voice.pronunciation ? Object.entries(voice.pronunciation).map(([word, how]) => `Pronounce "${word}" as "${how}".`).join(" ") : "";
    const instructions = [base, pron, line?.delivery ? `Delivery for this line: ${line.delivery}.` : ""].filter(Boolean).join(" ");
    return { audioVoice: voice.voiceId, audioSpeed: voice.speed ? String(voice.speed) : undefined, audioInstructions: instructions || undefined, model: voice.model };
}

/** Effects of a change in the bible or the plan (dependencies): what needs regenerating and what stays valid. */
export function impactOfChange(project: DirectorProject, change: { characterId?: string; voice?: boolean; identity?: boolean; locationId?: string; shotId?: string; seconds?: boolean }): { shots: string[]; dialogue: string[]; music: string[]; reason: string } {
    const shots = new Set<string>();
    const dialogue = new Set<string>();
    const music = new Set<string>();
    for (const shot of project.shots || []) {
        if (change.characterId && change.identity && shot.characters?.includes(change.characterId)) shots.add(shot.id);
        if (change.characterId && change.voice) for (const line of shot.dialogue || []) if (line.characterId === change.characterId) dialogue.add(line.id);
        if (change.locationId && shot.location === change.locationId) shots.add(shot.id);
        if (change.shotId && change.seconds && shot.id === change.shotId) {
            for (const cue of project.musicCues || []) if (cue.shotIds.includes(shot.id)) music.add(cue.id);
        }
    }
    const reason = [change.identity ? "identidad visual" : "", change.voice ? "voz" : "", change.locationId ? "escenario" : "", change.seconds ? "duration" : ""].filter(Boolean).join(" + ");
    return { shots: [...shots], dialogue: [...dialogue], music: [...music], reason };
}

export type { MusicCue };
