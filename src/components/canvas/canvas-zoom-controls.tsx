import type { ReactNode } from "react";
import { Compass, Focus, HelpCircle, Maximize2, Minus, Network, Plus } from "lucide-react";
import { useState } from "react";
import { Button, Modal, Tooltip } from "antd";
import { useTranslation } from "react-i18next";

import { canvasThemes } from "@/lib/canvas-theme";
import { formatShortcut, MOD_KEY } from "@/lib/platform";
import { useThemeStore } from "@/stores/use-theme-store";

type CanvasZoomControlsProps = {
    scale: number;
    onScaleChange: (scale: number) => void;
    onReset: () => void;
    onFit: () => void;
    /** Auto-arranges the canvas (hierarchy by connections) */
    onAutoArrange?: () => void;
    /** Narrow container: the zoom slider is hidden */
    compact?: boolean;
    isMiniMapOpen: boolean;
    onToggleMiniMap: () => void;
};

export function CanvasZoomControls({ scale, onScaleChange, onReset, onFit, onAutoArrange, compact = false, isMiniMapOpen, onToggleMiniMap }: CanvasZoomControlsProps) {
    const [shortcutsOpen, setShortcutsOpen] = useState(false);
    const { t } = useTranslation();
    const colorTheme = useThemeStore((state) => state.theme);
    const theme = canvasThemes[colorTheme];
    const dockStyle = { background: theme.toolbar.panel, borderColor: theme.toolbar.border, color: theme.toolbar.item, boxShadow: colorTheme === "dark" ? "0 18px 45px rgba(0,0,0,.32)" : "0 16px 40px rgba(28,25,23,.12)" };
    const activeStyle = { background: theme.toolbar.activeBg, color: theme.toolbar.activeText };

    return (
        <div className="relative shrink-0" onMouseDown={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()}>
            <div className="flex h-12 items-center gap-0.5 rounded-2xl border px-1.5 shadow-lg backdrop-blur" style={dockStyle}>
                <Tooltip placement="topLeft" title={isMiniMapOpen ? t("canvas.miniMapClose") : t("canvas.miniMapOpen")}>
                    <Button
                        type="text"
                        className="!h-8 !w-8 !min-w-8 !p-0"
                        style={isMiniMapOpen ? activeStyle : { color: theme.toolbar.item }}
                        icon={<Compass className="size-4" />}
                        onClick={onToggleMiniMap}
                        aria-label={isMiniMapOpen ? t("canvas.miniMapClose") : t("canvas.miniMapOpen")}
                    />
                </Tooltip>
                <Tooltip placement="topLeft" title={`${t("canvas.fitView")} (${formatShortcut("0")})`}>
                    <Button type="text" className="!h-8 !w-8 !min-w-8 !p-0" style={{ color: theme.toolbar.item }} icon={<Maximize2 className="size-4" />} onClick={onFit} aria-label={t("canvas.fitView")} />
                </Tooltip>
                {onAutoArrange ? (
                    <Tooltip title={`${t("canvas.autoArrange")} (${formatShortcut("⇧", "L")})`}>
                        <Button type="text" className="!h-8 !w-8 !min-w-8 !p-0" style={{ color: theme.toolbar.item }} icon={<Network className="size-4" />} onClick={onAutoArrange} aria-label={t("canvas.autoArrange")} />
                    </Tooltip>
                ) : null}
                <Tooltip title={`${t("canvas.resetView")} (${formatShortcut("1")})`}>
                    <Button type="text" className="!h-8 !w-8 !min-w-8 !p-0" style={{ color: theme.toolbar.item }} icon={<Focus className="size-4" />} onClick={onReset} aria-label={t("canvas.resetView")} />
                </Tooltip>
                <Tooltip title={t("canvas.zoomOut")}>
                    <Button type="text" className="!h-8 !w-8 !min-w-8 !p-0" style={{ color: theme.toolbar.item }} icon={<Minus className="size-4" />} onClick={() => onScaleChange(Math.max(0.05, scale / 1.2))} aria-label={t("canvas.zoomOut")} />
                </Tooltip>
                {!compact ? (
                <Tooltip title={t("canvas.zoom")}>
                    <input
                        type="range"
                        min="5"
                        max="500"
                        step="1"
                        value={Math.round(scale * 100)}
                        className="w-24"
                        style={{ accentColor: theme.node.activeStroke }}
                        onChange={(event) => onScaleChange(Number(event.target.value) / 100)}
                        aria-label={t("canvas.zoom")}
                    />
                </Tooltip>
                ) : null}
                <Tooltip title={t("canvas.zoomIn")}>
                    <Button type="text" className="!h-8 !w-8 !min-w-8 !p-0" style={{ color: theme.toolbar.item }} icon={<Plus className="size-4" />} onClick={() => onScaleChange(Math.min(5, scale * 1.2))} aria-label={t("canvas.zoomIn")} />
                </Tooltip>
                <button type="button" className="w-10 text-right text-xs tabular-nums" style={{ color: theme.node.muted }} onClick={onReset} title={t("canvas.resetView")}>
                    {Math.round(scale * 100)}%
                </button>
                <Tooltip title={t("canvas.shortcuts")}>
                    <Button type="text" className="!h-8 !w-8 !min-w-8 !p-0" style={shortcutsOpen ? activeStyle : { color: theme.toolbar.item }} icon={<HelpCircle className="size-4" />} onClick={() => setShortcutsOpen(true)} aria-label={t("canvas.shortcuts")} />
                </Tooltip>
            </div>
            <Modal title={t("canvas.shortcuts")} open={shortcutsOpen} onCancel={() => setShortcutsOpen(false)} footer={null} centered>
                <div className="space-y-3 border-t pt-4 text-sm" style={{ borderColor: theme.node.stroke }}>
                    {/* key per platform: ⌘ on Mac, Ctrl elsewhere (1.9.46) */}
                    <Shortcut label={`${MOD_KEY} / Space + ${t("canvas.shortcut.drag")}`} value={t("canvas.shortcut.toggleTool")} />
                    <Shortcut label={t("canvas.shortcut.wheel")} value={t("canvas.shortcut.zoom")} />
                    <Shortcut label={t("canvas.shortcut.drag")} value={t("canvas.shortcut.boxSelect")} />
                    <Shortcut label={`Shift / Cmd + ${t("canvas.shortcut.click")}`} value={t("canvas.shortcut.addSelection")} />
                    <Shortcut label={`${MOD_KEY} + C / V`} value={t("canvas.shortcut.copyPasteNodes")} />
                    <Shortcut label={`${MOD_KEY} + G · ⇧ G`} value={t("canvas.shortcut.group")} />
                    <Shortcut label="F2" value={t("canvas.shortcut.rename")} />
                    <Shortcut label={`${MOD_KEY} + 0`} value={t("canvas.fitView")} />
                    <Shortcut label={`${MOD_KEY} + 1`} value={t("canvas.resetView")} />
                    <Shortcut label="Delete / Backspace" value={t("canvas.shortcut.delete")} />
                </div>
            </Modal>
        </div>
    );
}

function Shortcut({ label, value }: { label: ReactNode; value: string }) {
    return (
        <div className="flex items-center justify-between gap-4">
            <span className="text-base font-medium">{label}</span>
            <span className="opacity-60">{value}</span>
        </div>
    );
}
