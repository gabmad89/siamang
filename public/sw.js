// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// SIAMANG service worker (web version only). Strategy:
//  · Navigation (pages): network first; offline, the last copy of index.html.
//  · /assets/* (hashed names): cache first (they never change).
//  · Other own files (icons, prompts, model scripts): cache and update in the background.
//  · Nothing from other origins or /proxy, /api-relay, /upload-temp: always network.
const VERSION = "siamang-web-v1";
const SHELL = ["/", "/index.html", "/site.webmanifest", "/icon-192.png", "/icon-512.png", "/apple-touch-icon.png", "/config.js"];
const NEVER = /^\/(proxy|api-relay|upload-temp|save-export|extract-video|app-info|apply-update|backup-config)(\/|$|\?)/;

self.addEventListener("install", (event) => {
    event.waitUntil(
        caches
            .open(VERSION)
            .then((cache) => cache.addAll(SHELL).catch(() => undefined))
            .then(() => self.skipWaiting()),
    );
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches
            .keys()
            .then((keys) => Promise.all(keys.filter((key) => key !== VERSION).map((key) => caches.delete(key))))
            .then(() => self.clients.claim()),
    );
});

self.addEventListener("fetch", (event) => {
    const request = event.request;
    if (request.method !== "GET") return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin || NEVER.test(url.pathname)) return;
    if (request.headers.has("range")) return; // ranged video: direct

    if (request.mode === "navigate") {
        event.respondWith(
            fetch(request)
                .then((response) => {
                    if (response.ok) {
                        const copy = response.clone();
                        caches.open(VERSION).then((cache) => cache.put("/index.html", copy));
                    }
                    return response;
                })
                .catch(() => caches.match("/index.html").then((cached) => cached || caches.match("/"))),
        );
        return;
    }

    if (url.pathname.startsWith("/assets/")) {
        event.respondWith(
            caches.match(request).then(
                (cached) =>
                    cached ||
                    fetch(request).then((response) => {
                        if (response.ok) {
                            const copy = response.clone();
                            caches.open(VERSION).then((cache) => cache.put(request, copy));
                        }
                        return response;
                    }),
            ),
        );
        return;
    }

    event.respondWith(
        caches.match(request).then((cached) => {
            const network = fetch(request)
                .then((response) => {
                    if (response.ok && response.type === "basic") {
                        const copy = response.clone();
                        caches.open(VERSION).then((cache) => cache.put(request, copy));
                    }
                    return response;
                })
                .catch(() => cached);
            return cached || network;
        }),
    );
});
