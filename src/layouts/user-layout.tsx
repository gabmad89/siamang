import { useEffect, type ReactNode } from "react";

import { useTranslation } from "react-i18next";

import { DirectorPanel } from "@/components/director/director-panel";
import { AppTopNav } from "@/components/layout/app-top-nav";
import { syncProviderModels } from "@/lib/models/sync-provider-models";

export default function UserLayout({ children }: { children: ReactNode }) {
    const { t } = useTranslation();
    // 1.9.161: new models from the provider (the media gateway) show up automatically in the selectors
    useEffect(() => {
        const timer = window.setTimeout(() => void syncProviderModels(), 1500);
        return () => window.clearTimeout(timer);
    }, []);
    return (
        <div className="app-shell flex h-dvh overflow-hidden bg-background text-foreground">
            <a href="#main-content" className="skip-link">
                {t("a11y.skipToContent")}
            </a>
            <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
                <AppTopNav />
                <div className="flex min-h-0 flex-1 overflow-hidden">
                    <main id="main-content" tabIndex={-1} className="min-h-0 min-w-0 flex-1 overflow-hidden outline-none">{children}</main>
                    <DirectorPanel />
                </div>
            </div>
        </div>
    );
}
