/*
 * PackManager: Central store for MSC2545 emote packs.
 * Loads packs from user account data, room state events, and subscribed rooms.
 * Provides search and lookup for the autocomplete and picker UIs.
 */

import {
    type MatrixClientLike,
    type ImagePack,
    type PackContent,
    type EmoteRoomsContent,
    type ResolvedEmote,
    type PackSource,
    type ImageUsage,
    ROOM_EMOTES_EVENT,
    USER_EMOTES_EVENT,
    EMOTE_ROOMS_EVENT,
} from "./types";
import { mxcToThumbnail, setHomeserverUrl } from "./mxc";

declare global {
    interface Window {
        mxMatrixClientPeg?: {
            get(): MatrixClientLike | null;
        };
    }
}

export class PackManager {
    private client: MatrixClientLike | null = null;
    private packs: ImagePack[] = [];
    private emoteIndex: Map<string, ResolvedEmote> = new Map();
    private listeners: Array<() => void> = [];
    private initialized = false;

    /** Wait for the Matrix client to become available (it loads async after page load) */
    async waitForClient(): Promise<MatrixClientLike> {
        return new Promise((resolve) => {
            const check = (): void => {
                const client = window.mxMatrixClientPeg?.get();
                if (client) {
                    this.client = client;
                    setHomeserverUrl(client.getHomeserverUrl());
                    resolve(client);
                } else {
                    setTimeout(check, 500);
                }
            };
            check();
        });
    }

    /** Initialize: load all packs and set up live refresh */
    async init(): Promise<void> {
        if (this.initialized) return;
        const client = await this.waitForClient();
        this.initialized = true;

        await this.reload();

        // Re-load when account data changes (user packs or subscriptions)
        client.on("accountData", (ev: unknown) => {
            const event = ev as { getType(): string };
            if (
                event.getType() === USER_EMOTES_EVENT ||
                event.getType() === EMOTE_ROOMS_EVENT
            ) {
                void this.reload();
            }
        });

        // Re-load when room state changes (room emote packs modified)
        client.on("RoomState.events", (ev: unknown) => {
            const event = ev as { getType(): string };
            if (event.getType() === ROOM_EMOTES_EVENT) {
                void this.reload();
            }
        });
    }

    /** Subscribe to pack changes */
    onChange(fn: () => void): () => void {
        this.listeners.push(fn);
        return () => {
            this.listeners = this.listeners.filter((l) => l !== fn);
        };
    }

    private notifyListeners(): void {
        for (const fn of this.listeners) fn();
    }

    /** Reload all packs from all sources */
    async reload(): Promise<void> {
        if (!this.client) return;

        const packs: ImagePack[] = [];

        // 1. User's personal emote pack
        const userPack = this.loadUserPack();
        if (userPack) packs.push(userPack);

        // 2. Packs from joined rooms
        const rooms = this.client.getRooms();
        for (const room of rooms) {
            const roomPacks = this.loadRoomPacks(room.roomId);
            packs.push(...roomPacks);
        }

        // 3. Subscribed room packs (from emote_rooms account data)
        const subscribedPacks = this.loadSubscribedPacks();
        for (const sp of subscribedPacks) {
            // Only add if not already loaded from joined rooms
            if (!packs.some((p) => p.id === sp.id)) {
                packs.push(sp);
            }
        }

        this.packs = packs;
        this.rebuildIndex();
        this.notifyListeners();
    }

    private loadUserPack(): ImagePack | null {
        if (!this.client) return null;
        const event = this.client.getAccountData(USER_EMOTES_EVENT);
        if (!event) return null;

        const content = event.getContent() as unknown as PackContent;
        if (!content.images || Object.keys(content.images).length === 0) return null;

        return {
            id: "user",
            source: { type: "user" },
            content,
            displayName: content.pack?.display_name ?? "My Emotes",
            avatarUrl: content.pack?.avatar_url,
        };
    }

    private loadRoomPacks(roomId: string): ImagePack[] {
        if (!this.client) return [];
        const room = this.client.getRoom(roomId);
        if (!room) return [];

        const packs: ImagePack[] = [];
        const events = room.currentState.getStateEvents(ROOM_EMOTES_EVENT);
        if (!events) return [];

        const eventList = Array.isArray(events) ? events : [events];
        for (const event of eventList) {
            if (!event) continue;
            const content = event.getContent() as unknown as PackContent;
            if (!content.images || Object.keys(content.images).length === 0) continue;

            const stateKey = event.getStateKey();
            packs.push({
                id: `room:${roomId}:${stateKey}`,
                source: { type: "room", roomId, stateKey },
                content,
                displayName: content.pack?.display_name ?? room.name ?? roomId,
                avatarUrl: content.pack?.avatar_url,
            });
        }

        return packs;
    }

    private loadSubscribedPacks(): ImagePack[] {
        if (!this.client) return [];
        const event = this.client.getAccountData(EMOTE_ROOMS_EVENT);
        if (!event) return [];

        const content = event.getContent() as unknown as EmoteRoomsContent;
        if (!content.rooms) return [];

        const packs: ImagePack[] = [];
        for (const roomId of Object.keys(content.rooms)) {
            const stateKeys = content.rooms[roomId];
            for (const stateKey of Object.keys(stateKeys)) {
                const roomPack = this.loadSingleRoomPack(roomId, stateKey);
                if (roomPack) packs.push(roomPack);
            }
        }
        return packs;
    }

    private loadSingleRoomPack(roomId: string, stateKey: string): ImagePack | null {
        if (!this.client) return null;
        const room = this.client.getRoom(roomId);
        if (!room) return null;

        const event = room.currentState.getStateEvents(ROOM_EMOTES_EVENT, stateKey);
        if (!event || Array.isArray(event)) return null;

        const content = event.getContent() as unknown as PackContent;
        if (!content.images || Object.keys(content.images).length === 0) return null;

        return {
            id: `room:${roomId}:${stateKey}`,
            source: { type: "room", roomId, stateKey },
            content,
            displayName: content.pack?.display_name ?? room.name ?? roomId,
            avatarUrl: content.pack?.avatar_url,
        };
    }

    /** Rebuild the flat shortcode → emote lookup index */
    private rebuildIndex(): void {
        this.emoteIndex.clear();

        for (const pack of this.packs) {
            if (!pack.content.images) continue;
            const packUsage = pack.content.pack?.usage;

            for (const [shortcode, image] of Object.entries(pack.content.images)) {
                const usage: ImageUsage[] =
                    image.usage ?? packUsage ?? ["emoticon"];

                // Only index emoticons (not stickers)
                if (!usage.includes("emoticon")) continue;

                // Don't overwrite user emotes with room emotes
                if (this.emoteIndex.has(shortcode) && pack.source.type === "room") continue;

                this.emoteIndex.set(shortcode, {
                    shortcode,
                    mxcUrl: image.url,
                    httpUrl: mxcToThumbnail(image.url, 64, 64),
                    body: image.body ?? shortcode,
                    packId: pack.id,
                    packName: pack.displayName,
                    usage,
                });
            }
        }
    }

    /** Get all loaded packs */
    getPacks(): ImagePack[] {
        return this.packs;
    }

    /** Get all available emotes as a flat map */
    getAllEmotes(): Map<string, ResolvedEmote> {
        return this.emoteIndex;
    }

    /** Look up a single emote by shortcode */
    getEmote(shortcode: string): ResolvedEmote | undefined {
        return this.emoteIndex.get(shortcode);
    }

    /** Search emotes by shortcode prefix/fuzzy match */
    searchEmotes(query: string, limit = 8): ResolvedEmote[] {
        const q = query.toLowerCase();
        const results: ResolvedEmote[] = [];
        const prefixMatches: ResolvedEmote[] = [];
        const containsMatches: ResolvedEmote[] = [];

        for (const emote of this.emoteIndex.values()) {
            const sc = emote.shortcode.toLowerCase();
            if (sc.startsWith(q)) {
                prefixMatches.push(emote);
            } else if (sc.includes(q)) {
                containsMatches.push(emote);
            }
            if (prefixMatches.length + containsMatches.length >= limit * 2) break;
        }

        // Prefix matches first, then contains matches
        results.push(...prefixMatches.slice(0, limit));
        if (results.length < limit) {
            results.push(...containsMatches.slice(0, limit - results.length));
        }

        return results.slice(0, limit);
    }

    /** Get the current room ID from multiple sources */
    getCurrentRoomId(): string | null {
        // Strategy 1: URL hash (standard Element Web format)
        const hash = window.location.hash;
        // Match both encoded and unencoded room IDs: #/room/!abc:server or #/room/!abc%3Aserver
        const hashMatch = hash.match(/#\/room\/(![^/?]+)/);
        if (hashMatch) {
            const id = decodeURIComponent(hashMatch[1]);
            if (id.startsWith("!")) return id;
        }
        // Also try matching %21 (encoded !)
        const encodedMatch = hash.match(/#\/room\/(%21[^/?]+)/);
        if (encodedMatch) {
            const id = decodeURIComponent(encodedMatch[1]);
            if (id.startsWith("!")) return id;
        }

        // Strategy 2: Ask the Matrix client for the "visible" room
        if (this.client) {
            try {
                // Element Web exposes the room view store
                const roomViewStore = (window as Record<string, unknown>).RoomViewStore as
                    { getRoomId?: () => string } | undefined;
                if (roomViewStore?.getRoomId) {
                    const id = roomViewStore.getRoomId();
                    if (id) return id;
                }
            } catch { /* ignore */ }

            try {
                // Try dis.dispatch / SDK store
                const sdkStore = (window as Record<string, unknown>).mxRoomViewStore as
                    { getRoomId?: () => string } | undefined;
                if (sdkStore?.getRoomId) {
                    const id = sdkStore.getRoomId();
                    if (id) return id;
                }
            } catch { /* ignore */ }
        }

        // Strategy 3: Look at the DOM for room ID in data attributes
        const roomHeader = document.querySelector("[data-room-id]");
        if (roomHeader) {
            const id = roomHeader.getAttribute("data-room-id");
            if (id) return id;
        }

        // Strategy 4: Extract from any visible permalink/room link in the room header
        const roomLink = document.querySelector<HTMLAnchorElement>(
            ".mx_RoomHeader a[href*='#/room/'], .mx_RoomView a[href*='#/room/']"
        );
        if (roomLink) {
            const href = roomLink.getAttribute("href") ?? "";
            const linkMatch = href.match(/#\/room\/(![^/?]+)/);
            if (linkMatch) return decodeURIComponent(linkMatch[1]);
        }

        // Strategy 5: Find it via React internals on the room view element
        const roomView = document.querySelector(".mx_RoomView");
        if (roomView) {
            for (const key of Object.keys(roomView)) {
                if (key.startsWith("__reactFiber$") || key.startsWith("__reactInternalInstance$")) {
                    try {
                        const roomId = this.extractRoomIdFromFiber(
                            (roomView as Record<string, unknown>)[key] as Record<string, unknown>,
                            0,
                        );
                        if (roomId) return roomId;
                    } catch { /* ignore */ }
                }
            }
        }

        console.warn("[Emotes] getCurrentRoomId: all strategies failed. Hash:", hash);
        return null;
    }

    private extractRoomIdFromFiber(fiber: Record<string, unknown>, depth: number): string | null {
        if (depth > 15 || !fiber || typeof fiber !== "object") return null;

        const props = fiber.memoizedProps as Record<string, unknown> | undefined;
        if (props) {
            // Check common prop names for room ID
            for (const propName of ["roomId", "room_id"]) {
                const val = props[propName];
                if (typeof val === "string" && val.startsWith("!")) return val;
            }
            // Check room object
            const room = props.room as Record<string, unknown> | undefined;
            if (room && typeof room.roomId === "string") return room.roomId;
        }

        // Walk up the fiber tree
        if (fiber.return) {
            return this.extractRoomIdFromFiber(fiber.return as Record<string, unknown>, depth + 1);
        }
        return null;
    }

    /** Get the underlying Matrix client (for pack management operations) */
    getClient(): MatrixClientLike | null {
        return this.client;
    }

    /** Save user emote pack to account data */
    async saveUserPack(content: PackContent): Promise<void> {
        if (!this.client) return;
        await this.client.setAccountData(USER_EMOTES_EVENT, content as unknown as Record<string, unknown>);
    }

    /** Subscribe to a room's emote pack */
    async subscribeToRoom(roomId: string, stateKey = ""): Promise<void> {
        if (!this.client) return;
        const event = this.client.getAccountData(EMOTE_ROOMS_EVENT);
        const current = (event?.getContent() ?? {}) as unknown as EmoteRoomsContent;

        const rooms = { ...current.rooms };
        if (!rooms[roomId]) rooms[roomId] = {};
        rooms[roomId][stateKey] = {};

        await this.client.setAccountData(EMOTE_ROOMS_EVENT, { rooms } as unknown as Record<string, unknown>);
    }

    /** Unsubscribe from a room's emote pack */
    async unsubscribeFromRoom(roomId: string, stateKey = ""): Promise<void> {
        if (!this.client) return;
        const event = this.client.getAccountData(EMOTE_ROOMS_EVENT);
        const current = (event?.getContent() ?? {}) as unknown as EmoteRoomsContent;

        const rooms = { ...current.rooms };
        if (rooms[roomId]) {
            delete rooms[roomId][stateKey];
            if (Object.keys(rooms[roomId]).length === 0) delete rooms[roomId];
        }

        await this.client.setAccountData(EMOTE_ROOMS_EVENT, { rooms } as unknown as Record<string, unknown>);
    }
}

/** Singleton instance */
export const packManager = new PackManager();
