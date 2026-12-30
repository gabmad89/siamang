// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Voice and audio track of generated clips.
// 1.9.73: SkyReels returned a silent mp4 and the reference voice was mixed into the clip; since native lip sync
// (1.9.82) that automatic mixing is no longer done. What remains:
// - “No audio” (1.9.78): the clip is delivered WITHOUT a sound track with any model (the one it brings is removed) and the
//   offset of the connected voice is measured for the Timeline (`voiceOffsetSeconds`).
// - Knowing whether a clip has audio (Motion puts the original sound back if the result arrives silent).
import { estimateLipOffset, LIP_OFFSET_VERSION } from "@/lib/media/lip-offset";
import { stripAudioTrack } from "@/lib/media/trim-video";
import { nodeContentToBlob } from "@/lib/timeline-inbox";
import type { VideoGenerationResult } from "@/services/api/video";
import type { ReferenceAudio } from "@/types/media";

async function loadMediabunny() {
    return import("mediabunny");
}

/** Does the video have an audio track? If it can't be read, it's assumed to have one (left untouched). */
export async function hasAudioTrack(blob: Blob): Promise<boolean> {
    const mb = await loadMediabunny();
    const input = new mb.Input({ source: new mb.BlobSource(blob), formats: mb.ALL_FORMATS });
    try {
        return !!(await input.getPrimaryAudioTrack());
    } catch {
        return true;
    } finally {
        input.dispose();
    }
}

export type VoiceMuxedResult = VideoGenerationResult & {
    audioStripped?: boolean;
    voiceMuxedFrom?: string;
    voiceOffsetSeconds?: number;
    voiceOffsetVersion?: number;
};

/** “No audio”: removes the model's track and measures the offset of the first connected voice. Without `silent`, the result doesn't change. */
export async function withSilentVideo(result: VoiceMuxedResult, audios: ReferenceAudio[], silent: boolean): Promise<VoiceMuxedResult> {
    if (!silent) return result;
    if (!result.blob) return result;
    const { blob, stripped } = await stripAudioTrack(result.blob);
    if (stripped) console.info("[Utopia] video delivered without audio (model track removed)");
    let offset: number | undefined;
    if (audios[0]) {
        try {
            const voice = await nodeContentToBlob(audios[0].url, audios[0].type || "audio/mpeg");
            offset = (await estimateLipOffset(blob, voice)).offsetSeconds;
        } catch {
            offset = undefined;
        }
    }
    return { ...result, blob, audioStripped: true, voiceOffsetSeconds: offset, voiceOffsetVersion: offset === undefined ? undefined : LIP_OFFSET_VERSION };
}
