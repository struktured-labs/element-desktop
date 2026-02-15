#!/usr/bin/env bash
# Register the io.element.desktop:// protocol handler for Linux development mode.
# This is needed for SSO login callbacks to work when running `npx electron .`
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
ELECTRON_BIN="$PROJECT_DIR/node_modules/electron/dist/electron"
DESKTOP_FILE="$HOME/.local/share/applications/element-desktop-dev.desktop"

if [ ! -f "$ELECTRON_BIN" ]; then
    echo "Error: Electron binary not found at $ELECTRON_BIN"
    echo "Run 'npm install' first."
    exit 1
fi

mkdir -p "$HOME/.local/share/applications"

cat > "$DESKTOP_FILE" <<EOF
[Desktop Entry]
Name=Element (Dev)
Exec=$ELECTRON_BIN $PROJECT_DIR --no-sandbox %u
Type=Application
Terminal=false
MimeType=x-scheme-handler/io.element.desktop;x-scheme-handler/element;
NoDisplay=true
EOF

# Register the protocol handlers
xdg-mime default element-desktop-dev.desktop x-scheme-handler/io.element.desktop
xdg-mime default element-desktop-dev.desktop x-scheme-handler/element

echo "Registered io.element.desktop:// and element:// protocol handlers"
echo "Desktop file: $DESKTOP_FILE"
echo ""
echo "To test: xdg-open 'io.element.desktop://test'"
echo "To unregister: rm '$DESKTOP_FILE' && update-desktop-database '$HOME/.local/share/applications/'"
