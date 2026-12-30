// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Generation stats (1.9.37): actual durations per model (to estimate how long the next one will take) and credits spent
// per canvas (generations) + tokens/cost of the Director calls per project.
import { create } from "zustand";
import { persist } from "zustand/middleware";

import { typicalGenerationSeconds } from "@/lib/models/pricing";

export type GenerationKind = "image" | "video" | "audio" | "text";
export type DurationSample = { ms: number; at: number };
export type SpendStats = { credits: number; count: number; llmCredits: number; llmCalls: number; inputTokens: number; outputTokens: number };

/** Key by type and model without channel: “video::kling-v3”. */
const durationKey = (kind: string, model: string | undefined) => `${kind}::${(model || "").replace(/^[^:]*::/, "")}`;
const emptySpend = (): SpendStats => ({ credits: 0, count: 0, llmCredits: 0, llmCalls: 0, inputTokens: 0, outputTokens: 0 });

type GenerationStatsStore = {
    /** Last 12 durations per model */
    durations: Record<string, DurationSample[]>;
    /** Spend per canvas / project */
    spent: Record<string, SpendStats>;
    recordDuration: (kind: GenerationKind, model: string | undefined, ms: number) => void;
    recordSpend: (scopeId: string, credits: number) => void;
    recordLlm: (scopeId: string, credits: number | undefined, inputTokens: number, outputTokens: number) => void;
    resetSpent: (scopeId: string) => void;
};

export const useGenerationStatsStore = create<GenerationStatsStore>()(
    persist(
        (set) => ({
            durations: {},
            spent: {},
            recordDuration: (kind, model, ms) =>
                set((state) => {
                    // Less than half a second = not a real generation (immediate error, cache…)
                    if (!Number.isFinite(ms) || ms < 500) return state;
                    const key = durationKey(kind, model);
                    const samples = [...(state.durations[key] || []), { ms: Math.round(ms), at: Date.now() }].slice(-12);
                    return { durations: { ...state.durations, [key]: samples } };
                }),
            recordSpend: (scopeId, credits) =>
                set((state) => {
                    if (!scopeId || !Number.isFinite(credits)) return state;
                    const current = state.spent[scopeId] || emptySpend();
                    return { spent: { ...state.spent, [scopeId]: { ...current, credits: current.credits + credits, count: current.count + 1 } } };
                }),
            recordLlm: (scopeId, credits, inputTokens, outputTokens) =>
                set((state) => {
                    if (!scopeId) return state;
                    const current = state.spent[scopeId] || emptySpend();
                    return {
                        spent: {
                            ...state.spent,
                            [scopeId]: {
                                ...current,
                                llmCredits: current.llmCredits + (credits || 0),
                                llmCalls: current.llmCalls + 1,
                                inputTokens: current.inputTokens + inputTokens,
                                outputTokens: current.outputTokens + outputTokens,
                            },
                        },
                    };
                }),
            resetSpent: (scopeId) => set((state) => ({ spent: { ...state.spent, [scopeId]: emptySpend() } })),
        }),
        { name: "utopia:generation_stats", version: 1 },
    ),
);

/**
 * Expected time [min, max] in seconds. With 3 or more measured samples: percentile 25 – percentile 90 (at least 5 s of margin);
 * otherwise, the reference range for the family (`measured: false`).
 */
export function estimateGenerationTime(kind: GenerationKind, model: string | undefined, tier?: string): { range: [number, number]; measured: boolean } {
    const samples = useGenerationStatsStore.getState().durations[durationKey(kind, model)] || [];
    if (samples.length >= 3) {
        const sorted = samples.map((sample) => sample.ms / 1000).sort((a, b) => a - b);
        const percentile = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
        return { range: [Math.round(percentile(0.25)), Math.round(Math.max(percentile(0.9), percentile(0.25) + 5))], measured: true };
    }
    return { range: typicalGenerationSeconds(kind, model, tier), measured: false };
}
