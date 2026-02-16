/*
 * EmotePicker: A floating panel for browsing and inserting custom emotes.
 * Injected as a button next to the existing emoji picker in the composer toolbar.
 */

import { packManager } from "./PackManager";
import type { ResolvedEmote, ImagePack } from "./types";
import { mxcToThumbnail } from "./mxc";

let pickerEl: HTMLDivElement | null = null;
let buttonEl: HTMLButtonElement | null = null;
let bodyObserver: MutationObserver | null = null;
let isOpen = false;
let searchQuery = "";
let onManageClick: (() => void) | null = null;
let unsubscribePacks: (() => void) | null = null;

// Named handlers for cleanup
function onKeyboardShortcut(e: KeyboardEvent): void {
    if (e.ctrlKey && e.shiftKey && e.key === "E") {
        e.preventDefault();
        togglePicker();
    }
}

function onClickOutside(e: MouseEvent): void {
    if (
        isOpen &&
        pickerEl &&
        !pickerEl.contains(e.target as Node) &&
        buttonEl &&
        !buttonEl.contains(e.target as Node)
    ) {
        closePicker();
    }
}

function onEscapeKey(e: KeyboardEvent): void {
    if (e.key === "Escape" && isOpen) {
        closePicker();
    }
}

export function initEmotePicker(manageCallback?: () => void): void {
    onManageClick = manageCallback ?? null;
    createPicker();
    injectButton();

    // Re-inject button when composer changes (room switches)
    bodyObserver = new MutationObserver(() => {
        if (!document.body.contains(buttonEl)) {
            injectButton();
        }
    });
    bodyObserver.observe(document.body, { childList: true, subtree: true });

    // Keyboard shortcut: Ctrl+Shift+E
    document.addEventListener("keydown", onKeyboardShortcut);

    // Close on click outside
    document.addEventListener("mousedown", onClickOutside);

    // Close on Escape
    document.addEventListener("keydown", onEscapeKey);

    // Refresh when packs change
    unsubscribePacks = packManager.onChange(() => {
        if (isOpen) renderPickerBody();
    });
}

export function teardownEmotePicker(): void {
    bodyObserver?.disconnect();
    bodyObserver = null;
    document.removeEventListener("keydown", onKeyboardShortcut);
    document.removeEventListener("mousedown", onClickOutside);
    document.removeEventListener("keydown", onEscapeKey);
    if (unsubscribePacks) {
        unsubscribePacks();
        unsubscribePacks = null;
    }
    if (pickerEl) {
        pickerEl.remove();
        pickerEl = null;
    }
    if (buttonEl) {
        buttonEl.remove();
        buttonEl = null;
    }
}

function createPicker(): void {
    pickerEl = document.createElement("div");
    pickerEl.className = "emote-picker";

    // Header with search + manage button (built with DOM API)
    const header = document.createElement("div");
    header.className = "emote-picker-header";

    const searchInput = document.createElement("input");
    searchInput.type = "text";
    searchInput.className = "emote-picker-search";
    searchInput.placeholder = "Search custom emotes...";
    searchInput.addEventListener("input", () => {
        searchQuery = searchInput.value.trim().toLowerCase();
        renderPickerBody();
    });

    const manageBtn = document.createElement("button");
    manageBtn.className = "emote-picker-manage-btn";
    manageBtn.title = "Manage emote packs";
    manageBtn.textContent = "\u2699"; // gear icon
    manageBtn.addEventListener("click", () => {
        if (onManageClick) {
            closePicker();
            onManageClick();
        }
    });

    header.appendChild(searchInput);
    header.appendChild(manageBtn);

    const body = document.createElement("div");
    body.className = "emote-picker-body";

    pickerEl.appendChild(header);
    pickerEl.appendChild(body);
    document.body.appendChild(pickerEl);
}

function injectButton(): void {
    const actionsBar =
        document.querySelector(".mx_MessageComposer_actions") ??
        document.querySelector(".mx_MessageComposer_buttonRow");

    if (!actionsBar) return;

    // Don't inject twice
    if (actionsBar.querySelector(".emote-picker-btn")) return;

    buttonEl = document.createElement("button");
    buttonEl.className = "emote-picker-btn";
    buttonEl.title = "Custom emotes (Ctrl+Shift+E)";
    buttonEl.textContent = "\u2728"; // sparkles emoji as icon
    buttonEl.setAttribute("aria-label", "Custom emotes");
    buttonEl.addEventListener("click", (e) => {
        e.stopPropagation();
        togglePicker();
    });

    // Insert after the emoji button if possible
    const emojiBtn = actionsBar.querySelector('[aria-label*="moji"], [aria-label*="Emoji"]');
    if (emojiBtn) {
        emojiBtn.parentNode?.insertBefore(buttonEl, emojiBtn.nextSibling);
    } else {
        actionsBar.appendChild(buttonEl);
    }
}

function togglePicker(): void {
    if (isOpen) {
        closePicker();
    } else {
        openPicker();
    }
}

function openPicker(): void {
    if (!pickerEl || !buttonEl) return;

    isOpen = true;
    searchQuery = "";

    // Position relative to the button
    const btnRect = buttonEl.getBoundingClientRect();
    pickerEl.style.bottom = `${window.innerHeight - btnRect.top + 8}px`;
    pickerEl.style.right = `${window.innerWidth - btnRect.right}px`;
    pickerEl.style.left = "auto";

    pickerEl.classList.add("visible");

    // Reset search
    const searchInput = pickerEl.querySelector(".emote-picker-search") as HTMLInputElement;
    if (searchInput) {
        searchInput.value = "";
        setTimeout(() => searchInput.focus(), 50);
    }

    renderPickerBody();
}

function closePicker(): void {
    if (!pickerEl) return;
    isOpen = false;
    pickerEl.classList.remove("visible");
}

function renderPickerBody(): void {
    if (!pickerEl) return;

    const body = pickerEl.querySelector(".emote-picker-body");
    if (!body) return;

    body.textContent = "";

    const packs = packManager.getPacks();

    if (packs.length === 0) {
        const empty = document.createElement("div");
        empty.className = "emote-picker-empty";
        empty.textContent = "No custom emote packs found. Use the \u2699 button to manage packs.";
        body.appendChild(empty);
        return;
    }

    if (searchQuery) {
        // Show search results flat
        const results = packManager.searchEmotes(searchQuery, 32);
        if (results.length === 0) {
            const empty = document.createElement("div");
            empty.className = "emote-picker-empty";
            empty.textContent = `No emotes matching "${searchQuery}"`;
            body.appendChild(empty);
            return;
        }
        const grid = createEmoteGrid(results);
        body.appendChild(grid);
    } else {
        // Show packs with sections
        for (const pack of packs) {
            if (!pack.content.images) continue;

            const emotes = getPackEmoticons(pack);
            if (emotes.length === 0) continue;

            const title = document.createElement("h4");
            title.className = "emote-picker-pack-title";
            title.textContent = pack.displayName;
            body.appendChild(title);

            const grid = createEmoteGrid(emotes);
            body.appendChild(grid);
        }
    }
}

function getPackEmoticons(pack: ImagePack): ResolvedEmote[] {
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

/** Build emote grid using DOM API (no innerHTML) */
function createEmoteGrid(emotes: ResolvedEmote[]): HTMLDivElement {
    const grid = document.createElement("div");
    grid.className = "emote-picker-grid";

    for (const emote of emotes) {
        const btn = document.createElement("button");
        btn.className = "emote-picker-emote";
        btn.title = `:${emote.shortcode}:`;

        const img = document.createElement("img");
        img.src = emote.httpUrl;
        img.alt = `:${emote.shortcode}:`;
        img.loading = "lazy";
        btn.appendChild(img);

        btn.addEventListener("click", () => {
            insertEmoteIntoComposer(emote);
            closePicker();
        });
        grid.appendChild(btn);
    }

    return grid;
}

function insertEmoteIntoComposer(emote: ResolvedEmote): void {
    const composer =
        document.querySelector<HTMLElement>('[role="textbox"][contenteditable="true"]') ??
        document.querySelector<HTMLElement>(".mx_BasicMessageComposer_input") ??
        document.querySelector<HTMLElement>(".mx_EditMessageComposer [contenteditable]");

    if (!composer) {
        console.warn("[Emotes] No composer found to insert emote");
        return;
    }

    composer.focus();

    // Build emote DOM node for insertion
    const img = document.createElement("img");
    img.dataset.mxEmoticon = "";
    img.src = emote.mxcUrl;
    img.alt = `:${emote.shortcode}:`;
    img.title = `:${emote.shortcode}:`;
    img.height = 32;
    img.style.height = "32px";
    img.style.verticalAlign = "middle";
    img.style.objectFit = "contain";
    img.style.margin = "0 2px";

    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        range.deleteContents();
        const space = document.createTextNode(" ");
        const frag = document.createDocumentFragment();
        frag.appendChild(img);
        frag.appendChild(space);
        range.insertNode(frag);
        range.setStartAfter(space);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
        composer.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
    } else {
        // Fallback: insert plain text shortcode
        insertPlainText(composer, `:${emote.shortcode}: `);
    }
}

function insertPlainText(composer: HTMLElement, text: string): void {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        range.deleteContents();
        const textNode = document.createTextNode(text);
        range.insertNode(textNode);
        range.setStartAfter(textNode);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
    } else {
        composer.textContent = (composer.textContent ?? "") + text;
    }
    composer.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
}
