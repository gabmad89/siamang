// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
import type { ThemeName } from "@/stores/use-theme-store";

export type CanvasColorTheme = ThemeName;
export type CanvasBackgroundMode = "dots" | "lines" | "blank";

export const canvasThemes = {
    light: {
        canvas: {
            background: "#f4f2ed",
            dot: "rgba(68,64,60,.28)",
            line: "rgba(68,64,60,.12)",
            selectionStroke: "#1c1917",
            selectionFill: "rgba(28,25,23,.06)",
        },
        node: {
            label: "#57534e",
            fill: "#e7e5df",
            panel: "#fbfaf7",
            stroke: "#d6d3ca",
            activeStroke: "#1c1917",
            placeholder: "#8a8479",
            text: "#292524",
            muted: "#78716c",
            faint: "#a8a29e",
        },
        toolbar: {
            panel: "rgba(251,250,247,.96)",
            border: "#d6d3ca",
            item: "#57534e",
            itemHover: "#e7e5df",
            activeBg: "#e7e5df",
            activeText: "#292524",
            accent: "#9a6b12",
            accentBg: "rgba(154,107,18,.12)",
        },
    },
    dark: {
        canvas: {
            background: "#181715",
            dot: "rgba(245,245,244,.24)",
            line: "rgba(245,245,244,.10)",
            selectionStroke: "#fafaf9",
            selectionFill: "rgba(250,250,249,.10)",
        },
        node: {
            label: "#d6d3d1",
            fill: "#292524",
            panel: "#1f1d1a",
            stroke: "#44403c",
            activeStroke: "#fafaf9",
            placeholder: "#a8a29e",
            text: "#f5f5f4",
            muted: "#d6d3d1",
            faint: "#78716c",
        },
        toolbar: {
            panel: "rgba(31,29,26,.96)",
            border: "#44403c",
            item: "#d6d3d1",
            itemHover: "#292524",
            activeBg: "#3a3631",
            activeText: "#f5f5f4",
            accent: "#E0B25A",
            accentBg: "rgba(224,178,90,.14)",
        },
    },
    // Theme "Pink with white": pink canvas, white nodes/panels with dark pink text.
    "pink-white": {
        canvas: {
            background: "#ec4899",
            dot: "rgba(255,255,255,.38)",
            line: "rgba(255,255,255,.18)",
            selectionStroke: "#ffffff",
            selectionFill: "rgba(255,255,255,.16)",
        },
        node: {
            label: "#fce7f3",
            fill: "#ffffff",
            panel: "#ffffff",
            stroke: "#fbcfe8",
            activeStroke: "#ffffff",
            placeholder: "#db2777",
            text: "#831843",
            muted: "#be185d",
            faint: "#f472b6",
        },
        toolbar: {
            panel: "rgba(255,255,255,.96)",
            border: "#fbcfe8",
            item: "#be185d",
            itemHover: "#fce7f3",
            activeBg: "#fbcfe8",
            activeText: "#831843",
            accent: "#db2777",
            accentBg: "rgba(219,39,119,.12)",
        },
    },
    // Theme "White with pink": white canvas, pink accents and text.
    "white-pink": {
        canvas: {
            background: "#fff7fb",
            dot: "rgba(236,72,153,.32)",
            line: "rgba(236,72,153,.14)",
            selectionStroke: "#db2777",
            selectionFill: "rgba(236,72,153,.08)",
        },
        node: {
            label: "#be185d",
            fill: "#fdf2f8",
            panel: "#ffffff",
            stroke: "#f9a8d4",
            activeStroke: "#db2777",
            placeholder: "#f472b6",
            text: "#831843",
            muted: "#be185d",
            faint: "#f9a8d4",
        },
        toolbar: {
            panel: "rgba(255,255,255,.96)",
            border: "#f9a8d4",
            item: "#be185d",
            itemHover: "#fce7f3",
            activeBg: "#fbcfe8",
            activeText: "#831843",
            accent: "#ec4899",
            accentBg: "rgba(236,72,153,.12)",
        },
    },
} as const;

export type CanvasTheme = (typeof canvasThemes)[CanvasColorTheme];
