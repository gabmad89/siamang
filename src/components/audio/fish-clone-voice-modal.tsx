// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Clone a voice in Fish Audio in one step: drag (or pick) audios → name → “Create voice”. The created voice becomes the selected default voice.
import { Button, Input, Modal, message } from "antd";
import { FileAudio, Mic, Upload, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { create } from "zustand";

import { FISH_AUDIO_MODELS } from "@/lib/providers/fish-audio-constants";
import { createFishVoice, fetchFishCredit, fishAudioChannel, isFishAudioModel, useFishVoiceStore } from "@/lib/providers/fish-audio";
import { encodeChannelModel, useConfigStore } from "@/stores/use-config-store";

/** Sample taken from a canvas audio node (downloaded on clone). */
export type CloneSourceNode = { id: string; title: string; url: string };

type CloneRequest = { files?: File[]; nodes?: CloneSourceNode[] };

type FishCloneStore = {
    open: boolean;
    request: CloneRequest;
    openClone: (request?: CloneRequest) => void;
    close: () => void;
};

/** Global state: the canvas toolbar (or any button) opens the dialog with files/nodes already chosen. */
export const useFishCloneStore = create<FishCloneStore>((set) => ({
    open: false,
    request: {},
    openClone: (request = {}) => set({ open: true, request }),
    close: () => set({ open: false, request: {} }),
}));

export function isAudioFile(file: File): boolean {
    return file.type.startsWith("audio/") || /\.(mp3|wav|m4a|aac|ogg|opus|flac|webm)$/i.test(file.name);
}

function titleFrom(files: File[], nodes: CloneSourceNode[]): string {
    const raw = files[0]?.name.replace(/\.[^.]+$/, "") || nodes[0]?.title || "";
    return raw.replace(/[_-]+/g, " ").trim().slice(0, 60);
}

/**
 * Clone dialog. If `onDone` is not provided, the created voice becomes the default audio voice and, if the current audio model
 * is not a Fish one, it switches to a Fish one (s2.1-pro-free if there is no balance) so the voice is usable right away.
 */
export function FishCloneVoiceModal({ open, onClose, files: initialFiles = [], nodes: initialNodes = [], onDone }: { open: boolean; onClose: () => void; files?: File[]; nodes?: CloneSourceNode[]; onDone?: (voiceId: string, title: string) => void }) {
    const { t } = useTranslation();
    const config = useConfigStore((state) => state.config);
    const updateConfig = useConfigStore((state) => state.updateConfig);
    const channel = useMemo(() => fishAudioChannel(config), [config]);
    const [files, setFiles] = useState<File[]>(initialFiles);
    const [nodes, setNodes] = useState<CloneSourceNode[]>(initialNodes);
    const [title, setTitle] = useState("");
    const [dragging, setDragging] = useState(false);
    const [busy, setBusy] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);
    const total = files.length + nodes.length;

    useEffect(() => {
        if (!open) return;
        setFiles(initialFiles.slice(0, 20));
        setNodes(initialNodes.slice(0, 20));
        setTitle(titleFrom(initialFiles, initialNodes));
        setBusy(false);
    }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

    const addFiles = (list: FileList | File[] | null) => {
        const incoming = Array.from(list || []).filter(isAudioFile);
        if (!incoming.length) return message.warning(t("fishAudio.cloneOnlyAudio"));
        setFiles((prev) => {
            const next = [...prev, ...incoming].slice(0, 20);
            if (!title.trim()) setTitle(titleFrom(next, nodes));
            return next;
        });
    };

    const run = async () => {
        if (!channel) return message.error(t("fishAudio.cloneNoProvider"));
        if (!total) return message.error(t("fishAudio.cloneSamplesRequired"));
        const name = title.trim() || titleFrom(files, nodes) || t("fishAudio.cloneDefaultTitle");
        setBusy(true);
        try {
            const nodeBlobs = await Promise.all(nodes.map(async (node) => (await fetch(node.url)).blob()));
            const voice = await createFishVoice(channel, { title: name, samples: [...files, ...nodeBlobs] });
            useFishVoiceStore.getState().markUsed(voice.id);
            if (onDone) onDone(voice.id, voice.title);
            else {
                updateConfig("audioVoice", voice.id);
                if (!isFishAudioModel(config, config.audioModel)) {
                    const fishChannel = config.channels.find((c) => c.id === channel.id);
                    // With balance (plan or API credits) → s2.1-pro; without balance → s2.1-pro-free
                    const credit = await fetchFishCredit(channel).catch(() => null);
                    const wanted = credit && credit > 0 ? "s2.1-pro" : "s2.1-pro-free";
                    const preferred = fishChannel?.models.find((m) => m.name === wanted) || fishChannel?.models.find((m) => FISH_AUDIO_MODELS.includes(m.name));
                    if (fishChannel && preferred) updateConfig("audioModel", encodeChannelModel(fishChannel.id, preferred.name));
                }
            }
            message.success(t("fishAudio.cloneDone", { title: voice.title }));
            onClose();
        } catch (error) {
            message.error(error instanceof Error ? error.message : String(error));
        } finally {
            setBusy(false);
        }
    };

    return (
        <Modal open={open} onCancel={busy ? undefined : onClose} footer={null} centered width={440} destroyOnHidden title={<span className="inline-flex items-center gap-2"><Mic className="size-4" />{t("fishAudio.clone")}</span>}>
            <div className="flex flex-col gap-3" onMouseDown={(event) => event.stopPropagation()}>
                <p className="m-0 text-xs opacity-70">{t("fishAudio.cloneHelp")}</p>
                <div
                    role="button"
                    tabIndex={0}
                    className={`grid cursor-pointer place-items-center gap-1 rounded-xl border-2 border-dashed px-4 py-6 text-center text-sm transition ${dragging ? "border-emerald-600 bg-emerald-600/10" : "border-current/25 hover:border-current/50"}`}
                    onClick={() => inputRef.current?.click()}
                    onKeyDown={(event) => (event.key === "Enter" || event.key === " " ? inputRef.current?.click() : undefined)}
                    onDragOver={(event) => {
                        event.preventDefault();
                        setDragging(true);
                    }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(event) => {
                        event.preventDefault();
                        setDragging(false);
                        addFiles(event.dataTransfer.files);
                    }}
                >
                    <Upload className="size-5 opacity-60" />
                    <span>{t("fishAudio.cloneDrop")}</span>
                    <span className="text-[11px] opacity-60">{t("fishAudio.cloneDropHint")}</span>
                    <input ref={inputRef} type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.opus,.flac" multiple className="hidden" onChange={(event) => { addFiles(event.target.files); event.target.value = ""; }} />
                </div>
                {total ? (
                    <ul className="m-0 max-h-[140px] list-none space-y-1 overflow-y-auto p-0 text-xs">
                        {nodes.map((node) => (
                            <li key={`n-${node.id}`} className="flex items-center gap-2 rounded-md border border-current/15 px-2 py-1">
                                <FileAudio className="size-3.5 shrink-0 opacity-60" />
                                <span className="min-w-0 flex-1 truncate">{node.title || t("fishAudio.cloneCanvasAudio")}<span className="ml-1 opacity-50">· {t("fishAudio.cloneFromCanvas")}</span></span>
                                <Button size="small" type="text" icon={<X className="size-3.5" />} disabled={busy} onClick={() => setNodes((prev) => prev.filter((n) => n.id !== node.id))} />
                            </li>
                        ))}
                        {files.map((file, index) => (
                            <li key={`f-${index}-${file.name}`} className="flex items-center gap-2 rounded-md border border-current/15 px-2 py-1">
                                <FileAudio className="size-3.5 shrink-0 opacity-60" />
                                <span className="min-w-0 flex-1 truncate">{file.name}<span className="ml-1 opacity-50">· {Math.max(1, Math.round(file.size / 1024))} KB</span></span>
                                <Button size="small" type="text" icon={<X className="size-3.5" />} disabled={busy} onClick={() => setFiles((prev) => prev.filter((_, i) => i !== index))} />
                            </li>
                        ))}
                    </ul>
                ) : null}
                <Input value={title} maxLength={80} placeholder={t("fishAudio.cloneTitle")} disabled={busy} onChange={(event) => setTitle(event.target.value)} onPressEnter={() => void run()} />
                <Button type="primary" block className="mt-1" loading={busy} disabled={!total || !channel} onClick={() => void run()}>
                    {busy ? t("fishAudio.cloneRunning") : t("fishAudio.cloneRun")}
                </Button>
                {!channel ? <p className="m-0 text-xs text-red-500">{t("fishAudio.cloneNoProvider")}</p> : null}
            </div>
        </Modal>
    );
}

/** Global instance of the dialog, opened from useFishCloneStore (canvas toolbar). */
export function FishCloneVoiceHost() {
    const open = useFishCloneStore((state) => state.open);
    const request = useFishCloneStore((state) => state.request);
    const close = useFishCloneStore((state) => state.close);
    return <FishCloneVoiceModal open={open} onClose={close} files={request.files} nodes={request.nodes} />;
}
