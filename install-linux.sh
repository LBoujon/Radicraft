#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BIN_DIR="$HOME/.local/bin"
ICON_DIR="$HOME/.local/share/icons/hicolor/scalable/apps"
DESKTOP_DIR="$HOME/.local/share/applications"

echo "=== Instalador de Radicraft para Linux ==="

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "Error: necesitas Node.js (>= 18) y npm instalados."
  echo "  Debian/Ubuntu: sudo apt install nodejs npm"
  echo "  Fedora:        sudo dnf install nodejs npm"
  echo "  Arch:          sudo pacman -S nodejs npm"
  exit 1
fi

cd "$APP_DIR"
echo "1/3 Instalando dependencias..."
npm install

echo "2/3 Compilando Radicraft..."
npm run build

echo "3/3 Creando lanzador de escritorio e icono..."
PNG_ICON_DIR="$HOME/.local/share/icons/hicolor/512x512/apps"
PIXMAPS_DIR="$HOME/.local/share/pixmaps"
mkdir -p "$BIN_DIR" "$ICON_DIR" "$PNG_ICON_DIR" "$PIXMAPS_DIR" "$DESKTOP_DIR"
cp "$APP_DIR/public/favicon.svg" "$ICON_DIR/radicraft.svg"
cp "$APP_DIR/build/icon.png" "$PNG_ICON_DIR/radicraft.png"
cp "$APP_DIR/build/icon.png" "$PIXMAPS_DIR/radicraft.png"

cat > "$BIN_DIR/radicraft" <<EOF
#!/usr/bin/env bash
exec "$APP_DIR/node_modules/.bin/electron" --class=radicraft --disable-features=Vulkan,DefaultANGLEVulkan,VulkanFromANGLE --use-angle=gl "$APP_DIR" "\$@"
EOF
chmod +x "$BIN_DIR/radicraft"
ln -sf "$BIN_DIR/radicraft" "$BIN_DIR/chemraw"

rm -f "$DESKTOP_DIR/chemraw.desktop"
cat > "$DESKTOP_DIR/radicraft.desktop" <<EOF
[Desktop Entry]
Name=Radicraft
Comment=Libre como un radical — Editor químico y computacional open-source
Exec=$BIN_DIR/radicraft %U
Icon=radicraft
Terminal=false
Type=Application
Categories=Science;Chemistry;Education;
StartupWMClass=radicraft
EOF

command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -f -t "$HOME/.local/share/icons/hicolor" 2>/dev/null || true
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$DESKTOP_DIR" 2>/dev/null || true

echo ""
echo "✓ Radicraft instalado correctamente."
echo "  - Ábrelo desde tu menú de aplicaciones buscando 'Radicraft'"
echo "  - O desde la terminal ejecutando: radicraft"
