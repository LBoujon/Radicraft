import {
  type NmrSolvent,
  NMR_SOLVENTS,
  computeHoseCodes,
  lookupHoseShift,
} from './nmrHoseDb.ts';

export type { NmrSolvent } from './nmrHoseDb.ts';
export { NMR_SOLVENTS, NMR_SOLVENT_LIST } from './nmrHoseDb.ts';

export type NmrNucleus = '1H' | '13C';
export type NmrEngine = 'online' | 'offline';

export interface NmrAtom {
  id: string;
  element: string;
  x: number;
  y: number;
  charge?: number;
  radical?: boolean;
}

export interface NmrBond {
  id: string;
  a: string;
  b: string;
  kind: string;
}

export interface NmrDrawing {
  atoms: NmrAtom[];
  bonds: NmrBond[];
}

export interface NmrCoupling {
  coupling: number; // Hz
  multiplicity?: string; // 'd', 't', 'q', 'm', ...
  pathLength?: number;
}

export interface NmrSignal {
  id: string;
  nucleus: NmrNucleus;
  delta: number; // ppm
  nbAtoms: number; // integral count (equivalent H or C)
  multiplicity: string; // 's', 'd', 't', 'q', 'dd', 'm', 'br s', etc.
  js: NmrCoupling[];
  /** 0-based indices referencing the original heavy-atom list in the submitted molfile / drawing. */
  heavyAtomIndices: number[];
  /** Raw 0-based indices from provider response (for 1H these may include explicit H indices). */
  rawAtomIndices?: number[];
  label?: string;
  exchangeable?: boolean;
  diastereotopic?: boolean;
  hoseSphere?: number;
  /** Optional relative visual intensity factor (13C{1H} NOE/T1 attenuation; does NOT affect nbAtoms). */
  intensityFactor?: number;
}

export interface NmrPrediction {
  nucleus: NmrNucleus;
  source: NmrEngine;
  signals: NmrSignal[];
  usedFallback: boolean;
  fallbackReason?: string;
  warnings: string[];
  molfile: string;
  solvent?: NmrSolvent;
  hoseHits?: number;
}

export interface ZakodiumJoinedSignal {
  id?: string;
  nbAtoms?: number;
  delta?: number;
  atoms?: number[];
  multiplicity?: string;
  js?: Array<{ coupling?: number; multiplicity?: string; pathLength?: number }>;
}

export interface ZakodiumResponseData {
  molfile?: string;
  joinedSignals?: ZakodiumJoinedSignal[];
  signals?: ZakodiumJoinedSignal[];
}

export interface ZakodiumPredictionResponse {
  data?: ZakodiumResponseData;
  molfile?: string;
  joinedSignals?: ZakodiumJoinedSignal[];
}

export interface PredictNmrOptions {
  nucleus: NmrNucleus;
  molfile: string;
  drawing: NmrDrawing;
  preferredEngine: NmrEngine;
  offlineMode: boolean;
  /** Whether the local offline 1H predictor should include labile heteroatom protons (OH, NH, SH). Defaults to false to match nmrdb.org. */
  includeExchangeable?: boolean;
  /** Simplified first-order (n+1) approximation for local 1H prediction: collapses diastereotopic CH2 pairs and merges near-equal 3J values. */
  firstOrderOnly?: boolean;
  /** Deuterated solvent for local chemical shift offsets (defaults to 'CDCl3'). */
  solvent?: NmrSolvent;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}

export const ZAKODIUM_ENDPOINTS: Record<NmrNucleus, string> = {
  '1H': 'https://nmr-prediction.service.zakodium.com/v1/predict/proton',
  '13C': 'https://nmr-prediction.service.zakodium.com/v1/predict/carbon',
};

const REAL_ELEMENTS = new Set([
  'H', 'He', 'Li', 'Be', 'B', 'C', 'N', 'O', 'F', 'Ne',
  'Na', 'Mg', 'Al', 'Si', 'P', 'S', 'Cl', 'Ar', 'K', 'Ca',
  'Sc', 'Ti', 'V', 'Cr', 'Mn', 'Fe', 'Co', 'Ni', 'Cu', 'Zn',
  'Ga', 'Ge', 'As', 'Se', 'Br', 'Kr', 'Rb', 'Sr', 'Y', 'Zr',
  'Nb', 'Mo', 'Tc', 'Ru', 'Rh', 'Pd', 'Ag', 'Cd', 'In', 'Sn',
  'Sb', 'Te', 'I', 'Xe', 'Cs', 'Ba', 'Pt', 'Au', 'Hg', 'Pb', 'Bi',
]);

const DEFAULT_VALENCE: Record<string, number> = {
  H: 1, B: 3, C: 4, N: 3, O: 2, F: 1, Si: 4, P: 3, S: 2, Cl: 1, Br: 1, I: 1, Se: 2,
};

// Session memory cache keyed by `${nucleus}::${molfile}`
const onlineCache = new Map<string, NmrPrediction>();

export function clearNmrPredictionCache(): void {
  onlineCache.clear();
}

export function getCachedNmrPrediction(nucleus: NmrNucleus, molfile: string): NmrPrediction | undefined {
  return onlineCache.get(`${nucleus}::${molfile}`);
}

// ---------------------------------------------------------------------------
// Molfile parsing & atom index mapping (for Zakodium 1H explicit-H responses)
// ---------------------------------------------------------------------------

interface ParsedMolfileGraph {
  elements: string[];
  bonds: Array<{ a: number; b: number; order: number }>;
}

/**
 * Parses a V2000 molfile into 0-based element symbols and bond pairs.
 * Supports both fixed-width V2000 columns and whitespace-delimited fallbacks.
 */
export function parseMolfileGraph(molfile: string): ParsedMolfileGraph {
  const lines = molfile.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  if (lines.length < 4) return { elements: [], bonds: [] };
  const countsLine = lines[3] ?? '';
  let nAtoms = parseInt(countsLine.slice(0, 3).trim(), 10);
  let nBonds = parseInt(countsLine.slice(3, 6).trim(), 10);
  if (!Number.isFinite(nAtoms) || !Number.isFinite(nBonds)) {
    const parts = countsLine.trim().split(/\s+/);
    nAtoms = parseInt(parts[0] ?? '0', 10) || 0;
    nBonds = parseInt(parts[1] ?? '0', 10) || 0;
  }

  const elements: string[] = [];
  for (let i = 0; i < nAtoms; i += 1) {
    const line = lines[4 + i] ?? '';
    let sym = line.slice(31, 34).trim();
    if (!sym) {
      const parts = line.trim().split(/\s+/);
      sym = parts[3] ?? 'C';
    }
    elements.push(sym);
  }

  const bonds: Array<{ a: number; b: number; order: number }> = [];
  const bondStart = 4 + nAtoms;
  for (let i = 0; i < nBonds; i += 1) {
    const line = lines[bondStart + i] ?? '';
    if (!line || line.startsWith('M  ')) break;
    let a = parseInt(line.slice(0, 3).trim(), 10);
    let b = parseInt(line.slice(3, 6).trim(), 10);
    let order = parseInt(line.slice(6, 9).trim(), 10);
    if (!Number.isFinite(a) || !Number.isFinite(b)) {
      const parts = line.trim().split(/\s+/);
      a = parseInt(parts[0] ?? '0', 10);
      b = parseInt(parts[1] ?? '0', 10);
      order = parseInt(parts[2] ?? '1', 10);
    }
    if (a >= 1 && b >= 1) {
      bonds.push({ a: a - 1, b: b - 1, order: Number.isFinite(order) ? order : 1 });
    }
  }

  return { elements, bonds };
}

/**
 * Maps provider atom indices back to 0-based heavy atom indices in the submitted molfile.
 * - For 13C, Zakodium returns 0-based indices matching the submitted heavy atoms 1-to-1.
 * - For 1H, Zakodium preserves heavy atoms `0..heavyCount-1` and appends explicit H atoms
 *   `heavyCount..M-1`; reading the bond table of `data.molfile` maps each H to its parent atom.
 */
export function mapResponseAtomsToHeavyIndices(
  rawAtoms: number[],
  nucleus: NmrNucleus,
  responseMolfile: string | undefined,
  heavyCount: number,
): number[] {
  const unique = new Set<number>();
  if (nucleus === '13C' || !responseMolfile) {
    for (const idx of rawAtoms) {
      if (Number.isInteger(idx) && idx >= 0 && (heavyCount <= 0 || idx < heavyCount)) {
        unique.add(idx);
      }
    }
    return Array.from(unique).sort((a, b) => a - b);
  }

  const graph = parseMolfileGraph(responseMolfile);
  const adj = new Map<number, number[]>();
  for (const bond of graph.bonds) {
    if (!adj.has(bond.a)) adj.set(bond.a, []);
    if (!adj.has(bond.b)) adj.set(bond.b, []);
    adj.get(bond.a)!.push(bond.b);
    adj.get(bond.b)!.push(bond.a);
  }

  const limit = heavyCount > 0 ? heavyCount : graph.elements.findIndex((el) => el === 'H');
  const maxHeavy = limit > 0 ? limit : graph.elements.length;

  for (const idx of rawAtoms) {
    if (!Number.isInteger(idx) || idx < 0) continue;
    const el = graph.elements[idx];
    if (idx < maxHeavy && el !== 'H') {
      unique.add(idx);
      continue;
    }
    const neighbors = adj.get(idx) ?? [];
    const heavyNeighbor = neighbors.find((n) => n < maxHeavy && graph.elements[n] !== 'H')
      ?? neighbors.find((n) => n < maxHeavy);
    if (heavyNeighbor !== undefined) {
      unique.add(heavyNeighbor);
    } else if (idx < maxHeavy) {
      unique.add(idx);
    }
  }

  return Array.from(unique).sort((a, b) => a - b);
}

/**
 * Normalizes a Zakodium / nmrdb.org JSON response into `NmrSignal[]`.
 */
export function parseZakodiumResponse(
  payload: unknown,
  nucleus: NmrNucleus,
  heavyCount: number,
): { signals: NmrSignal[]; warnings: string[] } {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Invalid NMR API response payload.');
  }
  const root = payload as ZakodiumPredictionResponse;
  const data = root.data ?? root;
  const rawList = Array.isArray(data.joinedSignals)
    ? data.joinedSignals
    : Array.isArray((data as ZakodiumResponseData).signals)
      ? (data as ZakodiumResponseData).signals!
      : null;

  if (!rawList) {
    throw new Error('Missing joinedSignals in NMR API response.');
  }

  const responseMolfile = typeof data.molfile === 'string' ? data.molfile : undefined;
  const warnings: string[] = [];

  const signals: NmrSignal[] = rawList
    .filter((s) => typeof s?.delta === 'number' && Number.isFinite(s.delta))
    .map((s, idx) => {
      const rawAtoms = Array.isArray(s.atoms)
        ? s.atoms.filter((a): a is number => typeof a === 'number' && Number.isInteger(a))
        : [];
      const heavyAtomIndices = mapResponseAtomsToHeavyIndices(rawAtoms, nucleus, responseMolfile, heavyCount);
      const js: NmrCoupling[] = Array.isArray(s.js)
        ? s.js
            .filter((j) => typeof j?.coupling === 'number' && Number.isFinite(j.coupling) && j.coupling > 0)
            .map((j) => ({
              coupling: Number(j.coupling!.toFixed(2)),
              multiplicity: typeof j.multiplicity === 'string' && j.multiplicity.trim() ? j.multiplicity.trim() : undefined,
              pathLength: typeof j.pathLength === 'number' ? j.pathLength : undefined,
            }))
        : [];
      const mult = typeof s.multiplicity === 'string' && s.multiplicity.trim()
        ? s.multiplicity.trim()
        : inferMultiplicityFromJs(js, nucleus);
      const nbAtoms = typeof s.nbAtoms === 'number' && s.nbAtoms > 0
        ? s.nbAtoms
        : Math.max(1, rawAtoms.length || heavyAtomIndices.length || 1);

      return {
        id: typeof s.id === 'string' && s.id.trim() ? s.id : `${nucleus}-${idx}`,
        nucleus,
        delta: Number(s.delta!.toFixed(3)),
        nbAtoms,
        multiplicity: nucleus === '13C' ? 's' : mult,
        js: nucleus === '13C' ? [] : js,
        heavyAtomIndices,
        rawAtomIndices: rawAtoms,
      };
    })
    .sort((a, b) => b.delta - a.delta);

  return { signals, warnings };
}

function inferMultiplicityFromJs(js: NmrCoupling[], nucleus: NmrNucleus): string {
  if (nucleus === '13C' || js.length === 0) return 's';
  if (js.length === 1) {
    return js[0].multiplicity || 'd';
  }
  const map: Record<string, string> = { s: '', d: 'd', t: 't', q: 'q', quint: 'p', p: 'p', sext: 'sext', sept: 'sept' };
  const parts = js.map((j) => map[j.multiplicity ?? 'd'] ?? '');
  if (parts.some((p) => !p)) return 'm';
  const joined = parts.join('');
  return joined.length <= 4 ? joined : 'm';
}

// ---------------------------------------------------------------------------
// Offline rule-based predictor (100% pure TypeScript, MIT-compatible)
// ---------------------------------------------------------------------------

interface BondEdge {
  to: number;
  order: number;
  aromatic: boolean;
  kind: string;
}

interface MolGraph {
  atoms: NmrAtom[];
  adj: BondEdge[][];
  aromaticAtom: boolean[];
  ringSizes: number[][]; // ring sizes containing each atom
  rings: number[][]; // unique small rings (size 3..7)
  implicitH: number[];
  hybridization: Array<'sp' | 'sp2' | 'sp3' | 'other'>;
}

function bondOrderOf(kind: string): { order: number; aromatic: boolean } {
  switch (kind) {
    case 'double': return { order: 2, aromatic: false };
    case 'triple': return { order: 3, aromatic: false };
    case 'aromatic': return { order: 1.5, aromatic: true };
    default: return { order: 1, aromatic: false };
  }
}

function buildMolGraph(drawing: NmrDrawing): MolGraph {
  const atoms = drawing.atoms;
  const n = atoms.length;
  const idToIdx = new Map<string, number>();
  atoms.forEach((a, i) => idToIdx.set(a.id, i));

  const adj: BondEdge[][] = Array.from({ length: n }, () => []);
  for (const bond of drawing.bonds) {
    if (bond.kind === 'hbond') continue;
    const u = idToIdx.get(bond.a);
    const v = idToIdx.get(bond.b);
    if (u === undefined || v === undefined || u === v) continue;
    const { order, aromatic } = bondOrderOf(bond.kind);
    adj[u].push({ to: v, order, aromatic, kind: bond.kind });
    adj[v].push({ to: u, order, aromatic, kind: bond.kind });
  }

  // Detect small rings (3..7) via bounded DFS from each vertex
  const ringKeys = new Set<string>();
  const rings: number[][] = [];
  for (let start = 0; start < n; start += 1) {
    const stack: number[][] = [[start]];
    while (stack.length) {
      const path = stack.pop()!;
      const cur = path[path.length - 1];
      if (path.length >= 7) continue;
      for (const edge of adj[cur]) {
        const nxt = edge.to;
        if (nxt === start && path.length >= 3) {
          const minIdx = Math.min(...path);
          if (minIdx !== start) continue;
          const rev = [path[0], ...path.slice(1).reverse()];
          const keyA = path.join(',');
          const keyB = rev.join(',');
          const key = keyA < keyB ? keyA : keyB;
          if (!ringKeys.has(key)) {
            ringKeys.add(key);
            rings.push([...path]);
          }
        } else if (nxt > start && !path.includes(nxt)) {
          stack.push([...path, nxt]);
        }
      }
    }
  }

  const ringSizes: number[][] = Array.from({ length: n }, () => []);
  const aromaticAtom = new Array<boolean>(n).fill(false);

  // Mark explicit aromatic bonds
  for (let i = 0; i < n; i += 1) {
    if (adj[i].some((e) => e.aromatic)) aromaticAtom[i] = true;
  }

  // Detect Kekulé 6-membered aromatic rings (3 alternating double bonds) and 5-membered heteroaromatics
  for (const ring of rings) {
    const size = ring.length;
    for (const v of ring) ringSizes[v].push(size);

    if (size === 6) {
      const allSp2ish = ring.every((v) => {
        const el = atoms[v].element;
        if (el !== 'C' && el !== 'N') return false;
        return adj[v].some((e) => e.order >= 1.5);
      });
      const doubleCount = ring.reduce((acc, v, i) => {
        const nxt = ring[(i + 1) % size];
        const edge = adj[v].find((e) => e.to === nxt);
        return acc + (edge && edge.order === 2 ? 1 : 0);
      }, 0);
      const aromCount = ring.reduce((acc, v, i) => {
        const nxt = ring[(i + 1) % size];
        const edge = adj[v].find((e) => e.to === nxt);
        return acc + (edge && edge.aromatic ? 1 : 0);
      }, 0);
      if (allSp2ish && (doubleCount === 3 || aromCount >= 4)) {
        for (const v of ring) aromaticAtom[v] = true;
      }
    } else if (size === 5) {
      let doubleCount = 0;
      let heteroDonor = false;
      for (let i = 0; i < size; i += 1) {
        const v = ring[i];
        const nxt = ring[(i + 1) % size];
        const edge = adj[v].find((e) => e.to === nxt);
        if (edge && edge.order === 2) doubleCount += 1;
        const el = atoms[v].element;
        const inRingDouble = adj[v].some((e) => e.order >= 2 && ring.includes(e.to));
        if (!inRingDouble && (el === 'O' || el === 'S' || el === 'N')) {
          heteroDonor = true;
        }
      }
      if (doubleCount === 2 && heteroDonor) {
        for (const v of ring) aromaticAtom[v] = true;
      }
    }
  }

  // Implicit hydrogen counts
  const implicitH = atoms.map((a, i) => {
    const el = a.element;
    if (el === 'H' || !REAL_ELEMENTS.has(el)) return 0;
    const baseVal = DEFAULT_VALENCE[el];
    if (baseVal === undefined) return 0;
    const charge = a.charge ?? 0;
    let effectiveVal = baseVal;
    if (el === 'C') effectiveVal = charge === 0 ? 4 : Math.max(0, 4 - Math.abs(charge));
    else if (el === 'N') effectiveVal = Math.max(0, 3 + charge);
    else if (el === 'O') effectiveVal = Math.max(0, 2 + charge);
    else if (el === 'S') {
      const bondSumRaw = adj[i].reduce((s, e) => s + (e.aromatic ? 1.5 : e.order), 0);
      effectiveVal = bondSumRaw > 4 ? 6 : bondSumRaw > 2 ? 4 : Math.max(0, 2 + charge);
    } else if (el === 'P') {
      const bondSumRaw = adj[i].reduce((s, e) => s + (e.aromatic ? 1.5 : e.order), 0);
      effectiveVal = bondSumRaw > 3 ? 5 : Math.max(0, 3 + charge);
    } else {
      effectiveVal = Math.max(0, baseVal + charge);
    }

    let bondOrderSum = 0;
    const hasArom = adj[i].some((e) => e.aromatic);
    if (hasArom) {
      // In explicit aromatic representation, aromatic ring bonds sum to ~3 for C/pyridine N
      const aromEdges = adj[i].filter((e) => e.aromatic).length;
      const nonAromSum = adj[i].filter((e) => !e.aromatic).reduce((s, e) => s + e.order, 0);
      bondOrderSum = aromEdges + (aromEdges >= 2 ? 1 : 0) + nonAromSum;
      if (el === 'N' && aromEdges >= 2 && adj[i].length === 2) {
        // Pyridine-like N has 0 H, pyrrole-like 5-ring N has 1 H
        const in5 = ringSizes[i].includes(5) && !ringSizes[i].includes(6);
        return in5 ? 1 : 0;
      }
      if ((el === 'O' || el === 'S') && aromEdges >= 2) return 0;
    } else {
      bondOrderSum = adj[i].reduce((s, e) => s + e.order, 0);
    }
    const radPenalty = a.radical ? 1 : 0;
    return Math.max(0, Math.round(effectiveVal - bondOrderSum - radPenalty));
  });

  const hybridization = atoms.map((a, i): 'sp' | 'sp2' | 'sp3' | 'other' => {
    const el = a.element;
    if (el !== 'C' && el !== 'N' && el !== 'O') return 'other';
    const hasTriple = adj[i].some((e) => e.order >= 3);
    const doubleCount = adj[i].filter((e) => e.order === 2).length;
    if (hasTriple || doubleCount >= 2) return 'sp';
    if (aromaticAtom[i] || doubleCount === 1) return 'sp2';
    return 'sp3';
  });

  return { atoms, adj, aromaticAtom, ringSizes, rings, implicitH, hybridization };
}

function getExplicitHNeighbors(g: MolGraph, idx: number): number[] {
  return g.adj[idx].filter((e) => g.atoms[e.to].element === 'H').map((e) => e.to);
}

function totalHOnAtom(g: MolGraph, idx: number): number {
  return g.implicitH[idx] + getExplicitHNeighbors(g, idx).length;
}

function isCarbonylCarbon(g: MolGraph, idx: number): boolean {
  if (g.atoms[idx].element !== 'C' || g.aromaticAtom[idx]) return false;
  return g.adj[idx].some((e) => e.order === 2 && g.atoms[e.to].element === 'O');
}

function isNitrileCarbon(g: MolGraph, idx: number): boolean {
  if (g.atoms[idx].element !== 'C') return false;
  return g.adj[idx].some((e) => e.order === 3 && g.atoms[e.to].element === 'N');
}

type CarbonylType = 'aldehyde' | 'acid' | 'ester' | 'amide' | 'ketone' | 'carbonate' | 'other';

function classifyCarbonyl(g: MolGraph, cIdx: number): CarbonylType {
  const hCount = totalHOnAtom(g, cIdx);
  const singleNeighbors = g.adj[cIdx].filter((e) => e.order === 1 && g.atoms[e.to].element !== 'H');
  const oNeighbors = singleNeighbors.filter((e) => g.atoms[e.to].element === 'O');
  const nNeighbors = singleNeighbors.filter((e) => g.atoms[e.to].element === 'N');
  if (oNeighbors.length >= 2) return 'carbonate';
  if (oNeighbors.length === 1) {
    const oIdx = oNeighbors[0].to;
    const oCarbonNeighbors = g.adj[oIdx].filter((e) => e.to !== cIdx && g.atoms[e.to].element !== 'H');
    return oCarbonNeighbors.length === 0 ? 'acid' : 'ester';
  }
  if (nNeighbors.length >= 1) return 'amide';
  if (hCount >= 1) return 'aldehyde';
  return 'ketone';
}

function isEsterOxygen(g: MolGraph, oIdx: number): boolean {
  if (g.atoms[oIdx].element !== 'O') return false;
  return g.adj[oIdx].some((e) => e.order === 1 && isCarbonylCarbon(g, e.to));
}

function isAmideNitrogen(g: MolGraph, nIdx: number): boolean {
  if (g.atoms[nIdx].element !== 'N') return false;
  return g.adj[nIdx].some((e) => e.order === 1 && isCarbonylCarbon(g, e.to));
}

function isNitroNitrogen(g: MolGraph, nIdx: number): boolean {
  if (g.atoms[nIdx].element !== 'N') return false;
  const oCount = g.adj[nIdx].filter((e) => g.atoms[e.to].element === 'O').length;
  return oCount >= 2;
}

function isConjugatedToCarbonyl(g: MolGraph, idx: number): boolean {
  return g.adj[idx].some((e) => isCarbonylCarbon(g, e.to));
}

/**
 * Classifies a heavy-atom substituent attached to an aromatic ring for
 * additive ortho/meta/para chemical shift increments (in ppm relative to benzene).
 */
function aromaticSubIncrements(g: MolGraph, ringAtomIdx: number, subIdx: number): {
  hOrtho: number; hMeta: number; hPara: number;
  cIpso: number; cOrtho: number; cMeta: number; cPara: number;
} {
  const el = g.atoms[subIdx].element;
  const subEdges = g.adj[subIdx].filter((e) => e.to !== ringAtomIdx && g.atoms[e.to].element !== 'H');
  const hOnSub = totalHOnAtom(g, subIdx);

  if (el === 'C') {
    if (isCarbonylCarbon(g, subIdx)) {
      const cType = classifyCarbonyl(g, subIdx);
      if (cType === 'aldehyde') {
        return { hOrtho: 0.56, hMeta: 0.22, hPara: 0.29, cIpso: 8.6, cOrtho: 1.3, cMeta: 0.6, cPara: 5.5 };
      }
      if (cType === 'acid' || cType === 'ester') {
        return { hOrtho: 0.71, hMeta: 0.11, hPara: 0.21, cIpso: 2.1, cOrtho: 1.5, cMeta: 0.0, cPara: 5.1 };
      }
      if (cType === 'amide') {
        return { hOrtho: 0.61, hMeta: 0.10, hPara: 0.17, cIpso: 5.0, cOrtho: -1.2, cMeta: 0.0, cPara: 3.4 };
      }
      // ketone
      return { hOrtho: 0.62, hMeta: 0.14, hPara: 0.21, cIpso: 9.1, cOrtho: 0.1, cMeta: 0.0, cPara: 4.2 };
    }
    if (isNitrileCarbon(g, subIdx)) {
      return { hOrtho: 0.36, hMeta: 0.18, hPara: 0.28, cIpso: -15.4, cOrtho: 3.6, cMeta: 0.6, cPara: 3.9 };
    }
    if (subEdges.filter((e) => g.atoms[e.to].element === 'F').length >= 3) {
      return { hOrtho: 0.32, hMeta: 0.14, hPara: 0.20, cIpso: 2.6, cOrtho: -3.3, cMeta: 0.5, cPara: 3.2 };
    }
    if (g.hybridization[subIdx] === 'sp2' && g.aromaticAtom[subIdx]) {
      // biphenyl / aryl
      return { hOrtho: 0.37, hMeta: 0.20, hPara: 0.10, cIpso: 13.1, cOrtho: -1.1, cMeta: 0.4, cPara: -1.2 };
    }
    if (g.hybridization[subIdx] === 'sp2') {
      // vinyl
      return { hOrtho: 0.06, hMeta: -0.03, hPara: -0.09, cIpso: 9.5, cOrtho: -2.0, cMeta: 0.2, cPara: -0.5 };
    }
    if (g.hybridization[subIdx] === 'sp') {
      // ethynyl
      return { hOrtho: 0.15, hMeta: -0.02, hPara: -0.01, cIpso: -6.1, cOrtho: 3.8, cMeta: 0.4, cPara: -0.2 };
    }
    // alkyl (CH3 vs longer)
    if (hOnSub >= 3) {
      return { hOrtho: -0.20, hMeta: -0.12, hPara: -0.22, cIpso: 8.9, cOrtho: 0.7, cMeta: -0.1, cPara: -2.9 };
    }
    return { hOrtho: -0.14, hMeta: -0.06, hPara: -0.17, cIpso: 15.6, cOrtho: -0.4, cMeta: 0.0, cPara: -2.6 };
  }
  if (el === 'O') {
    if (subEdges.length === 0) {
      // -OH
      return { hOrtho: -0.56, hMeta: -0.12, hPara: -0.45, cIpso: 26.9, cOrtho: -12.7, cMeta: 1.4, cPara: -7.3 };
    }
    if (subEdges.some((e) => isCarbonylCarbon(g, e.to))) {
      // -OCOR
      return { hOrtho: -0.25, hMeta: 0.03, hPara: -0.13, cIpso: 23.0, cOrtho: -6.4, cMeta: 1.3, cPara: -2.3 };
    }
    // -OR
    return { hOrtho: -0.37, hMeta: -0.09, hPara: -0.44, cIpso: 31.4, cOrtho: -14.4, cMeta: 1.0, cPara: -7.7 };
  }
  if (el === 'N') {
    if (isNitroNitrogen(g, subIdx)) {
      return { hOrtho: 0.95, hMeta: 0.26, hPara: 0.38, cIpso: 20.0, cOrtho: -4.8, cMeta: 0.9, cPara: 5.8 };
    }
    if (subEdges.some((e) => isCarbonylCarbon(g, e.to))) {
      // -NHCOR
      return { hOrtho: 0.12, hMeta: -0.07, hPara: -0.28, cIpso: 11.1, cOrtho: -9.9, cMeta: 0.2, cPara: -5.6 };
    }
    if (subEdges.length === 0) {
      // -NH2
      return { hOrtho: -0.75, hMeta: -0.25, hPara: -0.65, cIpso: 18.0, cOrtho: -13.3, cMeta: 0.9, cPara: -9.8 };
    }
    // -NR2 / -NHR
    return { hOrtho: -0.66, hMeta: -0.18, hPara: -0.67, cIpso: 22.6, cOrtho: -15.6, cMeta: 1.0, cPara: -11.5 };
  }
  if (el === 'F') return { hOrtho: -0.29, hMeta: -0.02, hPara: -0.23, cIpso: 34.8, cOrtho: -12.9, cMeta: 1.4, cPara: -4.5 };
  if (el === 'Cl') return { hOrtho: 0.03, hMeta: -0.02, hPara: -0.09, cIpso: 6.2, cOrtho: 0.4, cMeta: 1.3, cPara: -1.9 };
  if (el === 'Br') return { hOrtho: 0.18, hMeta: -0.08, hPara: -0.04, cIpso: -5.5, cOrtho: 3.4, cMeta: 1.7, cPara: -1.6 };
  if (el === 'I') return { hOrtho: 0.39, hMeta: -0.21, hPara: 0.00, cIpso: -32.2, cOrtho: 9.9, cMeta: 2.6, cPara: -1.4 };
  if (el === 'S') return { hOrtho: -0.08, hMeta: -0.16, hPara: -0.22, cIpso: 10.2, cOrtho: -1.8, cMeta: 0.4, cPara: -3.6 };
  return { hOrtho: 0, hMeta: 0, hPara: 0, cIpso: 0, cOrtho: 0, cMeta: 0, cPara: 0 };
}

/**
 * Computes topological equivalence classes (simplified Weisfeiler-Lehman refinement)
 * so symmetry-equivalent carbons or protons merge cleanly.
 */
function computeSymmetryClasses(g: MolGraph): string[] {
  const n = g.atoms.length;
  let labels = g.atoms.map((a, i) => {
    const r = [...g.ringSizes[i]].sort((x, y) => x - y).join('.');
    const deg = g.adj[i].filter((e) => g.atoms[e.to].element !== 'H').length;
    return `${a.element}|${g.hybridization[i]}|${g.aromaticAtom[i] ? 1 : 0}|h${totalHOnAtom(g, i)}|d${deg}|r${r}|q${a.charge ?? 0}`;
  });

  for (let iter = 0; iter < 4; iter += 1) {
    const next = labels.map((lbl, i) => {
      const nb = g.adj[i]
        .filter((e) => g.atoms[e.to].element !== 'H')
        .map((e) => `${(e.aromatic || (g.aromaticAtom[i] && g.aromaticAtom[e.to])) ? 'a' : e.order}:${labels[e.to]}`)
        .sort()
        .join(',');
      return `${lbl}(${nb})`;
    });
    // Compress strings into short stable tokens
    const map = new Map<string, string>();
    let seq = 0;
    labels = next.map((s) => {
      let id = map.get(s);
      if (!id) {
        id = `c${seq++}`;
        map.set(s, id);
      }
      return id;
    });
  }
  return labels;
}

function shooleryIncrementH(g: MolGraph, parentIdx: number, nbIdx: number): number {
  const el = g.atoms[nbIdx].element;
  const nbHeavy = g.adj[nbIdx].filter((e) => e.to !== parentIdx && g.atoms[e.to].element !== 'H');

  if (el === 'O') {
    if (nbHeavy.length === 0) return 2.32; // -OH
    if (isEsterOxygen(g, nbIdx)) return 2.95; // -OCOR
    if (nbHeavy.some((e) => g.aromaticAtom[e.to])) return 2.50; // -OAr (anisole ~3.79, phenetole ~4.03)
    return 2.25; // -OR
  }
  if (el === 'N') {
    if (isNitroNitrogen(g, nbIdx)) return 3.30; // -NO2
    if (isAmideNitrogen(g, nbIdx)) return 2.25; // -NCOR
    if (nbHeavy.length === 0) return 1.55; // -NH2
    return 1.48; // -NR2
  }
  if (el === 'F') return 3.30;
  if (el === 'Cl') return 2.35;
  if (el === 'Br') return 2.15;
  if (el === 'I') return 1.95;
  if (el === 'S') return 1.45;
  if (el === 'P') return 1.15;
  if (el === 'Si') return -0.60;
  if (el === 'C') {
    if (isCarbonylCarbon(g, nbIdx)) {
      const cType = classifyCarbonyl(g, nbIdx);
      if (cType === 'aldehyde') return 1.15;
      if (cType === 'acid' || cType === 'ester') return 1.20;
      if (cType === 'amide') return 1.18;
      return 1.28; // ketone (matches butan-2-one CH3CO ~2.14 ppm)
    }
    if (isNitrileCarbon(g, nbIdx)) return 1.25;
    if (g.aromaticAtom[nbIdx]) return 1.42; // benzylic
    if (g.hybridization[nbIdx] === 'sp2') return 0.90; // allylic
    if (g.hybridization[nbIdx] === 'sp') return 1.05; // propargylic
    // Plain alkyl carbon: small β effect if electronegative group sits on it.
    // Attenuate β-heteroatom deshielding when parent is an α-hetero CH2 next to a branched β-carbon
    // (e.g. X-CH2-CH(OH)-R) to avoid double-counting inductive shift and colliding with CH(OH).
    const parentHasAlphaHetero = g.adj[parentIdx].some((e) => (
      e.to !== nbIdx && ['O', 'N', 'F', 'Cl', 'Br', 'I'].includes(g.atoms[e.to].element)
    ));
    const betaIsBranched = nbHeavy.filter((e) => g.atoms[e.to].element === 'C').length >= 1;
    const damp = parentHasAlphaHetero && betaIsBranched && totalHOnAtom(g, parentIdx) === 2 ? 0.22 : 1.0;
    let beta = 0.08;
    for (const bEdge of nbHeavy) {
      const bEl = g.atoms[bEdge.to].element;
      if (bEl === 'O') beta += (isEsterOxygen(g, bEdge.to) ? 0.42 : 0.28) * damp;
      else if (bEl === 'N') beta += (isNitroNitrogen(g, bEdge.to) ? 0.65 : 0.18) * damp;
      else if (bEl === 'Cl' || bEl === 'Br' || bEl === 'F') beta += 0.36 * damp;
      else if (bEl === 'C' && isCarbonylCarbon(g, bEdge.to)) beta += 0.25;
      else if (bEl === 'C' && g.aromaticAtom[bEdge.to]) beta += 0.22;
    }
    return beta;
  }
  return 0.0;
}

function alkeneSubIncrementsH(g: MolGraph, selfIdx: number, subIdx: number): {
  gem: number; cis: number; trans: number;
} {
  const el = g.atoms[subIdx].element;
  if (el === 'C') {
    if (isCarbonylCarbon(g, subIdx)) {
      const cType = classifyCarbonyl(g, subIdx);
      if (cType === 'aldehyde') return { gem: 1.02, cis: 0.95, trans: 1.17 };
      if (cType === 'acid') return { gem: 0.80, cis: 0.98, trans: 0.32 };
      if (cType === 'ester') return { gem: 0.78, cis: 1.01, trans: 0.46 };
      if (cType === 'amide') return { gem: 1.37, cis: 0.98, trans: 0.46 };
      return { gem: 1.10, cis: 1.12, trans: 0.87 };
    }
    if (isNitrileCarbon(g, subIdx)) return { gem: 0.27, cis: 0.75, trans: 0.55 };
    if (g.aromaticAtom[subIdx]) return { gem: 1.38, cis: 0.36, trans: -0.07 };
    if (g.hybridization[subIdx] === 'sp2') return { gem: 1.00, cis: -0.08, trans: -0.07 };
    if (g.hybridization[subIdx] === 'sp') return { gem: 0.47, cis: 0.38, trans: 0.12 };
    // Check if alkyl bears O/Cl/Br
    const hasEwg = g.adj[subIdx].some((e) => e.to !== selfIdx && ['O', 'N', 'Cl', 'Br', 'F'].includes(g.atoms[e.to].element));
    return hasEwg
      ? { gem: 0.64, cis: 0.02, trans: -0.05 }
      : { gem: 0.45, cis: -0.22, trans: -0.28 };
  }
  if (el === 'O') {
    return isEsterOxygen(g, subIdx)
      ? { gem: 2.09, cis: -0.40, trans: -0.67 }
      : { gem: 1.22, cis: -1.07, trans: -1.21 };
  }
  if (el === 'N') {
    return isNitroNitrogen(g, subIdx)
      ? { gem: 1.87, cis: 1.30, trans: 0.62 }
      : { gem: 0.80, cis: -1.26, trans: -1.21 };
  }
  if (el === 'Cl') return { gem: 1.08, cis: 0.18, trans: 0.13 };
  if (el === 'Br') return { gem: 1.07, cis: 0.45, trans: 0.55 };
  if (el === 'I') return { gem: 1.14, cis: 0.81, trans: 0.88 };
  if (el === 'F') return { gem: 1.54, cis: -0.40, trans: -1.02 };
  if (el === 'S') return { gem: 1.11, cis: -0.29, trans: -0.13 };
  return { gem: 0, cis: 0, trans: 0 };
}

function isStereogenicCenter(g: MolGraph, idx: number, symClasses: string[]): boolean {
  if (g.atoms[idx].element !== 'C' || g.hybridization[idx] !== 'sp3') return false;
  if (g.adj[idx].some((e) => e.kind === 'wedge' || e.kind === 'hash')) return true;
  const heavyNb = g.adj[idx].filter((e) => g.atoms[e.to].element !== 'H');
  const hCount = totalHOnAtom(g, idx);
  if (hCount > 1) return false;
  const tokens = heavyNb.map((e) => symClasses[e.to]);
  if (hCount === 1) tokens.push('__H__');
  if (tokens.length !== 4) return false;
  return new Set(tokens).size === 4;
}

function getHoseCodesForAtom(g: MolGraph, idx: number, maxSpheres = 4): string[] {
  return computeHoseCodes({
    elements: g.atoms.map((a) => a.element),
    hybridization: g.hybridization,
    aromatic: g.aromaticAtom,
    hCounts: g.atoms.map((_, i) => totalHOnAtom(g, i)),
    adj: g.adj,
  }, idx, maxSpheres);
}

/** Shortest graph distance within a given set of aromatic ring atoms. */
function ringGraphDistance(g: MolGraph, allowed: Set<number>, start: number, target: number): number {
  if (start === target) return 0;
  const visited = new Set<number>([start]);
  const queue: Array<{ v: number; d: number }> = [{ v: start, d: 0 }];
  while (queue.length) {
    const { v, d } = queue.shift()!;
    for (const e of g.adj[v]) {
      if (!allowed.has(e.to) || visited.has(e.to)) continue;
      if (e.to === target) return d + 1;
      visited.add(e.to);
      queue.push({ v: e.to, d: d + 1 });
    }
  }
  return 99;
}

/**
 * Exact experimental base shifts for common heterocycles and fused aromatics (CDCl3).
 */
function lookupHeteroOrFusedBase(
  g: MolGraph,
  idx: number,
  nucleus: NmrNucleus,
): { delta: number; label: string; js?: NmrCoupling[]; ringNodes: number[] } | null {
  const aromRings = g.rings.filter((r) => r.every((v) => g.aromaticAtom[v]));
  const containing = aromRings.filter((r) => r.includes(idx));
  if (containing.length === 0) return null;

  const rings6 = aromRings.filter((r) => r.length === 6);
  const rings5 = aromRings.filter((r) => r.length === 5);

  // Check fused 6+6 systems (naphthalene, quinoline)
  for (const rA of rings6) {
    if (!rA.includes(idx)) continue;
    for (const rB of rings6) {
      if (rA === rB) continue;
      const shared = rA.filter((v) => rB.includes(v));
      if (shared.length !== 2) continue;
      const fusedSet = new Set([...rA, ...rB]);
      const fusedNodes = Array.from(fusedSet);
      const nAtoms = fusedNodes.filter((v) => g.atoms[v].element === 'N');
      const isBridge = shared.includes(idx);

      if (nAtoms.length === 0) {
        // Naphthalene
        if (isBridge) return nucleus === '13C' ? { delta: 133.5, label: 'C(Naph)', ringNodes: fusedNodes } : null;
        const dBridge = Math.min(ringGraphDistance(g, fusedSet, idx, shared[0]), ringGraphDistance(g, fusedSet, idx, shared[1]));
        if (dBridge === 1) {
          return nucleus === '1H'
            ? { delta: 7.84, label: 'Naph-α', js: [{ coupling: 8.2, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes }
            : { delta: 127.9, label: 'C-α(Naph)', ringNodes: fusedNodes };
        }
        return nucleus === '1H'
          ? { delta: 7.48, label: 'Naph-β', js: [{ coupling: 7.6, multiplicity: 't', pathLength: 3 }], ringNodes: fusedNodes }
          : { delta: 125.8, label: 'C-β(Naph)', ringNodes: fusedNodes };
      }

      if (nAtoms.length === 1) {
        // Quinoline
        const nIdx = nAtoms[0];
        const dN = ringGraphDistance(g, fusedSet, idx, nIdx);
        const inPyridineRing = rA.includes(nIdx);
        if (inPyridineRing && !isBridge) {
          if (dN === 1) {
            return nucleus === '1H'
              ? { delta: 8.91, label: 'Quin-2', js: [{ coupling: 4.2, multiplicity: 'd', pathLength: 3 }, { coupling: 1.7, multiplicity: 'd', pathLength: 4 }], ringNodes: fusedNodes }
              : { delta: 150.3, label: 'C2(Quin)', ringNodes: fusedNodes };
          }
          if (dN === 2) {
            return nucleus === '1H'
              ? { delta: 7.39, label: 'Quin-3', js: [{ coupling: 8.3, multiplicity: 'd', pathLength: 3 }, { coupling: 4.2, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes }
              : { delta: 121.0, label: 'C3(Quin)', ringNodes: fusedNodes };
          }
          return nucleus === '1H'
            ? { delta: 8.15, label: 'Quin-4', js: [{ coupling: 8.3, multiplicity: 'd', pathLength: 3 }, { coupling: 1.5, multiplicity: 'd', pathLength: 4 }], ringNodes: fusedNodes }
            : { delta: 136.0, label: 'C4(Quin)', ringNodes: fusedNodes };
        }
        if (isBridge) {
          const nextToN = g.adj[idx].some((e) => e.to === nIdx);
          return nucleus === '13C'
            ? { delta: nextToN ? 148.3 : 128.3, label: 'C(Quin)', ringNodes: fusedNodes }
            : null;
        }
        // Benzene ring side of quinoline
        const dBridge = Math.min(ringGraphDistance(g, fusedSet, idx, shared[0]), ringGraphDistance(g, fusedSet, idx, shared[1]));
        if (dN === 2) return nucleus === '1H' ? { delta: 8.11, label: 'Quin-8', js: [{ coupling: 8.4, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes } : { delta: 129.4, label: 'C8(Quin)', ringNodes: fusedNodes };
        if (dBridge === 1) return nucleus === '1H' ? { delta: 7.81, label: 'Quin-5', js: [{ coupling: 8.1, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes } : { delta: 127.7, label: 'C5(Quin)', ringNodes: fusedNodes };
        return nucleus === '1H'
          ? { delta: 7.62, label: 'Quin-Ar', js: [{ coupling: 7.5, multiplicity: 't', pathLength: 3 }], ringNodes: fusedNodes }
          : { delta: 127.9, label: 'C(Quin)', ringNodes: fusedNodes };
      }
    }
  }

  // Check fused 6+5 system (indole / benzofuran / benzothiophene)
  for (const r6 of rings6) {
    for (const r5 of rings5) {
      const shared = r6.filter((v) => r5.includes(v));
      if (shared.length !== 2) continue;
      if (!r6.includes(idx) && !r5.includes(idx)) continue;
      const hetero5 = r5.find((v) => g.atoms[v].element === 'N' || g.atoms[v].element === 'O' || g.atoms[v].element === 'S');
      if (hetero5 === undefined) continue;
      const hEl = g.atoms[hetero5].element;
      const fusedSet = new Set([...r6, ...r5]);
      const fusedNodes = Array.from(fusedSet);
      const isBridge = shared.includes(idx);
      const nextToH = g.adj[idx].some((e) => e.to === hetero5);

      if (hEl === 'N') {
        if (r5.includes(idx) && !isBridge) {
          if (nextToH) {
            return nucleus === '1H'
              ? { delta: 7.22, label: 'Ind-2', js: [{ coupling: 3.1, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes }
              : { delta: 124.5, label: 'C2(Ind)', ringNodes: fusedNodes };
          }
          return nucleus === '1H'
            ? { delta: 6.55, label: 'Ind-3', js: [{ coupling: 3.1, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes }
            : { delta: 102.6, label: 'C3(Ind)', ringNodes: fusedNodes };
        }
        if (isBridge) {
          return nucleus === '13C'
            ? { delta: nextToH ? 135.8 : 127.9, label: 'C(Ind)', ringNodes: fusedNodes }
            : null;
        }
        const dH = ringGraphDistance(g, fusedSet, idx, hetero5);
        if (dH === 2) return nucleus === '1H' ? { delta: 7.40, label: 'Ind-7', js: [{ coupling: 8.0, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes } : { delta: 111.1, label: 'C7(Ind)', ringNodes: fusedNodes };
        if (g.adj[idx].some((e) => shared.includes(e.to))) return nucleus === '1H' ? { delta: 7.64, label: 'Ind-4', js: [{ coupling: 7.9, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes } : { delta: 120.8, label: 'C4(Ind)', ringNodes: fusedNodes };
        return nucleus === '1H'
          ? { delta: 7.15, label: 'Ind-Ar', js: [{ coupling: 7.5, multiplicity: 't', pathLength: 3 }], ringNodes: fusedNodes }
          : { delta: 120.9, label: 'C(Ind)', ringNodes: fusedNodes };
      }

      if (hEl === 'O') {
        // Benzofuran
        if (r5.includes(idx) && !isBridge) {
          if (nextToH) {
            return nucleus === '1H'
              ? { delta: 7.63, label: 'BFu-2', js: [{ coupling: 2.2, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes }
              : { delta: 145.0, label: 'C2(BFu)', ringNodes: fusedNodes };
          }
          return nucleus === '1H'
            ? { delta: 6.76, label: 'BFu-3', js: [{ coupling: 2.2, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes }
            : { delta: 106.6, label: 'C3(BFu)', ringNodes: fusedNodes };
        }
        if (isBridge) {
          return nucleus === '13C'
            ? { delta: nextToH ? 155.1 : 127.5, label: 'C(BFu)', ringNodes: fusedNodes }
            : null;
        }
        const dH = ringGraphDistance(g, fusedSet, idx, hetero5);
        if (dH === 2) return nucleus === '1H' ? { delta: 7.52, label: 'BFu-7', js: [{ coupling: 8.1, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes } : { delta: 111.4, label: 'C7(BFu)', ringNodes: fusedNodes };
        if (g.adj[idx].some((e) => shared.includes(e.to))) return nucleus === '1H' ? { delta: 7.60, label: 'BFu-4', js: [{ coupling: 7.7, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes } : { delta: 121.2, label: 'C4(BFu)', ringNodes: fusedNodes };
        return nucleus === '1H'
          ? { delta: 7.26, label: 'BFu-Ar', js: [{ coupling: 7.5, multiplicity: 't', pathLength: 3 }], ringNodes: fusedNodes }
          : { delta: 123.5, label: 'C(BFu)', ringNodes: fusedNodes };
      }

      if (hEl === 'S') {
        // Benzothiophene
        if (r5.includes(idx) && !isBridge) {
          if (nextToH) {
            return nucleus === '1H'
              ? { delta: 7.42, label: 'BTh-2', js: [{ coupling: 5.5, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes }
              : { delta: 126.3, label: 'C2(BTh)', ringNodes: fusedNodes };
          }
          return nucleus === '1H'
            ? { delta: 7.34, label: 'BTh-3', js: [{ coupling: 5.5, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes }
            : { delta: 123.9, label: 'C3(BTh)', ringNodes: fusedNodes };
        }
        if (isBridge) {
          return nucleus === '13C'
            ? { delta: nextToH ? 139.8 : 139.6, label: 'C(BTh)', ringNodes: fusedNodes }
            : null;
        }
        const dH = ringGraphDistance(g, fusedSet, idx, hetero5);
        if (dH === 2) return nucleus === '1H' ? { delta: 7.87, label: 'BTh-7', js: [{ coupling: 7.9, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes } : { delta: 122.5, label: 'C7(BTh)', ringNodes: fusedNodes };
        if (g.adj[idx].some((e) => shared.includes(e.to))) return nucleus === '1H' ? { delta: 7.81, label: 'BTh-4', js: [{ coupling: 7.8, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes } : { delta: 123.7, label: 'C4(BTh)', ringNodes: fusedNodes };
        return nucleus === '1H'
          ? { delta: 7.35, label: 'BTh-Ar', js: [{ coupling: 7.4, multiplicity: 't', pathLength: 3 }], ringNodes: fusedNodes }
          : { delta: 124.2, label: 'C(BTh)', ringNodes: fusedNodes };
      }
    }
  }

  // Monocyclic 6-membered heteroaromatics (pyridine, pyrimidine)
  const ring6 = containing.find((r) => r.length === 6);
  if (ring6) {
    const rSet = new Set(ring6);
    const nPositions = ring6.filter((v) => g.atoms[v].element === 'N');
    if (nPositions.length === 1) {
      const d = ringGraphDistance(g, rSet, idx, nPositions[0]);
      if (d === 1) {
        return nucleus === '1H'
          ? { delta: 8.62, label: 'Py-α', js: [{ coupling: 4.9, multiplicity: 'd', pathLength: 3 }, { coupling: 1.7, multiplicity: 'd', pathLength: 4 }], ringNodes: ring6 }
          : { delta: 149.9, label: 'C-α(Py)', ringNodes: ring6 };
      }
      if (d === 2) {
        return nucleus === '1H'
          ? { delta: 7.28, label: 'Py-β', js: [{ coupling: 7.7, multiplicity: 'd', pathLength: 3 }, { coupling: 4.9, multiplicity: 'd', pathLength: 3 }], ringNodes: ring6 }
          : { delta: 123.8, label: 'C-β(Py)', ringNodes: ring6 };
      }
      return nucleus === '1H'
        ? { delta: 7.68, label: 'Py-γ', js: [{ coupling: 7.7, multiplicity: 't', pathLength: 3 }, { coupling: 1.8, multiplicity: 't', pathLength: 4 }], ringNodes: ring6 }
        : { delta: 135.9, label: 'C-γ(Py)', ringNodes: ring6 };
    }
    if (nPositions.length === 2) {
      const dMin = Math.min(...nPositions.map((np) => ringGraphDistance(g, rSet, idx, np)));
      const dMax = Math.max(...nPositions.map((np) => ringGraphDistance(g, rSet, idx, np)));
      if (dMin === 1 && dMax === 1) {
        return nucleus === '1H'
          ? { delta: 9.26, label: 'Pym-2', js: [], ringNodes: ring6 }
          : { delta: 158.8, label: 'C2(Pym)', ringNodes: ring6 };
      }
      if (dMin === 1) {
        return nucleus === '1H'
          ? { delta: 8.78, label: 'Pym-4/6', js: [{ coupling: 5.0, multiplicity: 'd', pathLength: 3 }], ringNodes: ring6 }
          : { delta: 156.9, label: 'C4/6(Pym)', ringNodes: ring6 };
      }
      return nucleus === '1H'
        ? { delta: 7.36, label: 'Pym-5', js: [{ coupling: 5.0, multiplicity: 't', pathLength: 3 }], ringNodes: ring6 }
        : { delta: 121.9, label: 'C5(Pym)', ringNodes: ring6 };
    }
  }

  // Monocyclic 5-membered heteroaromatics (furan, thiophene, pyrrole, imidazole)
  const ring5 = containing.find((r) => r.length === 5);
  if (ring5) {
    const rSet = new Set(ring5);
    const heteros = ring5.filter((v) => g.atoms[v].element !== 'C');
    if (heteros.length === 1) {
      const hEl = g.atoms[heteros[0]].element;
      const isAlpha = ringGraphDistance(g, rSet, idx, heteros[0]) === 1;
      if (hEl === 'O') {
        return isAlpha
          ? (nucleus === '1H' ? { delta: 7.42, label: 'Fur-α', js: [{ coupling: 1.8, multiplicity: 'd', pathLength: 3 }], ringNodes: ring5 } : { delta: 142.8, label: 'C-α(Fur)', ringNodes: ring5 })
          : (nucleus === '1H' ? { delta: 6.37, label: 'Fur-β', js: [{ coupling: 3.3, multiplicity: 'd', pathLength: 3 }, { coupling: 1.8, multiplicity: 'd', pathLength: 3 }], ringNodes: ring5 } : { delta: 109.6, label: 'C-β(Fur)', ringNodes: ring5 });
      }
      if (hEl === 'S') {
        return isAlpha
          ? (nucleus === '1H' ? { delta: 7.31, label: 'Thi-α', js: [{ coupling: 4.9, multiplicity: 'd', pathLength: 3 }], ringNodes: ring5 } : { delta: 125.2, label: 'C-α(Thi)', ringNodes: ring5 })
          : (nucleus === '1H' ? { delta: 7.10, label: 'Thi-β', js: [{ coupling: 4.9, multiplicity: 'd', pathLength: 3 }, { coupling: 3.5, multiplicity: 'd', pathLength: 3 }], ringNodes: ring5 } : { delta: 127.0, label: 'C-β(Thi)', ringNodes: ring5 });
      }
      if (hEl === 'N') {
        return isAlpha
          ? (nucleus === '1H' ? { delta: 6.72, label: 'Pyr-α', js: [{ coupling: 2.6, multiplicity: 'd', pathLength: 3 }], ringNodes: ring5 } : { delta: 118.4, label: 'C-α(Pyr)', ringNodes: ring5 })
          : (nucleus === '1H' ? { delta: 6.23, label: 'Pyr-β', js: [{ coupling: 3.4, multiplicity: 'd', pathLength: 3 }], ringNodes: ring5 } : { delta: 107.7, label: 'C-β(Pyr)', ringNodes: ring5 });
      }
    }
    if (heteros.length === 2 && heteros.every((v) => g.atoms[v].element === 'N')) {
      const betweenN = heteros.every((nv) => ringGraphDistance(g, rSet, idx, nv) === 1);
      return betweenN
        ? (nucleus === '1H' ? { delta: 7.72, label: 'Im-2', js: [], ringNodes: ring5 } : { delta: 135.4, label: 'C2(Im)', ringNodes: ring5 })
        : (nucleus === '1H' ? { delta: 7.12, label: 'Im-4/5', js: [], ringNodes: ring5 } : { delta: 122.0, label: 'C4/5(Im)', ringNodes: ring5 });
    }
  }

  return null;
}

function multLetterForCount(n: number): string {
  if (n <= 0) return '';
  if (n === 1) return 'd';
  if (n === 2) return 't';
  if (n === 3) return 'q';
  if (n === 4) return 'p';
  if (n === 5) return 'sext';
  if (n === 6) return 'sept';
  return 'm';
}

function isHeteroSp3Carbon(g: MolGraph, idx: number): boolean {
  return g.adj[idx].some((e) => ['O', 'N', 'F', 'Cl', 'Br', 'S'].includes(g.atoms[e.to].element));
}

function isDiastereotopicCH2(g: MolGraph, idx: number, symClasses: string[]): boolean {
  if (g.atoms[idx].element !== 'C' || g.hybridization[idx] !== 'sp3') return false;
  if (totalHOnAtom(g, idx) !== 2) return false;
  return g.adj[idx].some((e) => isStereogenicCenter(g, e.to, symClasses));
}

function diastereotopicParams(hasHetero: boolean): { gemJ: number; deltaSplit: number; jA: number; jB: number } {
  return hasHetero
    ? { gemJ: 9.2, deltaSplit: 0.08, jA: 3.2, jB: 7.5 }
    : { gemJ: 13.5, deltaSplit: 0.11, jA: 5.0, jB: 8.4 };
}

/** Reciprocal 3J coupling constant between two bonded sp3 carbons (symmetric in a, b). */
function vicinalJBetweenSp3(g: MolGraph, a: number, b: number): number {
  const aHet = isHeteroSp3Carbon(g, a);
  const bHet = isHeteroSp3Carbon(g, b);
  if (aHet && bHet) return 6.4;
  if (g.ringSizes[a].length > 0 || g.ringSizes[b].length > 0) return 7.6;
  const aH = totalHOnAtom(g, a);
  const bH = totalHOnAtom(g, b);
  if ((aH === 3 && bH === 1 && bHet) || (bH === 3 && aH === 1 && aHet)) return 6.3;
  return 7.1;
}

interface ProtonSignalDraft {
  delta: number;
  js: NmrCoupling[];
  multiplicity: string;
  label: string;
  exchangeable?: boolean;
  diastereotopic?: boolean;
  hoseSphere?: number;
  /** For diastereotopic CH2 or terminal =CH2 signals, emits a pair of 1H signals (`a` and `b`). */
  subRole?: 'a' | 'b';
  /** Optional explicit pair of inequivalent 1H signals (e.g. terminal alkene =CH2 trans/cis). */
  pair?: [ProtonSignalDraft, ProtonSignalDraft];
}

function predictProtonDeltaAndJs(
  g: MolGraph,
  idx: number,
  symClasses: string[],
  includeExchangeable: boolean,
  solvent: NmrSolvent,
  firstOrderOnly = false,
): ProtonSignalDraft | null {
  const el = g.atoms[idx].element;
  const hCount = totalHOnAtom(g, idx);
  if (hCount <= 0) return null;

  const solOff = NMR_SOLVENTS[solvent].deltaOffset1H;
  const heavyNb = g.adj[idx].filter((e) => g.atoms[e.to].element !== 'H');

  // Exchangeable protons (OH, NH, SH) — omitted by default to match nmrdb.org (C-H only),
  // and suppressed in protic deuterated solvents (D₂O, CD₃OD) due to rapid H/D exchange.
  if (el === 'O' || el === 'N' || el === 'S') {
    if (!includeExchangeable) return null;
    if (solvent === 'D2O' || solvent === 'MeOD') return null;
  }
  if (el === 'O') {
    if (heavyNb.length === 1) {
      const nb = heavyNb[0].to;
      if (isCarbonylCarbon(g, nb)) {
        return { delta: 11.4 + solOff.cooh, js: [], multiplicity: 'br s', label: 'COOH', exchangeable: true };
      }
      if (g.aromaticAtom[nb]) {
        return { delta: 5.5 + solOff.arOh, js: [], multiplicity: 'br s', label: 'Ar-OH', exchangeable: true };
      }
      return { delta: 2.6 + solOff.oh, js: [], multiplicity: 'br s', label: 'OH', exchangeable: true };
    }
    return { delta: 4.7, js: [], multiplicity: 'br s', label: 'H₂O', exchangeable: true };
  }
  if (el === 'N') {
    if (heavyNb.some((e) => isCarbonylCarbon(g, e.to))) {
      return { delta: 7.4 + solOff.conh, js: [], multiplicity: 'br s', label: 'CONH', exchangeable: true };
    }
    if (heavyNb.some((e) => g.aromaticAtom[e.to])) {
      return { delta: 4.0 + solOff.nh, js: [], multiplicity: 'br s', label: 'Ar-NH', exchangeable: true };
    }
    return { delta: 1.8 + solOff.nh, js: [], multiplicity: 'br s', label: 'NH', exchangeable: true };
  }
  if (el === 'S') {
    const isAr = heavyNb.some((e) => g.aromaticAtom[e.to]);
    return { delta: isAr ? 3.5 : 1.5, js: [], multiplicity: 'br s', label: 'SH', exchangeable: true };
  }
  if (el !== 'C') return null;

  // Attempt high-specificity hierarchical HOSE lookup (sphere >= 2)
  const hoseHit = lookupHoseShift(getHoseCodesForAtom(g, idx, 4), '1H', 2);

  // Aldehyde H
  if (isCarbonylCarbon(g, idx) && hCount >= 1) {
    const vicC = heavyNb.find((e) => g.atoms[e.to].element === 'C' && g.hybridization[e.to] === 'sp3');
    const vicH = vicC ? totalHOnAtom(g, vicC.to) : 0;
    const js = vicH > 0 ? [{ coupling: 2.2, multiplicity: multLetterForCount(vicH), pathLength: 3 }] : [];
    const baseDelta = hoseHit ? hoseHit.delta : (heavyNb.some((e) => g.aromaticAtom[e.to]) ? 10.02 : 9.78);
    return {
      delta: baseDelta + solOff.aldehyde,
      js,
      multiplicity: inferMultiplicityFromJs(js, '1H'),
      label: hoseHit?.label ?? 'CHO',
      hoseSphere: hoseHit?.sphere,
    };
  }

  // Aromatic ring proton (check heterocycles / fused rings first, then substituted benzene)
  if (g.aromaticAtom[idx]) {
    const hetFused = lookupHeteroOrFusedBase(g, idx, '1H');
    if (hetFused) {
      let delta = hetFused.delta;
      const rSet = new Set(hetFused.ringNodes);
      // Add substituent increments if ring carries exocyclic substituents
      for (const node of hetFused.ringNodes) {
        const subs = g.adj[node].filter((e) => !rSet.has(e.to) && g.atoms[e.to].element !== 'H');
        if (!subs.length) continue;
        const dist = ringGraphDistance(g, rSet, idx, node);
        if (dist < 1 || dist > 3) continue;
        for (const s of subs) {
          const inc = aromaticSubIncrements(g, node, s.to);
          if (dist === 1) delta += inc.hOrtho;
          else if (dist === 2) delta += inc.hMeta;
          else if (dist === 3) delta += inc.hPara;
        }
      }
      const js = hetFused.js ?? [];
      return {
        delta: Math.max(5.5, Math.min(9.9, delta + solOff.aromatic)),
        js,
        multiplicity: inferMultiplicityFromJs(js, '1H'),
        label: hetFused.label,
      };
    }

    const ring6 = g.rings.find((r) => r.length === 6 && r.includes(idx));
    if (ring6) {
      let delta = hoseHit ? hoseHit.delta : 7.26;
      const pos = ring6.indexOf(idx);
      if (!hoseHit) {
        for (let d = 1; d <= 5; d += 1) {
          const other = ring6[(pos + d) % 6];
          const dist = Math.min(d, 6 - d);
          const subs = g.adj[other].filter((e) => !ring6.includes(e.to) && g.atoms[e.to].element !== 'H');
          for (const s of subs) {
            const inc = aromaticSubIncrements(g, other, s.to);
            if (dist === 1) delta += inc.hOrtho;
            else if (dist === 2) delta += inc.hMeta;
            else if (dist === 3) delta += inc.hPara;
          }
        }
      }
      const symSelf = symClasses[idx];
      const isDiffH = (v: number) => g.atoms[v].element === 'C' && totalHOnAtom(g, v) > 0 && symClasses[v] !== symSelf;
      const orthoHCount = [ring6[(pos + 1) % 6], ring6[(pos + 5) % 6]].filter(isDiffH).length;
      const metaHCount = [ring6[(pos + 2) % 6], ring6[(pos + 4) % 6]].filter(isDiffH).length;
      const paraHCount = isDiffH(ring6[(pos + 3) % 6]) ? 1 : 0;
      const js: NmrCoupling[] = [];
      // Symmetric long-range aromatic couplings (3J ortho ~8.0 Hz, 4J meta ~1.4 Hz, 5J para ~0.5 Hz)
      // skipping magnetically equivalent ring positions (fixes benzene s, 6H and p-xylene s, 4H)
      if (orthoHCount === 1) js.push({ coupling: 8.0, multiplicity: 'd', pathLength: 3 });
      else if (orthoHCount === 2) js.push({ coupling: 7.7, multiplicity: 't', pathLength: 3 });
      if (metaHCount === 1) js.push({ coupling: 1.4, multiplicity: 'd', pathLength: 4 });
      else if (metaHCount === 2) js.push({ coupling: 1.4, multiplicity: 't', pathLength: 4 });
      if (paraHCount === 1 && orthoHCount >= 1) js.push({ coupling: 0.5, multiplicity: 'd', pathLength: 5 });
      return {
        delta: Math.max(5.8, Math.min(9.6, delta + solOff.aromatic)),
        js,
        multiplicity: inferMultiplicityFromJs(js, '1H'),
        label: hoseHit?.label ?? 'Ar-H',
        hoseSphere: hoseHit?.sphere,
      };
    }
  }

  // Alkene proton (Pascual-Meier-Simon)
  if (g.hybridization[idx] === 'sp2') {
    const doubleEdge = heavyNb.find((e) => e.order === 2 && g.atoms[e.to].element === 'C');
    if (doubleEdge) {
      const partnerIdx = doubleEdge.to;
      let delta = 5.25;
      const selfSubs = heavyNb.filter((e) => e.to !== partnerIdx);
      for (const s of selfSubs) {
        delta += alkeneSubIncrementsH(g, idx, s.to).gem;
      }
      const partnerSubs = g.adj[partnerIdx].filter((e) => e.to !== idx && g.atoms[e.to].element !== 'H');
      const js: NmrCoupling[] = [];
      const partnerH = totalHOnAtom(g, partnerIdx);
      if (partnerSubs.length === 2) {
        const inc0 = alkeneSubIncrementsH(g, partnerIdx, partnerSubs[0].to);
        const inc1 = alkeneSubIncrementsH(g, partnerIdx, partnerSubs[1].to);
        delta += (inc0.cis + inc1.trans + inc0.trans + inc1.cis) / 2;
      } else if (partnerSubs.length === 1) {
        const inc = alkeneSubIncrementsH(g, partnerIdx, partnerSubs[0].to);
        // Terminal monosubstituted =CH2 (e.g. styrene, methyl acrylate): emit distinct H_trans and H_cis 1H dd signals
        if (hCount === 2 && selfSubs.length === 0 && partnerH === 1) {
          const dTrans = Math.max(4.0, Math.min(9.0, 5.25 + inc.cis + solOff.alkene));
          const dCis = Math.max(4.0, Math.min(9.0, 5.25 + inc.trans + solOff.alkene));
          const hiD = Math.max(dTrans, dCis);
          const loD = Math.min(dTrans, dCis);
          const hiIsTrans = dTrans >= dCis;
          const makeTerm = (dVal: number, isTransH: boolean, role: 'a' | 'b'): ProtonSignalDraft => {
            const termJs: NmrCoupling[] = [
              { coupling: isTransH ? 17.3 : 10.5, multiplicity: 'd', pathLength: 3 },
              { coupling: 1.5, multiplicity: 'd', pathLength: 2 },
            ];
            return {
              delta: dVal,
              js: termJs,
              multiplicity: 'dd',
              label: isTransH ? '=CH₂ (trans)' : '=CH₂ (cis)',
              subRole: role,
            };
          };
          const draftA = makeTerm(hiD, hiIsTrans, 'a');
          const draftB = makeTerm(loD, !hiIsTrans, 'b');
          return { ...draftA, delta: (hiD + loD) / 2, pair: [draftA, draftB] };
        }
        const isTrans = detectAlkeneTrans(g.atoms, idx, partnerIdx, selfSubs[0]?.to, partnerSubs[0].to);
        if (isTrans === true) {
          delta += inc.cis;
          if (partnerH === 1) js.push({ coupling: 15.2, multiplicity: 'd', pathLength: 3 });
        } else if (isTrans === false) {
          delta += inc.trans;
          if (partnerH === 1) js.push({ coupling: 10.2, multiplicity: 'd', pathLength: 3 });
        } else {
          delta += (inc.cis + inc.trans) / 2;
          if (partnerH === 1) js.push({ coupling: 12.8, multiplicity: 'd', pathLength: 3 });
        }
      } else if (partnerH === 2) {
        js.push({ coupling: 17.3, multiplicity: 'd', pathLength: 3 });
        js.push({ coupling: 10.5, multiplicity: 'd', pathLength: 3 });
      }
      // Also capture allylic 3J with an adjacent sp3 CHn substituent on the same alkene carbon
      for (const s of selfSubs) {
        if (g.atoms[s.to].element === 'C' && g.hybridization[s.to] === 'sp3') {
          const vh = totalHOnAtom(g, s.to);
          if (vh > 0) js.push({ coupling: 6.4, multiplicity: multLetterForCount(vh), pathLength: 3 });
        }
      }
      return {
        delta: Math.max(4.0, Math.min(9.0, delta + solOff.alkene)),
        js,
        multiplicity: inferMultiplicityFromJs(js, '1H'),
        label: '=CH',
      };
    }
  }

  // Terminal alkyne proton (higher shift when conjugated with an aryl ring, e.g. phenylacetylene ~3.08 ppm)
  if (g.hybridization[idx] === 'sp') {
    const tripleEdge = heavyNb.find((e) => e.order >= 3);
    const conjAr = tripleEdge
      ? g.adj[tripleEdge.to].some((e) => e.to !== idx && g.aromaticAtom[e.to])
      : false;
    const baseDelta = conjAr ? 3.08 : (hoseHit ? hoseHit.delta : 2.35);
    return { delta: baseDelta + solOff.aliphatic, js: [], multiplicity: 's', label: '≡CH', hoseSphere: conjAr ? undefined : hoseHit?.sphere };
  }

  // Aliphatic sp3 C-H (HOSE hit preferred, else refined Shoolery-like additive rules)
  const hasAlphaHetero = heavyNb.some((e) => ['O', 'N', 'F', 'Cl', 'Br', 'I', 'S'].includes(g.atoms[e.to].element));
  let delta: number;
  if (hoseHit) {
    delta = hoseHit.delta;
  } else {
    let base = hCount >= 3 ? 0.86 : hCount === 2 ? 1.25 : 1.50;
    if (g.ringSizes[idx].includes(3)) base -= 0.55;
    else if (g.ringSizes[idx].includes(4)) base += 0.25;
    else if (g.ringSizes[idx].includes(5)) base += 0.14;
    else if (g.ringSizes[idx].includes(6)) base += 0.08;

    const increments = heavyNb.map((e) => shooleryIncrementH(g, idx, e.to)).sort((a, b) => b - a);
    delta = base;
    increments.forEach((inc, k) => {
      delta += k === 0 ? inc : inc * (inc > 0.8 ? 0.78 : 0.9);
    });
    delta = Math.max(0.0, Math.min(8.5, delta));
  }
  delta += hasAlphaHetero ? solOff.alphaHetero : solOff.aliphatic;

  // Estimate reciprocal vicinal 3J couplings (preserving distinct J classes; merge tighter in ABX mode, looser in 1st-order mode)
  const jMergeTol = firstOrderOnly ? 0.35 : 0.15;
  const mergeAndSortJs = (raw: Array<{ coupling: number; hTotal: number; pathLength: number }>): NmrCoupling[] => {
    const groups: Array<{ couplingSum: number; count: number; hTotal: number; pathLength: number }> = [];
    for (const r of raw) {
      // Never merge a geminal 2J coupling with vicinal 3J couplings
      const match = groups.find((grp) => grp.pathLength === r.pathLength && Math.abs((grp.couplingSum / grp.count) - r.coupling) <= jMergeTol);
      if (match) {
        match.couplingSum += r.coupling * r.hTotal;
        match.count += r.hTotal;
        match.hTotal += r.hTotal;
      } else {
        groups.push({ couplingSum: r.coupling * r.hTotal, count: r.hTotal, hTotal: r.hTotal, pathLength: r.pathLength });
      }
    }
    return groups
      .map((grp) => ({
        coupling: Number((grp.couplingSum / grp.count).toFixed(1)),
        multiplicity: multLetterForCount(grp.hTotal),
        pathLength: grp.pathLength,
      }))
      .filter((j) => Boolean(j.multiplicity))
      .sort((a, b) => b.coupling - a.coupling);
  };

  const selfIsDiast = !firstOrderOnly && isDiastereotopicCH2(g, idx, symClasses);
  const selfIsStereo = !firstOrderOnly && isStereogenicCenter(g, idx, symClasses);
  const rawJs: Array<{ coupling: number; hTotal: number; pathLength: number }> = [];

  for (const e of heavyNb) {
    const nb = e.to;
    if (g.atoms[nb].element === 'C' && g.hybridization[nb] === 'sp3' && !isCarbonylCarbon(g, nb)) {
      // Magnetically equivalent sp3 neighbors do not split each other (e.g. cyclohexane s, 12H; 1,2-dichloroethane s, 4H)
      if (symClasses[nb] === symClasses[idx]) continue;
      const vh = totalHOnAtom(g, nb);
      if (vh <= 0) continue;
      // When a stereogenic CH couples to an adjacent diastereotopic CH2, split into two reciprocal d couplings (jA and jB)
      if (selfIsStereo && isDiastereotopicCH2(g, nb, symClasses)) {
        const dp = diastereotopicParams(isHeteroSp3Carbon(g, nb));
        rawJs.push({ coupling: dp.jB, hTotal: 1, pathLength: 3 });
        rawJs.push({ coupling: dp.jA, hTotal: 1, pathLength: 3 });
      } else {
        rawJs.push({ coupling: vicinalJBetweenSp3(g, idx, nb), hTotal: vh, pathLength: 3 });
      }
    } else if (g.atoms[nb].element === 'C' && isCarbonylCarbon(g, nb) && totalHOnAtom(g, nb) >= 1) {
      rawJs.push({ coupling: 2.2, hTotal: 1, pathLength: 3 });
    }
  }

  const js = mergeAndSortJs(rawJs);
  const label = hoseHit?.label ?? (hCount >= 3 ? 'CH₃' : hCount === 2 ? 'CH₂' : 'CH');
  return {
    delta,
    js,
    multiplicity: inferMultiplicityFromJs(js, '1H'),
    label: selfIsDiast ? `${label} (diast.)` : label,
    diastereotopic: selfIsDiast,
    hoseSphere: hoseHit?.sphere,
  };
}

/**
 * Splits a diastereotopic CH2 carbon into its two magnetically inequivalent 1H
 * signals (H_a downfield, H_b upfield) with geminal 2J and reciprocal Karplus 3J
 * couplings to any adjacent stereogenic center.
 */
function buildDiastereotopicPair(
  g: MolGraph,
  idx: number,
  symClasses: string[],
  base: ProtonSignalDraft,
): [ProtonSignalDraft, ProtonSignalDraft] {
  const dp = diastereotopicParams(isHeteroSp3Carbon(g, idx));
  const heavyNb = g.adj[idx].filter((e) => g.atoms[e.to].element !== 'H');

  const buildOne = (role: 'a' | 'b'): ProtonSignalDraft => {
    const raw: Array<{ coupling: number; hTotal: number; pathLength: number }> = [
      { coupling: dp.gemJ, hTotal: 1, pathLength: 2 },
    ];
    for (const e of heavyNb) {
      const nb = e.to;
      if (g.atoms[nb].element === 'C' && g.hybridization[nb] === 'sp3' && !isCarbonylCarbon(g, nb)) {
        const vh = totalHOnAtom(g, nb);
        if (vh <= 0) continue;
        if (isStereogenicCenter(g, nb, symClasses) && vh === 1) {
          raw.push({ coupling: role === 'a' ? dp.jA : dp.jB, hTotal: 1, pathLength: 3 });
        } else {
          raw.push({ coupling: vicinalJBetweenSp3(g, idx, nb), hTotal: vh, pathLength: 3 });
        }
      } else if (g.atoms[nb].element === 'C' && isCarbonylCarbon(g, nb) && totalHOnAtom(g, nb) >= 1) {
        raw.push({ coupling: 2.2, hTotal: 1, pathLength: 3 });
      }
    }

    // Merge identical couplings within the same pathLength and sort largest J first
    const groups: Array<{ couplingSum: number; count: number; hTotal: number; pathLength: number }> = [];
    for (const r of raw) {
      const match = groups.find((grp) => grp.pathLength === r.pathLength && Math.abs((grp.couplingSum / grp.count) - r.coupling) <= 0.15);
      if (match) {
        match.couplingSum += r.coupling * r.hTotal;
        match.count += r.hTotal;
        match.hTotal += r.hTotal;
      } else {
        groups.push({ couplingSum: r.coupling * r.hTotal, count: r.hTotal, hTotal: r.hTotal, pathLength: r.pathLength });
      }
    }
    const js = groups
      .map((grp) => ({
        coupling: Number((grp.couplingSum / grp.count).toFixed(1)),
        multiplicity: multLetterForCount(grp.hTotal),
        pathLength: grp.pathLength,
      }))
      .filter((j) => Boolean(j.multiplicity))
      .sort((a, b) => b.coupling - a.coupling);

    const deltaShift = role === 'a' ? dp.deltaSplit : -dp.deltaSplit;
    const baseLabel = base.label.replace(/\s*\(diast\.\)\s*$/, '');
    return {
      delta: Math.max(0.0, Math.min(8.5, base.delta + deltaShift)),
      js,
      multiplicity: inferMultiplicityFromJs(js, '1H'),
      label: `${baseLabel} (H${role === 'a' ? 'ₐ' : 'b'}, diast.)`,
      diastereotopic: true,
      hoseSphere: base.hoseSphere,
      subRole: role,
    };
  };

  return [buildOne('a'), buildOne('b')];
}

function detectAlkeneTrans(
  atoms: NmrAtom[],
  c1: number,
  c2: number,
  s1: number | undefined,
  s2: number | undefined,
): boolean | null {
  if (s1 === undefined || s2 === undefined) return null;
  const a1 = atoms[c1];
  const a2 = atoms[c2];
  const p1 = atoms[s1];
  const p2 = atoms[s2];
  const dx = a2.x - a1.x;
  const dy = a2.y - a1.y;
  if (Math.hypot(dx, dy) < 1e-4) return null;
  const cross1 = dx * (p1.y - a1.y) - dy * (p1.x - a1.x);
  const cross2 = dx * (p2.y - a1.y) - dy * (p2.x - a1.x);
  if (Math.abs(cross1) < 1e-3 || Math.abs(cross2) < 1e-3) return null;
  return cross1 * cross2 < 0;
}

function predictCarbonDelta(
  g: MolGraph,
  idx: number,
  solvent: NmrSolvent,
): { delta: number; label: string; hoseSphere?: number } | null {
  if (g.atoms[idx].element !== 'C') return null;
  const solOff = NMR_SOLVENTS[solvent].deltaOffset13C;
  const heavyNb = g.adj[idx].filter((e) => g.atoms[e.to].element !== 'H');
  const hCount = totalHOnAtom(g, idx);

  // High-specificity HOSE reference match (sphere >= 2)
  const hoseHit = lookupHoseShift(getHoseCodesForAtom(g, idx, 4), '13C', 2);
  if (hoseHit) {
    const isCarbonyl = isCarbonylCarbon(g, idx);
    const isArom = g.aromaticAtom[idx];
    const off = isCarbonyl ? solOff.carbonyl : isArom ? solOff.aromatic : solOff.aliphatic;
    return { delta: hoseHit.delta + off, label: hoseHit.label, hoseSphere: hoseHit.sphere };
  }

  // Carbonyl carbons
  if (isCarbonylCarbon(g, idx)) {
    const cType = classifyCarbonyl(g, idx);
    const isConj = heavyNb.some((e) => e.order === 1 && (g.aromaticAtom[e.to] || g.hybridization[e.to] === 'sp2'));
    const isAnhydride = cType === 'ester' && heavyNb.some((e) => e.order === 1 && g.atoms[e.to].element === 'O' && g.adj[e.to].some((x) => x.to !== idx && isCarbonylCarbon(g, x.to)));
    const isEnolEster = cType === 'ester' && heavyNb.some((e) => e.order === 1 && g.atoms[e.to].element === 'O' && g.adj[e.to].some((x) => x.to !== idx && g.hybridization[x.to] === 'sp2' && !g.aromaticAtom[x.to] && !isCarbonylCarbon(g, x.to)));
    const isHigherAcid = cType === 'acid' && heavyNb.some((e) => g.atoms[e.to].element === 'C' && g.hybridization[e.to] === 'sp3' && totalHOnAtom(g, e.to) <= 2);
    const hasAlphaCH2Ketone = cType === 'ketone' && !isConj && heavyNb.some((e) => g.atoms[e.to].element === 'C' && g.hybridization[e.to] === 'sp3' && totalHOnAtom(g, e.to) === 2);
    let base: number;
    if (cType === 'aldehyde') {
      base = isConj ? 192.4 : 201.0;
    } else if (cType === 'acid') {
      base = isConj ? 172.3 : isHigherAcid ? 180.5 : 177.5;
    } else if (cType === 'ester') {
      if (isAnhydride) base = 166.5;
      else if (isEnolEster) base = 168.0;
      else base = isConj ? 166.8 : 171.0;
    } else if (cType === 'amide') {
      if (hCount >= 1) base = 162.6; // formamide (DMF)
      else base = isConj ? 169.6 : 171.0;
    } else if (cType === 'carbonate') {
      base = 156.0;
    } else {
      // Ketone (with cyclic ring strain and conjugation)
      if (isConj) base = 198.1;
      else if (g.ringSizes[idx].includes(5)) base = 220.5;
      else if (g.ringSizes[idx].includes(6)) base = 212.0;
      else base = hasAlphaCH2Ketone ? 209.3 : 207.5;
    }
    const label = cType === 'aldehyde' ? 'CHO'
      : cType === 'acid' ? 'COOH'
      : cType === 'ester' ? 'C=O (ester)'
      : cType === 'amide' ? 'C=O (amide)'
      : 'C=O';
    return { delta: base + solOff.carbonyl, label };
  }

  // Nitrile
  if (isNitrileCarbon(g, idx)) {
    return { delta: 118.2 + solOff.carbonyl * 0.4, label: 'C≡N' };
  }

  // Aromatic ring carbon (heterocycles / fused aromatics first, then benzene increments)
  if (g.aromaticAtom[idx]) {
    const hetFused = lookupHeteroOrFusedBase(g, idx, '13C');
    if (hetFused) {
      let delta = hetFused.delta;
      const rSet = new Set(hetFused.ringNodes);
      for (const node of hetFused.ringNodes) {
        const subs = g.adj[node].filter((e) => !rSet.has(e.to) && g.atoms[e.to].element !== 'H');
        if (!subs.length) continue;
        const dist = ringGraphDistance(g, rSet, idx, node);
        if (dist > 3) continue;
        for (const s of subs) {
          const inc = aromaticSubIncrements(g, node, s.to);
          if (dist === 0) delta += inc.cIpso;
          else if (dist === 1) delta += inc.cOrtho;
          else if (dist === 2) delta += inc.cMeta;
          else if (dist === 3) delta += inc.cPara;
        }
      }
      return { delta: Math.max(92, Math.min(180, delta + solOff.aromatic)), label: hetFused.label };
    }

    const ring6 = g.rings.find((r) => r.length === 6 && r.includes(idx));
    if (ring6) {
      let delta = 128.5;
      const pos = ring6.indexOf(idx);
      for (let d = 0; d < 6; d += 1) {
        const other = ring6[(pos + d) % 6];
        const dist = Math.min(d, 6 - d);
        const subs = g.adj[other].filter((e) => !ring6.includes(e.to) && g.atoms[e.to].element !== 'H');
        for (const s of subs) {
          const inc = aromaticSubIncrements(g, other, s.to);
          if (dist === 0) delta += inc.cIpso;
          else if (dist === 1) delta += inc.cOrtho;
          else if (dist === 2) delta += inc.cMeta;
          else if (dist === 3) delta += inc.cPara;
        }
      }
      return { delta: Math.max(95, Math.min(175, delta + solOff.aromatic)), label: 'C(Ar)' };
    }
  }

  // Alkene carbon (Pretsch / Silverstein 13C alkene increment table)
  if (g.hybridization[idx] === 'sp2') {
    const doubleEdge = heavyNb.find((e) => e.order === 2 && g.atoms[e.to].element === 'C');
    let delta = 123.3;
    if (doubleEdge) {
      const selfSubs = heavyNb.filter((e) => e.to !== doubleEdge.to);
      const partnerSubs = g.adj[doubleEdge.to].filter((e) => e.to !== idx && g.atoms[e.to].element !== 'H');
      const isCyclicAlkene = g.ringSizes[idx].length > 0 && g.ringSizes[doubleEdge.to].length > 0;
      for (const s of selfSubs) {
        const el = g.atoms[s.to].element;
        if (el === 'O') {
          const isEsterO = g.adj[s.to].some((x) => x.to !== idx && isCarbonylCarbon(g, x.to));
          delta += isEsterO ? 18.0 : 28.0;
        } else if (el === 'N') delta += 16.0;
        else if (el === 'Cl') delta += 3.0;
        else if (el === 'Br') delta -= 8.0;
        else if (el === 'C') {
          if (isNitrileCarbon(g, s.to)) delta -= 15.4;
          else if (isCarbonylCarbon(g, s.to)) {
            const cType = classifyCarbonyl(g, s.to);
            delta += (cType === 'acid' || cType === 'ester') ? 5.1 : 14.6;
          } else if (g.aromaticAtom[s.to]) delta += 13.6;
          else {
            // 1° longer alkyl chain (+15.9) vs methyl/cyclic (+10.6)
            const sH = totalHOnAtom(g, s.to);
            delta += (!isCyclicAlkene && sH === 2) ? 15.9 : 10.6;
          }
        }
      }
      for (const s of partnerSubs) {
        const el = g.atoms[s.to].element;
        if (el === 'O') {
          const isEsterO = g.adj[s.to].some((x) => x.to !== doubleEdge.to && isCarbonylCarbon(g, x.to));
          delta += isEsterO ? -25.7 : -37.0;
        } else if (el === 'N') delta -= 20.0;
        else if (el === 'Cl') delta -= 6.0;
        else if (el === 'Br') delta -= 1.0;
        else if (el === 'C') {
          if (isNitrileCarbon(g, s.to)) delta += 14.1;
          else if (isCarbonylCarbon(g, s.to)) {
            const cType = classifyCarbonyl(g, s.to);
            delta += (cType === 'acid' || cType === 'ester') ? 7.5 : 12.5;
          } else if (g.aromaticAtom[s.to]) delta -= 9.5;
          else delta -= 7.9;
        }
      }
      if (isCyclicAlkene && selfSubs.length === 1 && partnerSubs.length === 1) {
        delta += 1.2; // cyclohexene calibration (~127.2 ppm)
      }
    }
    return { delta: Math.max(85, Math.min(165, delta + solOff.aromatic)), label: 'C=C' };
  }

  // Alkyne carbon (terminal vs internal, with aromatic conjugation)
  if (g.hybridization[idx] === 'sp') {
    const tripleEdge = heavyNb.find((e) => e.order >= 3);
    const partnerIdx = tripleEdge?.to;
    const selfAr = heavyNb.some((e) => g.aromaticAtom[e.to]);
    const partnerAr = partnerIdx !== undefined && g.adj[partnerIdx].some((e) => e.to !== idx && g.aromaticAtom[e.to]);
    const isTerminal = hCount > 0 || (partnerIdx !== undefined && totalHOnAtom(g, partnerIdx) > 0);
    let baseC: number;
    if (hCount > 0) baseC = partnerAr ? 77.2 : 68.2;
    else if (isTerminal) baseC = selfAr ? 83.6 : 84.9;
    else baseC = selfAr ? 89.3 : partnerAr ? 80.5 : 74.8;
    return { delta: baseC + solOff.aliphatic, label: 'C≡C' };
  }

  // Aliphatic sp3 carbon using Grant–Paul / Pretsch α, β, γ-gauche, δ additive rules
  // Pre-populate BFS distance sets so ring edges never double-count α/β/γ atoms.
  let delta = -2.3;
  const alphaSet = new Set<number>();
  const betaSet = new Set<number>();
  const gammaSet = new Set<number>();
  const deltaSet = new Set<number>();

  for (const e1 of heavyNb) alphaSet.add(e1.to);
  for (const a1 of alphaSet) {
    if (g.atoms[a1].element === 'C' && (isCarbonylCarbon(g, a1) || isNitrileCarbon(g, a1) || g.aromaticAtom[a1])) continue;
    for (const e2 of g.adj[a1]) {
      const a2 = e2.to;
      if (a2 !== idx && g.atoms[a2].element !== 'H' && !alphaSet.has(a2)) betaSet.add(a2);
    }
  }
  for (const a2 of betaSet) {
    if (g.atoms[a2].element === 'C' && (isCarbonylCarbon(g, a2) || isNitrileCarbon(g, a2) || g.aromaticAtom[a2])) continue;
    const a2Parents = g.adj[a2].filter((e) => alphaSet.has(e.to));
    if (!a2Parents.some((e) => g.atoms[e.to].element === 'C' && !isCarbonylCarbon(g, e.to) && !isNitrileCarbon(g, e.to) && !g.aromaticAtom[e.to])) continue;
    for (const e3 of g.adj[a2]) {
      const a3 = e3.to;
      if (a3 !== idx && g.atoms[a3].element !== 'H' && !alphaSet.has(a3) && !betaSet.has(a3)) gammaSet.add(a3);
    }
  }

  let alphaC = 0;
  let betaC = 0;
  let gammaC = 0;
  let deltaC = 0;
  const hasAlphaO = heavyNb.some((e) => g.atoms[e.to].element === 'O');
  const hasAlphaN = heavyNb.some((e) => g.atoms[e.to].element === 'N');
  const inRing5 = g.ringSizes[idx].includes(5);
  const inRing6 = g.ringSizes[idx].includes(6);

  const visitedBeta = new Set<number>();
  const visitedGamma = new Set<number>();

  for (const e1 of heavyNb) {
    const a1 = e1.to;
    const el1 = g.atoms[a1].element;

    if (el1 === 'O') {
      if (isEsterOxygen(g, a1)) delta += hCount >= 2 ? 54.0 : 48.0;
      else delta += hCount >= 2 ? 49.0 : hCount === 1 ? 48.6 : 44.0;
    } else if (el1 === 'N') {
      if (isNitroNitrogen(g, a1)) delta += 63.0;
      else if (isAmideNitrogen(g, a1)) {
        const isFormamide = g.adj[a1].some((x) => x.to !== idx && isCarbonylCarbon(g, x.to) && totalHOnAtom(g, x.to) >= 1);
        delta += isFormamide ? 34.3 : 35.0;
      } else {
        delta += hCount >= 2 ? 29.0 : hCount === 1 ? 26.0 : 24.0;
      }
    } else if (el1 === 'F') delta += hCount >= 2 ? 68.0 : 62.0;
    else if (el1 === 'Cl') delta += hCount >= 2 ? 31.0 : hCount === 1 ? 35.0 : 40.0;
    else if (el1 === 'Br') delta += hCount >= 2 ? 20.0 : hCount === 1 ? 25.0 : 30.0;
    else if (el1 === 'I') delta -= 6.0;
    else if (el1 === 'S') delta += 20.0;
    else if (el1 === 'C') {
      if (isCarbonylCarbon(g, a1)) {
        const coHeavy = g.adj[a1].filter((e) => e.to !== idx && g.atoms[e.to].element !== 'H');
        const hasO = coHeavy.some((e) => e.order === 1 && g.atoms[e.to].element === 'O');
        const hasN = coHeavy.some((e) => g.atoms[e.to].element === 'N');
        const isAld = totalHOnAtom(g, a1) >= 1;
        const isConjAr = coHeavy.some((e) => g.aromaticAtom[e.to]);
        // Pretsch/Grant-Paul alpha-carbonyl increments (attenuated slightly for 2°/3° and Ar-CO)
        if (hasO) delta += hCount >= 3 ? 22.8 : hCount === 2 ? 20.7 : 18.0;
        else if (hasN) delta += 24.5;
        else if (isAld) delta += 31.8;
        else delta += isConjAr ? 25.0 : 31.2;
        continue;
      }
      if (isNitrileCarbon(g, a1)) {
        delta += 4.2;
        continue;
      }
      if (g.aromaticAtom[a1]) {
        delta += 23.7;
        continue;
      }
      if (g.hybridization[a1] === 'sp2') {
        delta += 20.1;
        continue;
      }
      if (g.hybridization[a1] === 'sp') {
        delta += 4.5;
        continue;
      }
      alphaC += 1;
    }

    for (const e2 of g.adj[a1]) {
      const a2 = e2.to;
      if (a2 === idx || g.atoms[a2].element === 'H' || !betaSet.has(a2)) continue;
      if (!visitedBeta.has(a2)) {
        visitedBeta.add(a2);
        const el2 = g.atoms[a2].element;
        if (el2 === 'C') {
          if (el1 === 'C') {
            if (isCarbonylCarbon(g, a2)) {
              delta += 1.0; // β-carbonyl (e.g. butan-2-one C4 ~7.9 ppm)
            } else if (isNitrileCarbon(g, a2)) {
              delta += 1.5;
            } else if (g.aromaticAtom[a2]) {
              delta += 8.8; // β-aryl (e.g. ethylbenzene CH3 ~15.6 ppm)
            } else {
              betaC += 1;
            }
          } else {
            // Attenuated beta effect transmitted through a heteroatom:
            // ester O-C(=O) is already included in the 54.0 alpha increment
            if (el1 === 'O' && isCarbonylCarbon(g, a2)) continue;
            if (el1 === 'N' && isCarbonylCarbon(g, a2)) continue;
            delta += g.aromaticAtom[a2] ? 2.5 : (inRing6 && el1 === 'O' ? 7.5 : 4.5);
          }
        } else if (el2 === 'O') {
          // β-OH/OR: slightly smaller on branched quaternary carbons (e.g. tert-butanol CH3 31.3 ppm)
          const parentHeavy = g.adj[a1].filter((x) => g.atoms[x.to].element !== 'H').length;
          delta += hasAlphaO ? 5.5 : (hCount >= 3 && parentHeavy >= 4 ? 7.2 : 9.5);
        } else if (el2 === 'N') delta += 8.0;
        else if (el2 === 'F' || el2 === 'Cl') delta += 9.0;
        else if (el2 === 'Br') delta += 8.0;
        else if (el2 === 'I') delta += 5.0;
      }

      if (el1 !== 'C') continue;
      for (const e3 of g.adj[a2]) {
        const a3 = e3.to;
        if (a3 === idx || g.atoms[a3].element === 'H' || !gammaSet.has(a3)) continue;
        if (!visitedGamma.has(a3)) {
          visitedGamma.add(a3);
          const el3 = g.atoms[a3].element;
          if (el3 === 'C') gammaC += 1;
          else if (el3 === 'O') {
            // Do NOT apply γ-OH/OR shielding to a carbonyl =O oxygen (e.g. cyclohexanone C3)
            const isCardO = e3.order === 2 && isCarbonylCarbon(g, a2);
            if (!isCardO) delta -= 5.0;
          } else if (el3 === 'N' || el3 === 'Cl' || el3 === 'Br') delta -= 3.2;
        }
        for (const e4 of g.adj[a3]) {
          const a4 = e4.to;
          if (a4 !== idx && g.atoms[a4].element === 'C' && !alphaSet.has(a4) && !betaSet.has(a4) && !gammaSet.has(a4) && !deltaSet.has(a4)) {
            deltaSet.add(a4);
            deltaC += 1;
          }
        }
      }
    }
  }

  delta += alphaC * 9.1 + betaC * 9.4 + gammaC * (-2.5) + Math.min(deltaC, 4) * 0.3;

  // Steric branching corrections (Grant–Paul, J. Am. Chem. Soc. 1964, 86, 2984)
  const maxNbDeg = heavyNb.reduce((max, e) => {
    if (g.atoms[e.to].element !== 'C') return max;
    const deg = g.adj[e.to].filter((x) => g.atoms[x.to].element === 'C').length;
    return Math.max(max, deg);
  }, 0);
  if (hCount === 3 && alphaC === 1) {
    if (maxNbDeg === 3) delta -= 1.1;
    else if (maxNbDeg >= 4) delta -= 3.4;
  } else if (hCount === 2 && alphaC >= 2) {
    if (maxNbDeg === 3) delta -= 2.5;
    else if (maxNbDeg >= 4) delta -= 7.2;
  } else if (hCount === 1 && alphaC >= 3) {
    if (maxNbDeg === 2) delta -= 3.7;
    else if (maxNbDeg >= 3) delta -= 9.5;
  } else if (hCount === 0 && alphaC >= 4) {
    if (maxNbDeg === 2) delta -= 8.4;
    else if (maxNbDeg >= 3) delta -= 15.0;
  }

  // Ring-strain corrections for saturated cycles (calibrated with BFS distance layers)
  if (g.ringSizes[idx].includes(3)) delta -= 18.5;
  else if (g.ringSizes[idx].includes(4)) delta -= 2.9;
  else if (inRing5) {
    const hasRing5Het = g.rings.some((r) => r.length === 5 && r.includes(idx) && r.some((v) => g.atoms[v].element !== 'C'));
    delta -= hasRing5Het ? ((hasAlphaO || hasAlphaN) ? 1.8 : 9.1) : 9.1;
  } else if (inRing6) {
    const hasRing6Carbonyl = g.rings.some((r) => r.length === 6 && r.includes(idx) && r.some((v) => isCarbonylCarbon(g, v)));
    const hasRing6Alkene = g.rings.some((r) => r.length === 6 && r.includes(idx) && r.some((v) => g.hybridization[v] === 'sp2' && !g.aromaticAtom[v] && !isCarbonylCarbon(g, v)));
    if (hasRing6Carbonyl) {
      const nextToCO = heavyNb.some((e) => isCarbonylCarbon(g, e.to));
      const betaToCO = Array.from(betaSet).some((b) => isCarbonylCarbon(g, b));
      delta -= nextToCO ? 3.2 : betaToCO ? -3.0 : 6.0;
    } else if (hasRing6Alkene) {
      const allylic = heavyNb.some((e) => g.hybridization[e.to] === 'sp2' && !g.aromaticAtom[e.to]);
      delta -= allylic ? 8.6 : 9.5; // cyclohexene half-chair (C3 25.2, C4 22.7)
    } else if (hasAlphaO) delta += 1.0;
    else if (hasAlphaN) delta += 1.0;
    else delta -= 5.3;
  }

  // Secondary/tertiary alcohol β-C attenuation (2-butanol C2 69.3 vs 2-propanol 64.5)
  if (hasAlphaO && hCount === 1 && betaC >= 1) delta -= 4.6;
  // Benzylic CH2 branching attenuation (ibuprofen ArCH2 45.1 ppm)
  if (hCount === 2 && heavyNb.some((e) => g.aromaticAtom[e.to]) && maxNbDeg >= 3) delta -= 3.5;

  // α-Amino acid / α-aryl-propionic steric attenuation (tyrosine CH, ibuprofen CH)
  const hasAlphaCO = heavyNb.some((e) => g.atoms[e.to].element === 'C' && isCarbonylCarbon(g, e.to));
  if (hasAlphaCO && hasAlphaN && hCount === 1) delta -= 2.8;
  if (hasAlphaCO && heavyNb.some((e) => g.aromaticAtom[e.to]) && hCount === 1) delta -= 4.5;

  const label = hCount >= 3 ? 'CH₃' : hCount === 2 ? 'CH₂' : hCount === 1 ? 'CH' : 'C';
  return { delta: Math.max(-25, Math.min(125, delta + solOff.aliphatic)), label };
}

/**
 * Approximate relative peak intensity factor for 13C{1H} spectra based on
 * typical NOE enhancement and spin-lattice (T1) relaxation behavior.
 * Quaternary carbons (especially carbonyls/nitriles) relax slowly and lack NOE,
 * so they appear ~3–4x shorter than CH/CH2/CH3 peaks.
 */
function computeC13IntensityFactor(g: MolGraph, idx: number): number {
  const h = totalHOnAtom(g, idx);
  if (h === 0) {
    return isCarbonylCarbon(g, idx) || isNitrileCarbon(g, idx) ? 0.24 : 0.32;
  }
  if (h === 1) return 0.90;
  if (h === 2) return 1.00;
  return 0.92;
}

/**
 * Computes approximate 13C{1H} NOE/T1 intensity factors for external/online signals
 * using the 2D drawing graph (so quaternary carbons also appear shorter in nmrdb.org spectra).
 */
export function buildC13IntensityFactors(
  drawing: NmrDrawing,
  signals: NmrSignal[],
): Record<string, number> {
  const out: Record<string, number> = {};
  if (!drawing.atoms.length || !signals.length) return out;
  const g = buildMolGraph(drawing);
  for (const s of signals) {
    if (s.intensityFactor !== undefined) {
      out[s.id] = s.intensityFactor;
      continue;
    }
    const idxs = s.heavyAtomIndices.filter((i) => i >= 0 && i < g.atoms.length && g.atoms[i].element === 'C');
    if (idxs.length === 0) continue;
    const avg = idxs.reduce((sum, i) => sum + computeC13IntensityFactor(g, i), 0) / idxs.length;
    out[s.id] = Number(avg.toFixed(3));
  }
  return out;
}

/**
 * Returns the attached proton count (0=C, 1=CH, 2=CH2, 3=CH3) for each 13C signal
 * using the 2D drawing graph, enabling DEPT-135 and DEPT-90 for both offline and
 * online (nmrdb.org) predictions.
 */
export function buildC13HCounts(
  drawing: NmrDrawing,
  signals: NmrSignal[],
): Record<string, number> {
  const out: Record<string, number> = {};
  if (!drawing.atoms.length || !signals.length) return out;
  const g = buildMolGraph(drawing);
  for (const s of signals) {
    const idxs = s.heavyAtomIndices.filter((i) => i >= 0 && i < g.atoms.length && g.atoms[i].element === 'C');
    if (idxs.length === 0) continue;
    out[s.id] = totalHOnAtom(g, idxs[0]);
  }
  return out;
}

/**
 * Pure-TypeScript offline NMR predictor (MIT-compatible).
 * Combines hierarchical HOSE-code reference matching, real heterocycle/fused-ring
 * tables, Grant–Paul/Pretsch 13C rules, multi-J 1H splitting, diastereotopic CH2
 * detection, and deuterated solvent offsets.
 */
export function predictNmrOffline(
  drawing: NmrDrawing,
  nucleus: NmrNucleus,
  molfile: string,
  meta?: {
    usedFallback?: boolean;
    fallbackReason?: string;
    includeExchangeable?: boolean;
    firstOrderOnly?: boolean;
    solvent?: NmrSolvent;
  },
): NmrPrediction {
  const includeExchangeable = Boolean(meta?.includeExchangeable);
  const firstOrderOnly = Boolean(meta?.firstOrderOnly);
  const solvent: NmrSolvent = meta?.solvent ?? 'CDCl3';
  const warnings: string[] = [];
  const genericEls = Array.from(
    new Set(drawing.atoms.map((a) => a.element).filter((el) => !REAL_ELEMENTS.has(el))),
  );
  if (genericEls.length > 0) {
    warnings.push(`Generic groups skipped: ${genericEls.join(', ')}`);
  }

  const g = buildMolGraph(drawing);
  const symClasses = computeSymmetryClasses(g);
  let hoseHits = 0;
  if (nucleus === '1H' && includeExchangeable && (solvent === 'D2O' || solvent === 'MeOD')) {
    const hasLabile = g.atoms.some((a) => a.element === 'O' || a.element === 'N' || a.element === 'S');
    if (hasLabile) {
      warnings.push(
        `Protic solvent (${NMR_SOLVENTS[solvent].label}): exchangeable OH/NH/COOH/SH protons suppressed due to H/D exchange.`,
      );
    }
  }

  type Bucket = {
    deltaSum: number;
    nbAtoms: number;
    heavyAtomIndices: number[];
    js: NmrCoupling[];
    multiplicity: string;
    label: string;
    exchangeable?: boolean;
    diastereotopic?: boolean;
    hoseSphere?: number;
    intensitySum: number;
  };
  const buckets = new Map<string, Bucket>();

  for (let i = 0; i < g.atoms.length; i += 1) {
    if (!REAL_ELEMENTS.has(g.atoms[i].element)) continue;

    if (nucleus === '1H') {
      const res = predictProtonDeltaAndJs(g, i, symClasses, includeExchangeable, solvent, firstOrderOnly);
      if (!res) continue;
      if (res.hoseSphere) hoseHits += 1;
      const hCount = totalHOnAtom(g, i);
      const entries: Array<{ draft: ProtonSignalDraft; count: number; roleTag: string }> =
        res.pair && hCount === 2
          ? res.pair.map((draft) => ({
              draft,
              count: 1,
              roleTag: draft.subRole ?? 'x',
            }))
          : res.diastereotopic && hCount === 2
            ? buildDiastereotopicPair(g, i, symClasses, res).map((draft) => ({
                draft,
                count: 1,
                roleTag: draft.subRole ?? 'x',
              }))
            : [{ draft: res, count: hCount, roleTag: '' }];

      for (const { draft, count, roleTag } of entries) {
        const key = `${symClasses[i]}|${roleTag}|${draft.delta.toFixed(1)}`;
        const existing = buckets.get(key);
        if (existing) {
          existing.deltaSum += draft.delta * count;
          existing.nbAtoms += count;
          existing.intensitySum += count;
          if (!existing.heavyAtomIndices.includes(i)) existing.heavyAtomIndices.push(i);
        } else {
          buckets.set(key, {
            deltaSum: draft.delta * count,
            nbAtoms: count,
            heavyAtomIndices: [i],
            js: draft.js,
            multiplicity: draft.multiplicity,
            label: draft.label,
            exchangeable: draft.exchangeable,
            diastereotopic: draft.diastereotopic,
            hoseSphere: draft.hoseSphere,
            intensitySum: count,
          });
        }
      }
    } else {
      const res = predictCarbonDelta(g, i, solvent);
      if (!res) continue;
      if (res.hoseSphere) hoseHits += 1;
      const iFactor = computeC13IntensityFactor(g, i);
      const key = `${symClasses[i]}|${res.delta.toFixed(1)}`;
      const existing = buckets.get(key);
      if (existing) {
        existing.deltaSum += res.delta;
        existing.nbAtoms += 1;
        existing.intensitySum += iFactor;
        if (!existing.heavyAtomIndices.includes(i)) existing.heavyAtomIndices.push(i);
      } else {
        buckets.set(key, {
          deltaSum: res.delta,
          nbAtoms: 1,
          heavyAtomIndices: [i],
          js: [],
          multiplicity: 's',
          label: res.label,
          hoseSphere: res.hoseSphere,
          intensitySum: iFactor,
        });
      }
    }
  }

  const signals: NmrSignal[] = Array.from(buckets.entries())
    .map(([_, b], idx) => ({
      id: `local-${nucleus}-${idx}`,
      nucleus,
      delta: Number((b.deltaSum / b.nbAtoms).toFixed(nucleus === '1H' ? 2 : 1)),
      nbAtoms: b.nbAtoms,
      multiplicity: nucleus === '13C' ? 's' : b.multiplicity,
      js: nucleus === '13C' ? [] : b.js,
      heavyAtomIndices: b.heavyAtomIndices.sort((a, b2) => a - b2),
      label: b.label,
      exchangeable: b.exchangeable,
      diastereotopic: b.diastereotopic,
      hoseSphere: b.hoseSphere,
      intensityFactor: nucleus === '13C' ? Number((b.intensitySum / b.nbAtoms).toFixed(3)) : undefined,
    }))
    .sort((a, b) => b.delta - a.delta);

  return {
    nucleus,
    source: 'offline',
    signals,
    usedFallback: Boolean(meta?.usedFallback),
    fallbackReason: meta?.fallbackReason,
    warnings,
    molfile,
    solvent,
    hoseHits,
  };
}

// ---------------------------------------------------------------------------
// Hybrid orchestrator (Online Zakodium/nmrdb.org with auto-fallback)
// ---------------------------------------------------------------------------

export async function predictNmr(options: PredictNmrOptions): Promise<NmrPrediction> {
  const {
    nucleus,
    molfile,
    drawing,
    preferredEngine,
    offlineMode,
    includeExchangeable = false,
    firstOrderOnly = false,
    solvent = 'CDCl3',
    timeoutMs = 9000,
    fetchImpl = globalThis.fetch,
    signal: externalSignal,
  } = options;

  // Strictly block all network activity when airplane / private mode is active
  if (offlineMode || preferredEngine === 'offline') {
    return predictNmrOffline(drawing, nucleus, molfile, { includeExchangeable, firstOrderOnly, solvent });
  }

  const cacheKey = `${nucleus}::${molfile}`;
  const cached = onlineCache.get(cacheKey);
  if (cached) return cached;

  if (typeof fetchImpl !== 'function') {
    return predictNmrOffline(drawing, nucleus, molfile, {
      usedFallback: true,
      fallbackReason: 'fetch-unavailable',
      includeExchangeable,
      firstOrderOnly,
      solvent,
    });
  }

  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchImpl(ZAKODIUM_ENDPOINTS[nucleus], {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ molfile }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const json = await res.json();
    const parsed = parseZakodiumResponse(json, nucleus, drawing.atoms.length);
    const prediction: NmrPrediction = {
      nucleus,
      source: 'online',
      signals: parsed.signals,
      usedFallback: false,
      warnings: parsed.warnings,
      molfile,
      solvent,
    };
    onlineCache.set(cacheKey, prediction);
    return prediction;
  } catch (err) {
    if (externalSignal?.aborted) {
      throw err;
    }
    const reason = err instanceof Error
      ? (err.name === 'AbortError' ? 'timeout' : err.message)
      : 'network-error';
    return predictNmrOffline(drawing, nucleus, molfile, {
      usedFallback: true,
      fallbackReason: reason,
      includeExchangeable,
      firstOrderOnly,
      solvent,
    });
  } finally {
    globalThis.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}
