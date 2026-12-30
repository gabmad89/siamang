// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
import type { ThemeConfig } from "antd";
import { theme as antdTheme } from "antd";

const neutral = {
    light: {
        primary: "#9a6b12",
        primaryHover: "#7c5509",
        primaryText: "#ffffff",
        elevatedBg: "#ffffff",
        itemHoverBg: "rgba(23, 23, 23, 0.06)",
        itemSelectedBg: "rgba(23, 23, 23, 0.1)",
        itemSelectedHoverBg: "rgba(23, 23, 23, 0.14)",
        itemText: "#171717",
        tableSelectedBg: "rgba(17, 17, 17, 0.05)",
        tableSelectedHoverBg: "rgba(17, 17, 17, 0.08)",
    },
    dark: {
        primary: "#E0B25A",
        primaryHover: "#EAC373",
        primaryText: "#1c1917",
        elevatedBg: "#1c1917",
        itemHoverBg: "rgba(250, 250, 249, 0.08)",
        itemSelectedBg: "rgba(250, 250, 249, 0.12)",
        itemSelectedHoverBg: "rgba(250, 250, 249, 0.16)",
        itemText: "#fafafa",
        tableSelectedBg: "rgba(255, 255, 255, 0.08)",
        tableSelectedHoverBg: "rgba(255, 255, 255, 0.12)",
    },
};

const heart = {
    // Pink with white: white controls on a pink background
    "pink-white": {
        primary: "#ffffff",
        primaryHover: "#fdf2f8",
        primaryText: "#be185d",
        elevatedBg: "#ffffff",
        itemHoverBg: "rgba(236, 72, 153, 0.08)",
        itemSelectedBg: "rgba(236, 72, 153, 0.14)",
        itemSelectedHoverBg: "rgba(236, 72, 153, 0.2)",
        itemText: "#831843",
        tableSelectedBg: "rgba(236, 72, 153, 0.06)",
        tableSelectedHoverBg: "rgba(236, 72, 153, 0.1)",
    },
    // White with pink: pink controls on a white background
    "white-pink": {
        primary: "#ec4899",
        primaryHover: "#db2777",
        primaryText: "#ffffff",
        elevatedBg: "#ffffff",
        itemHoverBg: "rgba(236, 72, 153, 0.08)",
        itemSelectedBg: "rgba(236, 72, 153, 0.14)",
        itemSelectedHoverBg: "rgba(236, 72, 153, 0.2)",
        itemText: "#831843",
        tableSelectedBg: "rgba(236, 72, 153, 0.06)",
        tableSelectedHoverBg: "rgba(236, 72, 153, 0.1)",
    },
};

export function getAntThemeConfig(dark: boolean, themeName?: string): ThemeConfig {
    const color = themeName === "pink-white" ? heart["pink-white"] : themeName === "white-pink" ? heart["white-pink"] : dark ? neutral.dark : neutral.light;

    return {
        algorithm: dark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
        cssVar: { key: themeName && themeName !== "light" && themeName !== "dark" ? `utopia-${themeName}` : dark ? "infinite-canvas-dark" : "infinite-canvas-light" },
        token: {
            colorPrimary: color.primary,
            colorInfo: color.primary,
            colorLink: color.primary,
            colorLinkHover: color.primaryHover,
            colorLinkActive: color.primary,
            colorTextLightSolid: color.primaryText,
            colorBgElevated: color.elevatedBg,
            controlItemBgHover: color.itemHoverBg,
            controlItemBgActive: color.itemSelectedBg,
            controlItemBgActiveHover: color.itemSelectedHoverBg,
        },
        components: {
            Button: {
                primaryShadow: "none",
            },
            // In heart themes the slider always uses pink (the white primary wouldn't show on white panels)
            ...(themeName === "pink-white" || themeName === "white-pink" ? { Slider: { trackBg: "#ec4899", trackHoverBg: "#db2777", handleColor: "#ec4899", handleActiveColor: "#db2777", railBg: "#fce7f3", railHoverBg: "#fbcfe8" } } : {}),
            Dropdown: {
                colorBgElevated: color.elevatedBg,
                colorText: color.itemText,
                controlItemBgHover: color.itemHoverBg,
                controlItemBgActive: color.itemSelectedBg,
                controlItemBgActiveHover: color.itemSelectedHoverBg,
            },
            Menu: {
                popupBg: color.elevatedBg,
                itemActiveBg: color.itemSelectedBg,
                itemHoverBg: color.itemHoverBg,
                itemSelectedBg: color.itemSelectedBg,
                itemSelectedColor: color.itemText,
                darkPopupBg: neutral.dark.elevatedBg,
                darkItemHoverBg: neutral.dark.itemHoverBg,
                darkItemSelectedBg: neutral.dark.itemSelectedBg,
                darkItemSelectedColor: neutral.dark.itemText,
            },
            Select: {
                optionActiveBg: color.itemHoverBg,
                optionSelectedBg: color.itemSelectedBg,
                optionSelectedColor: color.itemText,
            },
            Table: {
                rowSelectedBg: color.tableSelectedBg,
                rowSelectedHoverBg: color.tableSelectedHoverBg,
            },
        },
    };
}
