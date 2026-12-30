// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Settings → Updates: applies a web-x.y.z.tgz package through the local server (/apply-update),
// without running installers (avoids Windows/macOS security warnings on every release).
import { Alert, Button, Spin } from "antd";
import { Download, RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

type AppInfo = { version: string; date?: string; source: "bundled" | "updated" | "local"; bundledVersion?: string; platform?: string; canUpdate: boolean };

export function ConfigUpdates({ active }: { active: boolean }) {
    const { t } = useTranslation();
    const [info, setInfo] = useState<AppInfo | null | undefined>(undefined);
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
    // "old-server": the running local server responds with HTML (version before 1.8.2) → it must be restarted, not reinstalled
    const [serverState, setServerState] = useState<"ok" | "old-server" | "none">("ok");
    const fileRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (!active) return;
        let cancelled = false;
        fetch("/app-info", { cache: "no-store" })
            .then(async (response) => {
                if (!response.ok) return { data: null, state: "none" as const };
                const text = await response.text();
                if (/^\s*</.test(text)) return { data: null, state: "old-server" as const };
                try {
                    return { data: JSON.parse(text), state: "ok" as const };
                } catch {
                    return { data: null, state: "none" as const };
                }
            })
            .then(({ data, state }) => {
                if (cancelled) return;
                setServerState(state);
                setInfo(data && typeof data.version === "string" ? data : null);
            })
            .catch(() => !cancelled && setInfo(null));
        return () => {
            cancelled = true;
        };
    }, [active, result]);

    const apply = async (file: File) => {
        setBusy(true);
        setResult(null);
        try {
            const response = await fetch("/apply-update", { method: "POST", body: file, headers: { "Content-Type": "application/gzip" } });
            const data = (await response.json().catch(() => ({}))) as { ok?: boolean; version?: string; error?: string };
            if (!response.ok || !data.ok) throw new Error(data.error || `HTTP ${response.status}`);
            setResult({ ok: true, message: t("config.updates.done", { version: data.version || "" }) });
        } catch (error) {
            setResult({ ok: false, message: `${t("config.updates.failed")}: ${error instanceof Error ? error.message : String(error)}` });
        } finally {
            setBusy(false);
            if (fileRef.current) fileRef.current.value = "";
        }
    };

    const sourceLabel = info?.source === "updated" ? t("config.updates.updated") : info?.source === "local" ? t("config.updates.local") : t("config.updates.installed");

    return (
        <section className="canvas-card rounded-xl border p-4">
            <h3 className="text-sm font-semibold">{t("config.updates.title")}</h3>
            <p className="mb-3 mt-0.5 text-xs text-stone-500">{t("config.updates.desc")}</p>
            {info === undefined ? (
                <Spin size="small" />
            ) : serverState === "old-server" ? (
                <Alert type="warning" showIcon message={t("config.updates.oldServer")} description={t("config.updates.oldServerHint")} />
            ) : info === null || !info.canUpdate ? (
                <Alert type="info" showIcon message={t("config.updates.unavailable")} />
            ) : (
                <div className="space-y-3">
                    <div className="text-sm">
                        <span className="text-stone-500">{t("config.updates.current")}: </span>
                        <span className="font-medium">{info.version || "—"}</span>
                        <span className="text-stone-500"> · {sourceLabel}</span>
                        {info.date ? <span className="text-stone-500"> · {info.date}</span> : null}
                    </div>
                    <input ref={fileRef} type="file" accept=".tgz,.tar.gz,application/gzip,application/x-gzip" className="hidden" onChange={(event) => event.target.files?.[0] && apply(event.target.files[0])} />
                    <div className="flex flex-wrap items-center gap-2">
                        <Button type="primary" icon={<Download className="size-4" />} loading={busy} onClick={() => fileRef.current?.click()}>
                            {busy ? t("config.updates.applying") : t("config.updates.pick")}
                        </Button>
                        {result?.ok ? (
                            <Button icon={<RefreshCw className="size-4" />} onClick={() => window.location.reload()}>
                                {t("config.updates.reload")}
                            </Button>
                        ) : null}
                    </div>
                    {result ? <Alert type={result.ok ? "success" : "error"} showIcon message={result.message} /> : null}
                    <p className="text-xs text-stone-500">{t("config.updates.hint")}</p>
                </div>
            )}
        </section>
    );
}
