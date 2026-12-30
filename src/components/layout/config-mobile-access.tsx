// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Settings → Open on mobile: the local server listens on the whole local network; here its LAN addresses are shown (/app-info → lanUrls)
// with a QR code to open Utopia from a phone or tablet connected to the same wifi.
// 1.9.47: the LAN IP changes with the network, so a fixed address by hostname is offered first
// (/app-info → hostUrls: `http://<name>.local:port` for iPhone/iPad/Mac and `http://<name>:port` for Android/Windows)
// and below, the IP addresses with a Refresh button.
import { Alert, Button, Spin, message } from "antd";
import { Copy, RefreshCw, Smartphone } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

type LanInfo = { lanUrls?: string[]; hostUrls?: string[]; version?: string };

export function ConfigMobileAccess({ active }: { active: boolean }) {
    const { t } = useTranslation();
    const [urls, setUrls] = useState<string[] | null | undefined>(undefined);
    const [hostUrls, setHostUrls] = useState<string[]>([]);
    const [qr, setQr] = useState<Record<string, string>>({});
    // Incremented by “Refresh” to request /app-info again (the IP changes when the network changes)
    const [refreshKey, setRefreshKey] = useState(0);

    useEffect(() => {
        if (!active) return;
        let cancelled = false;
        fetch("/app-info", { cache: "no-store" })
            .then(async (response) => {
                const text = await response.text();
                if (!response.ok || /^\s*</.test(text)) return null;
                try {
                    return JSON.parse(text) as LanInfo;
                } catch {
                    return null;
                }
            })
            .then(async (info) => {
                if (cancelled) return;
                const list = Array.isArray(info?.lanUrls) ? info!.lanUrls!.filter((u) => typeof u === "string") : null;
                const hosts = Array.isArray(info?.hostUrls) ? info!.hostUrls!.filter((u) => typeof u === "string") : [];
                setUrls(list);
                setHostUrls(hosts);
                const all = [...hosts, ...(list || [])];
                if (all.length) {
                    const codes: Record<string, string> = {};
                    for (const url of all) codes[url] = await QRCode.toDataURL(url, { margin: 1, width: 168 });
                    if (!cancelled) setQr(codes);
                }
            })
            .catch(() => !cancelled && setUrls(null));
        return () => {
            cancelled = true;
        };
    }, [active, refreshKey]);

    const renderUrl = (url: string, label?: string) => (
        <div key={url} className="flex flex-col items-center gap-1.5 rounded-lg border border-current/15 p-2">
            {label ? <span className="text-[11px] font-medium text-stone-500">{label}</span> : null}
            {qr[url] ? <img src={qr[url]} alt={url} width={168} height={168} className="rounded" /> : <div className="size-[168px]" />}
            <div className="flex items-center gap-1">
                <a href={url} target="_blank" rel="noreferrer" className="font-mono text-sm">
                    {url}
                </a>
                <Button size="small" type="text" icon={<Copy className="size-3.5" />} aria-label={t("config.mobile.copy")} onClick={() => navigator.clipboard?.writeText(url).then(() => message.success(t("config.mobile.copied")))} />
            </div>
        </div>
    );

    return (
        <section className="canvas-card rounded-xl border p-4">
            <h3 className="inline-flex items-center gap-2 text-sm font-semibold">
                <Smartphone className="size-4" />
                {t("config.mobile.title")}
            </h3>
            <p className="mb-3 mt-0.5 text-xs text-stone-500">{t("config.mobile.desc")}</p>
            {urls === undefined ? (
                <Spin size="small" />
            ) : !urls ? (
                <Alert type="info" showIcon message={t("config.mobile.unavailable")} description={t("config.mobile.unavailableHint")} />
            ) : !urls.length && !hostUrls.length ? (
                <Alert type="warning" showIcon message={t("config.mobile.noLan")} />
            ) : (
                <div className="space-y-3">
                    {hostUrls.length ? (
                        <div>
                            {/* Fixed address by hostname: the first is .local (Bonjour) and the second the bare name */}
                            <p className="mb-1.5 text-xs font-medium">{t("config.mobile.stable")}</p>
                            <div className="flex flex-wrap gap-4">{hostUrls.map((url, index) => renderUrl(url, t(index === 0 ? "config.mobile.stableApple" : "config.mobile.stableOther")))}</div>
                            <p className="mt-1.5 text-xs text-stone-500">{t("config.mobile.stableHint")}</p>
                        </div>
                    ) : null}
                    {urls.length ? (
                        <div>
                            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                                <p className="text-xs font-medium">{t("config.mobile.byIp")}</p>
                                <Button size="small" icon={<RefreshCw className="size-3.5" />} onClick={() => setRefreshKey((value) => value + 1)}>
                                    {t("config.mobile.refresh")}
                                </Button>
                            </div>
                            <div className="flex flex-wrap gap-4">{urls.map((url) => renderUrl(url))}</div>
                            <p className="mt-1.5 text-xs text-stone-500">{t("config.mobile.ipHint")}</p>
                        </div>
                    ) : null}
                    <p className="text-xs text-stone-500">{t("config.mobile.hint")}</p>
                </div>
            )}
        </section>
    );
}
