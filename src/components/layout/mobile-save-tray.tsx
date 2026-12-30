// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Web version: “Files ready” tray. On iPhone the Share sheet (Save Video / Save to Files) can only be
// opened right after a tap; when an export finishes on its own, the file waits here for the user to tap “Save”.
import { Download, FileCheck2, X } from "lucide-react";
import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";

import { dismissPendingFile, downloadBlob, getPendingFiles, shareFile, subscribePendingFiles, type PendingFile } from "@/lib/runtime/deliver-file";

let snapshot: PendingFile[] = getPendingFiles();
const subscribe = (listener: () => void) =>
    subscribePendingFiles(() => {
        snapshot = getPendingFiles();
        listener();
    });

export function MobileSaveTray() {
    const { t } = useTranslation();
    const files = useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
    if (!files.length) return null;

    const save = async (file: PendingFile) => {
        const result = await shareFile(file.blob, file.name);
        if (result === "unsupported" || result === "blocked") downloadBlob(file.blob, file.name);
        if (result !== "cancelled") dismissPendingFile(file.id);
    };

    return (
        <div className="safe-bottom pointer-events-none fixed inset-x-0 bottom-0 z-[1200] flex justify-center px-3 pb-3" role="status" aria-live="polite">
            <div className="pointer-events-auto w-full max-w-md space-y-2 rounded-2xl border border-stone-200 bg-background/95 p-3 shadow-2xl backdrop-blur dark:border-stone-800">
                <p className="text-xs text-stone-500">{t("mobile.tray.hint")}</p>
                {files.map((file) => (
                    <div key={file.id} className="flex items-center gap-2">
                        <FileCheck2 className="size-5 shrink-0 text-[var(--brand)]" aria-hidden />
                        <span className="min-w-0 flex-1 truncate text-sm font-medium" title={file.name}>
                            {file.name}
                        </span>
                        <button
                            type="button"
                            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-[var(--brand)] px-4 text-sm font-semibold text-[color:var(--brand-foreground)]"
                            onClick={() => void save(file)}
                        >
                            <Download className="size-4" aria-hidden />
                            {t("mobile.tray.save")}
                        </button>
                        <button type="button" className="grid size-9 shrink-0 place-items-center rounded-full opacity-60" aria-label={t("mobile.tray.dismiss")} onClick={() => dismissPendingFile(file.id)}>
                            <X className="size-4" />
                        </button>
                    </div>
                ))}
            </div>
        </div>
    );
}
