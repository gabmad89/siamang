// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";

import { APP_LOCALES } from "@/i18n";
import { MOBILE_STRINGS, withMobileStrings } from "@/i18n/mobile-strings";
import { mimeForName } from "@/lib/runtime/deliver-file";

const keysOf = (value: unknown, prefix = ""): string[] =>
    value && typeof value === "object" ? Object.entries(value as Record<string, unknown>).flatMap(([key, child]) => keysOf(child, prefix ? `${prefix}.${key}` : key)) : [prefix];

describe("mobile texts", () => {
    it("the 7 languages have exactly the same keys and none empty", () => {
        const reference = keysOf(MOBILE_STRINGS["es-ES"]).sort();
        for (const locale of APP_LOCALES) {
            expect(keysOf(MOBILE_STRINGS[locale]).sort()).toEqual(reference);
            for (const key of reference) {
                const value = key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], MOBILE_STRINGS[locale]);
                expect(typeof value === "string" && value.trim().length > 0, `${locale}:${key}`).toBe(true);
            }
        }
    });

    it("they are merged without clobbering the rest of the language", () => {
        type Merged = { social: { error: Record<string, string> }; common: { close: string }; mobile: { tray: { save: string } } };
        const merged = withMobileStrings({ social: { error: { failed: "x" } }, common: { close: "Cerrar" } }, "es-ES") as unknown as Merged;
        expect(merged.social.error.failed).toBe("x");
        expect(merged.social.error.web_unavailable).toMatch(/ordenador/);
        expect(merged.common.close).toBe("Cerrar");
        expect(merged.mobile.tray.save).toBe("Guardar");
    });
});

describe("file delivery on mobile", () => {
    it("infers the type from the extension", () => {
        expect(mimeForName("Montaje.mp4")).toBe("video/mp4");
        expect(mimeForName("foto.JPG")).toBe("image/jpeg");
        expect(mimeForName("lienzo.zip")).toBe("application/zip");
        expect(mimeForName("raro.xyz")).toBe("application/octet-stream");
    });
});
