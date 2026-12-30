// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Request scripts bundled in the app for providers whose API does not follow the OpenAI format (the media gateway: asynchronous; Fish Audio: model header, reference_id, no CORS).
// They are applied automatically to the provider's models when saving the provider and when loading the app,
// and are updated when the app includes a newer version (header "// @utopia-script <type> vN").
import imageScript from "@/assets/media-gateway-image-script.js?raw";
import videoScript from "@/assets/media-gateway-video-script.js?raw";
import audioScript from "@/assets/media-gateway-audio-script.js?raw";
import fishAudioScript from "@/assets/fish-audio-script.js?raw";
import { FISH_AUDIO_MODELS, isFishAudioBaseUrl } from "@/lib/providers/fish-audio-constants";
import { guessCapability, type ChannelModel, type ModelCapability, type ModelChannel } from "@/stores/use-config-store";

export type ProviderFamily = "gateway" | "fishaudio";

type ProviderProfile = {
    /** Bundled script per capability (no entry → that model type needs no script) */
    scripts: Partial<Record<ModelCapability, string>>;
    /** Fixed capability for all the provider's models (null → inferred from the name) */
    capability: ModelCapability | null;
    /** Models added automatically if the provider is saved with none */
    defaultModels: string[];
};

const PROFILES: Record<ProviderFamily, ProviderProfile> = {
    gateway: { scripts: { image: imageScript, video: videoScript, audio: audioScript }, capability: null, defaultModels: [] },
    fishaudio: { scripts: { audio: fishAudioScript }, capability: "audio", defaultModels: FISH_AUDIO_MODELS },
};

export function scriptVersion(source: string | undefined): number {
    const match = /@utopia-script\s+\w+\s+v(\d+)/.exec(source || "");
    return match ? Number(match[1]) : 0;
}

/**
 * Base URLs that use the bundled async "media gateway" request scripts (image/video/audio tasks + polling).
 * Override with VITE_MEDIA_GATEWAY_URL_PATTERN (a case-insensitive regular expression) to match your provider's host.
 */
const GATEWAY_URL_PATTERN = new RegExp(
    import.meta.env.VITE_MEDIA_GATEWAY_URL_PATTERN || "gateway",
    "i",
);

export function providerFamily(baseUrl: string | undefined): ProviderFamily | null {
    if (GATEWAY_URL_PATTERN.test(baseUrl || "")) return "gateway";
    if (isFishAudioBaseUrl(baseUrl)) return "fishaudio";
    return null;
}

export function providerNeedsScripts(baseUrl: string | undefined): boolean {
    return providerFamily(baseUrl) !== null;
}

/** Default models of a known provider (for the editor: if the API does not list models, these are offered). */
export function providerDefaultModels(baseUrl: string | undefined): string[] {
    const family = providerFamily(baseUrl);
    return family ? PROFILES[family].defaultModels : [];
}

export function applyProviderScripts(channel: ModelChannel): ModelChannel {
    const family = providerFamily(channel.baseUrl);
    if (!family) return channel;
    const profile = PROFILES[family];
    let changed = false;
    const source: ChannelModel[] = channel.models.length ? channel.models : profile.defaultModels.map((name) => ({ name, capability: profile.capability || guessCapability(name) }));
    if (source !== channel.models) changed = true;
    const models = source.map((original) => {
        // Classification is computed by the app (the media gateway models are many and change; Fish Audio ones are all for voice); this fixes old errors.
        const capability = profile.capability || guessCapability(original.name);
        const model = capability === original.capability ? original : { ...original, capability };
        if (model !== original) changed = true;
        const wanted = profile.scripts[model.capability];
        const current = model.script?.trim() || "";
        const isUtopiaScript = /@utopia-script/.test(current) || /Media Gateway/.test(current);
        if (!wanted) {
            // text: needs no script; if it carries a Utopia one from a previous classification, it is removed
            if (current && isUtopiaScript) { changed = true; return { ...model, script: undefined }; }
            return model;
        }
        // A hand-written script (without a version header) is kept only if it is not empty; old Utopia ones are replaced.
        if (current && !isUtopiaScript) return model;
        if (scriptVersion(current) >= scriptVersion(wanted) && sameScriptType(current, wanted)) return model;
        changed = true;
        return { ...model, script: wanted };
    });
    return changed ? { ...channel, models } : channel;
}

/** A Utopia script from another provider (e.g. the media gateway's in a Fish Audio channel) is replaced even if its version is higher. */
function sameScriptType(current: string, wanted: string): boolean {
    const type = (source: string) => /@utopia-script\s+(\w+)/.exec(source)?.[1] || "";
    return type(current) === type(wanted);
}
