# Radicraft NMR Prediction & Simulation Engine

This document describes how Radicraft's built-in ¹H, ¹³C, ¹⁹F, and ³¹P{¹H} NMR simulator works: its methodology, physical approximations, data sources, GIAO DFT import, 2D correlation maps, and known limitations. The guiding principle is transparency. Every chemical shift, splitting pattern, intensity, and exported spectrum can be traced back to a documented empirical rule, a curated literature reference, a user-imported GIAO DFT calculation, or an online lookup that the user explicitly requested.

---

## At a Glance

**Where the numbers come from.** The local engine does not guess. Shifts are taken from experimental CDCl₃ reference data compiled from standard tables (Pretsch, Silverstein, Gottlieb) or computed with published additive schemes (Grant–Paul, Pascual–Meier–Simon, Shoolery-style increments). Solvent residual peaks follow Gottlieb *et al.* (*J. Org. Chem.* **1997**). Full citations are in [§9](#9-references), and the behavior is pinned down by a regression suite ([§8](#8-verification--test-suite)).

**What each layer does.** For every nucleus, the engine tries the most specific source first and only falls back to more general rules when needed:

| Step | Layer | What it does | Section |
| :---: | :--- | :--- | :---: |
| 1 | Molecular graph | Hydrogen counts, hybridization, aromaticity, and topological symmetry (equivalent nuclei → one signal) | [§2](#2-molecular-graph--topological-equivalence) |
| 2 | HOSE codes | Matches the atom's environment (sphere 4 → 3 → 2) against curated experimental shifts | [§3.1](#31-hierarchical-hose-code-reference-matching) |
| 3 | Heterocycle tables | Experimental base shifts for 20+ 5/6-membered and fused heteroaromatics, plus substituent increments | [§3.2](#32-heterocycles--fused-aromatics) |
| 4 | Additive rules | ¹H and ¹³C increment schemes (including sulfones, carbamates, ureas, lactones/lactams, boronates) | [§3.3–3.4](#3-chemical-shift-delta-prediction) |
| 5 | Solvent & D₂O pH | Offsets from CDCl₃ plus D₂O acidic (DCl) / basic (NaOD) protonation shifts | [§3.5](#35-deuterated-solvent-offsets--residual-peaks) |
| 6 | 3D Karplus & stereo | MMFF94 conformer geometry: Haasnoot–Altona ³J, 6-ring axial/equatorial, ¹³C γ-*gauche*, 3D *r*⁻⁶ NOESY | [§4](#4-spinspin-coupling-j--multiplicity) |
| 7 | Confidence & protocol | Per-signal `high`/`medium`/`low` confidence and step-by-step calculation breakdown | [§3.6](#36-peak-confidence--transparent-calculation-protocol) |
| 8 | Lineshape & 2nd-order | Exact quantum spin diagonalizer (`n = 2–4`), AB roofing fallback, Lorentzians, integrals, NOE/*T*₁, DEPT, Gottlieb solvent/impurities | [§5](#5-spectral-lineshape-realism--dept-editing) |
| 9 | Heteronuclei, mixtures & metrics | Direct ¹⁹F/³¹P{¹H}, GIAO DFT import + live MAE/RMSE/*R*², crude mixtures, ΔHz caliper, 2D COSY/NOESY/HSQC/HMBC | [§6](#6-direct-heteronuclei-19f--31p-giao-dft-import--2d-nmr) |

**When to cross-check.** The local engine combines empirical shift rules, MMFF94 3D geometry (Haasnoot–Altona Karplus, axial/equatorial shielding, 3D *r*⁻⁶ NOESY), and an exact quantum solver for isolated 2–4 spin subsystems, not an *ab initio* quantum-chemical shielding method. Use **Online (`nmrdb.org`)** for densely functionalized scaffolds, or import **GIAO DFT** shielding outputs directly from Gaussian 16 / ORCA 5/6 for research-grade stereochemical assignments and quantitative MAE/RMSE/*R*² benchmarking. See [§8](#8-known-limitations--when-to-cross-check) for the full list of what the engine does *not* model.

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
- Lookup tries the **deepest sphere first (4 → 3 → 2)** against curated experimental CDCl₃ (298 K) dictionaries (`HOSE_DB_1H`, `HOSE_DB_13C`) compiled from standard organic NMR tables (Pretsch, Silverstein, Gottlieb), covering common functional motifs including aryl acetates (`ArOCOCH₃`), anilides (`ArNHCOCH₃`), methyl benzoates, ethoxyarenes, methyl sulfones/mesylates, *tert*-butyl/Boc, isopropyl arenes, and `ArCF₃`.
- **Guard against over-generalization.** Sphere-1 entries are used *only* when the whole heavy-atom environment ends at sphere 1 (e.g., ethanol `CH₂OH`, `CHCl₃`, `CH₃Cl`). Partial fragments inside larger molecules therefore never override the full additive rules.
- The UI reports the number of HOSE matches (`hoseHits`), so you can see how much of a prediction rests on direct reference data.
- **Inline manual editing.** Users can click any $\delta$ (ppm) or $J$ (Hz) cell in the NMR signal table to refine values interactively (tagged `sourceRule: 'manual'`) and revert all overrides with a single click.

### 3.2 Heterocycles & Fused Aromatics

If no HOSE match applies and the atom belongs to a heteroaromatic or fused aromatic system, Radicraft uses experimental CDCl₃ base shifts (`lookupHeteroOrFusedBase`). Positions are located by exact shortest ring-graph distances (`ringGraphDistance`), and substituent increments are then added for any exocyclic groups. Covered systems:

- **6-membered heteroaromatics:** pyridine, pyrimidine, pyrazine, pyridazine.
- **5-membered heteroaromatics:** furan, thiophene, pyrrole, imidazole, pyrazole, oxazole, isoxazole, thiazole, isothiazole, 1,2,3-triazole, 1,2,4-triazole.
- **Fused 6+6 systems:** naphthalene, quinoline, quinoxaline, quinazoline.
- **Fused 6+5 systems:** indole, benzofuran, benzothiophene, benzimidazole, benzoxazole, benzothiazole.

### 3.3 ¹H Empirical Increment Rules

When neither a HOSE match nor a heterocycle table applies, the engine falls back to classical additive schemes:

- **Aromatic protons & Kekulé fused-ring perception.** A multi-pass Hückel fixpoint perceives fused 5- and 6-membered aromatic rings (naphthalene, quinoline, indole, benzofuran, etc.) identically regardless of Kekulé resonance form, while excluding rings with exocyclic `=O`/`=S` bonds. Monocyclic aromatics use benzene base ($\delta = 7.26\text{ ppm}$) plus *ortho*, *meta*, and *para* substituent increments (`aromaticSubIncrements`) for common donor and acceptor groups (`-OH`, `-OR`, `-NH₂`, `-NR₂`, `-NHCOR`, `-CH₃`/alkyl, `-CHO`, `-COR`, `-COOR`, `-COOH`, `-CN`, `-NO₂`, `-SO₂R`/`-SO₂NR₂`, `-S(=O)R`, `-B(OR)₂`, `-F`, `-Cl`, `-Br`, `-I`, `-CF₃`, etc.).
- **Alkenes (Pascual–Meier–Simon rule).** Base $\delta = 5.25\text{ ppm}$ plus geminal, *cis*, and *trans* substituent increments (`alkeneSubIncrementsH`). *Cis*/*trans* geometry is read from the 2D coordinates (`detectAlkeneTrans`). Monosubstituted terminal `=CH₂` groups (e.g., styrene, methyl acrylate) give two chemically distinct ¹H `dd` signals (`H_trans` and `H_cis`).
- **Aliphatic protons (`CH₃`, `CH₂`, `CH`).** Shoolery-style base values plus additive $\alpha$-substituent increments (`shooleryIncrementH`, including heteroaromatic `N-R`, imide/acylurea `N-R`, aniline `Ar-NR`, sulfones/sulfonamides, sulfoxides, and boronates), attenuated for multiply substituted carbons. When 3D Karplus geometry is enabled on 6-membered `sp³` rings, axial C–H protons receive an additional $-0.25\text{ ppm}$ upfield shielding and equatorial C–H protons $+0.25\text{ ppm}$ downfield deshielding relative to the ring-plane Newell normal.
- **Aldehydes & alkynes.** Dedicated rules for formyl protons (`CHO`, `ArCHO`, `HCON`, `HCOO`) and terminal alkynes (`≡CH`).
- **Exchangeable protons (`OH`, `NH`, `COOH`, `SH`).** Optional and **disabled by default**, matching the `nmrdb.org` convention; they can be switched on in the modal.

### 3.4 ¹³C Empirical Increment Rules

The ¹³C fallback follows the same logic, with schemes adapted to carbon:

- **Aliphatic carbons (Grant–Paul / Lindeman–Adams / Pretsch framework).** The engine computes exact **BFS topological distance layers** ($\alpha$, $\beta$, $\gamma$, $\delta$), avoiding double-counting in rings and branched chains. Carbon-skeleton Grant–Paul terms include full steric branching corrections ($3^\circ(4^\circ) = -15.0\text{ ppm}$ and quaternary $\alpha$-to-carbonyl crowding), **heavy-atom relativistic spin-orbit (HALA)** pairwise shielding on geminal polyhalomethanes (`Cl`/`Br`/`I`, with extended floor down to $-310\text{ ppm}$ for iodomethanes), **gem-dioxygen (`O–C–O`)** acetal/hemiacetal/anomeric non-additivity attenuation (`-7.5 ppm` acyclic/5-ring, `-18.5 ppm` 6-ring pyranose), and epoxide β-O attenuation alongside standard heteroatom $\alpha$/$\beta$/$\gamma$ increments. Six-membered ring heteroatom offsets apply strictly to endocyclic ring `O`/`N` (THP, piperidine, pyranoses), preserving the carbocyclic cyclohexane shift for exocyclic `-OH`/`-NH₂`.
- **Cyclic 3D axial & γ-*gauche* steric shielding.** From 3D MMFF94 conformers on 6-membered chairs, axial substituents (equatorial C–H normal) receive 1,3-diaxial upfield shielding ($-4.8\text{ ppm}$), and exocyclic ring substituents in γ-*gauche* orientation (torsion $\le 82^\circ$, distance $\le 3.35\text{ Å}$) add $-2.6\text{ ppm}$ per contact (capped at $-6.5\text{ ppm}$), with a 2D *cis*-1,2 wedged/hashed fallback ($-3.2\text{ ppm}$).
- **Aromatic carbons.** Benzene base ($\delta = 128.4\text{ ppm}$) plus *ipso*, *ortho*, *meta*, and *para* increments (including sulfonyl, sulfinyl, and boronic acid/ester motifs).
- **Carbonyls, quinones, lactones/lactams, carbamates, ureas & nitriles.** Dedicated classifiers for ketones (aliphatic, cyclic, conjugated/aryl), 1,4- and 1,2-quinones (`187.2`/`180.0 ppm`, including fused naphthoquinones), aldehydes, esters, β/γ/δ-lactones (`168.4`, `177.5`/`173.5`, `171.5`/`161.2 ppm`, prioritized over enol esters), carboxylic acids, amides/formamides, β/γ/δ-lactams and cyclic imides (`168.0`, `178.0`/`171.0`, `172.0`/`162.0`/`158.5 ppm`), carbamates (`156.5 ppm`), acyclic vs. conjugated cyclic ureas (`158.0`/`152.0 ppm`), and nitriles. Acyclic non-conjugated carbonyl ¹³C shifts include Stothers/Pretsch α-alkyl branching deshielding (`+2.2–2.5 ppm` per α-carbon branch, capped at `+11.5 ppm`).
- **Alkenes, allenes & alkynes.** Polarized alkene increments (including *Z*-1,2-dicarbonyl/nitrile steric deconjugation `-5.5 ppm` for maleates), cumulated allenes (`=C=` central `212.6 - 3.3n ppm`, terminal `74.8 + 10.2n ppm`, ¹H `4.67 + 0.38n ppm`), ketenes (`194.0 ppm`), quinone `C=C` (`136.5`/`136.0 ppm`, ¹H `6.78`/`6.60 ppm`), and terminal/internal alkyne shifts (including aryl alkynes).

### 3.5 Deuterated Solvent Offsets, Residual Peaks & D₂O pH State

All of the base shifts above are referenced to **CDCl₃**. For other solvents, Radicraft applies empirical chemical-shift offsets (`NMR_SOLVENTS` in `src/chemistry/nmrHoseDb.ts`). Residual solvent markers follow **Gottlieb, Kotlyar & Nudelman** (*J. Org. Chem.* **1997**, *62*, 7512):

| Solvent | Residual ¹H (ppm) | Residual ¹³C (ppm) |
| :--- | :---: | :---: |
| CDCl₃ | 7.26 | 77.16 |
| DMSO-*d*₆ | 2.50 | 39.52 |
| D₂O | 4.79 | — |
| CD₃OD (MeOD) | 3.31 | 49.00 |
| Acetone-*d*₆ | 2.05 | 29.84 |

When **D₂O** is selected in local mode, an optional **pH (D₂O)** selector (`neutral` / `acidic` (DCl/TFA) / `basic` (NaOD)) models ionizable functional groups:

- **Acidic (DCl/TFA):** protonates aliphatic amines ($\alpha$-CH +0.55 ppm ¹H / $-2.0\text{ ppm}$ ¹³C), anilines (*ortho*/*para* +0.60/+0.45 ppm ¹H), and basic `sp²` ring nitrogens such as pyridine/imidazole (+0.45–0.70 ppm ¹H).
- **Basic (NaOD):** deprotonates carboxylic acids to carboxylates ($\alpha$-CH $-0.22\text{ ppm}$ ¹H, `COO⁻` $+4.5\text{ ppm}$ ¹³C) and phenols to phenolates (*ortho*/*para* $-0.38/-0.45\text{ ppm}$ ¹H, `C-O⁻` $+8.5\text{ ppm}$ ¹³C).

### 3.6 Peak Confidence & Transparent Calculation Protocol

Every predicted `NmrSignal` records how its shift was derived via three optional metadata fields (`confidence`, `sourceRule`, and `breakdown`):

- **`sourceRule`**: `'hose'` (empirical HOSE lookup), `'heterocycle'` (experimental heteroaromatic/fused base + increments), `'additive'` (Pretsch / Grant–Paul / Pascual–Meier–Simon / Shoolery / heteronuclear schemes), `'online'` (`nmrdb.org` / Zakodium), `'giao'` (imported Gaussian/ORCA GIAO shielding), or `'manual'` (user-edited shift or coupling).
- **`confidence`**:
  - **`high`**: HOSE sphere 3–4 match, full-molecule HOSE sphere 1–2 match, exact unsubstituted heterocycle/fused-ring base, or `nmrdb.org` online lookup.
  - **`medium`**: Substituted heterocycles or classical additive rules with 1–2 well-parameterized substituents.
  - **`low`**: Crowded systems ($\ge 3$ overlapping substituents), strained 3–4-membered rings, polycyclic bridges, unparameterized heteroatoms, exchangeable protons, or generic fallbacks.
- **`breakdown`**: A human-readable list of calculation steps (e.g., `["Base benceno: 7.26 ppm", "orto -OCH3: -0.43 ppm", "Disolvente DMSO-d6: +0.05 ppm"]` or `["HOSE esfera 4 (referencia CDCl3)"]`). In the NMR modal (`src/components/NmrModal.tsx`), each row shows a discreet confidence badge (`Alta`/`Media`/`Baja` or `High`/`Med`/`Low`) whose hover/click popover displays the full protocol.

---

## 4. Spin–Spin Coupling ($J$) & Multiplicity

Once every signal has a shift, the engine builds its multiplet. When **3D Karplus** is enabled (default for structures with $\le 60$ heavy atoms), rigid `sp³` ring C–C bonds use true 3D dihedral angles from a local MMFF94 conformer; freely rotating acyclic chains use conformational averages.

- **3D Karplus (Haasnoot–de Leeuw–Altona 1980, [`src/chemistry/nmrKarplus3d.ts`](../src/chemistry/nmrKarplus3d.ts)):** Generates a local 3D conformer via OpenChemLib (`ConformerGenerator` + `ForceFieldMMFF94`, cached in memory) and computes electronegativity-corrected vicinal couplings on rigid ring bonds:
  $$^3J_{\text{HH}}(\phi) = P_1 \cos^2\phi + P_2 \cos\phi + P_3 + \sum_i \Delta\chi_i \left[P_4 + P_5 \cos^2(\xi_i \phi + P_6 |\Delta\chi_i|)\right]$$
  with $P_1=13.70, P_2=-0.73, P_3=0, P_4=0.56, P_5=-2.47, P_6=16.9^\circ$ and Huggins $\Delta\chi_i$ values, distinguishing *trans*-diaxial (~11–13 Hz), *gauche* (~3–4 Hz), and orthogonal (~1–2 Hz) ring couplings and logging the dihedral angle directly in the signal breakdown.
- **Homonuclear ¹H–¹H vicinal & long-range couplings:**
  - *Aliphatic ³J:* typical freely rotating values (~7.0–7.2 Hz) on acyclic chains, or 3D Haasnoot–Altona values on rigid rings.
  - *Alkene ³J and ²J:* inferred from the 2D drawing — *trans* (~15.2 Hz), *cis* (~10.2 Hz), indeterminate (~12.8 Hz), and terminal `=CH₂` (*trans* 17.3 Hz, *cis* 10.5 Hz, geminal ²J 1.5 Hz).
  - *Aromatic couplings:* *ortho* ³J (~7.7–8.0 Hz), *meta* ⁴J (~1.4 Hz), and *para* ⁵J (~0.5 Hz). Magnetically equivalent ring positions are skipped, so benzene gives a 6H singlet and *p*-xylene a 4H aromatic singlet.
- **Heteronuclear ¹⁹F and ³¹P couplings (`partnerNucleus: '19F' | '31P'`):** Because ¹⁹F and ³¹P are both spin-1/2 with 100% natural abundance and are **not** decoupled by the ¹H decoupler channel, Radicraft scans BFS topological distances (1–3 bonds) to `F` and `P` neighbors and injects realistic tabulated constants:
  - **On ¹³C{¹H}** (expanded into sub-peaks with full DEPT-135/90 and NOE/*T*₁ compatibility, and reported in ACS/CSV/LaTeX outputs, e.g., `124.3 (q, J = 272.0 Hz)` for `-CF₃`):
    - `¹J(C,F)`: ~272 Hz (`-CF₃`), ~245 Hz (`Ar-F`), ~290 Hz (`=CF-`), ~168–174 Hz (`C(sp³)-F`).
    - `²J(C,F)`: ~32 Hz (`C-CF₃`), ~21 Hz (`Ar ortho-F`), ~20 Hz (aliphatic).
    - `³J(C,F)`: ~3.8 Hz (`Ar-CF₃` *ortho*), ~7.8 Hz (`Ar meta-F`), ~5.5 Hz (aliphatic).
    - `¹J(C,P)`: ~144–178 Hz (phosphonates `P(=O)(OR)₂`), ~18–26 Hz (phosphines `PR₃`).
    - `²J(C,P)` / `³J(C,P)`: ~6.5–13.5 Hz.
  - **On ¹H:**
    - `²J(H,F)` (~47 Hz geminal), `³J(H,F)` (~16–22 Hz aliphatic / ~8.5 Hz *ortho* aromatic), `⁴J(H,F)` (~5.5 Hz *meta* aromatic).
    - `²J(H,P)` (~11–17.5 Hz), `³J(H,P)` (~9–11 Hz).
- **Diastereotopic `CH₂` detection (AB / ABX).** `isStereogenicCenter` identifies tetrahedral carbons bearing four topologically distinct substituents. Adjacent `CH₂` groups are then split into two chemically non-equivalent ¹H signals (`Ha`, `Hb`), each with a geminal ²J and reciprocal vicinal ³J couplings to their neighbors.
- **First-order (*n*+1) toggle.** **First-order only** collapses diastereotopic `CH₂` pairs, unifies near-equal ³J couplings, and disables both exact 2nd-order quantum diagonalization and AB roofing. This is useful for textbook exercises or for side-by-side comparison with simplified predictions.
- **Multiplet expansion.** Each signal (including ¹³C{¹H} nuclei coupled to ¹⁹F or ³¹P) is expanded recursively into Pascal-triangle sub-peaks (`expandSignalToSubPeaks` in [`src/chemistry/nmrSimulator.ts`](../src/chemistry/nmrSimulator.ts)) at $\Delta\delta = J / \nu_0$, with a cap of 256 sub-peaks per signal. Unresolved ¹H multiplets (`m`) without explicit `js` are drawn as a 7-line symmetric envelope rather than an artificial singlet spike.

---

## 5. Spectral Lineshape, Realism & DEPT Editing

The final step turns the list of sub-peaks into a continuous spectrum. All rendering happens in [`src/chemistry/nmrSimulator.ts`](../src/chemistry/nmrSimulator.ts).

### 5.1 Area-Normalized Lorentzian & Adaptive Grid

Each sub-peak $k$ at chemical shift $p_k$, with weight $w_k$ and half-width at half-maximum $\gamma_k = \text{FWHM}_k / (2\nu_0)$, contributes an area-normalized Lorentzian:

$$I(\delta) = \sum_k w_k \cdot \frac{\gamma_k}{\pi \left[(\delta - p_k)^2 + \gamma_k^2\right]}$$

At 100 MHz, a 1 Hz peak in a 220 ppm ¹³C window is only ~0.01 ppm wide, so a uniform x-axis grid would clip peak maxima. Radicraft instead builds an **adaptive ppm grid** (`buildAdaptivePpmGrid`): a 650-point baseline mesh plus 23 densely spaced samples around every sub-peak core and shoulder ($\pm 0.14\gamma$ through $\pm 24\gamma$). Peak heights are preserved exactly while SVG paths stay compact.

### 5.2 Exchangeable Peak Broadening

Exchangeable protons (`OH`, `NH`, `COOH`, `SH`, or `br s`) use an effective linewidth of $\max(4.5 \times \text{FWHM},\; 6.0\text{ Hz})$; `br d`/`br m` use $\max(2.2 \times \text{FWHM},\; 2.8\text{ Hz})$. Because the Lorentzian is area-normalized, broadened peaks come out shorter and wider while keeping their true integral.

### 5.3 Second-Order Quantum Spin Diagonalization (`n = 2–4`) & AB Roofing Fallback

When simulating ¹H spectra with **First-order only** disabled (the default), Radicraft applies a two-tier second-order strategy:

1. **Exact quantum spin diagonalizer ([`src/chemistry/nmrQuantumSpin.ts`](../src/chemistry/nmrQuantumSpin.ts)).** `detectAndSolveQuantumSubsystems` identifies isolated strongly coupled ¹H spin networks with $2 \le n \le 4$ spins (classic **AB**, **ABX**, **ABC**, **A₂B**, and **AA'BB'** systems where at least one coupled pair satisfies $|J / \Delta\nu| > 0.08$). For each subsystem, Radicraft builds the isotropic high-resolution spin Hamiltonian in Hz:

   $$H = \sum_i (-\nu_i I_{iz}) + \sum_{i < j} J_{ij}\,(\mathbf{I}_i \cdot \mathbf{I}_j)$$

   The Hamiltonian is block-diagonalized by total longitudinal magnetization $M_z = \sum_i I_{iz}$ (maximum block size $6\times 6$ for $n=4$) and diagonalized in pure TypeScript with a cyclic Jacobi symmetric eigensolver (`jacobiSymmetricEigen`). All allowed $\Delta M_z = \pm 1$ transition frequencies $|E_r - E_s|$ and exact intensities proportional to $|\langle r | \sum_i I_{ix} | s \rangle|^2$ are computed and strictly normalized so the total integrated area equals $n$.
2. **AB roofing fallback.** For larger spin systems ($n > 4$), non-isolated spin chains, or weakly coupled multiplets ($|J / \Delta\nu| \le 0.08$), `applyRoofingToSignal` finds the closest homonuclear ¹H coupled partner with a matching $J$ (strictly matching path length so geminal ²J and vicinal ³J are never cross-paired), applies a mild linear intensity tilt proportional to $J / (2\Delta\nu)$ (clamped at 0.38 and damped for $\ge 8$-line multiplets), and renormalizes weights to conserve integrated area strictly.

### 5.4 Exact Analytical ¹H Integration

Integrals are not obtained by numerically summing a discretized curve. Radicraft evaluates the exact analytical antiderivative of the Lorentzian from $\delta$ to $+\infty$:

$$F(\delta) = \frac{1}{N_{\text{total}}} \sum_k w_k \left[\frac{1}{2} - \frac{1}{\pi}\arctan\!\left(\frac{\delta - p_k}{\gamma_k}\right)\right]$$

### 5.5 ¹³C{¹H} NOE / *T*₁ Peak Attenuation & DEPT-135 / DEPT-90

- **NOE / *T*₁ visual scaling (on by default in ¹³C{¹H}).** In routine proton-decoupled ¹³C spectra, quaternary carbons appear noticeably shorter: they receive no NOE from attached protons and relax more slowly (longer *T*₁). Radicraft mimics this with approximate visual height factors (`computeC13IntensityFactor`):
  - Quaternary `C=O` / `C≡N`: `0.24`
  - Other quaternary `C`: `0.32`
  - `CH`: `0.90`
  - `CH₂`: `1.00`
  - `CH₃`: `0.92`

  These factors affect *only* the visual trace (never `nbAtoms`). They also apply to online `nmrdb.org` spectra via `buildC13IntensityFactors`.
- **DEPT phase editing.** Based on attached-proton counts (`buildC13HCounts`, available for both offline and online predictions):
  - **DEPT-135:** `CH` and `CH₃` positive (`+1`), `CH₂` inverted (`-1`), quaternary `C` suppressed (`0`).
  - **DEPT-90:** `CH` positive (`+1`); `CH₃`, `CH₂`, and quaternary `C` suppressed (`0`).

### 5.6 Realistic Deuterated Solvent Multiplets & Common Lab Impurities

In addition to single-line residual solvent markers, [`src/chemistry/nmrSolventImpurities.ts`](../src/chemistry/nmrSolventImpurities.ts) optionally overlays realistic spin-1 ($I = 1$) deuterium-coupled residual solvent multiplets and Gottlieb trace lab impurities:

- **Deuterium spin-1 splitting (`spin1Weights`):** e.g., CDCl₃ ¹³C appears as a 1:1:1 triplet at $77.16\text{ ppm}$ ($^1J_{\text{CD}} = 32\text{ Hz}$), DMSO-*d*₆ ¹³C as a 1:3:6:7:6:3:1 septet at $39.52\text{ ppm}$ ($^1J_{\text{CD}} = 21\text{ Hz}$), and DMSO-*d*₆ ¹H as a 1:2:3:2:1 quintet at $2.50\text{ ppm}$ ($^2J_{\text{HD}} = 1.9\text{ Hz}$).
- **Trace impurities (Gottlieb *et al.*, 1997):** toggleable solvent-aware peaks for H₂O, DCM, EtOAc, Acetone, THF, Et₂O, Hexane, Toluene, DMF, and silicone/H-grease rendered as a distinct amber overlay trace.

---

## 6. Direct Heteronuclei (¹⁹F & ³¹P), GIAO DFT Import & 2D NMR

### 6.1 Direct ¹⁹F and ³¹P{¹H} Prediction

[`src/chemistry/nmrHeteroNuclei.ts`](../src/chemistry/nmrHeteroNuclei.ts) extends the offline engine to direct ¹⁹F (referenced to CFCl₃ = 0 ppm, default window $-220\text{ to }20\text{ ppm}$) and proton-decoupled ³¹P{¹H} (referenced to 85% H₃PO₄ = 0 ppm, default window $-50\text{ to }160\text{ ppm}$) spectra:

- **¹⁹F environments:** `Ar-CF₃` (~$-62.8\text{ ppm}$), `CF₃-C=O`, `-OCF₃`, `-CHF₂`, `-CF₂-`, aryl fluorides (`Ar-F`, base $-113.1\text{ ppm}$ with *ortho*/*meta*/*para* increments), vinyl `=CF-`, alkyl `R-F`, `P-F`, `S-F`, and `B-F`, together with `²J(H,F)`, `³J(H,F)`, `³J(F,F)`, and `¹J(F,P)` splittings.
- **³¹P{¹H} environments:** phosphates, phosphonates, phosphinates, phosphine oxides, phosphoramides, thiophosphoryls, phosphonium salts, phosphites, Grim–McFarlane tertiary/secondary/primary phosphines, `PCl₃`, and `PF₆⁻`, with `¹J(P,F)` and `²J(P,P)` couplings preserved under ¹H decoupling.
- Both nuclei integrate seamlessly with Lorentzian simulation, ACS text, CSV, LaTeX tables, JCAMP-DX (`^19F`, `^31P`), and publication SVG/PNG/PDF/TIFF export.

### 6.2 GIAO DFT Import (Gaussian & ORCA) & Quantitative Metrics (`MAE`, `RMSE`, `CMAE`, `R²`)

[`src/chemistry/nmrGiaoParser.ts`](../src/chemistry/nmrGiaoParser.ts) parses isotropic magnetic shielding tensors ($\sigma_{\text{iso}}$) directly from **Gaussian** (`SCF GIAO Magnetic shielding tensor (ppm):`) and **ORCA** (`CHEMICAL SHIELDING SUMMARY (ppm)` and per-nucleus fallback) output files:

- Converts isotropic shieldings via $\delta = \sigma_{\text{ref}} - \sigma_{\text{iso}}$ (or optional linear scaling slope) using editable reference defaults for TMS (¹H/¹³C), CFCl₃ (¹⁹F), and H₃PO₄ (³¹P).
- Supports **Overlay** mode (dashed green DFT trace superposed on the local/online prediction) or **Replace** mode.
- **Quantitative benchmarking ([`src/chemistry/nmrMetrics.ts`](../src/chemistry/nmrMetrics.ts)):** Automatically matches predicted shifts against either a GIAO overlay or a user-pasted experimental peak/ACS list using optimal 1D order-preserving dynamic programming (`computeShiftMetrics`), reporting **MAE**, **RMSE**, linear-scaled **CMAE**, **Max Error**, and **$R^2$** directly in the UI.

### 6.3 2D Correlation Maps (COSY, 3D *r*⁻⁶ NOESY, HSQC, HMBC) & Export

[`src/chemistry/nmr2d.ts`](../src/chemistry/nmr2d.ts) and [`src/components/Nmr2dView.tsx`](../src/components/Nmr2dView.tsx) generate interactive 2D correlation maps:

- **COSY** (³J/⁴J ¹H–¹H), **NOESY** (when **3D Karplus** is active, intensities are computed from true MMFF94 3D inter-proton effective distances $r_{\text{eff}} = \langle r_{\text{HH}}^{-6} \rangle^{-1/6}$ in Å and tagged `3D r⁻⁶`, falling back seamlessly to 2D normalized coordinates), **HSQC** (¹J ¹H–¹³C), and **HMBC** (²J/³J ¹H–¹³C).
- Direct one-click **SVG** (vector) and **PNG** (2× high-DPI) export buttons built into the 2D viewer.

### 6.4 Reaction Crude / Mixture Simulator & Interactive `ΔHz` Caliper

- **Multi-component mixtures ([`src/chemistry/nmrMixture.ts`](../src/chemistry/nmrMixture.ts)):** When the canvas holds two or more disconnected molecules (e.g., starting material + product or internal standard), Radicraft exposes a **Mixture** toggle with per-component molar-% sliders, distinct component color markers in the signal table, scaled integrals/intensities, and remapped atom indices for live structure hovering.
- **MestReNova-style `ΔHz` J-ruler:** Toggle `ΔHz` (or hold `Shift+drag` anywhere on the 1D spectrum) to snap between multiplet lines and read $\Delta\delta$ (ppm) and exact coupling $J = \Delta\delta \cdot \nu_0$ (Hz) directly on the trace.

---

## 7. Publication Figures, Data Export & Experimental Overlay

A simulated spectrum is most useful when it can go straight into a manuscript, SI, or a comparison with measured data.

- **Publication Figure Studio** ([`src/chemistry/nmrFigureExport.ts`](../src/chemistry/nmrFigureExport.ts)). Six presets (**ACS B/W**, **MestReNova**, **TopSpin**, **Nature / RSC**, **Editorial**, **Slide Dark**) plus user-saved custom presets; stacked ¹³C + DEPT-135 / DEPT-90 multi-panel figures; movable zoom insets; an embedded 2D structure with automatic atom assignment letters (`a, b, c…`); collision-avoiding horizontal or vertical peak labels; and ACS-style footers.
- **Export formats** ([`src/chemistry/nmrFigureFormats.ts`](../src/chemistry/nmrFigureFormats.ts), [`src/chemistry/nmrSimulator.ts`](../src/chemistry/nmrSimulator.ts)):
  - **Vector & raster figures:** SVG, high-DPI PNG (2×–6×), PDF 1.4, and uncompressed RGB TIFF with physical DPI metadata tags.
  - **Spectral interchange:** **JCAMP-DX 5.00** (`.jdx`) export (`^1H`, `^13C`, `^19F`, `^31P`), plus `.jdx` import (`parseJcampDx`) to overlay an experimental spectrum directly on the simulated trace.
  - **Manuscript text & tables:** ACS-formatted chemical shift paragraphs (including DEPT phase signs and heteronuclear `J`), RFC-4180 CSV, and LaTeX `booktabs` tables.

---

## 8. Known Limitations & When to Cross-Check

The local engine is a **fast empirical shift estimator** paired with a **pure-TS quantum spin solver for isolated 2–4 spin subsystems**, built for everyday organic chemistry, teaching, and quick structural sanity checks. It deliberately does **not** perform *ab initio* electronic-structure calculations inside the browser or large ($n > 4$) full spin-Hamiltonian diagonalization. In particular, it does not model:

1. **Single-conformer 3D MMFF94 geometry.** 3D Karplus ³J, 6-ring axial/equatorial shielding, γ-*gauche* contacts, and 3D *r*⁻⁶ NOESY rely on a single low-energy MMFF94 conformer rather than a Boltzmann-weighted DFT conformer ensemble; flexible macrocycles or rapidly interconverting rings can still benefit from DFT conformational sampling.
2. **Through-space ring-current anisotropy.** Long-range magnetic anisotropy in cyclophanes, porphyrins, or folded biopolymers is not modeled by local shielding increments.
3. **Large strongly coupled spin systems ($n > 4$).** Isolated 2–4 spin subsystems (AB, ABX, ABC, A₂B, AA'BB') are solved via exact quantum spin-Hamiltonian diagonalization, whereas larger strongly coupled networks ($n > 4$) fall back to first-order trees plus mild AB roofing.
4. **Dynamic & medium effects.** Temperature-dependent coalescence, concentration/aggregation, explicit hydrogen-bonding networks, and tautomerism are not dynamically simulated (though static D₂O neutral/acidic/basic protonation states are supported).
5. **Exotic nuclei & transition-metal bonding.** Direct offline spectra cover ¹H, ¹³C, ¹⁹F, and ³¹P{¹H}; ¹⁵N, ¹¹B, ²⁹Si, organometallic complexes, and paramagnetic species are not empirically parameterized (though any nucleus with shielding tensors in a Gaussian/ORCA GIAO output can be imported).

**Recommended workflow for research-grade assignments:**

- Use the **Local (Offline)** engine with **3D Karplus** for instant, private estimates while you draw.
- Switch to **Online (`nmrdb.org`)** for complex or densely functionalized organic scaffolds (¹H/¹³C), where a large experimental HOSE database improves accuracy.
- For stereochemical elucidation (e.g., DP4+, rigid diastereomers, unusual heterocycles), export a Gaussian 16 or ORCA 5/6 **GIAO NMR** input from Radicraft's computational chemistry builder, run it, and drop the resulting `.log`/`.out` directly into Radicraft's **GIAO** importer (or analyze it with [Eigenblick](https://github.com/LBoujon/eigenblick)).

---

## 9. Verification & Test Suite

The engine's behavior is locked in by an automated regression suite, [`tests/nmrSimulator.test.ts`](../tests/nmrSimulator.test.ts) (run with `npm test`). It covers:

- Zakodium / `nmrdb.org` response parsing and explicit-H-to-heavy-atom mapping.
- Curated HOSE code generation (including sphere-3 aryl acetates/anilides/sulfones/*t*-Bu), reference matching, per-peak confidence levels (`high`/`medium`/`low`), and transparent calculation `breakdown` traces.
- Classic organic benchmarks (ethanol, anisole, aspirin, ethyl acetate, toluene, *p*-xylene, cyclohexane, *n*-butane, butan-2-one, DMF, 1-phenoxypropan-2-ol, polarized alkenes, terminal/internal alkynes, aldehydes, 20+ heterocycles & fused aromatics, sulfones, sulfoxides, carbamates, ureas, lactones/lactams, boronates).
- 3D Haasnoot–Altona Karplus couplings, MMFF94 conformer axial/equatorial & γ-*gauche* detection, 2D *cis*-1,2 wedge compression, 3D *r*⁻⁶ NOESY maps, and D₂O acidic/basic protonation shifts.
- Multi-component reaction crude / mixture splitting, molar-fraction scaling, and parent-index remapping.
- Quantitative shift benchmarking (`parseExperimentalShiftList`, `computeShiftMetrics`: MAE, RMSE, CMAE, Max Error, $R^2$, and optimal DP subset matching).
- Direct ¹⁹F and ³¹P{¹H} NMR prediction, simulation, and ACS/JCAMP-DX formatting (`PhCF₃`, `PhF`, `CH₃CH₂F`, phosphonates, phosphites, phosphates, phosphines).
- Heteronuclear ¹⁹F and ³¹P splittings on ¹³C{¹H} and ¹H (trifluorotoluene `-CF₃`, fluorobenzene, dimethyl methylphosphonate, diethyl ethylphosphonate) including ACS formatting, DEPT editing, and NOE/*T*₁ compatibility.
- Exact 2nd-order quantum spin diagonalization (`n = 2–4`): analytical AB frequencies and intensity ratios, ABX, ABCX (acrolein), and AA'BB' (1,2-dichlorobenzene) multiplet structure, strict integral conservation, automatic strong-coupling detection (`|J / Δν| > 0.08`), and first-order bypass.
- GIAO DFT shielding parser (Gaussian & ORCA formats, referencing, equivalent-shift merging).
- Realistic Gottlieb deuterium-coupled solvent multiplets (CDCl₃ triplet, DMSO-*d*₆ septet/quintet) and lab impurity overlays.
- 2D COSY, NOESY, HSQC, and HMBC correlation maps.
- Diastereotopic `CH₂` AB/ABX splitting, first-order mode toggling, deuterated solvent offsets, Lorentzian peak-height preservation across 220 ppm, analytical integrals, AB roofing area conservation, NOE/*T*₁ attenuation, and DEPT-135/90 phase editing.
- Publication SVG layout, collision avoidance, PDF/TIFF/JCAMP-DX encoding & `.jdx` parsing, ACS formatting, CSV, and LaTeX `booktabs` exports.

---

## 10. References

1. **Bremser, W.** *HOSE — A Novel Substructure Code*, Anal. Chim. Acta **1978**, *103*, 355–365.
2. **Haasnoot, C. A. G.; de Leeuw, F. A. A. M.; Altona, C.** *The Relationship Between Proton-Proton NMR Coupling Constants and Substituent Electronegativities — I*, Tetrahedron **1980**, *36*, 2783–2792.
3. **Grant, D. M.; Paul, E. G.** *Carbon-13 Magnetic Resonance. II. Chemical Shift Data for the Alkanes*, J. Am. Chem. Soc. **1964**, *86*, 2984–2990.
4. **Pascual, C.; Meier, J.; Simon, W.** *Regel zur Abschätzung der chemischen Verschiebung von Protonen an einer Doppelbindung*, Helv. Chim. Acta **1966**, *49*, 164–168.
5. **Gottlieb, H. E.; Kotlyar, V.; Nudelman, A.** *NMR Chemical Shifts of Common Laboratory Solvents as Trace Impurities*, J. Org. Chem. **1997**, *62*, 7512–7515.
6. **Pretsch, E.; Bühlmann, P.; Badertscher, M.** *Structure Determination of Organic Compounds: Tables of Spectral Data*, 5th ed.; Springer: Berlin, 2020.
7. **Silverstein, R. M.; Webster, F. X.; Kiemle, D. J.; Bryce, D. L.** *Spectrometric Identification of Organic Compounds*, 8th ed.; Wiley: Hoboken, NJ, 2014.
8. **McDonald, R. S.; Wilks, P. A.** *JCAMP-DX: A Standard Form for Exchange of Infrared Spectra in Computer Readable Form*, Appl. Spectrosc. **1988**, *42*, 151–162 (and IUPAC NMR extensions).
9. **Banfi, D.; Patiny, L.** *www.nmrdb.org: Resurrecting and Processing NMR Spectra On-line*, Chimia **2008**, *62*, 280–281 (Zakodium NMR prediction service).
