import { describe, expect, it } from "vitest";

import { normalizeAudioVoiceValue } from "@/lib/audio-generation";
import { voiceParamsFor } from "@/lib/director/audio-plan";
import { voiceFallbackModel } from "@/lib/director/model-selection";
import { findAudioCapabilities } from "@/lib/models/audio-capabilities";
import { applyProviderScripts, providerDefaultModels, providerFamily, scriptVersion } from "@/lib/provider-scripts";
import { FISH_AUDIO_MODELS, isFishVoiceId } from "@/lib/providers/fish-audio-constants";

const FISH_ID = "a1b2c3d4e5f60718293a4b5c6d7e8f90";

describe("Fish Audio as provider", () => {
    it("detects the provider by the base URL and adds its models with the included script", () => {
        expect(providerFamily("https://api.fish.audio")).toBe("fishaudio");
        expect(providerFamily("https://media-gateway.example.com/v1")).toBe("gateway");
        expect(providerFamily("https://api.openai.com")).toBeNull();
        expect(providerDefaultModels("https://api.fish.audio")).toEqual(FISH_AUDIO_MODELS);
        const channel = applyProviderScripts({ id: "fish", name: "fish audio", baseUrl: "https://api.fish.audio", apiKey: "sk-fish-x", apiFormat: "openai", models: [] });
        expect(channel.models.map((m) => m.name)).toEqual(FISH_AUDIO_MODELS);
        for (const model of channel.models) {
            expect(model.capability).toBe("audio");
            expect(model.script).toMatch(/@utopia-script fishaudio v\d+/);
            expect(model.script).toContain("/v1/tts");
        }
    });
    it("replaces a legacy Media Gateway script even if its version is higher and respects voice capability", () => {
        const channel = applyProviderScripts({ id: "fish", name: "fish", baseUrl: "https://api.fish.audio/", apiKey: "k", apiFormat: "openai", models: [{ name: "s1", capability: "text", script: "// @utopia-script audio v99\nreturn 1;" }] });
        expect(channel.models[0].capability).toBe("audio");
        expect(channel.models[0].script).toMatch(/fishaudio/);
        expect(scriptVersion(channel.models[0].script)).toBeGreaterThan(0);
    });
    it("accepts Fish voice IDs (32 hex) and keeps alloy as fallback", () => {
        expect(isFishVoiceId(FISH_ID)).toBe(true);
        expect(isFishVoiceId("alloy")).toBe(false);
        expect(normalizeAudioVoiceValue(FISH_ID.toUpperCase())).toBe(FISH_ID);
        expect(normalizeAudioVoiceValue("nova")).toBe("nova");
        expect(normalizeAudioVoiceValue("whatever")).toBe("alloy");
    });
    it("has a card with voice library and cloning available", () => {
        const caps = findAudioCapabilities("s2.1-pro");
        expect(caps?.category).toBe("tts");
        expect(caps?.voiceLibrary).toBe(true);
        expect(caps?.voiceClone).toBe("available");
        expect(caps?.formats).toContain("wav");
        expect(findAudioCapabilities("fish::s2.1-pro-free")?.describe).toBe("fishS21Free");
    });
    it("with a Fish model the bible instructions are reduced to a short cue (register + delivery)", () => {
        const params = voiceParamsFor({ id: "ana", name: "Ana", identity: "", refNodeIds: [], version: 1, voice: { model: "s2.1-pro", voiceId: FISH_ID, language: "es-ES", instructions: "Warm, low, unhurried.", version: 1 } }, { delivery: "tense, almost whispering" });
        expect(params.audioVoice).toBe(FISH_ID);
        expect(params.model).toBe("s2.1-pro");
        expect(params.audioInstructions).toBe("Warm, low, unhurried; tense, almost whispering");
        expect(params.audioInstructions).not.toMatch(/Language:/);
        const openai = voiceParamsFor({ id: "ana", name: "Ana", identity: "", refNodeIds: [], version: 1, voice: { model: "gpt-4o-mini-tts", voiceId: "nova", language: "es-ES", version: 1 } });
        expect(openai.audioInstructions).toMatch(/Language: es-ES/);
    });
    it("the Fish fallback model stays in the Fish family (same reference_id = same voice)", () => {
        const available = ["fish::s2.1-pro", "fish::s2-pro", "fish::s2.1-pro-free", "def::gpt-4o-mini-tts"];
        expect(voiceFallbackModel("s2.1-pro", available)).toBe("fish::s2-pro");
        expect(voiceFallbackModel("s2-pro", available)).toBe("fish::s2.1-pro");
        expect(voiceFallbackModel("gpt-4o-mini-tts", available)).toBeNull();
    });
});
