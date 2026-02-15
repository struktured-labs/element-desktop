/*
 * EmoteRenderer: Renders custom emotes in chat messages.
 * Uses MutationObserver to detect new messages and process:
 * 1. <img data-mx-emoticon> elements (convert mxc:// to HTTPS)
 * 2. :shortcode: text in plain messages (replace with <img> tags)
 */

import { packManager } from "./PackManager";
import { resolveEmoteUrl, mxcToThumbnail } from "./mxc";

let observer: MutationObserver | null = null;
let currentContainer: Element | null = null;

export function initEmoteRenderer(): void {
    // Process existing messages
    processAllMessages();

    // Watch for DOM changes (new messages, room switches)
    startObserving();

    // Re-attach observer when room changes
    window.addEventListener("hashchange", () => {
        setTimeout(() => {
            stopObserving();
            processAllMessages();
            startObserving();
        }, 500);
    });

    // Also refresh when packs change
    packManager.onChange(() => processAllMessages());
}

function getMessageContainer(): Element | null {
    return (
        document.querySelector("[data-testid='message-list']") ??
        document.querySelector(".mx_RoomView_MessageList") ??
        document.querySelector(".mx_TimelinePanel")
    );
}

function startObserving(): void {
    const container = getMessageContainer();
    if (!container) {
        // Retry — the message list may not be rendered yet
        setTimeout(startObserving, 1000);
        return;
    }
    currentContainer = container;

    observer = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
            for (const node of mutation.addedNodes) {
                if (node instanceof HTMLElement) {
                    processElement(node);
                }
            }
        }
    });

    observer.observe(container, {
        childList: true,
        subtree: true,
    });
}

function stopObserving(): void {
    observer?.disconnect();
    observer = null;
    currentContainer = null;
}

function processAllMessages(): void {
    const container = getMessageContainer();
    if (!container) return;
    processElement(container);
}

function processElement(root: HTMLElement): void {
    // 1. Fix <img data-mx-emoticon> elements — resolve mxc:// URLs
    const emoteImgs = root.querySelectorAll("img[data-mx-emoticon]");
    for (const img of emoteImgs) {
        const imgEl = img as HTMLImageElement;
        if (imgEl.dataset.emoteProcessed) continue;
        imgEl.dataset.emoteProcessed = "1";

        const src = imgEl.getAttribute("src") ?? "";
        if (src.startsWith("mxc://")) {
            imgEl.src = resolveEmoteUrl(src);
        }

        // Ensure proper styling
        imgEl.style.height = "32px";
        imgEl.style.verticalAlign = "middle";
        imgEl.style.objectFit = "contain";

        // Add tooltip
        const alt = imgEl.getAttribute("alt") ?? imgEl.getAttribute("title") ?? "";
        if (alt && !imgEl.title) {
            imgEl.title = alt;
        }
    }

    // 2. Replace :shortcode: in text with emote images
    const messageBodyElements = root.querySelectorAll(
        ".mx_EventTile_body, .mx_EventTile_content .mx_MTextBody"
    );
    for (const body of messageBodyElements) {
        if ((body as HTMLElement).dataset.emotesProcessed) continue;
        processTextShortcodes(body as HTMLElement);
    }
}

function processTextShortcodes(element: HTMLElement): void {
    // Walk through text nodes looking for :shortcode: patterns
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, null);
    const nodesToReplace: Array<{ node: Text; matches: ShortcodeMatch[] }> = [];

    let node: Text | null;
    while ((node = walker.nextText() as Text | null)) {
        const text = node.textContent ?? "";
        const matches = findShortcodes(text);
        if (matches.length > 0) {
            nodesToReplace.push({ node, matches });
        }
    }

    // Replace text nodes with mixed text + img content
    for (const { node, matches } of nodesToReplace) {
        replaceShortcodesInNode(node, matches);
    }

    if (nodesToReplace.length > 0) {
        element.dataset.emotesProcessed = "1";
    }
}

interface ShortcodeMatch {
    shortcode: string;
    start: number;
    end: number;
    httpUrl: string;
}

function findShortcodes(text: string): ShortcodeMatch[] {
    const matches: ShortcodeMatch[] = [];
    const regex = /:([a-zA-Z0-9_-]{2,}):/g;
    let match;

    while ((match = regex.exec(text)) !== null) {
        const shortcode = match[1];
        const emote = packManager.getEmote(shortcode);
        if (emote) {
            matches.push({
                shortcode,
                start: match.index,
                end: match.index + match[0].length,
                httpUrl: emote.httpUrl,
            });
        }
    }

    return matches;
}

function replaceShortcodesInNode(textNode: Text, matches: ShortcodeMatch[]): void {
    const text = textNode.textContent ?? "";
    const frag = document.createDocumentFragment();
    let lastIndex = 0;

    for (const match of matches) {
        // Add text before the match
        if (match.start > lastIndex) {
            frag.appendChild(document.createTextNode(text.slice(lastIndex, match.start)));
        }

        // Create emote image
        const img = document.createElement("img");
        img.src = match.httpUrl;
        img.alt = `:${match.shortcode}:`;
        img.title = `:${match.shortcode}:`;
        img.dataset.mxEmoticon = "";
        img.dataset.emoteProcessed = "1";
        img.style.height = "32px";
        img.style.verticalAlign = "middle";
        img.style.objectFit = "contain";
        img.style.margin = "0 2px";
        frag.appendChild(img);

        lastIndex = match.end;
    }

    // Add remaining text
    if (lastIndex < text.length) {
        frag.appendChild(document.createTextNode(text.slice(lastIndex)));
    }

    textNode.parentNode?.replaceChild(frag, textNode);
}

// TreeWalker.nextText helper
declare global {
    interface TreeWalker {
        nextText(): Node | null;
    }
}
// The built-in nextNode works for text nodes when SHOW_TEXT filter is set
TreeWalker.prototype.nextText = TreeWalker.prototype.nextNode;
