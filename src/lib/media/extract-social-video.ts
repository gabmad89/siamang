// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Video from a TikTok or Instagram URL (1.9.126). The browser can't download it (the platforms block it):
// the local server does it with yt-dlp (`GET /extract-video?url=` → video bytes or `{ error, detail }`).
// The downloaded file goes through the same path as an uploaded file.

export type SocialSite = "tiktok" | "instagram";

export type SocialExtractErrorCode = "no_ytdlp" | "login_required" | "unavailable" | "too_big" | "unsupported_site" | "bad_url" | "timeout" | "failed" | "no_server" | "web_unavailable";

export class SocialExtractError extends Error {
    code: SocialExtractErrorCode;

    constructor(code: SocialExtractErrorCode, detail?: string) {
        super(detail || code);
        this.code = code;
    }
}

const SOCIAL_HOST_RE = /(^|\.)(tiktok\.com|instagram\.com|instagr\.am)$/i;

/** Finds a TikTok or Instagram URL in the pasted text (accepts surrounding text and URLs without a protocol). */
export function parseSocialVideoUrl(value: string): { url: string; site: SocialSite } | null {
    const candidate =
        String(value || "")
            .trim()
            .split(/\s+/)
            .find((part) => /tiktok|instagr/i.test(part)) || "";
    if (!candidate) return null;
    try {
        const url = new URL(/^https?:\/\//i.test(candidate) ? candidate : `https://${candidate}`);
        if (!/^https?:$/.test(url.protocol) || !SOCIAL_HOST_RE.test(url.hostname)) return null;
        return { url: url.href, site: /instagr/i.test(url.hostname) ? "instagram" : "tiktok" };
    } catch {
        return null;
    }
}

const SERVER_ERROR_CODES: SocialExtractErrorCode[] = ["no_ytdlp", "login_required", "unavailable", "too_big", "unsupported_site", "bad_url", "timeout", "failed", "web_unavailable"];

/** Requests the video from the local server. An old server (without /extract-video) responds with something else → `no_server`. */
export async function extractSocialVideo(value: string, signal?: AbortSignal): Promise<File> {
    const parsed = parseSocialVideoUrl(value);
    if (!parsed) throw new SocialExtractError("unsupported_site");
    let response: Response;
    try {
        response = await fetch(`/extract-video?url=${encodeURIComponent(parsed.url)}`, { signal, cache: "no-store" });
    } catch (error) {
        throw (error as Error | null)?.name === "AbortError" ? error : new SocialExtractError("no_server");
    }
    const contentType = response.headers.get("content-type") || "";
    if (/json/i.test(contentType)) {
        const body = (await response.json().catch(() => ({}))) as { error?: string; detail?: string };
        const code = SERVER_ERROR_CODES.includes(body.error as SocialExtractErrorCode) ? (body.error as SocialExtractErrorCode) : "failed";
        throw new SocialExtractError(code, body.detail);
    }
    if (!response.ok || !/^video\//i.test(contentType)) throw new SocialExtractError("no_server");
    const blob = await response.blob();
    const name = response.headers.get("x-file-name") || `${parsed.site}.mp4`;
    return new File([blob], name, { type: contentType.split(";")[0] || "video/mp4" });
}
