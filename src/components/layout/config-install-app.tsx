// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Settings → App (web version): how to install SIAMANG on iPhone (Safari → Share → Add to Home Screen) and on Android
// (Chrome's “Install app” prompt or the APK), and how to transfer the settings (providers and key) from the computer.
import { Alert, Button } from "antd";
import { CheckCircle2, Download, MonitorSmartphone, Share, SquarePlus } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";

import { isAndroid, isIOS, isStandaloneApp } from "@/lib/runtime";
import { canPromptInstall, promptInstall, subscribeInstallPrompt } from "@/lib/runtime/service-worker";

/** Path of the Android APK published alongside the web version (if any). */
export const ANDROID_APK_PATH = "/download/SIAMANG.apk";

export function ConfigInstallApp({ active }: { active: boolean }) {
    const { t } = useTranslation();
    const canInstall = useSyncExternalStore(subscribeInstallPrompt, canPromptInstall, () => false);
    const [apkAvailable, setApkAvailable] = useState(false);
    const [version, setVersion] = useState("");
    const installed = isStandaloneApp();
    const ios = isIOS();
    const android = isAndroid();

    useEffect(() => {
        if (!active) return;
        let cancelled = false;
        fetch("/app-info", { cache: "no-store" })
            .then((response) => response.json() as Promise<{ version?: string }>)
            .then((info) => !cancelled && setVersion(info.version || ""))
            .catch(() => undefined);
        fetch(ANDROID_APK_PATH, { method: "HEAD", cache: "no-store" })
            .then((response) => !cancelled && setApkAvailable(response.ok && !/text\/html/i.test(response.headers.get("content-type") || "")))
            .catch(() => !cancelled && setApkAvailable(false));
        return () => {
            cancelled = true;
        };
    }, [active]);

    const step = (n: number, text: string, icon?: React.ReactNode) => (
        <li className="flex items-start gap-2.5">
            <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-[var(--brand)] text-[11px] font-semibold text-[color:var(--brand-foreground)]">{n}</span>
            <span className="flex min-w-0 flex-wrap items-center gap-1 text-sm leading-relaxed">
                {text}
                {icon}
            </span>
        </li>
    );

    return (
        <div className="space-y-4">
            <section className="rounded-xl border border-stone-200 p-4 dark:border-stone-800">
                <div className="flex items-center gap-2">
                    <MonitorSmartphone className="size-5 text-[var(--brand)]" aria-hidden />
                    <h3 className="text-base font-semibold">{t("mobile.install.title")}</h3>
                </div>
                <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">{t("mobile.install.intro")}</p>
                <p className="mt-2 text-xs text-stone-500">{t("mobile.install.version", { version: version || "…" })}</p>

                {installed ? (
                    <Alert className="mt-3" type="success" showIcon icon={<CheckCircle2 className="size-4" />} message={t("mobile.install.installed")} />
                ) : null}

                {!installed && canInstall ? (
                    <Button className="mt-3" type="primary" icon={<SquarePlus className="size-4" />} onClick={() => void promptInstall()}>
                        {t("mobile.install.installButton")}
                    </Button>
                ) : null}
            </section>

            <section className={`rounded-xl border p-4 ${ios ? "border-[var(--brand)]" : "border-stone-200 dark:border-stone-800"}`}>
                <h4 className="text-sm font-semibold">{t("mobile.install.iosTitle")}</h4>
                <ol className="mt-2 space-y-2">
                    {step(1, t("mobile.install.ios1"))}
                    {step(2, t("mobile.install.ios2"), <Share className="size-4" aria-hidden />)}
                    {step(3, t("mobile.install.ios3"), <SquarePlus className="size-4" aria-hidden />)}
                </ol>
            </section>

            <section className={`rounded-xl border p-4 ${android ? "border-[var(--brand)]" : "border-stone-200 dark:border-stone-800"}`}>
                <h4 className="text-sm font-semibold">{t("mobile.install.androidTitle")}</h4>
                <ol className="mt-2 space-y-2">
                    {step(1, t("mobile.install.android1"))}
                    {step(2, t("mobile.install.android2"))}
                </ol>
                {apkAvailable ? (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                        <Button href={ANDROID_APK_PATH} icon={<Download className="size-4" />}>
                            {t("mobile.install.apkButton")}
                        </Button>
                        <span className="text-xs text-stone-500">{t("mobile.install.apkHint")}</span>
                    </div>
                ) : null}
            </section>

            <section className="rounded-xl border border-stone-200 p-4 dark:border-stone-800">
                <h4 className="text-sm font-semibold">{t("mobile.install.dataTitle")}</h4>
                <p className="mt-1 text-sm leading-relaxed text-stone-600 dark:text-stone-400">{t("mobile.install.dataBody")}</p>
            </section>
        </div>
    );
}
