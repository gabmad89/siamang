export type Position = {
    x: number;
    y: number;
};

export type ViewportTransform = {
    x: number;
    y: number;
    k: number;
};

export enum CanvasNodeType {
    Image = "image",
    Text = "text",
    Config = "config",
    Video = "video",
    Audio = "audio",
    Group = "group",
}

// Node types are open strings: built-ins use CanvasNodeType and plugins use "<pluginId>:<name>".
export type CanvasNodeTypeId = CanvasNodeType | (string & {});

export type CanvasNodeStatus = "idle" | "success" | "loading" | "error";
export type CanvasGenerationMode = "text" | "image" | "video" | "audio";
export type CanvasImageGenerationType = "generation" | "edit";

export type CanvasNodeImage = {
    id: string;
    status: CanvasNodeStatus;
    errorDetails?: string;
    content: string;
    storageKey: string;
    naturalWidth: number;
    naturalHeight: number;
    bytes: number;
    mimeType: string;
};

/** Role of an image when it is connected as a reference to a video or to another image (Director continuity). */
export type ReferenceRole = "first_frame" | "last_frame" | "character" | "location" | "style";

export type CanvasNodeMetadata = {
    content?: string;
    /** Dubbing: common label of the nodes created by the same dubbing */
    dubGroup?: string;
    /** Dubbing: id of the original video this dubbed video comes from */
    dubOf?: string;
    /** Dubbing: duration in seconds of the translated voice */
    dubVoiceSeconds?: number;
    /** Role of the image as a reference (auto if missing: 1 = first frame, 2 = first and last, more = references) */
    referenceRole?: ReferenceRole;
    /** Stable identifier of the entity (character/scenario from the bible) that this image represents */
    referenceSubject?: string;
    /** "View prompt" analysis (technical sheet) saved to avoid repeating the request */
    shotAnalysis?: import("@/lib/vision/shot-analysis").ShotAnalysis;
    composerContent?: string;
    prompt?: string;
    status?: CanvasNodeStatus;
    errorDetails?: string;
    fontSize?: number;
    generationMode?: CanvasGenerationMode;
    generationType?: CanvasImageGenerationType;
    model?: string;
    reasoningEffort?: "auto" | "low" | "medium" | "high" | "xhigh";
    size?: string;
    quality?: string;
    background?: string;
    /** Nano Banana 3: razonamiento (minimal | medium | high) */
    imageThinking?: string;
    /** Nano Banana 3: "true" = search on Google */
    imageSearch?: string;
    count?: number;
    textCount?: number;
    seconds?: string;
    vquality?: string;
    generateAudio?: string;
    watermark?: string;
    audioVoice?: string;
    audioFormat?: string;
    audioSpeed?: string;
    audioInstructions?: string;
    audioPronunciation?: Record<string, string>;
    audioTurns?: Array<{ voice: string; text: string; cue?: string; characterId?: string; lineId?: string }>;
    audioTemperature?: string;
    /** Multi-take sequence for kling-v3 (multi_shot): takes with prompt and duration; the node's total duration is the sum */
    multiShot?: Array<{ prompt: string; seconds: number }>;
    /** Function of the audio node in the Director plan: dialogue | music | ambience | sfx */
    audioKind?: string;
    /** Fish Audio voice-design: candidate id (to save it as a voice) */
    voiceDesignSignature?: string;
    /** Plan shot it belongs to (Director) */
    shotId?: string;
    references?: string[];
    naturalWidth?: number;
    naturalHeight?: number;
    freeResize?: boolean;
    images?: CanvasNodeImage[];
    primaryImageId?: string;
    storageKey?: string;
    /** Remote URL of the generated video (provider result); works as a video reference for video→video models */
    sourceUrl?: string;
    mimeType?: string;
    bytes?: number;
    durationMs?: number;
    /** Video generated without sound (“Audio” button in the prompt panel): generateAudio=false is sent */
    silentVideo?: boolean;
    /** Id of the audio node whose voice was mixed into this video (voice + lips) */
    voiceMuxedFrom?: string;
    /** Offset (s) of the mixed voice relative to the start of the video, estimated by lip sync */
    voiceOffsetSeconds?: number;
    /** Version of the voice offset estimator (to recalculate if the algorithm changes) */
    voiceOffsetVersion?: number;
    /** Provider task id that generated the video */
    taskId?: string;
    /** Actual credits charged by the provider */
    realCredits?: number;
    /** Actual duration (s) of the generated video according to the provider */
    generationSeconds?: number;
    /** Time (ms) at which generation started, for progress and elapsed time */
    generationStartedAt?: number;
    /** Estimated credits before generating */
    estimatedCredits?: number;
    /** Variations: id of the original node, position (1..n) and total in the batch */
    variationOf?: string;
    variationIndex?: number;
    variationCount?: number;
    /** Fish Audio voice cloned for the dubbing of this video (reused in later dubbings) */
    dubVoiceId?: string;
    groupId?: string;
    interactive?: boolean; // Plugin node interaction/move state; see CanvasNodeDefinition.interactionToggle.
};

export type CanvasNodeData = {
    id: string;
    type: CanvasNodeTypeId;
    title: string;
    position: Position;
    width: number;
    height: number;
    metadata?: CanvasNodeMetadata;
};

export type CanvasConnection = {
    id: string;
    fromNodeId: string;
    toNodeId: string;
};

export type CanvasAssistantReference = {
    id: string;
    type: CanvasNodeTypeId;
    title: string;
    dataUrl?: string;
    storageKey?: string;
    text?: string;
};

export type CanvasAssistantImage = {
    id: string;
    dataUrl: string;
    storageKey?: string;
    prompt: string;
};

export type CanvasAssistantMessage = {
    id: string;
    role: "user" | "assistant" | "system" | "tool" | "error";
    title?: string;
    text: string;
    meta?: string;
    detail?: unknown;
    references?: CanvasAssistantReference[];
};

export type CanvasAssistantSession = {
    id: string;
    title: string;
    messages: CanvasAssistantMessage[];
    createdAt: string;
    updatedAt: string;
};

export type ConnectionHandle = {
    nodeId: string;
    handleType: "source" | "target";
};

export type SelectionBox = {
    startWorldX: number;
    startWorldY: number;
    currentWorldX: number;
    currentWorldY: number;
    additive: boolean;
    initialSelectedNodeIds: string[];
};

export type ContextMenuState =
    | {
          type: "node";
          x: number;
          y: number;
          nodeId: string;
      }
    | {
          type: "connection";
          x: number;
          y: number;
          connectionId: string;
      };
