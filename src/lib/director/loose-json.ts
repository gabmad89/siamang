// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
/**
 * “loose” JSON from vision/audio models: ```json fences, typographic quotes, comments, trailing commas,
 * unquoted keys, single quotes, missing commas between objects/properties and truncated responses
 * (closes open quotes, braces and brackets). Throws "no-json" if there is no object at all.
 */
export function parseLooseJson(text: unknown): Record<string, unknown> {
    const cleaned = String(text || "")
        .replace(/```(?:json)?/gi, "")
        .trim();
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start < 0) throw new Error("no-json");
    let candidate = cleaned.slice(start, end > start ? end + 1 : undefined);
    try {
        return JSON.parse(candidate) as Record<string, unknown>;
    } catch {
        // continue with the repairs
    }
    candidate = candidate
        .replace(/[“”]/g, '"')
        .replace(/[‘’]/g, "'")
        .replace(/\/\/[^\n]*$/gm, "")
        .replace(/,\s*([}\]])/g, "$1")
        .replace(/([{,]\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:/g, '$1"$2":')
        .replace(/:\s*'([^']*)'/g, ': "$1"')
        .replace(/("(?:[^"\\]|\\.)*")\s*\n\s*(")/g, "$1, $2")
        .replace(/(\d|"|\]|\})\s*\n\s*("[A-Za-z_])/g, "$1, $2")
        .replace(/([}\]])\s*([{[])/g, "$1, $2");
    try {
        return JSON.parse(candidate) as Record<string, unknown>;
    } catch {
        // truncated response: close whatever is still open
    }
    let truncated = candidate.replace(/,\s*$/, "");
    if ((truncated.match(/"/g) || []).length % 2) truncated += '"';
    const stack: string[] = [];
    let inString = false;
    for (let index = 0; index < truncated.length; index++) {
        const char = truncated[index];
        if (char === '"' && truncated[index - 1] !== "\\") inString = !inString;
        if (!inString) {
            if (char === "{" || char === "[") stack.push(char);
            else if (char === "}" || char === "]") stack.pop();
        }
    }
    truncated =
        truncated.replace(/,\s*$/, "") +
        stack
            .reverse()
            .map((char) => (char === "{" ? "}" : "]"))
            .join("");
    return JSON.parse(truncated.replace(/,\s*([}\]])/g, "$1")) as Record<string, unknown>;
}
