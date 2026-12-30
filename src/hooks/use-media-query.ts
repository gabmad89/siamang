// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
import { useEffect, useState } from "react";

/** Width (px) below which the UI switches to mobile mode (panels as sheets, compact bars). */
export const MOBILE_MAX_WIDTH = 767;
/** Mobile = narrow screen, or mobile in landscape (little height with a touch screen). */
export const MOBILE_QUERY = `(max-width: ${MOBILE_MAX_WIDTH}px), (max-height: 500px) and (pointer: coarse)`;

export function matchesQuery(query: string): boolean {
    return typeof window !== "undefined" && Boolean(window.matchMedia?.(query).matches);
}

export function useMediaQuery(query: string): boolean {
    const [matches, setMatches] = useState(() => matchesQuery(query));
    useEffect(() => {
        const media = window.matchMedia(query);
        const update = () => setMatches(media.matches);
        update();
        media.addEventListener("change", update);
        return () => media.removeEventListener("change", update);
    }, [query]);
    return matches;
}

/** true on mobile screens (≤ 767 px wide, or mobile landscape). */
export function useIsMobile(): boolean {
    return useMediaQuery(MOBILE_QUERY);
}

/** true on touch screens without a mouse (mobile or tablet). */
export function useIsCoarsePointer(): boolean {
    return useMediaQuery("(pointer: coarse)");
}
