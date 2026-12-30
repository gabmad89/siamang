// Director sound: model selection by requirements, dialogue↔shot fit, voice continuity, track-based edit plan,
// dependencies (impact of changes) and audio recovery without changing the voice.
import { describe, expect, it } from "vitest";

import { audioContinuityCheck, buildAssemblyPlan, estimateSpeechSeconds, impactOfChange, requiredShotSeconds, TRACK_DIALOGUE, TRACK_MUSIC, voiceParamsFor } from "@/lib/director/audio-plan";
import { evaluateVideoModel, rankVideoModels, requirementsFor, voiceFallbackModel } from "@/lib/director/model-selection";
import type { DirectorProject } from "@/stores/use-director-store";
import { CanvasNodeType, type CanvasNodeData } from "@/types/canvas";

function node(id: string, type: CanvasNodeData["type"], meta: Partial<CanvasNodeData["metadata"]> = {}): CanvasNodeData {
    return { id, type, title: id, position: { x: 0, y: 0 }, width: 320, height: 200, metadata: { content: `blob:${id}`, status: "success", ...meta } };
}

const VIDEO_MODELS = ["kling-v3", "kling-v3-omni", "seedance-2.0", "seedance-1-5-pro", "veo3.1-fast", "veo3.1-quality", "wan2.6-i2v-flash", "wan2.6", "MiniMax-Hailuo-2.3", "sora-2", "grok-imagine-video"];

function project(partial: Partial<DirectorProject>): DirectorProject {
    return { id: "p1", name: "T", canvasId: "c1", status: "generating", shotOrder: [], messages: [], apiHistory: [], createdAt: 0, updatedAt: 0, ...partial };
}

describe("model selection by requirements", () => {
    it("two characters with 3 views and a keyframe → kling-v3 (element_list) first; veo3.1-quality and seedance-1.5 excluded for identity", () => {
        const ranked = rankVideoModels(VIDEO_MODELS, { characters: 2, viewsPerCharacter: 3, keyframe: true, nativeAudio: "none" });
        expect(ranked[0].model).toBe("kling-v3");
        // veo3.1-quality doesn't support reference mode: with a keyframe it's still valid, but without identity control (note) and behind
        const quality = ranked.find((r) => r.model === "veo3.1-quality")!;
        expect(quality.notes).toContain("identityOnlyViaKeyframe");
        expect(ranked.indexOf(quality)).toBeGreaterThan(2);
        expect(evaluateVideoModel("veo3.1-quality", { characters: 2, viewsPerCharacter: 3, keyframe: false }).ok).toBe(false);
        expect(evaluateVideoModel("veo3.1-lite", { characters: 1, viewsPerCharacter: 1, keyframe: true }).ok).toBe(false);
    });
    it("incoming dialogue audio only allows models with documented audio_url; seedance with a keyframe is excluded", () => {
        const ranked = rankVideoModels(VIDEO_MODELS, { characters: 1, viewsPerCharacter: 1, keyframe: true, dialogueAudio: true, nativeAudio: "none" });
        const ok = ranked.filter((r) => r.ok).map((r) => r.model);
        expect(ok).toContain("wan2.6-i2v-flash");
        expect(ok).not.toContain("kling-v3");
        expect(ranked.find((r) => r.model === "seedance-2.0")?.reasons).toContain("seedanceAudioExcludesFrames");
        const seedanceNoKeyframe = evaluateVideoModel("seedance-2.0", { characters: 1, viewsPerCharacter: 1, keyframe: false, dialogueAudio: true });
        expect(seedanceNoKeyframe.ok).toBe(true);
    });
    it("requested native audio excludes models documented without audio; duration out of range excludes", () => {
        expect(evaluateVideoModel("seedance-1-0-pro-fast", { characters: 0, viewsPerCharacter: 0, keyframe: true, nativeAudio: "ambience" }).ok).toBe(false);
        expect(evaluateVideoModel("veo3.1-fast", { characters: 0, viewsPerCharacter: 0, keyframe: true, seconds: 20 }).ok).toBe(false);
        expect(evaluateVideoModel("kling-v3", { characters: 0, viewsPerCharacter: 0, keyframe: true, seconds: 12 }).ok).toBe(true);
    });
    it("requirementsFor: dialogue in the shot → native audio 'none' by default; lipSync → dialogueAudio", () => {
        const req = requirementsFor({ characters: ["a"], keyframeNodeId: "k", seconds: 6, dialogue: [{ lipSync: true }] }, 2, "16:9");
        expect(req.nativeAudio).toBe("none");
        expect(req.dialogueAudio).toBe(true);
    });
    it("the fallback voice only changes within the OpenAI TTS family (same voice); outside it there is no fallback", () => {
        expect(voiceFallbackModel("gpt-4o-mini-tts", ["tts-1-hd", "tts-1", "suno"])).toBe("tts-1-hd");
        expect(voiceFallbackModel("tts-1", ["gpt-4o-mini-tts", "suno"])).toBe("gpt-4o-mini-tts");
        expect(voiceFallbackModel("gpt-4o-mini-tts", ["suno", "flowmusic"])).toBeNull();
    });
});

describe("dialogue and duration", () => {
    it("estimates speech at ~2.3 words/s and requires shots that fit the text", () => {
        const text = "We can't stay here. The fleet will arrive before dawn and the sea won't wait.";
        const seconds = estimateSpeechSeconds(text);
        expect(seconds).toBeGreaterThan(6);
        expect(seconds).toBeLessThan(10);
        const need = requiredShotSeconds({ id: "S1", nodeId: "v1", scene: "A", seconds: 5, dialogue: [{ id: "a", characterId: "m", text }] });
        expect(need).toBeGreaterThan(5);
    });
});

describe("continuidad sonora determinista", () => {
    const bible = { characters: [{ id: "moises", name: "Moisés", identity: "old man", refNodeIds: [], version: 1, voice: { model: "gpt-4o-mini-tts", voiceId: "onyx", version: 2 } }], locations: [], updatedAt: 0 };
    it("detects a line without audio, a voice different from the bible, a mismatched voice and dialogue that doesn't fit", () => {
        const nodes = [node("v1", CanvasNodeType.Video, { durationMs: 5000 }), node("a-ok", CanvasNodeType.Audio, { model: "Media Gateway::gpt-4o-mini-tts", audioVoice: "onyx", durationMs: 3000 }), node("a-bad", CanvasNodeType.Audio, { model: "Media Gateway::gpt-4o-mini-tts", audioVoice: "nova", durationMs: 3000 })];
        const p = project({
            shotOrder: ["v1"],
            bible,
            shots: [
                { id: "S1", nodeId: "v1", scene: "A", seconds: 5, characters: ["moises"], dialogue: [{ id: "l1", characterId: "moises", text: "Vamos.", audioNodeId: "a-ok", voiceVersion: 1 }, { id: "l2", characterId: "moises", text: "Ahora.", audioNodeId: "a-bad", voiceVersion: 2 }, { id: "l3", characterId: "moises", text: "No audio yet." }] },
                { id: "S2", nodeId: "v1", scene: "A", seconds: 3, dialogue: [{ id: "l4", characterId: "moises", text: "An extremely long sentence that in no way fits in a three-second shot because it has too many words in a row.", audioNodeId: "a-ok" }] },
            ],
        });
        const issues = audioContinuityCheck(p, nodes);
        const codes = issues.map((i) => i.code);
        expect(codes).toContain("dialogueMissingAudio");
        expect(codes).toContain("voiceMismatch");
        expect(codes).toContain("voiceStale");
        expect(codes).toContain("dialogueTooLong");
        expect(issues.find((i) => i.code === "voiceMismatch")?.severity).toBe("block");
    });
    it("a correct plan has no blockers; music shorter than the sequence only warns", () => {
        const nodes = [node("v1", CanvasNodeType.Video, { durationMs: 6000 }), node("v2", CanvasNodeType.Video, { durationMs: 6000 }), node("a1", CanvasNodeType.Audio, { model: "gpt-4o-mini-tts", audioVoice: "onyx", durationMs: 2500 }), node("m1", CanvasNodeType.Audio, { durationMs: 8000 })];
        const p = project({ shotOrder: ["v1", "v2"], bible, shots: [{ id: "S1", nodeId: "v1", scene: "A", seconds: 6, dialogue: [{ id: "l1", characterId: "moises", text: "Let's go already.", audioNodeId: "a1", voiceVersion: 2 }], audio: { native: "none", musicCue: "M1" } }, { id: "S2", nodeId: "v2", scene: "A", seconds: 6, audio: { native: "ambience", musicCue: "M1" } }], musicCues: [{ id: "M1", shotIds: ["S1", "S2"], prompt: "strings", instrumental: true, audioNodeId: "m1" }] });
        const issues = audioContinuityCheck(p, nodes);
        expect(issues.filter((i) => i.severity === "block")).toHaveLength(0);
        expect(issues.map((i) => i.code)).toContain("musicShort");
    });
});

describe("track-based edit plan", () => {
    it("sequential video, dialogue on its track at the actual start, music per cue ducked under dialogue and native audio muted in shots with TTS", () => {
        const nodes = [node("v1", CanvasNodeType.Video, { durationMs: 6000 }), node("v2", CanvasNodeType.Video, { durationMs: 8000 }), node("a1", CanvasNodeType.Audio, { durationMs: 2500 }), node("m1", CanvasNodeType.Audio, { durationMs: 20000 }), node("amb", CanvasNodeType.Audio, { durationMs: 30000 })];
        const p = project({
            shotOrder: ["v1", "v2"],
            shots: [
                { id: "S1", nodeId: "v1", scene: "A", seconds: 6, dialogue: [{ id: "l1", characterId: "m", text: "Let's go already.", audioNodeId: "a1", at: 1 }], audio: { native: "none", ambienceNodeId: "amb" } },
                { id: "S2", nodeId: "v2", scene: "A", seconds: 8, audio: { native: "ambience", ambienceNodeId: "amb" } },
            ],
            musicCues: [{ id: "M1", shotIds: ["S1", "S2"], prompt: "x", instrumental: true, audioNodeId: "m1" }],
        });
        const plan = buildAssemblyPlan(p, nodes);
        expect(plan.order[0]).toBe("v1");
        expect(plan.placements.v1.startSeconds).toBe(0);
        expect(plan.placements.v1.muteSourceAudio).toBe(true);
        expect(plan.placements.v2.startSeconds).toBe(6);
        expect(plan.placements.v2.muteSourceAudio).toBe(false);
        expect(plan.placements.a1.track).toBe(TRACK_DIALOGUE);
        expect(plan.placements.a1.startSeconds).toBe(1);
        expect(plan.placements.m1.track).toBe(TRACK_MUSIC);
        expect(plan.placements.m1.trimEndSeconds).toBe(14);
        expect(plan.placements.m1.duck?.[0]).toEqual([1, 3.5]);
        // anchors: the Timeline importer recalculates start times using the clips' REAL duration
        expect(plan.placements.a1.anchorShot).toBe(0);
        expect(plan.placements.a1.offsetSeconds).toBe(1);
        expect(plan.placements.m1.spanShots).toEqual([0, 1]);
        expect(plan.placements.m1.duckAnchors?.[0]).toEqual({ shot: 0, offset: 1, length: 2.5 });
        expect(plan.placements.amb.spanShots).toEqual([0, 1]);
        // the ambience covers both contiguous shots of the same scene with a single node
        expect(plan.placements.amb.startSeconds).toBe(0);
        expect(plan.placements.amb.trimEndSeconds).toBe(14);
        expect(plan.totalSeconds).toBe(14);
    });
});

describe("dependencias y voz", () => {
    it("changing the voice affects its lines; changing the identity affects its shots; changing the duration affects its cue's music", () => {
        const p = project({ shots: [{ id: "S1", nodeId: "v1", scene: "A", characters: ["m"], dialogue: [{ id: "l1", characterId: "m", text: "a" }] }, { id: "S2", nodeId: "v2", scene: "A", characters: ["x"], dialogue: [{ id: "l2", characterId: "m", text: "b" }] }], musicCues: [{ id: "M1", shotIds: ["S1", "S2"], prompt: "", instrumental: true }] });
        expect(impactOfChange(p, { characterId: "m", voice: true }).dialogue).toEqual(["l1", "l2"]);
        expect(impactOfChange(p, { characterId: "m", identity: true }).shots).toEqual(["S1"]);
        expect(impactOfChange(p, { shotId: "S2", seconds: true }).music).toEqual(["M1"]);
    });
    it("voice parameters come from the bible and the line's performance is added without changing the voice", () => {
        const params = voiceParamsFor({ id: "m", name: "M", identity: "", refNodeIds: [], version: 1, voice: { model: "gpt-4o-mini-tts", voiceId: "onyx", instructions: "Low, warm.", pronunciation: { Zephyra: "ZEF-ih-ra" }, version: 1 } }, { delivery: "whispered, urgent" });
        expect(params.audioVoice).toBe("onyx");
        expect(params.model).toBe("gpt-4o-mini-tts");
        expect(params.audioInstructions).toContain("Low, warm.");
        expect(params.audioInstructions).toContain("ZEF-ih-ra");
        expect(params.audioInstructions).toContain("whispered");
    });
});
