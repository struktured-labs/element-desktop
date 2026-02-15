/*
 * Autocomplete: :shortcode: autocomplete in the message composer.
 * Detects when the user types `:` and shows a floating popup with matching emotes.
 */

import { packManager } from "./PackManager";
import type { ResolvedEmote } from "./types";

let popup: HTMLDivElement | null = null;
let composerEl: HTMLElement | null = null;
let isActive = false;
let currentQuery = "";
let selectedIndex = 0;
let results: ResolvedEmote[] = [];
let colonStartOffset = -1;
let colonStartNode: Node | null = null;

export function initAutocomplete(): void {
    // Watch for composer appearing/disappearing (room switches, etc.)
    const composerObserver = new MutationObserver(() => {
        const newComposer = findComposer();
        if (newComposer && newComposer !== composerEl) {
            detachFromComposer();
            attachToComposer(newComposer);
        } else if (!newComposer && composerEl) {
            detachFromComposer();
        }
    });

    composerObserver.observe(document.body, { childList: true, subtree: true });

    // Try to attach immediately
    const composer = findComposer();
    if (composer) attachToComposer(composer);

    createPopup();
}

function findComposer(): HTMLElement | null {
    return (
        document.querySelector<HTMLElement>('[role="textbox"][contenteditable="true"]') ??
        document.querySelector<HTMLElement>(".mx_SendMessageComposer [contenteditable='true']") ??
        document.querySelector<HTMLElement>(".mx_BasicMessageComposer_input")
    );
}

function attachToComposer(el: HTMLElement): void {
    composerEl = el;
    el.addEventListener("input", onInput);
    el.addEventListener("keydown", onKeyDown, { capture: true });
    el.addEventListener("blur", onBlur);
}

function detachFromComposer(): void {
    if (composerEl) {
        composerEl.removeEventListener("input", onInput);
        composerEl.removeEventListener("keydown", onKeyDown, { capture: true });
        composerEl.removeEventListener("blur", onBlur);
        composerEl = null;
    }
    hidePopup();
}

function createPopup(): void {
    popup = document.createElement("div");
    popup.className = "emote-autocomplete";
    popup.setAttribute("role", "listbox");
    document.body.appendChild(popup);
}

function onInput(): void {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;

    const range = sel.getRangeAt(0);
    const textNode = range.startContainer;
    if (textNode.nodeType !== Node.TEXT_NODE) {
        hidePopup();
        return;
    }

    const text = textNode.textContent ?? "";
    const cursorPos = range.startOffset;

    // Look backward from cursor for an unmatched ':'
    const textBeforeCursor = text.slice(0, cursorPos);
    const lastColon = textBeforeCursor.lastIndexOf(":");

    if (lastColon === -1) {
        hidePopup();
        return;
    }

    // Check if the colon is at the start or after whitespace
    if (lastColon > 0 && !/\s/.test(text[lastColon - 1])) {
        hidePopup();
        return;
    }

    const query = textBeforeCursor.slice(lastColon + 1);

    // Must be a valid partial shortcode (alphanumeric, _, -)
    if (!/^[a-zA-Z0-9_-]*$/.test(query)) {
        hidePopup();
        return;
    }

    // Need at least 2 characters to search
    if (query.length < 2) {
        hidePopup();
        return;
    }

    // Search for matching emotes
    currentQuery = query;
    colonStartOffset = lastColon;
    colonStartNode = textNode;
    results = packManager.searchEmotes(query, 8);

    if (results.length === 0) {
        hidePopup();
        return;
    }

    selectedIndex = 0;
    isActive = true;
    renderPopup();
    showPopup();
}

function onKeyDown(e: Event): void {
    const ev = e as KeyboardEvent;
    if (!isActive || !popup) return;

    switch (ev.key) {
        case "ArrowDown":
            ev.preventDefault();
            ev.stopPropagation();
            selectedIndex = (selectedIndex + 1) % results.length;
            renderPopup();
            break;

        case "ArrowUp":
            ev.preventDefault();
            ev.stopPropagation();
            selectedIndex = (selectedIndex - 1 + results.length) % results.length;
            renderPopup();
            break;

        case "Enter":
        case "Tab":
            if (results.length > 0) {
                ev.preventDefault();
                ev.stopPropagation();
                insertEmote(results[selectedIndex]);
            }
            break;

        case "Escape":
            ev.preventDefault();
            ev.stopPropagation();
            hidePopup();
            break;
    }
}

function onBlur(): void {
    // Delay to allow click on popup items
    setTimeout(() => hidePopup(), 200);
}

function renderPopup(): void {
    if (!popup) return;

    popup.innerHTML = "";
    for (let i = 0; i < results.length; i++) {
        const emote = results[i];
        const item = document.createElement("div");
        item.className = "emote-autocomplete-item" + (i === selectedIndex ? " selected" : "");
        item.setAttribute("role", "option");
        item.innerHTML = `
            <img src="${escapeAttr(emote.httpUrl)}" alt=":${escapeAttr(emote.shortcode)}:" loading="lazy" />
            <span class="emote-shortcode">:${escapeHtml(emote.shortcode)}:</span>
            <span class="emote-pack-name">${escapeHtml(emote.packName)}</span>
        `;
        item.addEventListener("mousedown", (e) => {
            e.preventDefault(); // Prevent blur
            insertEmote(emote);
        });
        popup.appendChild(item);
    }
}

function showPopup(): void {
    if (!popup || !composerEl) return;

    const composerRect = composerEl.getBoundingClientRect();

    popup.style.position = "fixed";
    popup.style.left = `${composerRect.left}px`;
    popup.style.bottom = `${window.innerHeight - composerRect.top + 4}px`;
    popup.style.width = `${Math.min(composerRect.width, 400)}px`;
    popup.classList.add("visible");
}

function hidePopup(): void {
    if (!popup) return;
    popup.classList.remove("visible");
    isActive = false;
    currentQuery = "";
    results = [];
    selectedIndex = 0;
}

function insertEmote(emote: ResolvedEmote): void {
    if (!composerEl || !colonStartNode) {
        hidePopup();
        return;
    }

    const sel = window.getSelection();
    if (!sel) {
        hidePopup();
        return;
    }

    // Select the :query text to replace it
    const range = document.createRange();
    try {
        range.setStart(colonStartNode, colonStartOffset);
        range.setEnd(colonStartNode, colonStartOffset + currentQuery.length + 1); // +1 for the leading ':'
    } catch {
        hidePopup();
        return;
    }

    sel.removeAllRanges();
    sel.addRange(range);

    // Strategy 1: Try execCommand (works for basic contenteditable)
    const html = `<img data-mx-emoticon src="${escapeAttr(emote.mxcUrl)}" alt=":${escapeAttr(emote.shortcode)}:" title=":${escapeAttr(emote.shortcode)}:" height="32" style="height:32px;vertical-align:middle;object-fit:contain;margin:0 2px" />`;
    const inserted = document.execCommand("insertHTML", false, html);

    if (!inserted) {
        // Strategy 2: Replace selection with plain text shortcode
        // Delete the selected range and insert the shortcode text
        range.deleteContents();
        const replacement = `:${emote.shortcode}: `;
        const textNode = document.createTextNode(replacement);
        range.insertNode(textNode);
        range.setStartAfter(textNode);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
        // Notify the editor of the change
        composerEl.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: replacement }));
    }

    hidePopup();
}

function escapeHtml(s: string): string {
    const div = document.createElement("div");
    div.textContent = s;
    return div.innerHTML;
}

function escapeAttr(s: string): string {
    return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/'/g, "&#39;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
