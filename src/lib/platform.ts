// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// User platform to show shortcuts with the right key: ⌘ on Mac/iPhone/iPad and Ctrl elsewhere
// (Studios with ⌘↵, zoom tooltips and canvas shortcut help).

/** true on macOS / iOS / iPadOS */
export const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform || "");

/** Main modifier key as shown in the interface */
export const MOD_KEY = IS_MAC ? "⌘" : "Ctrl";

/** Readable shortcut: on Mac without separators (“⌘⇧L”), elsewhere joined with “+” (“Ctrl+⇧+L”). */
export const formatShortcut = (...keys: string[]) => (IS_MAC ? [MOD_KEY, ...keys].join("") : [MOD_KEY, ...keys].join("+"));
