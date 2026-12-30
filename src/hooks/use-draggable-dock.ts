// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
import { useCallback, useEffect, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";

type Offset = { x: number; y: number };

function read(key: string): Offset {
    try {
        const raw = localStorage.getItem(key);
        if (!raw) return { x: 0, y: 0 };
        const parsed = JSON.parse(raw) as Offset;
        return { x: Number(parsed.x) || 0, y: Number(parsed.y) || 0 };
    } catch {
        return { x: 0, y: 0 };
    }
}

/** Floating bars draggable by their handle: offset from their default position, remembered per key. */
export function useDraggableDock(key: string) {
    const [offset, setOffset] = useState<Offset>(() => read(key));
    const [dragging, setDragging] = useState(false);

    useEffect(() => {
        try {
            if (offset.x || offset.y) localStorage.setItem(key, JSON.stringify(offset));
            else localStorage.removeItem(key);
        } catch {
            /* no storage */
        }
    }, [key, offset]);

    const onPointerDown = useCallback(
        (event: ReactPointerEvent<HTMLElement>) => {
            if (event.button !== 0) return;
            event.preventDefault();
            event.stopPropagation();
            const startX = event.clientX;
            const startY = event.clientY;
            const start = offset;
            setDragging(true);
            const onMove = (move: PointerEvent) => setOffset({ x: Math.round(start.x + move.clientX - startX), y: Math.round(start.y + move.clientY - startY) });
            const onUp = () => {
                setDragging(false);
                window.removeEventListener("pointermove", onMove);
                window.removeEventListener("pointerup", onUp);
            };
            window.addEventListener("pointermove", onMove);
            window.addEventListener("pointerup", onUp);
        },
        [offset],
    );

    const reset = useCallback(() => setOffset({ x: 0, y: 0 }), []);
    const style: CSSProperties = offset.x || offset.y ? { transform: `translate(${offset.x}px, ${offset.y}px)` } : {};
    return { style, dragging, moved: Boolean(offset.x || offset.y), handleProps: { onPointerDown, onDoubleClick: reset }, reset };
}
