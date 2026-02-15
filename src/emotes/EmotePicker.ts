/*
 * EmotePicker: A floating panel for browsing and inserting custom emotes.
 * Injected as a button next to the existing emoji picker in the composer toolbar.
 */

import { packManager } from "./PackManager";
import type { ResolvedEmote, ImagePack } from "./types";
import { mxcToThumbnail, resolveEmoteUrl } from "./mxc";

let pickerEl: HTMLDivElement | null = null;
let buttonEl: HTMLButtonElement | null = null;
let isOpen = false;
let searchQuery = "";
let onManageClick: (() => void) | null = null;

export function initEmotePicker(manageCallback?: () => void): void {
    onManageClick = manageCallback ?? null;
    createPicker();
    injectButton();

    // Re-inject button when composer changes (room switches)
    const bodyObserver = new MutationObserver(() => {
        if (!document.body.contains(buttonEl)) {
            injectButton();
        }
    });
    bodyObserver.observe(document.body, { childList: true, subtree: true });

    // Keyboard shortcut: Ctrl+Shift+E
    document.addEventListener("keydown", (e) => {
        if (e.ctrlKey && e.shiftKey && e.key === "E") {
            e.preventDefault();
            togglePicker();
        }
    });

    // Close on click outside
    document.addEventListener("mousedown", (e) => {
        if (
            isOpen &&
            pickerEl &&
            !pickerEl.contains(e.target as Node) &&
            buttonEl &&
            !buttonEl.contains(e.target as Node)
        ) {
            closePicker();
        }
    });

    // Close on Escape
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && isOpen) {
            closePicker();
        }
    });

    // Refresh when packs change
    packManager.onChange(() => {
        if (isOpen) renderPickerBody();
    });
}

function createPicker(): void {
    pickerEl = document.createElement("div");
    pickerEl.className = "emote-picker";

    pickerEl.innerHTML = `
        <div class="emote-picker-header">
            <input type="text" class="emote-picker-search" placeholder="Search custom emotes..." />
            <button class="emote-picker-manage-btn" title="Manage emote packs">&#9881;</button>
        </div>
        <div class="emote-picker-body"></div>
    `;

    // Search handler
    const searchInput = pickerEl.querySelector(".emote-picker-search") as HTMLInputElement;
    searchInput.addEventListener("input", () => {
        searchQuery = searchInput.value.trim().toLowerCase();
        renderPickerBody();
    });

    // Manage button
    const manageBtn = pickerEl.querySelector(".emote-picker-manage-btn") as HTMLButtonElement;
    manageBtn.addEventListener("click", () => {
        if (onManageClick) {
            closePicker();
            onManageClick();
        }
    });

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
    buttonEl.innerHTML = "&#x2728;"; // sparkles emoji as icon
    buttonEl.setAttribute("aria-label", "Custom emotes");
    buttonEl.addEventListener("click", (e) => {
        e.stopPropagation();
        togglePicker();
    });

    // Insert before the last button (usually the send button) or at the end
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

    body.innerHTML = "";

    const packs = packManager.getPacks();

    if (packs.length === 0) {
        body.innerHTML = `
            <div class="emote-picker-empty">
                No custom emote packs found.<br>
                Use the &#9881; button to manage packs.
            </div>
        `;
        return;
    }

    if (searchQuery) {
        // Show search results flat
        const results = packManager.searchEmotes(searchQuery, 32);
        if (results.length === 0) {
            body.innerHTML = `<div class="emote-picker-empty">No emotes matching "${escapeHtml(searchQuery)}"</div>`;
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

function createEmoteGrid(emotes: ResolvedEmote[]): HTMLDivElement {
    const grid = document.createElement("div");
    grid.className = "emote-picker-grid";

    for (const emote of emotes) {
        const btn = document.createElement("button");
        btn.className = "emote-picker-emote";
        btn.title = `:${emote.shortcode}:`;
        btn.innerHTML = `<img src="${escapeAttr(emote.httpUrl)}" alt=":${escapeAttr(emote.shortcode)}:" loading="lazy" />`;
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

    // Strategy 1: Try execCommand (works for basic contenteditable)
    const html = `<img data-mx-emoticon src="${escapeAttr(emote.mxcUrl)}" alt=":${escapeAttr(emote.shortcode)}:" title=":${escapeAttr(emote.shortcode)}:" height="32" style="height:32px;vertical-align:middle;object-fit:contain;margin:0 2px" />`;

    const inserted = document.execCommand("insertHTML", false, html);

    if (!inserted) {
        // Strategy 2: Simulate paste via ClipboardEvent
        try {
            const clipboardData = new DataTransfer();
            clipboardData.setData("text/html", html);
            clipboardData.setData("text/plain", `:${emote.shortcode}:`);
            const pasteEvent = new ClipboardEvent("paste", {
                bubbles: true,
                cancelable: true,
                clipboardData: clipboardData,
            });
            composer.dispatchEvent(pasteEvent);
        } catch {
            // Strategy 3: Fall back to inserting plain text shortcode
            insertPlainText(composer, `:${emote.shortcode}: `);
        }
    }
}

function insertPlainText(composer: HTMLElement, text: string): void {
    // Use InputEvent to simulate typing, which the WYSIWYG editor understands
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
        // Last resort: just append to the composer
        composer.textContent = (composer.textContent ?? "") + text;
    }
    // Dispatch input event so the editor picks up the change
    composer.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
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
