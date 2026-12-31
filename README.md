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
  <a href="./README.es.md">Leer en Español</a> · <a href="https://lboujon.github.io/Radicraft/">Open Web App</a> · <a href="https://github.com/LBoujon/Radicraft/releases">Download</a> · <a href="./docs/NMR_ENGINE.md">NMR Docs</a>
</p>

**Radicraft** is a free, open-source 2D chemical editor and computational chemistry workspace for your browser, Linux, and Windows. Go from a 2D sketch to journal-ready figures, local NMR predictions, and Gaussian/ORCA input files. It is local-first, with no accounts or subscriptions.

<p align="center">
  <img src="./assets/radicraft-demo-v3.gif" alt="Animated demo of building 2-amino-4-fluorophenol in Radicraft using keyboard shortcuts (A, 1, O, N, F) with a visible pointer and live formula, exact mass, MS adducts, SMILES, and elemental analysis" width="100%" />
</p>

| Koenigs-Knorr glycosylation in dark mode | Mizoroki-Heck catalytic cycle |
| :---: | :---: |
| <img src="./assets/koenigs-knorr-dark-v2.png" alt="Radicraft workspace showing a Koenigs-Knorr glycosylation scheme in dark mode with CPK colors and reaction conditions" width="100%" /> | <img src="./assets/mizoroki-heck-cycle.jpg" alt="Mizoroki-Heck catalytic cycle in Radicraft with circular arc arrows, entry/exit arrows, curved electron-pushing arrows, and hexagonal grid" width="100%" /> |

---

## What you can do with it

### Drawing figures for publication

Radicraft ships with presets calibrated to official journal metrics: **ACS Document 1996**, **RSC**, **Wiley** and **Nature Portfolio**, plus **Slides**, **Dark**, **Compact** and **Classic Textbook**, and you can save your own custom style presets too. Bond lengths, line and wedge widths, and font weights are set in exact physical `pt`. On top of your structures you can add LaTeX (`\ce{}`) annotations, charges and symbols, catalytic cycles (including custom saveable cycle presets), and atomic or molecular orbitals (including *p* and *sp*³ lone-pair orbitals).

You don't have to draw everything from scratch. There are 182 built-in templates, from the 20 L-amino acids to organometallics and ligands, fullerenes and other nanocarbons, and macromolecules. You can save your own scaffolds too.

When the figure is ready, preview it and export it to SVG (in exact `pt` dimensions), vector PDF, 300/600 DPI PNG, CDXML (with reaction/equilibrium arrows, polymer brackets, and extended bonds) or SMILES. PNG files carry `pHYs` DPI metadata so Word, PowerPoint and LaTeX place them at the right journal scale, and both PNG and SVG exports can embed the editable Radicraft drawing so you can drop them back onto the canvas later.

### Importing and tracing

Press `Ctrl+K` to find a compound by name, CAS number, SMILES, or InChI (with PubChem autocomplete as you type). You can also drop MOL, SDF, PDB, CIF, XYZ, CDXML (not binary `.cdx`), or editable Radicraft PNG/SVG files into your workspace.

Need to redraw a blurry scheme from an old paper, or a photo of a whiteboard? Use `Trace` to place the image underneath as a semi-transparent guide and draw over it. It won't appear in your export.

<p align="center">
  <img src="./assets/smart-import-light.png" alt="Smart import modal with live PubChem autocomplete in light mode" width="85%" />
</p>

### Offline peptide builder

Create linear L-peptides (2–20 standard residues) from one-letter (`pep:YGGFL`) or three-letter (`H-Tyr-Gly-Gly-Phe-Leu-OH`) sequences. Radicraft draws them as clean, horizontal zigzags with *trans* amide bonds.

<p align="center">
  <img src="./assets/peptide-sequence-demo.gif" alt="Animated demo of offline peptide sequence generation (pep:YGGFL, Leu-enkephalin) in Radicraft using Ctrl+K Smart Import in offline mode, showing live preview, horizontal trans-amide zigzag layout, and live molecular properties" width="100%" />
</p>

### Properties, MS, stoichiometry and stereochemistry

As you draw, Radicraft updates the formula, exact mass, ESI-MS adducts, and CIP labels (*R*/*S*, *E*/*Z*) locally. You can also open the **MS isotopic pattern simulator** (supporting `[M+H]⁺`, `[M+Na]⁺`, `[M+K]⁺`, `[M−H]⁻`, `[M+Cl]⁻` and `[M+2H]²⁺` adducts, stick or Gaussian profile views, and CSV, SVG and PNG export) or look up the IUPAC name and InChIKey via PubChem on demand.

For reaction schemes, the **stoichiometry table** automatically classifies reactants and products around an arrow, highlights the limiting reagent, computes `mmol`, `mg` and `mL` accounting for purity (`%`), density and expected yield, and exports to Markdown or CSV.

Mirror a molecule to get its enantiomer, or select two structures to check whether they are identical, enantiomers, diastereomers or constitutional isomers.

### ¹H, ¹³C (DEPT) & 2D NMR simulator

Simulate ¹H and ¹³C spectra straight from your drawing or from a selection. By default everything runs locally: no network requests, no waiting.

Predictions come from documented sources, not a black box. The engine first looks for a match in curated HOSE-code and heterocycle tables, falls back on classic additive rules (Grant–Paul, Pretsch, Pascual–Meier–Simon), and then corrects for the solvent (CDCl₃, DMSO-*d*₆, D₂O, CD₃OD, acetone-*d*₆, including automatic H/D exchange of labile protons in protic solvents). It also handles diastereotopic `CH₂` groups (AB/ABX, with roofing), approximate NOE/*T*₁ attenuation in ¹³C, **DEPT-135 / DEPT-90** editing, and **schematic 2D maps (COSY, HSQC, HMBC)** with interactive structure highlighting. For a second opinion on a complex scaffold, switch to **Online (`nmrdb.org`)** with one click.

The **NMR Figure Export Studio** turns the result into a publication figure: 6 presets (ACS B/W, MestReNova, TopSpin, Nature/RSC, Editorial, Slide Dark), stacked ¹³C + DEPT panels, zoom insets, and the 2D structure with atom assignments. You can overlay an experimental **JCAMP-DX (`.jdx`)** spectrum, then export to SVG, high-DPI PNG, PDF, TIFF, JCAMP-DX, ACS-formatted text, CSV or LaTeX `booktabs` tables.

Curious about the equations, the data sources, or where the engine falls short? Read the [**NMR engine documentation**](./docs/NMR_ENGINE.md).

| ¹H / ¹³C NMR simulator with draggable ABX inset | NMR publication-quality figure preview |
| :---: | :---: |
| <img src="./assets/nmr-simulator-dark.png" alt="1-Phenoxypropan-2-ol 600 MHz 1H NMR spectrum in Radicraft dark mode with draggable 4.35–3.65 ppm ABX inset, interactive 2D structure, and signals table" width="100%" /> | <img src="./assets/nmr-figure-export-dark.png" alt="NMR publication-quality figure preview in Radicraft showing 1-phenoxypropan-2-ol 1H NMR with expansion inset, grouped integrals, and ACS footer" width="100%" /> |

### From sketch to calculation

Turn your 2D drawing into a Gaussian 16 (`.com`) or ORCA 5/6 (`.inp`) input file. Available methods include HF, DFT (including double hybrids such as B2PLYP), MP2/SCS-MP2, CCSD and CCSD(T), plus DLPNO-CCSD(T) in ORCA. You can add dispersion, solvation, TD-DFT and fragment-based BSSE correction. To check the starting geometry, inspect the MMFF94 3D conformers and Z-matrices generated in the background, or send the structure directly to [**Eigenblick**](https://lboujon.github.io/Eigenblick/) with one click.

<p align="center">
  <img src="./assets/gaussian-orca-builder.png" alt="Gaussian 16 and ORCA 5/6 input builder in Radicraft" width="85%" />
</p>

### Extras & customization

- **Photochemistry & energetics:** build editable Jablonski diagrams and reaction energy profiles in `kcal/mol`, `kJ/mol`, or `eV`.
- **Workspace & themes:** customize keyboard shortcuts, light/dark themes, and accent colors; press `Q` (`Ctrl+B`) to collapse the left toolbar and `E` to toggle the right properties panel. Available in English and Spanish.

### Privacy

Radicraft collects no telemetry and never uploads your drawings automatically. Network requests only happen when you actively trigger them: typing a compound name inside the `Ctrl+K` Smart Import dialog (PubChem autocomplete), requesting an IUPAC/InChIKey lookup, switching the NMR simulator to Online (`nmrdb.org`), or sending a structure to the Eigenblick web app. Everything else runs locally by default. To guarantee zero network activity, enable Radicraft's built-in offline (airplane) mode in the top bar or Settings.

---

## Installation

### Web & macOS (no installation)
Open **[https://lboujon.github.io/Radicraft/](https://lboujon.github.io/Radicraft/)** in any modern browser (recommended on macOS, as there is no native `.dmg` build yet). It works offline as a PWA and keeps your drawings locally.

### iOS & iPadOS (iPhone, iPad & Apple Pencil)
Radicraft runs as a full-screen standalone app on iPhone and iPad, with touch input, Apple Pencil drawing, and two-finger pinch-to-zoom:
1. Open **[https://lboujon.github.io/Radicraft/](https://lboujon.github.io/Radicraft/)** in **Safari**.
2. Tap **Share** -> **Add to Home Screen**.
3. Launch **Radicraft** directly from your Home Screen.

### Linux (native desktop app)
Download the `.AppImage` or `.deb` package from [**Releases**](https://github.com/LBoujon/Radicraft/releases), or install from source (requires **Node.js >= 18** and `npm`):

```bash
git clone https://github.com/LBoujon/Radicraft.git
cd Radicraft
./install-linux.sh
```

This builds Radicraft, installs the `radicraft` terminal command, and adds a desktop launcher with an icon to your applications menu.

### Windows (`.exe` installer or portable)
**Option A — Prebuilt `.exe` (recommended):**
1. Go to [**Releases**](https://github.com/LBoujon/Radicraft/releases).
2. Download **`Radicraft Setup x.x.x.exe`** (standard installer with Start Menu and Desktop shortcuts) or the **portable `.exe`**.
3. Run the installer and open **Radicraft**.

**Option B — Build locally from source (PowerShell):**
```powershell
git clone https://github.com/LBoujon/Radicraft.git
cd Radicraft
npm install
npm run desktop:build:win
```
The generated `.exe` files will appear in the `release/` folder.

---

## Citing Radicraft

If you use Radicraft in a paper, thesis, or teaching material, you can cite it using the [`CITATION.cff`](./CITATION.cff) file in this repository (via GitHub's *"Cite this repository"* button).

## License

Released under the **MIT License**. See [`LICENSE`](./LICENSE) for details.
