# Molécula — Editor químico open-source

Editor de estructuras químicas 2D/3D (React + TypeScript + Vite + OpenChemLib) inspirado en ChemDraw.

## Características
- Dibujo rápido con ángulos/longitudes estándar ACS 1996, enlaces simples/dobles/triples/cuñas/ondulados y atajos sobre hover (`C, N, O, F, P, S, B, I, H, L→Cl, R→Br, 1/2/3, Enter, Supr`).
- Presets de publicación y presentación (**ACS Document 1996**, **RSC**, **Wiley**, **Presentación**, **Presentación Oscura**, **Libro de texto**) con personalización en vivo y modo oscuro con lienzo blanco.
- Exportación recortada al bounding box: **SVG sin fondo**, **PDF vectorial**, **PNG 600 DPI transparente**, **CDXML**, **MOL/SDF**, **SMILES**, **Copiar PNG (`Ctrl+Shift+C`)**.
- Importación (y arrastrar y soltar): **SMILES**, **Nombre (PubChem / OPSIN / NCI Cactus / español)**, **`.mol/.sdf`**, **`.cdxml`**, **`.xyz`** y **`.cif`**.
- **Análisis Elemental** insertable en el lienzo, propiedades fisicoquímicas (`cLogP`, `TPSA`, `HBD/HBA`), grupos funcionales expandibles con colores CPK átomo a átomo, pestañas múltiples con autoguardado y **visor 3D interactivo** con descarga **`.xyz`** y **Gaussian `.com`**.

## Uso en local (portátil / cualquier PC)
```bash
npm install
npm run dev
```
Abre `http://localhost:5173` en el navegador.
