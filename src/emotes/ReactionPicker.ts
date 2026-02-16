/*
 * ReactionPicker: Adds custom emote reaction support to messages.
 * Injects a button into Element Web's message hover toolbar (MessageActionBar)
 * that opens a mini emote picker for sending custom emote reactions.
 */

import { packManager } from "./PackManager";
import type { ResolvedEmote } from "./types";
import { mxcToThumbnail } from "./mxc";

let reactionPopup: HTMLDivElement | null = null;
let actionBarObserver: MutationObserver | null = null;
let currentEventId: string | null = null;
let searchQuery = "";

// Named handlers for cleanup
function onClickOutside(e: MouseEvent): void {
    if (
        reactionPopup &&
        reactionPopup.classList.contains("visible") &&
        !reactionPopup.contains(e.target as Node)
    ) {
        closeReactionPopup();
    }
}

function onEscapeKey(e: KeyboardEvent): void {
    if (e.key === "Escape" && reactionPopup?.classList.contains("visible")) {
        closeReactionPopup();
    }
}

export function initReactionPicker(): void {
    createReactionPopup();

    // Watch for MessageActionBar appearing in the DOM (shown on message hover)
    actionBarObserver = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
            for (const node of mutation.addedNodes) {
                if (node instanceof HTMLElement) {
                    injectReactionButtons(node);
                }
            }
        }
    });

    actionBarObserver.observe(document.body, { childList: true, subtree: true });

    // Also process any already-visible action bars
    injectAllExisting();

    document.addEventListener("mousedown", onClickOutside);
    document.addEventListener("keydown", onEscapeKey);
}

export function teardownReactionPicker(): void {
    actionBarObserver?.disconnect();
    actionBarObserver = null;
    document.removeEventListener("mousedown", onClickOutside);
    document.removeEventListener("keydown", onEscapeKey);
    if (reactionPopup) {
        reactionPopup.remove();
        reactionPopup = null;
    }
}

function injectAllExisting(): void {
    const actionBars = document.querySelectorAll(".mx_MessageActionBar");
    for (const bar of actionBars) {
        injectButtonIntoBar(bar as HTMLElement);
    }
}

function injectReactionButtons(root: HTMLElement): void {
    if (root.classList?.contains("mx_MessageActionBar")) {
        injectButtonIntoBar(root);
        return;
    }
    const bars = root.querySelectorAll?.(".mx_MessageActionBar");
    if (bars) {
        for (const bar of bars) {
            injectButtonIntoBar(bar as HTMLElement);
        }
    }
}

function injectButtonIntoBar(actionBar: HTMLElement): void {
    if (actionBar.querySelector(".emote-react-btn")) return;

    const btn = document.createElement("button");
    btn.className = "emote-react-btn";
    btn.title = "React with custom emote";
    btn.setAttribute("aria-label", "React with custom emote");

    // Build SVG icon via DOM (no innerHTML)
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", "18");
    svg.setAttribute("height", "18");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z");
    svg.appendChild(path);
    btn.appendChild(svg);

    btn.addEventListener("click", (e) => {
        e.stopPropagation();
        e.preventDefault();
        const eventId = findEventId(actionBar);
        if (eventId) {
            openReactionPopup(eventId, btn);
        } else {
            console.warn("[Emotes] Could not find event ID for reaction");
            showToast("Could not find message ID", true);
        }
    });

    const firstChild = actionBar.firstChild;
    if (firstChild) {
        actionBar.insertBefore(btn, firstChild);
    } else {
        actionBar.appendChild(btn);
    }
}

function findEventId(actionBar: HTMLElement): string | null {
    // Strategy 1: Walk up looking for data-scroll-tokens or data-event-id
    let el: HTMLElement | null = actionBar;
    while (el) {
        const scrollTokens = el.getAttribute("data-scroll-tokens");
        if (scrollTokens) {
            return scrollTokens.split(",")[0];
        }
        const eventId = el.getAttribute("data-event-id");
        if (eventId) return eventId;
        el = el.parentElement;
    }

    // Strategy 2: Timestamp permalink
    el = actionBar;
    while (el) {
        if (el.classList?.contains("mx_EventTile") || el.getAttribute("data-testid")?.includes("event")) {
            const timeLink = el.querySelector<HTMLAnchorElement>("a.mx_MessageTimestamp, a[href*='/$'], a[href*='%24']");
            if (timeLink) {
                const href = timeLink.getAttribute("href") ?? "";
                const match = href.match(/[/%](\$[^/?&]+|%24[^/?&]+)/);
                if (match) return decodeURIComponent(match[1]);
            }
        }
        el = el.parentElement;
    }

    // Strategy 3: Any data attribute with event ID pattern
    el = actionBar;
    while (el) {
        for (const attr of el.attributes) {
            if (attr.value.startsWith("$") && attr.value.length > 5) {
                return attr.value.split(",")[0];
            }
        }
        el = el.parentElement;
    }

    // Strategy 4: React fiber (last resort, may break across React versions)
    el = actionBar;
    while (el) {
        try {
            for (const key of Object.keys(el)) {
                if (!key.startsWith("__reactFiber$") && !key.startsWith("__reactInternalInstance$")) continue;
                const fiber = (el as Record<string, unknown>)[key] as Record<string, unknown>;
                const eventId = extractEventIdFromFiber(fiber, 0);
                if (eventId) return eventId;
            }
        } catch {
            // React internals may change — fail silently
        }
        el = el.parentElement;
    }

    return null;
}

function extractEventIdFromFiber(fiber: Record<string, unknown> | null, depth: number): string | null {
    if (!fiber || typeof fiber !== "object" || depth > 10) return null;

    try {
        const props = fiber.memoizedProps as Record<string, unknown> | undefined;
        if (props && typeof props === "object") {
            if (typeof props.eventId === "string" && props.eventId.startsWith("$")) {
                return props.eventId;
            }
            // mxEvent prop
            const mxEvent = props.mxEvent as Record<string, unknown> | undefined;
            if (mxEvent && typeof mxEvent === "object") {
                if (typeof (mxEvent as { getId?: () => string }).getId === "function") {
                    const id = (mxEvent as { getId: () => string }).getId();
                    if (typeof id === "string" && id.startsWith("$")) return id;
                }
                const inner = mxEvent.event as Record<string, unknown> | undefined;
                if (inner && typeof inner.event_id === "string") return inner.event_id;
            }
            for (const propName of ["event", "timelineEvent"]) {
                const evt = props[propName] as Record<string, unknown> | undefined;
                if (evt && typeof evt === "object") {
                    if (typeof (evt as { getId?: () => string }).getId === "function") {
                        const id = (evt as { getId: () => string }).getId();
                        if (typeof id === "string" && id.startsWith("$")) return id;
                    }
                }
            }
        }
    } catch {
        // Ignore property access errors
    }

    try {
        if (fiber.return) {
            return extractEventIdFromFiber(fiber.return as Record<string, unknown>, depth + 1);
        }
    } catch {
        // Ignore
    }

    return null;
}

function createReactionPopup(): void {
    reactionPopup = document.createElement("div");
    reactionPopup.className = "emote-reaction-picker";

    // Build header with DOM API (no innerHTML)
    const header = document.createElement("div");
    header.className = "emote-reaction-picker-header";

    const searchInput = document.createElement("input");
    searchInput.type = "text";
    searchInput.className = "emote-reaction-search";
    searchInput.placeholder = "Search emotes...";
    searchInput.addEventListener("input", () => {
        searchQuery = searchInput.value.trim().toLowerCase();
        renderReactionPopupBody();
    });

    header.appendChild(searchInput);

    const body = document.createElement("div");
    body.className = "emote-reaction-picker-body";

    reactionPopup.appendChild(header);
    reactionPopup.appendChild(body);

    // Prevent clicks inside from closing
    reactionPopup.addEventListener("mousedown", (e) => {
        e.stopPropagation();
    });

    document.body.appendChild(reactionPopup);
}

function openReactionPopup(eventId: string, anchorBtn: HTMLElement): void {
    if (!reactionPopup) return;

    currentEventId = eventId;
    searchQuery = "";

    const btnRect = anchorBtn.getBoundingClientRect();
    reactionPopup.style.position = "fixed";
    reactionPopup.style.left = `${btnRect.left}px`;
    reactionPopup.style.bottom = `${window.innerHeight - btnRect.top + 8}px`;

    const popupWidth = 300;
    if (btnRect.left + popupWidth > window.innerWidth) {
        reactionPopup.style.left = `${window.innerWidth - popupWidth - 8}px`;
    }

    reactionPopup.classList.add("visible");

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

    body.textContent = "";

    const packs = packManager.getPacks();

    if (packs.length === 0) {
        const empty = document.createElement("div");
        empty.className = "emote-reaction-empty";
        empty.textContent = "No custom emote packs found.";
        body.appendChild(empty);
        return;
    }

    if (searchQuery) {
        const results = packManager.searchEmotes(searchQuery, 24);
        if (results.length === 0) {
            const empty = document.createElement("div");
            empty.className = "emote-reaction-empty";
            empty.textContent = `No emotes matching "${searchQuery}"`;
            body.appendChild(empty);
            return;
        }
        body.appendChild(createReactionGrid(results));
    } else {
        for (const pack of packs) {
            if (!pack.content.images) continue;

            const emotes = getPackEmoticons(pack);
            if (emotes.length === 0) continue;

            const title = document.createElement("div");
            title.className = "emote-reaction-pack-title";
            title.textContent = pack.displayName;
            body.appendChild(title);

            body.appendChild(createReactionGrid(emotes));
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

/** Build reaction grid using DOM API (no innerHTML) */
function createReactionGrid(emotes: ResolvedEmote[]): HTMLDivElement {
    const grid = document.createElement("div");
    grid.className = "emote-reaction-grid";

    for (const emote of emotes) {
        const btn = document.createElement("button");
        btn.className = "emote-reaction-emote";
        btn.title = `:${emote.shortcode}:`;

        const img = document.createElement("img");
        img.src = emote.httpUrl;
        img.alt = `:${emote.shortcode}:`;
        img.loading = "lazy";
        btn.appendChild(img);

        btn.addEventListener("click", (e) => {
            e.stopPropagation();
            e.preventDefault();
            void sendReaction(emote);
            closeReactionPopup();
        });
        grid.appendChild(btn);
    }

    return grid;
}

async function sendReaction(emote: ResolvedEmote): Promise<void> {
    const eventId = currentEventId;
    if (!eventId) {
        showToast("No event ID found", true);
        return;
    }

    const client = packManager.getClient();
    if (!client) {
        showToast("Matrix client not available", true);
        return;
    }

    const roomId = packManager.getCurrentRoomId();
    if (!roomId) {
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

    try {
        await client.sendEvent(roomId, "m.reaction", reactionContent as unknown as Record<string, unknown>);
        showToast(`:${emote.shortcode}: sent!`);
    } catch (err) {
        console.error("[Emotes] client.sendEvent failed:", err);

        // Fallback: use the Matrix C-S API directly
        try {
            const hsUrl = client.getHomeserverUrl().replace(/\/$/, "");
            const txnId = `emote_${Date.now()}_${Math.random().toString(36).slice(2)}`;
            const accessToken = client.getAccessToken();

            if (!accessToken) {
                showToast("Auth error - no access token", true);
                return;
            }

            const url = `${hsUrl}/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/m.reaction/${encodeURIComponent(txnId)}`;
            const resp = await fetch(url, {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${accessToken}`,
                },
                body: JSON.stringify(reactionContent),
            });

            if (resp.ok) {
                showToast(`:${emote.shortcode}: sent!`);
            } else {
                const body = await resp.text();
                console.error("[Emotes] HTTP API error:", resp.status, body);
                showToast(`Failed: ${resp.status}`, true);
            }
        } catch (httpErr) {
            console.error("[Emotes] Failed to send reaction via HTTP:", httpErr);
            showToast("Failed to send reaction", true);
        }
    }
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
