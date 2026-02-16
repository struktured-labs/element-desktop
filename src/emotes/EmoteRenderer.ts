/*
 * EmoteRenderer: Renders custom emotes in chat messages.
 * Uses MutationObserver to detect new messages and process:
 * 1. <img data-mx-emoticon> elements (ensure proper display)
 * 2. Images with mxc:// or /_matrix/media URLs that look like emotes
 * 3. :shortcode: text in plain messages (replace with <img> tags)
 * 4. Broken/missing images that have emote-like alt text (:shortcode:)
 * 5. Custom emote reactions on messages
 */

import { packManager } from "./PackManager";
import { resolveEmoteUrl, mxcToThumbnail, getHomeserverUrl } from "./mxc";

let observer: MutationObserver | null = null;
let hashChangeHandler: (() => void) | null = null;
let unsubscribePacks: (() => void) | null = null;

const SHORTCODE_REGEX = /^:([a-zA-Z0-9_-]+):$/;
const SHORTCODE_GLOBAL_REGEX = /:([a-zA-Z0-9_-]{2,}):/g;

export function initEmoteRenderer(): void {
    // Process existing messages after a short delay (DOM needs to be ready)
    setTimeout(() => processAllMessages(), 1000);

    // Watch for DOM changes (new messages, room switches)
    startObserving();

    // Re-process on room changes
    hashChangeHandler = () => {
        setTimeout(() => {
            restartObserving();
            processAllMessages();
        }, 800);
    };
    window.addEventListener("hashchange", hashChangeHandler);

    // Refresh when packs change
    unsubscribePacks = packManager.onChange(() => processAllMessages());
}

export function teardownEmoteRenderer(): void {
    observer?.disconnect();
    observer = null;
    if (hashChangeHandler) {
        window.removeEventListener("hashchange", hashChangeHandler);
        hashChangeHandler = null;
    }
    if (unsubscribePacks) {
        unsubscribePacks();
        unsubscribePacks = null;
    }
}

function findMessageContainers(): Element[] {
    const candidates = [
        "[data-testid='message-list']",
        ".mx_RoomView_MessageList",
        ".mx_TimelinePanel",
        ".mx_RoomView_body",
        ".mx_MainSplit",
    ];
    for (const sel of candidates) {
        const el = document.querySelector(sel);
        if (el) return [el];
    }
    return [];
}

function startObserving(): void {
    const containers = findMessageContainers();
    if (containers.length === 0) {
        setTimeout(startObserving, 2000);
        return;
    }

    observer = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
            for (const node of mutation.addedNodes) {
                if (node instanceof HTMLElement) {
                    processElement(node);
                }
            }
            // Also handle attribute changes (e.g., src updates on images)
            if (mutation.type === "attributes" && mutation.target instanceof HTMLImageElement) {
                processImage(mutation.target);
            }
        }
    });

    for (const container of containers) {
        observer.observe(container, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ["src"],
        });
    }
}

function restartObserving(): void {
    observer?.disconnect();
    observer = null;
    startObserving();
}

function processAllMessages(): void {
    processElement(document.body);
}

function processElement(root: HTMLElement): void {
    // 1. Process images with data-mx-emoticon attribute
    const emoteImgs = root.querySelectorAll("img[data-mx-emoticon]");
    for (const img of emoteImgs) {
        processImage(img as HTMLImageElement);
    }

    // 2. Process images that look like emotes based on their alt text (:shortcode:)
    const allImgs = root.querySelectorAll("img");
    for (const img of allImgs) {
        const imgEl = img as HTMLImageElement;
        if (imgEl.dataset.emoteProcessed) continue;

        const alt = imgEl.getAttribute("alt") ?? "";
        const title = imgEl.getAttribute("title") ?? "";

        // Check if alt/title looks like :shortcode:
        if (SHORTCODE_REGEX.test(alt || title)) {
            processImage(imgEl);
            continue;
        }

        // Check if src contains mxc:// or is a matrix media URL with small dimensions
        const src = imgEl.getAttribute("src") ?? "";
        if (src.startsWith("mxc://") || isMatrixMediaUrl(src)) {
            const height = imgEl.naturalHeight || imgEl.height;
            // Emotes are typically small (< 256px). Don't process large images.
            if (height === 0 || height <= 256) {
                processImage(imgEl);
            }
        }
    }

    // 3. Process broken images that have emote-like alt text
    for (const img of allImgs) {
        const imgEl = img as HTMLImageElement;
        if (imgEl.dataset.emoteProcessed) continue;

        if (!imgEl.complete || imgEl.naturalHeight === 0) {
            const alt = imgEl.getAttribute("alt") ?? "";
            const shortcodeMatch = alt.match(SHORTCODE_REGEX);
            if (shortcodeMatch) {
                const shortcode = shortcodeMatch[1];
                const emote = packManager.getEmote(shortcode);
                if (emote) {
                    imgEl.src = emote.httpUrl;
                    applyEmoteStyle(imgEl);
                    imgEl.dataset.emoteProcessed = "1";
                }
            }
        }
    }

    // 4. Replace :shortcode: in text with emote images (messages)
    const messageBodyElements = root.querySelectorAll(
        ".mx_EventTile_body, .mx_EventTile_content .mx_MTextBody, .mx_MTextBody"
    );
    for (const body of messageBodyElements) {
        if ((body as HTMLElement).dataset.emotesProcessed) continue;
        processTextShortcodes(body as HTMLElement);
    }

    // 5. Handle custom emote reactions
    const reactionButtons = root.querySelectorAll(
        ".mx_ReactionsRowButton, .mx_ReactionDimension, [class*='Reaction']"
    );
    for (const btn of reactionButtons) {
        const btnEl = btn as HTMLElement;
        if (btnEl.dataset.emoteProcessed) continue;

        const text = btnEl.textContent?.trim() ?? "";

        // Check if reaction text is an mxc:// URL
        if (/^mxc:\/\/[^/]+\/.+$/.test(text)) {
            btnEl.dataset.emoteProcessed = "1";
            const img = createEmoteImg(resolveEmoteUrl(text), text, 16);
            replaceTextWithImage(btnEl, text, img);
            continue;
        }

        // Check if reaction text looks like :shortcode:
        const scMatch = text.match(/:([a-zA-Z0-9_-]{2,}):/);
        if (scMatch) {
            const emote = packManager.getEmote(scMatch[1]);
            if (emote) {
                btnEl.dataset.emoteProcessed = "1";
                const img = createEmoteImg(emote.httpUrl, `:${emote.shortcode}:`, 16);
                replaceTextWithImage(btnEl, scMatch[0], img);
            }
        }
    }
}

/** Create an emote <img> element using DOM API (no innerHTML) */
function createEmoteImg(src: string, alt: string, height: number): HTMLImageElement {
    const img = document.createElement("img");
    img.src = src;
    img.alt = alt;
    img.title = alt;
    img.style.height = `${height}px`;
    img.style.verticalAlign = "middle";
    img.style.objectFit = "contain";
    return img;
}

function replaceTextWithImage(container: HTMLElement, textToFind: string, img: HTMLImageElement): void {
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null);
    let textNode: Node | null;
    while ((textNode = walker.nextNode())) {
        const content = textNode.textContent ?? "";
        const idx = content.indexOf(textToFind);
        if (idx !== -1) {
            const before = content.slice(0, idx);
            const after = content.slice(idx + textToFind.length);
            const frag = document.createDocumentFragment();
            if (before) frag.appendChild(document.createTextNode(before));
            frag.appendChild(img);
            if (after) frag.appendChild(document.createTextNode(after));
            textNode.parentNode?.replaceChild(frag, textNode);
            return;
        }
    }
}

function processImage(imgEl: HTMLImageElement): void {
    if (imgEl.dataset.emoteProcessed) return;
    imgEl.dataset.emoteProcessed = "1";

    const src = imgEl.getAttribute("src") ?? "";
    const alt = imgEl.getAttribute("alt") ?? "";
    const title = imgEl.getAttribute("title") ?? "";

    // Try to resolve the image URL
    if (src.startsWith("mxc://")) {
        imgEl.src = resolveEmoteUrl(src);
    }

    // If the image has a shortcode alt, try to look up the emote for a better URL
    const shortcodeMatch = (alt || title).match(SHORTCODE_REGEX);
    if (shortcodeMatch) {
        const shortcode = shortcodeMatch[1];
        const emote = packManager.getEmote(shortcode);
        if (emote) {
            if (!src || src.startsWith("mxc://") || imgEl.naturalHeight === 0) {
                imgEl.src = emote.httpUrl;
            }
        }
    }

    applyEmoteStyle(imgEl);

    // Add error handler to retry with pack manager lookup
    const onError = (): void => {
        imgEl.removeEventListener("error", onError);
        const emoteAlt = (imgEl.getAttribute("alt") ?? "").match(SHORTCODE_REGEX);
        if (emoteAlt) {
            const emote = packManager.getEmote(emoteAlt[1]);
            if (emote && imgEl.src !== emote.httpUrl) {
                imgEl.src = emote.httpUrl;
            }
        }
    };
    imgEl.addEventListener("error", onError);

    // Tooltip
    if ((alt || title) && !imgEl.title) {
        imgEl.title = alt || title;
    }
}

function applyEmoteStyle(img: HTMLImageElement): void {
    img.style.height = "32px";
    img.style.verticalAlign = "middle";
    img.style.objectFit = "contain";
    img.style.margin = "0 2px";
    img.style.display = "inline";
}

function isMatrixMediaUrl(url: string): boolean {
    return (
        url.includes("/_matrix/media/") ||
        url.includes("/_matrix/client/v1/media/")
    );
}

function processTextShortcodes(element: HTMLElement): void {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, null);
    const nodesToReplace: Array<{ node: Text; matches: ShortcodeMatch[] }> = [];

    let textNode: Node | null;
    while ((textNode = walker.nextNode())) {
        if (textNode.nodeType !== Node.TEXT_NODE) continue;
        const text = textNode.textContent ?? "";
        const matches = findShortcodes(text);
        if (matches.length > 0) {
            nodesToReplace.push({ node: textNode as Text, matches });
        }
    }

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
    // Reset lastIndex since this is a global regex
    SHORTCODE_GLOBAL_REGEX.lastIndex = 0;
    let match;

    while ((match = SHORTCODE_GLOBAL_REGEX.exec(text)) !== null) {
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
        if (match.start > lastIndex) {
            frag.appendChild(document.createTextNode(text.slice(lastIndex, match.start)));
        }

        const img = document.createElement("img");
        img.src = match.httpUrl;
        img.alt = `:${match.shortcode}:`;
        img.title = `:${match.shortcode}:`;
        img.dataset.mxEmoticon = "";
        img.dataset.emoteProcessed = "1";
        applyEmoteStyle(img);
        frag.appendChild(img);

        lastIndex = match.end;
    }

    if (lastIndex < text.length) {
        frag.appendChild(document.createTextNode(text.slice(lastIndex)));
    }

    textNode.parentNode?.replaceChild(frag, textNode);
}
