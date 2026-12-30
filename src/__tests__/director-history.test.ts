// Director history repair after trims or interrupted turns (all three APIs reject orphaned results)
import { describe, expect, it } from "vitest";

import { repairHistory } from "@/lib/director/llm";

describe("repairHistory", () => {
    it("anthropic: drops orphaned tool_result at the start, adds synthetic results to tool_use without a response and starts with the user", () => {
        const history = [
            { role: "user", content: [{ type: "tool_result", tool_use_id: "cut", content: "{}" }] }, // trim: its tool_use was cut out
            { role: "assistant", content: [{ type: "text", text: "ok" }, { type: "tool_use", id: "t0", name: "canvas_get_state", input: {} }] },
            { role: "user", content: [{ type: "tool_result", tool_use_id: "t0", content: "{}" }] },
            { role: "assistant", content: [{ type: "text", text: "listo" }] },
            { role: "user", content: "hola" },
            { role: "assistant", content: [{ type: "tool_use", id: "t1", name: "canvas_get_state", input: {} }, { type: "tool_use", id: "t2", name: "canvas_add_text_node", input: {} }] },
            { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: "{}" }] }, // t2 interrumpido
        ];
        const repaired = repairHistory("anthropic", history) as Array<{ role: string; content: unknown }>;
        expect(repaired[0].role).toBe("user");
        expect(repaired[0].content).toBe("hola");
        const last = repaired[repaired.length - 1].content as Array<{ type: string; tool_use_id: string }>;
        expect(last.map((b) => b.tool_use_id).sort()).toEqual(["t1", "t2"]);
    });
    it("chat: removes tool messages without a prior tool_call and completes tool_calls without a response", () => {
        const history = [
            { role: "tool", tool_call_id: "x", content: "{}" },
            { role: "user", content: "hola" },
            { role: "assistant", content: null, tool_calls: [{ id: "a", type: "function", function: { name: "f", arguments: "{}" } }] },
        ];
        const repaired = repairHistory("chat", history) as Array<{ role: string; tool_call_id?: string }>;
        expect(repaired[0].role).toBe("user");
        expect(repaired[repaired.length - 1]).toMatchObject({ role: "tool", tool_call_id: "a" });
    });
    it("responses: removes orphaned function_call_output and adds output to function_call without a response", () => {
        const history = [{ type: "function_call_output", call_id: "orphan", output: "{}" }, { role: "user", content: "hola" }, { type: "function_call", call_id: "c1", name: "f", arguments: "{}" }];
        const repaired = repairHistory("responses", history) as Array<{ type?: string; call_id?: string }>;
        expect(repaired.some((r) => r.call_id === "orphan")).toBe(false);
        expect(repaired[repaired.length - 1]).toMatchObject({ type: "function_call_output", call_id: "c1" });
    });
});

describe("historial Anthropic · campos extra", () => {
    it("strips the extra fields returned by the provider (signature, cache_control…) before resending the history", () => {
        const history = [
            { role: "user", content: "hola" },
            { role: "assistant", content: [{ type: "text", text: "", citations: null }, { type: "tool_use", id: "t1", name: "canvas_get_state", input: {}, signature: "abc", cache_control: { type: "ephemeral" } }] },
            { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: "{}", is_error: false, extra: 1 }] },
        ];
        const out = repairHistory("anthropic", history) as Array<{ role: string; content: unknown }>;
        expect(out).toEqual([
            { role: "user", content: "hola" },
            { role: "assistant", content: [{ type: "tool_use", id: "t1", name: "canvas_get_state", input: {} }] },
            { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: "{}" }] },
        ]);
    });
});
