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
    // Use a sparkle/star character as icon
    btn.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>`;

    btn.addEventListener("click", (e) => {
        e.stopPropagation();
        e.preventDefault();
        const eventId = findEventId(actionBar);
        if (eventId) {
            openReactionPopup(eventId, btn);
        } else {
            console.warn("[Emotes] Could not find event ID for reaction");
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

function findEventId(actionBar: HTMLElement): string | null {
    // Walk up from the action bar to find the event tile
    let el: HTMLElement | null = actionBar;
    while (el) {
        // Element Web uses data-scroll-tokens on event tiles, which contains the event ID
        const scrollTokens = el.getAttribute("data-scroll-tokens");
        if (scrollTokens) {
            // Can be comma-separated, first one is the event ID
            return scrollTokens.split(",")[0];
        }

        // Also check data-event-id
        const eventId = el.getAttribute("data-event-id");
        if (eventId) return eventId;

        // Check if this is an event tile with an ID like mx_EventTile_$eventId
        if (el.id?.startsWith("mx_EventTile_")) {
            return el.id.replace("mx_EventTile_", "");
        }

        // Check for the event tile class with timeline event data
        if (el.classList?.contains("mx_EventTile")) {
            // Try to find event ID from nested permalink or timestamp link
            const permalink = el.querySelector<HTMLAnchorElement>("a[href*='/$']");
            if (permalink) {
                const match = permalink.href.match(/\/(\$[^/?]+)/);
                if (match) return decodeURIComponent(match[1]);
            }
        }

        el = el.parentElement;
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

function sendReaction(emote: ResolvedEmote): void {
    if (!currentEventId) {
        console.warn("[Emotes] No event ID for reaction");
        return;
    }

    const client = packManager.getClient();
    if (!client) {
        console.warn("[Emotes] No Matrix client available");
        return;
    }

    const roomId = packManager.getCurrentRoomId();
    if (!roomId) {
        console.warn("[Emotes] Could not determine current room");
        return;
    }

    // Send m.reaction event
    // The reaction key is the shortcode for custom emotes.
    // Some clients also recognize mxc:// URLs as reaction keys.
    // We use the shortcode format for best compatibility.
    const reactionContent = {
        "m.relates_to": {
            rel_type: "m.annotation",
            event_id: currentEventId,
            key: `:${emote.shortcode}:`,
        },
    };

    console.log(`[Emotes] Sending custom emote reaction :${emote.shortcode}: to ${currentEventId}`);

    void client.sendEvent(roomId, "m.reaction", reactionContent as unknown as Record<string, unknown>).then(
        () => console.log("[Emotes] Reaction sent successfully"),
        (err: unknown) => console.error("[Emotes] Failed to send reaction:", err),
    );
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
