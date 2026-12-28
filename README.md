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
  <a href="./README.es.md">Leer en Español</a> · <a href="https://lboujon.github.io/Radicraft/">Open Web App</a>
</p>

**Radicraft** is a 2D chemical editor and computational chemistry workspace that runs 100% locally in your browser or as a native app on Linux and Windows. No accounts, no subscriptions, no cloud lock-in.

<p align="center">
  <img src="./assets/radicraft-demo-v3.gif" alt="Animated demo of building 2-amino-4-fluorophenol in Radicraft using keyboard shortcuts (A, 1, O, N, F) with a visible pointer and live formula, exact mass, MS adducts, SMILES, and elemental analysis" width="100%" />
</p>

| Koenigs-Knorr glycosylation in dark mode | Gaussian 16 / ORCA input builder |
| :---: | :---: |
| <img src="./assets/koenigs-knorr-dark-v2.png" alt="Radicraft workspace showing a Koenigs-Knorr glycosylation scheme in dark mode with live molecular properties, MS adducts, IUPAC name, and InChIKey" width="100%" /> | <img src="./assets/gaussian-orca-builder.png" alt="Gaussian 16 and ORCA 5/6 input builder in Radicraft" width="100%" /> |

| Smart molecular import from PubChem | Mizoroki-Heck catalytic cycle |
| :---: | :---: |
| <img src="./assets/smart-import-light.png" alt="Smart import modal with live PubChem autocomplete in light mode" width="100%" /> | <img src="./assets/mizoroki-heck-cycle.jpg" alt="Mizoroki-Heck catalytic cycle in Radicraft with circular arc arrows, entry/exit arrows, curved electron-pushing arrows, and hexagonal grid" width="100%" /> |

---

## Why Radicraft?

Most chemical editors have expensive licenses, crowded toolbars that look dated and no link to computational chemistry.

Radicraft is open source and lightweight, with a modern and intuitive interface. The screen stays uncluttered, and the tools you need for computational work are built in, so you can go from a 2D sketch to input files, output analysis and publication figures in one place.

---

## What you can do with it

### Drawing figures for publication

Radicraft includes presets for ACS, RSC and Wiley, so your structures can follow the journal's style from the start. You can add LaTeX (`\ce{}`) annotations and draw atomic or molecular orbitals.

You don't have to draw everything from scratch. There are 182 built-in templates, from the 20 L-amino acids to ligands, fullerenes and macromolecules, and you can save your own scaffolds too.

When the figure is ready, preview it and export it to SVG, PDF, 600 DPI PNG, CDXML or SMILES.

### Importing and tracing

Press `Ctrl+K` to find a compound by name, CAS number, SMILES or InChI. You can also drop MOL, SDF, PDB, CIF, XYZ or CDXML files into your workspace.

Need to redraw a blurry scheme from an old paper, or a photo of a whiteboard? Use `Trace` to place the image underneath and draw over it. It won't appear in your export.

### Properties and stereochemistry

As you draw, Radicraft updates the formula, exact mass, ESI-MS adducts, and *R*/*S* and *E*/*Z* labels locally. You can also look up the IUPAC name and InChIKey via PubChem (on demand, or by enabling automatic lookup in Settings).

You can also mirror a molecule to get its enantiomer, or select two structures to see whether they are identical, isomers or stereoisomers of each other.

### From sketch to calculation

Your 2D drawing can become a Gaussian 16 or ORCA 5/6 input file, with options ranging from DFT to coupled-cluster methods, including dispersion, solvation and TD-DFT. If you want to check the starting geometry, you can inspect the 3D conformers and Z-matrices.

Once the job finishes, drop the output file onto the canvas. You can check energies, look for imaginary frequencies and export IR and UV-Vis spectra as vector graphics.

### Photochemistry and energy profiles

For explaining a mechanism or a photochemical process, you can create editable Jablonski diagrams and reaction energy profiles in `kcal/mol`, `kJ/mol` or `eV`.

### Customization

Set up your own keyboard shortcuts, choose a light or dark theme and pick your accent color. If you need more room to draw, `Q` (or `Ctrl+B`) collapses the left toolbar and `E` toggles the right properties panel. The interface is available in English and Spanish.

### Privacy

Radicraft collects no telemetry and makes no automatic network requests. PubChem lookups are optional, and only happen if you choose to use them. If you want to be sure nothing leaves your computer, turn on offline mode and work 100% offline.

---

## Installation

### Web (no installation)
Open **[https://lboujon.github.io/Radicraft/](https://lboujon.github.io/Radicraft/)** in any modern browser. It works offline as a PWA and keeps your drawings locally.

### iOS & iPadOS (iPhone, iPad & Apple Pencil)
Radicraft runs as a full-screen standalone app on iPhone and iPad with touch, Apple Pencil drawing, and two-finger pinch-to-zoom:
1. Open **[https://lboujon.github.io/Radicraft/](https://lboujon.github.io/Radicraft/)** in **Safari**.
2. Tap **Share** -> **Add to Home Screen**.
3. Launch **Radicraft** directly from your Home Screen.

### Linux (native desktop app)
Download the `.AppImage` or `.deb` package from [**Releases**](https://github.com/LBoujon/radicraft/releases), or install from source (requires **Node.js >= 18** and `npm`):

```bash
git clone https://github.com/LBoujon/radicraft.git
cd radicraft
./install-linux.sh
```

This builds Radicraft, installs the `radicraft` terminal command, and adds a desktop launcher with icon to your applications menu.

### Windows (`.exe` installer or portable)
**Option A — Prebuilt `.exe` (recommended):**
1. Go to [**Releases**](https://github.com/LBoujon/radicraft/releases).
2. Download **`Radicraft Setup x.x.x.exe`** (standard installer with Start Menu and Desktop shortcuts) or the **portable `.exe`**.
3. Run the installer and open **Radicraft**.

**Option B — Build locally from source (PowerShell):**
```powershell
git clone https://github.com/LBoujon/radicraft.git
cd radicraft
npm install
npm run desktop:build:win
```
The generated `.exe` files will appear inside the `release/` folder.

---

## Citing Radicraft

If you use Radicraft in a paper, thesis, or teaching material, you can cite it using the [`CITATION.cff`](./CITATION.cff) file in this repository (via GitHub's *"Cite this repository"* button).

## License

Released under the **MIT License** — see [`LICENSE`](./LICENSE) for details.
