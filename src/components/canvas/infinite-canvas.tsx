import React, { useEffect, useRef, useState } from "react";

import { canvasThemes, type CanvasBackgroundMode } from "@/lib/canvas-theme";
import { useThemeStore } from "@/stores/use-theme-store";
import type { ViewportTransform } from "@/types/canvas";

type InfiniteCanvasProps = {
    containerRef: React.RefObject<HTMLDivElement | null>;
    viewport: ViewportTransform;
    tool: "select" | "pan";
    backgroundMode?: CanvasBackgroundMode;
    onViewportChange: (viewport: ViewportTransform) => void;
    onCanvasMouseDown?: (event: React.PointerEvent<HTMLDivElement>) => void;
    onCanvasDeselect?: () => void;
    onCanvasDoubleClick?: (event: React.MouseEvent<HTMLDivElement>) => void;
    onContextMenu?: (event: React.MouseEvent) => void;
    onDrop?: (event: React.DragEvent<HTMLDivElement>) => void;
    /** Starts a two-finger touch gesture (pinch) or a long press: drags and selections must be cancelled. */
    onGestureStart?: () => void;
    children: React.ReactNode;
};

const LONG_PRESS_MS = 520;
const TAP_SLOP = 8;
const DOUBLE_TAP_MS = 320;

export function InfiniteCanvas({ containerRef, viewport, tool, backgroundMode = "lines", onViewportChange, onCanvasMouseDown, onCanvasDeselect, onCanvasDoubleClick, onContextMenu, onDrop, onGestureStart, children }: InfiniteCanvasProps) {
    const theme = canvasThemes[useThemeStore((state) => state.theme)];
    const panState = useRef({
        isPanning: false,
        startX: 0,
        startY: 0,
        initialX: 0,
        initialY: 0,
        hasMoved: false,
        startedOnBackground: false,
    });
    const scaleRef = useRef(viewport.k);
    const frameRef = useRef<number | null>(null);
    const nextViewportRef = useRef<ViewportTransform | null>(null);
    const [isSpacePressed, setIsSpacePressed] = useState(false);
    const [isControlPressed, setIsControlPressed] = useState(false);
    const [isPanning, setIsPanning] = useState(false);
    // Touch gestures: active fingers, pinch (zoom + pan with two fingers), double tap and long press
    const touchPoints = useRef(new Map<number, { x: number; y: number }>());
    const pinchRef = useRef<{ distance: number; midX: number; midY: number; viewport: ViewportTransform } | null>(null);
    const viewportRef = useRef(viewport);
    viewportRef.current = viewport;
    const longPressRef = useRef<{ timer: number; x: number; y: number; target: Element | null; pointerId: number } | null>(null);
    const lastTapRef = useRef<{ time: number; x: number; y: number }>({ time: 0, x: 0, y: 0 });
    const onGestureStartRef = useRef(onGestureStart);
    onGestureStartRef.current = onGestureStart;
    const onViewportChangeRef = useRef(onViewportChange);
    onViewportChangeRef.current = onViewportChange;
    const onCanvasDoubleClickRef = useRef(onCanvasDoubleClick);
    onCanvasDoubleClickRef.current = onCanvasDoubleClick;

    useEffect(() => {
        scaleRef.current = viewport.k;
    }, [viewport.k]);

    useEffect(
        () => () => {
            if (frameRef.current) cancelAnimationFrame(frameRef.current);
        },
        [],
    );

    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Control") setIsControlPressed(true);
            if (event.code !== "Space") return;
            const target = event.target instanceof Element ? event.target : null;
            if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement || target?.closest("[contenteditable='true']")) return;
            event.preventDefault();
            setIsSpacePressed(true);
        };

        const handleKeyUp = (event: KeyboardEvent) => {
            if (event.code === "Space") {
                const target = event.target instanceof Element ? event.target : null;
                if (!(event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement || target?.closest("[contenteditable='true']"))) event.preventDefault();
                setIsSpacePressed(false);
            }
            if (event.key === "Control") setIsControlPressed(false);
        };

        const handleBlur = () => {
            setIsSpacePressed(false);
            setIsControlPressed(false);
            panState.current.isPanning = false;
            setIsPanning(false);
            document.body.style.cursor = "";
        };

        window.addEventListener("keydown", handleKeyDown);
        window.addEventListener("keyup", handleKeyUp);
        window.addEventListener("blur", handleBlur);
        return () => {
            window.removeEventListener("keydown", handleKeyDown);
            window.removeEventListener("keyup", handleKeyUp);
            window.removeEventListener("blur", handleBlur);
        };
    }, []);

    const handleWheel = (event: React.WheelEvent<HTMLDivElement>) => {
        const target = event.target instanceof Element ? event.target : null;
        if (target?.closest("[data-canvas-no-zoom],.ant-modal,.ant-popover,.ant-dropdown,.ant-select-dropdown,.ant-picker-dropdown")) return;

        const delta = -event.deltaY;
        const factor = Math.pow(1.1, delta / 100);
        const newScale = Math.min(Math.max(viewport.k * factor, 0.05), 5);
        const rect = containerRef.current?.getBoundingClientRect();
        if (!rect) return;

        const mouseX = event.clientX - rect.left;
        const mouseY = event.clientY - rect.top;
        const worldX = (mouseX - viewport.x) / viewport.k;
        const worldY = (mouseY - viewport.y) / viewport.k;

        onViewportChange({
            x: mouseX - worldX * newScale,
            y: mouseY - worldY * newScale,
            k: newScale,
        });
    };

    const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
        const target = event.target instanceof Element ? event.target : null;
        // Events coming through a portal (mobile sheets, menus): they're not from the canvas
        if (target && !containerRef.current?.contains(target)) return;
        if (target?.closest("[data-canvas-no-zoom]")) return;
        if (target?.closest("[data-connection-create-menu]")) return;
        const isBackgroundClick = !target?.closest("[data-node-id],[data-connection-id]");
        const temporaryTool = event.ctrlKey || isSpacePressed;
        const activeTool = temporaryTool ? (tool === "select" ? "pan" : "select") : tool;
        // On touch, one finger on the background always pans the canvas (marquee selection is a mouse thing)
        const isTouch = event.pointerType === "touch";
        if (isTouch && touchPoints.current.size > 1) return; // second finger: handled by the pinch
        const shouldPan = event.button === 1 || (event.button === 0 && (activeTool === "pan" || isTouch) && isBackgroundClick);

        if (shouldPan) {
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            panState.current = {
                isPanning: true,
                startX: event.clientX,
                startY: event.clientY,
                initialX: viewport.x,
                initialY: viewport.y,
                hasMoved: false,
                startedOnBackground: isBackgroundClick,
            };
            setIsPanning(true);
            document.body.style.cursor = "grabbing";
            return;
        }

        if (event.button === 0 && isBackgroundClick) {
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            onCanvasMouseDown?.(event);
        }
    };

    const cancelLongPress = () => {
        if (longPressRef.current) window.clearTimeout(longPressRef.current.timer);
        longPressRef.current = null;
    };

    // Capture phase: counts fingers even if they touch a node (so you can pinch over images)
    const handlePointerDownCapture = (event: React.PointerEvent<HTMLDivElement>) => {
        if (event.pointerType !== "touch") return;
        const target = event.target instanceof Element ? event.target : null;
        if (target && !containerRef.current?.contains(target)) return;
        if (target?.closest("[data-canvas-no-zoom],.ant-modal,.ant-popover,.ant-dropdown")) return;
        touchPoints.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (touchPoints.current.size === 2) {
            cancelLongPress();
            const [a, b] = Array.from(touchPoints.current.values());
            pinchRef.current = { distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), midX: (a.x + b.x) / 2, midY: (a.y + b.y) / 2, viewport: viewportRef.current };
            panState.current.isPanning = false;
            setIsPanning(false);
            onGestureStartRef.current?.();
            event.stopPropagation();
            return;
        }
        if (touchPoints.current.size === 1) {
            cancelLongPress();
            // Long press = right click (context menu of the node or canvas)
            const timer = window.setTimeout(() => {
                const press = longPressRef.current;
                longPressRef.current = null;
                if (!press || touchPoints.current.size !== 1) return;
                onGestureStartRef.current?.();
                panState.current.isPanning = false;
                setIsPanning(false);
                (press.target || containerRef.current)?.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: press.x, clientY: press.y, button: 2 }));
                navigator.vibrate?.(12);
            }, LONG_PRESS_MS);
            longPressRef.current = { timer, x: event.clientX, y: event.clientY, target, pointerId: event.pointerId };
        }
    };

    const handleDoubleClick = (event: React.MouseEvent<HTMLDivElement>) => {
        const target = event.target instanceof Element ? event.target : null;
        if (target && !containerRef.current?.contains(target)) return;
        if (target?.closest("[data-canvas-no-zoom],[data-node-id],[data-connection-id]")) return;
        onCanvasDoubleClick?.(event);
    };

    useEffect(() => {
        const handlePointerMove = (event: PointerEvent) => {
            if (!panState.current.isPanning) return;

            const dx = event.clientX - panState.current.startX;
            const dy = event.clientY - panState.current.startY;
            if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
                panState.current.hasMoved = true;
            }

            nextViewportRef.current = {
                x: panState.current.initialX + dx,
                y: panState.current.initialY + dy,
                k: scaleRef.current,
            };
            if (frameRef.current) return;
            frameRef.current = requestAnimationFrame(() => {
                frameRef.current = null;
                if (nextViewportRef.current) onViewportChange(nextViewportRef.current);
            });
        };

        const handlePointerUp = () => {
            if (!panState.current.isPanning) return;

            if (!panState.current.hasMoved && panState.current.startedOnBackground) {
                onCanvasDeselect?.();
            }
            panState.current.isPanning = false;
            setIsPanning(false);
            document.body.style.cursor = "";
        };

        window.addEventListener("pointermove", handlePointerMove);
        window.addEventListener("pointerup", handlePointerUp);
        window.addEventListener("pointercancel", handlePointerUp);
        return () => {
            window.removeEventListener("pointermove", handlePointerMove);
            window.removeEventListener("pointerup", handlePointerUp);
            window.removeEventListener("pointercancel", handlePointerUp);
            document.body.style.cursor = "";
        };
    }, [onCanvasDeselect, onViewportChange]);

    useEffect(() => {
        const handleTouchMove = (event: PointerEvent) => {
            if (event.pointerType !== "touch" || !touchPoints.current.has(event.pointerId)) return;
            touchPoints.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
            const press = longPressRef.current;
            if (press && press.pointerId === event.pointerId && Math.hypot(event.clientX - press.x, event.clientY - press.y) > TAP_SLOP) cancelLongPress();
            const pinch = pinchRef.current;
            if (!pinch || touchPoints.current.size < 2) return;
            const [a, b] = Array.from(touchPoints.current.values());
            const distance = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
            const midX = (a.x + b.x) / 2;
            const midY = (a.y + b.y) / 2;
            const rect = containerRef.current?.getBoundingClientRect();
            if (!rect) return;
            const start = pinch.viewport;
            const k = Math.min(Math.max(start.k * (distance / pinch.distance), 0.05), 5);
            // the world point that was under the fingers' center stays under the fingers' center
            const worldX = (pinch.midX - rect.left - start.x) / start.k;
            const worldY = (pinch.midY - rect.top - start.y) / start.k;
            nextViewportRef.current = { x: midX - rect.left - worldX * k, y: midY - rect.top - worldY * k, k };
            if (frameRef.current) return;
            frameRef.current = requestAnimationFrame(() => {
                frameRef.current = null;
                if (nextViewportRef.current) onViewportChangeRef.current(nextViewportRef.current);
            });
        };
        const handleTouchEnd = (event: PointerEvent) => {
            if (event.pointerType !== "touch" || !touchPoints.current.has(event.pointerId)) return;
            const start = longPressRef.current;
            const point = touchPoints.current.get(event.pointerId);
            touchPoints.current.delete(event.pointerId);
            if (start && start.pointerId === event.pointerId) cancelLongPress();
            if (pinchRef.current) {
                if (touchPoints.current.size < 2) pinchRef.current = null;
                return;
            }
            // Double tap on the background = double click (menu to create a node)
            if (event.type === "pointerup" && point && start && start.pointerId === event.pointerId) {
                const onBackground = !(start.target?.closest("[data-node-id],[data-connection-id],[data-canvas-no-zoom]"));
                const now = Date.now();
                const last = lastTapRef.current;
                if (onBackground && now - last.time < DOUBLE_TAP_MS && Math.hypot(point.x - last.x, point.y - last.y) < 30) {
                    lastTapRef.current = { time: 0, x: 0, y: 0 };
                    onCanvasDoubleClickRef.current?.({ clientX: point.x, clientY: point.y, target: start.target, preventDefault() {}, stopPropagation() {} } as unknown as React.MouseEvent<HTMLDivElement>);
                } else if (onBackground) {
                    lastTapRef.current = { time: now, x: point.x, y: point.y };
                }
            }
        };
        window.addEventListener("pointermove", handleTouchMove);
        window.addEventListener("pointerup", handleTouchEnd);
        window.addEventListener("pointercancel", handleTouchEnd);
        return () => {
            window.removeEventListener("pointermove", handleTouchMove);
            window.removeEventListener("pointerup", handleTouchEnd);
            window.removeEventListener("pointercancel", handleTouchEnd);
            cancelLongPress();
        };
    }, [containerRef]);

    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;

        // Prevent canvas scrolling from moving the page while preserving native scrolling inside overlays and dialogs.
        const preventWheelScroll = (event: WheelEvent) => {
            const target = event.target instanceof Element ? event.target : null;
            if (target?.closest("[data-canvas-no-zoom],.ant-modal,.ant-popover,.ant-dropdown,.ant-select-dropdown,.ant-picker-dropdown")) return;
            event.preventDefault();
        };
        container.addEventListener("wheel", preventWheelScroll, { passive: false });
        return () => container.removeEventListener("wheel", preventWheelScroll);
    }, [containerRef]);

    const temporaryTool = isControlPressed || isSpacePressed;
    const activeTool = temporaryTool ? (tool === "select" ? "pan" : "select") : tool;
    const cursor = isPanning ? "grabbing" : activeTool === "pan" ? "grab" : undefined;

    return (
        <div
            ref={containerRef}
            data-canvas-root
            className="relative h-full w-full select-none overflow-hidden"
            style={{ background: theme.canvas.background, cursor }}
            onPointerDownCapture={handlePointerDownCapture}
            onPointerDown={handlePointerDown}
            onDoubleClick={handleDoubleClick}
            onWheel={handleWheel}
            onContextMenu={onContextMenu}
            onDragOver={(event) => event.preventDefault()}
            onDrop={onDrop}
        >
            <CanvasGrid viewport={viewport} mode={backgroundMode} />
            <div
                className="absolute origin-top-left"
                style={{
                    transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.k})`,
                }}
            >
                {children}
            </div>
        </div>
    );
}

function CanvasGrid({ viewport, mode }: { viewport: ViewportTransform; mode: CanvasBackgroundMode }) {
    const theme = canvasThemes[useThemeStore((state) => state.theme)];
    if (mode === "blank") return null;

    const gridSize = 48 * viewport.k;
    const x = viewport.x % gridSize;
    const y = viewport.y % gridSize;
    const dotSize = viewport.k < 0.12 ? 0.8 : 1.15;
    const backgroundImage =
        mode === "dots" ? `radial-gradient(circle, ${theme.canvas.dot} ${dotSize}px, transparent ${dotSize + 0.2}px)` : `linear-gradient(${theme.canvas.line} 1px, transparent 1px), linear-gradient(90deg, ${theme.canvas.line} 1px, transparent 1px)`;

    return (
        <div
            className="pointer-events-none absolute inset-0 opacity-40"
            style={{
                backgroundImage,
                backgroundSize: `${gridSize}px ${gridSize}px`,
                backgroundPosition: `${x}px ${y}px`,
            }}
        />
    );
}
