export type ReferenceImage = {
    id: string;
    name: string;
    type: string;
    dataUrl: string;
    url?: string;
    storageKey?: string;
    /** Known dimensions and size (for the per-model pre-check) */
    width?: number;
    height?: number;
    bytes?: number;
    /** Role of the reference (first_frame, last_frame, character, location, style); no value = automatic by position */
    role?: string;
    /** Bible entity it represents (character/scenario id) */
    subject?: string;
};
