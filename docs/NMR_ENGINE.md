# Radicraft NMR Prediction & Simulation Engine

This document describes how Radicraft's built-in ¹H and ¹³C NMR simulator works: its methodology, physical approximations, data sources, and known limitations. The guiding principle is transparency. Every chemical shift, splitting pattern, intensity, and exported spectrum can be traced back to a documented empirical rule, a curated literature reference, or an online lookup that the user explicitly requested.

---

## At a Glance

**Where the numbers come from.** The local engine does not guess. Shifts are taken from experimental CDCl₃ reference data compiled from standard tables (Pretsch, Silverstein, Gottlieb) or computed with published additive schemes (Grant–Paul, Pascual–Meier–Simon, Shoolery-style increments). Solvent residual peaks follow Gottlieb *et al.* (*J. Org. Chem.* **1997**). Full citations are in [§9](#9-references), and the behavior is pinned down by a regression suite ([§8](#8-verification--test-suite)).

**What each layer does.** For every nucleus, the engine tries the most specific source first and only falls back to more general rules when needed:

| Step | Layer | What it does | Section |
| :---: | :--- | :--- | :---: |
| 1 | Molecular graph | Hydrogen counts, hybridization, aromaticity, and topological symmetry (equivalent nuclei → one signal) | [§2](#2-molecular-graph--topological-equivalence) |
| 2 | HOSE codes | Matches the atom's environment (sphere 4 → 3 → 2) against curated experimental shifts | [§3.1](#31-hierarchical-hose-code-reference-matching) |
| 3 | Heterocycle tables | Experimental base shifts for common heteroaromatics and fused aromatics, plus substituent increments | [§3.2](#32-heterocycles--fused-aromatics) |
| 4 | Additive rules | ¹H and ¹³C increment schemes for everything else | [§3.3–3.4](#3-chemical-shift-delta-prediction) |
| 5 | Solvent correction | Offsets from CDCl₃ to the selected deuterated solvent | [§3.5](#35-deuterated-solvent-offsets--residual-peaks) |
| 6 | Couplings | First-order *J* trees, diastereotopic `CH₂` (AB/ABX), optional AB roofing | [§4](#4-spinspin-coupling-j--multiplicity) |
| 7 | Lineshape | Area-normalized Lorentzians, analytical integrals, ¹³C NOE/$T_1$ scaling, DEPT editing | [§5](#5-spectral-lineshape-realism--dept-editing) |

**When to cross-check.** The local engine is an empirical estimator, not a quantum-chemical method. Use **Online (`nmrdb.org`)** for complex or densely functionalized scaffolds, and **GIAO DFT** (Gaussian 16 / ORCA 5/6) for stereochemical assignments, rigid ring systems, strongly coupled spin systems, or unusual heterocycles. See [§7](#7-known-limitations--when-to-cross-check) for the full list of what the engine does *not* model.

---

## 1. Architecture & Privacy Model

Radicraft uses a **privacy-first hybrid architecture** ([`src/chemistry/nmrPredictor.ts`](../src/chemistry/nmrPredictor.ts)). The local engine is always the default; the online service is strictly opt-in.

| Mode | Default? | Network activity | Engine |
| :--- | :---: | :--- | :--- |
| **Local (Offline)** | **Yes** | **None (0 requests)** | Pure-TypeScript empirical engine (HOSE + additive rules + heterocycle tables) |
| **Online (`nmrdb.org`)** | Opt-in | `POST` V2000 molfile to Zakodium API | Zakodium / [`nmrdb.org`](https://www.nmrdb.org/) HOSE/ML predictor |

- **Offline by default.** Opening the NMR simulator never sends molecular structures over the network.
- **Airplane / offline mode.** When Radicraft's offline mode is on, the online engine toggle is locked and `fetch` is never called.
- **Caching & fallback.** If the user selects **Online (`nmrdb`)**, responses are cached in memory per `(nucleus, molfile)` for the session. Requests time out after 9 s; if the remote service is unreachable, Radicraft falls back to the local engine and shows a visible notice.
- **Atom mapping for online ¹H responses.** Zakodium appends explicit hydrogen atoms after the submitted heavy atoms (`0..N-1`). Radicraft parses the returned V2000 bond table (`mapResponseAtomsToHeavyIndices`) so each proton signal maps back to its parent heavy atom on the 2D canvas.

The rest of this document describes the **local** engine.

---

## 2. Molecular Graph & Topological Equivalence

Before any shift is predicted, Radicraft converts the 2D drawing (with superatoms expanded) into an internal molecular graph (`buildMolGraph`). This step determines which nuclei exist and which of them are equivalent:

1. **Valence & hydrogen count.** Implicit hydrogens are computed from standard neutral valences, adjusted for formal charges and radicals, and combined with any explicitly drawn hydrogens. Generic or placeholder symbols (e.g., `R`, `Ar`, `X`) are skipped and reported as a warning.
2. **Hybridization & aromaticity.** `sp`, `sp²`, and `sp³` hybridization is inferred from bond orders; aromatic rings and ring sizes (3- to 8-membered) are flagged.
3. **Topological symmetry partitioning (`computeSymmetryClasses`).** An iterative Weisfeiler–Lehman-style neighborhood refinement over element, hybridization, aromaticity, hydrogen count, formal charge, and bond orders partitions atoms into chemically equivalent sets. Equivalent positions are merged into a single signal with a summed atom count (`nbAtoms`).

---

## 3. Chemical Shift ($\delta$) Prediction

With the graph in place, the local engine assigns a shift to each non-generic nucleus. It follows a strict priority order: specific experimental reference environments always win over broad additive generalizations.

### 3.1 Hierarchical HOSE Code Reference Matching

The first layer, defined in [`src/chemistry/nmrHoseDb.ts`](../src/chemistry/nmrHoseDb.ts), computes simplified canonical **HOSE** (Hierarchically Ordered Spherical Description of Environment) strings up to **sphere 4** around each heavy atom:

- Each atom token encodes element, hybridization/aromaticity (`a`, `2`, `1`, `3`), and attached hydrogen count (`H0..H3`).
- Bond descriptors encode aromatic (`*`), triple (`%`), double (`=`), and single (`-`) bonds.
- Lookup tries the **deepest sphere first (4 → 3 → 2)** against curated experimental CDCl₃ (298 K) dictionaries (`HOSE_DB_1H`, `HOSE_DB_13C`) compiled from standard organic NMR tables (Pretsch, Silverstein, Gottlieb).
- **Guard against over-generalization.** Sphere-1 entries are used *only* when the whole heavy-atom environment ends at sphere 1 (e.g., ethanol `CH₂OH`, `CHCl₃`, `CH₃Cl`). Partial fragments inside larger molecules therefore never override the full additive rules.
- The UI reports the number of HOSE matches (`hoseHits`), so you can see how much of a prediction rests on direct reference data.

### 3.2 Heterocycles & Fused Aromatics

If no HOSE match applies and the atom belongs to a heteroaromatic or fused aromatic system, Radicraft uses experimental CDCl₃ base shifts (`lookupHeteroOrFusedBase`). Positions are located by exact shortest ring-graph distances (`ringGraphDistance`), and substituent increments are then added for any exocyclic groups. Covered systems:

- **6-membered heteroaromatics:** pyridine, pyrimidine.
- **5-membered heteroaromatics:** furan, thiophene, pyrrole, imidazole.
- **Fused 6+6 systems:** naphthalene, quinoline.
- **Fused 6+5 systems:** indole, benzofuran, benzothiophene.

### 3.3 ¹H Empirical Increment Rules

When neither a HOSE match nor a heterocycle table applies, the engine falls back to classical additive schemes:

- **Aromatic protons.** Benzene base ($\delta = 7.26\text{ ppm}$) plus *ortho*, *meta*, and *para* substituent increments (`aromaticSubIncrements`) for common donor and acceptor groups (`-OH`, `-OR`, `-NH₂`, `-NR₂`, `-NHCOR`, `-CH₃`/alkyl, `-CHO`, `-COR`, `-COOR`, `-COOH`, `-CN`, `-NO₂`, `-F`, `-Cl`, `-Br`, `-I`, `-CF₃`, etc.).
- **Alkenes (Pascual–Meier–Simon rule).** Base $\delta = 5.25\text{ ppm}$ plus geminal, *cis*, and *trans* substituent increments (`alkeneSubIncrementsH`). *Cis*/*trans* geometry is read from the 2D coordinates (`detectAlkeneTrans`). Monosubstituted terminal `=CH₂` groups (e.g., styrene, methyl acrylate) give two chemically distinct ¹H `dd` signals (`H_trans` and `H_cis`).
- **Aliphatic protons (`CH₃`, `CH₂`, `CH`).** Shoolery-style base values plus additive $\alpha$-substituent increments (`shooleryIncrementH`), attenuated for multiply substituted carbons.
- **Aldehydes & alkynes.** Dedicated rules for formyl protons (`CHO`, `ArCHO`, `HCON`, `HCOO`) and terminal alkynes (`≡CH`).
- **Exchangeable protons (`OH`, `NH`, `COOH`, `SH`).** Optional and **disabled by default**, matching the `nmrdb.org` convention; they can be switched on in the modal.

### 3.4 ¹³C Empirical Increment Rules

The ¹³C fallback follows the same logic, with schemes adapted to carbon:

- **Aliphatic carbons (Grant–Paul / Pretsch framework).** The engine computes exact **BFS topological distance layers** ($\alpha$, $\beta$, $\gamma$, $\delta$), which avoids double-counting paths in strained rings, heterocycles, and branched or aromatic chains. Carbon-skeleton Grant–Paul terms are combined with heteroatom $\alpha$/$\beta$/$\gamma$ increments (`O`, `N`, `F`, `Cl`, `Br`, `I`, `S`, ester `O`, amide `N`, nitro `N`, carbonyl, nitrile, aryl, alkenyl, alkynyl).
- **Aromatic carbons.** Benzene base ($\delta = 128.4\text{ ppm}$) plus *ipso*, *ortho*, *meta*, and *para* increments.
- **Carbonyls & nitriles.** Dedicated classifiers for ketones (aliphatic, cyclic, conjugated/aryl), aldehydes, esters, carboxylic acids, amides/formamides (e.g., DMF), and nitriles.
- **Alkenes & alkynes.** Polarized alkene increments (e.g., acrylonitrile, vinyl acetate, styrene) and terminal/internal alkyne shifts (including aryl alkynes).

### 3.5 Deuterated Solvent Offsets & Residual Peaks

All of the base shifts above are referenced to **CDCl₃**. For other solvents, Radicraft applies empirical chemical-shift offsets (`NMR_SOLVENTS` in `src/chemistry/nmrHoseDb.ts`). Residual solvent markers follow **Gottlieb, Kotlyar & Nudelman** (*J. Org. Chem.* **1997**, *62*, 7512):

| Solvent | Residual ¹H (ppm) | Residual ¹³C (ppm) |
| :--- | :---: | :---: |
| CDCl₃ | 7.26 | 77.16 |
| DMSO-*d*₆ | 2.50 | 39.52 |
| D₂O | 4.79 | — |
| CD₃OD (MeOD) | 3.31 | 49.00 |
| Acetone-*d*₆ | 2.05 | 29.84 |

---

## 4. Spin–Spin Coupling ($J$) & Multiplicity

Once every signal has a shift, the engine builds its multiplet. Couplings are assigned from topology and 2D geometry, not from 3D dihedral angles (see [§7](#7-known-limitations--when-to-cross-check)).

- **Vicinal & long-range couplings:**
  - *Aliphatic ³J:* typical freely rotating values (~7.0–7.2 Hz), grouped by distinct coupling environment; identical or near-identical ³J values can be merged.
  - *Alkene ³J and ²J:* inferred from the 2D drawing — *trans* (~15.2 Hz), *cis* (~10.2 Hz), indeterminate (~12.8 Hz), and terminal `=CH₂` (*trans* 17.3 Hz, *cis* 10.5 Hz, geminal ²J 1.5 Hz).
  - *Aromatic couplings:* *ortho* ³J (~7.7–8.0 Hz), *meta* ⁴J (~1.4 Hz), and *para* ⁵J (~0.5 Hz). Magnetically equivalent ring positions are skipped, so benzene gives a 6H singlet and *p*-xylene a 4H aromatic singlet.
- **Diastereotopic `CH₂` detection (AB / ABX).** `isStereogenicCenter` identifies tetrahedral carbons bearing four topologically distinct substituents. Adjacent `CH₂` groups are then split into two chemically non-equivalent ¹H signals (`Ha`, `Hb`), each with a geminal ²J and reciprocal vicinal ³J couplings to their neighbors.
- **First-order (*n*+1) toggle.** **First-order only** collapses diastereotopic `CH₂` pairs, unifies near-equal ³J couplings, and turns off AB roofing. This is useful for textbook exercises or for side-by-side comparison with simplified predictions.
- **Multiplet expansion.** Each signal is expanded recursively into Pascal-triangle sub-peaks (`expandSignalToSubPeaks` in [`src/chemistry/nmrSimulator.ts`](../src/chemistry/nmrSimulator.ts)) at $\Delta\delta = J / \nu_0$, with a cap of 256 sub-peaks per signal. Unresolved multiplets (`m`) without explicit `js` are drawn as a 7-line symmetric envelope rather than an artificial singlet spike.

---

## 5. Spectral Lineshape, Realism & DEPT Editing

The final step turns the list of sub-peaks into a continuous spectrum. All rendering happens in [`src/chemistry/nmrSimulator.ts`](../src/chemistry/nmrSimulator.ts).

### 5.1 Area-Normalized Lorentzian & Adaptive Grid

Each sub-peak $k$ at chemical shift $p_k$, with weight $w_k$ and half-width at half-maximum $\gamma_k = \text{FWHM}_k / (2\nu_0)$, contributes an area-normalized Lorentzian:

$$I(\delta) = \sum_k w_k \cdot \frac{\gamma_k}{\pi \left[(\delta - p_k)^2 + \gamma_k^2\right]}$$

At 100 MHz, a 1 Hz peak in a 220 ppm ¹³C window is only ~0.01 ppm wide, so a uniform x-axis grid would clip peak maxima. Radicraft instead builds an **adaptive ppm grid** (`buildAdaptivePpmGrid`): a 650-point baseline mesh plus 23 densely spaced samples around every sub-peak core and shoulder ($\pm 0.14\gamma$ through $\pm 24\gamma$). Peak heights are preserved exactly while SVG paths stay compact.

### 5.2 Exchangeable Peak Broadening

Exchangeable protons (`OH`, `NH`, `COOH`, `SH`, or `br s`) use an effective linewidth of $\max(4.5 \times \text{FWHM},\; 6.0\text{ Hz})$; `br d`/`br m` use $\max(2.2 \times \text{FWHM},\; 2.8\text{ Hz})$. Because the Lorentzian is area-normalized, broadened peaks come out shorter and wider while keeping their true integral.

### 5.3 Second-Order AB Roofing

When enabled (the default in ¹H), `applyRoofingToSignal` finds the closest coupled partner with a matching $J$. Path length must match strictly, so geminal ²J and vicinal ³J are never cross-paired. It then applies a mild linear intensity tilt toward the partner, proportional to $J / (2\Delta\nu)$ (clamped at 0.38 and damped for $\ge 8$-line multiplets), and renormalizes the weights so the total integrated area is strictly conserved.

### 5.4 Exact Analytical ¹H Integration

Integrals are not obtained by numerically summing a discretized curve. Radicraft evaluates the exact analytical antiderivative of the Lorentzian from $\delta$ to $+\infty$:

$$F(\delta) = \frac{1}{N_{\text{total}}} \sum_k w_k \left[\frac{1}{2} - \frac{1}{\pi}\arctan\!\left(\frac{\delta - p_k}{\gamma_k}\right)\right]$$

### 5.5 ¹³C{¹H} NOE / $T_1$ Peak Attenuation & DEPT-135 / DEPT-90

- **NOE / $T_1$ visual scaling (on by default in ¹³C{¹H}).** In routine proton-decoupled ¹³C spectra, quaternary carbons appear noticeably shorter: they receive no NOE from attached protons and relax more slowly (longer $T_1$). Radicraft mimics this with approximate visual height factors (`computeC13IntensityFactor`):
  - Quaternary `C=O` / `C≡N`: `0.24`
  - Other quaternary `C`: `0.32`
  - `CH`: `0.90`
  - `CH₂`: `1.00`
  - `CH₃`: `0.92`

  These factors affect *only* the visual trace (never `nbAtoms`). They also apply to online `nmrdb.org` spectra via `buildC13IntensityFactors`.
- **DEPT phase editing.** Based on attached-proton counts (`buildC13HCounts`, available for both offline and online predictions):
  - **DEPT-135:** `CH` and `CH₃` positive (`+1`), `CH₂` inverted (`-1`), quaternary `C` suppressed (`0`).
  - **DEPT-90:** `CH` positive (`+1`); `CH₃`, `CH₂`, and quaternary `C` suppressed (`0`).

---

## 6. Publication Figures, Data Export & Experimental Overlay

A simulated spectrum is most useful when it can go straight into a manuscript, SI, or a comparison with measured data.

- **Publication Figure Studio** ([`src/chemistry/nmrFigureExport.ts`](../src/chemistry/nmrFigureExport.ts)). Six presets (**ACS B/W**, **MestReNova**, **TopSpin**, **Nature / RSC**, **Editorial**, **Slide Dark**); stacked ¹³C + DEPT-135 / DEPT-90 multi-panel figures; movable zoom insets; an embedded 2D structure with automatic atom assignment letters (`a, b, c…`); collision-avoiding horizontal or vertical peak labels; and ACS-style footers.
- **Export formats** ([`src/chemistry/nmrFigureFormats.ts`](../src/chemistry/nmrFigureFormats.ts), [`src/chemistry/nmrSimulator.ts`](../src/chemistry/nmrSimulator.ts)):
  - **Vector & raster figures:** SVG, high-DPI PNG (2×–6×), PDF 1.4, and uncompressed RGB TIFF with physical DPI metadata tags.
  - **Spectral interchange:** **JCAMP-DX 5.00** (`.jdx`) export, plus `.jdx` import (`parseJcampDx`) to overlay an experimental spectrum directly on the simulated trace.
  - **Manuscript text & tables:** ACS-formatted chemical shift paragraphs (including DEPT phase signs), RFC-4180 CSV, and LaTeX `booktabs` tables.

---

## 7. Known Limitations & When to Cross-Check

The local engine is a **fast empirical estimator** built for everyday organic chemistry, teaching, and quick structural sanity checks. It deliberately does **not** perform quantum-mechanical calculations or full spin-Hamiltonian diagonalization. In particular, it does not model:

1. **3D conformational & Karplus dihedral effects.** Vicinal ³J couplings in rigid rings (axial vs. equatorial) or hindered rotamers are not computed from 3D dihedral angles.
2. **Through-space 3D anisotropy.** Long-range ring-current shielding/deshielding in macrocycles, cyclophanes, or folded biopolymers.
3. **Strong second-order spin systems.** Strongly coupled ABX/AA'BB'/ABCD spin systems are approximated by first-order trees plus mild AB roofing, not by full quantum spin-matrix diagonalization.
4. **Dynamic & medium effects.** Temperature dependence, concentration/aggregation, pH/protonation equilibria, hydrogen-bonding networks, and tautomerism.
5. **Other nuclei & exotic bonding.** Only ¹H and ¹³C are currently supported. Heteronuclear splittings (e.g., ¹⁹F–¹H, ³¹P–¹H, ¹⁹F–¹³C), organometallic complexes, and paramagnetic species are not parameterized.

**Recommended workflow for research-grade assignments:**

- Use the **Local (Offline)** engine for instant, private estimates while you draw.
- Switch to **Online (`nmrdb.org`)** for complex or densely functionalized organic scaffolds, where a large experimental HOSE database improves accuracy.
- For stereochemical elucidation (e.g., DP4+, rigid diastereomers, unusual heterocycles), export a Gaussian 16 or ORCA 5/6 **GIAO NMR** input from Radicraft's computational chemistry builder and analyze the output with [Eigenblick](https://github.com/LBoujon/eigenblick).

---

## 8. Verification & Test Suite

The engine's behavior is locked in by an automated regression suite, [`tests/nmrSimulator.test.ts`](../tests/nmrSimulator.test.ts): 39 test cases across 7 suites (run with `npm test`). It covers:

- Zakodium / `nmrdb.org` response parsing and explicit-H-to-heavy-atom mapping.
- Curated HOSE code generation and reference matching.
- Classic organic benchmarks (ethanol, ethyl acetate, toluene, *p*-xylene, cyclohexane, *n*-butane, butan-2-one, DMF, 1-phenoxypropan-2-ol, polarized alkenes, terminal/internal alkynes, aldehydes, heterocycles, fused aromatics).
- Diastereotopic `CH₂` AB/ABX splitting and first-order mode toggling.
- Deuterated solvent offsets, Lorentzian peak-height preservation across 220 ppm, analytical integrals, AB roofing area conservation, NOE/$T_1$ attenuation, and DEPT-135/90 phase editing.
- Publication SVG layout, collision avoidance, PDF/TIFF/JCAMP-DX encoding & `.jdx` parsing, ACS formatting, CSV, and LaTeX `booktabs` exports.

---

## 9. References

1. **Bremser, W.** *HOSE — A Novel Substructure Code*, Anal. Chim. Acta **1978**, *103*, 355–365.
2. **Grant, D. M.; Paul, E. G.** *Carbon-13 Magnetic Resonance. II. Chemical Shift Data for the Alkanes*, J. Am. Chem. Soc. **1964**, *86*, 2984–2990.
3. **Pascual, C.; Meier, J.; Simon, W.** *Regel zur Abschätzung der chemischen Verschiebung von Protonen an einer Doppelbindung*, Helv. Chim. Acta **1966**, *49*, 164–168.
4. **Gottlieb, H. E.; Kotlyar, V.; Nudelman, A.** *NMR Chemical Shifts of Common Laboratory Solvents as Trace Impurities*, J. Org. Chem. **1997**, *62*, 7512–7515.
5. **Pretsch, E.; Bühlmann, P.; Badertscher, M.** *Structure Determination of Organic Compounds: Tables of Spectral Data*, 5th ed.; Springer: Berlin, 2020.
6. **Silverstein, R. M.; Webster, F. X.; Kiemle, D. J.; Bryce, D. L.** *Spectrometric Identification of Organic Compounds*, 8th ed.; Wiley: Hoboken, NJ, 2014.
7. **McDonald, R. S.; Wilks, P. A.** *JCAMP-DX: A Standard Form for Exchange of Infrared Spectra in Computer Readable Form*, Appl. Spectrosc. **1988**, *42*, 151–162 (and IUPAC NMR extensions).
8. **Banfi, D.; Patiny, L.** *www.nmrdb.org: Resurrecting and Processing NMR Spectra On-line*, Chimia **2008**, *62*, 280–281 (Zakodium NMR prediction service).
