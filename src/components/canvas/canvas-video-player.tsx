// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Video player for nodes with custom controls (the browser's native ones don't work well inside the
// transformed canvas): play/pause, mute, progress bar and an "expand" button that opens the Utopia viewer.
// 1.9.107: shows the first frame as cover (seeks to 0.05 s; without native controls it showed black).
// 1.9.122: if the decoder fails (MEDIA_ERR_DECODE / SRC_NOT_SUPPORTED) it shows the reason with a “Reload” button
// instead of staying black (1.9.136: opaque notice without the play button on top; 1.9.137: inline color).
import { Maximize2, Pause, Play, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

type Props = {
    src: string;
    className?: string;
    onExpand?: () => void;
};

function formatTime(seconds: number) {
    if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${String(s).padStart(2, "0")}`;
}

export function CanvasVideoPlayer({ src, className = "", onExpand }: Props) {
    const { t } = useTranslation();
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const [playing, setPlaying] = useState(false);
    const [muted, setMuted] = useState(false);
    const [time, setTime] = useState(0);
    const [duration, setDuration] = useState(0);
    const [hover, setHover] = useState(false);
    const [decodeError, setDecodeError] = useState(false);

    useEffect(() => {
        const video = videoRef.current;
        if (!video) return;
        const onPlay = () => setPlaying(true);
        const onPause = () => setPlaying(false);
        const onTime = () => setTime(video.currentTime);
        const onMeta = () => {
            setDuration(video.duration || 0);
            // cover: without native controls the first frame isn't painted until a position is sought
            if (video.paused && video.currentTime === 0) video.currentTime = 0.05;
        };
        const onVolume = () => setMuted(video.muted);
        const onError = () => {
            const code = video.error?.code;
            // 3 = MEDIA_ERR_DECODE, 4 = MEDIA_ERR_SRC_NOT_SUPPORTED
            if (code === 3 || code === 4) setDecodeError(true);
        };
        setDecodeError(false);
        video.addEventListener("error", onError);
        video.addEventListener("play", onPlay);
        video.addEventListener("pause", onPause);
        video.addEventListener("ended", onPause);
        video.addEventListener("timeupdate", onTime);
        video.addEventListener("loadedmetadata", onMeta);
        video.addEventListener("durationchange", onMeta);
        video.addEventListener("volumechange", onVolume);
        return () => {
            video.removeEventListener("play", onPlay);
            video.removeEventListener("pause", onPause);
            video.removeEventListener("ended", onPause);
            video.removeEventListener("timeupdate", onTime);
            video.removeEventListener("loadedmetadata", onMeta);
            video.removeEventListener("durationchange", onMeta);
            video.removeEventListener("volumechange", onVolume);
            video.removeEventListener("error", onError);
        };
    }, [src]);

    const stop = (event: React.SyntheticEvent) => {
        event.stopPropagation();
    };
    const toggle = () => {
        const video = videoRef.current;
        if (!video) return;
        if (video.paused) void video.play().catch(() => undefined);
        else video.pause();
    };
    const seek = (event: React.ChangeEvent<HTMLInputElement>) => {
        const video = videoRef.current;
        if (!video || !duration) return;
        video.currentTime = (Number(event.target.value) / 1000) * duration;
    };
    const progress = duration ? Math.min(1000, Math.round((time / duration) * 1000)) : 0;
    const visible = hover || !playing;

    return (
        <div className={`group/video relative h-full w-full overflow-hidden rounded-[18px] bg-black ${className}`} data-canvas-no-zoom onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
            <video ref={videoRef} src={src} playsInline preload="metadata" className="h-full w-full object-contain" onClick={(event) => { stop(event); toggle(); }} onDoubleClick={(event) => { stop(event); onExpand?.(); }} />
            {decodeError ? (
                <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/85 p-4 text-center text-xs leading-snug text-white" role="alert" onMouseDown={stop} onPointerDown={stop}>
                    <div className="flex flex-col items-center gap-2">
                        <span>{t("canvas.video.decodeError")}</span>
                        {/* inline color: a global rule overrode text-black and the button was white on white */}
                        <button
                            type="button"
                            className="rounded-full px-4 py-1.5 text-xs font-semibold shadow hover:opacity-90"
                            style={{ background: "#ffffff", color: "#1c1917" }}
                            onClick={(event) => {
                                stop(event);
                                window.location.reload();
                            }}
                        >
                            {t("canvas.video.reloadApp")}
                        </button>
                    </div>
                </div>
            ) : null}
            {/* Central play button: only on hover and while paused (doesn't cover the frame on the canvas) */}
            {!playing && hover && !decodeError ? (
                <button type="button" className="absolute left-1/2 top-1/2 flex size-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white shadow-lg backdrop-blur-sm transition hover:bg-black/65" aria-label={t("canvas.video.play")} onMouseDown={stop} onPointerDown={stop} onDoubleClick={stop} onClick={(event) => { stop(event); toggle(); }}>
                    <Play className="ml-0.5 size-5" />
                </button>
            ) : null}
            <div className={`absolute inset-x-0 bottom-0 flex flex-col gap-1 bg-gradient-to-t from-black/75 to-transparent px-2.5 pb-2 pt-6 text-white transition-opacity ${visible ? "opacity-100" : "opacity-0"}`} onMouseDown={stop} onPointerDown={stop} onDoubleClick={stop} onClick={stop}>
                <div className="flex items-center gap-1">
                    <button type="button" className="flex size-7 items-center justify-center rounded-full hover:bg-white/20" aria-label={playing ? t("canvas.video.pause") : t("canvas.video.play")} title={playing ? t("canvas.video.pause") : t("canvas.video.play")} onClick={toggle}>
                        {playing ? <Pause className="size-4" /> : <Play className="ml-0.5 size-4" />}
                    </button>
                    <span className="ml-1 text-[11px] tabular-nums opacity-90">
                        {formatTime(time)} / {formatTime(duration)}
                    </span>
                    <span className="flex-1" />
                    <button type="button" className="flex size-7 items-center justify-center rounded-full hover:bg-white/20" aria-label={muted ? t("canvas.video.unmute") : t("canvas.video.mute")} title={muted ? t("canvas.video.unmute") : t("canvas.video.mute")} onClick={() => { const v = videoRef.current; if (v) v.muted = !v.muted; }}>
                        {muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
                    </button>
                    {onExpand ? (
                        <button type="button" className="flex size-7 items-center justify-center rounded-full hover:bg-white/20" aria-label={t("canvas.node.expand")} title={t("canvas.node.expand")} onClick={onExpand}>
                            <Maximize2 className="size-4" />
                        </button>
                    ) : null}
                </div>
                <input type="range" min={0} max={1000} value={progress} onChange={seek} aria-label={t("canvas.video.seek")} className="utopia-video-range h-1 w-full cursor-pointer" style={{ background: `linear-gradient(to right, #fff ${progress / 10}%, rgba(255,255,255,.3) ${progress / 10}%)` }} />
            </div>
        </div>
    );
}
