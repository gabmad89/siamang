import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { formatCredits, formatElapsed, formatTimeRange } from "@/lib/models/pricing";
import { estimateGenerationTime, type GenerationKind } from "@/stores/use-generation-stats-store";
import type { CanvasNodeData } from "@/types/canvas";

type GenerationProgressProps = {
    node: CanvasNodeData;
    kind: GenerationKind;
    color: string;
    muted: string;
    compact?: boolean;
};

/**
 * Progress of a node that is generating (1.9.37): bar, elapsed time, “≈ 30 s–1.5 min”
 * (measured or approximate), estimated cost and warning “it's taking longer than usual…” when it exceeds
 * 1.5× the expected time. Uses `metadata.generationStartedAt` and `metadata.estimatedCredits`.
 */
export function GenerationProgress({ node, kind, color, muted, compact }: GenerationProgressProps) {
    const { t } = useTranslation();
    const startedAt = node.metadata?.generationStartedAt || 0;
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, []);

    const model = node.metadata?.model || "";
    const { range, measured } = estimateGenerationTime(kind, model, node.metadata?.quality === "high" ? "4k" : node.metadata?.quality === "medium" ? "2k" : "1k");
    const elapsed = startedAt ? now - startedAt : 0;
    const expectedMs = range[1] * 1000;
    // The bar never reaches 100% until it's really done.
    const progress = startedAt ? Math.min(0.95, elapsed / Math.max(1000, expectedMs)) : 0;
    const late = startedAt ? elapsed > expectedMs * 1.5 : false;
    const credits = node.metadata?.estimatedCredits;

    return (
        <div className={`flex w-full flex-col items-center gap-1 px-4 text-center ${compact ? "text-[10px]" : "text-[11px]"}`} style={{ color: muted }}>
            {startedAt ? (
                <div className="h-1 w-full max-w-[160px] overflow-hidden rounded-full" style={{ background: `${color}22` }}>
                    <div className="h-full rounded-full transition-[width] duration-1000" style={{ width: `${Math.round(progress * 100)}%`, background: color }} />
                </div>
            ) : null}
            <div className="tabular-nums">
                {startedAt ? <span style={{ color }}>{formatElapsed(elapsed)}</span> : null}
                {startedAt ? " · " : ""}
                <span title={t(measured ? "canvas.progress.measured" : "canvas.progress.estimated")}>{formatTimeRange(range)}</span>
                {typeof credits === "number" && credits > 0 ? <span> · {formatCredits(credits)}</span> : null}
            </div>
            {late ? <div className="max-w-[220px] leading-snug">{t("canvas.progress.late", { time: formatTimeRange([range[1], range[1] * 3]) })}</div> : null}
        </div>
    );
}
