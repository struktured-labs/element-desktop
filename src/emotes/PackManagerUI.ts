/*
 * PackManagerUI: Modal dialog for creating, editing, and managing emote packs.
 * Supports user packs (account data) and room packs (state events).
 */

import { packManager } from "./PackManager";
import { mxcToThumbnail } from "./mxc";
import {
    type ImagePack,
    type PackContent,
    type PackImage,
    USER_EMOTES_EVENT,
    ROOM_EMOTES_EVENT,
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
    modal.innerHTML = `
        <div class="emote-pack-modal-header">
            <h2>Emote Packs</h2>
            <button class="emote-pack-modal-close">&times;</button>
        </div>
        <div class="emote-pack-modal-tabs">
            <button class="emote-pack-modal-tab active" data-tab="my">My Packs</button>
            <button class="emote-pack-modal-tab" data-tab="room">Room Packs</button>
        </div>
        <div class="emote-pack-modal-body"></div>
    `;

    modal.querySelector(".emote-pack-modal-close")?.addEventListener("click", closePackManager);

    // Tab switching
    const tabs = modal.querySelectorAll(".emote-pack-modal-tab");
    for (const tab of tabs) {
        tab.addEventListener("click", () => {
            for (const t of tabs) t.classList.remove("active");
            tab.classList.add("active");
            activeTab = (tab as HTMLElement).dataset.tab as "my" | "room";
            renderBody(modal);
        });
    }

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

    body.innerHTML = "";

    if (activeTab === "my") {
        renderMyPacks(body as HTMLElement);
    } else {
        renderRoomPacks(body as HTMLElement);
    }
}

function renderMyPacks(body: HTMLElement): void {
    const packs = packManager.getPacks().filter((p) => p.source.type === "user");

    if (packs.length === 0) {
        body.innerHTML = `
            <div class="emote-picker-empty">
                You don't have any personal emote packs yet.
            </div>
        `;
    } else {
        for (const pack of packs) {
            body.appendChild(createPackCard(pack, true));
        }
    }

    // "Create new pack" form
    const createSection = document.createElement("div");
    createSection.className = "emote-create-pack";
    createSection.innerHTML = `
        <input type="text" placeholder="New pack name..." id="emote-new-pack-name" />
        <button id="emote-create-pack-btn">Create Pack</button>
    `;
    createSection.querySelector("#emote-create-pack-btn")?.addEventListener("click", () => {
        const input = createSection.querySelector("#emote-new-pack-name") as HTMLInputElement;
        const name = input.value.trim();
        if (!name) return;
        void createUserPack(name);
        input.value = "";
    });
    body.appendChild(createSection);
}

function renderRoomPacks(body: HTMLElement): void {
    const packs = packManager.getPacks().filter((p) => p.source.type === "room");

    if (packs.length === 0) {
        body.innerHTML = `
            <div class="emote-picker-empty">
                No room emote packs found in your joined rooms.
            </div>
        `;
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

    let actionsHtml = "";
    if (editable) {
        actionsHtml = `
            <div class="emote-pack-card-actions">
                <button class="emote-card-add-btn">+ Add Emote</button>
                <button class="emote-card-delete-btn">Delete Pack</button>
            </div>
        `;
    } else {
        const source = pack.source as { type: "room"; roomId: string };
        actionsHtml = `
            <div class="emote-pack-card-actions">
                <button class="emote-card-subscribe-btn" data-room="${escapeAttr(source.roomId)}">
                    Subscribe
                </button>
            </div>
        `;
    }

    card.innerHTML = `
        <div class="emote-pack-card-header">
            <h3>${escapeHtml(pack.displayName)}</h3>
            <span class="emote-count">${count} emote${count === 1 ? "" : "s"}</span>
            ${actionsHtml}
        </div>
        <div class="emote-pack-card-grid">
            ${Object.entries(images)
                .slice(0, 20) // Preview first 20
                .map(
                    ([sc, img]) =>
                        `<img src="${escapeAttr(mxcToThumbnail(img.url, 64, 64))}" alt=":${escapeAttr(sc)}:" title=":${escapeAttr(sc)}:" loading="lazy" />`
                )
                .join("")}
            ${count > 20 ? `<span style="padding:8px;font-size:12px;color:#737d8c">+${count - 20} more</span>` : ""}
        </div>
    `;

    // Editable pack actions
    if (editable) {
        card.querySelector(".emote-card-add-btn")?.addEventListener("click", () => {
            showAddEmoteForm(card, pack);
        });

        card.querySelector(".emote-card-delete-btn")?.addEventListener("click", () => {
            if (confirm("Delete this entire emote pack?")) {
                void deleteUserPack();
            }
        });

        // Make individual emotes removable on click
        const emoteImgs = card.querySelectorAll(".emote-pack-card-grid img");
        for (const img of emoteImgs) {
            img.addEventListener("click", () => {
                const shortcode = (img.getAttribute("alt") ?? "").replace(/^:|:$/g, "");
                if (shortcode && confirm(`Remove :${shortcode}: from this pack?`)) {
                    void removeEmoteFromUserPack(shortcode);
                }
            });
            (img as HTMLElement).style.cursor = "pointer";
        }
    }

    // Room pack subscribe button
    const subscribeBtn = card.querySelector(".emote-card-subscribe-btn");
    if (subscribeBtn) {
        subscribeBtn.addEventListener("click", () => {
            const roomId = (subscribeBtn as HTMLElement).dataset.room!;
            void packManager.subscribeToRoom(roomId);
        });
    }

    return card;
}

function showAddEmoteForm(card: HTMLDivElement, pack: ImagePack): void {
    // Remove existing form if any
    const existingForm = card.querySelector(".emote-form");
    if (existingForm) {
        existingForm.remove();
        return;
    }

    const form = document.createElement("div");
    form.className = "emote-form";
    form.innerHTML = `
        <img class="emote-form-preview" src="" style="display:none" />
        <button class="emote-form-upload">Upload Image</button>
        <input type="text" placeholder="shortcode" style="flex:1" />
        <button class="emote-form-add">Add</button>
    `;

    let uploadedMxcUrl = "";
    const previewImg = form.querySelector(".emote-form-preview") as HTMLImageElement;
    const uploadBtn = form.querySelector(".emote-form-upload") as HTMLButtonElement;
    const shortcodeInput = form.querySelector('input[type="text"]') as HTMLInputElement;
    const addBtn = form.querySelector(".emote-form-add") as HTMLButtonElement;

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

                // Auto-fill shortcode from filename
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

    card.appendChild(form);
}

async function createUserPack(name: string): Promise<void> {
    const client = packManager.getClient();
    if (!client) return;

    const existing = client.getAccountData(USER_EMOTES_EVENT);
    const current = existing?.getContent() as unknown as PackContent | undefined;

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
    // Refresh the UI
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
    const current = (existing?.getContent() ?? {}) as unknown as PackContent;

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
    const current = (existing?.getContent() ?? {}) as unknown as PackContent;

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
        // Give the account data event time to propagate
        setTimeout(() => renderBody(modal as HTMLElement), 300);
    }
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
