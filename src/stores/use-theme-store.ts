// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
import { create } from "zustand";
import { persist } from "zustand/middleware";

export type ThemeName = "light" | "dark" | "pink-white" | "white-pink";

/** “Heart” themes: pink with white and white with pink. Removed in 1.9.38 (types and palettes are kept; the store migrates them to Light). */
export const HEART_THEMES: ThemeName[] = ["pink-white", "white-pink"];
export const isHeartTheme = (theme: ThemeName) => HEART_THEMES.includes(theme);
/** The base theme (light/dark) used as fallback for parts that only understand light/dark (e.g. the video editor). */
export const baseThemeOf = (theme: ThemeName): "light" | "dark" => (theme === "dark" ? "dark" : "light");

type ThemeStore = {
    theme: ThemeName;
    setTheme: (theme: ThemeName) => void;
};

export const useThemeStore = create<ThemeStore>()(
    persist(
        (set) => ({
            theme: "dark",
            setTheme: (theme) => set({ theme }),
        }),
        {
            name: "infinite-canvas:theme_store",
            version: 2,
            // 1.9.38: the pink theme is removed (only Light/Dark remain); anyone who had it active switches to Light.
            migrate: (persisted) => {
                const state = (persisted || {}) as Partial<ThemeStore>;
                return { theme: state.theme && !isHeartTheme(state.theme) ? state.theme : "light" } as ThemeStore;
            },
        },
    ),
);
