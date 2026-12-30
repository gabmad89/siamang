// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Fullscreen viewer (inside the app, without relying on the browser's native fullscreen) for images and videos:
// dark background, auto fit, wheel / double click zoom and drag on images, native controls on video, Esc to close.
// 1.9.107: the <video> native fullscreen button does nothing inside the app → it's hidden (`controlsList`
// "nofullscreen", no picture-in-picture) and the viewer offers a real “Fullscreen” of the whole viewer (also double click on
// the video). If the environment doesn't allow it (neither accepts nor rejects), the button hides itself after a second and the viewer keeps
// filling the whole window. Esc exits fullscreen and a second Esc closes.
import { Download, Maximize, Minimize, Minus, Plus, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";

type Props = {
    open: boolean;
    src?: string;
    kind: "image" | "video";
    title?: string;
    onClose: () => void;
    onDownload?: () => void;
};

const MIN_ZOOM = 1;
const MAX_ZOOM = 6;

export function MediaLightbox({ open, src, kind, title, onClose, onDownload }: Props) {
    const { t } = useTranslation();
    const [zoom, setZoom] = useState(1);
    const [offset, setOffset] = useState({ x: 0, y: 0 });
    const dragRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
    const movedRef = useRef(false);
    const rootRef = useRef<HTMLDivElement | null>(null);
    const [isFullscreen, setIsFullscreen] = useState(false);
    // becomes false if the environment doesn't allow fullscreen (the button disappears)
    const [fullscreenSupported, setFullscreenSupported] = useState(true);

    useEffect(() => {
        const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
        document.addEventListener("fullscreenchange", onChange);
        return () => document.removeEventListener("fullscreenchange", onChange);
    }, []);

    const toggleFullscreen = async () => {
        try {
            if (document.fullscreenElement) {
                await document.exitFullscreen();
                return;
            }
            const request = rootRef.current?.requestFullscreen();
            // some environments neither accept nor reject: if there's no fullscreen after a second, it's treated as unavailable
            await Promise.race([request, new Promise((resolve) => window.setTimeout(resolve, 1000))]);
            if (!document.fullscreenElement) setFullscreenSupported(false);
        } catch {
            setFullscreenSupported(false);
        }
    };

    useEffect(() => {
        if (!open) return;
        setZoom(1);
        setOffset({ x: 0, y: 0 });
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                event.stopPropagation();
                // the first Esc only exits fullscreen (the browser does that)
                if (document.fullscreenElement) return;
                onClose();
            } else if (event.key === "+" || event.key === "=") setZoom((z) => Math.min(MAX_ZOOM, z * 1.25));
            else if (event.key === "-") setZoom((z) => Math.max(MIN_ZOOM, z / 1.25));
        };
        window.addEventListener("keydown", onKey, true);
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => {
            window.removeEventListener("keydown", onKey, true);
            document.body.style.overflow = previousOverflow;
        };
    }, [open, onClose]);

    useEffect(() => {
        if (zoom <= 1) setOffset({ x: 0, y: 0 });
    }, [zoom]);

    const onWheel = useCallback(
        (event: React.WheelEvent) => {
            if (kind !== "image") return;
            setZoom((z) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z * (event.deltaY < 0 ? 1.15 : 1 / 1.15))));
        },
        [kind],
    );

    // Fingers on the image: two pinch to zoom in (mobile); one drags the zoomed image
    const pointersRef = useRef(new Map<number, { x: number; y: number }>());
    const pinchRef = useRef<{ distance: number; zoom: number } | null>(null);
    const pinchDistance = () => {
        const [a, b] = Array.from(pointersRef.current.values());
        return a && b ? Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) : 1;
    };
    const onPointerDown = (event: React.PointerEvent) => {
        if (kind !== "image") return;
        pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
        if (pointersRef.current.size === 2) {
            dragRef.current = null;
            movedRef.current = true;
            pinchRef.current = { distance: pinchDistance(), zoom };
            return;
        }
        if (zoom <= 1) return;
        dragRef.current = { x: event.clientX, y: event.clientY, ox: offset.x, oy: offset.y };
        movedRef.current = false;
    };
    const onPointerMove = (event: React.PointerEvent) => {
        if (pointersRef.current.has(event.pointerId)) pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        const pinch = pinchRef.current;
        if (pinch && pointersRef.current.size >= 2) {
            setZoom(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, pinch.zoom * (pinchDistance() / pinch.distance))));
            return;
        }
        const drag = dragRef.current;
        if (!drag) return;
        const dx = event.clientX - drag.x;
        const dy = event.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) movedRef.current = true;
        setOffset({ x: drag.ox + dx, y: drag.oy + dy });
    };
    const onPointerUp = (event?: React.PointerEvent) => {
        if (event) pointersRef.current.delete(event.pointerId);
        if (pointersRef.current.size < 2) pinchRef.current = null;
        dragRef.current = null;
    };

    if (!open || !src) return null;

    const content = (
        <div ref={rootRef} className="fixed inset-0 z-[3000] flex flex-col bg-black/92 text-white backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={title || t("canvas.lightbox.title")} onMouseDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()}>
            <div className="flex shrink-0 items-center gap-2 px-4 py-3" style={{ paddingTop: "max(12px, env(safe-area-inset-top, 0px))" }}>
                <div className="min-w-0 flex-1 truncate text-sm opacity-80">{title || ""}</div>
                {kind === "image" ? (
                    <div className="flex items-center gap-1 rounded-full bg-white/10 px-1 py-0.5 text-xs">
                        <button type="button" className="rounded-full p-1.5 hover:bg-white/15" aria-label={t("canvas.lightbox.zoomOut")} title={t("canvas.lightbox.zoomOut")} onClick={() => setZoom((z) => Math.max(MIN_ZOOM, z / 1.25))}>
                            <Minus className="size-4" />
                        </button>
                        <button type="button" className="min-w-[46px] rounded-full px-1 tabular-nums hover:bg-white/15" title={t("canvas.lightbox.reset")} onClick={() => setZoom(1)}>
                            {Math.round(zoom * 100)}%
                        </button>
                        <button type="button" className="rounded-full p-1.5 hover:bg-white/15" aria-label={t("canvas.lightbox.zoomIn")} title={t("canvas.lightbox.zoomIn")} onClick={() => setZoom((z) => Math.min(MAX_ZOOM, z * 1.25))}>
                            <Plus className="size-4" />
                        </button>
                    </div>
                ) : null}
                {onDownload ? (
                    <button type="button" className="rounded-full p-2 hover:bg-white/15" aria-label={t("common.download")} title={t("common.download")} onClick={onDownload}>
                        <Download className="size-5" />
                    </button>
                ) : null}
                {fullscreenSupported && document.fullscreenEnabled ? (
                    <button
                        type="button"
                        className="rounded-full p-2 hover:bg-white/15"
                        aria-label={t(isFullscreen ? "canvas.lightbox.exitFullscreen" : "canvas.lightbox.fullscreen")}
                        title={t(isFullscreen ? "canvas.lightbox.exitFullscreen" : "canvas.lightbox.fullscreen")}
                        onClick={() => void toggleFullscreen()}
                    >
                        {isFullscreen ? <Minimize className="size-5" /> : <Maximize className="size-5" />}
                    </button>
                ) : null}
                <button
                    type="button"
                    className="rounded-full p-2 hover:bg-white/15"
                    aria-label={t("common.close")}
                    title={`${t("common.close")} (Esc)`}
                    onClick={() => {
                        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
                        onClose();
                    }}
                >
                    <X className="size-5" />
                </button>
            </div>
            <div
                className="flex min-h-0 flex-1 items-center justify-center overflow-hidden px-4 pb-4"
                onClick={(event) => {
                    if (event.target === event.currentTarget) onClose();
                }}
                onWheel={onWheel}
            >
                {kind === "video" ? (
                    <video
                        src={src}
                        controls
                        autoPlay
                        playsInline
                        // the native fullscreen button doesn't work inside the app: the viewer's is used
                        controlsList="nofullscreen noremoteplayback"
                        disablePictureInPicture
                        onDoubleClick={() => void toggleFullscreen()}
                        className="max-h-full max-w-full rounded-lg bg-black shadow-2xl outline-none"
                        style={{ maxHeight: isFullscreen ? "calc(100vh - 64px)" : "calc(100vh - 80px)" }}
                    />
                ) : (
                    <img
                        src={src}
                        alt={title || ""}
                        draggable={false}
                        className={`max-h-full max-w-full select-none rounded-lg shadow-2xl transition-transform duration-100 ${zoom > 1 ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in"}`}
                        style={{ maxHeight: "calc(100dvh - 80px)", transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})`, touchAction: "none" }}
                        onPointerDown={onPointerDown}
                        onPointerMove={onPointerMove}
                        onPointerUp={onPointerUp}
                        onPointerCancel={onPointerUp}
                        onDoubleClick={() => setZoom((z) => (z > 1 ? 1 : 2.5))}
                        onClick={() => {
                            if (movedRef.current) movedRef.current = false;
                        }}
                    />
                )}
            </div>
        </div>
    );
    return createPortal(content, document.body);
}
