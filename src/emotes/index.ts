/*
 * Custom Emotes Engine for Element Desktop
 * MSC2545 Image Packs support: rendering, autocomplete, picker, and pack management.
 *
 * This script is injected into the Element Web renderer process by the Electron main process.
 * It accesses the Matrix client via window.mxMatrixClientPeg to read/write emote pack data.
 */

import { packManager } from "./PackManager";
import { injectStyles } from "./styles";
import { initEmoteRenderer } from "./EmoteRenderer";
import { initAutocomplete } from "./Autocomplete";
import { initEmotePicker } from "./EmotePicker";
import { initReactionPicker } from "./ReactionPicker";
import { openPackManager } from "./PackManagerUI";

async function init(): Promise<void> {
    console.log("[Emotes] Initializing MSC2545 custom emotes engine...");

    // Inject CSS
    injectStyles();

    // Wait for the Matrix client to be available
    console.log("[Emotes] Waiting for Matrix client...");
    await packManager.init();

    const emoteCount = packManager.getAllEmotes().size;
    const packCount = packManager.getPacks().length;
    console.log(`[Emotes] Loaded ${emoteCount} emotes from ${packCount} packs`);

    // Initialize UI components
    initEmoteRenderer();
    console.log("[Emotes] Emote renderer active");

    initAutocomplete();
    console.log("[Emotes] Autocomplete active");

    initEmotePicker(() => openPackManager());
    console.log("[Emotes] Emote picker active");

    initReactionPicker();
    console.log("[Emotes] Reaction picker active");

    console.log("[Emotes] Custom emotes engine ready!");
}

// Start with a small delay to ensure the page is settled
setTimeout(() => {
    void init().catch((err) => {
        console.error("[Emotes] Failed to initialize:", err);
    });
}, 2000);
