/*
 * CSS styles for the custom emotes system.
 * Injected into the page <head> on initialization.
 */

export function injectStyles(): void {
    const style = document.createElement("style");
    style.id = "msc2545-emotes-styles";
    style.textContent = CSS_TEXT;
    document.head.appendChild(style);
}

const CSS_TEXT = `
/* ===== Inline emote rendering in messages ===== */
img[data-mx-emoticon] {
    height: 32px;
    min-width: 32px;
    vertical-align: middle;
    object-fit: contain;
    margin: 0 2px;
    display: inline;
}
/* If the message is ONLY emotes, make them bigger */
.mx_EventTile_body img[data-mx-emoticon]:only-child,
.mx_EventTile_content img[data-mx-emoticon]:only-child {
    height: 48px;
    min-width: 48px;
}

/* ===== Autocomplete popup ===== */
.emote-autocomplete {
    position: absolute;
    bottom: 100%;
    left: 0;
    right: 0;
    max-height: 280px;
    overflow-y: auto;
    background: var(--cpd-color-bg-canvas-default, #fff);
    border: 1px solid var(--cpd-color-border-interactive-secondary, #e3e8f0);
    border-radius: 12px;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.12);
    z-index: 9999;
    padding: 4px;
    display: none;
    margin-bottom: 4px;
}
.emote-autocomplete.visible {
    display: block;
}
.emote-autocomplete-item {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 10px;
    cursor: pointer;
    border-radius: 8px;
    transition: background 0.1s;
}
.emote-autocomplete-item:hover,
.emote-autocomplete-item.selected {
    background: var(--cpd-color-bg-action-secondary-hovered, #f0f2f5);
}
.emote-autocomplete-item img {
    width: 28px;
    height: 28px;
    object-fit: contain;
    flex-shrink: 0;
}
.emote-autocomplete-item .emote-shortcode {
    font-size: 14px;
    color: var(--cpd-color-text-primary, #17191c);
    font-weight: 500;
}
.emote-autocomplete-item .emote-pack-name {
    font-size: 12px;
    color: var(--cpd-color-text-secondary, #737d8c);
    margin-left: auto;
    flex-shrink: 0;
}

/* ===== Emote Picker ===== */
.emote-picker-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 26px;
    height: 26px;
    border: none;
    background: transparent;
    cursor: pointer;
    border-radius: 6px;
    padding: 2px;
    color: var(--cpd-color-icon-secondary, #737d8c);
    transition: color 0.15s, background 0.15s;
    font-size: 18px;
    line-height: 1;
}
.emote-picker-btn:hover {
    color: var(--cpd-color-icon-primary, #17191c);
    background: var(--cpd-color-bg-action-secondary-hovered, #f0f2f5);
}

.emote-picker {
    position: fixed;
    width: 340px;
    max-height: 420px;
    background: var(--cpd-color-bg-canvas-default, #fff);
    border: 1px solid var(--cpd-color-border-interactive-secondary, #e3e8f0);
    border-radius: 16px;
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.16);
    z-index: 10000;
    display: none;
    flex-direction: column;
    overflow: hidden;
}
.emote-picker.visible {
    display: flex;
}
.emote-picker-header {
    padding: 12px 12px 8px;
    border-bottom: 1px solid var(--cpd-color-border-interactive-secondary, #e3e8f0);
    display: flex;
    align-items: center;
    gap: 8px;
}
.emote-picker-search {
    flex: 1;
    padding: 6px 10px;
    border: 1px solid var(--cpd-color-border-interactive-secondary, #e3e8f0);
    border-radius: 8px;
    font-size: 13px;
    outline: none;
    background: var(--cpd-color-bg-subtle-secondary, #f5f6f7);
    color: var(--cpd-color-text-primary, #17191c);
}
.emote-picker-search:focus {
    border-color: var(--cpd-color-border-interactive-primary, #0467dd);
}
.emote-picker-manage-btn {
    padding: 4px 8px;
    border: none;
    background: transparent;
    cursor: pointer;
    font-size: 16px;
    border-radius: 6px;
    color: var(--cpd-color-icon-secondary, #737d8c);
}
.emote-picker-manage-btn:hover {
    background: var(--cpd-color-bg-action-secondary-hovered, #f0f2f5);
}
.emote-picker-body {
    flex: 1;
    overflow-y: auto;
    padding: 8px;
}
.emote-picker-pack-title {
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    color: var(--cpd-color-text-secondary, #737d8c);
    padding: 8px 4px 4px;
    margin: 0;
}
.emote-picker-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, 40px);
    gap: 2px;
    justify-content: start;
}
.emote-picker-emote {
    width: 40px;
    height: 40px;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    border-radius: 8px;
    border: none;
    background: transparent;
    padding: 4px;
    transition: background 0.1s;
    position: relative;
}
.emote-picker-emote:hover {
    background: var(--cpd-color-bg-action-secondary-hovered, #f0f2f5);
}
.emote-picker-emote img {
    width: 32px;
    height: 32px;
    object-fit: contain;
}
.emote-picker-emote[title]::after {
    content: attr(title);
    position: absolute;
    bottom: -24px;
    left: 50%;
    transform: translateX(-50%);
    font-size: 10px;
    background: var(--cpd-color-bg-canvas-default, #333);
    color: var(--cpd-color-text-primary, #fff);
    padding: 2px 6px;
    border-radius: 4px;
    white-space: nowrap;
    pointer-events: none;
    opacity: 0;
    transition: opacity 0.15s;
    z-index: 1;
}
.emote-picker-emote:hover[title]::after {
    opacity: 1;
}
.emote-picker-empty {
    padding: 24px;
    text-align: center;
    color: var(--cpd-color-text-secondary, #737d8c);
    font-size: 13px;
}

/* ===== Pack Management Modal ===== */
.emote-pack-modal-overlay {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.5);
    z-index: 10001;
    display: flex;
    align-items: center;
    justify-content: center;
}
.emote-pack-modal {
    background: var(--cpd-color-bg-canvas-default, #fff);
    border-radius: 16px;
    width: min(600px, 90vw);
    max-height: 80vh;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    box-shadow: 0 16px 48px rgba(0, 0, 0, 0.2);
}
.emote-pack-modal-header {
    display: flex;
    align-items: center;
    padding: 16px 20px;
    border-bottom: 1px solid var(--cpd-color-border-interactive-secondary, #e3e8f0);
}
.emote-pack-modal-header h2 {
    margin: 0;
    font-size: 18px;
    font-weight: 600;
    flex: 1;
    color: var(--cpd-color-text-primary, #17191c);
}
.emote-pack-modal-close {
    padding: 4px 8px;
    border: none;
    background: transparent;
    cursor: pointer;
    font-size: 20px;
    color: var(--cpd-color-icon-secondary, #737d8c);
    border-radius: 6px;
}
.emote-pack-modal-close:hover {
    background: var(--cpd-color-bg-action-secondary-hovered, #f0f2f5);
}
.emote-pack-modal-tabs {
    display: flex;
    border-bottom: 1px solid var(--cpd-color-border-interactive-secondary, #e3e8f0);
    padding: 0 20px;
}
.emote-pack-modal-tab {
    padding: 10px 16px;
    border: none;
    background: transparent;
    cursor: pointer;
    font-size: 14px;
    font-weight: 500;
    color: var(--cpd-color-text-secondary, #737d8c);
    border-bottom: 2px solid transparent;
    transition: color 0.15s, border-color 0.15s;
}
.emote-pack-modal-tab.active {
    color: var(--cpd-color-text-primary, #17191c);
    border-bottom-color: var(--cpd-color-border-interactive-primary, #0467dd);
}
.emote-pack-modal-body {
    flex: 1;
    overflow-y: auto;
    padding: 16px 20px;
}
.emote-pack-card {
    border: 1px solid var(--cpd-color-border-interactive-secondary, #e3e8f0);
    border-radius: 12px;
    padding: 12px 16px;
    margin-bottom: 12px;
}
.emote-pack-card-header {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 8px;
}
.emote-pack-card-header h3 {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
    flex: 1;
    color: var(--cpd-color-text-primary, #17191c);
}
.emote-pack-card-header .emote-count {
    font-size: 12px;
    color: var(--cpd-color-text-secondary, #737d8c);
}
.emote-pack-card-actions {
    display: flex;
    gap: 6px;
}
.emote-pack-card-actions button {
    padding: 4px 10px;
    border: 1px solid var(--cpd-color-border-interactive-secondary, #e3e8f0);
    border-radius: 6px;
    background: transparent;
    cursor: pointer;
    font-size: 12px;
    color: var(--cpd-color-text-secondary, #737d8c);
}
.emote-pack-card-actions button:hover {
    background: var(--cpd-color-bg-action-secondary-hovered, #f0f2f5);
}
.emote-pack-card-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
}
.emote-pack-card-grid img {
    width: 32px;
    height: 32px;
    object-fit: contain;
    border-radius: 4px;
}

/* Add/Edit emote form */
.emote-form {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 0;
}
.emote-form input[type="text"] {
    flex: 1;
    padding: 6px 10px;
    border: 1px solid var(--cpd-color-border-interactive-secondary, #e3e8f0);
    border-radius: 8px;
    font-size: 13px;
    background: var(--cpd-color-bg-subtle-secondary, #f5f6f7);
    color: var(--cpd-color-text-primary, #17191c);
}
.emote-form button {
    padding: 6px 14px;
    border: none;
    border-radius: 8px;
    cursor: pointer;
    font-size: 13px;
    font-weight: 500;
}
.emote-form .emote-form-add {
    background: var(--cpd-color-bg-action-primary-rest, #0467dd);
    color: #fff;
}
.emote-form .emote-form-add:hover {
    background: var(--cpd-color-bg-action-primary-hovered, #0354b4);
}
.emote-form-preview {
    width: 32px;
    height: 32px;
    object-fit: contain;
    border-radius: 4px;
    border: 1px dashed var(--cpd-color-border-interactive-secondary, #e3e8f0);
}
.emote-form-upload {
    padding: 6px 14px;
    border: 1px dashed var(--cpd-color-border-interactive-secondary, #e3e8f0);
    border-radius: 8px;
    cursor: pointer;
    font-size: 12px;
    background: transparent;
    color: var(--cpd-color-text-secondary, #737d8c);
}
.emote-form-upload:hover {
    background: var(--cpd-color-bg-action-secondary-hovered, #f0f2f5);
}

/* Create pack form */
.emote-create-pack {
    padding: 12px 0;
    border-top: 1px solid var(--cpd-color-border-interactive-secondary, #e3e8f0);
    margin-top: 8px;
}
.emote-create-pack input {
    padding: 8px 12px;
    border: 1px solid var(--cpd-color-border-interactive-secondary, #e3e8f0);
    border-radius: 8px;
    font-size: 14px;
    width: 100%;
    margin-bottom: 8px;
    background: var(--cpd-color-bg-subtle-secondary, #f5f6f7);
    color: var(--cpd-color-text-primary, #17191c);
}
.emote-create-pack button {
    padding: 8px 16px;
    border: none;
    border-radius: 8px;
    background: var(--cpd-color-bg-action-primary-rest, #0467dd);
    color: #fff;
    cursor: pointer;
    font-size: 14px;
    font-weight: 500;
}

/* ===== Custom Emote Reaction Button in MessageActionBar ===== */
.emote-react-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    border: none;
    background: transparent;
    cursor: pointer;
    border-radius: 6px;
    padding: 2px;
    color: var(--cpd-color-icon-secondary, #737d8c);
    transition: color 0.15s, background 0.15s;
}
.emote-react-btn:hover {
    color: var(--cpd-color-icon-primary, #17191c);
    background: var(--cpd-color-bg-action-secondary-hovered, #f0f2f5);
}
.emote-react-btn svg {
    width: 18px;
    height: 18px;
}

/* ===== Reaction Emote Picker Popup ===== */
.emote-reaction-picker {
    position: fixed;
    width: 300px;
    max-height: 360px;
    background: var(--cpd-color-bg-canvas-default, #fff);
    border: 1px solid var(--cpd-color-border-interactive-secondary, #e3e8f0);
    border-radius: 14px;
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.16);
    z-index: 10002;
    display: none;
    flex-direction: column;
    overflow: hidden;
}
.emote-reaction-picker.visible {
    display: flex;
}
.emote-reaction-picker-header {
    padding: 10px 10px 6px;
    border-bottom: 1px solid var(--cpd-color-border-interactive-secondary, #e3e8f0);
}
.emote-reaction-search {
    width: 100%;
    padding: 6px 10px;
    border: 1px solid var(--cpd-color-border-interactive-secondary, #e3e8f0);
    border-radius: 8px;
    font-size: 13px;
    outline: none;
    background: var(--cpd-color-bg-subtle-secondary, #f5f6f7);
    color: var(--cpd-color-text-primary, #17191c);
    box-sizing: border-box;
}
.emote-reaction-search:focus {
    border-color: var(--cpd-color-border-interactive-primary, #0467dd);
}
.emote-reaction-picker-body {
    flex: 1;
    overflow-y: auto;
    padding: 6px;
}
.emote-reaction-pack-title {
    font-size: 10px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    color: var(--cpd-color-text-secondary, #737d8c);
    padding: 6px 4px 3px;
    margin: 0;
}
.emote-reaction-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, 36px);
    gap: 2px;
    justify-content: start;
}
.emote-reaction-emote {
    width: 36px;
    height: 36px;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    border-radius: 6px;
    border: none;
    background: transparent;
    padding: 3px;
    transition: background 0.1s;
}
.emote-reaction-emote:hover {
    background: var(--cpd-color-bg-action-secondary-hovered, #f0f2f5);
}
.emote-reaction-emote img {
    width: 28px;
    height: 28px;
    object-fit: contain;
}
.emote-reaction-empty {
    padding: 16px;
    text-align: center;
    color: var(--cpd-color-text-secondary, #737d8c);
    font-size: 12px;
}
`;
