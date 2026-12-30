// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// 1.9.167 · Direct export from the Timeline (without the editor's WASM engine).
// A 2-min 1080×1920 edit made the editor run out of memory and restart halfway through the export
// (grey screen, the button went back to “Export” without saving anything). For “simple” edits—video and audio clips
// placed on tracks, with cuts, volume and opening/closing fades, which is what auto-assembly creates—
// the MP4 is composed right here with WebCodecs (mediabunny): each clip is decoded, drawn on a canvas of the
// project size and encoded as H.264 + AAC. Edits with effects, text or speed still use the editor.
import type { CanvasSink as CanvasSinkType } from "mediabunny";

type SnapshotElement = {
    id: string;
    name: string;
    type: string;
    start: number;
    end: number;
    duration: number;
    in?: number;
    volumeDb?: number;
    animated?: string[];
    speed?: number;
};
type SnapshotTrack = { id: string; layer?: string; type: string; muted?: boolean; hidden?: boolean; elements: SnapshotElement[] };
type Snapshot = { name?: string; canvas?: { width: number; height: number; fps?: number }; duration?: number; tracks: SnapshotTrack[] };
type StoredProject = { id: string; name: string; media?: Array<{ key: string; fileName: string }>; snapshot?: Snapshot; width?: number; height?: number };

const SIMPLE_ANIMATIONS = new Set(["opacity.opacity", "volume.level"]);

function openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open("siamang-timeline");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}
function getRecord<T>(db: IDBDatabase, store: string, key: string): Promise<T | undefined> {
    return new Promise((resolve, reject) => {
        const request = db.transaction(store).objectStore(store).get(key);
        request.onsuccess = () => resolve(request.result as T | undefined);
        request.onerror = () => reject(request.error);
    });
}

export async function readTimelineProject(projectId: string) {
    const db = await openDb();
    try {
        return await getRecord<StoredProject>(db, "projects", projectId);
    } finally {
        db.close();
    }
}

/** Can it be exported without the editor? Only video/audio clips at speed 1, with volume and fades as the only animations. */
export function isSimpleTimeline(project: StoredProject | undefined): boolean {
    const snapshot = project?.snapshot;
    if (!snapshot || !Array.isArray(snapshot.tracks) || !snapshot.tracks.length) return false;
    return snapshot.tracks.every((track) =>
        (track.type === "video" || track.type === "audio") &&
        track.elements.every((el) => (el.type === "video" || el.type === "audio") && (el.speed ?? 1) === 1 && (el.animated || []).every((a) => SIMPLE_ANIMATIONS.has(a))),
    );
}

export type QuickExportProgress = { stage: "audio" | "video" | "saving"; ratio: number };

export async function quickExportTimeline(projectId: string, onProgress?: (progress: QuickExportProgress) => void): Promise<{ path?: string; bytes: number }> {
    const mb = await import("mediabunny");
    const db = await openDb();
    const project = await getRecord<StoredProject>(db, "projects", projectId);
    if (!project?.snapshot) throw new Error("The Timeline project has no saved edit");
    const snapshot = project.snapshot;
    const width = Math.round((snapshot.canvas?.width || project.width || 1080) / 2) * 2;
    const height = Math.round((snapshot.canvas?.height || project.height || 1920) / 2) * 2;
    const fps = snapshot.canvas?.fps || 24;
    const allElements = snapshot.tracks.flatMap((track) => track.elements);
    const duration = snapshot.duration || Math.max(...allElements.map((el) => el.end));

    // Files for each clip (by file name, as the editor bridge saves them)
    const blobByName = new Map<string, Blob>();
    for (const item of project.media || []) {
        const record = await getRecord<{ blob?: Blob }>(db, "media", item.key);
        if (record?.blob) blobByName.set(item.fileName, record.blob);
    }
    db.close();
    const blobFor = (el: SnapshotElement) => {
        const blob = blobByName.get(el.name);
        if (!blob) throw new Error(`Missing the clip file “${el.name}” in the Timeline project`);
        return blob;
    };
    const firstStart = Math.min(...allElements.map((el) => el.start));
    const fadeIn = allElements.some((el) => el.start === firstStart && (el.animated || []).length) ? 0.6 : 0;
    const fadeOut = allElements.some((el) => Math.abs(el.end - duration) < 0.05 && (el.animated || []).length) ? 0.9 : 0;

    // ── Audio: all unmuted audio tracks mixed into a single buffer (48 kHz stereo)
    const rate = 48000;
    const offline = new OfflineAudioContext(2, Math.max(1, Math.ceil(duration * rate)), rate);
    const audioTracks = snapshot.tracks.filter((track) => track.type === "audio" && !track.muted);
    const audioEls = audioTracks.flatMap((track) => track.elements);
    for (let i = 0; i < audioEls.length; i++) {
        const el = audioEls[i];
        const input = new mb.Input({ source: new mb.BlobSource(blobFor(el)), formats: mb.ALL_FORMATS });
        try {
            const track = await input.getPrimaryAudioTrack();
            if (!track) continue;
            const sink = new mb.AudioBufferSink(track);
            const from = el.in || 0;
            const gain = offline.createGain();
            gain.gain.value = Math.pow(10, (el.volumeDb || 0) / 20);
            gain.connect(offline.destination);
            for await (const { buffer, timestamp } of sink.buffers(from, from + el.duration)) {
                const at = el.start + (timestamp - from);
                const node = offline.createBufferSource();
                node.buffer = buffer;
                node.connect(gain);
                const skip = at < el.start ? el.start - at : 0;
                const maxLen = el.end - Math.max(at, el.start);
                if (maxLen <= 0) continue;
                node.start(Math.max(at, el.start), skip, Math.min(buffer.duration - skip, maxLen));
            }
        } finally {
            input.dispose();
        }
        onProgress?.({ stage: "audio", ratio: (i + 1) / Math.max(1, audioEls.length) });
    }
    const master = offline.createGain();
    void master; // overall fades are applied to the final buffer
    const mixed = await offline.startRendering();
    if (fadeIn || fadeOut) {
        for (let c = 0; c < mixed.numberOfChannels; c++) {
            const data = mixed.getChannelData(c);
            const inN = Math.floor(fadeIn * rate);
            const outN = Math.floor(fadeOut * rate);
            for (let s = 0; s < inN && s < data.length; s++) data[s] *= s / inN;
            for (let s = 0; s < outN && s < data.length; s++) data[data.length - 1 - s] *= s / outN;
        }
    }

    // ── Video: at each instant the clip from the highest layer wins; fade to black at the start and end if there was one
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not create the export canvas");
    const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target: new mb.BufferTarget() });
    const videoSource = new mb.CanvasSource(canvas, { codec: "avc", bitrate: mb.QUALITY_HIGH });
    const audioSource = new mb.AudioBufferSource({ codec: "aac", bitrate: mb.QUALITY_HIGH });
    output.addVideoTrack(videoSource, { frameRate: fps });
    output.addAudioTrack(audioSource);
    await output.start();

    const videoTracks = snapshot.tracks.filter((track) => track.type === "video" && !track.hidden);
    const frameCount = Math.round(duration * fps);
    const activeAt = (t: number) => {
        for (let i = videoTracks.length - 1; i >= 0; i--) {
            const el = videoTracks[i].elements.find((e) => t >= e.start - 1e-6 && t < e.end - 1e-6);
            if (el) return el;
        }
        return null;
    };
    // Frames grouped by clip (in order) to decode each file only once
    let current: { el: SnapshotElement; input: InstanceType<typeof mb.Input>; frames: AsyncGenerator<Awaited<ReturnType<CanvasSinkType["getCanvas"]>>> } | null = null;
    const closeCurrent = async () => {
        if (!current) return;
        try {
            await current.frames.return(undefined);
        } catch {
            /* nada */
        }
        current.input.dispose();
        current = null;
    };
    try {
        let f = 0;
        while (f < frameCount) {
            const t = f / fps;
            const el = activeAt(t);
            if (!el) {
                ctx.fillStyle = "#000";
                ctx.fillRect(0, 0, width, height);
                await videoSource.add(t, 1 / fps);
                f++;
                continue;
            }
            // continuous run of frames from this clip
            let last = f;
            while (last + 1 < frameCount && activeAt((last + 1) / fps) === el) last++;
            const timestamps: number[] = [];
            for (let k = f; k <= last; k++) timestamps.push((el.in || 0) + (k / fps - el.start));
            await closeCurrent();
            const input = new mb.Input({ source: new mb.BlobSource(blobFor(el)), formats: mb.ALL_FORMATS });
            const track = await input.getPrimaryVideoTrack();
            if (!track) throw new Error(`The clip “${el.name}” has no video`);
            const sink = new mb.CanvasSink(track, { width, height, fit: "contain", poolSize: 2 });
            current = { el, input, frames: sink.canvasesAtTimestamps(timestamps) as never };
            let k = f;
            for await (const wrapped of current.frames) {
                const tt = k / fps;
                ctx.fillStyle = "#000";
                ctx.fillRect(0, 0, width, height);
                if (wrapped) ctx.drawImage(wrapped.canvas as CanvasImageSource, 0, 0, width, height);
                let dark = 0;
                if (fadeIn && tt < fadeIn) dark = 1 - tt / fadeIn;
                if (fadeOut && tt > duration - fadeOut) dark = Math.max(dark, (tt - (duration - fadeOut)) / fadeOut);
                if (dark > 0) {
                    ctx.fillStyle = `rgba(0,0,0,${Math.min(1, dark)})`;
                    ctx.fillRect(0, 0, width, height);
                }
                await videoSource.add(tt, 1 / fps);
                k++;
                if (k % 24 === 0) onProgress?.({ stage: "video", ratio: k / frameCount });
            }
            await closeCurrent();
            f = last + 1;
        }
        await audioSource.add(mixed);
        videoSource.close();
        audioSource.close();
        await output.finalize();
    } catch (error) {
        await closeCurrent();
        try {
            await output.cancel();
        } catch {
            /* nada */
        }
        throw error;
    }
    const buffer = (output.target as InstanceType<typeof mb.BufferTarget>).buffer;
    if (!buffer) throw new Error("The export finished with no data");
    onProgress?.({ stage: "saving", ratio: 1 });
    const safeName = (snapshot.name || project.name || "Timeline").replace(/[\\/:*?"<>|]+/g, "-").trim() || "Timeline";
    const response = await fetch("/save-export", {
        method: "POST",
        headers: { "x-folder": "Timeline", "x-file-name": encodeURIComponent(`${safeName}.mp4`), "Content-Type": "video/mp4" },
        body: new Blob([buffer], { type: "video/mp4" }),
    });
    const saved = (await response.json().catch(() => ({}))) as { path?: string; ok?: boolean; error?: string };
    if (!response.ok || saved.ok === false) throw new Error(saved.error || `Could not save the MP4 (HTTP ${response.status})`);
    return { path: saved.path, bytes: buffer.byteLength };
}
