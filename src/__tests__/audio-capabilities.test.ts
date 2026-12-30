// Audio cards: classification by function, voice cloning and Media Gateway script
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { audioCategoryOf, findAudioCapabilities, isAudioGenerationModel } from "@/lib/models/audio-capabilities";

describe("audio-capabilities", () => {
    it("classifies the 9 Media Gateway audio models by function", () => {
        for (const m of ["gpt-4o-mini-tts", "gpt-4o-mini-tts-2025-03-20", "gpt-4o-mini-tts-2025-12-15", "tts-1", "tts-1-1106", "tts-1-hd", "tts-1-hd-1106"]) expect(audioCategoryOf(m)).toBe("tts");
        expect(audioCategoryOf("suno")).toBe("music");
        expect(audioCategoryOf("flowmusic")).toBe("music");
        expect(audioCategoryOf("whisper-1")).toBe("transcription");
        expect(isAudioGenerationModel("whisper-1")).toBe(false);
    });
    it("only Suno documents voice cloning; TTS and FlowMusic do not", () => {
        expect(findAudioCapabilities("suno")?.voiceClone).toBe("documented");
        expect(findAudioCapabilities("gpt-4o-mini-tts")?.voiceClone).toBe("no");
        expect(findAudioCapabilities("tts-1-hd")?.voiceClone).toBe("no");
        expect(findAudioCapabilities("flowmusic")?.voiceClone).toBe("no");
        expect(findAudioCapabilities("tts-1")?.documented).toBe(false);
        expect(findAudioCapabilities("gpt-4o-mini-tts")?.documented).toBe(true);
        expect(findAudioCapabilities("gpt-4o-mini-tts")?.voices).toHaveLength(6);
    });
    it("the bundled audio script is in sync and covers voice and music", () => {
        const pub = readFileSync(resolve(__dirname, "../../public/media-gateway-audio-script.js"), "utf8");
        const bundled = readFileSync(resolve(__dirname, "../assets/media-gateway-audio-script.js"), "utf8");
        expect(pub).toBe(bundled);
        expect(pub).toMatch(/@utopia-script audio v3/);
        expect(pub).toContain("/audio/speech");
        expect(pub).toContain("/music/generations");
        expect(pub).toContain("/music/tasks/");
        expect(() => new Function("model", "prompt", "params", "http", "request", "poll", "signal", "return (async () => {" + pub + "})()")).not.toThrow();
    });
});
