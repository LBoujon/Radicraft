<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./public/logo-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./public/favicon.svg" />
    <img src="./public/favicon.svg" alt="Radicraft logo" width="88" />
  </picture>
</p>

<h1 align="center">Radicraft</h1>

<p align="center">
  <strong>Free as a radical.</strong><br />
  <a href="./README.es.md">🇪🇸 Leer en Español</a> · <a href="https://lboujon.github.io/drawchem/">🌐 Open Web App</a>
</p>

**Radicraft** is a fast, open-source chemical drawing and computational chemistry desktop & web app built to feel lightweight, intuitive, and publication-ready — without paywalls, accounts, or bloated toolbars.

---

## Why Radicraft?

Most chemists end up juggling three different programs just to go from an idea to a figure: one paid editor to draw clean structures, another tool to prepare 3D geometries and Gaussian/ORCA inputs, and a third to assemble reaction schemes or spectra.

Radicraft brings those workflows together in a single, clean workspace that runs **100% locally** on Linux, Windows, and the browser.

---

## What you can do with it

### Publication-ready 2D drawing
- **Clean chemistry out of the box**: ACS 1996, RSC, Wiley, Textbook, and Slide presets, CPK or B/W rendering, graduated wedges, dative/coordination arrows (`→`), H-bonds (`⋯`), and accurate attachment for superatoms (`COOH`, `OMe`, `NO₂`, `Boc`…).
- **Smart assistance, never in your way**: magnetic ring fusion, hexagonal alignment grid, live alignment guides (`⫯`), 2-click cis/trans aliphatic chains, and full selection drag/resize/rotate handles.
- **Rich annotations & orbitals**: pure-SVG **LaTeX (`\ce{}`)** equations, formatted text, 17 atomic/hybrid/d/f orbitals & lone pairs with atom/bond snapping, and custom color pickers (spectrum + Hex).
- **120+ collapsible templates + your own**: aromatics, heterocycles, sugars, fatty acids, organometallics, solvents (protic, aprotic, non-polar with `b.p.` and `ε`), plus **My Templates** to save your own ligands and scaffolds.
- **Crisp exports**: vector **SVG**, vector **PDF**, **PNG up to 600 DPI** (transparent or custom canvas background), **CDXML**, **MOL/SDF**, and **SMILES**.

### Stereochemistry & molecular analysis
- **1-click Mirror tool**: preview and reflect molecules across a vertical or custom-angle plane to generate true 3D enantiomers.
- **Automatic isomer detector**: select any two molecules to immediately identify whether they are *identical, enantiomers, diastereomers,* or *constitutional isomers*.
- **Real-time properties**: formula, exact mass, molecular weight, **ESI MS adducts (`[M+H]⁺`, `[M+Na]⁺`, `[M−H]⁻`)**, `InChIKey`, IUPAC name, `cLogP`, `TPSA`, CIP `(R/S, E/Z)`, non-intrusive structural warnings, and 1-click compound numbering (`1`, `2`, `3`…).

### Computational chemistry & photochemistry
- **Gaussian 16 (`.com`) & ORCA 5/6 (`.inp`) builder**: Opt, Freq, Single Point, TD-DFT, Opt S₁, NMR, NBO, dispersion (`D3BJ`), and solvation (`SMD`/`CPCM`).
- **3D MMFF94 conformer viewer & Z-Matrix**: runs in a background Web Worker (cancellable at any time with `Esc` or `Ctrl+Z`).
- **Output analyzer (`.log` / `.out`)**: drop a Gaussian or ORCA output to inspect SCF/Gibbs energies, imaginary frequencies (`TS‡` vs minimum), and exportable vector **IR** and **TD-DFT UV-Vis** spectra.
- **Photochemistry & energy diagrams**: 1-click editable **Jablonski diagrams** and a **Reaction Coordinate / Energy Profile** generator (`kcal/mol`, `kJ/mol`, `eV`).

---

## Installation

### 🌐 Web (no installation)
Open **[https://lboujon.github.io/drawchem/](https://lboujon.github.io/drawchem/)** in any modern browser. It works offline as a PWA and keeps your drawings locally.

### 📱 iOS & iPadOS (iPhone / iPad + Apple Pencil)
Radicraft runs natively as a full-screen standalone app on iPhone and iPad with touch & **Apple Pencil** drawing and 2-finger pinch-to-zoom:
1. Open **[https://lboujon.github.io/drawchem/](https://lboujon.github.io/drawchem/)** in **Safari**.
2. Tap the **Share** button (`⬆︎`) → **Add to Home Screen**.
3. Launch **Radicraft** directly from your Home Screen (no browser bar, offline-ready).

### 🐧 Linux (native desktop app)
Requires **Node.js ≥ 18** and `npm`:

```bash
git clone https://github.com/LBoujon/drawchem.git radicraft
cd radicraft
./install-linux.sh
```

This builds Radicraft, installs the `radicraft` terminal command, and adds a desktop launcher with icon to your applications menu.

### 🪟 Windows (`.exe` installer or portable)
**Option A — Prebuilt `.exe` (recommended):**
1. Go to the [**Releases**](https://github.com/LBoujon/drawchem/releases) page (or **Actions → Build Radicraft Desktop**).
2. Download **`Radicraft Setup x.x.x.exe`** (standard installer with Start Menu & Desktop shortcuts) or the **portable `.exe`**.
3. Run the installer and open **Radicraft**.

**Option B — Build locally from source (Windows PowerShell):**
```powershell
git clone https://github.com/LBoujon/drawchem.git radicraft
cd radicraft
npm install
npm run desktop:build:win
```
The generated `.exe` files will appear inside the `release/` folder.

---

## Citing Radicraft

If you use Radicraft in a paper, thesis, or teaching material, you can cite it using the [`CITATION.cff`](./CITATION.cff) file in this repository (GitHub's *"Cite this repository"* button).

## License

Released under the **MIT License** — see [`LICENSE`](./LICENSE) for details.
