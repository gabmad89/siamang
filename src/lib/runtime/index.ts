// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Platform SIAMANG runs on.
//  · "desktop": the desktop app (Electron) or the local server (server.js) serve the web app and offer /proxy, /api-relay,
//    /upload-temp, /save-export, /extract-video, /app-info, /apply-update y /backup-config.
//  · "web": the hosted version (web app installable on iPhone/Android and the Android APK). The hosting only offers /proxy,
//    /api-relay and /upload-temp (edge functions); the browser itself handles the rest (lib/runtime/web-shim).
// Chosen at build time with VITE_SIAMANG_TARGET=web (npm run build:web).

export type AppTarget = "desktop" | "web";

export const APP_TARGET: AppTarget = import.meta.env.VITE_SIAMANG_TARGET === "web" ? "web" : "desktop";

/** true in the hosted version (no local server on the machine). */
export const isHostedWeb = APP_TARGET === "web";

/** true if the app is open as an installed app (Home Screen on iPhone, Android app or PWA window). */
export function isStandaloneApp(): boolean {
    if (typeof window === "undefined") return false;
    const nav = navigator as Navigator & { standalone?: boolean };
    return Boolean(nav.standalone) || window.matchMedia?.("(display-mode: standalone)").matches || window.matchMedia?.("(display-mode: fullscreen)").matches || document.referrer.startsWith("android-app://");
}

export function isIOS(): boolean {
    if (typeof navigator === "undefined") return false;
    // iPadOS reports itself as a Mac with a touch screen
    return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function isAndroid(): boolean {
    return typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
}

/** Touch device with no mouse as the main pointer (phone or tablet). */
export function isCoarsePointer(): boolean {
    return typeof window !== "undefined" && Boolean(window.matchMedia?.("(pointer: coarse)").matches);
}
