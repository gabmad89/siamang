// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";

import { cn } from "@/lib/utils";
import { type ThemeName, useThemeStore } from "@/stores/use-theme-store";

const PINK = "#ec4899";

/**
 * Heart-shaped control that toggles the two "heart" themes:
 *  - pink-white ("Pink with white"): pink background, white surfaces → the heart is shown pink on white.
 *  - white-pink ("White with pink"): white background, pink accents → the heart is shown white on pink.
 * With a light/dark theme active, the heart appears outlined and the first click activates "Pink with white".
 */
export function HeartThemeToggle({ className, style }: { className?: string; style?: CSSProperties }) {
    const { t } = useTranslation();
    const theme = useThemeStore((state) => state.theme);
    const setTheme = useThemeStore((state) => state.setTheme);
    const active: ThemeName | null = theme === "pink-white" || theme === "white-pink" ? theme : null;
    const next: ThemeName = active === "pink-white" ? "white-pink" : "pink-white";
    const label = t(next === "pink-white" ? "theme.heartPinkWhite" : "theme.heartWhitePink");
    const current = active ? t(active === "pink-white" ? "theme.heartPinkWhiteActive" : "theme.heartWhitePinkActive") : t("theme.heartOff");

    const buttonStyle: CSSProperties =
        active === "pink-white"
            ? { background: "#ffffff", color: PINK, boxShadow: "0 0 0 1px rgba(236,72,153,.35)" }
            : active === "white-pink"
              ? { background: PINK, color: "#ffffff", boxShadow: "0 0 0 1px rgba(236,72,153,.35)" }
              : { ...style };

    return (
        <button
            type="button"
            className={cn(className, "rounded-full")}
            style={buttonStyle}
            onClick={() => setTheme(next)}
            aria-pressed={active !== null}
            aria-label={`${current}. ${label}`}
            title={label}
        >
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false" fill={active ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
            </svg>
        </button>
    );
}
