import { nanoid } from "nanoid";

export type PromptSource = {
    id: string;
    name: string;
    url: string;
    homepage: string;
    enabled: boolean;
    builtIn: boolean;
};

export function createPromptSource(source?: Partial<PromptSource>): PromptSource {
    return {
        id: source?.id?.trim() || nanoid(),
        name: source?.name?.trim() || "",
        url: source?.url?.trim() || "",
        homepage: source?.homepage?.trim() || "",
        enabled: source?.enabled ?? true,
        builtIn: source?.builtIn ?? false,
    };
}

export const MY_PROMPTS_SOURCE_ID = "utopia-mine";
export const MY_PROMPTS_URL = "local://my-prompts";

// 1.9.130: the app is now called SIAMANG (internal utopia-* ids are kept so no data is lost)
export const DEFAULT_PROMPT_SOURCES: PromptSource[] = [
    { id: "utopia-cinema", name: "SIAMANG · Cinematography", url: "/prompts/utopia-cinema.json?v=5", homepage: "", enabled: true, builtIn: true },
    { id: MY_PROMPTS_SOURCE_ID, name: "SIAMANG · Mis prompts", url: MY_PROMPTS_URL, homepage: "", enabled: true, builtIn: true },
];

export function isLocalPromptSource(source: Pick<PromptSource, "url">) {
    return source.url.startsWith("local://");
}

