// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// “...or paste a TikTok or Instagram URL” field + Extract (1.9.126), below the video upload area
// (Motion and reference UGC clip). If yt-dlp is missing, it explains and offers to copy the install command.
import { App, Button, Input } from "antd";
import { Copy, Link2, LoaderCircle, X } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { extractSocialVideo, parseSocialVideoUrl, SocialExtractError } from "@/lib/media/extract-social-video";

const INSTALL_COMMAND = "winget install yt-dlp";

type Props = {
    onFile: (file: File) => unknown | Promise<unknown>;
    disabled?: boolean;
    size?: "small" | "middle" | "large";
};

export function SocialUrlInput({ onFile, disabled, size = "middle" }: Props) {
    const { t } = useTranslation();
    const { message } = App.useApp();
    const [value, setValue] = useState("");
    const [working, setWorking] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const controllerRef = useRef<AbortController | null>(null);
    const valid = !!parseSocialVideoUrl(value);

    const extract = async () => {
        if (!valid || working) return;
        const controller = new AbortController();
        controllerRef.current = controller;
        setWorking(true);
        setError(null);
        try {
            const file = await extractSocialVideo(value, controller.signal);
            await onFile(file);
            setValue("");
        } catch (err) {
            if ((err as Error | null)?.name === "AbortError") return;
            setError(err instanceof SocialExtractError ? err.code : "failed");
        } finally {
            setWorking(false);
            controllerRef.current = null;
        }
    };

    return (
        <div className="mt-2">
            <div className="flex gap-1.5">
                <Input
                    size={size}
                    value={value}
                    disabled={disabled || working}
                    allowClear
                    prefix={<Link2 className="size-3.5 text-stone-400" />}
                    placeholder={t("social.placeholder")}
                    onChange={(event) => {
                        setValue(event.target.value);
                        setError(null);
                    }}
                    onPressEnter={() => {
                        void extract();
                    }}
                    aria-label={t("social.placeholder")}
                />
                {working ? (
                    <Button size={size} icon={<X className="size-3.5" />} onClick={() => controllerRef.current?.abort()}>
                        {t("social.cancel")}
                    </Button>
                ) : (
                    <Button
                        size={size}
                        type="primary"
                        disabled={disabled || !valid}
                        onClick={() => {
                            void extract();
                        }}
                    >
                        {t("social.extract")}
                    </Button>
                )}
            </div>
            {working ? (
                <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-stone-500">
                    <LoaderCircle className="size-3 animate-spin" />
                    {t("social.working")}
                </p>
            ) : error ? (
                <div className="mt-1.5 rounded-md bg-amber-50 px-2 py-1.5 text-[11px] leading-4 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                    {t(`social.error.${error}`)}
                    {error === "no_ytdlp" ? (
                        <div className="mt-1 flex items-center gap-1.5">
                            <code className="rounded bg-black/10 px-1.5 py-0.5 font-mono dark:bg-white/10">{INSTALL_COMMAND}</code>
                            <button
                                type="button"
                                className="flex items-center gap-1 underline"
                                onClick={() => {
                                    navigator.clipboard?.writeText(INSTALL_COMMAND).then(() => message.success(t("social.copied")));
                                }}
                            >
                                <Copy className="size-3" />
                                {t("social.copy")}
                            </button>
                        </div>
                    ) : null}
                </div>
            ) : value && !valid ? (
                <p className="mt-1.5 text-[11px] text-stone-500">{t("social.onlySites")}</p>
            ) : (
                <p className="mt-1.5 text-[11px] text-stone-500">{t("social.rightsNote")}</p>
            )}
        </div>
    );
}
