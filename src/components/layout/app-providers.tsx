import type { ReactNode } from "react";
import { useEffect } from "react";
import { ProConfigProvider } from "@ant-design/pro-components";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { App, ConfigProvider } from "antd";
import deDE from "antd/es/locale/de_DE";
import enUS from "antd/es/locale/en_US";
import esES from "antd/es/locale/es_ES";
import frFR from "antd/es/locale/fr_FR";
import itIT from "antd/es/locale/it_IT";
import ruRU from "antd/es/locale/ru_RU";
import zhCN from "antd/es/locale/zh_CN";
import dayjs from "dayjs";
import "dayjs/locale/de";
import "dayjs/locale/es";
import "dayjs/locale/fr";
import "dayjs/locale/it";
import "dayjs/locale/ru";
import "dayjs/locale/zh-cn";
import { useTranslation } from "react-i18next";

import { ClientRootInit } from "@/components/layout/client-root-init";
import { MobileSaveTray } from "@/components/layout/mobile-save-tray";
import { isHostedWeb } from "@/lib/runtime";
import type { AppLocale } from "@/i18n";
import { getAntThemeConfig } from "@/lib/app-theme";
import { baseThemeOf, useThemeStore } from "@/stores/use-theme-store";

const ANT_LOCALES: Record<AppLocale, typeof enUS> = { "zh-CN": zhCN, "en-US": enUS, "es-ES": esES, "fr-FR": frFR, "de-DE": deDE, "it-IT": itIT, "ru-RU": ruRU };
const DAYJS_LOCALES: Record<AppLocale, string> = { "zh-CN": "zh-cn", "en-US": "en", "es-ES": "es", "fr-FR": "fr", "de-DE": "de", "it-IT": "it", "ru-RU": "ru" };

const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            staleTime: 30_000,
            retry: false,
            refetchOnWindowFocus: false,
        },
    },
});

export function AppProviders({ children }: { children: ReactNode }) {
    const { i18n, t } = useTranslation();
    const theme = useThemeStore((state) => state.theme);
    const base = baseThemeOf(theme);
    const dark = base === "dark";
    const locale = i18n.resolvedLanguage as AppLocale;

    useEffect(() => {
        document.documentElement.classList.toggle("dark", dark);
        document.documentElement.style.colorScheme = base;
        document.documentElement.dataset.theme = theme;
    }, [base, dark, theme]);

    useEffect(() => {
        document.documentElement.lang = locale;
        document.title = t("meta.title");
        document.querySelector('meta[name="description"]')?.setAttribute("content", t("meta.description"));
        dayjs.locale(DAYJS_LOCALES[locale] || "en");
    }, [locale, t]);

    return (
        <ConfigProvider locale={ANT_LOCALES[locale] || enUS} theme={getAntThemeConfig(dark, theme)}>
            <ProConfigProvider dark={dark}>
                <App>
                    <QueryClientProvider client={queryClient}>
                        <ClientRootInit>{children}</ClientRootInit>
                        {isHostedWeb ? <MobileSaveTray /> : null}
                    </QueryClientProvider>
                </App>
            </ProConfigProvider>
        </ConfigProvider>
    );
}
