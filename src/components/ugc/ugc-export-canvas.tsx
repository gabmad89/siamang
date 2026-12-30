// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// “Export to canvas” (1.9.99): choose the canvas (any existing one, sorted by date and with the number of nodes, or “New canvas”
// with optional name) and what to bring: video (chosen take), frame, voice, person/scene/product and script.
// “Export” or “Export and open”. Proposes the last canvas exported to.
import { App, Button, Checkbox, Input, Popover, Select } from "antd";
import { Plus, Share } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { exportUgcToCanvas, openCanvas, type UgcExportInclude } from "@/lib/ugc-avatar/run-ugc";
import { useCanvasStore } from "@/stores/canvas/use-canvas-store";
import type { UgcJob } from "@/stores/use-ugc-avatar-store";

const NEW_CANVAS = "__new__";

type Props = {
    job: UgcJob;
    disabled?: boolean;
    block?: boolean;
};

export function UgcExportCanvas({ job, disabled, block }: Props) {
    const { t } = useTranslation();
    const { message } = App.useApp();
    const navigate = useNavigate();
    const canvases = useCanvasStore((state) => state.projects);
    const [open, setOpen] = useState(false);
    const [target, setTarget] = useState(NEW_CANVAS);
    const [newTitle, setNewTitle] = useState("");
    const [include, setInclude] = useState<UgcExportInclude>({ video: true, frame: true, voice: true, refs: false, script: false });
    const options = useMemo(
        () => [
            {
                value: NEW_CANVAS,
                label: (
                    <span className="flex items-center gap-1.5 font-medium">
                        <Plus className="size-3.5" />
                        {t("ugc.export.newCanvas")}
                    </span>
                ),
            },
            ...[...canvases]
                .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
                .map((canvas) => ({ value: canvas.id, label: `${canvas.title || t("ugc.untitled")} · ${t("ugc.export.nodes", { n: canvas.nodes?.length || 0 })}` })),
        ],
        [canvases, t],
    );
    const items: Array<keyof UgcExportInclude> = ["video", "frame", "voice", "refs", "script"];

    const runExport = (andOpen: boolean) => {
        try {
            const canvasId = exportUgcToCanvas({ canvasId: target === NEW_CANVAS ? null : target, newTitle, include });
            setOpen(false);
            const title = useCanvasStore.getState().projects.find((canvas) => canvas.id === canvasId)?.title || "";
            if (andOpen) openCanvas(navigate, canvasId);
            else
                message.success({
                    content: (
                        <span>
                            {t("ugc.export.done", { title })}{" "}
                            <button type="button" className="font-medium underline" onClick={() => openCanvas(navigate, canvasId)}>
                                {t("ugc.export.open")}
                            </button>
                        </span>
                    ),
                    duration: 6,
                });
            setTarget(canvasId);
        } catch (error) {
            message.error(error instanceof Error ? error.message : String(error));
        }
    };

    return (
        <Popover
            open={open}
            onOpenChange={(value) => {
                setOpen(value);
                if (value && job.exports?.[0] && canvases.some((canvas) => canvas.id === job.exports[0].canvasId)) setTarget(job.exports[0].canvasId);
            }}
            trigger="click"
            placement="bottomLeft"
            content={
                <div className="flex w-80 flex-col gap-3">
                    <span className="text-sm font-medium">{t("ugc.export.title")}</span>
                    <label className="flex flex-col gap-1 text-xs text-stone-500">
                        {t("ugc.export.where")}
                        <Select
                            showSearch
                            optionFilterProp="label"
                            value={target}
                            onChange={setTarget}
                            options={options}
                            filterOption={(input, option) =>
                                String(typeof option?.label === "string" ? option.label : t("ugc.export.newCanvas"))
                                    .toLowerCase()
                                    .includes(input.toLowerCase())
                            }
                        />
                    </label>
                    {target === NEW_CANVAS ? <Input value={newTitle} onChange={(event) => setNewTitle(event.target.value)} placeholder={t("ugc.export.newPlaceholder")} /> : <span className="text-[11px] text-stone-500">{t("ugc.export.appendHint")}</span>}
                    <div className="flex flex-col gap-1">
                        <span className="text-xs text-stone-500">{t("ugc.export.what")}</span>
                        {items.map((item) => (
                            <Checkbox key={item} checked={include[item]} onChange={(event) => setInclude((current) => ({ ...current, [item]: event.target.checked }))}>
                                <span className="text-sm">{t(`ugc.export.items.${item}`)}</span>
                            </Checkbox>
                        ))}
                    </div>
                    <div className="flex justify-end gap-2">
                        <Button disabled={!Object.values(include).some(Boolean)} onClick={() => runExport(false)}>
                            {t("ugc.export.export")}
                        </Button>
                        <Button type="primary" disabled={!Object.values(include).some(Boolean)} onClick={() => runExport(true)}>
                            {t("ugc.export.exportOpen")}
                        </Button>
                    </div>
                </div>
            }
        >
            <Button type="primary" block={block} icon={<Share className="size-4" />} disabled={disabled}>
                {t("ugc.export.button")}
            </Button>
        </Popover>
    );
}
