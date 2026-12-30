import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronRight, Copy, Download, GripHorizontal, Group, Image as ImageIcon, Maximize2, Music2, Pencil, Puzzle, RefreshCw, Star, Trash2, Video } from "lucide-react";

import { canvasThemes } from "@/lib/canvas-theme";
import { formatBytes } from "@/lib/image-utils";
import { getNodeDefinition } from "@/lib/canvas/node-registry";
import { computePanelPlacement, PANEL_MAX_WIDTH, type PanelPlacement } from "@/lib/canvas/panel-placement";
import { buildNodeContext } from "@/lib/canvas/plugin-node-context";
import { useThemeStore } from "@/stores/use-theme-store";
import { CanvasResourceMentionTextarea } from "./canvas-resource-mention-textarea";
import { CanvasVideoPlayer } from "./canvas-video-player";
import { GenerationProgress } from "./canvas-generation-progress";
import { CanvasNodeType, type CanvasNodeData, type CanvasNodeImage, type Position } from "@/types/canvas";
import type { CanvasNodeContext, CanvasPluginHost } from "@/types/canvas-plugin";
import type { CanvasResourceReference } from "@/lib/canvas/canvas-resource-references";
import { useTranslation } from "react-i18next";
import { humanizeProviderError } from "@/lib/models/error-humanizer";
import { suggestCompatibleModels } from "@/lib/models/preflight-from-inputs";
import { useEffectiveConfig } from "@/stores/use-config-store";
import { useIsMobile } from "@/hooks/use-media-query";

type ResizeCorner = "top-left" | "top-right" | "bottom-left" | "bottom-right";
const selectionBlue = "#2f80ff";

type CanvasNodeProps = {
    data: CanvasNodeData;
    scale: number;
    isSelected: boolean;
    isRelated: boolean;
    isFocusRelated: boolean;
    isConnectionTarget: boolean;
    isConnecting: boolean;
    showPanel: boolean;
    showImageInfo: boolean;
    mentionReferences?: CanvasResourceReference[];
    pluginHost?: CanvasPluginHost;
    registryVersion?: number;
    renderPanel?: (node: CanvasNodeData) => ReactNode;
    renderNodeContent?: (node: CanvasNodeData) => ReactNode;
    groupChildCount?: number;
    isGroupDropTarget?: boolean;
    batchExpanded?: boolean;
    onMouseDown: (event: React.MouseEvent, nodeId: string) => void;
    onSelectCapture?: (event: React.MouseEvent, nodeId: string) => void;
    onHoverStart: (nodeId: string) => void;
    onHoverEnd: (nodeId: string) => void;
    onConnectStart: (event: React.MouseEvent, nodeId: string, handleType: "source" | "target") => void;
    onResizeStart: (nodeId: string) => void;
    onResize: (nodeId: string, width: number, height: number, position?: Position) => void;
    onResizeEnd: (nodeId: string) => void;
    onContentChange: (nodeId: string, content: string) => void;
    onTitleChange: (nodeId: string, title: string) => void;
    onToggleBatch?: (nodeId: string) => void;
    onSetBatchPrimary?: (nodeId: string, imageId: string) => void;
    onDuplicateBatchImage?: (node: CanvasNodeData, imageId: string) => void;
    onDownloadBatchImage?: (node: CanvasNodeData, imageId: string) => void;
    onRetryBatchImage?: (node: CanvasNodeData, imageId: string) => void;
    onDeleteBatchImage?: (nodeId: string, imageId: string) => void;
    onRetry?: (node: CanvasNodeData) => void;
    /** Retry with another model (compatible model suggestion after an error) */
    onRetryWithModel?: (node: CanvasNodeData, model: string) => void;
    onGenerateImage?: (node: CanvasNodeData) => void;
    onViewImage?: (node: CanvasNodeData, imageId?: string) => void;
    onContextMenu: (event: React.MouseEvent, nodeId: string) => void;
};

type NodeContentRendererProps = {
    node: CanvasNodeData;
    theme: (typeof canvasThemes)[keyof typeof canvasThemes];
    isEditingContent: boolean;
    textareaRef: React.RefObject<HTMLTextAreaElement | null>;
    isBatchRoot: boolean;
    batchCount: number;
    batchExpanded: boolean;
    renderNodeContent?: (node: CanvasNodeData) => ReactNode;
    pluginContext?: CanvasNodeContext | null;
    onContentChange: (nodeId: string, content: string) => void;
    onStopEditing: () => void;
    mentionReferences: CanvasResourceReference[];
    onRetry?: (node: CanvasNodeData) => void;
    onRetryWithModel?: (node: CanvasNodeData, model: string) => void;
    onGenerateImage?: (node: CanvasNodeData) => void;
    onToggleBatch?: () => void;
    onSetBatchPrimary?: (imageId: string) => void;
    onDuplicateBatchImage?: (imageId: string) => void;
    onDownloadBatchImage?: (imageId: string) => void;
    onRetryBatchImage?: (imageId: string) => void;
    onDeleteBatchImage?: (imageId: string) => void;
    onViewBatchImage?: (imageId: string) => void;
    /** Opens the fullscreen viewer (video player's expand button) */
    onExpand?: () => void;
    groupChildCount: number;
    /** Requests renaming the node (pencil and double click on the group header) */
    onRenameRequest?: () => void;
};

export const CanvasNode = React.memo(function CanvasNode({
    data,
    scale,
    isSelected,
    isRelated,
    isFocusRelated,
    isConnectionTarget,
    isConnecting,
    showPanel,
    showImageInfo,
    mentionReferences = [],
    pluginHost,
    renderPanel,
    renderNodeContent,
    groupChildCount = 0,
    isGroupDropTarget = false,
    batchExpanded = false,
    onMouseDown,
    onSelectCapture,
    onHoverStart,
    onHoverEnd,
    onConnectStart,
    onResizeStart,
    onResize,
    onResizeEnd,
    onContentChange,
    onTitleChange,
    onToggleBatch,
    onSetBatchPrimary,
    onDuplicateBatchImage,
    onDownloadBatchImage,
    onRetryBatchImage,
    onDeleteBatchImage,
    onRetry,
    onRetryWithModel,
    onGenerateImage,
    onViewImage,
    onContextMenu,
}: CanvasNodeProps) {
    const theme = canvasThemes[useThemeStore((state) => state.theme)];
    const { t } = useTranslation();
    const [hovered, setHovered] = useState(false);
    const definition = getNodeDefinition(data.type);
    const pluginContext = useMemo<CanvasNodeContext | null>(() => (pluginHost ? buildNodeContext(pluginHost, data, theme, scale, isSelected) : null), [pluginHost, data, theme, scale, isSelected]);
    const [isEditingContent, setIsEditingContent] = useState(false);
    const [isEditingTitle, setIsEditingTitle] = useState(false);
    const [titleDraft, setTitleDraft] = useState(data.title || "");
    const hasImageContent = data.type === CanvasNodeType.Image && Boolean(data.metadata?.content);
    const hasVideoContent = data.type === CanvasNodeType.Video && Boolean(data.metadata?.content);
    const hasAudioContent = data.type === CanvasNodeType.Audio && Boolean(data.metadata?.content);
    const isGroup = data.type === CanvasNodeType.Group;
    const batchCount = data.type === CanvasNodeType.Image ? data.metadata?.images?.length || 0 : 0;
    const isBatchRoot = batchCount > 1;
    // Time of the last click on an image/video: the native double click is lost when the first click opens
    // the prompt panel on top, so the second press is detected manually (< 450 ms)
    const lastClickRef = useRef(0);

    // Renaming from outside: context menu “Rename” or F2 with the node selected
    useEffect(() => {
        const handleRename = (event: Event) => {
            if ((event as CustomEvent<string>).detail === data.id) setIsEditingTitle(true);
        };
        window.addEventListener("utopia:rename-node", handleRename);
        return () => window.removeEventListener("utopia:rename-node", handleRename);
    }, [data.id]);
    // Nodes with the interaction/move toggle ignore content pointer events in move mode and allow interaction in interactive mode.
    // forceInteractive states such as editing stay interactive, as do empty nodes so their upload and generation actions remain usable.
    const supportsInteractionToggle = Boolean(definition?.interactionToggle);
    const forceInteractive = supportsInteractionToggle ? Boolean(definition?.forceInteractive?.(data)) : false;
    const contentInteractive = !supportsInteractionToggle || forceInteractive || !data.metadata?.content ? true : Boolean(data.metadata?.interactive);
    // Transparent nodes such as SVGs blend into the canvas while retaining outlines for selected or related states.
    const transparentBg = Boolean(definition?.transparentBackground);
    const isActive = isConnectionTarget || isSelected || isFocusRelated;
    const imageBorderColor = isActive ? selectionBlue : isRelated ? theme.node.muted : "transparent";
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const titleInputRef = useRef<HTMLInputElement>(null);
    const resizeRef = useRef({
        isResizing: false,
        corner: "bottom-right" as ResizeCorner,
        startX: 0,
        startY: 0,
        startLeft: 0,
        startTop: 0,
        startWidth: 0,
        startHeight: 0,
        keepRatio: false,
        ratio: 1,
    });

    useEffect(() => {
        setTitleDraft(data.title || "");
    }, [data.title]);

    useEffect(() => {
        if (!isEditingTitle) return;
        titleInputRef.current?.focus();
        titleInputRef.current?.select();
    }, [isEditingTitle]);

    const finishTitleEditing = useCallback(() => {
        const title = titleDraft.trim() || data.title || t("canvas.node.untitled");
        setTitleDraft(title);
        setIsEditingTitle(false);
        if (title !== data.title) onTitleChange(data.id, title);
    }, [data.id, data.title, onTitleChange, t, titleDraft]);

    useEffect(() => {
        if (!isEditingTitle) return;
        const handleOutsidePointerDown = (event: PointerEvent) => {
            const target = event.target;
            if (target instanceof Node && titleInputRef.current?.contains(target)) return;
            finishTitleEditing();
        };
        window.addEventListener("pointerdown", handleOutsidePointerDown, true);
        return () => window.removeEventListener("pointerdown", handleOutsidePointerDown, true);
    }, [finishTitleEditing, isEditingTitle]);

    useEffect(() => {
        const textarea = textareaRef.current;
        if (!textarea) return;

        const handleWheel = (event: WheelEvent) => event.stopPropagation();
        textarea.addEventListener("wheel", handleWheel, { passive: false });
        return () => textarea.removeEventListener("wheel", handleWheel);
    }, [data.type, isEditingContent]);

    useEffect(() => {
        if (!isEditingContent) return;
        const textarea = textareaRef.current;
        textarea?.focus();
        textarea?.setSelectionRange(textarea.value.length, textarea.value.length);
    }, [isEditingContent]);

    useEffect(() => {
        if (!isEditingContent) return;

        const handleOutsidePointerDown = (event: PointerEvent) => {
            const target = event.target;
            if (!(target instanceof Node)) return;
            if (isEditingContent && textareaRef.current?.contains(target)) return;

            setIsEditingContent(false);
        };

        window.addEventListener("pointerdown", handleOutsidePointerDown, true);
        return () => window.removeEventListener("pointerdown", handleOutsidePointerDown, true);
    }, [isEditingContent]);

    const handleResizeMove = useCallback(
        (event: MouseEvent) => {
            if (!resizeRef.current.isResizing) return;

            const dx = (event.clientX - resizeRef.current.startX) / scale;
            const dy = (event.clientY - resizeRef.current.startY) / scale;
            const minWidth = 220;
            const minHeight = 160;
            const startRight = resizeRef.current.startLeft + resizeRef.current.startWidth;
            const startBottom = resizeRef.current.startTop + resizeRef.current.startHeight;
            const fromLeft = resizeRef.current.corner.includes("left");
            const fromTop = resizeRef.current.corner.includes("top");
            const rawWidth = Math.max(minWidth, resizeRef.current.startWidth + (fromLeft ? -dx : dx));
            const rawHeight = Math.max(minHeight, resizeRef.current.startHeight + (fromTop ? -dy : dy));
            let width = rawWidth;
            let height = rawHeight;
            if (resizeRef.current.keepRatio) {
                const ratio = resizeRef.current.ratio;
                if (Math.abs(dx) >= Math.abs(dy)) {
                    height = width / ratio;
                } else {
                    width = height * ratio;
                }
                if (height < minHeight) {
                    height = minHeight;
                    width = height * ratio;
                }
                if (width < minWidth) {
                    width = minWidth;
                    height = width / ratio;
                }
            }

            onResize(data.id, width, height, {
                x: fromLeft ? startRight - width : resizeRef.current.startLeft,
                y: fromTop ? startBottom - height : resizeRef.current.startTop,
            });
        },
        [data.id, onResize, scale],
    );

    const handleResizeUp = useCallback(() => {
        resizeRef.current.isResizing = false;
        window.removeEventListener("pointermove", handleResizeMove);
        window.removeEventListener("pointerup", handleResizeUp);
        window.removeEventListener("pointercancel", handleResizeUp);
        onResizeEnd(data.id);
    }, [data.id, handleResizeMove, onResizeEnd]);

    const handleResizeMouseDown = (event: React.PointerEvent, corner: ResizeCorner) => {
        event.stopPropagation();
        event.preventDefault();
        onResizeStart(data.id);
        resizeRef.current = {
            isResizing: true,
            corner,
            startX: event.clientX,
            startY: event.clientY,
            startLeft: data.position.x,
            startTop: data.position.y,
            startWidth: data.width,
            startHeight: data.height,
            keepRatio: (data.type === CanvasNodeType.Image && !data.metadata?.freeResize) || data.type === CanvasNodeType.Video || Boolean(definition?.keepAspectRatio?.(data)),
            ratio: (data.metadata?.naturalWidth || data.width) / (data.metadata?.naturalHeight || data.height || 1),
        };
        window.addEventListener("pointermove", handleResizeMove);
        window.addEventListener("pointerup", handleResizeUp);
        window.addEventListener("pointercancel", handleResizeUp);
    };

    useEffect(() => {
        return () => {
            window.removeEventListener("pointermove", handleResizeMove);
            window.removeEventListener("pointerup", handleResizeUp);
        window.removeEventListener("pointercancel", handleResizeUp);
        };
    }, [handleResizeMove, handleResizeUp]);

    return (
        <div
            data-node-id={data.id}
            className={`node-element group/node absolute flex select-none flex-col transition-shadow duration-200 ${isGroup ? "z-[5]" : isSelected ? "z-50" : "z-10"} ${isSelected ? "is-selected" : ""}`}
            style={{
                transform: `translate(${data.position.x}px, ${data.position.y}px)`,
                width: data.width,
                height: data.height,
                transition: "box-shadow 200ms ease",
                contain: "layout style",
            }}
            onMouseEnter={() => {
                setHovered(true);
                onHoverStart(data.id);
            }}
            onMouseLeave={() => {
                setHovered(false);
                onHoverEnd(data.id);
            }}
            onPointerDownCapture={(event) => onSelectCapture?.(event, data.id)}
            onContextMenu={(event) => onContextMenu(event, data.id)}
        >
            {(isSelected || hovered || isEditingTitle) && (
                <div className="absolute left-3 top-[-28px] z-[65] max-w-[calc(100%-24px)]" onMouseDown={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()}>
                    {isEditingTitle ? (
                        <input
                            ref={titleInputRef}
                            value={titleDraft}
                            maxLength={64}
                            className="h-6 max-w-full border-0 border-b border-dashed bg-transparent px-0 text-left text-xs font-medium outline-none"
                            style={{ borderColor: theme.node.muted, color: theme.node.text }}
                            onChange={(event) => setTitleDraft(event.target.value)}
                            onBlur={finishTitleEditing}
                            onKeyDown={(event) => {
                                if (event.key === "Enter") finishTitleEditing();
                                if (event.key === "Escape") {
                                    setTitleDraft(data.title || "");
                                    setIsEditingTitle(false);
                                }
                            }}
                        />
                    ) : (
                        <button
                            type="button"
                            className="block max-w-full truncate border-b border-dashed border-transparent px-0 py-0.5 text-left text-xs font-medium opacity-75 transition hover:border-current hover:opacity-100"
                            style={{ color: theme.node.text }}
                            title={t("canvas.node.renameHint")}
                            onDoubleClick={(event) => {
                                event.stopPropagation();
                                setIsEditingTitle(true);
                            }}
                        >
                            {data.title || t("canvas.node.untitled")}
                        </button>
                    )}
                </div>
            )}

            <div
                className="relative h-full w-full overflow-visible rounded-3xl border-2"
                style={{
                    background: isGroup ? `${theme.toolbar.panel}66` : hasImageContent || hasVideoContent || transparentBg ? "transparent" : theme.node.fill,
                    borderColor: isGroup ? (isGroupDropTarget || isActive ? selectionBlue : theme.node.stroke) : hasImageContent ? imageBorderColor : isActive ? selectionBlue : isRelated ? theme.node.muted : transparentBg ? "transparent" : theme.node.stroke,
                    borderStyle: isGroup ? "dashed" : "solid",
                    boxShadow: isGroupDropTarget ? `0 0 0 2px ${selectionBlue}66, inset 0 0 0 999px ${selectionBlue}10` : isActive ? `0 0 0 1px ${selectionBlue}55` : isRelated ? `0 0 0 1px ${theme.node.muted}55, 0 18px 48px rgba(0,0,0,.14)` : undefined,
                }}
                onPointerDown={(event) => {
                    // Viewer on double click (1.9.35): the first click selects the node and opens the prompt panel, which may
                    // sit on top and keep the native `dblclick`. A second press within < 450 ms is detected, also if it
                    // lands on this node's panel (`data-canvas-prompt-panel`).
                    if (((data.type === CanvasNodeType.Image && hasImageContent) || (data.type === CanvasNodeType.Video && hasVideoContent)) && event.button === 0 && onViewImage && !(event.target instanceof Element && event.target.closest("button, input, textarea, [data-canvas-no-view]"))) {
                        const now = Date.now();
                        if (now - lastClickRef.current < 450) {
                            lastClickRef.current = 0;
                            event.preventDefault();
                            event.stopPropagation();
                            onViewImage(data);
                            return;
                        }
                        lastClickRef.current = now;
                        const handleSecondPress = (next: PointerEvent) => {
                            cleanup();
                            if (next.button !== 0 || Date.now() - lastClickRef.current >= 450) return;
                            const target = next.target instanceof Element ? next.target : null;
                            if (!target || !(target.closest(`[data-node-id="${data.id}"]`) || target.closest(`[data-canvas-prompt-panel="${data.id}"]`))) return;
                            lastClickRef.current = 0;
                            next.preventDefault();
                            next.stopPropagation();
                            if (next.pointerType === "touch") {
                                // Touch: opens when the finger is lifted (otherwise the “click” of that tap would close the viewer just opened)
                                window.addEventListener("pointerup", () => window.setTimeout(() => onViewImage(data), 80), { once: true });
                                return;
                            }
                            onViewImage(data);
                        };
                        const timer = window.setTimeout(() => cleanup(), 450);
                        const cleanup = () => {
                            window.clearTimeout(timer);
                            document.removeEventListener("pointerdown", handleSecondPress, true);
                        };
                        document.addEventListener("pointerdown", handleSecondPress, true);
                    }
                    onMouseDown(event, data.id);
                }}
                onDoubleClick={(event) => {
                    if (definition?.onDoubleClick && pluginContext) {
                        if (definition.onDoubleClick(pluginContext)) event.stopPropagation();
                        return;
                    }
                    if ((data.type === CanvasNodeType.Image && hasImageContent) || (data.type === CanvasNodeType.Video && hasVideoContent)) {
                        event.stopPropagation();
                        onViewImage?.(data);
                        return;
                    }
                    if (data.type !== CanvasNodeType.Text) return;
                    event.stopPropagation();
                    setIsEditingContent(true);
                }}
            >
                <div
                    className={`relative flex h-full w-full items-center justify-center rounded-[inherit] ${isBatchRoot ? "overflow-visible" : "overflow-hidden"}`}
                    style={
                        {
                            background: isGroup ? "transparent" : hasImageContent || hasVideoContent || transparentBg ? "transparent" : theme.node.fill,
                            pointerEvents: contentInteractive ? undefined : "none",
                        } as React.CSSProperties
                    }
                >
                    <NodeContent
                        node={data}
                        theme={theme}
                        isEditingContent={isEditingContent}
                        textareaRef={textareaRef}
                        isBatchRoot={isBatchRoot}
                        batchCount={batchCount}
                        batchExpanded={batchExpanded}
                        renderNodeContent={renderNodeContent}
                        pluginContext={pluginContext}
                        mentionReferences={mentionReferences}
                        onContentChange={onContentChange}
                        onStopEditing={() => setIsEditingContent(false)}
                        onRetry={onRetry}
                        onRetryWithModel={onRetryWithModel}
                        onGenerateImage={onGenerateImage}
                        onToggleBatch={() => onToggleBatch?.(data.id)}
                        onSetBatchPrimary={(imageId) => onSetBatchPrimary?.(data.id, imageId)}
                        onDuplicateBatchImage={(imageId) => onDuplicateBatchImage?.(data, imageId)}
                        onDownloadBatchImage={(imageId) => onDownloadBatchImage?.(data, imageId)}
                        onRetryBatchImage={(imageId) => onRetryBatchImage?.(data, imageId)}
                        onDeleteBatchImage={(imageId) => onDeleteBatchImage?.(data.id, imageId)}
                        onViewBatchImage={(imageId) => onViewImage?.(data, imageId)}
                        onExpand={onViewImage ? () => onViewImage(data) : undefined}
                        groupChildCount={groupChildCount}
                        onRenameRequest={() => setIsEditingTitle(true)}
                    />
                </div>

                {data.type === CanvasNodeType.Image && data.metadata?.referenceRole ? (
                    <span className="pointer-events-none absolute left-2 top-2 z-20 inline-flex max-w-[70%] items-center gap-1 truncate rounded-full px-2 py-0.5 text-[10px] font-medium shadow-sm backdrop-blur-md" style={{ background: "var(--brand)", color: "var(--brand-foreground)" }} title={`${t(`canvas.refRole.${data.metadata.referenceRole}`)}${data.metadata.referenceSubject ? ` · ${data.metadata.referenceSubject}` : ""}`}>
                        {t(`canvas.refRole.${data.metadata.referenceRole}`)}
                        {data.metadata.referenceSubject ? <span className="truncate opacity-80">· {data.metadata.referenceSubject}</span> : null}
                    </span>
                ) : null}
                {data.metadata?.variationIndex && data.metadata?.variationCount && !data.metadata?.referenceRole ? (
                    <span className="pointer-events-none absolute left-2 top-2 z-20 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-medium text-white shadow-sm backdrop-blur-md" title={data.metadata.variationOf}>
                        {t("canvas.variations.badge", { index: data.metadata.variationIndex, count: data.metadata.variationCount })}
                    </span>
                ) : null}
                {/* “Enlarge” also on batches (below the “N images” button) */}
                {hasImageContent && onViewImage ? (
                    <button
                        type="button"
                        className={`absolute right-2 z-20 flex size-8 items-center justify-center rounded-full bg-black/55 text-white shadow-md backdrop-blur-sm transition hover:bg-black/75 ${isBatchRoot ? "top-12" : "top-2"} ${hovered || isSelected ? "opacity-100" : "opacity-0"}`}
                        aria-label={t("canvas.node.expand")}
                        title={t("canvas.node.expand")}
                        data-canvas-no-zoom
                        onMouseDown={(event) => event.stopPropagation()}
                        onPointerDown={(event) => event.stopPropagation()}
                        onDoubleClick={(event) => event.stopPropagation()}
                        onClick={(event) => {
                            event.stopPropagation();
                            onViewImage(data);
                        }}
                    >
                        <Maximize2 className="size-4" />
                    </button>
                ) : null}

                {showImageInfo && hasImageContent ? <ImageInfoBar node={data} /> : null}

                {!isGroup && !hasImageContent && !hasVideoContent && !hasAudioContent ? <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12" style={{ background: `linear-gradient(to top, ${theme.canvas.background}66, transparent)` }} /> : null}

                <ResizeHandle corner="top-left" onPointerDown={handleResizeMouseDown} />
                <ResizeHandle corner="top-right" onPointerDown={handleResizeMouseDown} />
                <ResizeHandle corner="bottom-left" onPointerDown={handleResizeMouseDown} />
                <ResizeHandle corner="bottom-right" onPointerDown={handleResizeMouseDown} />
            </div>

            {!isGroup ? <ConnectionHandleDot side="left" visible={hovered || isSelected || isConnecting} onPointerDown={(event) => onConnectStart(event, data.id, "target")} /> : null}
            {!isGroup ? <ConnectionHandleDot side="right" visible={(definition?.hasSourceHandle ?? true) && data.type !== CanvasNodeType.Config && (hovered || isSelected || isConnecting)} onPointerDown={(event) => onConnectStart(event, data.id, "source")} /> : null}

            {showPanel && !isGroup && renderPanel ? <NodePanelAnchor scale={scale}>{renderPanel(data)}</NodePanelAnchor> : null}
        </div>
    );
});

function NodeContent(props: NodeContentRendererProps) {
    if (props.node.type === CanvasNodeType.Config && props.renderNodeContent) return props.renderNodeContent(props.node);
    if (props.isBatchRoot) return <ImageNodeContent {...props} />;
    if (props.node.metadata?.status === "loading") return <LoadingContent theme={props.theme} node={props.node} />;
    if (props.node.metadata?.status === "error") return <ErrorContent node={props.node} theme={props.theme} onRetry={props.onRetry} onRetryWithModel={props.onRetryWithModel} mentionReferences={props.mentionReferences} />;

    const Renderer = nodeContentRenderers[props.node.type as CanvasNodeType];
    if (Renderer) return <Renderer {...props} />;

    // Render plugin nodes with their registered renderer, or show the missing-plugin placeholder.
    const definition = getNodeDefinition(props.node.type);
    if (definition?.Content && props.pluginContext) {
        const PluginContent = definition.Content;
        return <PluginContent ctx={props.pluginContext} />;
    }
    return <MissingPluginContent theme={props.theme} type={props.node.type} />;
}

const nodeContentRenderers = {
    [CanvasNodeType.Text]: TextContent,
    [CanvasNodeType.Image]: ImageNodeContent,
    [CanvasNodeType.Config]: EmptyImageContent,
    [CanvasNodeType.Video]: VideoNodeContent,
    [CanvasNodeType.Audio]: AudioNodeContent,
    [CanvasNodeType.Group]: GroupNodeContent,
} satisfies Record<CanvasNodeType, (props: NodeContentRendererProps) => ReactNode>;

function GroupNodeContent({ node, theme, groupChildCount, onRenameRequest }: NodeContentRendererProps) {
    const { t } = useTranslation();
    // Compact header with the group name (“Grupo 1”), the node count and a pencil; the dotted inner rectangle
    // that covered the children is no longer drawn (1.9.39)
    return (
        <div className="pointer-events-none flex h-full w-full flex-col p-3">
            <div
                className="pointer-events-auto flex h-8 max-w-full items-center gap-2 self-start rounded-full pl-1 pr-2 text-sm font-semibold shadow-sm"
                style={{ background: theme.toolbar.panel, color: theme.node.text, border: `1px solid ${theme.toolbar.border}` }}
                onDoubleClick={(event) => {
                    event.stopPropagation();
                    onRenameRequest?.();
                }}
                title={t("canvas.node.renameHint")}
            >
                <span className="grid size-6 shrink-0 place-items-center rounded-full" style={{ background: theme.toolbar.activeBg, color: theme.node.muted }}>
                    <Group className="size-3.5" />
                </span>
                <span className="min-w-0 truncate">{node.title || t("canvas.node.group")}</span>
                <span className="shrink-0 rounded-full px-1.5 text-[10px] font-medium" style={{ background: theme.node.fill, color: theme.node.muted }}>
                    {groupChildCount}
                </span>
                {onRenameRequest ? (
                    <button
                        type="button"
                        className="grid size-5 shrink-0 place-items-center rounded-full opacity-60 hover:opacity-100"
                        style={{ color: theme.node.muted }}
                        aria-label={t("canvas.group.rename")}
                        title={t("canvas.group.rename")}
                        onMouseDown={(event) => event.stopPropagation()}
                        onPointerDown={(event) => event.stopPropagation()}
                        onClick={(event) => {
                            event.stopPropagation();
                            onRenameRequest();
                        }}
                    >
                        <Pencil className="size-3" />
                    </button>
                ) : null}
            </div>
        </div>
    );
}

function LoadingContent({ theme, node }: Pick<NodeContentRendererProps, "theme"> & { node?: CanvasNodeData }) {
    const { t } = useTranslation();
    const kind = node?.type === CanvasNodeType.Video ? "video" : node?.type === CanvasNodeType.Audio ? "audio" : node?.type === CanvasNodeType.Image ? "image" : "text";
    return (
        <div className="flex h-full w-full flex-col items-center justify-center gap-3" style={{ color: theme.node.activeStroke }}>
            <div className="size-10 animate-spin rounded-full border-2" style={{ borderColor: theme.node.stroke, borderTopColor: theme.node.activeStroke }} />
            <span className="text-[10px] tracking-[0.2em]">{t("canvas.node.generating")}</span>
            {node && kind !== "text" ? <GenerationProgress node={node} kind={kind} color={theme.node.activeStroke} muted={theme.node.muted} /> : null}
        </div>
    );
}

function ErrorContent({ node, theme, onRetry, onRetryWithModel, mentionReferences }: Pick<NodeContentRendererProps, "node" | "theme" | "onRetry" | "onRetryWithModel" | "mentionReferences">) {
    const { t } = useTranslation();
    const config = useEffectiveConfig();
    const raw = node.metadata?.errorDetails || "";
    const human = useMemo(() => humanizeProviderError(raw), [raw]);
    const kind = node.type === CanvasNodeType.Video ? "video" : node.type === CanvasNodeType.Image ? "image" : null;
    const suggestions = useMemo(() => {
        if (!kind || !human?.suggestModels) return [];
        const refs = { images: mentionReferences.filter((r) => r.kind === "image").length, videos: mentionReferences.filter((r) => r.kind === "video").length, audios: mentionReferences.filter((r) => r.kind === "audio").length };
        return suggestCompatibleModels({ ...config, model: node.metadata?.model || config.model }, kind, refs, node.metadata?.model).slice(0, 3);
    }, [config, human, kind, mentionReferences, node.metadata?.model]);
    const [showRaw, setShowRaw] = useState(false);
    const pick = (name: string) => {
        const full = config.channels.flatMap((channel) => channel.models.filter((model) => model.capability === kind).map((model) => ({ id: `${channel.id}::${model.name}`, name: model.name }))).find((model) => model.name.toLowerCase() === name.toLowerCase());
        if (full) onRetryWithModel?.(node, full.id);
    };
    return (
        <div className="flex max-w-[280px] flex-col items-center gap-2.5 px-5 text-center" onMouseDown={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()}>
            {human ? (
                <>
                    <div className="text-xs font-semibold leading-5 text-red-600 dark:text-red-300">{t(`models.errors.${human.code}.title`, human.params)}</div>
                    <div className="text-[11px] leading-4 opacity-80" style={{ color: theme.node.text }}>{t(`models.errors.${human.code}.hint`, human.params)}</div>
                    {raw ? (
                        <button type="button" className="text-[10px] underline opacity-50 hover:opacity-90" style={{ color: theme.node.text }} onClick={(event) => { event.stopPropagation(); setShowRaw((value) => !value); }}>
                            {showRaw ? t("models.errors.hideRaw") : t("models.errors.showRaw")}
                        </button>
                    ) : null}
                    {showRaw ? <div className="max-h-24 overflow-auto text-[10px] leading-4 opacity-60" style={{ color: theme.node.text }}>{raw}</div> : null}
                </>
            ) : (
                <div className="text-xs font-medium leading-5 text-red-600 dark:text-red-300">{raw || t("canvas.node.failed")}</div>
            )}
            <div className="flex flex-wrap items-center justify-center gap-1.5">
                <button
                    type="button"
                    className="inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition hover:scale-[1.02]"
                    style={{ background: theme.toolbar.panel, borderColor: theme.toolbar.border, color: theme.node.text }}
                    onClick={(event) => {
                        event.stopPropagation();
                        onRetry?.(node);
                    }}
                    onMouseDown={(event) => event.stopPropagation()}
                    onPointerDown={(event) => event.stopPropagation()}
                >
                    <RefreshCw className="size-3.5" />
                    {t("canvas.node.retry")}
                </button>
                {suggestions.map((name) => (
                    <button
                        key={name}
                        type="button"
                        title={t("models.errors.retryWith", { model: name })}
                        className="inline-flex h-8 max-w-[150px] items-center gap-1 truncate rounded-full border px-2.5 text-[11px] transition hover:scale-[1.02]"
                        style={{ borderColor: theme.toolbar.border, color: theme.node.text }}
                        onClick={(event) => {
                            event.stopPropagation();
                            pick(name);
                        }}
                        onMouseDown={(event) => event.stopPropagation()}
                        onPointerDown={(event) => event.stopPropagation()}
                    >
                        <span className="truncate">{name}</span>
                    </button>
                ))}
            </div>
            {suggestions.length ? <div className="text-[10px] opacity-60" style={{ color: theme.node.text }}>{t("models.errors.suggestionsHint")}</div> : null}
        </div>
    );
}

function MissingPluginContent({ theme, type }: Pick<NodeContentRendererProps, "theme"> & { type: string }) {
    const { t } = useTranslation();
    return (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-4 text-center" style={{ color: theme.node.placeholder }}>
            <Puzzle className="size-7 opacity-40" />
            <span className="text-sm">{t("canvas.node.missingPlugin")}</span>
            <span className="text-[11px] opacity-70">{t("canvas.node.missingPluginDescription", { type })}</span>
        </div>
    );
}

function TextContent({ node, theme, isEditingContent, textareaRef, mentionReferences, onContentChange, onStopEditing, onGenerateImage }: NodeContentRendererProps) {
    const { t } = useTranslation();
    const fontSize = node.metadata?.fontSize || 14;
    const textStyle = { fontSize: `${fontSize}px`, lineHeight: `${Math.round(fontSize * 1.65)}px`, color: theme.node.text, boxSizing: "border-box" } as React.CSSProperties;

    return (
        // pt-12: the “Crear imagen” button no longer covers the text (1.9.136)
        <div className="flex h-full w-full flex-col overflow-hidden pt-12">
            <button
                type="button"
                className="absolute right-3 top-2.5 z-20 inline-flex h-8 items-center gap-1 rounded-full border px-2.5 text-xs font-medium opacity-85 backdrop-blur-md transition hover:scale-[1.02] hover:opacity-100"
                style={{ background: `${theme.toolbar.panel}dd`, borderColor: theme.node.stroke, color: theme.node.text }}
                onClick={(event) => {
                    event.stopPropagation();
                    onGenerateImage?.(node);
                }}
                onMouseDown={(event) => event.stopPropagation()}
                onPointerDown={(event) => event.stopPropagation()}
                title={t("canvas.node.generateImage")}
                aria-label={t("canvas.node.generateImage")}
            >
                <ImageIcon className="size-3.5" />
                {t("canvas.node.generateImageShort")}
            </button>
            {isEditingContent ? (
                <CanvasResourceMentionTextarea
                    ref={textareaRef}
                    className="thin-scrollbar block h-full w-full resize-none overflow-y-auto whitespace-pre-wrap break-words border-none bg-transparent pl-4 pr-4 pt-0 pb-4 m-0 font-mono outline-none select-text appearance-none"
                    style={textStyle}
                    value={node.metadata?.content || ""}
                    references={mentionReferences}
                    highlightLabels={false}
                    onChange={(value) => onContentChange(node.id, value)}
                    onBlur={onStopEditing}
                    onKeyDown={(event) => {
                        if (event.key === "Escape") onStopEditing();
                    }}
                    onMouseDown={(event) => event.stopPropagation()}
                    onPointerDown={(event) => event.stopPropagation()}
                    onWheel={(event) => event.stopPropagation()}
                />
            ) : (
                <div
                    className="thin-scrollbar block h-full w-full overflow-y-auto whitespace-pre-wrap break-words bg-transparent pl-4 pr-4 pt-0 pb-4 font-mono"
                    style={textStyle}
                    onWheel={(event) => event.stopPropagation()}
                >
                    {node.metadata?.content || <span style={{ color: theme.node.placeholder }}>{t("canvas.node.editText")}</span>}
                </div>
            )}
        </div>
    );
}

function ImageNodeContent(props: NodeContentRendererProps) {
    if (!props.node.metadata?.content && !props.isBatchRoot) return <EmptyImageContent {...props} />;

    return (
        <ImageContent
            node={props.node}
            batchExpanded={props.batchExpanded}
            onToggleBatch={props.onToggleBatch}
            onSetBatchPrimary={props.onSetBatchPrimary}
            onDuplicateBatchImage={props.onDuplicateBatchImage}
            onDownloadBatchImage={props.onDownloadBatchImage}
            onRetryBatchImage={props.onRetryBatchImage}
            onDeleteBatchImage={props.onDeleteBatchImage}
            onViewBatchImage={props.onViewBatchImage}
        />
    );
}

function EmptyImageContent({ theme }: NodeContentRendererProps) {
    const { t } = useTranslation();
    return (
        <div className="flex h-full w-full flex-col items-center justify-center gap-3" style={{ color: theme.node.placeholder }}>
            <div className="flex size-14 items-center justify-center rounded-2xl" style={{ background: theme.toolbar.activeBg }}>
                <ImageIcon className="size-6 opacity-30" />
            </div>
            <span className="text-[10px] tracking-[0.18em] opacity-50">{t("canvas.node.emptyImage")}</span>
        </div>
    );
}

function VideoNodeContent({ node, theme, onExpand }: NodeContentRendererProps) {
    const { t } = useTranslation();
    if (!node.metadata?.content)
        return (
            <div className="flex h-full w-full flex-col items-center justify-center gap-3" style={{ color: theme.node.placeholder }}>
                <Video className="size-7 opacity-35" />
                <span className="text-sm">{t("canvas.node.emptyVideo")}</span>
            </div>
        );
    // Custom controls: the native fullscreen button doesn't work inside the canvas; "ampliar" opens the Utopia viewer
    return <CanvasVideoPlayer src={node.metadata.content} onExpand={onExpand} />;
}

function AudioNodeContent({ node, theme }: NodeContentRendererProps) {
    const { t } = useTranslation();
    if (!node.metadata?.content)
        return (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2" style={{ color: theme.node.placeholder }}>
                <Music2 className="size-7 opacity-35" />
                <span className="text-sm">{t("canvas.node.emptyAudio")}</span>
            </div>
        );
    return (
        <div className="flex h-full w-full flex-col justify-center gap-3 px-4" style={{ background: theme.node.fill, color: theme.node.text }}>
            <div className="flex min-w-0 items-center gap-2 text-sm opacity-70">
                <Music2 className="size-4 shrink-0" />
                <span className="truncate">{t("canvas.node.audio")}</span>
            </div>
            <audio src={node.metadata.content} controls className="w-full" data-canvas-no-zoom />
        </div>
    );
}

function ImageContent({
    node,
    batchExpanded,
    onToggleBatch,
    onSetBatchPrimary,
    onDuplicateBatchImage,
    onDownloadBatchImage,
    onRetryBatchImage,
    onDeleteBatchImage,
    onViewBatchImage,
}: {
    node: CanvasNodeData;
    batchExpanded: boolean;
    onToggleBatch?: () => void;
    onSetBatchPrimary?: (imageId: string) => void;
    onDuplicateBatchImage?: (imageId: string) => void;
    onDownloadBatchImage?: (imageId: string) => void;
    onRetryBatchImage?: (imageId: string) => void;
    onDeleteBatchImage?: (imageId: string) => void;
    onViewBatchImage?: (imageId: string) => void;
}) {
    const theme = canvasThemes[useThemeStore((state) => state.theme)];
    const { t } = useTranslation();
    const images = node.metadata?.images || [];
    const batchCount = images.length;
    const isBatchRoot = batchCount > 1;
    const primaryImageId = node.metadata?.primaryImageId || images[0]?.id;
    const primaryImage = images.find((image) => image.id === primaryImageId);
    const primaryContent = primaryImage?.content || node.metadata?.content;

    return (
        <BatchFrame batchCount={batchCount} batchExpanded={batchExpanded}>
            {batchExpanded
                ? images
                      .filter((image) => image.id !== primaryImageId)
                      .map((image, index) => <ExpandedImageCard key={image.id} node={node} image={image} index={index} onView={() => onViewBatchImage?.(image.id)} onSetPrimary={() => onSetBatchPrimary?.(image.id)} onDuplicate={() => onDuplicateBatchImage?.(image.id)} onDownload={() => onDownloadBatchImage?.(image.id)} onRetry={() => onRetryBatchImage?.(image.id)} onDelete={() => onDeleteBatchImage?.(image.id)} />)
                : null}
            <div className="h-full w-full overflow-hidden rounded-3xl">
                {primaryContent ? (
                    <img
                        src={primaryContent}
                        alt={node.title}
                        draggable={false}
                        onDragStart={(event) => event.preventDefault()}
                        className={`pointer-events-none block h-full w-full select-none ${node.metadata?.freeResize ? "object-fill" : "object-contain"}`}
                    />
                ) : (
                    <ImageSlotStatus image={primaryImage} node={node} />
                )}
            </div>
            {primaryImage?.status === "error" ? <BatchImageFailureActions placement="left" onRetry={() => onRetryBatchImage?.(primaryImage.id)} onDelete={() => onDeleteBatchImage?.(primaryImage.id)} /> : null}
            {primaryImage?.content ? (
                <button type="button" className="absolute left-2.5 top-2.5 z-30 flex h-8 items-center gap-1 rounded-lg border px-2 text-[10px] font-medium opacity-0 shadow-[0_6px_18px_rgba(15,23,42,.16)] backdrop-blur-md transition group-hover/node:opacity-100 group-[.is-selected]/node:opacity-100 hover:scale-[1.02] focus-visible:opacity-100" style={{ background: theme.toolbar.panel, borderColor: theme.toolbar.border, color: theme.toolbar.activeText }} title={t("common.download")} onClick={(event) => (event.stopPropagation(), onDownloadBatchImage?.(primaryImage.id))}>
                    <Download className="size-3" />
                    {t("common.download")}
                </button>
            ) : null}
            {isBatchRoot ? (
                <button
                    type="button"
                    className="absolute right-2.5 top-2.5 z-30 flex h-8 items-center justify-center gap-1.5 rounded-full border px-3 text-xs font-semibold shadow-[0_6px_18px_rgba(28,25,23,.16)] backdrop-blur-md transition hover:scale-[1.02]"
                    style={{ background: theme.toolbar.panel, borderColor: theme.toolbar.border, color: theme.toolbar.activeText }}
                    aria-label={batchExpanded ? t("canvas.node.batchExpanded") : t("canvas.node.batchCollapsed")}
                    onClick={(event) => {
                        event.stopPropagation();
                        onToggleBatch?.();
                    }}
                    onMouseDown={(event) => event.stopPropagation()}
                    onPointerDown={(event) => event.stopPropagation()}
                >
                    <span className="leading-none">{t("canvas.controls.images", { count: batchCount })}</span>
                    <ChevronRight className={`size-3.5 opacity-80 transition-transform ${batchExpanded ? "rotate-90" : ""}`} />
                </button>
            ) : null}
        </BatchFrame>
    );
}

function ExpandedImageCard({ node, image, index, onView, onSetPrimary, onDuplicate, onDownload, onRetry, onDelete }: { node: CanvasNodeData; image: CanvasNodeImage; index: number; onView: () => void; onSetPrimary: () => void; onDuplicate: () => void; onDownload: () => void; onRetry: () => void; onDelete: () => void }) {
    const theme = canvasThemes[useThemeStore((state) => state.theme)];
    const { t } = useTranslation();
    const count = node.metadata?.images?.length || 0;
    const columns = Math.min(count, 4);
    const rows = Math.ceil(count / columns);
    const rootSlot = (rows - 1) * columns;
    const slot = index >= rootSlot ? index + 1 : index;
    const column = slot % columns;
    const row = Math.floor(slot / columns);
    const x = column * (node.width + 18);
    const y = (row - rows + 1) * (node.height + 18);

    return (
        <div
            className="absolute z-20 overflow-hidden rounded-3xl border shadow-[0_18px_50px_rgba(28,25,23,.18)]"
            style={
                {
                    left: x,
                    top: y,
                    width: node.width,
                    height: node.height,
                    background: theme.node.panel,
                    borderColor: theme.node.stroke,
                    "--batch-from-x": `${-x}px`,
                    "--batch-from-y": `${-y}px`,
                    "--batch-from-rotate": `${4 + index * 2}deg`,
                    animation: `canvas-batch-child-in 320ms ${index * 35}ms cubic-bezier(.2,.85,.18,1) both`,
                } as React.CSSProperties
            }
            onMouseDown={(event) => event.stopPropagation()}
            onPointerDown={(event) => event.stopPropagation()}
            onDoubleClick={(event) => {
                if (!image.content || (event.target instanceof Element && event.target.closest("button"))) return;
                event.stopPropagation();
                onView();
            }}
        >
            {image.content ? <img src={image.content} alt={node.title} draggable={false} className="pointer-events-none h-full w-full select-none object-contain" /> : <ImageSlotStatus image={image} node={node} />}
            {image.content ? (
                <div className="absolute inset-x-2 top-2 flex items-center gap-1 opacity-0 transition group-hover/node:opacity-100 group-[.is-selected]/node:opacity-100 focus-within:opacity-100">
                    <button type="button" className="flex size-8 shrink-0 items-center justify-center rounded-lg border shadow-[0_6px_18px_rgba(15,23,42,.16)] backdrop-blur-md transition hover:scale-[1.02]" style={{ background: theme.toolbar.panel, borderColor: theme.toolbar.border, color: theme.toolbar.activeText }} title={t("canvas.node.expand")} aria-label={t("canvas.node.expand")} onClick={(event) => (event.stopPropagation(), onView())}>
                        <Maximize2 className="size-3.5" />
                    </button>
                    <button type="button" className="flex h-8 min-w-0 flex-1 items-center justify-center gap-1 rounded-lg border px-1.5 text-[10px] font-medium shadow-[0_6px_18px_rgba(15,23,42,.16)] backdrop-blur-md transition hover:scale-[1.02]" style={{ background: theme.toolbar.panel, borderColor: theme.toolbar.border, color: theme.toolbar.activeText }} title={t("common.download")} onClick={(event) => (event.stopPropagation(), onDownload())}>
                        <Download className="size-3 shrink-0" />
                        <span className="truncate">{t("common.download")}</span>
                    </button>
                    <button type="button" className="flex h-8 min-w-0 flex-1 items-center justify-center gap-1 rounded-lg border px-1.5 text-[10px] font-medium shadow-[0_6px_18px_rgba(15,23,42,.16)] backdrop-blur-md transition hover:scale-[1.02]" style={{ background: theme.toolbar.panel, borderColor: theme.toolbar.border, color: theme.toolbar.activeText }} title={t("canvas.node.createCopy")} onClick={(event) => (event.stopPropagation(), onDuplicate())}>
                        <Copy className="size-3 shrink-0" />
                        <span className="truncate">{t("canvas.node.createCopy")}</span>
                    </button>
                    <button type="button" className="flex h-8 min-w-0 flex-1 items-center justify-center gap-1 rounded-lg border px-1.5 text-[10px] font-medium shadow-[0_6px_18px_rgba(15,23,42,.16)] backdrop-blur-md transition hover:scale-[1.02]" style={{ background: theme.toolbar.panel, borderColor: theme.toolbar.border, color: theme.toolbar.activeText }} title={t("canvas.node.setPrimary")} onClick={(event) => (event.stopPropagation(), onSetPrimary())}>
                        <Star className="size-3 shrink-0" style={{ color: selectionBlue }} />
                        <span className="truncate">{t("canvas.node.setPrimary")}</span>
                    </button>
                </div>
            ) : null}
            {image.status === "error" ? <BatchImageFailureActions placement="right" onRetry={onRetry} onDelete={onDelete} /> : null}
        </div>
    );
}

function BatchImageFailureActions({ placement, onRetry, onDelete }: { placement: "left" | "right"; onRetry: () => void; onDelete: () => void }) {
    const theme = canvasThemes[useThemeStore((state) => state.theme)];
    const { t } = useTranslation();
    return (
        <div className={`absolute top-3 z-30 flex items-center gap-1.5 ${placement === "left" ? "left-3" : "right-3"}`}>
            <button type="button" className="flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium shadow-sm transition hover:scale-[1.02]" style={{ background: theme.toolbar.panel, borderColor: theme.toolbar.border, color: theme.node.text }} onClick={(event) => (event.stopPropagation(), onRetry())}>
                <RefreshCw className="size-3.5" />
                {t("canvas.node.retry")}
            </button>
            <button type="button" className="grid size-8 place-items-center rounded-lg border shadow-sm transition hover:scale-[1.02]" style={{ background: theme.toolbar.panel, borderColor: theme.toolbar.border, color: theme.node.text }} onClick={(event) => (event.stopPropagation(), onDelete())} aria-label={t("common.delete")} title={t("common.delete")}>
                <Trash2 className="size-3.5" />
            </button>
        </div>
    );
}

function ImageSlotStatus({ image, node }: { image?: CanvasNodeImage; node?: CanvasNodeData }) {
    const theme = canvasThemes[useThemeStore((state) => state.theme)];
    const { t } = useTranslation();
    const failed = image?.status === "error";
    return (
        <div className="flex h-full w-full flex-col items-center justify-center gap-3 px-6 text-center" style={{ background: theme.node.fill, color: failed ? theme.node.text : theme.node.activeStroke }}>
            {failed ? <span className="text-xs leading-5">{image.errorDetails || t("canvas.node.failed")}</span> : <div className="size-10 animate-spin rounded-full border-2" style={{ borderColor: theme.node.stroke, borderTopColor: theme.node.activeStroke }} />}
            {!failed ? <span className="text-[10px] tracking-[0.2em]">{t("canvas.node.generating")}</span> : null}
            {!failed && node ? <GenerationProgress node={node} kind="image" color={theme.node.activeStroke} muted={theme.node.muted} compact /> : null}
        </div>
    );
}

function ImageInfoBar({ node }: { node: CanvasNodeData }) {
    const width = Math.round(node.metadata?.naturalWidth || node.width);
    const height = Math.round(node.metadata?.naturalHeight || node.height);
    const size = formatBytes(node.metadata?.bytes || 0);
    return (
        <div className="pointer-events-none absolute bottom-3 right-3 z-40 max-w-[calc(100%-24px)]">
            <span className="max-w-full truncate rounded-md bg-black/55 px-2 py-1 text-[11px] font-medium leading-none text-white backdrop-blur-sm">
                {width} x {height}
                {size ? ` · ${size}` : ""}
            </span>
        </div>
    );
}

function BatchFrame({ batchCount, batchExpanded, children }: { batchCount: number; batchExpanded: boolean; children: ReactNode }) {
    const theme = canvasThemes[useThemeStore((state) => state.theme)];
    const isBatchRoot = batchCount > 1;
    return (
        <div className="group/batch relative h-full w-full overflow-visible">
            {isBatchRoot ? (
                <div className="pointer-events-none absolute inset-0 overflow-visible">
                    {Array.from({ length: Math.min(batchCount - 1, 3) }).map((_, index) => (
                        <div
                            key={index}
                            className="absolute rounded-[inherit] border shadow-[0_10px_24px_rgba(68,64,60,.12)] transition-all duration-300 group-hover/batch:translate-x-1"
                            style={{
                                inset: 0,
                                background: `linear-gradient(135deg, ${theme.node.panel}, ${theme.node.fill})`,
                                borderColor: theme.node.stroke,
                                opacity: batchExpanded ? 0 : 1,
                                transform: `translate(${10 + index * 6}px, ${4 + index * 3}px) rotate(${1.5 + index}deg)`,
                                zIndex: -index - 1,
                            }}
                        />
                    ))}
                </div>
            ) : null}
            {children}
        </div>
    );
}
function ResizeHandle({ corner, onPointerDown }: { corner: ResizeCorner; onPointerDown: (event: React.PointerEvent, corner: ResizeCorner) => void }) {
    const positionClass = {
        "top-left": "-left-[14px] -top-[14px] cursor-nwse-resize",
        "top-right": "-right-[14px] -top-[14px] cursor-nesw-resize",
        "bottom-left": "-bottom-[14px] -left-[14px] cursor-nesw-resize",
        "bottom-right": "-bottom-[14px] -right-[14px] cursor-nwse-resize",
    }[corner];

    return <div className={`absolute z-50 size-7 ${positionClass}`} onPointerDown={(event) => onPointerDown(event, corner)} onMouseDown={(event) => event.stopPropagation()} />;
}

function ConnectionHandleDot({ side, visible, onPointerDown }: { side: "left" | "right"; visible: boolean; onPointerDown: (event: React.PointerEvent) => void }) {
    const theme = canvasThemes[useThemeStore((state) => state.theme)];

    return (
        <div
            className={`absolute top-1/2 z-30 flex size-12 -translate-y-1/2 cursor-crosshair items-center justify-center transition-opacity duration-150 ${
                side === "left" ? "-left-6" : "-right-6"
            } ${visible ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"}`}
            onPointerDown={onPointerDown}
            onMouseDown={(event) => event.stopPropagation()}
        >
            <div className="size-3 rounded-full border-2 transition-all hover:scale-125" style={{ background: theme.node.panel, borderColor: theme.node.muted }} />
        </div>
    );
}


/**
 * Anchor for the generation panel next to the node: keeps the panel at actual screen size (doesn't scale with zoom) and
 * places it below, above or beside the node depending on what fits (`computePanelPlacement`, 1.9.74: pure, stable decision with
 * content height + hysteresis). It shifts it so it doesn't leave the canvas or sit under the bottom bars or the
 * Director button. 1.9.36: top handle to drag it anywhere (screen-pixel offset, without leaving
 * the window); while placed manually it doesn't reposition itself; double click on the handle = automatic position.
 */
function NodePanelAnchor({ scale, children }: { scale: number; children: ReactNode }) {
    const isMobile = useIsMobile();
    // Mobile: the prompt panel is a fixed sheet at the bottom of the screen (actual size, with its own scroll)
    if (isMobile) return <MobilePanelSheet>{children}</MobilePanelSheet>;
    return <FloatingNodePanel scale={scale}>{children}</FloatingNodePanel>;
}

function MobilePanelSheet({ children }: { children: ReactNode }) {
    return createPortal(
        <div className="safe-bottom safe-x pointer-events-none fixed inset-x-0 bottom-0 z-[110] px-2 pb-2" data-canvas-no-zoom data-mobile-panel-sheet>
            <div className="pointer-events-auto mx-auto max-h-[58dvh] w-full max-w-[560px] overflow-y-auto overscroll-contain rounded-3xl [&>*]:!w-full [&>*]:!max-w-none">{children}</div>
        </div>,
        document.body,
    );
}

function FloatingNodePanel({ scale, children }: { scale: number; children: ReactNode }) {
    const ref = useRef<HTMLDivElement>(null);
    const [placement, setPlacement] = useState<PanelPlacement>("below");
    const [shift, setShift] = useState(0); // horizontal offset in screen pixels
    const [lift, setLift] = useState(0); // vertical offset (negative = upward) when the panel fits neither below nor above
    const [width, setWidth] = useState(PANEL_MAX_WIDTH);
    const [drag, setDrag] = useState<{ x: number; y: number } | null>(null); // manual position (handle)
    const dragStateRef = useRef<{ startX: number; startY: number; baseX: number; baseY: number; moved: boolean } | null>(null);
    const { t } = useTranslation();
    const theme = canvasThemes[useThemeStore((state) => state.theme)];
    const stateRef = useRef({ placement, shift, lift, drag, width });
    // warns (event `canvas-panel-covers-toolbar`) when the “above” panel has been raised and covers the node's action bar
    const coversToolbarRef = useRef(false);
    stateRef.current = { placement, shift, lift, drag, width };

    useEffect(() => {
        let frame = 0;
        const tick = () => {
            frame = window.requestAnimationFrame(tick);
            const element = ref.current;
            const node = element?.parentElement;
            const root = element?.closest("[data-canvas-root]");
            // placed manually: doesn't reposition itself
            if (!element || !node || !root || stateRef.current.drag) return;
            const bounds = root.getBoundingClientRect();
            const rect = element.getBoundingClientRect();
            const nodeRect = node.getBoundingClientRect();
            const margin = 12;
            const current = stateRef.current;
            // CONTENT height (without the anchor's padding, which changes with placement)
            const content = element.firstElementChild;
            const panelHeight = content ? content.getBoundingClientRect().height : rect.height;
            const next = computePanelPlacement({ node: nodeRect, bounds, panelHeight, current: current.placement, margin });
            const nextPlacement = next.placement;
            const nextWidth = next.width;
            if (Math.abs(nextWidth - current.width) > 1) setWidth(nextWidth);
            const isSide = nextPlacement === "right" || nextPlacement === "left";
            // Horizontal (above/below): keep inside the visible area
            let nextShift = 0;
            if (!isSide) {
                const naturalLeft = rect.left - current.shift;
                const naturalRight = rect.right - current.shift;
                if (naturalLeft < bounds.left + margin) nextShift = bounds.left + margin - naturalLeft;
                else if (naturalRight > bounds.right - margin) nextShift = bounds.right - margin - naturalRight;
            }
            // Vertical: the panel is raised so the Generate button stays above the bottom bars and the
            // Director button that fall in the same horizontal band, and never below the screen edge.
            const obstacles = Array.from(document.querySelectorAll("[data-canvas-dock], .director-fab"))
                .map((item) => item.getBoundingClientRect())
                .filter((item) => item.width > 0 && item.right > rect.left && item.left < rect.right);
            const dockTop = obstacles.length ? Math.min(...obstacles.map((item) => item.top)) : bounds.bottom - 80;
            const limitBottom = Math.min(dockTop, bounds.bottom) - margin;
            const limitTop = bounds.top + 48 + margin; // canvas header
            const naturalTop = rect.top - current.lift;
            const naturalBottom = rect.bottom - current.lift;
            let nextLift = 0;
            if (nextPlacement === current.placement) {
                if (naturalBottom > limitBottom) nextLift = limitBottom - naturalBottom;
                // If raising it would cover the header and the panel fits in the usable area, it rests against the header; if it doesn't fit, it prioritizes the footer (Generate)
                if (naturalTop + nextLift < limitTop && naturalBottom - naturalTop <= limitBottom - limitTop) nextLift = limitTop - naturalTop;
            }
            const coversToolbar = nextPlacement === "above" && nextLift > 4;
            if (coversToolbar !== coversToolbarRef.current) {
                coversToolbarRef.current = coversToolbar;
                window.dispatchEvent(new CustomEvent("canvas-panel-covers-toolbar", { detail: coversToolbar }));
            }
            if (nextPlacement !== current.placement) setPlacement(nextPlacement);
            if (Math.abs(nextShift - current.shift) > 1) setShift(nextShift);
            if (Math.abs(nextLift - current.lift) > 1) setLift(nextLift);
        };
        frame = window.requestAnimationFrame(tick);
        return () => {
            window.cancelAnimationFrame(frame);
            if (coversToolbarRef.current) window.dispatchEvent(new CustomEvent("canvas-panel-covers-toolbar", { detail: false }));
            coversToolbarRef.current = false;
        };
    }, []);

    const inverse = 1 / (scale || 1);
    const offsetX = shift + (drag?.x || 0);
    const offsetY = lift + (drag?.y || 0);

    const handleGripPointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        const base = stateRef.current.drag || { x: 0, y: 0 };
        dragStateRef.current = { startX: event.clientX, startY: event.clientY, baseX: base.x, baseY: base.y, moved: false };
        const grip = event.currentTarget;
        grip.setPointerCapture(event.pointerId);
        const handleMove = (moveEvent: PointerEvent) => {
            const state = dragStateRef.current;
            if (!state) return;
            const dx = moveEvent.clientX - state.startX;
            const dy = moveEvent.clientY - state.startY;
            if (!state.moved && Math.hypot(dx, dy) < 3) return;
            state.moved = true;
            // without leaving the window: at least 48 px of the panel stay visible
            const rect = ref.current?.getBoundingClientRect();
            const maxX = rect ? window.innerWidth - 48 - rect.left + (stateRef.current.drag?.x || 0) : Number.POSITIVE_INFINITY;
            const maxY = rect ? window.innerHeight - 48 - rect.top + (stateRef.current.drag?.y || 0) : Number.POSITIVE_INFINITY;
            setDrag({ x: Math.min(state.baseX + dx, maxX), y: Math.min(state.baseY + dy, maxY) });
        };
        const handleUp = () => {
            grip.releasePointerCapture(event.pointerId);
            grip.removeEventListener("pointermove", handleMove);
            grip.removeEventListener("pointerup", handleUp);
            grip.removeEventListener("pointercancel", handleUp);
            dragStateRef.current = null;
        };
        grip.addEventListener("pointermove", handleMove);
        grip.addEventListener("pointerup", handleUp);
        grip.addEventListener("pointercancel", handleUp);
    };

    const placementClass = placement === "below" ? "left-1/2 top-full pt-4" : placement === "above" ? "left-1/2 bottom-full pb-[64px]" : placement === "right" ? "left-full top-0 pl-4" : "right-full top-0 pr-4";
    const transformOrigin = placement === "below" ? "top center" : placement === "above" ? "bottom center" : placement === "right" ? "top left" : "top right";
    return (
        <div
            ref={ref}
            className={`absolute z-[70] ${placementClass}`}
            style={{
                width,
                transform: placement === "below" || placement === "above" ? `translate(calc(-50% + ${offsetX * inverse}px), ${offsetY * inverse}px) scale(${inverse})` : `translate(${offsetX * inverse}px, ${offsetY * inverse}px) scale(${inverse})`,
                transformOrigin,
            }}
            data-canvas-no-zoom
        >
            <div className="relative">
                <button
                    type="button"
                    className="absolute -top-2 left-1/2 z-10 flex h-5 w-16 -translate-x-1/2 cursor-move touch-none items-center justify-center rounded-full border shadow-sm backdrop-blur"
                    style={{ background: theme.toolbar.panel, borderColor: theme.toolbar.border, color: theme.node.text, opacity: 0.9 }}
                    title={t(drag ? "canvas.promptPanel.moveHintReset" : "canvas.promptPanel.moveHint")}
                    aria-label={t("canvas.promptPanel.move")}
                    onPointerDown={handleGripPointerDown}
                    onMouseDown={(event) => event.stopPropagation()}
                    onDoubleClick={(event) => {
                        event.stopPropagation();
                        setDrag(null);
                    }}
                >
                    <GripHorizontal className="size-3.5" />
                </button>
                {children}
            </div>
        </div>
    );
}
