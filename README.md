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
  <img src="./assets/radicraft-demo.gif" alt="Animated demo of building 5-nitrosalicylic acid in Radicraft with live formula, exact mass, MS adducts, SMILES, and elemental analysis" width="100%" />
</p>

| Koenigs-Knorr glycosylation in dark mode | Gaussian 16 / ORCA input builder |
| :---: | :---: |
| <img src="./assets/koenigs-knorr-dark.png" alt="Radicraft workspace showing a Koenigs-Knorr glycosylation scheme in dark mode with live molecular properties, MS adducts, IUPAC name, and InChIKey" width="100%" /> | <img src="./assets/gaussian-orca-builder.png" alt="Gaussian 16 and ORCA 5/6 input builder in Radicraft" width="100%" /> |

| Smart molecular import from PubChem | Mizoroki-Heck catalytic cycle |
| :---: | :---: |
| <img src="./assets/smart-import-light.png" alt="Smart import modal with live PubChem autocomplete in light mode" width="100%" /> | <img src="./assets/mizoroki-heck-cycle.jpg" alt="Mizoroki-Heck catalytic cycle in Radicraft with circular arc arrows, entry/exit arrows, curved electron-pushing arrows, and hexagonal grid" width="100%" /> |

---

## Why Radicraft?

Most chemical editors have expensive licenses, crowded toolbars that look dated and no link to computational chemistry.

Radicraft is open source and lightweight, with a modern and intuitive interface. The screen stays uncluttered, and the tools you need for computational work are built in, so you can go from a 2D sketch to input files, output analysis and publication figures in one place.

---

## What you can do with it

### Publication-ready 2D drawing
Draw structures using the included ACS, RSC and Wiley presets. You can add LaTeX (`\ce{}`) annotations, atomic or molecular orbitals, and choose from 182 built-in templates — including all 20 L-amino acids, organometallics and ligands, fullerenes/nanocarbon, and macromolecules — or extend the library with your own scaffolds. Export to SVG, PDF, 600 DPI PNG, CDXML or SMILES, with an interactive export preview.

### Smart import and background tracing
Press `Ctrl+K` to import compounds by name, CAS number, SMILES or InChI, with PubChem autocomplete. You can also drop `.mol`, `.sdf`, `.pdb`, `.cif`, `.xyz` and `.cdxml` files into your workspace. To redraw a blurry scheme from an old paper or a whiteboard photo, use `Trace` to place the image underneath as a semi-transparent guide. The reference image is left out when you export.

### Live properties and stereochemistry
Formula, exact mass, ESI-MS adducts, IUPAC name and CIP (*R*/*S*, *E*/*Z*) labels update as you draw. You can reflect a molecule across a plane to get its enantiomer, or select two structures to check whether they are identical, enantiomers, diastereomers or constitutional isomers.

### From 2D sketch to Gaussian and ORCA
Generate Gaussian 16 (`.com`) and ORCA 5/6 (`.inp`) inputs from your 2D drawing, covering DFT, post-HF and coupled-cluster methods (`HF`, `MP2`/`SCS-MP2`, `B2PLYP`, `CCSD`/`CCSD(T)`/`DLPNO-CCSD(T)`), dispersion, solvation, TD-DFT and per-fragment counterpoise BSSE. You can also inspect the MMFF94 3D conformers and Z-matrices generated in the background.

### Output analysis and vector spectra
When a job finishes, drop the `.log` or `.out` file onto the canvas. You can check SCF and Gibbs energies, find imaginary frequencies and export IR and TD-DFT UV-Vis spectra as vector graphics.

### Photochemistry and energy profiles
Radicraft includes editable Jablonski diagrams and a reaction coordinate generator that supports `kcal/mol`, `kJ/mol` and `eV`.

### Customization
You can customize keyboard shortcuts, switch between light and dark themes (including *Strawberry Pastel*) with your own accent color, and collapse the left toolbar (`Ctrl+B`) to keep the canvas spacious. The interface is available in English and Spanish.

### Privacy
Radicraft collects no telemetry and makes no automatic network requests. Name/IUPAC lookups in PubChem are optional and opt-in. If you want to be sure nothing leaves your computer, turn on airplane (offline) mode and work 100% offline.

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
