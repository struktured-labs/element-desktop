/*
 * PackManagerUI: Modal dialog for creating, editing, and managing emote packs.
 * Supports user packs (account data) and room packs (state events).
 */

import { packManager } from "./PackManager";
import { mxcToThumbnail } from "./mxc";
import {
    type ImagePack,
    type PackContent,
    isPackContent,
    USER_EMOTES_EVENT,
} from "./types";

let modalOverlay: HTMLDivElement | null = null;
let activeTab: "my" | "room" = "my";

export function openPackManager(): void {
    if (modalOverlay) {
        closePackManager();
    }

    modalOverlay = document.createElement("div");
    modalOverlay.className = "emote-pack-modal-overlay";
    modalOverlay.addEventListener("click", (e) => {
        if (e.target === modalOverlay) closePackManager();
    });

    const modal = document.createElement("div");
    modal.className = "emote-pack-modal";

    // Header (DOM API)
    const header = document.createElement("div");
    header.className = "emote-pack-modal-header";
    const h2 = document.createElement("h2");
    h2.textContent = "Emote Packs";
    const closeBtn = document.createElement("button");
    closeBtn.className = "emote-pack-modal-close";
    closeBtn.textContent = "\u00D7"; // &times;
    closeBtn.addEventListener("click", closePackManager);
    header.appendChild(h2);
    header.appendChild(closeBtn);

    // Tabs (DOM API)
    const tabBar = document.createElement("div");
    tabBar.className = "emote-pack-modal-tabs";

    const myTab = document.createElement("button");
    myTab.className = "emote-pack-modal-tab active";
    myTab.dataset.tab = "my";
    myTab.textContent = "My Packs";

    const roomTab = document.createElement("button");
    roomTab.className = "emote-pack-modal-tab";
    roomTab.dataset.tab = "room";
    roomTab.textContent = "Room Packs";

    const tabs = [myTab, roomTab];
    for (const tab of tabs) {
        tab.addEventListener("click", () => {
            for (const t of tabs) t.classList.remove("active");
            tab.classList.add("active");
            activeTab = tab.dataset.tab as "my" | "room";
            renderBody(modal);
        });
    }
    tabBar.appendChild(myTab);
    tabBar.appendChild(roomTab);

    // Body
    const body = document.createElement("div");
    body.className = "emote-pack-modal-body";

    modal.appendChild(header);
    modal.appendChild(tabBar);
    modal.appendChild(body);
    modalOverlay.appendChild(modal);
    document.body.appendChild(modalOverlay);

    // Escape to close
    const onEsc = (e: KeyboardEvent): void => {
        if (e.key === "Escape") {
            closePackManager();
            document.removeEventListener("keydown", onEsc);
        }
    };
    document.addEventListener("keydown", onEsc);

    activeTab = "my";
    renderBody(modal);
}

export function closePackManager(): void {
    if (modalOverlay) {
        modalOverlay.remove();
        modalOverlay = null;
    }
}

function renderBody(modal: HTMLElement): void {
    const body = modal.querySelector(".emote-pack-modal-body");
    if (!body) return;

    body.textContent = "";

    if (activeTab === "my") {
        renderMyPacks(body as HTMLElement);
    } else {
        renderRoomPacks(body as HTMLElement);
    }
}

function renderMyPacks(body: HTMLElement): void {
    const packs = packManager.getPacks().filter((p) => p.source.type === "user");

    if (packs.length === 0) {
        const empty = document.createElement("div");
        empty.className = "emote-picker-empty";
        empty.textContent = "You don't have any personal emote packs yet.";
        body.appendChild(empty);
    } else {
        for (const pack of packs) {
            body.appendChild(createPackCard(pack, true));
        }
    }

    // "Create new pack" form
    const createSection = document.createElement("div");
    createSection.className = "emote-create-pack";

    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.placeholder = "New pack name...";

    const createBtn = document.createElement("button");
    createBtn.textContent = "Create Pack";
    createBtn.addEventListener("click", () => {
        const name = nameInput.value.trim();
        if (!name) return;
        void createUserPack(name);
        nameInput.value = "";
    });

    createSection.appendChild(nameInput);
    createSection.appendChild(createBtn);
    body.appendChild(createSection);
}

function renderRoomPacks(body: HTMLElement): void {
    const packs = packManager.getPacks().filter((p) => p.source.type === "room");

    if (packs.length === 0) {
        const empty = document.createElement("div");
        empty.className = "emote-picker-empty";
        empty.textContent = "No room emote packs found in your joined rooms.";
        body.appendChild(empty);
        return;
    }

    for (const pack of packs) {
        body.appendChild(createPackCard(pack, false));
    }
}

function createPackCard(pack: ImagePack, editable: boolean): HTMLDivElement {
    const card = document.createElement("div");
    card.className = "emote-pack-card";

    const images = pack.content.images ?? {};
    const count = Object.keys(images).length;

    // Header
    const cardHeader = document.createElement("div");
    cardHeader.className = "emote-pack-card-header";

    const h3 = document.createElement("h3");
    h3.textContent = pack.displayName;

    const countSpan = document.createElement("span");
    countSpan.className = "emote-count";
    countSpan.textContent = `${count} emote${count === 1 ? "" : "s"}`;

    cardHeader.appendChild(h3);
    cardHeader.appendChild(countSpan);

    // Actions
    const actions = document.createElement("div");
    actions.className = "emote-pack-card-actions";

    if (editable) {
        const addBtn = document.createElement("button");
        addBtn.textContent = "+ Add Emote";
        addBtn.addEventListener("click", () => showAddEmoteForm(card, pack));

        const deleteBtn = document.createElement("button");
        deleteBtn.textContent = "Delete Pack";
        deleteBtn.addEventListener("click", () => {
            if (confirm("Delete this entire emote pack?")) {
                void deleteUserPack();
            }
        });

        actions.appendChild(addBtn);
        actions.appendChild(deleteBtn);
    } else if (pack.source.type === "room") {
        const subscribeBtn = document.createElement("button");
        subscribeBtn.textContent = "Subscribe";
        subscribeBtn.addEventListener("click", () => {
            void packManager.subscribeToRoom(pack.source.type === "room" ? pack.source.roomId : "");
        });
        actions.appendChild(subscribeBtn);
    }

    cardHeader.appendChild(actions);
    card.appendChild(cardHeader);

    // Emote grid preview
    const grid = document.createElement("div");
    grid.className = "emote-pack-card-grid";

    const entries = Object.entries(images).slice(0, 20);
    for (const [sc, img] of entries) {
        const imgEl = document.createElement("img");
        imgEl.src = mxcToThumbnail(img.url, 64, 64);
        imgEl.alt = `:${sc}:`;
        imgEl.title = `:${sc}:`;
        imgEl.loading = "lazy";

        if (editable) {
            imgEl.style.cursor = "pointer";
            imgEl.addEventListener("click", () => {
                if (confirm(`Remove :${sc}: from this pack?`)) {
                    void removeEmoteFromUserPack(sc);
                }
            });
        }

        grid.appendChild(imgEl);
    }

    if (count > 20) {
        const moreSpan = document.createElement("span");
        moreSpan.style.cssText = "padding:8px;font-size:12px;color:#737d8c";
        moreSpan.textContent = `+${count - 20} more`;
        grid.appendChild(moreSpan);
    }

    card.appendChild(grid);
    return card;
}

function showAddEmoteForm(card: HTMLDivElement, _pack: ImagePack): void {
    const existingForm = card.querySelector(".emote-form");
    if (existingForm) {
        existingForm.remove();
        return;
    }

    const form = document.createElement("div");
    form.className = "emote-form";

    const previewImg = document.createElement("img");
    previewImg.className = "emote-form-preview";
    previewImg.style.display = "none";

    const uploadBtn = document.createElement("button");
    uploadBtn.className = "emote-form-upload";
    uploadBtn.textContent = "Upload Image";

    const shortcodeInput = document.createElement("input");
    shortcodeInput.type = "text";
    shortcodeInput.placeholder = "shortcode";
    shortcodeInput.style.flex = "1";

    const addBtn = document.createElement("button");
    addBtn.className = "emote-form-add";
    addBtn.textContent = "Add";

    let uploadedMxcUrl = "";

    uploadBtn.addEventListener("click", () => {
        const fileInput = document.createElement("input");
        fileInput.type = "file";
        fileInput.accept = "image/*";
        fileInput.addEventListener("change", async () => {
            const file = fileInput.files?.[0];
            if (!file) return;

            uploadBtn.textContent = "Uploading...";
            uploadBtn.disabled = true;

            try {
                const client = packManager.getClient();
                if (!client) throw new Error("No client");

                const result = await client.uploadContent(file, {
                    name: file.name,
                    type: file.type,
                });
                uploadedMxcUrl = result.content_uri;
                previewImg.src = mxcToThumbnail(uploadedMxcUrl, 64, 64);
                previewImg.style.display = "block";
                uploadBtn.textContent = "Replace";

                if (!shortcodeInput.value) {
                    shortcodeInput.value = file.name
                        .replace(/\.[^.]+$/, "")
                        .replace(/[^a-zA-Z0-9_-]/g, "_")
                        .toLowerCase();
                }
            } catch (e) {
                console.error("Failed to upload emote image:", e);
                uploadBtn.textContent = "Upload Failed";
            } finally {
                uploadBtn.disabled = false;
            }
        });
        fileInput.click();
    });

    addBtn.addEventListener("click", () => {
        const shortcode = shortcodeInput.value.trim().replace(/[^a-zA-Z0-9_-]/g, "");
        if (!shortcode || !uploadedMxcUrl) {
            alert("Please upload an image and enter a shortcode.");
            return;
        }
        void addEmoteToUserPack(shortcode, uploadedMxcUrl);
        form.remove();
    });

    form.appendChild(previewImg);
    form.appendChild(uploadBtn);
    form.appendChild(shortcodeInput);
    form.appendChild(addBtn);
    card.appendChild(form);
}

async function createUserPack(name: string): Promise<void> {
    const client = packManager.getClient();
    if (!client) return;

    const existing = client.getAccountData(USER_EMOTES_EVENT);
    const raw = existing?.getContent();
    const current = raw && isPackContent(raw) ? raw as PackContent : undefined;

    const content: PackContent = {
        ...current,
        pack: {
            ...(current?.pack ?? {}),
            display_name: name,
            usage: ["emoticon"],
        },
        images: current?.images ?? {},
    };

    await packManager.saveUserPack(content);
    refreshModal();
}

async function deleteUserPack(): Promise<void> {
    const content: PackContent = {
        pack: {},
        images: {},
    };
    await packManager.saveUserPack(content);
    refreshModal();
}

async function addEmoteToUserPack(shortcode: string, mxcUrl: string): Promise<void> {
    const client = packManager.getClient();
    if (!client) return;

    const existing = client.getAccountData(USER_EMOTES_EVENT);
    const raw = existing?.getContent() ?? {};
    const current = isPackContent(raw) ? raw as PackContent : {};

    const content: PackContent = {
        ...current,
        pack: current.pack ?? { display_name: "My Emotes", usage: ["emoticon"] },
        images: {
            ...(current.images ?? {}),
            [shortcode]: {
                url: mxcUrl,
                usage: ["emoticon"],
            },
        },
    };

    await packManager.saveUserPack(content);
    refreshModal();
}

async function removeEmoteFromUserPack(shortcode: string): Promise<void> {
    const client = packManager.getClient();
    if (!client) return;

    const existing = client.getAccountData(USER_EMOTES_EVENT);
    const raw = existing?.getContent() ?? {};
    const current = isPackContent(raw) ? raw as PackContent : {};

    const images = { ...(current.images ?? {}) };
    delete images[shortcode];

    const content: PackContent = {
        ...current,
        images,
    };

    await packManager.saveUserPack(content);
    refreshModal();
}

function refreshModal(): void {
    if (!modalOverlay) return;
    const modal = modalOverlay.querySelector(".emote-pack-modal");
    if (modal) {
        setTimeout(() => renderBody(modal as HTMLElement), 300);
    }
}
