/*
 * MXC URI utilities for converting mxc:// URLs to HTTPS thumbnail/download URLs.
 */

let cachedHomeserverUrl: string | null = null;

export function setHomeserverUrl(url: string): void {
    cachedHomeserverUrl = url.replace(/\/$/, "");
}

export function getHomeserverUrl(): string {
    return cachedHomeserverUrl ?? "https://matrix-client.matrix.org";
}

/**
 * Convert mxc://server/media_id to an HTTPS thumbnail URL.
 * Uses /_matrix/media/v3/thumbnail for sized images.
 */
export function mxcToThumbnail(mxcUrl: string, width = 64, height = 64): string {
    const match = mxcUrl.match(/^mxc:\/\/([^/]+)\/(.+)$/);
    if (!match) return mxcUrl;

    const [, server, mediaId] = match;
    const hs = getHomeserverUrl();
    return `${hs}/_matrix/media/v3/thumbnail/${server}/${mediaId}?width=${width}&height=${height}&method=scale&animated=true`;
}

/**
 * Convert mxc://server/media_id to an HTTPS download URL.
 */
export function mxcToDownload(mxcUrl: string): string {
    const match = mxcUrl.match(/^mxc:\/\/([^/]+)\/(.+)$/);
    if (!match) return mxcUrl;

    const [, server, mediaId] = match;
    const hs = getHomeserverUrl();
    return `${hs}/_matrix/media/v3/download/${server}/${mediaId}`;
}

/**
 * Resolve an mxc:// URL from an <img> element's src attribute.
 * Handles both mxc:// and already-resolved HTTP URLs.
 */
export function resolveEmoteUrl(src: string): string {
    if (src.startsWith("mxc://")) {
        return mxcToThumbnail(src, 64, 64);
    }
    return src;
}
