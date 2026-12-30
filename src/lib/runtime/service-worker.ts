// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Service worker of the web version (public/sw.js): lets you install SIAMANG on the Home Screen and open it offline.
// It only caches the app itself (HTML, JS, CSS, icons, prompt library); never the calls to providers or /proxy.
// When you publish a new version, the phone downloads it in the background and uses it the next time the app is opened.
import { isHostedWeb } from "@/lib/runtime";

export function registerServiceWorker() {
    if (!isHostedWeb || typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    if (!window.isSecureContext) return;
    window.addEventListener("load", () => {
        navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
            /* without a service worker the app works the same, it just doesn't open offline */
        });
        // Asks the browser not to wipe the saved canvases (IndexedDB) when space runs out
        void navigator.storage?.persist?.().catch(() => false);
    });
}

// Android/Chrome: the “Install app” prompt is saved so it can be launched from Settings → Install app
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
let installPrompt: InstallPromptEvent | null = null;
const installListeners = new Set<() => void>();
if (typeof window !== "undefined") {
    window.addEventListener("beforeinstallprompt", (event) => {
        event.preventDefault();
        installPrompt = event as InstallPromptEvent;
        installListeners.forEach((listener) => listener());
    });
    window.addEventListener("appinstalled", () => {
        installPrompt = null;
        installListeners.forEach((listener) => listener());
    });
}

export function canPromptInstall(): boolean {
    return Boolean(installPrompt);
}

export function subscribeInstallPrompt(listener: () => void): () => void {
    installListeners.add(listener);
    return () => installListeners.delete(listener);
}

/** Opens the system prompt to install the app. Returns true if the user installed it. */
export async function promptInstall(): Promise<boolean> {
    const event = installPrompt;
    if (!event) return false;
    installPrompt = null;
    await event.prompt();
    const choice = await event.userChoice.catch(() => ({ outcome: "dismissed" as const }));
    installListeners.forEach((listener) => listener());
    return choice.outcome === "accepted";
}
