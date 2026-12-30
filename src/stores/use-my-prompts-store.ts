// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// "My prompts": prompts saved by the user (e.g. from "View prompt" of an image or video).
// They are shown in the prompt Library as a local source (local://my-prompts). Persisted in IndexedDB (covers as small JPEG).
import localforage from "localforage";
import { nanoid } from "nanoid";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export type MyPrompt = {
    id: string;
    title: string;
    prompt: string;
    /** Facet (empty in user-saved ones) */
    description: string;
    /** Technical sheet (text) shown under the tags */
    preview: string;
    coverUrl: string;
    tags: string[];
    /** image | video: what it was inferred for */
    kind: "image" | "video";
    createdAt: string;
    updatedAt: string;
};

type MyPromptsStore = {
    items: MyPrompt[];
    hydrated: boolean;
    addPrompt: (input: Omit<MyPrompt, "id" | "createdAt" | "updatedAt"> & { id?: string }) => MyPrompt;
    updatePrompt: (id: string, patch: Partial<MyPrompt>) => void;
    removePrompt: (id: string) => void;
};

const storage = localforage.createInstance({ name: "infinite-canvas", storeName: "my_prompts" });

export const useMyPromptsStore = create<MyPromptsStore>()(
    persist(
        (set) => ({
            items: [],
            hydrated: false,
            addPrompt: (input) => {
                const now = new Date().toISOString();
                const item: MyPrompt = { ...input, id: input.id || `mine-${nanoid(10)}`, createdAt: now, updatedAt: now };
                set((state) => ({ items: [item, ...state.items.filter((p) => p.id !== item.id)].slice(0, 500) }));
                return item;
            },
            updatePrompt: (id, patch) => set((state) => ({ items: state.items.map((p) => (p.id === id ? { ...p, ...patch, updatedAt: new Date().toISOString() } : p)) })),
            removePrompt: (id) => set((state) => ({ items: state.items.filter((p) => p.id !== id) })),
        }),
        {
            name: "utopia:my_prompts",
            storage: createJSONStorage(() => ({
                getItem: (key) => storage.getItem<string>(key),
                setItem: (key, value) => storage.setItem(key, value).then(() => undefined),
                removeItem: (key) => storage.removeItem(key),
            })),
            partialize: (state) => ({ items: state.items }),
        },
    ),
);

useMyPromptsStore.persist.onFinishHydration(() => useMyPromptsStore.setState({ hydrated: true }));

/** Waits for the saved prompts to be loaded from IndexedDB. */
export async function waitForMyPrompts() {
    if (useMyPromptsStore.getState().hydrated || useMyPromptsStore.persist.hasHydrated()) return;
    await new Promise<void>((resolve) => {
        const unsubscribe = useMyPromptsStore.persist.onFinishHydration(() => {
            unsubscribe();
            resolve();
        });
        window.setTimeout(() => {
            unsubscribe();
            resolve();
        }, 3000);
    });
}
