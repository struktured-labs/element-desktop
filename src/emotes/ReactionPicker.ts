/*
 * ReactionPicker: Adds custom emote reaction support to messages.
 * Injects a button into Element Web's message hover toolbar (MessageActionBar)
 * that opens a mini emote picker for sending custom emote reactions.
 */

import { packManager } from "./PackManager";
import type { ResolvedEmote } from "./types";
import { mxcToThumbnail } from "./mxc";

let reactionPopup: HTMLDivElement | null = null;
let currentEventId: string | null = null;
let searchQuery = "";

export function initReactionPicker(): void {
    createReactionPopup();

    // Watch for MessageActionBar appearing in the DOM (shown on message hover)
    const observer = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
            for (const node of mutation.addedNodes) {
                if (node instanceof HTMLElement) {
                    injectReactionButtons(node);
                }
            }
        }
    });

    observer.observe(document.body, { childList: true, subtree: true });

    // Also process any already-visible action bars
    injectAllExisting();

    // Close popup on click outside
    document.addEventListener("mousedown", (e) => {
        if (
            reactionPopup &&
            reactionPopup.classList.contains("visible") &&
            !reactionPopup.contains(e.target as Node)
        ) {
            closeReactionPopup();
        }
    });

    // Close on Escape
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && reactionPopup?.classList.contains("visible")) {
            closeReactionPopup();
        }
    });
}

function injectAllExisting(): void {
    const actionBars = document.querySelectorAll(".mx_MessageActionBar");
    for (const bar of actionBars) {
        injectButtonIntoBar(bar as HTMLElement);
    }
}

function injectReactionButtons(root: HTMLElement): void {
    // Check if the added node IS an action bar
    if (root.classList?.contains("mx_MessageActionBar")) {
        injectButtonIntoBar(root);
        return;
    }
    // Or contains action bars
    const bars = root.querySelectorAll?.(".mx_MessageActionBar");
    if (bars) {
        for (const bar of bars) {
            injectButtonIntoBar(bar as HTMLElement);
        }
    }
}

function injectButtonIntoBar(actionBar: HTMLElement): void {
    // Don't inject twice
    if (actionBar.querySelector(".emote-react-btn")) return;

    const btn = document.createElement("button");
    btn.className = "emote-react-btn";
    btn.title = "React with custom emote";
    btn.setAttribute("aria-label", "React with custom emote");
    btn.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>`;

    btn.addEventListener("click", (e) => {
        e.stopPropagation();
        e.preventDefault();
        const eventId = findEventId(actionBar);
        console.log("[Emotes] Reaction button clicked, found eventId:", eventId);
        if (eventId) {
            openReactionPopup(eventId, btn);
        } else {
            console.warn("[Emotes] Could not find event ID for reaction. DOM dump of ancestors:");
            dumpAncestors(actionBar);
            showToast("Could not find message ID", true);
        }
    });

    // Insert at the beginning of the action bar (before other buttons)
    const firstChild = actionBar.firstChild;
    if (firstChild) {
        actionBar.insertBefore(btn, firstChild);
    } else {
        actionBar.appendChild(btn);
    }
}

function dumpAncestors(el: HTMLElement): void {
    let current: HTMLElement | null = el;
    let depth = 0;
    while (current && depth < 15) {
        const attrs: string[] = [];
        for (const attr of current.attributes) {
            if (attr.name === "class" || attr.name.startsWith("data-") || attr.name === "id") {
                attrs.push(`${attr.name}="${attr.value.slice(0, 80)}"`);
            }
        }
        console.log(`[Emotes]   ${"  ".repeat(depth)}<${current.tagName.toLowerCase()} ${attrs.join(" ")}>`);
        current = current.parentElement;
        depth++;
    }
}

function findEventId(actionBar: HTMLElement): string | null {
    // Strategy 1: Walk up from the action bar looking for data attributes
    let el: HTMLElement | null = actionBar;
    while (el) {
        // data-scroll-tokens is the primary way Element Web marks event tiles
        const scrollTokens = el.getAttribute("data-scroll-tokens");
        if (scrollTokens) {
            const id = scrollTokens.split(",")[0];
            console.log("[Emotes] Found event ID via data-scroll-tokens:", id);
            return id;
        }

        // data-event-id
        const eventId = el.getAttribute("data-event-id");
        if (eventId) {
            console.log("[Emotes] Found event ID via data-event-id:", eventId);
            return eventId;
        }

        el = el.parentElement;
    }

    // Strategy 2: Find the closest event tile and extract from timestamp permalink
    el = actionBar;
    while (el) {
        if (el.classList?.contains("mx_EventTile") || el.getAttribute("data-testid")?.includes("event")) {
            // Look for the timestamp link which contains the event ID
            const timeLink = el.querySelector<HTMLAnchorElement>("a.mx_MessageTimestamp, a[href*='/$'], a[href*='%24']");
            if (timeLink) {
                const href = timeLink.getAttribute("href") ?? "";
                // Event IDs start with $ - in URLs it can be encoded as %24
                const match = href.match(/[/%](\$[^/?&]+|%24[^/?&]+)/);
                if (match) {
                    const id = decodeURIComponent(match[1]);
                    console.log("[Emotes] Found event ID via timestamp link:", id);
                    return id;
                }
            }

            // Check for any element with an ID that contains $
            const idEl = el.querySelector("[id*='$']");
            if (idEl) {
                const match = idEl.id.match(/(\$\S+)/);
                if (match) {
                    console.log("[Emotes] Found event ID via element id:", match[1]);
                    return match[1];
                }
            }
        }
        el = el.parentElement;
    }

    // Strategy 3: Look for ANY data attribute on ancestors that contains an event ID pattern
    el = actionBar;
    while (el) {
        for (const attr of el.attributes) {
            const val = attr.value;
            // Matrix event IDs look like $xxxxx:server or $base64
            if (val.startsWith("$") && val.length > 5) {
                console.log("[Emotes] Found event ID via attribute", attr.name, ":", val.split(",")[0]);
                return val.split(",")[0];
            }
        }
        el = el.parentElement;
    }

    // Strategy 4: Look for React fiber data (Element Web uses React)
    el = actionBar;
    while (el) {
        // React stores component data in __reactFiber$ or __reactInternalInstance$ properties
        for (const key of Object.keys(el)) {
            if (key.startsWith("__reactFiber$") || key.startsWith("__reactInternalInstance$")) {
                try {
                    const fiber = (el as Record<string, unknown>)[key] as Record<string, unknown>;
                    const eventId = extractEventIdFromFiber(fiber, 0);
                    if (eventId) {
                        console.log("[Emotes] Found event ID via React fiber:", eventId);
                        return eventId;
                    }
                } catch {
                    // Ignore fiber traversal errors
                }
            }
        }
        el = el.parentElement;
    }

    return null;
}

function extractEventIdFromFiber(fiber: Record<string, unknown>, depth: number): string | null {
    if (depth > 10) return null;
    if (!fiber || typeof fiber !== "object") return null;

    // Check memoizedProps for event data
    const props = fiber.memoizedProps as Record<string, unknown> | undefined;
    if (props) {
        // Direct event ID prop
        if (typeof props.eventId === "string" && props.eventId.startsWith("$")) {
            return props.eventId;
        }
        // mxEvent prop (common in Element Web components)
        const mxEvent = props.mxEvent as Record<string, unknown> | undefined;
        if (mxEvent) {
            const id = (mxEvent.event as Record<string, unknown>)?.event_id as string
                ?? mxEvent.getId?.() as string;
            if (typeof id === "string" && id.startsWith("$")) return id;
        }
        // Check for event in various prop names
        for (const propName of ["event", "mxEvent", "timelineEvent"]) {
            const evt = props[propName] as Record<string, unknown> | undefined;
            if (evt && typeof evt === "object") {
                if (typeof (evt as { getId?: () => string }).getId === "function") {
                    const id = (evt as { getId: () => string }).getId();
                    if (typeof id === "string" && id.startsWith("$")) return id;
                }
                const evtInner = evt.event as Record<string, unknown> | undefined;
                if (evtInner && typeof evtInner.event_id === "string") {
                    return evtInner.event_id;
                }
            }
        }
    }

    // Walk up the fiber tree (return)
    if (fiber.return) {
        return extractEventIdFromFiber(fiber.return as Record<string, unknown>, depth + 1);
    }

    return null;
}

function createReactionPopup(): void {
    reactionPopup = document.createElement("div");
    reactionPopup.className = "emote-reaction-picker";

    reactionPopup.innerHTML = `
        <div class="emote-reaction-picker-header">
            <input type="text" class="emote-reaction-search" placeholder="Search emotes..." />
        </div>
        <div class="emote-reaction-picker-body"></div>
    `;

    const searchInput = reactionPopup.querySelector(".emote-reaction-search") as HTMLInputElement;
    searchInput.addEventListener("input", () => {
        searchQuery = searchInput.value.trim().toLowerCase();
        renderReactionPopupBody();
    });

    // Prevent clicks inside from closing or propagating
    reactionPopup.addEventListener("mousedown", (e) => {
        e.stopPropagation();
    });

    document.body.appendChild(reactionPopup);
}

function openReactionPopup(eventId: string, anchorBtn: HTMLElement): void {
    if (!reactionPopup) return;

    currentEventId = eventId;
    searchQuery = "";

    // Position near the button
    const btnRect = anchorBtn.getBoundingClientRect();

    reactionPopup.style.position = "fixed";
    reactionPopup.style.left = `${btnRect.left}px`;
    reactionPopup.style.bottom = `${window.innerHeight - btnRect.top + 8}px`;

    // Ensure it doesn't go off-screen to the right
    const popupWidth = 300;
    if (btnRect.left + popupWidth > window.innerWidth) {
        reactionPopup.style.left = `${window.innerWidth - popupWidth - 8}px`;
    }

    reactionPopup.classList.add("visible");

    // Reset search
    const searchInput = reactionPopup.querySelector(".emote-reaction-search") as HTMLInputElement;
    if (searchInput) {
        searchInput.value = "";
        setTimeout(() => searchInput.focus(), 50);
    }

    renderReactionPopupBody();
}

function closeReactionPopup(): void {
    if (!reactionPopup) return;
    reactionPopup.classList.remove("visible");
    currentEventId = null;
    searchQuery = "";
}

function renderReactionPopupBody(): void {
    if (!reactionPopup) return;

    const body = reactionPopup.querySelector(".emote-reaction-picker-body");
    if (!body) return;

    body.innerHTML = "";

    const packs = packManager.getPacks();

    if (packs.length === 0) {
        body.innerHTML = `<div class="emote-reaction-empty">No custom emote packs found.</div>`;
        return;
    }

    if (searchQuery) {
        const results = packManager.searchEmotes(searchQuery, 24);
        if (results.length === 0) {
            body.innerHTML = `<div class="emote-reaction-empty">No emotes matching "${escapeHtml(searchQuery)}"</div>`;
            return;
        }
        const grid = createReactionGrid(results);
        body.appendChild(grid);
    } else {
        // Show all packs
        for (const pack of packs) {
            if (!pack.content.images) continue;

            const emotes = getPackEmoticons(pack);
            if (emotes.length === 0) continue;

            const title = document.createElement("div");
            title.className = "emote-reaction-pack-title";
            title.textContent = pack.displayName;
            body.appendChild(title);

            const grid = createReactionGrid(emotes);
            body.appendChild(grid);
        }
    }
}

function getPackEmoticons(pack: { content: { pack?: { usage?: string[] }; images?: Record<string, { url: string; body?: string; usage?: string[] }> }; id: string; displayName: string }): ResolvedEmote[] {
    const emotes: ResolvedEmote[] = [];
    if (!pack.content.images) return emotes;
    const packUsage = pack.content.pack?.usage;

    for (const [shortcode, image] of Object.entries(pack.content.images)) {
        const usage = image.usage ?? packUsage ?? ["emoticon"];
        if (!usage.includes("emoticon")) continue;

        emotes.push({
            shortcode,
            mxcUrl: image.url,
            httpUrl: mxcToThumbnail(image.url, 64, 64),
            body: image.body ?? shortcode,
            packId: pack.id,
            packName: pack.displayName,
            usage: usage as ("emoticon" | "sticker")[],
        });
    }

    return emotes;
}

function createReactionGrid(emotes: ResolvedEmote[]): HTMLDivElement {
    const grid = document.createElement("div");
    grid.className = "emote-reaction-grid";

    for (const emote of emotes) {
        const btn = document.createElement("button");
        btn.className = "emote-reaction-emote";
        btn.title = `:${emote.shortcode}:`;
        btn.innerHTML = `<img src="${escapeAttr(emote.httpUrl)}" alt=":${escapeAttr(emote.shortcode)}:" loading="lazy" />`;
        btn.addEventListener("click", (e) => {
            e.stopPropagation();
            e.preventDefault();
            sendReaction(emote);
            closeReactionPopup();
        });
        grid.appendChild(btn);
    }

    return grid;
}

async function sendReaction(emote: ResolvedEmote): Promise<void> {
    const eventId = currentEventId;
    if (!eventId) {
        console.error("[Emotes] No event ID for reaction");
        showToast("No event ID found", true);
        return;
    }

    const client = packManager.getClient();
    if (!client) {
        console.error("[Emotes] No Matrix client available");
        showToast("Matrix client not available", true);
        return;
    }

    const roomId = packManager.getCurrentRoomId();
    console.log("[Emotes] Current room ID:", roomId, "| URL hash:", window.location.hash);
    if (!roomId) {
        console.error("[Emotes] Could not determine current room. Hash:", window.location.hash);
        showToast("Could not determine room", true);
        return;
    }

    const reactionContent = {
        "m.relates_to": {
            rel_type: "m.annotation",
            event_id: eventId,
            key: `:${emote.shortcode}:`,
        },
    };

    console.log(`[Emotes] Sending reaction :${emote.shortcode}: to event ${eventId} in room ${roomId}`);
    console.log("[Emotes] Reaction content:", JSON.stringify(reactionContent));

    try {
        // Try the standard sendEvent method
        if (typeof client.sendEvent === "function") {
            console.log("[Emotes] Using client.sendEvent()");
            await client.sendEvent(roomId, "m.reaction", reactionContent as unknown as Record<string, unknown>);
            console.log("[Emotes] Reaction sent successfully via sendEvent");
            showToast(`:${emote.shortcode}: sent!`);
            return;
        }
    } catch (err) {
        console.warn("[Emotes] client.sendEvent failed:", err);
        // Fall through to try alternative methods
    }

    // Fallback: use the Matrix C-S API directly via fetch
    try {
        console.log("[Emotes] Falling back to direct HTTP API call");
        const hsUrl = client.getHomeserverUrl().replace(/\/$/, "");
        const txnId = `emote_${Date.now()}_${Math.random().toString(36).slice(2)}`;

        // Get access token from the client
        const accessToken = getAccessToken(client);
        if (!accessToken) {
            console.error("[Emotes] Could not get access token");
            showToast("Auth error - no access token", true);
            return;
        }

        const url = `${hsUrl}/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/m.reaction/${encodeURIComponent(txnId)}`;
        console.log("[Emotes] PUT", url);

        const resp = await fetch(url, {
            method: "PUT",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify(reactionContent),
        });

        if (resp.ok) {
            console.log("[Emotes] Reaction sent successfully via HTTP API");
            showToast(`:${emote.shortcode}: sent!`);
        } else {
            const body = await resp.text();
            console.error("[Emotes] HTTP API error:", resp.status, body);
            showToast(`Failed: ${resp.status}`, true);
        }
    } catch (err) {
        console.error("[Emotes] Failed to send reaction via HTTP:", err);
        showToast("Failed to send reaction", true);
    }
}

function getAccessToken(client: unknown): string | null {
    const c = client as Record<string, unknown>;

    // Try common matrix-js-sdk methods/properties for getting the access token
    if (typeof c.getAccessToken === "function") {
        return c.getAccessToken() as string;
    }
    if (typeof c.http === "object" && c.http) {
        const http = c.http as Record<string, unknown>;
        if (typeof http.opts === "object" && http.opts) {
            const opts = http.opts as Record<string, unknown>;
            if (typeof opts.accessToken === "string") return opts.accessToken;
        }
    }
    if (typeof c.credentials === "object" && c.credentials) {
        const creds = c.credentials as Record<string, unknown>;
        if (typeof creds.accessToken === "string") return creds.accessToken;
    }
    // Try accessing via store
    if (typeof c.store === "object" && c.store) {
        const store = c.store as Record<string, unknown>;
        if (typeof store.getAccountData === "function") {
            // not useful for token
        }
    }
    // Last resort: check localStorage
    try {
        const token = localStorage.getItem("mx_access_token");
        if (token) return token;
    } catch {
        // Ignore
    }
    return null;
}

function showToast(message: string, isError = false): void {
    const toast = document.createElement("div");
    toast.style.cssText = `
        position: fixed;
        bottom: 80px;
        left: 50%;
        transform: translateX(-50%);
        padding: 8px 16px;
        border-radius: 8px;
        font-size: 13px;
        font-weight: 500;
        z-index: 20000;
        pointer-events: none;
        transition: opacity 0.3s;
        background: ${isError ? "#c62828" : "#2e7d32"};
        color: white;
        box-shadow: 0 4px 12px rgba(0,0,0,0.2);
    `;
    toast.textContent = message;
    document.body.appendChild(toast);

    setTimeout(() => {
        toast.style.opacity = "0";
        setTimeout(() => toast.remove(), 300);
    }, 2000);
}

function escapeHtml(s: string): string {
    const div = document.createElement("div");
    div.textContent = s;
    return div.innerHTML;
}

function escapeAttr(s: string): string {
    return s
        .replace(/&/g, "&amp;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
}
