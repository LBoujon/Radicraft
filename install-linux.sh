#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BIN_DIR="$HOME/.local/bin"
ICON_DIR="$HOME/.local/share/icons/hicolor/scalable/apps"
DESKTOP_DIR="$HOME/.local/share/applications"

echo "=== Instalador de ChemRaw para Linux ==="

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

echo "2/3 Compilando ChemRaw..."
npm run build

echo "3/3 Creando lanzador de escritorio e icono..."
mkdir -p "$BIN_DIR" "$ICON_DIR" "$DESKTOP_DIR"
cp "$APP_DIR/public/favicon.svg" "$ICON_DIR/chemraw.svg"

cat > "$BIN_DIR/chemraw" <<EOF
#!/usr/bin/env bash
exec "$APP_DIR/node_modules/.bin/electron" "$APP_DIR" "\$@"
EOF
chmod +x "$BIN_DIR/chemraw"

cat > "$DESKTOP_DIR/chemraw.desktop" <<EOF
[Desktop Entry]
Name=ChemRaw
Comment=Libre como un radical — Editor químico open-source
Exec=$BIN_DIR/chemraw %U
Icon=chemraw
Terminal=false
Type=Application
Categories=Science;Chemistry;Education;
StartupWMClass=ChemRaw
EOF

command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$DESKTOP_DIR" 2>/dev/null || true

echo ""
echo "✓ ChemRaw instalado correctamente."
echo "  - Ábrelo desde tu menú de aplicaciones buscando 'ChemRaw'"
echo "  - O desde la terminal ejecutando: chemraw"
