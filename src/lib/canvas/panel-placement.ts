// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Prompt panel placement next to its node (1.9.74). Before, `NodePanelAnchor` measured the anchor's height including its
// padding (16 px below, 64 px above, 0 at the side) and each placement was evaluated with a different height → it jumped between
// “above” and “beside” 60 times per second when pressing Generate. Now the decision is a pure, stable function:
// panel CONTENT height + hysteresis (`slack`, 24 px) so the current placement isn't abandoned over a tiny difference.
export type PanelPlacement = "below" | "above" | "right" | "left";

export type PlacementRect = { top: number; bottom: number; left: number; right: number };

/** Maximum prompt panel width */
export const PANEL_MAX_WIDTH = 600;
/** Minimum width to place it beside the node (1.9.46: narrowed down to 400 px) */
export const PANEL_SIDE_MIN_WIDTH = 400;
/** Canvas header height: the “above” panel can't cover it (1.9.136) */
export const CANVAS_TOP_BAR_HEIGHT = 48;

export type PanelPlacementInput = {
    /** Node rectangle on screen */
    node: PlacementRect;
    /** Visible canvas rectangle */
    bounds: PlacementRect;
    /** Panel content height (without padding) */
    panelHeight: number;
    /** Current placement (for hysteresis) */
    current: PanelPlacement;
    margin?: number;
    slack?: number;
};

export function computePanelPlacement({ node, bounds, panelHeight, current, margin = 12, slack = 24 }: PanelPlacementInput): { placement: PanelPlacement; width: number } {
    const spaceBelow = bounds.bottom - margin - node.bottom - 16;
    const spaceAbove = node.top - 64 - (bounds.top + CANVAS_TOP_BAR_HEIGHT + margin);
    const spaceRight = bounds.right - margin - (node.right + 16);
    const spaceLeft = node.left - 16 - (bounds.left + margin);
    const fits = (placement: PanelPlacement, extra: number) =>
        placement === "below" ? spaceBelow + extra >= panelHeight : placement === "above" ? spaceAbove + extra >= panelHeight : placement === "right" ? spaceRight + extra >= PANEL_SIDE_MIN_WIDTH : spaceLeft + extra >= PANEL_SIDE_MIN_WIDTH;
    // never wider than the canvas (previously a fixed 600 px: in the narrow panel, Generate ended up outside)
    const fullWidth = Math.max(280, Math.min(PANEL_MAX_WIDTH, Math.floor(bounds.right - bounds.left - 2 * margin)));
    const widthFor = (placement: PanelPlacement) => (placement === "right" ? Math.min(PANEL_MAX_WIDTH, Math.floor(spaceRight)) : placement === "left" ? Math.min(PANEL_MAX_WIDTH, Math.floor(spaceLeft)) : fullWidth);
    const currentIsSide = current === "right" || current === "left";
    // the current placement is kept if it still fits (with slack); beside only while it doesn't fit above or below
    if (fits(current, slack) && (!currentIsSide || (!fits("below", 0) && !fits("above", 0)))) return { placement: current, width: widthFor(current) };
    let placement: PanelPlacement;
    if (fits("below", 0)) placement = "below";
    else if (fits("above", 0)) placement = "above";
    else if (fits("right", 0) || fits("left", 0)) placement = spaceRight >= spaceLeft ? (fits("right", 0) ? "right" : "left") : fits("left", 0) ? "left" : "right";
    else placement = spaceBelow >= spaceAbove ? "below" : "above";
    return { placement, width: widthFor(placement) };
}
