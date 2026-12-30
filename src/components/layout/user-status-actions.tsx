import type { CSSProperties } from "react";
import { Dropdown, Tooltip } from "antd";
import { Keyboard, Puzzle, Settings2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";

import { AnimatedThemeToggler } from "@/components/ui/animated-theme-toggler";
import { APP_LOCALES, LOCALE_LABEL_KEYS, LOCALE_SHORT_LABELS, changeAppLocale, type AppLocale } from "@/i18n";
import { canvasThemes } from "@/lib/canvas-theme";
import { useConfigStore } from "@/stores/use-config-store";
import { useThemeStore } from "@/stores/use-theme-store";

type UserStatusActionsProps = {
    showConfig?: boolean;
    variant?: "default" | "canvas";
    onOpenShortcuts?: () => void;
    onOpenPlugins?: () => void;
};

export function UserStatusActions({ showConfig = true, variant = "default", onOpenShortcuts, onOpenPlugins }: UserStatusActionsProps) {
    const { i18n, t } = useTranslation();
    const theme = useThemeStore((state) => state.theme);
    const setTheme = useThemeStore((state) => state.setTheme);
    const openConfigDialog = useConfigStore((state) => state.openConfigDialog);
    const navigate = useNavigate();
    const { pathname } = useLocation();
    // Outside the canvas, the gear goes to the Settings page (a single surface); inside the canvas it opens the modal so you don't leave your work
    const openConfig = () => (/^\/canvas\/.+/.test(pathname) ? openConfigDialog(false) : navigate("/config"));
    const canvasTheme = canvasThemes[theme];
    const naturalIconClass = "inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-stone-600 transition-colors hover:bg-black/5 hover:text-stone-950 dark:text-stone-300 dark:hover:bg-white/10 dark:hover:text-white [&_svg]:size-4";
    const iconStyle: CSSProperties | undefined = variant === "canvas" ? { color: canvasTheme.node.text } : undefined;
    const locale = (APP_LOCALES.includes(i18n.resolvedLanguage as AppLocale) ? i18n.resolvedLanguage : "zh-CN") as AppLocale;
    const languageLabel = t("topNav.language");
    const languageItems = APP_LOCALES.map((item) => ({ key: item, label: t(LOCALE_LABEL_KEYS[item]) }));

    return (
        <div className="inline-flex shrink-0 items-center gap-1">
            {onOpenPlugins ? (
                <button type="button" className={naturalIconClass} style={iconStyle} onClick={onOpenPlugins} aria-label={t("topNav.plugins")} title={t("topNav.plugins")}>
                    <Puzzle className="size-4" />
                </button>
            ) : null}
            {showConfig ? (
                <button type="button" className={naturalIconClass} style={iconStyle} onClick={openConfig} aria-label={t("navigation.config")} title={t("navigation.config")}>
                    <Settings2 className="size-4" />
                </button>
            ) : null}
            <Dropdown trigger={["click"]} menu={{ items: languageItems, selectable: true, selectedKeys: [locale], onClick: ({ key }) => void changeAppLocale(key as AppLocale) }}>
                <Tooltip title={languageLabel} mouseEnterDelay={0.2}>
                    <button type="button" className={`${naturalIconClass} text-[11px] font-semibold tracking-tight`} style={iconStyle} aria-label={languageLabel} aria-haspopup="menu">
                        {LOCALE_SHORT_LABELS[locale]}
                    </button>
                </Tooltip>
            </Dropdown>
            <AnimatedThemeToggler theme={theme} onThemeChange={setTheme} className={naturalIconClass} style={iconStyle} aria-label={t(theme === "dark" ? "topNav.lightTheme" : "topNav.darkTheme")} title={t(theme === "dark" ? "topNav.lightTheme" : "topNav.darkTheme")} />
            {onOpenShortcuts ? (
                <button type="button" className={`${naturalIconClass} max-md:!hidden`} style={iconStyle} onClick={onOpenShortcuts} aria-label={t("topNav.shortcuts")} title={t("topNav.shortcuts")}>
                    <Keyboard className="size-4" />
                </button>
            ) : null}
        </div>
    );
}
