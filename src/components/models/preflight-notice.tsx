// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Warnings before generating: what Utopia will fix automatically (auto), what's worth knowing (warn) and what blocks submission (block).
import { CircleAlert, Info, Wand2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { PreflightIssue } from "@/lib/models/preflight";

const STYLE = {
    block: { color: "#f87171", icon: CircleAlert },
    auto: { color: "#d4a640", icon: Wand2 },
    warn: { color: "#7dd3fc", icon: Info },
} as const;

export function PreflightNotice({ issues, suggestions, onPickModel, className = "" }: { issues: PreflightIssue[]; suggestions?: string[]; onPickModel?: (model: string) => void; className?: string }) {
    const { t } = useTranslation();
    const [showAll, setShowAll] = useState(false);
    if (!issues.length) return null;
    const visible = showAll ? issues : issues.slice(0, 3);
    const hasBlock = issues.some((issue) => issue.level === "block");
    return (
        <div className={`rounded-xl border px-3 py-2 text-xs leading-5 ${className}`} style={{ borderColor: hasBlock ? "rgba(248,113,113,.45)" : "rgba(128,128,128,.25)" }} onMouseDown={(event) => event.stopPropagation()}>
            {/* Expanded, with their own scroll so Generate isn't pushed off screen (1.9.46) */}
            <ul className={`thin-scrollbar space-y-1 ${showAll ? "max-h-40 overflow-y-auto pr-1" : ""}`}>
                {visible.map((issue, index) => {
                    const Icon = STYLE[issue.level].icon;
                    return (
                        <li key={`${issue.code}-${index}`} className="flex items-start gap-2">
                            <Icon className="mt-0.5 size-3.5 shrink-0" style={{ color: STYLE[issue.level].color }} />
                            <span className="min-w-0">
                                {issue.level === "auto" ? <span className="mr-1 rounded bg-current/10 px-1 text-[10px] uppercase tracking-wide opacity-70">{t("models.preflight.autoTag")}</span> : null}
                                {t(`models.preflight.${issue.code}`, issue.params)}
                            </span>
                        </li>
                    );
                })}
            </ul>
            {issues.length > 3 ? (
                <button type="button" className="mt-1 text-[11px] underline opacity-70 hover:opacity-100" onClick={() => setShowAll((value) => !value)}>
                    {showAll ? t("models.preflight.showLess") : t("models.preflight.showMore", { count: issues.length - 3 })}
                </button>
            ) : null}
            {hasBlock && suggestions && suggestions.length && onPickModel ? (
                <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t pt-2" style={{ borderColor: "rgba(128,128,128,.25)" }}>
                    <span className="opacity-70">{t("models.preflight.tryInstead")}</span>
                    {suggestions.slice(0, 4).map((model) => (
                        <button key={model} type="button" className="rounded-full border px-2 py-0.5 text-[11px] transition hover:opacity-80" style={{ borderColor: "currentColor" }} onClick={() => onPickModel(model)}>
                            {model}
                        </button>
                    ))}
                </div>
            ) : null}
        </div>
    );
}
