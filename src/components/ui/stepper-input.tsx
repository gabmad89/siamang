// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
import { ChevronDown, ChevronUp } from "lucide-react";
import { useEffect, useState } from "react";

import type { CanvasTheme } from "@/lib/canvas-theme";

type Props = {
    value: number;
    min: number;
    max: number;
    step?: number;
    theme: CanvasTheme;
    /** Text after the number (e.g. "images", "s") */
    suffix?: string;
    ariaLabel: string;
    onChange: (value: number) => void;
};

/** Compact numeric field with up/down arrows; a value can be typed directly. */
export function StepperInput({ value, min, max, step = 1, theme, suffix, ariaLabel, onChange }: Props) {
    const [draft, setDraft] = useState(String(value));
    useEffect(() => setDraft(String(value)), [value]);
    const clamp = (next: number) => Math.min(max, Math.max(min, next));
    const commit = (raw: string) => {
        const parsed = Number(raw.replace(",", "."));
        if (!Number.isFinite(parsed)) {
            setDraft(String(value));
            return;
        }
        const next = clamp(parsed);
        setDraft(String(next));
        if (next !== value) onChange(next);
    };
    const nudge = (delta: number) => {
        const next = clamp(Math.round((value + delta) * 100) / 100);
        setDraft(String(next));
        if (next !== value) onChange(next);
    };
    const btn = "grid h-1/2 w-7 place-items-center transition hover:opacity-100 disabled:opacity-25";
    return (
        <div className="flex h-10 w-full items-stretch overflow-hidden rounded-xl border text-sm" style={{ borderColor: theme.node.stroke, color: theme.node.text, background: theme.node.fill }} onMouseDown={(event) => event.stopPropagation()}>
            <input
                type="text"
                inputMode="decimal"
                value={draft}
                aria-label={ariaLabel}
                className="min-w-0 flex-1 bg-transparent px-3 text-center text-base font-medium outline-none"
                style={{ color: theme.node.text, WebkitTextFillColor: theme.node.text }}
                onChange={(event) => setDraft(event.target.value)}
                onBlur={(event) => commit(event.target.value)}
                onKeyDown={(event) => {
                    if (event.key === "Enter") (event.currentTarget as HTMLInputElement).blur();
                    if (event.key === "ArrowUp") {
                        event.preventDefault();
                        nudge(step);
                    }
                    if (event.key === "ArrowDown") {
                        event.preventDefault();
                        nudge(-step);
                    }
                }}
            />
            {suffix ? (
                <span className="flex items-center pr-2 text-xs" style={{ color: theme.node.muted }}>
                    {suffix}
                </span>
            ) : null}
            <div className="flex flex-col border-l" style={{ borderColor: theme.node.stroke }}>
                <button type="button" className={btn} style={{ opacity: 0.7 }} disabled={value >= max} onClick={() => nudge(step)} aria-label="+">
                    <ChevronUp className="size-3.5" />
                </button>
                <button type="button" className={btn} style={{ opacity: 0.7, borderTop: `1px solid ${theme.node.stroke}` }} disabled={value <= min} onClick={() => nudge(-step)} aria-label="−">
                    <ChevronDown className="size-3.5" />
                </button>
            </div>
        </div>
    );
}
