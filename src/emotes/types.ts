/*
 * MSC2545 Image Packs (Custom Emotes & Stickers) type definitions.
 * See: https://github.com/matrix-org/matrix-spec-proposals/pull/2545
 */

// State event types (unstable)
export const ROOM_EMOTES_EVENT = "im.ponies.room_emotes";
export const USER_EMOTES_EVENT = "im.ponies.user_emotes";
export const EMOTE_ROOMS_EVENT = "im.ponies.emote_rooms";

export type ImageUsage = "emoticon" | "sticker";

export interface ImageInfo {
    w?: number;
    h?: number;
    mimetype?: string;
    size?: number;
}

export interface PackImage {
    url: string; // mxc:// URI
    body?: string; // alt text / description
    usage?: ImageUsage[];
    info?: ImageInfo;
}

export interface PackMeta {
    display_name?: string;
    avatar_url?: string; // mxc:// URI
    usage?: ImageUsage[];
    attribution?: string;
}

/** Content of an im.ponies.room_emotes or im.ponies.user_emotes event */
export interface PackContent {
    pack?: PackMeta;
    images?: Record<string, PackImage>; // shortcode -> image
}

/** Content of the im.ponies.emote_rooms account data event */
export interface EmoteRoomsContent {
    rooms?: Record<string, Record<string, Record<string, never>>>; // roomId -> stateKey -> {}
}

export type PackSource =
    | { type: "user" }
    | { type: "room"; roomId: string; stateKey: string };

/** A resolved emote pack with metadata and source info */
export interface ImagePack {
    id: string; // unique identifier (e.g., "user" or "room:!abc:server:")
    source: PackSource;
    content: PackContent;
    displayName: string;
    avatarUrl?: string;
}

/** A single resolved emote ready for display */
export interface ResolvedEmote {
    shortcode: string;
    mxcUrl: string;
    httpUrl: string;
    body: string;
    packId: string;
    packName: string;
    usage: ImageUsage[];
}

/** Minimal Matrix client interface we need from window.mxMatrixClientPeg */
export interface MatrixClientLike {
    getAccountData(type: string): { getContent(): Record<string, unknown> } | undefined;
    setAccountData(type: string, content: Record<string, unknown>): Promise<void>;
    getRoom(roomId: string): MatrixRoomLike | null;
    getJoinedRooms(): Promise<{ joined_rooms: string[] }>;
    getRooms(): MatrixRoomLike[];
    uploadContent(file: Blob, opts?: { name?: string; type?: string }): Promise<{ content_uri: string }>;
    sendEvent(
        roomId: string,
        eventType: string,
        content: Record<string, unknown>,
    ): Promise<unknown>;
    sendStateEvent(
        roomId: string,
        eventType: string,
        content: Record<string, unknown>,
        stateKey?: string,
    ): Promise<void>;
    getHomeserverUrl(): string;
    getAccessToken(): string | null;
    on(event: string, handler: (...args: unknown[]) => void): void;
    off(event: string, handler: (...args: unknown[]) => void): void;
    getUserId(): string | null;
}

export interface MatrixRoomLike {
    roomId: string;
    name: string;
    currentState: {
        getStateEvents(type: string, stateKey?: string): MatrixEventLike[] | MatrixEventLike | null;
    };
}

export interface MatrixEventLike {
    getContent(): Record<string, unknown>;
    getStateKey(): string;
    getType(): string;
}

// --- Type Guards ---

/** Validate that a value looks like a PackContent object */
export function isPackContent(val: unknown): val is PackContent {
    if (!val || typeof val !== "object") return false;
    const obj = val as Record<string, unknown>;
    if (obj.images !== undefined && typeof obj.images !== "object") return false;
    if (obj.pack !== undefined && typeof obj.pack !== "object") return false;
    return true;
}

/** Validate that a value looks like an EmoteRoomsContent object */
export function isEmoteRoomsContent(val: unknown): val is EmoteRoomsContent {
    if (!val || typeof val !== "object") return false;
    const obj = val as Record<string, unknown>;
    if (obj.rooms !== undefined && typeof obj.rooms !== "object") return false;
    return true;
}
