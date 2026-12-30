import { describe, expect, it } from "vitest";

import fishScript from "@/assets/fish-audio-script.js?raw";
import { fishPronunciationItems } from "@/lib/providers/fish-audio";

const V1 = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
const V2 = "0123456789abcdef0123456789abcdef";

type Call = { method: string; url: string; data?: unknown; headers?: Record<string, string> };

/** Runs the provider script the way Utopia does (async function with the injected variables) and captures the TTS request. */
async function runScript(params: Record<string, unknown>, model: string, prompt = "Hola mundo.") {
    const calls: Call[] = [];
    const request = async (call: Call) => {
        calls.push(call);
        if (call.method === "get") return { ok: true, endpoint: "api-relay", version: 1 };
        return new Blob([new Uint8Array(400)], { type: "audio/mpeg" });
    };
    const AsyncFunction = Object.getPrototypeOf(async () => undefined).constructor as new (...args: string[]) => (...values: unknown[]) => Promise<unknown>;
    const fn = new AsyncFunction("prompt", "params", "model", "baseUrl", "apiKey", "request", "signal", "window", fishScript);
    const result = await fn(prompt, params, model, "https://api.fish.audio", "sk-test", request, undefined, { location: { origin: "http://localhost:61155" } });
    const tts = calls.find((c) => c.method === "post");
    return { result, tts, body: (tts?.data || {}) as Record<string, unknown>, calls };
}

describe("Fish Audio · script v2 (capacidades)", () => {
    it("goes through the relay, puts the model in the header and prepends the emotion cue (S2)", async () => {
        const { tts, body, result } = await runScript({ voice: V1, format: "mp3", speed: 1.2, instructions: "Warm, low; tense, almost whispering" }, "s2.1-pro");
        expect(tts?.url).toBe("http://localhost:61155/api-relay?url=" + encodeURIComponent("https://api.fish.audio/v1/tts"));
        expect(tts?.headers?.model).toBe("s2.1-pro");
        expect(tts?.headers?.Authorization).toBe("Bearer sk-test");
        expect(body.reference_id).toBe(V1);
        expect(body.text).toBe("[Warm, low; tense, almost whispering] Hola mundo.");
        expect(body.prosody).toEqual({ speed: 1.2, volume: 0 });
        expect(body.mp3_bitrate).toBe(128);
        expect(result).toBeInstanceOf(Blob);
    });
    it("with S1 it only uses known tags in parentheses", async () => {
        const { body } = await runScript({ voice: V1, instructions: "very sad and whispering, slow" }, "s1");
        expect(body.text).toBe("(sad)(whispering) Hola mundo.");
    });
    it("multi-speaker dialogue: <|speaker:n|> per turn and reference_id as a list", async () => {
        const { body } = await runScript({ turns: [{ voice: V1, text: "Coming?", cue: "impatient" }, { voice: V2, text: "On my way." }, { voice: V1, text: "Corre." }] }, "s2.1-pro-free", "");
        expect(body.reference_id).toEqual([V1, V2]);
        expect(body.text).toBe("<|speaker:0|>[impatient] Coming?<|speaker:1|>On my way.<|speaker:0|>Corre.");
    });
    it("rejects multi-speaker on s1 (not documented)", async () => {
        await expect(runScript({ turns: [{ voice: V1, text: "a" }, { voice: V2, text: "b" }] }, "s1", "")).rejects.toThrow(/s1/);
    });
    it("sends the pronunciation dictionary only with phonetic values and the temperature within range", async () => {
        const { body } = await runScript({ voice: V1, pronunciation: { Zephyra: "Z EH1 F IH0 R AH0", Zhongli: "zhong1 li2", Pedro: "pronounced with a closed e" }, temperature: 0.4, topP: 1.5 }, "s2-pro");
        expect(body.pronunciation_dictionary).toEqual([{ items: [{ key: "Zephyra", value: "Z EH1 F IH0 R AH0", case_sensitive: false }, { key: "Zhongli", value: "zhong1 li2", case_sensitive: false }] }]);
        expect(body.temperature).toBe(0.4);
        expect(body.top_p).toBeUndefined();
    });
    it("with no valid voice it explains that one must be chosen; with no relay it explains that the server must be restarted", async () => {
        await expect(runScript({ voice: "alloy" }, "s2.1-pro")).rejects.toThrow(/32-character/);
        const AsyncFunction = Object.getPrototypeOf(async () => undefined).constructor as new (...args: string[]) => (...values: unknown[]) => Promise<unknown>;
        const fn = new AsyncFunction("prompt", "params", "model", "baseUrl", "apiKey", "request", "signal", "window", fishScript);
        const request = async () => {
            throw new Error("404");
        };
        await expect(fn("Hola", { voice: V1 }, "s2.1-pro", "https://api.fish.audio", "k", request, undefined, { location: { origin: "http://localhost:61155" } })).rejects.toThrow(/Iniciar SIAMANG\.bat/);
    });
});

describe("Fish Audio · bible pronunciation", () => {
    it("only converts entries into Arpabet, pinyin or romaji (prose is discarded)", () => {
        const items = fishPronunciationItems({ Zephyra: "Z EH1 F IH0 R AH0", Lúa: "LOO-ah", chong: "chong2", Tōkyō: "tōkyō", "": "X Y" });
        expect(items.map((i) => i.key)).toEqual(["Zephyra", "chong", "Tōkyō"]);
        expect(fishPronunciationItems(undefined)).toEqual([]);
    });
});
