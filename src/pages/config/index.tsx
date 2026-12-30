// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
import { useTranslation } from "react-i18next";

import { AppConfigPanel } from "@/components/layout/app-config-modal";

export default function ConfigPage() {
    const { t } = useTranslation();

    return (
        <main className="h-full overflow-y-auto bg-background">
            <div className="mx-auto max-w-6xl px-4 pb-24 pt-8 sm:px-6 sm:pt-10">
                <div className="mb-6">
                    <p className="text-xs uppercase tracking-wide text-stone-500">{t("navigation.config")}</p>
                    <h1 className="mt-2 text-3xl font-semibold text-stone-950 dark:text-stone-100">{t("config.title")}</h1>
                    <p className="mt-1 max-w-2xl text-sm text-stone-500">{t("config.description")}</p>
                </div>
                <AppConfigPanel />
            </div>
        </main>
    );
}
