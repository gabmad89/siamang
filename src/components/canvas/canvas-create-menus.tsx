import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { GripVertical, ImageIcon, List, Music2, Settings2, Video, X } from "lucide-react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";

import { useIsMobile } from "@/hooks/use-media-query";

import { canvasThemes } from "@/lib/canvas-theme";
import { useThemeStore } from "@/stores/use-theme-store";
import { listNodeDefinitions, useNodeRegistryVersion } from "@/lib/canvas/node-registry";
import { CanvasNodeType, type ConnectionHandle, type Position } from "@/types/canvas";

export type PendingConnectionCreate = {
    connection: ConnectionHandle;
    position: Position;
};

type CanvasTheme = (typeof canvasThemes)[keyof typeof canvasThemes];

// Horizontal scroll needed so `rect` stays inside `bounds` with a margin.
function horizontalShift(rect: DOMRect, bounds: DOMRect, margin: number) {
    return rect.right > bounds.right - margin ? bounds.right - margin - rect.right : rect.left < bounds.left + margin ? bounds.left + margin - rect.left : 0;
}

// 1.9.136: create-node menus are clamped inside the screen (never under the dock
// or under the Director button) and close with Escape.
// 1.9.138: they can also be dragged by the header; the offset is corrected for the zoom
// of the canvas and at least 48 px always stay inside the screen.
function useDraggableMenuPosition(menuRef: RefObject<HTMLDivElement | null>, x: number, y: number, onClose: () => void) {
    const [pos, setPos] = useState({ x, y });

    useLayoutEffect(() => {
        const menu = menuRef.current;
        const root = menu?.closest("[data-canvas-root]");
        if (!menu || !root) return setPos({ x, y });
        menu.style.left = `${x}px`;
        menu.style.top = `${y}px`;
        const rect = menu.getBoundingClientRect();
        const bounds = root.getBoundingClientRect();
        // Actual menu scale (canvas zoom).
        const scale = menu.offsetWidth ? rect.width / menu.offsetWidth : 1;
        const margin = 12;
        // Floating elements (dock, Director button) that overlap the menu horizontally.
        const obstacles = Array.from(document.querySelectorAll("[data-canvas-dock], .director-fab"))
            .map((element) => element.getBoundingClientRect())
            .filter((obstacle) => obstacle.width > 0 && obstacle.right > rect.left + horizontalShift(rect, bounds, margin) && obstacle.left < rect.right + horizontalShift(rect, bounds, margin));
        const bottomLimit = Math.min(bounds.bottom, ...obstacles.map((obstacle) => obstacle.top)) - margin;
        let dx = 0;
        let dy = 0;
        if (rect.right > bounds.right - margin) dx = bounds.right - margin - rect.right;
        if (rect.left + dx < bounds.left + margin) dx = bounds.left + margin - rect.left;
        if (rect.bottom > bottomLimit) dy = bottomLimit - rect.bottom;
        // 48 px: height of the canvas header.
        if (rect.top + dy < bounds.top + 48 + margin) dy = bounds.top + 48 + margin - rect.top;
        setPos({ x: x + dx / (scale || 1), y: y + dy / (scale || 1) });
    }, [menuRef, x, y]);

    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") onClose();
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [onClose]);

    const posRef = useRef(pos);
    posRef.current = pos;

    const startDrag = (event: ReactPointerEvent<HTMLElement>) => {
        if (event.button !== 0 || (event.target as HTMLElement).closest("button")) return;
        const menu = menuRef.current;
        const root = menu?.closest("[data-canvas-root]");
        if (!menu || !root) return;
        event.preventDefault();
        event.stopPropagation();
        const handle = event.currentTarget;
        handle.setPointerCapture(event.pointerId);
        const scale = menu.offsetWidth ? menu.getBoundingClientRect().width / menu.offsetWidth : 1;
        const start = { x: event.clientX, y: event.clientY, base: posRef.current, rect: menu.getBoundingClientRect() };
        const handleMove = (moveEvent: PointerEvent) => {
            const bounds = root.getBoundingClientRect();
            const keepVisible = 48;
            const dx = Math.min(Math.max(moveEvent.clientX - start.x, bounds.left + keepVisible - start.rect.right), bounds.right - keepVisible - start.rect.left);
            const dy = Math.min(Math.max(moveEvent.clientY - start.y, bounds.top - start.rect.top), bounds.bottom - keepVisible - start.rect.top);
            setPos({ x: start.base.x + dx / (scale || 1), y: start.base.y + dy / (scale || 1) });
        };
        const handleUp = () => {
            handle.removeEventListener("pointermove", handleMove);
            handle.removeEventListener("pointerup", handleUp);
            handle.removeEventListener("pointercancel", handleUp);
        };
        handle.addEventListener("pointermove", handleMove);
        handle.addEventListener("pointerup", handleUp);
        handle.addEventListener("pointercancel", handleUp);
    };

    return { pos, startDrag };
}

// Menu header: acts as a handle to drag them (1.9.138).
function MenuDragHeader({ title, onClose, onDragStart, theme }: { title: string; onClose: () => void; onDragStart: (event: ReactPointerEvent<HTMLElement>) => void; theme: CanvasTheme }) {
    const { t } = useTranslation();
    return (
        <div
            className="mb-2 flex cursor-grab touch-none select-none items-center justify-between gap-2 rounded-lg px-1 py-0.5 active:cursor-grabbing"
            onPointerDown={onDragStart}
            title={t("canvas.createMenu.dragHint")}
            data-menu-drag-handle
        >
            <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium" style={{ color: theme.node.muted }}>
                <GripVertical className="size-4 shrink-0 opacity-60" aria-hidden />
                <span className="truncate">{title}</span>
            </span>
            <button
                type="button"
                className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-lg opacity-55 transition hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
                onClick={onClose}
                aria-label={t("canvas.createMenu.close")}
            >
                <X className="size-4" />
            </button>
        </div>
    );
}

// Mobile: create-node menus appear as a bottom sheet at actual size (they don't scale with canvas zoom)
function MobileMenuSheet({ menuRef, theme, title, onClose, children, connection }: { menuRef: RefObject<HTMLDivElement | null>; theme: CanvasTheme; title: string; onClose: () => void; children: React.ReactNode; connection?: boolean }) {
    const { t } = useTranslation();
    return createPortal(
        <div className="fixed inset-0 z-[130] flex items-end" onPointerDown={(event) => event.stopPropagation()}>
            <button type="button" className="absolute inset-0 bg-black/40" aria-label={t("canvas.createMenu.close")} onClick={onClose} />
            <div
                ref={menuRef}
                className="relative max-h-[75dvh] w-full overflow-y-auto rounded-t-3xl border-t p-3 shadow-2xl"
                style={{ paddingBottom: "calc(16px + env(safe-area-inset-bottom, 0px))", background: theme.node.panel, borderColor: theme.node.stroke, color: theme.node.text }}
                {...(connection ? { "data-connection-create-menu": true } : { "data-canvas-no-zoom": true })}
            >
                <div className="mx-auto mb-2 h-1 w-10 rounded-full opacity-30" style={{ background: theme.node.text }} />
                <div className="mb-1 flex items-center justify-between px-1">
                    <span className="text-sm font-medium" style={{ color: theme.node.muted }}>
                        {title}
                    </span>
                    <button type="button" className="grid size-9 place-items-center rounded-full opacity-60" onClick={onClose} aria-label={t("canvas.createMenu.close")}>
                        <X className="size-5" />
                    </button>
                </div>
                {children}
            </div>
        </div>,
        document.body,
    );
}

export function ConnectionCreateMenu({
    pending,
    onCreate,
    onClose,
}: {
    pending: PendingConnectionCreate;
    onCreate: (type: CanvasNodeType.Image | CanvasNodeType.Text | CanvasNodeType.Config | CanvasNodeType.Video | CanvasNodeType.Audio) => void;
    onClose: () => void;
}) {
    const theme = canvasThemes[useThemeStore((state) => state.theme)];
    const { t } = useTranslation();
    const menuRef = useRef<HTMLDivElement>(null);
    const { pos, startDrag } = useDraggableMenuPosition(menuRef, pending.position.x, pending.position.y, onClose);
    const isMobile = useIsMobile();
    if (isMobile) {
        return (
            <MobileMenuSheet menuRef={menuRef} theme={theme} title={t("canvas.createMenu.fromNode")} onClose={onClose} connection>
                <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1">
                    <ConnectionCreateOption theme={theme} icon={<List className="size-5" />} title={t("canvas.createMenu.text")} description={t("canvas.createMenu.textDescription")} onClick={() => onCreate(CanvasNodeType.Text)} />
                    <ConnectionCreateOption theme={theme} icon={<ImageIcon className="size-5" />} title={t("canvas.createMenu.image")} onClick={() => onCreate(CanvasNodeType.Image)} />
                    <ConnectionCreateOption theme={theme} icon={<Video className="size-5" />} title={t("canvas.createMenu.video")} onClick={() => onCreate(CanvasNodeType.Video)} />
                    <ConnectionCreateOption theme={theme} icon={<Music2 className="size-5" />} title={t("canvas.createMenu.audio")} onClick={() => onCreate(CanvasNodeType.Audio)} />
                    <ConnectionCreateOption theme={theme} icon={<Settings2 className="size-5" />} title={t("canvas.createMenu.config")} description={t("canvas.createMenu.configDescription")} onClick={() => onCreate(CanvasNodeType.Config)} />
                </div>
            </MobileMenuSheet>
        );
    }
    return (
        <div
            ref={menuRef}
            className="absolute z-[120] max-h-[70vh] w-[300px] overflow-y-auto overflow-x-hidden rounded-[18px] border p-3 shadow-2xl backdrop-blur thin-scrollbar"
            data-connection-create-menu
            style={{ left: pos.x, top: pos.y, background: theme.node.panel, borderColor: theme.node.stroke, color: theme.node.text }}
            onMouseDown={(event) => event.stopPropagation()}
            onPointerDown={(event) => event.stopPropagation()}
        >
            <MenuDragHeader title={t("canvas.createMenu.fromNode")} onClose={onClose} onDragStart={startDrag} theme={theme} />
            {/* 1.9.137: minmax(0,1fr) so options don't take the full text width (no horizontal scroll). */}
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1">
                <ConnectionCreateOption theme={theme} icon={<List className="size-5" />} title={t("canvas.createMenu.text")} description={t("canvas.createMenu.textDescription")} onClick={() => onCreate(CanvasNodeType.Text)} />
                <ConnectionCreateOption theme={theme} icon={<ImageIcon className="size-5" />} title={t("canvas.createMenu.image")} onClick={() => onCreate(CanvasNodeType.Image)} />
                <ConnectionCreateOption theme={theme} icon={<Video className="size-5" />} title={t("canvas.createMenu.video")} onClick={() => onCreate(CanvasNodeType.Video)} />
                <ConnectionCreateOption theme={theme} icon={<Music2 className="size-5" />} title={t("canvas.createMenu.audio")} onClick={() => onCreate(CanvasNodeType.Audio)} />
                <ConnectionCreateOption theme={theme} icon={<Settings2 className="size-5" />} title={t("canvas.createMenu.config")} description={t("canvas.createMenu.configDescription")} onClick={() => onCreate(CanvasNodeType.Config)} />
            </div>
        </div>
    );
}

export function ConnectionCreateOption({ theme, icon, title, description, onClick }: { theme: CanvasTheme; icon: React.ReactNode; title: string; description?: string; onClick?: () => void }) {
    return (
        <button
            type="button"
            className="flex min-h-16 w-full min-w-0 cursor-pointer items-center gap-3 rounded-2xl px-3 py-2 text-left transition"
            style={{ color: theme.node.text }}
            onClick={onClick}
            onMouseEnter={(event) => (event.currentTarget.style.background = theme.node.fill)}
            onMouseLeave={(event) => (event.currentTarget.style.background = "transparent")}
        >
            <span className="grid size-11 shrink-0 place-items-center rounded-xl" style={{ background: theme.node.fill, color: theme.node.muted }}>
                {icon}
            </span>
            <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 text-base font-semibold leading-5">{title}</span>
                {/* 1.9.137: description on up to 2 lines instead of truncating it. */}
                {description ? (
                    <span className="mt-0.5 line-clamp-2 block text-[13px] leading-[18px]" style={{ color: theme.node.muted }}>
                        {description}
                    </span>
                ) : null}
            </span>
        </button>
    );
}

export function NodeCreateMenu({ position, onCreate, onClose }: { position: Position; onCreate: (type: string) => void; onClose: () => void }) {
    const theme = canvasThemes[useThemeStore((state) => state.theme)];
    const { t } = useTranslation();
    useNodeRegistryVersion();
    const menuRef = useRef<HTMLDivElement>(null);
    const definitions = listNodeDefinitions().filter((def) => def.showInCreateMenu !== false);
    const { pos, startDrag } = useDraggableMenuPosition(menuRef, position.x, position.y, onClose);
    // Close automatically when clicking outside the menu.
    useEffect(() => {
        const handlePointerDown = (event: PointerEvent) => {
            if (menuRef.current && !menuRef.current.contains(event.target as Node)) onClose();
        };
        document.addEventListener("pointerdown", handlePointerDown, true);
        return () => document.removeEventListener("pointerdown", handlePointerDown, true);
    }, [onClose]);
    const isMobile = useIsMobile();
    if (isMobile) {
        return (
            <MobileMenuSheet menuRef={menuRef} theme={theme} title={t("canvas.createMenu.select")} onClose={onClose}>
                <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1">
                    {definitions.map((def) => (
                        <ConnectionCreateOption key={def.type} theme={theme} icon={def.icon} title={def.title} description={def.description} onClick={() => onCreate(def.type)} />
                    ))}
                </div>
            </MobileMenuSheet>
        );
    }
    return (
        <div
            ref={menuRef}
            className="absolute z-[120] max-h-[70vh] w-[300px] overflow-y-auto overflow-x-hidden rounded-[18px] border p-3 shadow-2xl backdrop-blur thin-scrollbar"
            data-canvas-no-zoom
            style={{ left: pos.x, top: pos.y, background: theme.node.panel, borderColor: theme.node.stroke, color: theme.node.text }}
            onPointerDown={(event) => event.stopPropagation()}
        >
            <MenuDragHeader title={t("canvas.createMenu.select")} onClose={onClose} onDragStart={startDrag} theme={theme} />
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1">
                {definitions.map((def) => (
                    <ConnectionCreateOption key={def.type} theme={theme} icon={def.icon} title={def.title} description={def.description} onClick={() => onCreate(def.type)} />
                ))}
            </div>
        </div>
    );
}
