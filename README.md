# ChemRaw — Libre como un radical

> **Libre como un radical.** Editor de estructuras químicas 2D/3D open-source (React + TypeScript + Vite + OpenChemLib) listo para publicaciones, pósters, fotoquímica y química computacional.

## Características
- **Calidad editorial (ACS / RSC / Wiley / Pósters)**: hidrógenos implícitos automáticos orientados (`OH`/`HO`, `NH₂`/`H₂N`), cuñas discontinuas ACS graduadas, enlaces dobles centrados/interiores, escala de exportación (`100% ACS`, `150% Diapositiva`, `200% Póster`), colores selectivos y halos Donador/Aceptor.
- **Dibujo rápido**: selector rectangular, **selector de lazo libre**, **borrador continuo al mantener clic**, cadena zigzag 120°, tirador de rotación libre, alineación horizontal/vertical, calco de imágenes de fondo, superátomos con conectividad exacta (`COOH`, `OMe`, `NO₂`, `Boc`, `Ts`, `Bpin`, `TMS`…) y atajos sobre hover (`C, N, O, F, P, S, B, I, H, L→Cl, R→Br, 1/2/3, +/-, k→=O, Enter, Supr, V, Space`).
- **Estados excitados y fotoquímica**: flechas `hν`, decaimiento no radiativo (`IC`/`ISC`), transferencia de carga (`CT`/`FRET`), niveles de energía, recuadros Donador/Aceptor, decoradores `δ+`/`δ−`/`M*` y **diagrama de Jablonski editable** en 1 clic.
- **Química computacional (Gaussian 16 & ORCA 5/6)**: visor 3D MMFF94 + constructor interactivo de inputs `.com` / `.inp` con DFT, D3BJ, SMD/CPCM y bloque **TD-DFT completo** (`nstates`, `root`, singlete/triplete, TDA, NTOs y `DOSOC` para ISC en ORCA).
- **Importación inteligente (`Ctrl+K`)**: auto-detecta **SMILES**, **InChI**, **InChIKey**, **CAS**, **PubChem CID** o **Nombre** (con autocompletado en vivo) con modo *Añadir al lienzo*, además de archivos `.mol`, `.sdf` multi-molécula, `.cdxml`, `.xyz`, `.cif`, `.pdb` y salidas `.log`/`.out` de Gaussian/ORCA.
- **Exportación recortada al bounding box**: **SVG sin fondo**, **PDF vectorial completo**, **PNG 600 DPI transparente**, **CDXML**, **MOL/SDF**, **SMILES**, **XYZ** y **Copiar PNG (`Ctrl+Shift+C`)**.

## Instalación y uso

### 1. Versión web (sin instalar nada)
Abre directamente `https://lboujon.github.io/drawchem/` (instalable también como PWA desde Chrome/Edge/Brave).

### 2. Windows (instalador `.exe`)
Descarga `ChemRaw Setup x.x.x.exe` (instalador con acceso directo en escritorio y menú inicio) o la versión portable desde la pestaña **Releases** (o desde **Actions → Build ChemRaw Desktop**).

### 3. Linux (instalación rápida con `git clone`)
```bash
git clone https://github.com/LBoujon/drawchem.git
cd drawchem
chmod +x install-linux.sh
./install-linux.sh
```
Esto compila **ChemRaw** y añade el comando `chemraw` y el acceso directo con icono a tu menú de aplicaciones.

### Modo desarrollo web
```bash
npm install
npm run dev
```
Abre `http://localhost:5173` en el navegador.
