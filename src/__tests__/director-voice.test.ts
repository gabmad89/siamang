// Natural voices and sync: voice flow by requirements (native / external + audio_url / external), multi_shot, lip-sync rules,
// puerta de escucha (pendiente ≠ aprobado) y script kling multi_shot.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { audioContinuityCheck, NATURAL_DELIVERY_RULES, voiceParamsFor } from "@/lib/director/audio-plan";
import { evaluateVideoModel, nativeVoiceCapable, rankVideoModels, requirementsFor } from "@/lib/director/model-selection";
import { transcriptSimilarity } from "@/lib/director/voice-review";
import type { DirectorProject } from "@/stores/use-director-store";
import { CanvasNodeType, type CanvasNodeData } from "@/types/canvas";

function node(id: string, type: CanvasNodeData["type"], meta: Partial<CanvasNodeData["metadata"]> = {}): CanvasNodeData {
    return { id, type, title: id, position: { x: 0, y: 0 }, width: 320, height: 200, metadata: { content: `blob:${id}`, status: "success", ...meta } };
}
function project(partial: Partial<DirectorProject>): DirectorProject {
    return { id: "p1", name: "T", canvasId: "c1", status: "generating", shotOrder: [], messages: [], apiHistory: [], createdAt: 0, updatedAt: 0, ...partial };
}
const MODELS = ["kling-v3", "seedance-2.0", "veo3.1-fast", "wan2.6-i2v-flash", "MiniMax-Hailuo-2.3", "sora-2"];

describe("flujo de voz", () => {
    it("native voice: only kling-v3 and seedance-2 (documented); kling multi_shot wins for a spoken sequence", () => {
        expect(nativeVoiceCapable("kling-v3")).toBe(true);
        expect(nativeVoiceCapable("veo3.1-fast")).toBe(false);
        const ranked = rankVideoModels(MODELS, { characters: 1, viewsPerCharacter: 2, keyframe: true, voiceMode: "native", sequenceShots: 3, speakerAcrossShots: true });
        expect(ranked[0].model).toBe("kling-v3");
        expect(ranked[0].notes).toContain("multiShotKeepsVoiceWithinGeneration");
        expect(ranked.find((r) => r.model === "veo3.1-fast")?.ok).toBe(false);
        const single = evaluateVideoModel("seedance-2.0", { characters: 1, viewsPerCharacter: 1, keyframe: false, voiceMode: "native", speakerAcrossShots: true });
        expect(single.notes).toContain("nativeVoiceChangesBetweenShots");
    });
    it("requirementsFor derives the flow: lipSync → externalLipSync (audio_url), dialogue without lipSync → external with native audio 'none', native → full", () => {
        expect(requirementsFor({ dialogue: [{ lipSync: true }], keyframeNodeId: "k" }, 1).voiceMode).toBe("externalLipSync");
        expect(requirementsFor({ dialogue: [{}], keyframeNodeId: "k" }, 1).nativeAudio).toBe("none");
        const native = requirementsFor({ dialogue: [{}], audio: { voiceMode: "native" } }, 1);
        expect(native.nativeAudio).toBe("full");
        expect(native.dialogueAudio).toBe(false);
    });
    it("the bible voice incorporates naturalness rules and the interpretation of the utterance without changing identity", () => {
        const params = voiceParamsFor({ id: "m", name: "M", identity: "", refNodeIds: [], version: 1, voice: { model: "gpt-4o-mini-tts", voiceId: "onyx", language: "es-ES", version: 1 } }, { delivery: "susurro urgente" });
        expect(params.audioInstructions).toContain(NATURAL_DELIVERY_RULES);
        expect(params.audioInstructions).toContain("native pronunciation");
        expect(params.audioVoice).toBe("onyx");
    });
});

describe("reglas de continuidad de voz", () => {
    const bible = { characters: [{ id: "dani", name: "Dani", identity: "", refNodeIds: [], version: 1, voice: { model: "gpt-4o-mini-tts", voiceId: "echo", version: 1 } }], locations: [], updatedAt: 0 };
    it("off-camera lip-sync / narrator warns; native voice of the same character in two shots warns; failed listening blocks and pending only warns", () => {
        const nodes = [node("v1", CanvasNodeType.Video, { durationMs: 6000 }), node("v2", CanvasNodeType.Video, { durationMs: 6000 }), node("a1", CanvasNodeType.Audio, { model: "gpt-4o-mini-tts", audioVoice: "echo", durationMs: 2000, storageKey: "k1" }), node("a2", CanvasNodeType.Audio, { model: "gpt-4o-mini-tts", audioVoice: "echo", durationMs: 2000, storageKey: "k2" })];
        const p = project({
            shotOrder: ["v1", "v2"],
            bible,
            shots: [
                { id: "S1", nodeId: "v1", scene: "A", seconds: 6, characters: ["dani"], audio: { voiceMode: "native", native: "full" }, dialogue: [{ id: "l1", characterId: "narrator", text: "Era de noche.", lipSync: true, audioNodeId: "a1", voiceVersion: 1 }] },
                { id: "S2", nodeId: "v2", scene: "A", seconds: 6, characters: [], audio: { voiceMode: "native", native: "full" }, dialogue: [{ id: "l2", characterId: "dani", text: "Marta, soy yo.", lipSync: true, audioNodeId: "a2", voiceVersion: 1 }] },
            ],
            voiceQc: { a1: { at: 1, contentKey: "k1", pass: false, naturalness: 4, artifacts: 6, transcriptMatch: 9 }, a2: { at: 1, contentKey: "k2", pending: true, pass: false } },
        });
        const issues = audioContinuityCheck(p, nodes, () => true);
        const codes = issues.map((i) => i.code);
        expect(codes).toContain("lipSyncOffCamera");
        expect(issues.filter((i) => i.code === "lipSyncOffCamera")).toHaveLength(2);
        expect(codes).toContain("voiceUnnatural");
        expect(issues.find((i) => i.code === "voiceUnnatural")?.severity).toBe("block");
        expect(codes).toContain("voiceUnverified");
        expect(issues.find((i) => i.code === "voiceUnverified")?.severity).toBe("warn");
        // the same character with native voice in several shots
        const p2 = project({ ...p, shots: p.shots!.map((s) => ({ ...s, dialogue: s.dialogue!.map((l) => ({ ...l, characterId: "dani", lipSync: false })) })) });
        expect(audioContinuityCheck(p2, nodes, () => true).map((i) => i.code)).toContain("nativeVoiceAcrossShots");
    });
    it("transcript similarity detects incomplete text", () => {
        expect(transcriptSimilarity("Marta, it's me. I know it's late.", "Marta it's me, I know it's late")).toBe(10);
        expect(transcriptSimilarity("Marta, it's me. I know it's late.", "Marta soy yo")).toBeLessThan(8);
    });
});

describe("script kling multi_shot", () => {
    it("the v20 script builds multi_prompt with durations that add up to the total (≤15 s) and only for kling-v3", () => {
        const pub = readFileSync(resolve(__dirname, "../../public/media-gateway-video-script.js"), "utf8");
        expect(pub).toMatch(/@utopia-script video v37/);
        expect(pub).toContain("body.multi_shot = true");
        expect(pub).toContain('body.shot_type = "customize"');
        expect(pub).toContain("multi_prompt");
        expect(pub).toContain("if (total > 15)");
        expect(pub).toContain("does not document multi_shot");
    });
});
