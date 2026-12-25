# Radicraft — *Libre como un radical*

**Radicraft** es un estudio de dibujo molecular 2D/3D y química computacional **open-source (MIT)**, minimalista y de calidad editorial, pensado para unir tres mundos sin fricción:

1. **Dibujo químico de publicación** — Estilos ACS 1996 / RSC / Wiley / Diapositivas, cuñas graduadas, conectividad exacta de superátomos (`COOH`, `OMe`, `NO₂`, `Boc`…), enlaces dativos/coordinados y puentes de hidrógeno, paleta completa de 17 orbitales (`s, p, sp³, σ, π, d, f`) con imán inteligente, ecuaciones **LaTeX vectoriales (`\ce{}`)** y exportación vectorial pura a **SVG, PDF, PNG (600 DPI) y CDXML**.
2. **Estereoquímica, propiedades y validación** — Espejo en 1 clic para generar enantiómeros, detector automático de isómeros (*homómeros, enantiómeros, diastereómeros, constitucionales*), descriptores CIP (`R/S`, `E/Z`), masa exacta y aductos de espectrometría de masas (`m/z`), `InChI / InChIKey`, nombre IUPAC, `cLogP / TPSA`, validación estructural no intrusiva y numeración automática de compuestos (`1`, `2`, `3`…).
3. **Química computacional y fotoquímica** — Generador de inputs para **Gaussian 16 (`.com`)** y **ORCA 5/6 (`.inp`)** (Opt, Freq, TD-DFT, NTO, SMD/CPCM, D3BJ), visor 3D MMFF94 + **Z-Matrix** en segundo plano (cancelable con `Esc`), analizador de resultados `.log`/`.out` con espectros **IR y UV-Vis vectoriales**, diagramas de **Jablonski** y generador de **perfiles de energía / coordenada de reacción**.

---

## Uso inmediato en Web
Disponible directamente en navegador (PWA offline-ready):
- **https://lboujon.github.io/drawchem/**

## Instalación nativa en Linux
```bash
git clone git@github.com:LBoujon/drawchem.git radicraft
cd radicraft
./install-linux.sh
```
Esto compila **Radicraft** y añade el comando `radicraft` en tu terminal y el lanzador con icono en tu menú de aplicaciones.

## Instalación en Windows
Descarga `Radicraft Setup x.x.x.exe` (instalador NSIS) o el ejecutable portable desde **Releases** / **Actions → Build Radicraft Desktop**.

---

## Citar Radicraft
Si utilizas **Radicraft** en artículos, tesis, TFG/TFM o material docente, puedes citarlo mediante el archivo [`CITATION.cff`](./CITATION.cff) incluido en el repositorio.

## Licencia
Distribuido bajo licencia **MIT** ([`LICENSE`](./LICENSE)).
