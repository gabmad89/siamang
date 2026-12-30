import { useEffect } from "react";
import type { ReactNode } from "react";
import { Group, Pencil, Plus, Trash2, Ungroup } from "lucide-react";
import { useTranslation } from "react-i18next";

import { canvasThemes } from "@/lib/canvas-theme";
import { useThemeStore } from "@/stores/use-theme-store";
import type { ContextMenuState } from "@/types/canvas";

// 1.9.39: “Rename”, “Group N nodes” (Ctrl+G) and “Ungroup” (Ctrl+⇧+G) in the context menu.
export function CanvasNodeContextMenu({
    menu,
    onClose,
    onDuplicate,
    onDelete,
    selectedCount = 1,
    isGroup = false,
    onGroup,
    onUngroup,
    onRename,
}: {
    menu: ContextMenuState;
    onClose: () => void;
    onDuplicate: () => void;
    onDelete: () => void;
    selectedCount?: number;
    isGroup?: boolean;
    onGroup?: () => void;
    onUngroup?: () => void;
    onRename?: () => void;
}) {
    const { t } = useTranslation();
    const theme = canvasThemes[useThemeStore((state) => state.theme)];

    useEffect(() => {
        const close = (event: PointerEvent) => {
            const target = event.target;
            if (target instanceof Element && target.closest(".ant-popover")) return;
            onClose();
        };
        window.addEventListener("pointerdown", close);
        return () => window.removeEventListener("pointerdown", close);
    }, [onClose]);

    return (
        <div
            className="fixed z-[80] min-w-44 overflow-hidden rounded-xl border py-1 shadow-2xl"
            style={{ left: menu.x, top: menu.y, background: theme.toolbar.panel, borderColor: theme.toolbar.border, color: theme.node.text }}
            onPointerDown={(event) => event.stopPropagation()}
        >
            {menu.type === "node" && onRename ? <MenuButton icon={<Pencil className="size-4" />} label={t("canvas.group.rename")} onClick={onRename} /> : null}
            {menu.type === "node" && !isGroup && selectedCount > 1 && onGroup ? <MenuButton icon={<Group className="size-4" />} label={t("canvas.group.groupSelected", { count: selectedCount })} onClick={onGroup} /> : null}
            {menu.type === "node" && isGroup && onUngroup ? <MenuButton icon={<Ungroup className="size-4" />} label={t("canvas.group.ungroup")} onClick={onUngroup} /> : null}
            {menu.type === "node" ? <MenuButton icon={<Plus className="size-4" />} label={t("canvas.controls.duplicate")} onClick={onDuplicate} /> : null}
            <MenuButton icon={<Trash2 className="size-4" />} label={t("canvas.controls.delete")} onClick={onDelete} danger />
        </div>
    );
}

function MenuButton({ icon, label, onClick, danger = false }: { icon: ReactNode; label: string; onClick?: () => void; danger?: boolean }) {
    const theme = canvasThemes[useThemeStore((state) => state.theme)];

    return (
        <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs transition-colors hover:opacity-80" style={{ color: danger ? "#f87171" : theme.node.text }} onClick={onClick}>
            {icon}
            <span>{label}</span>
        </button>
    );
}
