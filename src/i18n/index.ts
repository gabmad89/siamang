import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import deDE from "@/i18n/locales/de-DE";
import enUS from "@/i18n/locales/en-US";
import esES from "@/i18n/locales/es-ES";
import frFR from "@/i18n/locales/fr-FR";
import itIT from "@/i18n/locales/it-IT";
import ruRU from "@/i18n/locales/ru-RU";
import zhCN from "@/i18n/locales/zh-CN";
import { mergeStrings, withMobileStrings } from "@/i18n/mobile-strings";
import { NB3_STRINGS } from "@/i18n/nb3-strings";

export type AppLocale = "zh-CN" | "en-US" | "es-ES" | "fr-FR" | "de-DE" | "it-IT" | "ru-RU";

export const APP_LOCALES: AppLocale[] = ["es-ES", "en-US", "fr-FR", "de-DE", "it-IT", "ru-RU", "zh-CN"];

export const LOCALE_LABEL_KEYS: Record<AppLocale, string> = {
    "zh-CN": "locale.zhCN",
    "en-US": "locale.enUS",
    "es-ES": "locale.esES",
    "fr-FR": "locale.frFR",
    "de-DE": "locale.deDE",
    "it-IT": "locale.itIT",
    "ru-RU": "locale.ruRU",
};

export const LOCALE_SHORT_LABELS: Record<AppLocale, string> = {
    "zh-CN": "中",
    "en-US": "EN",
    "es-ES": "ES",
    "fr-FR": "FR",
    "de-DE": "DE",
    "it-IT": "IT",
    "ru-RU": "RU",
};

const LOCALE_STORAGE_KEY = "infinite-canvas:locale";

function detectDefaultLocale(): AppLocale {
    const stored = localStorage.getItem(LOCALE_STORAGE_KEY) as AppLocale | null;
    if (stored && APP_LOCALES.includes(stored)) return stored;
    // US English is the default UI language; users can switch languages in Settings (the choice is remembered).
    return "en-US";
}

i18n.use(initReactI18next).init({
    resources: {
        "zh-CN": { translation: mergeStrings(withMobileStrings(zhCN, "zh-CN"), NB3_STRINGS["zh-CN"]) },
        "en-US": { translation: mergeStrings(withMobileStrings(enUS, "en-US"), NB3_STRINGS["en-US"]) },
        "es-ES": { translation: mergeStrings(withMobileStrings(esES, "es-ES"), NB3_STRINGS["es-ES"]) },
        "fr-FR": { translation: mergeStrings(withMobileStrings(frFR, "fr-FR"), NB3_STRINGS["fr-FR"]) },
        "de-DE": { translation: mergeStrings(withMobileStrings(deDE, "de-DE"), NB3_STRINGS["de-DE"]) },
        "it-IT": { translation: mergeStrings(withMobileStrings(itIT, "it-IT"), NB3_STRINGS["it-IT"]) },
        "ru-RU": { translation: mergeStrings(withMobileStrings(ruRU, "ru-RU"), NB3_STRINGS["ru-RU"]) },
    },
    lng: detectDefaultLocale(),
    fallbackLng: ["en-US", "zh-CN"],
    supportedLngs: APP_LOCALES,
    initAsync: false,
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
});

export function changeAppLocale(locale: AppLocale) {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    return i18n.changeLanguage(locale);
}

export default i18n;
