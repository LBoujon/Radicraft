/**
 * Pure-physics 3D Conformer NMR Geometry Engine:
 *  - Generalized Haasnoot–de Leeuw–Altona (1980) Karplus equation for vicinal 3J(H,H)
 *  - Ring plane normal analysis for axial vs. equatorial C-H classification in 6-membered rings
 *  - 3D γ-gauche steric contact counter for 13C upfield shielding
 *  - True 3D inter-proton distances & r^-6 NOE intensity sums for NOESY 2D spectra
 *
 * Uses OpenChemLib's built-in local ConformerGenerator + MMFF94 force field (zero network,
 * zero new external dependencies) with an in-memory cache keyed by molfile.
 */
import * as OCL from 'openchemlib';
import type { NmrDrawing } from './nmrPredictor.ts';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface KarplusSubstituent {
  element: string;
  /** Orientation sign ξ_i ∈ {+1, -1} relative to the coupled H on the same carbon. */
  xi: 1 | -1;
}

export interface KarplusBondInfo {
  /** Individual H-C-C-H couplings in Hz (one per H-H pair across this C-C bond). */
  jList: number[];
  /** Individual signed dihedral angles in degrees. */
  dihedralsDeg: number[];
  /** Averaged 3J coupling in Hz. */
  avgJ: number;
  /** Short human-readable summary for transparent breakdown tooltips. */
  summary: string;
}

export interface NoePair3d {
  /** Minimum inter-proton distance r_HH in Å. */
  minDistAng: number;
  /** Effective r^-6 distance r_eff = (avg(r^-6))^(-1/6) in Å (averages over equivalent H's). */
  effDistAng: number;
  /** Qualitative NOE class from standard solution NMR distance brackets. */
  strength: 'strong' | 'med' | 'weak';
}

export type RingHOrientation = 'axial' | 'equatorial' | 'mixed';

export interface Conformer3dNmrData {
  /** 3J(H,H) Karplus data keyed by sorted heavy-atom pair `"minIdx-maxIdx"`. */
  karplusPairs: Record<string, KarplusBondInfo>;
  /** For 6-membered sp3 ring CH carbons: axial vs. equatorial orientation of the attached H. */
  ringHOrientation: Record<number, RingHOrientation>;
  /** Number of 3D-confirmed γ-gauche heavy-atom steric interactions for sp3 carbons (for 13C shielding). */
  gammaGaucheCounts: Record<number, number>;
  /** True 3D H···H distance & NOE data keyed by sorted heavy-atom pair `"minIdx-maxIdx"`. */
  noePairs: Record<string, NoePair3d>;
  /** Whether MMFF94 minimization succeeded. */
  minimized: boolean;
}

// Huggins electronegativity differences Δχ = χ(X) - χ(H) (χ_H = 2.20)
// from Haasnoot, de Leeuw & Altona, Tetrahedron 1980, 36, 2783–2792.
const HUGGINS_DELTA_CHI: Record<string, number> = {
  H: 0.0,
  C: 0.40,
  N: 0.85,
  O: 1.30,
  F: 1.70,
  Cl: 0.95,
  Br: 0.75,
  I: 0.45,
  S: 0.40,
  P: 0.00,
  Si: -0.30,
  B: -0.20,
};

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function norm(a: Vec3): number {
  return Math.hypot(a.x, a.y, a.z);
}

function normalize(a: Vec3): Vec3 {
  const n = norm(a);
  return n > 1e-12 ? { x: a.x / n, y: a.y / n, z: a.z / n } : { x: 0, y: 0, z: 0 };
}

/**
 * Signed dihedral angle φ(p1-p2-p3-p4) in degrees in (-180, 180].
 */
export function computeDihedralDeg(p1: Vec3, p2: Vec3, p3: Vec3, p4: Vec3): number {
  const b0 = sub(p1, p2);
  const b1 = sub(p3, p2);
  const b2 = sub(p4, p3);
  const b1n = normalize(b1);
  // Orthogonal components of b0 and b2 relative to bond axis b1
  const v = sub(b0, { x: b1n.x * dot(b0, b1n), y: b1n.y * dot(b0, b1n), z: b1n.z * dot(b0, b1n) });
  const w = sub(b2, { x: b1n.x * dot(b2, b1n), y: b1n.y * dot(b2, b1n), z: b1n.z * dot(b2, b1n) });
  const x = dot(v, w);
  const y = dot(cross(b1n, v), w);
  return (Math.atan2(y, x) * 180) / Math.PI;
}

/**
 * Generalized Haasnoot–de Leeuw–Altona (1980) Karplus equation for vicinal 3J(H,H) in Hz.
 * Parameters for 4-substituent H-C-C-H fragments (Tetrahedron 1980, 36, 2783, Table 3):
 *   P1 = 13.70, P2 = -0.73, P3 = 0.00, P4 = 0.56, P5 = -2.47, P6 = 16.9°
 */
export function haasnootAltonaKarplus(
  phiDeg: number,
  substituents: readonly KarplusSubstituent[] = [],
): number {
  const P1 = 13.70;
  const P2 = -0.73;
  const P3 = 0.00;
  const P4 = 0.56;
  const P5 = -2.47;
  const P6 = 16.9;

  const rad = (phiDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  let j = P1 * c * c + P2 * c + P3;

  for (const s of substituents) {
    const dChi = HUGGINS_DELTA_CHI[s.element] ?? 0.4;
    if (Math.abs(dChi) < 1e-6) continue;
    const argRad = ((s.xi * Math.abs(phiDeg) + P6 * Math.abs(dChi)) * Math.PI) / 180;
    const ca = Math.cos(argRad);
    j += dChi * (P4 + P5 * ca * ca);
  }
  return Math.max(0.2, Math.min(16.0, Number(j.toFixed(1))));
}

/**
 * Determines the Haasnoot–Altona orientation sign ξ ∈ {+1, -1} of substituent S
 * attached to carbon C1 relative to the coupled proton H1 along bond C1→C2.
 * Viewing down C1→C2, ξ = +1 if going from H1 to S is in the same rotational sense
 * as going from H1 to H2 (dihedral sign); otherwise ξ = -1.
 */
function substituentOrientationSign(
  c1: Vec3,
  c2: Vec3,
  h1: Vec3,
  subPos: Vec3,
  phiSign: number,
): 1 | -1 {
  const axis = normalize(sub(c2, c1));
  const vH = sub(h1, c1);
  const vS = sub(subPos, c1);
  // Sign of (vH × vS) · axis gives chirality around C1→C2
  const triple = dot(cross(vH, vS), axis);
  const sense = triple >= 0 ? 1 : -1;
  return (sense * (phiSign >= 0 ? 1 : -1)) >= 0 ? 1 : -1;
}

export interface Explicit3dGraph {
  /** Number of heavy atoms (0..heavyCount-1). */
  heavyCount: number;
  elements: string[];
  coords: Vec3[];
  /** Undirected adjacency list over all atoms (heavy + explicit H). */
  adj: number[][];
  /** Rings over heavy-atom indices (sizes 3..7). */
  heavyRings: number[][];
}

function findHeavyRings(heavyCount: number, adj: number[][]): number[][] {
  const rings: number[][] = [];
  const seenKeys = new Set<string>();
  for (let start = 0; start < heavyCount; start += 1) {
    const stack: Array<{ u: number; path: number[] }> = [{ u: start, path: [start] }];
    while (stack.length > 0) {
      const { u, path } = stack.pop()!;
      if (path.length > 7) continue;
      for (const v of adj[u]) {
        if (v >= heavyCount) continue;
        if (v === start && path.length >= 3 && path.length <= 7) {
          const sorted = [...path].sort((a, b) => a - b);
          const key = sorted.join(',');
          if (!seenKeys.has(key)) {
            seenKeys.add(key);
            rings.push([...path]);
          }
          continue;
        }
        if (v < start || path.includes(v)) continue;
        if (path.length < 7) {
          stack.push({ u: v, path: [...path, v] });
        }
      }
    }
  }
  return rings;
}

/**
 * Computes Newell's mean plane normal for a cyclic sequence of 3D ring vertices.
 */
function computeRingNormal(ring: number[], coords: Vec3[]): Vec3 {
  let nx = 0;
  let ny = 0;
  let nz = 0;
  const n = ring.length;
  for (let i = 0; i < n; i += 1) {
    const cur = coords[ring[i]];
    const nxt = coords[ring[(i + 1) % n]];
    nx += (cur.y - nxt.y) * (cur.z + nxt.z);
    ny += (cur.z - nxt.z) * (cur.x + nxt.x);
    nz += (cur.x - nxt.x) * (cur.y + nxt.y);
  }
  return normalize({ x: nx, y: ny, z: nz });
}

/**
 * Pure-geometry 3D NMR analyzer: computes Haasnoot–Altona Karplus 3J couplings,
 * 6-membered ring axial/equatorial C-H classifications, 3D γ-gauche steric counts,
 * and true 3D H···H r^-6 NOESY contacts from any explicit-H 3D molecular geometry.
 */
export function computeKarplus3dFromCoords(
  graph: Explicit3dGraph,
  minimized = true,
): Conformer3dNmrData {
  const { heavyCount, elements, coords, adj, heavyRings } = graph;
  const karplusPairs: Record<string, KarplusBondInfo> = {};
  const ringHOrientation: Record<number, RingHOrientation> = {};
  const gammaGaucheCounts: Record<number, number> = {};
  const noePairs: Record<string, NoePair3d> = {};

  // Map each heavy atom to its attached explicit H indices
  const heavyHydrogens: number[][] = Array.from({ length: heavyCount }, () => []);
  const heavyNeighbors: number[][] = Array.from({ length: heavyCount }, () => []);
  for (let i = 0; i < heavyCount; i += 1) {
    for (const nb of adj[i]) {
      if (elements[nb] === 'H') heavyHydrogens[i].push(nb);
      else if (nb < heavyCount) heavyNeighbors[i].push(nb);
    }
  }

  // Flag heavy atoms belonging to sp3 5- or 6-membered saturated/partially-saturated rings
  const ringSizesByAtom: number[][] = Array.from({ length: heavyCount }, () => []);
  for (const r of heavyRings) {
    for (const v of r) ringSizesByAtom[v].push(r.length);
  }
  const isSp3Carbon = (i: number) => (
    i < heavyCount && elements[i] === 'C' && (heavyNeighbors[i].length + heavyHydrogens[i].length) === 4
  );

  // 1. Haasnoot–Altona Karplus 3J(H,H) for all bonded sp3 C-C pairs where at least one
  //    carbon is in a ring (rigid/semi-rigid torsion where Karplus shines over free rotation)
  for (let u = 0; u < heavyCount; u += 1) {
    if (!isSp3Carbon(u) || heavyHydrogens[u].length === 0) continue;
    for (const v of heavyNeighbors[u]) {
      if (v <= u) continue;
      if (!isSp3Carbon(v) || heavyHydrogens[v].length === 0) continue;
      const inSameRing = heavyRings.some((r) => r.includes(u) && r.includes(v));
      if (!inSameRing) continue;

      const jList: number[] = [];
      const dihedralsDeg: number[] = [];
      for (const hu of heavyHydrogens[u]) {
        for (const hv of heavyHydrogens[v]) {
          const phi = computeDihedralDeg(coords[hu], coords[u], coords[v], coords[hv]);
          const phiSign = phi >= 0 ? 1 : -1;
          const subs: KarplusSubstituent[] = [];
          for (const su of adj[u]) {
            if (su === v || su === hu) continue;
            subs.push({
              element: elements[su],
              xi: substituentOrientationSign(coords[u], coords[v], coords[hu], coords[su], phiSign),
            });
          }
          for (const sv of adj[v]) {
            if (sv === u || sv === hv) continue;
            subs.push({
              element: elements[sv],
              xi: substituentOrientationSign(coords[v], coords[u], coords[hv], coords[sv], -phiSign),
            });
          }
          const jVal = haasnootAltonaKarplus(phi, subs);
          jList.push(jVal);
          dihedralsDeg.push(Math.round(Math.abs(phi)));
        }
      }

      if (jList.length > 0) {
        const avgJ = Number((jList.reduce((s, x) => s + x, 0) / jList.length).toFixed(1));
        const maxPhi = Math.max(...dihedralsDeg);
        const minPhi = Math.min(...dihedralsDeg);
        const tag = jList.length === 1
          ? (maxPhi >= 145 ? 'anti/ax-ax' : maxPhi <= 35 ? 'syn' : 'gauche/ax-eq')
          : `${minPhi}°/${maxPhi}°`;
        const summary = jList.length === 1
          ? `Karplus 3D (${tag}, φ=${dihedralsDeg[0]}°): ${jList[0].toFixed(1)} Hz`
          : `Karplus 3D (${tag}): ${jList.map((x) => x.toFixed(1)).join(', ')} Hz`;
        karplusPairs[`${u}-${v}`] = { jList, dihedralsDeg, avgJ, summary };
      }
    }
  }

  // 2. Axial vs. equatorial classification on 6-membered sp3 rings using Newell ring normal
  const rings6 = heavyRings.filter((r) => r.length === 6);
  for (const r6 of rings6) {
    // Only apply to predominantly sp3 6-membered rings (at least 4 sp3 atoms -> chair/half-chair)
    const sp3Count = r6.filter((v) => isSp3Carbon(v) || elements[v] === 'O' || elements[v] === 'N').length;
    if (sp3Count < 5) continue;
    const normal = computeRingNormal(r6, coords);
    if (norm(normal) < 0.5) continue;
    for (const v of r6) {
      if (!isSp3Carbon(v)) continue;
      const hs = heavyHydrogens[v];
      if (hs.length === 1) {
        const ch = normalize(sub(coords[hs[0]], coords[v]));
        const absCos = Math.abs(dot(ch, normal));
        if (absCos >= 0.70) ringHOrientation[v] = 'axial';
        else if (absCos <= 0.52) ringHOrientation[v] = 'equatorial';
        else ringHOrientation[v] = 'mixed';
      } else if (hs.length === 2) {
        ringHOrientation[v] = 'mixed';
      }
    }
  }

  // 3. 3D γ-gauche steric interaction counter for 13C shielding in rings
  //    Count exocyclic heavy substituents X directly attached to ring atom B (ring path C - A - B, exocyclic X)
  //    where torsion |φ(C-A-B-X)| <= 82° and 3D distance d(C,X) <= 3.35 Å (axial / cis-1,2 gauche compression).
  //    Restricting C, A, B to the same ring prevents double-counting freely rotating equatorial alkyl side chains
  //    (e.g. t-Bu methyls on C4) whose isotropic γ-effects are already included in Grant–Paul.
  for (let c = 0; c < heavyCount; c += 1) {
    if (!isSp3Carbon(c) || ringSizesByAtom[c].length === 0) continue;
    const gauchePartners = new Set<number>();
    for (const a of heavyNeighbors[c]) {
      for (const b of heavyNeighbors[a]) {
        if (b === c) continue;
        const sharedRing = heavyRings.find((r) => r.includes(c) && r.includes(a) && r.includes(b));
        if (!sharedRing) continue;
        for (const x of heavyNeighbors[b]) {
          if (x === a || x === c) continue;
          // Exclude atoms already bonded at distance 1 or 2 or belonging to the same ring
          if (sharedRing.includes(x)) continue;
          if (heavyNeighbors[c].includes(x)) continue;
          if (heavyNeighbors[c].some((n1) => heavyNeighbors[n1].includes(x))) continue;
          const phi = Math.abs(computeDihedralDeg(coords[c], coords[a], coords[b], coords[x]));
          const dCX = norm(sub(coords[c], coords[x]));
          if (phi <= 82 && dCX <= 3.35) {
            gauchePartners.add(x);
          }
        }
      }
    }
    if (gauchePartners.size > 0) {
      gammaGaucheCounts[c] = gauchePartners.size;
    }
  }

  // 4. True 3D H···H distances & r^-6 effective NOE distance for all protonated heavy-atom pairs
  for (let i = 0; i < heavyCount; i += 1) {
    const hi = heavyHydrogens[i];
    if (hi.length === 0) continue;
    for (let j = i + 1; j < heavyCount; j += 1) {
      const hj = heavyHydrogens[j];
      if (hj.length === 0) continue;
      let minD = Infinity;
      let invR6Sum = 0;
      let pairCount = 0;
      for (const a of hi) {
        for (const b of hj) {
          const d = norm(sub(coords[a], coords[b]));
          if (d < minD) minD = d;
          if (d > 0.5 && d <= 5.2) {
            invR6Sum += 1 / (d ** 6);
          }
          pairCount += 1;
        }
      }
      if (minD <= 4.6 && invR6Sum > 0 && pairCount > 0) {
        const effD = Math.pow(invR6Sum / pairCount, -1 / 6);
        // Standard solution-state NOESY distance calibration:
        // strong: <= 2.6 Å, medium: <= 3.5 Å, weak: <= 4.5 Å
        const strength: 'strong' | 'med' | 'weak' =
          minD <= 2.65 ? 'strong' : minD <= 3.55 ? 'med' : 'weak';
        noePairs[`${i}-${j}`] = {
          minDistAng: Number(minD.toFixed(2)),
          effDistAng: Number(effD.toFixed(2)),
          strength,
        };
      }
    }
  }

  return { karplusPairs, ringHOrientation, gammaGaucheCounts, noePairs, minimized };
}

// In-memory LRU-bounded cache keyed by molfile
const conformerCache = new Map<string, Conformer3dNmrData | null>();
const MAX_CACHE = 40;

export function clearConformer3dCache(): void {
  conformerCache.clear();
}

/**
 * Generates a single low-energy 3D conformer locally via OpenChemLib (ConformerGenerator + MMFF94)
 * and extracts Karplus 3J couplings, axial/equatorial ring orientations, γ-gauche counts,
 * and 3D H···H NOESY distances.
 *
 */
let oclResourcesReady = false;
let oclResourcesPromise: Promise<boolean> | null = null;

function tryInitNodeOclResources(): boolean {
  if (oclResourcesReady) return true;
  try {
    const res = (OCL as unknown as {
      Resources?: {
        registerFromNodejs?: () => void;
      };
    }).Resources;
    if (res && typeof res.registerFromNodejs === 'function' && typeof process !== 'undefined' && process.versions?.node) {
      res.registerFromNodejs();
      oclResourcesReady = true;
      return true;
    }
  } catch {
    // Ignore in browser or non-Node environments
  }
  return oclResourcesReady;
}

/**
 * Ensures OpenChemLib's torsion/MMFF94 resource tables are loaded.
 * Synchronous in Node.js (`registerFromNodejs`), asynchronous fetch in browsers (`registerFromUrl`).
 */
export function ensureKarplus3dResources(): Promise<boolean> {
  if (tryInitNodeOclResources()) return Promise.resolve(true);
  if (!oclResourcesPromise) {
    const res = (OCL as unknown as {
      Resources?: {
        registerFromUrl?: () => Promise<void>;
      };
    }).Resources;
    if (res && typeof res.registerFromUrl === 'function') {
      oclResourcesPromise = Promise.resolve(res.registerFromUrl())
        .then(() => {
          oclResourcesReady = true;
          return true;
        })
        .catch(() => {
          oclResourcesPromise = null;
          return false;
        });
    } else {
      oclResourcesReady = true;
      oclResourcesPromise = Promise.resolve(true);
    }
  }
  return oclResourcesPromise;
}

/**
 * Generates (and caches) a 3D MMFF94 conformer from a V2000 molfile using OpenChemLib
 * and extracts Karplus 3J couplings, 6-ring axial/equatorial orientations, 3D γ-gauche
 * steric contacts, and true 3D r^-6 inter-proton NOE distances.
 */
export function analyze3dConformerGeometry(
  molfile: string,
  drawing?: NmrDrawing,
): Conformer3dNmrData | null {
  const key = molfile.trimEnd();
  if (!key || (!key.includes('V2000') && !key.includes('M  END'))) return null;
  tryInitNodeOclResources();
  if (conformerCache.has(key)) return conformerCache.get(key) ?? null;

  try {
    const oclAny = OCL as unknown as {
      Molecule: { fromMolfile: (m: string) => any };
      ConformerGenerator?: new (seed?: number) => any;
      ForceFieldMMFF94?: new (mol: any, table: string) => { minimise: () => void };
    };
    const baseMol = oclAny.Molecule.fromMolfile(molfile);
    const heavyCount = typeof baseMol.getAllAtoms === 'function' ? Number(baseMol.getAllAtoms()) : 0;
    if (!heavyCount || heavyCount < 2 || heavyCount > 85) {
      conformerCache.set(key, null);
      return null;
    }
    if (drawing && drawing.atoms.length > 0 && Math.abs(drawing.atoms.length - heavyCount) > 0) {
      // If drawing had generic/unexpanded atoms mismatched with molfile, proceed only when lengths align
      if (drawing.atoms.every((a) => a.element !== 'H') && drawing.atoms.length !== heavyCount) {
        conformerCache.set(key, null);
        return null;
      }
    }

    const withH = baseMol.getCompactCopy ? baseMol.getCompactCopy() : baseMol;
    if (typeof withH.addImplicitHydrogens === 'function') {
      withH.addImplicitHydrogens();
    }
    const totalAtoms = Number(withH.getAllAtoms?.() ?? 0);
    if (totalAtoms < heavyCount || totalAtoms > 220 || !oclAny.ConformerGenerator) {
      conformerCache.set(key, null);
      return null;
    }

    const gen = new oclAny.ConformerGenerator(1);
    gen.initializeConformers(withH, {
      strategy: 4,
      maxTorsionSets: totalAtoms > 70 ? 150 : 600,
      use60degreeSteps: false,
    });
    let mol3d =
      gen.getNextConformerAsMolecule?.(withH) ??
      gen.getOneConformerAsMolecule?.(withH) ??
      withH;
    mol3d = mol3d.toMolecule?.() ?? mol3d.getMolecule?.() ?? mol3d;

    let minimized = false;
    if (oclAny.ForceFieldMMFF94 && totalAtoms <= 150) {
      try {
        const ff = new oclAny.ForceFieldMMFF94(mol3d, 'MMFF94');
        ff.minimise();
        minimized = true;
      } catch {
        minimized = false;
      }
    }

    const count = Number(mol3d.getAllAtoms?.() ?? 0);
    const bondCount = Number(mol3d.getAllBonds?.() ?? 0);
    if (count < heavyCount) {
      conformerCache.set(key, null);
      return null;
    }

    const elements: string[] = [];
    const coords: Vec3[] = [];
    for (let i = 0; i < count; i += 1) {
      const el = String(mol3d.getAtomLabel(i) ?? 'C');
      const x = Number(mol3d.getAtomX(i));
      const y = Number(mol3d.getAtomY(i));
      const z = Number(mol3d.getAtomZ(i));
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
        conformerCache.set(key, null);
        return null;
      }
      elements.push(el);
      coords.push({ x, y, z });
    }

    const adj: number[][] = Array.from({ length: count }, () => []);
    for (let bi = 0; bi < bondCount; bi += 1) {
      const a = Number(mol3d.getBondAtom(0, bi));
      const b = Number(mol3d.getBondAtom(1, bi));
      if (a >= 0 && b >= 0 && a < count && b < count && a !== b) {
        adj[a].push(b);
        adj[b].push(a);
      }
    }

    const heavyRings = findHeavyRings(heavyCount, adj);
    const data = computeKarplus3dFromCoords({ heavyCount, elements, coords, adj, heavyRings }, minimized);

    if (conformerCache.size >= MAX_CACHE) {
      const firstKey = conformerCache.keys().next().value;
      if (firstKey !== undefined) conformerCache.delete(firstKey);
    }
    conformerCache.set(key, data);
    return data;
  } catch {
    if (oclResourcesReady) conformerCache.set(key, null);
    return null;
  }
}
