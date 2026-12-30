// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// 1.9.161 · Automatic onboarding of new Media Gateway models. When the app opens (at most every 6 h) /v1/models is read from each provider
// Media Gateway and the models the provider publishes that the channel does not have yet are added to the channel (e.g. kling-v4, gpt-image-2.6…),
// with their type (image / video / audio / text) and SIAMANG's request script. A model the user removes by hand does not come back
// (the list of models already seen is remembered).
import { applyProviderScripts, providerFamily } from "@/lib/provider-scripts";
import { findModelCapabilities } from "@/lib/models/model-capabilities";
import { fetchChannelModels } from "@/services/api/image";
import { guessCapability, modelOptionsFromChannels, useConfigStore, type ModelCapability, type ModelChannel } from "@/stores/use-config-store";

const EXCLUDE = /embedding|embed-|moderation|whisper|realtime|transcribe|search-preview/i;
const EVERY_MS = 6 * 60 * 60 * 1000;
const lastKey = (id: string) => `siamang:model-sync:last:${id}`;
const knownKey = (id: string) => `siamang:model-sync:known:${id}`;

function capabilityFor(name: string): ModelCapability {
    if (/^suno|flowmusic/i.test(name)) return "audio";
    const caps = findModelCapabilities(name);
    return caps ? caps.kind : guessCapability(name);
}

function read<T>(key: string, fallback: T): T {
    try {
        const raw = localStorage.getItem(key);
        return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
        return fallback;
    }
}
function write(key: string, value: unknown) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {
        /* no storage: retried on next launch */
    }
}

let running = false;

export async function syncProviderModels(force = false): Promise<string[]> {
    if (running) return [];
    running = true;
    const added: string[] = [];
    try {
        const { config } = useConfigStore.getState();
        let channels = config.channels;
        let changed = false;
        for (const channel of config.channels) {
            if (providerFamily(channel.baseUrl) !== "gateway" || !channel.apiKey?.trim()) continue;
            if (!force && Date.now() - read<number>(lastKey(channel.id), 0) < EVERY_MS) continue;
            let remote: string[];
            try {
                remote = await fetchChannelModels(channel);
            } catch {
                continue;
            }
            write(lastKey(channel.id), Date.now());
            const have = new Set(channel.models.map((m) => m.name));
            const known = new Set(read<string[]>(knownKey(channel.id), channel.models.map((m) => m.name)));
            // Versions the media gateway publishes under a single model (version parameter): offered as selector models
            const variants = [remote.includes("suno") ? ["suno-v6-wild", "suno-v6-mini"] : [], remote.includes("flowmusic") ? ["flowmusic-lyria-3.5"] : []].flat();
            const fresh = [...remote, ...variants].filter((name) => !have.has(name) && !known.has(name) && !EXCLUDE.test(name));
            write(knownKey(channel.id), Array.from(new Set([...known, ...remote, ...variants, ...have])));
            if (!fresh.length) continue;
            const next: ModelChannel = applyProviderScripts({ ...channel, models: [...channel.models, ...fresh.map((name) => ({ name, capability: capabilityFor(name) }))] });
            channels = channels.map((c) => (c.id === channel.id ? next : c));
            added.push(...fresh);
            changed = true;
        }
        if (changed) {
            useConfigStore.setState((state) => ({ config: { ...state.config, channels, models: modelOptionsFromChannels(channels) } }));
            console.info("[SIAMANG] new Media Gateway models added:", added.join(", "));
        }
    } finally {
        running = false;
    }
    return added;
}
