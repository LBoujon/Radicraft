<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./public/logo-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./public/favicon.svg" />
    <img src="./public/favicon.svg" alt="Logo de Radicraft" width="88" />
  </picture>
</p>

<h1 align="center">Radicraft</h1>

<p align="center">
  <strong>Libre como un radical.</strong><br />
  <a href="./README.md">🇬🇧 Read in English</a> · <a href="https://lboujon.github.io/drawchem/">🌐 Abrir versión Web</a>
</p>

**Radicraft** es una aplicación open-source de dibujo químico y química computacional para escritorio y web, diseñada para ser ligera, minimalista y lista para publicar — sin suscripciones, sin cuentas y sin menús sobrecargados.

---

## ¿Por qué Radicraft?

En el día a día de investigación o docencia acabamos saltando entre tres programas distintos: un editor de pago para dibujar moléculas limpias, otro para generar coordenadas 3D e inputs de Gaussian/ORCA, y un tercero para montar esquemas de reacción o espectros.

Radicraft reúne todo ese flujo en un único espacio de trabajo limpio que funciona **100% en local** en Linux, Windows y navegador.

---

## Qué puedes hacer con él

### Dibujo 2D de calidad editorial
- **Estilos listos para revista**: ACS 1996, RSC, Wiley, Libro de texto y Diapositivas, colores CPK o B/N, cuñas graduadas, enlaces coordinados/dativos (`→`), puentes de hidrógeno (`⋯`) y conectividad real para superátomos (`COOH`, `OMe`, `NO₂`, `Boc`…).
- **Ayudas inteligentes que no estorban**: imán de fusión de anillos, cuadrícula hexagonal rotable, guías magnéticas de alineación (`⫯`), cadenas alifáticas cis/trans en 2 clics y recuadro de selección con arrastre, escalado y rotación directa.
- **Anotaciones y orbitales**: ecuaciones **LaTeX (`\ce{}`)** en SVG puro, texto enriquecido, 17 orbitales (`s, p, sp³, σ, π, d, f`) y pares solitarios con imán a átomos/enlaces, y selector de color libre (espectro + Hex).
- **+120 plantillas colapsables + las tuyas**: aromáticos, heterociclos, azúcares, ácidos grasos, organometálica, disolventes (próticos, apróticos y apolares con `b.p.` y `ε`) y **Mis plantillas** para guardar tus propios ligandos y esqueletos.
- **Exportación impecable**: **SVG** vectorial, **PDF** vectorial, **PNG hasta 600 DPI** (transparente o con color de lienzo personalizado), **CDXML**, **MOL/SDF** y **SMILES**.

### Estereoquímica y análisis molecular
- **Herramienta Espejo en 1 clic**: previsualiza y refleja moléculas respecto a un plano vertical o en cualquier ángulo para generar enantiómeros reales en 3D.
- **Detector automático de isómeros**: selecciona dos moléculas y te indica al instante si son *idénticas, enantiómeros, diastereómeros* o *isómeros constitucionales*.
- **Propiedades en tiempo real**: fórmula, masa exacta, peso molecular, **aductos de masas ESI (`[M+H]⁺`, `[M+Na]⁺`, `[M−H]⁻`)**, `InChIKey`, nombre IUPAC, `cLogP`, `TPSA`, descriptores CIP `(R/S, E/Z)`, avisos estructurales no intrusivos y numeración automática de compuestos (`1`, `2`, `3`…).

### Química computacional y fotoquímica
- **Generador de inputs para Gaussian 16 (`.com`) y ORCA 5/6 (`.inp`)**: Opt, Freq, Single Point, TD-DFT, Opt S₁, NMR, NBO, dispersión (`D3BJ`) y solvatación (`SMD`/`CPCM`).
- **Visor 3D MMFF94 y Z-Matrix**: corre en un Web Worker en segundo plano (cancelable en cualquier momento con `Esc` o `Ctrl+Z`).
- **Analizador de outputs (`.log` / `.out`)**: suelta un archivo de salida de Gaussian u ORCA para ver energías SCF/Gibbs, frecuencias imaginarias (`TS‡` vs mínimo) y espectros **IR** y **UV-Vis (TD-DFT)** exportables en SVG.
- **Fotoquímica y perfiles energéticos**: diagramas de **Jablonski** editables en 1 clic y generador de **Perfiles de Energía / Coordenada de Reacción** (`kcal/mol`, `kJ/mol`, `eV`).

---

## Instalación

### 🌐 Web (sin instalar nada)
Abre **[https://lboujon.github.io/drawchem/](https://lboujon.github.io/drawchem/)** desde cualquier navegador moderno. Funciona offline como PWA y guarda tus dibujos en local.

### 📱 iOS y iPadOS (iPhone / iPad + Apple Pencil)
Radicraft funciona a pantalla completa como app nativa en iPhone y iPad, con soporte táctil, **Apple Pencil** y pellizco con 2 dedos para zoom/paneo:
1. Abre **[https://lboujon.github.io/drawchem/](https://lboujon.github.io/drawchem/)** en **Safari**.
2. Pulsa el botón **Compartir** (`⬆︎`) → **Añadir a pantalla de inicio**.
3. Abre **Radicraft** desde el icono de tu pantalla de inicio (sin barra de navegador y listo para usar offline).

### 🐧 Linux (aplicación de escritorio nativa)
Requiere **Node.js ≥ 18** y `npm`:

```bash
git clone https://github.com/LBoujon/drawchem.git radicraft
cd radicraft
./install-linux.sh
```

Compila Radicraft, añade el comando `radicraft` a tu terminal y crea el lanzador con icono en tu menú de aplicaciones.

### 🪟 Windows (instalador `.exe` o versión portable)
**Opción A — Descargar el `.exe` compilado (recomendado):**
1. Entra en la pestaña [**Releases**](https://github.com/LBoujon/drawchem/releases) (o en **Actions → Build Radicraft Desktop**).
2. Descarga **`Radicraft Setup x.x.x.exe`** (instalador clásico con acceso directo en Escritorio y Menú Inicio) o el **`.exe` portable**.
3. Ejecuta el instalador y abre **Radicraft**.

**Opción B — Compilar desde el código fuente (PowerShell):**
```powershell
git clone https://github.com/LBoujon/drawchem.git radicraft
cd radicraft
npm install
npm run desktop:build:win
```
Los ejecutables `.exe` se generarán automáticamente dentro de la carpeta `release/`.

---

## Cómo citar Radicraft

Si utilizas Radicraft en un artículo, tesis, TFG/TFM o apuntes, puedes citarlo directamente usando el archivo [`CITATION.cff`](./CITATION.cff) (botón *"Cite this repository"* de GitHub).

## Licencia

Distribuido bajo licencia **MIT** — consulta [`LICENSE`](./LICENSE).
