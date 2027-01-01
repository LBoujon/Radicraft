import {
  type NmrSolvent,
  NMR_SOLVENTS,
  computeHoseCodes,
  lookupHoseShift,
} from './nmrHoseDb.ts';

import { predictHeteroNucleusOffline } from './nmrHeteroNuclei.ts';
import type { Conformer3dNmrData } from './nmrKarplus3d.ts';

export type { NmrSolvent } from './nmrHoseDb.ts';
export { NMR_SOLVENTS, NMR_SOLVENT_LIST } from './nmrHoseDb.ts';

export type NmrNucleus = '1H' | '13C' | '19F' | '31P';
export type NmrEngine = 'online' | 'offline';
export type NmrPhMode = 'neutral' | 'acidic' | 'basic';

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

export type NmrConfidence = 'high' | 'medium' | 'low';
export type NmrSourceRule = 'hose' | 'heterocycle' | 'additive' | 'online' | 'giao' | 'manual';

export interface NmrCoupling {
  coupling: number; // Hz
  multiplicity?: string; // 'd', 't', 'q', 'm', ...
  pathLength?: number;
  partnerNucleus?: '1H' | '19F' | '31P';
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
  /** Transparency & reliability metadata for the predicted chemical shift. */
  confidence?: NmrConfidence;
  sourceRule?: NmrSourceRule;
  breakdown?: string[];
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
  /** Optional 3D conformer geometry for Haasnoot–Altona Karplus 3J, axial/equatorial shifts, and γ-gauche 13C shielding. */
  conformer3d?: Conformer3dNmrData | null;
  /** Protonation state when solvent === 'D2O' (neutral, acidic/DCl, or basic/NaOD). */
  phMode?: NmrPhMode;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}

export const ZAKODIUM_ENDPOINTS: Partial<Record<NmrNucleus, string>> = {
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
        confidence: 'high' as NmrConfidence,
        sourceRule: 'online' as NmrSourceRule,
        breakdown: ['nmrdb.org / Zakodium (HOSE + ML)'],
      };
    })
    .sort((a, b) => b.delta - a.delta);

  return { signals, warnings };
}

function inferMultiplicityFromJs(js: NmrCoupling[], _nucleus: NmrNucleus): string {
  if (js.length === 0) return 's';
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

  for (const ring of rings) {
    const size = ring.length;
    for (const v of ring) ringSizes[v].push(size);
  }

  // Detect Kekulé 6-membered aromatic rings and 5-membered heteroaromatics using a fixpoint loop
  // so fused bicyclic/polycyclic systems (naphthalene, quinoline, indole, benzofuran, carbazole, etc.)
  // are perceived identically regardless of which Kekulé resonance structure is drawn.
  const hasExoDouble = (v: number, ring: number[]): boolean => (
    adj[v].some((e) => (
      e.order >= 2
      && !ring.includes(e.to)
      && (atoms[e.to].element === 'O' || atoms[e.to].element === 'S' || ringSizes[e.to].length === 0)
    ))
  );
  let changed = true;
  let guard = 0;
  while (changed && guard < 6) {
    changed = false;
    guard += 1;
    for (const ring of rings) {
      const size = ring.length;
      if (ring.every((v) => aromaticAtom[v])) continue;

      if (size === 6) {
        if (ring.some((v) => hasExoDouble(v, ring))) continue;
        const allSp2ish = ring.every((v) => {
          const el = atoms[v].element;
          if (el !== 'C' && el !== 'N') return false;
          return aromaticAtom[v] || adj[v].some((e) => e.order >= 1.5 && ring.includes(e.to));
        });
        if (!allSp2ish) continue;
        let doubleCount = 0;
        let aromCount = 0;
        let effDoubleCount = 0;
        for (let i = 0; i < size; i += 1) {
          const v = ring[i];
          const nxt = ring[(i + 1) % size];
          const edge = adj[v].find((e) => e.to === nxt);
          if (!edge) continue;
          if (edge.order === 2) doubleCount += 1;
          if (edge.aromatic) aromCount += 1;
          if (edge.order === 2 || edge.aromatic || (aromaticAtom[v] && aromaticAtom[nxt])) {
            effDoubleCount += 1;
          }
        }
        if (doubleCount === 3 || aromCount >= 4 || (doubleCount >= 2 && effDoubleCount >= 3)) {
          for (const v of ring) {
            if (!aromaticAtom[v]) {
              aromaticAtom[v] = true;
              changed = true;
            }
          }
        }
      } else if (size === 5) {
        if (ring.some((v) => hasExoDouble(v, ring))) continue;
        let doubleCount = 0;
        let effDoubleCount = 0;
        let heteroDonor = false;
        let allValid = true;
        for (let i = 0; i < size; i += 1) {
          const v = ring[i];
          const nxt = ring[(i + 1) % size];
          const edge = adj[v].find((e) => e.to === nxt);
          if (edge && edge.order === 2) doubleCount += 1;
          if (edge && (edge.order === 2 || edge.aromatic || (aromaticAtom[v] && aromaticAtom[nxt]))) {
            effDoubleCount += 1;
          }
          const el = atoms[v].element;
          if (!['C', 'N', 'O', 'S'].includes(el)) { allValid = false; break; }
          const inRingDouble = adj[v].some((e) => (e.order >= 2 || e.aromatic) && ring.includes(e.to));
          if (!inRingDouble && (el === 'O' || el === 'S' || el === 'N')) {
            heteroDonor = true;
          } else if (!inRingDouble && !aromaticAtom[v]) {
            allValid = false;
          }
        }
        if (allValid && heteroDonor && (doubleCount === 2 || (doubleCount >= 1 && effDoubleCount >= 2))) {
          for (const v of ring) {
            if (!aromaticAtom[v]) {
              aromaticAtom[v] = true;
              changed = true;
            }
          }
        }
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

/** Detects 1,4- (para) or 1,2- (ortho) quinone 6-membered rings containing two C=O carbons and two C=C bonds. */
function detectQuinoneKind(g: MolGraph, idx: number): 'para' | 'ortho' | null {
  for (const ring of g.rings) {
    if (ring.length !== 6 || !ring.includes(idx)) continue;
    const coPositions: number[] = [];
    let valid = true;
    for (let i = 0; i < 6; i += 1) {
      const v = ring[i];
      if (g.atoms[v].element !== 'C') { valid = false; break; }
      if (isCarbonylCarbon(g, v)) {
        coPositions.push(i);
      } else if (g.hybridization[v] !== 'sp2' && !g.aromaticAtom[v]) {
        valid = false;
        break;
      }
    }
    if (!valid || coPositions.length !== 2) continue;
    const d = Math.abs(coPositions[1] - coPositions[0]);
    const dist = Math.min(d, 6 - d);
    if (dist === 3) return 'para';
    if (dist === 1) return 'ortho';
  }
  return null;
}

/** Detects central cumulated allenic sp carbon (C=C=C). */
function isAlleneCenter(g: MolGraph, idx: number): boolean {
  if (g.atoms[idx].element !== 'C') return false;
  const dblC = g.adj[idx].filter((e) => e.order === 2 && g.atoms[e.to].element === 'C');
  return dblC.length === 2;
}

type CarbonylType = 'aldehyde' | 'acid' | 'ester' | 'amide' | 'carbamate' | 'urea' | 'carbonate' | 'ketone' | 'other';

function classifyCarbonyl(g: MolGraph, cIdx: number): CarbonylType {
  const hCount = totalHOnAtom(g, cIdx);
  const singleNeighbors = g.adj[cIdx].filter((e) => e.order === 1 && g.atoms[e.to].element !== 'H');
  const oNeighbors = singleNeighbors.filter((e) => g.atoms[e.to].element === 'O');
  const nNeighbors = singleNeighbors.filter((e) => g.atoms[e.to].element === 'N');
  if (oNeighbors.length >= 2) return 'carbonate';
  if (oNeighbors.length === 1 && nNeighbors.length >= 1) return 'carbamate';
  if (nNeighbors.length >= 2) return 'urea';
  if (oNeighbors.length === 1) {
    const oIdx = oNeighbors[0].to;
    const oCarbonNeighbors = g.adj[oIdx].filter((e) => e.to !== cIdx && g.atoms[e.to].element !== 'H');
    return oCarbonNeighbors.length === 0 ? 'acid' : 'ester';
  }
  if (nNeighbors.length >= 1) return 'amide';
  if (hCount >= 1) return 'aldehyde';
  return 'ketone';
}

function isSulfonylS(g: MolGraph, sIdx: number): boolean {
  if (g.atoms[sIdx].element !== 'S') return false;
  const dblO = g.adj[sIdx].filter((e) => e.order === 2 && g.atoms[e.to].element === 'O').length;
  return dblO >= 2;
}

function isSulfoxideS(g: MolGraph, sIdx: number): boolean {
  if (g.atoms[sIdx].element !== 'S') return false;
  const dblO = g.adj[sIdx].filter((e) => e.order === 2 && g.atoms[e.to].element === 'O').length;
  return dblO === 1;
}

function isBoronateB(g: MolGraph, bIdx: number): boolean {
  if (g.atoms[bIdx].element !== 'B') return false;
  return g.adj[bIdx].some((e) => g.atoms[e.to].element === 'O');
}

function isBasicAliphaticAmineN(g: MolGraph, nIdx: number): boolean {
  if (g.atoms[nIdx].element !== 'N' || g.aromaticAtom[nIdx]) return false;
  if (isNitroNitrogen(g, nIdx) || isAmideNitrogen(g, nIdx)) return false;
  if (g.adj[nIdx].some((e) => isSulfonylS(g, e.to) || g.aromaticAtom[e.to])) return false;
  if (g.adj[nIdx].some((e) => e.order >= 2)) return false;
  return true;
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
  if (el === 'S') {
    if (isSulfonylS(g, subIdx)) {
      // -SO2R / -SO2NR2 (sulfone / sulfonamide: strong meta-directing EWG)
      return { hOrtho: 0.62, hMeta: 0.24, hPara: 0.28, cIpso: 12.5, cOrtho: -0.8, cMeta: 1.0, cPara: 4.8 };
    }
    if (isSulfoxideS(g, subIdx)) {
      return { hOrtho: 0.38, hMeta: 0.16, hPara: 0.18, cIpso: 17.2, cOrtho: -4.2, cMeta: 0.9, cPara: 2.5 };
    }
    return { hOrtho: -0.08, hMeta: -0.16, hPara: -0.22, cIpso: 10.2, cOrtho: -1.8, cMeta: 0.4, cPara: -3.6 };
  }
  if (el === 'B') {
    if (isBoronateB(g, subIdx)) {
      return { hOrtho: 0.55, hMeta: 0.08, hPara: 0.16, cIpso: 4.8, cOrtho: 6.5, cMeta: -0.5, cPara: 2.8 };
    }
    return { hOrtho: 0.42, hMeta: 0.05, hPara: 0.12, cIpso: 6.0, cOrtho: 5.5, cMeta: -0.4, cPara: 2.2 };
  }
  if (el === 'P') {
    const isOx = isPhosphonylP(g, subIdx);
    return isOx
      ? { hOrtho: 0.52, hMeta: 0.14, hPara: 0.22, cIpso: -0.2, cOrtho: 3.3, cMeta: 0.0, cPara: 3.8 }
      : { hOrtho: 0.06, hMeta: -0.02, hPara: -0.04, cIpso: 8.8, cOrtho: 5.2, cMeta: 0.1, cPara: 0.2 };
  }
  return { hOrtho: 0, hMeta: 0, hPara: 0, cIpso: 0, cOrtho: 0, cMeta: 0, cPara: 0 };
}

function isPhosphonylP(g: MolGraph, pIdx: number): boolean {
  if (g.atoms[pIdx].element !== 'P') return false;
  return g.adj[pIdx].some((e) => e.order === 2 && (g.atoms[e.to].element === 'O' || g.atoms[e.to].element === 'S'));
}

function isPhosphonateP(g: MolGraph, pIdx: number): boolean {
  if (!isPhosphonylP(g, pIdx)) return false;
  return g.adj[pIdx].some((e) => e.order === 1 && g.atoms[e.to].element === 'O');
}

/** Oxygen bonded to a phosphoryl P(=O) group (phosphonate or phosphate ester O-P(=O)). */
function isPhosphorylOxygen(g: MolGraph, oIdx: number): boolean {
  return g.adj[oIdx].some((e) => e.order === 1 && g.atoms[e.to].element === 'P' && isPhosphonylP(g, e.to));
}

function fmtSigned(val: number, digits: number): string {
  const s = Math.abs(val).toFixed(digits);
  return val >= 0 ? `+${s}` : `-${s}`;
}

function describeSubstituent(g: MolGraph, parentIdx: number, subIdx: number): string {
  const el = g.atoms[subIdx].element;
  const subEdges = g.adj[subIdx].filter((e) => e.to !== parentIdx && g.atoms[e.to].element !== 'H');
  const hOnSub = totalHOnAtom(g, subIdx);
  if (el === 'C') {
    if (isCarbonylCarbon(g, subIdx)) {
      const cType = classifyCarbonyl(g, subIdx);
      if (cType === 'aldehyde') return '-CHO';
      if (cType === 'acid') return '-COOH';
      if (cType === 'ester') return '-COOR';
      if (cType === 'amide') return '-CONR₂';
      return '-COR';
    }
    if (isNitrileCarbon(g, subIdx)) return '-CN';
    const fCount = subEdges.filter((e) => g.atoms[e.to].element === 'F').length;
    if (fCount >= 3) return '-CF₃';
    if (fCount === 2) return '-CF₂R';
    if (g.aromaticAtom[subIdx]) return '-Ar';
    if (g.hybridization[subIdx] === 'sp2') return '-C=C';
    if (g.hybridization[subIdx] === 'sp') return '-C≡C';
    if (hOnSub >= 3) return '-CH₃';
    if (hOnSub === 2) return '-CH₂R';
    if (hOnSub === 1) return '-CHR₂';
    return '-CR₃';
  }
  if (el === 'O') {
    if (subEdges.length === 0) return '-OH';
    if (subEdges.some((e) => isCarbonylCarbon(g, e.to))) return '-OCOR';
    if (subEdges.length === 1 && g.atoms[subEdges[0].to].element === 'C' && totalHOnAtom(g, subEdges[0].to) >= 3) return '-OCH₃';
    if (subEdges.some((e) => g.aromaticAtom[e.to])) return '-OAr';
    return '-OR';
  }
  if (el === 'N') {
    if (isNitroNitrogen(g, subIdx)) return '-NO₂';
    if (subEdges.some((e) => isCarbonylCarbon(g, e.to))) return '-NHCOR';
    if (subEdges.length === 0) return '-NH₂';
    return '-NR₂';
  }
  if (el === 'P') {
    if (isPhosphonateP(g, subIdx)) return '-P(=O)(OR)₂';
    if (isPhosphonylP(g, subIdx)) return '-P(=O)R₂';
    return '-PR₂';
  }
  if (el === 'F' || el === 'Cl' || el === 'Br' || el === 'I') return `-${el}`;
  if (el === 'S') {
    if (isSulfonylS(g, subIdx)) {
      const hasN = subEdges.some((e) => g.atoms[e.to].element === 'N');
      return hasN ? '-SO₂NR₂' : '-SO₂R';
    }
    if (isSulfoxideS(g, subIdx)) return '-S(=O)R';
    return subEdges.length === 0 ? '-SH' : '-SR';
  }
  if (el === 'B') return isBoronateB(g, subIdx) ? '-B(OR)₂' : '-BR₂';
  if (el === 'Si') return '-SiR₃';
  return `-${el}`;
}

function isKnownSubstituentElement(el: string): boolean {
  return ['C', 'O', 'N', 'F', 'Cl', 'Br', 'I', 'S', 'P', 'Si', 'B'].includes(el);
}

/**
 * Computes heteronuclear 19F and 31P couplings (both spin-1/2, 100% natural abundance)
 * for a target 13C or 1H parent atom using BFS topological distances (1 to 3 heavy-atom bonds).
 * Equivalent F/P atoms (same symmetry class and path length) merge into d/t/q multiplets.
 */
function computeHeteronuclearCouplings(
  g: MolGraph,
  idx: number,
  symClasses: string[],
  nucleus: NmrNucleus,
): NmrCoupling[] {
  const maxHeavyDist = 3;
  const dist = new Map<number, number>([[idx, 0]]);
  const parent = new Map<number, number>();
  const queue: number[] = [idx];

  while (queue.length > 0) {
    const u = queue.shift()!;
    const d = dist.get(u)!;
    if (d >= maxHeavyDist) continue;
    for (const e of g.adj[u]) {
      const v = e.to;
      if (g.atoms[v].element === 'H' || dist.has(v)) continue;
      dist.set(v, d + 1);
      parent.set(v, u);
      queue.push(v);
    }
  }

  // Group heteronuclear partners by (partnerNucleus, symmetryClass, pathLength)
  type HeteroGroup = {
    partnerNucleus: '19F' | '31P';
    pathLength: number;
    couplingSum: number;
    count: number;
  };
  const groups = new Map<string, HeteroGroup>();

  for (const [xIdx, d] of dist.entries()) {
    if (d === 0) continue;
    const xEl = g.atoms[xIdx].element;
    if (xEl !== 'F' && xEl !== 'P') continue;

    let jHz = 0;
    let pathLength = d;
    const partnerNucleus: '19F' | '31P' = xEl === 'F' ? '19F' : '31P';

    if (nucleus === '13C') {
      pathLength = d;
      if (xEl === 'F') {
        if (d === 1) {
          const fOnC = g.adj[idx].filter((e) => g.atoms[e.to].element === 'F').length;
          if (fOnC >= 3) jHz = 272.0; // -CF3
          else if (g.aromaticAtom[idx]) jHz = 245.0; // Ar-F
          else if (g.hybridization[idx] === 'sp2') jHz = 290.0; // =CF-
          else if (fOnC === 2) jHz = 240.0; // -CF2-
          else jHz = 170.0; // C(sp3)-F
        } else if (d === 2) {
          const mid = parent.get(xIdx)!;
          const fOnMid = g.adj[mid].filter((e) => g.atoms[e.to].element === 'F').length;
          if (fOnMid >= 3) jHz = 32.0; // C-CF3
          else if (g.aromaticAtom[idx] && g.aromaticAtom[mid]) jHz = 21.0; // Ar ortho-F
          else jHz = 20.0; // aliphatic 2J(C,F)
        } else if (d === 3) {
          const mid2 = parent.get(xIdx)!;
          const mid1 = parent.get(mid2);
          const fOnMid2 = g.adj[mid2].filter((e) => g.atoms[e.to].element === 'F').length;
          if (fOnMid2 >= 3) jHz = 3.8; // Ar ortho to CF3 / beta to CF3
          else if (g.aromaticAtom[idx] && mid1 !== undefined && g.aromaticAtom[mid1] && g.aromaticAtom[mid2]) jHz = 7.8; // Ar meta-F
          else jHz = 5.0; // aliphatic 3J(C,F)
        }
      } else {
        // 31P on 13C{1H}
        const isPhosOx = isPhosphonylP(g, xIdx);
        const isPhosEst = isPhosphonateP(g, xIdx);
        if (d === 1) {
          if (isPhosEst || isPhosOx) {
            jHz = g.aromaticAtom[idx] || g.hybridization[idx] === 'sp2' ? 178.0 : 144.0;
          } else {
            jHz = g.aromaticAtom[idx] || g.hybridization[idx] === 'sp2' ? 20.0 : 14.0;
          }
        } else if (d === 2) {
          const mid = parent.get(xIdx)!;
          if (g.atoms[mid].element === 'O') jHz = 6.5; // C-O-P(=O)
          else if (g.aromaticAtom[idx] && g.aromaticAtom[mid]) jHz = isPhosOx ? 10.2 : 12.0;
          else jHz = isPhosOx ? 8.5 : 10.0;
        } else if (d === 3) {
          const mid2 = parent.get(xIdx)!;
          const mid1 = parent.get(mid2);
          if (mid1 !== undefined && g.atoms[mid2].element === 'O') jHz = 6.0; // C-C-O-P(=O)
          else if (g.aromaticAtom[idx] && mid1 !== undefined && g.aromaticAtom[mid1] && g.aromaticAtom[mid2]) jHz = isPhosOx ? 14.5 : 7.0;
          else jHz = isPhosOx ? 11.0 : 7.5;
        }
      }
    } else {
      // 1H (attached to heavy atom idx -> nJ = (d + 1) bonds)
      pathLength = d + 1;
      if (xEl === 'F') {
        if (d === 1) {
          // 2J(H,F) geminal (~47 Hz)
          jHz = g.hybridization[idx] === 'sp2' ? 84.0 : 47.0;
        } else if (d === 2) {
          const mid = parent.get(xIdx)!;
          const fOnMid = g.adj[mid].filter((e) => g.atoms[e.to].element === 'F').length;
          if (g.aromaticAtom[idx] && g.aromaticAtom[mid]) jHz = 8.5; // Ar ortho-F 3J(H,F)
          else if (g.hybridization[idx] === 'sp2' && g.hybridization[mid] === 'sp2') jHz = 20.0;
          else if (fOnMid >= 3) jHz = 10.5; // H-C-CF3
          else jHz = 18.0; // aliphatic 3J(H,F)
        } else if (d === 3) {
          const mid2 = parent.get(xIdx)!;
          const mid1 = parent.get(mid2);
          if (g.aromaticAtom[idx] && mid1 !== undefined && g.aromaticAtom[mid1] && g.aromaticAtom[mid2]) {
            jHz = 5.5; // Ar meta-F 4J(H,F)
          }
          // Aliphatic 4J(H,F) is typically < 1 Hz and omitted
        }
      } else {
        // 31P on 1H
        const isPhosOx = isPhosphonylP(g, xIdx);
        if (d === 1) {
          // 2J(H,P): ~10-18 Hz
          jHz = isPhosOx ? 17.0 : 12.0;
        } else if (d === 2) {
          // 3J(H,P): ~8-15 Hz
          const mid = parent.get(xIdx)!;
          if (g.atoms[mid].element === 'O') jHz = 10.8; // P(=O)-O-CHn
          else if (g.aromaticAtom[idx] && g.aromaticAtom[mid]) jHz = isPhosOx ? 13.0 : 8.5;
          else jHz = isPhosOx ? 14.0 : 11.0;
        }
      }
    }

    if (jHz <= 0) continue;
    const key = `${partnerNucleus}|${symClasses[xIdx]}|${pathLength}`;
    const existing = groups.get(key);
    if (existing) {
      existing.couplingSum += jHz;
      existing.count += 1;
    } else {
      groups.set(key, { partnerNucleus, pathLength, couplingSum: jHz, count: 1 });
    }
  }

  return Array.from(groups.values())
    .map((grp): NmrCoupling => ({
      coupling: Number((grp.couplingSum / grp.count).toFixed(1)),
      multiplicity: multLetterForCount(grp.count),
      pathLength: grp.pathLength,
      partnerNucleus: grp.partnerNucleus,
    }))
    .filter((j) => Boolean(j.multiplicity))
    .sort((a, b) => b.coupling - a.coupling);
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
    if (isPhosphorylOxygen(g, nbIdx)) return 2.82; // -OP(=O)(OR)n (phosphonate/phosphate ester)
    if (nbHeavy.some((e) => g.aromaticAtom[e.to])) return 2.50; // -OAr (anisole ~3.79, phenetole ~4.03)
    return 2.25; // -OR
  }
  if (el === 'N') {
    if (isNitroNitrogen(g, nbIdx)) return 3.30; // -NO2
    if (g.aromaticAtom[nbIdx]) return 2.85; // heteroaryl N-R (N-Me-pyrrole 3.66, N-Me-imidazole 3.70, N-Me-indole 3.76, caffeine N7 4.00)
    if (isAmideNitrogen(g, nbIdx)) {
      const coCount = nbHeavy.filter((e) => g.atoms[e.to].element === 'C' && isCarbonylCarbon(g, e.to)).length;
      const hasAromaticN = nbHeavy.some((e) => g.aromaticAtom[e.to]);
      if (coCount >= 2 || hasAromaticN) return 2.50; // imide / cyclic acylurea / N-aryl amide (caffeine N1/N3 3.41/3.59, N-Me-acetanilide 3.27)
      return 2.25; // -NCOR
    }
    if (nbHeavy.some((e) => g.aromaticAtom[e.to])) return 2.05; // -NArR (N,N-dimethylaniline 2.94, N-methylaniline 2.83)
    if (nbHeavy.length === 0) return 1.55; // -NH2
    return 1.48; // -NR2
  }
  if (el === 'F') return 3.30;
  if (el === 'Cl') return 2.35;
  if (el === 'Br') return 2.15;
  if (el === 'I') return 1.95;
  if (el === 'S') {
    if (isSulfonylS(g, nbIdx)) return 2.16; // -SO2R / -SO2NR2 (methyl sulfone ~3.02 ppm)
    if (isSulfoxideS(g, nbIdx)) return 1.74; // -S(=O)R (DMSO ~2.60 ppm)
    return 1.45;
  }
  if (el === 'B') return -0.15;
  if (el === 'P') return isPhosphonylP(g, nbIdx) ? 0.58 : 0.25;
  if (el === 'Si') return -0.60;
  if (el === 'C') {
    if (isCarbonylCarbon(g, nbIdx)) {
      const cType = classifyCarbonyl(g, nbIdx);
      if (cType === 'aldehyde') return 1.15;
      if (cType === 'acid' || cType === 'ester' || cType === 'carbamate') return 1.20;
      if (cType === 'amide' || cType === 'urea') return 1.18;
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
      if (nAtoms.length === 2) {
        // Quinoxaline (1,4-diazanaphthalene) & Quinazoline (1,3-diazanaphthalene)
        const nInSameRing = nAtoms.every((nv) => rA.includes(nv)) || nAtoms.every((nv) => rB.includes(nv));
        if (nInSameRing) {
          const dNN = ringGraphDistance(g, fusedSet, nAtoms[0], nAtoms[1]);
          const inHetRing = rA.includes(nAtoms[0]) && rA.includes(nAtoms[1]);
          if (isBridge) {
            const adjN = g.adj[idx].some((e) => nAtoms.includes(e.to));
            return nucleus === '13C'
              ? { delta: dNN === 3 ? 143.0 : (adjN ? 150.0 : 124.9), label: dNN === 3 ? 'C(Qnx)' : 'C(Qnz)', ringNodes: fusedNodes }
              : null;
          }
          if (inHetRing) {
            if (dNN === 3) {
              // Quinoxaline C2/C3
              return nucleus === '1H'
                ? { delta: 8.85, label: 'Qnx-2/3', js: [], ringNodes: fusedNodes }
                : { delta: 145.0, label: 'C2/3(Qnx)', ringNodes: fusedNodes };
            }
            // Quinazoline C2 (between 2 N) vs C4 (next to 1 N)
            const adjNCount = g.adj[idx].filter((e) => nAtoms.includes(e.to)).length;
            if (adjNCount === 2) {
              return nucleus === '1H'
                ? { delta: 9.29, label: 'Qnz-2', js: [], ringNodes: fusedNodes }
                : { delta: 155.4, label: 'C2(Qnz)', ringNodes: fusedNodes };
            }
            return nucleus === '1H'
              ? { delta: 9.38, label: 'Qnz-4', js: [], ringNodes: fusedNodes }
              : { delta: 160.2, label: 'C4(Qnz)', ringNodes: fusedNodes };
          }
          const dBridge = Math.min(ringGraphDistance(g, fusedSet, idx, shared[0]), ringGraphDistance(g, fusedSet, idx, shared[1]));
          return dBridge === 1
            ? (nucleus === '1H' ? { delta: 8.08, label: 'Biaz-α', js: [{ coupling: 8.2, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes } : { delta: 129.5, label: 'C-α(Biaz)', ringNodes: fusedNodes })
            : (nucleus === '1H' ? { delta: 7.76, label: 'Biaz-β', js: [{ coupling: 7.6, multiplicity: 't', pathLength: 3 }], ringNodes: fusedNodes } : { delta: 129.8, label: 'C-β(Biaz)', ringNodes: fusedNodes });
        }
      }
    }
  }

  // Check fused 6+5 system (indole / benzofuran / benzothiophene / benzimidazole / benzoxazole / benzothiazole)
  for (const r6 of rings6) {
    for (const r5 of rings5) {
      const shared = r6.filter((v) => r5.includes(v));
      if (shared.length !== 2) continue;
      if (!r6.includes(idx) && !r5.includes(idx)) continue;
      const heteros5 = r5.filter((v) => g.atoms[v].element !== 'C');
      if (heteros5.length === 0) continue;
      const fusedSet = new Set([...r6, ...r5]);
      const fusedNodes = Array.from(fusedSet);
      const isBridge = shared.includes(idx);

      // Fused 6+5 with 2 heteroatoms in the 5-ring (benzimidazole, benzoxazole, benzothiazole)
      if (heteros5.length === 2) {
        const els5 = heteros5.map((v) => g.atoms[v].element).sort().join('');
        const nextToS = g.adj[idx].some((e) => heteros5.includes(e.to) && g.atoms[e.to].element === 'S');
        const nextToO = g.adj[idx].some((e) => heteros5.includes(e.to) && g.atoms[e.to].element === 'O');
        if (r5.includes(idx) && !isBridge) {
          if (els5 === 'NN') {
            return nucleus === '1H'
              ? { delta: 8.12, label: 'BIm-2', js: [], ringNodes: fusedNodes }
              : { delta: 141.5, label: 'C2(BIm)', ringNodes: fusedNodes };
          }
          if (els5 === 'NO') {
            return nucleus === '1H'
              ? { delta: 8.10, label: 'BOx-2', js: [], ringNodes: fusedNodes }
              : { delta: 152.6, label: 'C2(BOx)', ringNodes: fusedNodes };
          }
          if (els5 === 'NS') {
            return nucleus === '1H'
              ? { delta: 8.98, label: 'BThz-2', js: [], ringNodes: fusedNodes }
              : { delta: 153.9, label: 'C2(BThz)', ringNodes: fusedNodes };
          }
        }
        if (isBridge) {
          if (nucleus !== '13C') return null;
          if (els5 === 'NN') return { delta: 138.6, label: 'C(BIm)', ringNodes: fusedNodes };
          if (els5 === 'NO') return { delta: nextToO ? 150.0 : 140.2, label: 'C(BOx)', ringNodes: fusedNodes };
          if (els5 === 'NS') return { delta: nextToS ? 133.7 : 153.2, label: 'C(BThz)', ringNodes: fusedNodes };
        }
        const dBridge = Math.min(ringGraphDistance(g, fusedSet, idx, shared[0]), ringGraphDistance(g, fusedSet, idx, shared[1]));
        if (els5 === 'NN') {
          return dBridge === 1
            ? (nucleus === '1H' ? { delta: 7.64, label: 'BIm-4/7', js: [{ coupling: 7.8, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes } : { delta: 115.4, label: 'C4/7(BIm)', ringNodes: fusedNodes })
            : (nucleus === '1H' ? { delta: 7.26, label: 'BIm-5/6', js: [{ coupling: 7.5, multiplicity: 't', pathLength: 3 }], ringNodes: fusedNodes } : { delta: 122.9, label: 'C5/6(BIm)', ringNodes: fusedNodes });
        }
        if (els5 === 'NO') {
          return dBridge === 1
            ? (nucleus === '1H' ? { delta: 7.66, label: 'BOx-4/7', js: [{ coupling: 7.9, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes } : { delta: 115.6, label: 'C4/7(BOx)', ringNodes: fusedNodes })
            : (nucleus === '1H' ? { delta: 7.37, label: 'BOx-5/6', js: [{ coupling: 7.5, multiplicity: 't', pathLength: 3 }], ringNodes: fusedNodes } : { delta: 125.1, label: 'C5/6(BOx)', ringNodes: fusedNodes });
        }
        if (els5 === 'NS') {
          return dBridge === 1
            ? (nucleus === '1H' ? { delta: 8.03, label: 'BThz-4/7', js: [{ coupling: 8.0, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes } : { delta: 122.6, label: 'C4/7(BThz)', ringNodes: fusedNodes })
            : (nucleus === '1H' ? { delta: 7.46, label: 'BThz-5/6', js: [{ coupling: 7.6, multiplicity: 't', pathLength: 3 }], ringNodes: fusedNodes } : { delta: 125.7, label: 'C5/6(BThz)', ringNodes: fusedNodes });
        }
      }

      const hetero5 = heteros5[0];
      const hEl = g.atoms[hetero5].element;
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

  // Monocyclic 6-membered heteroaromatics (pyridine, pyrimidine, pyrazine, pyridazine)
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
      const dNN = ringGraphDistance(g, rSet, nPositions[0], nPositions[1]);
      if (dNN === 3) {
        // Pyrazine (1,4-diazine)
        return nucleus === '1H'
          ? { delta: 8.60, label: 'Pyz', js: [], ringNodes: ring6 }
          : { delta: 145.1, label: 'C(Pyz)', ringNodes: ring6 };
      }
      if (dNN === 1) {
        // Pyridazine (1,2-diazine)
        const dMin = Math.min(...nPositions.map((np) => ringGraphDistance(g, rSet, idx, np)));
        if (dMin === 1) {
          return nucleus === '1H'
            ? { delta: 9.20, label: 'Pyd-3/6', js: [{ coupling: 4.9, multiplicity: 'd', pathLength: 3 }], ringNodes: ring6 }
            : { delta: 152.3, label: 'C3/6(Pyd)', ringNodes: ring6 };
        }
        return nucleus === '1H'
          ? { delta: 7.54, label: 'Pyd-4/5', js: [{ coupling: 4.9, multiplicity: 'd', pathLength: 3 }], ringNodes: ring6 }
          : { delta: 127.0, label: 'C4/5(Pyd)', ringNodes: ring6 };
      }
      // Pyrimidine (1,3-diazine)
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

  // Monocyclic 5-membered heteroaromatics (furan, thiophene, pyrrole, imidazole, pyrazole, oxazole, isoxazole, thiazole, triazoles)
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
    if (heteros.length === 2) {
      const els = heteros.map((v) => g.atoms[v].element).sort().join('');
      const dHH = ringGraphDistance(g, rSet, heteros[0], heteros[1]);
      if (els === 'NN') {
        if (dHH === 1) {
          // Pyrazole (1,2-diazole)
          const adjN = heteros.some((nv) => ringGraphDistance(g, rSet, idx, nv) === 1);
          return adjN
            ? (nucleus === '1H' ? { delta: 7.61, label: 'Pz-3/5', js: [{ coupling: 2.1, multiplicity: 'd', pathLength: 3 }], ringNodes: ring5 } : { delta: 134.6, label: 'C3/5(Pz)', ringNodes: ring5 })
            : (nucleus === '1H' ? { delta: 6.33, label: 'Pz-4', js: [{ coupling: 2.1, multiplicity: 't', pathLength: 3 }], ringNodes: ring5 } : { delta: 105.0, label: 'C4(Pz)', ringNodes: ring5 });
        }
        // Imidazole (1,3-diazole)
        const betweenN = heteros.every((nv) => ringGraphDistance(g, rSet, idx, nv) === 1);
        return betweenN
          ? (nucleus === '1H' ? { delta: 7.72, label: 'Im-2', js: [], ringNodes: ring5 } : { delta: 135.4, label: 'C2(Im)', ringNodes: ring5 })
          : (nucleus === '1H' ? { delta: 7.12, label: 'Im-4/5', js: [], ringNodes: ring5 } : { delta: 122.0, label: 'C4/5(Im)', ringNodes: ring5 });
      }
      if (els === 'NO') {
        const oIdx = heteros.find((v) => g.atoms[v].element === 'O')!;
        const nIdx = heteros.find((v) => g.atoms[v].element === 'N')!;
        const dO = ringGraphDistance(g, rSet, idx, oIdx);
        const dN = ringGraphDistance(g, rSet, idx, nIdx);
        if (dHH === 2) {
          // Oxazole (1,3-O,N)
          if (dO === 1 && dN === 1) return nucleus === '1H' ? { delta: 7.90, label: 'Ox-2', js: [], ringNodes: ring5 } : { delta: 150.6, label: 'C2(Ox)', ringNodes: ring5 };
          if (dO === 1) return nucleus === '1H' ? { delta: 7.70, label: 'Ox-5', js: [{ coupling: 0.9, multiplicity: 'd', pathLength: 3 }], ringNodes: ring5 } : { delta: 138.1, label: 'C5(Ox)', ringNodes: ring5 };
          return nucleus === '1H' ? { delta: 7.12, label: 'Ox-4', js: [{ coupling: 0.9, multiplicity: 'd', pathLength: 3 }], ringNodes: ring5 } : { delta: 125.4, label: 'C4(Ox)', ringNodes: ring5 };
        }
        // Isoxazole (1,2-O,N)
        if (dO === 1) return nucleus === '1H' ? { delta: 8.44, label: 'Isox-5', js: [{ coupling: 1.8, multiplicity: 'd', pathLength: 3 }], ringNodes: ring5 } : { delta: 158.9, label: 'C5(Isox)', ringNodes: ring5 };
        if (dN === 1) return nucleus === '1H' ? { delta: 8.15, label: 'Isox-3', js: [{ coupling: 1.8, multiplicity: 'd', pathLength: 3 }], ringNodes: ring5 } : { delta: 150.0, label: 'C3(Isox)', ringNodes: ring5 };
        return nucleus === '1H' ? { delta: 6.32, label: 'Isox-4', js: [{ coupling: 1.8, multiplicity: 't', pathLength: 3 }], ringNodes: ring5 } : { delta: 104.5, label: 'C4(Isox)', ringNodes: ring5 };
      }
      if (els === 'NS') {
        const sIdx = heteros.find((v) => g.atoms[v].element === 'S')!;
        const nIdx = heteros.find((v) => g.atoms[v].element === 'N')!;
        const dS = ringGraphDistance(g, rSet, idx, sIdx);
        const dN = ringGraphDistance(g, rSet, idx, nIdx);
        if (dHH === 2) {
          // Thiazole (1,3-S,N)
          if (dS === 1 && dN === 1) return nucleus === '1H' ? { delta: 8.88, label: 'Thz-2', js: [], ringNodes: ring5 } : { delta: 153.4, label: 'C2(Thz)', ringNodes: ring5 };
          if (dN === 1) return nucleus === '1H' ? { delta: 7.98, label: 'Thz-4', js: [{ coupling: 3.2, multiplicity: 'd', pathLength: 3 }], ringNodes: ring5 } : { delta: 143.7, label: 'C4(Thz)', ringNodes: ring5 };
          return nucleus === '1H' ? { delta: 7.41, label: 'Thz-5', js: [{ coupling: 3.2, multiplicity: 'd', pathLength: 3 }], ringNodes: ring5 } : { delta: 119.7, label: 'C5(Thz)', ringNodes: ring5 };
        }
        // Isothiazole (1,2-S,N)
        if (dS === 1) return nucleus === '1H' ? { delta: 8.72, label: 'Isthz-5', js: [{ coupling: 4.7, multiplicity: 'd', pathLength: 3 }], ringNodes: ring5 } : { delta: 147.8, label: 'C5(Isthz)', ringNodes: ring5 };
        if (dN === 1) return nucleus === '1H' ? { delta: 8.54, label: 'Isthz-3', js: [{ coupling: 1.7, multiplicity: 'd', pathLength: 3 }], ringNodes: ring5 } : { delta: 157.0, label: 'C3(Isthz)', ringNodes: ring5 };
        return nucleus === '1H' ? { delta: 7.26, label: 'Isthz-4', js: [{ coupling: 4.7, multiplicity: 'd', pathLength: 3 }], ringNodes: ring5 } : { delta: 123.4, label: 'C4(Isthz)', ringNodes: ring5 };
      }
    }
    if (heteros.length === 3 && heteros.every((v) => g.atoms[v].element === 'N')) {
      // 1,2,3-Triazole vs 1,2,4-Triazole
      const adjNCount = g.adj[idx].filter((e) => heteros.includes(e.to)).length;
      if (adjNCount === 2) {
        // 1,2,4-triazole C3/C5 (between 2 N)
        return nucleus === '1H'
          ? { delta: 8.20, label: '1,2,4-Trz', js: [], ringNodes: ring5 }
          : { delta: 147.4, label: 'C(1,2,4-Trz)', ringNodes: ring5 };
      }
      // 1,2,3-triazole C4/C5
      return nucleus === '1H'
        ? { delta: 7.78, label: '1,2,3-Trz', js: [], ringNodes: ring5 }
        : { delta: 130.4, label: 'C(1,2,3-Trz)', ringNodes: ring5 };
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
  confidence: NmrConfidence;
  sourceRule: NmrSourceRule;
  breakdown: string[];
  /** For diastereotopic CH2 or terminal =CH2 signals, emits a pair of 1H signals (`a` and `b`). */
  subRole?: 'a' | 'b';
  /** Optional explicit pair of inequivalent 1H signals (e.g. terminal alkene =CH2 trans/cis). */
  pair?: [ProtonSignalDraft, ProtonSignalDraft];
}

function appendSolventLine(
  breakdown: string[],
  solvent: NmrSolvent,
  offset: number,
  digits: number,
): void {
  if (solvent !== 'CDCl3' && Math.abs(offset) >= 0.005) {
    breakdown.push(`Disolvente ${NMR_SOLVENTS[solvent].label}: ${fmtSigned(offset, digits)} ppm`);
  }
}

function mergeHeteroJs(baseJs: NmrCoupling[], heteroJs: NmrCoupling[]): NmrCoupling[] {
  if (heteroJs.length === 0) return baseJs;
  return [...baseJs, ...heteroJs].sort((a, b) => b.coupling - a.coupling);
}

function predictProtonDeltaAndJs(
  g: MolGraph,
  idx: number,
  symClasses: string[],
  includeExchangeable: boolean,
  solvent: NmrSolvent,
  firstOrderOnly = false,
  conformer3d?: Conformer3dNmrData | null,
  phMode: NmrPhMode = 'neutral',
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
  const makeExch = (base: number, off: number, label: string): ProtonSignalDraft => {
    const breakdown = [
      `Base protón intercambiable (${label}): ${base.toFixed(2)} ppm`,
      'Sensible a concentración, temperatura y puentes de H',
    ];
    appendSolventLine(breakdown, solvent, off, 2);
    return {
      delta: base + off,
      js: [],
      multiplicity: 'br s',
      label,
      exchangeable: true,
      confidence: 'low',
      sourceRule: 'additive',
      breakdown,
    };
  };
  if (el === 'O') {
    if (heavyNb.length === 1) {
      const nb = heavyNb[0].to;
      if (isCarbonylCarbon(g, nb)) return makeExch(11.4, solOff.cooh, 'COOH');
      if (g.aromaticAtom[nb]) return makeExch(5.5, solOff.arOh, 'Ar-OH');
      return makeExch(2.6, solOff.oh, 'OH');
    }
    return makeExch(4.7, 0, 'H₂O');
  }
  if (el === 'N') {
    if (heavyNb.some((e) => isCarbonylCarbon(g, e.to))) return makeExch(7.4, solOff.conh, 'CONH');
    if (heavyNb.some((e) => g.aromaticAtom[e.to])) return makeExch(4.0, solOff.nh, 'Ar-NH');
    return makeExch(1.8, solOff.nh, 'NH');
  }
  if (el === 'S') {
    const isAr = heavyNb.some((e) => g.aromaticAtom[e.to]);
    return makeExch(isAr ? 3.5 : 1.5, 0, 'SH');
  }
  if (el !== 'C') return null;

  // Heteronuclear 19F / 31P couplings on 1H (spin-1/2, 100% natural abundance)
  const heteroJs = computeHeteronuclearCouplings(g, idx, symClasses, '1H');

  // Attempt high-specificity hierarchical HOSE lookup (sphere >= 2, or full-molecule sphere 1)
  const hoseCodes = getHoseCodesForAtom(g, idx, 4);
  const hoseHit = lookupHoseShift(hoseCodes, '1H', 2);
  const hoseConfidence = (hit: NonNullable<typeof hoseHit>): NmrConfidence =>
    hit.sphere >= 3 || hit.sphere === hoseCodes.length ? 'high' : 'medium';
  const hoseBreakdown = (hit: NonNullable<typeof hoseHit>, solOffset: number): string[] => {
    const fullTag = hit.sphere === hoseCodes.length ? ' (molécula completa)' : '';
    const lines = [`HOSE esfera ${hit.sphere}${fullTag} (referencia CDCl₃): ${hit.delta.toFixed(2)} ppm`];
    appendSolventLine(lines, solvent, solOffset, 2);
    return lines;
  };

  // Aldehyde H
  if (isCarbonylCarbon(g, idx) && hCount >= 1) {
    const vicSp3 = heavyNb.find((e) => g.atoms[e.to].element === 'C' && g.hybridization[e.to] === 'sp3');
    const vicSp2 = heavyNb.find((e) => (
      g.atoms[e.to].element === 'C' &&
      g.hybridization[e.to] === 'sp2' &&
      !g.aromaticAtom[e.to] &&
      !isCarbonylCarbon(g, e.to)
    ));
    const baseJs: NmrCoupling[] = [];
    if (vicSp3) {
      const vicH = totalHOnAtom(g, vicSp3.to);
      if (vicH > 0) baseJs.push({ coupling: 2.2, multiplicity: multLetterForCount(vicH), pathLength: 3 });
    } else if (vicSp2) {
      const vicH = totalHOnAtom(g, vicSp2.to);
      if (vicH > 0) baseJs.push({ coupling: 7.7, multiplicity: multLetterForCount(vicH), pathLength: 3 });
    }
    const js = mergeHeteroJs(baseJs, heteroJs);
    const isArAld = heavyNb.some((e) => g.aromaticAtom[e.to]);
    const baseDelta = hoseHit ? hoseHit.delta : (isArAld ? 10.02 : 9.78);
    const breakdown = hoseHit
      ? hoseBreakdown(hoseHit, solOff.aldehyde)
      : [
          `Base aldehído ${isArAld ? 'aromático (ArCHO)' : 'alifático (RCHO)'}: ${baseDelta.toFixed(2)} ppm`,
        ];
    if (!hoseHit) appendSolventLine(breakdown, solvent, solOff.aldehyde, 2);
    return {
      delta: baseDelta + solOff.aldehyde,
      js,
      multiplicity: inferMultiplicityFromJs(js, '1H'),
      label: hoseHit?.label ?? 'CHO',
      hoseSphere: hoseHit?.sphere,
      confidence: hoseHit ? hoseConfidence(hoseHit) : 'medium',
      sourceRule: hoseHit ? 'hose' : 'additive',
      breakdown,
    };
  }

  // Aromatic ring proton (check heterocycles / fused rings first, then substituted benzene)
  if (g.aromaticAtom[idx]) {
    const hetFused = lookupHeteroOrFusedBase(g, idx, '1H');
    if (hetFused) {
      let delta = hetFused.delta;
      const rSet = new Set(hetFused.ringNodes);
      const breakdown = [`Base heterociclo/fusionado ${hetFused.label} (CDCl₃): ${hetFused.delta.toFixed(2)} ppm`];
      let exoSubs = 0;
      let hasExoticSub = false;
      // Add substituent increments if ring carries exocyclic substituents
      for (const node of hetFused.ringNodes) {
        const subs = g.adj[node].filter((e) => !rSet.has(e.to) && g.atoms[e.to].element !== 'H');
        if (!subs.length) continue;
        const dist = ringGraphDistance(g, rSet, idx, node);
        if (dist < 1 || dist > 3) continue;
        for (const s of subs) {
          exoSubs += 1;
          if (!isKnownSubstituentElement(g.atoms[s.to].element)) hasExoticSub = true;
          const inc = aromaticSubIncrements(g, node, s.to);
          const posName = dist === 1 ? 'orto' : dist === 2 ? 'meta' : 'para';
          const val = dist === 1 ? inc.hOrtho : dist === 2 ? inc.hMeta : inc.hPara;
          delta += val;
          if (Math.abs(val) >= 0.005) {
            breakdown.push(`${posName} ${describeSubstituent(g, node, s.to)}: ${fmtSigned(val, 2)} ppm`);
          }
        }
      }
      // D2O acidic protonation of basic aromatic N heterocycles (pyridinium/imidazolium downfield shift)
      if (solvent === 'D2O' && phMode === 'acidic') {
        const hasBasicRingN = hetFused.ringNodes.some((v) => g.atoms[v].element === 'N' && totalHOnAtom(g, v) === 0);
        if (hasBasicRingN) {
          const dN = Math.min(
            ...hetFused.ringNodes
              .filter((v) => g.atoms[v].element === 'N' && totalHOnAtom(g, v) === 0)
              .map((nv) => ringGraphDistance(g, rSet, idx, nv)),
          );
          const pShift = dN === 1 ? 0.45 : dN === 3 ? 0.82 : 0.65;
          delta += pShift;
          breakdown.push(`Protonación en D₂O ácida (N⁺H): ${fmtSigned(pShift, 2)} ppm`);
        }
      }
      appendSolventLine(breakdown, solvent, solOff.aromatic, 2);
      const js = mergeHeteroJs(hetFused.js ?? [], heteroJs);
      const confidence: NmrConfidence = exoSubs === 0 ? 'high' : (exoSubs <= 2 && !hasExoticSub ? 'medium' : 'low');
      return {
        delta: Math.max(5.5, Math.min(10.5, delta + solOff.aromatic)),
        js,
        multiplicity: inferMultiplicityFromJs(js, '1H'),
        label: hetFused.label,
        confidence,
        sourceRule: 'heterocycle',
        breakdown,
      };
    }

    const ring6 = g.rings.find((r) => r.length === 6 && r.includes(idx));
    if (ring6) {
      let delta = hoseHit ? hoseHit.delta : 7.26;
      const pos = ring6.indexOf(idx);
      const breakdown: string[] = [];
      let totalSubs = 0;
      let hasExoticSub = false;
      if (hoseHit) {
        breakdown.push(...hoseBreakdown(hoseHit, solOff.aromatic));
      } else {
        breakdown.push('Base benceno: 7.26 ppm');
        for (let d = 1; d <= 5; d += 1) {
          const other = ring6[(pos + d) % 6];
          const dist = Math.min(d, 6 - d);
          const subs = g.adj[other].filter((e) => !ring6.includes(e.to) && g.atoms[e.to].element !== 'H');
          for (const s of subs) {
            totalSubs += 1;
            if (!isKnownSubstituentElement(g.atoms[s.to].element)) hasExoticSub = true;
            const inc = aromaticSubIncrements(g, other, s.to);
            const posName = dist === 1 ? 'orto' : dist === 2 ? 'meta' : 'para';
            const val = dist === 1 ? inc.hOrtho : dist === 2 ? inc.hMeta : inc.hPara;
            delta += val;
            if (Math.abs(val) >= 0.005) {
              breakdown.push(`${posName} ${describeSubstituent(g, other, s.to)}: ${fmtSigned(val, 2)} ppm`);
            }
          }
        }
        appendSolventLine(breakdown, solvent, solOff.aromatic, 2);
      }
      const symSelf = symClasses[idx];
      const isDiffH = (v: number) => g.atoms[v].element === 'C' && totalHOnAtom(g, v) > 0 && symClasses[v] !== symSelf;
      const orthoHCount = [ring6[(pos + 1) % 6], ring6[(pos + 5) % 6]].filter(isDiffH).length;
      const metaHCount = [ring6[(pos + 2) % 6], ring6[(pos + 4) % 6]].filter(isDiffH).length;
      const paraHCount = isDiffH(ring6[(pos + 3) % 6]) ? 1 : 0;
      const baseJs: NmrCoupling[] = [];
      // Symmetric long-range aromatic couplings (3J ortho ~8.0 Hz, 4J meta ~1.4 Hz, 5J para ~0.5 Hz)
      // skipping magnetically equivalent ring positions (fixes benzene s, 6H and p-xylene s, 4H)
      if (orthoHCount === 1) baseJs.push({ coupling: 8.0, multiplicity: 'd', pathLength: 3 });
      else if (orthoHCount === 2) baseJs.push({ coupling: 7.7, multiplicity: 't', pathLength: 3 });
      if (metaHCount === 1) baseJs.push({ coupling: 1.4, multiplicity: 'd', pathLength: 4 });
      else if (metaHCount === 2) baseJs.push({ coupling: 1.4, multiplicity: 't', pathLength: 4 });
      if (paraHCount === 1 && orthoHCount >= 1) baseJs.push({ coupling: 0.5, multiplicity: 'd', pathLength: 5 });
      const js = mergeHeteroJs(baseJs, heteroJs);
      // D2O basic phenolate deprotonation (Ar-OH -> Ar-O⁻ upfield shift on ortho/para H)
      if (solvent === 'D2O' && phMode === 'basic') {
        for (let d = 1; d <= 5; d += 1) {
          const other = ring6[(pos + d) % 6];
          const dist = Math.min(d, 6 - d);
          const hasPhenolOH = g.adj[other].some((e) => (
            !ring6.includes(e.to) && g.atoms[e.to].element === 'O' && totalHOnAtom(g, e.to) >= 1
          ));
          if (hasPhenolOH) {
            const pShift = dist === 1 ? -0.35 : dist === 3 ? -0.55 : -0.10;
            delta += pShift;
            breakdown.push(`Desprotonación fenolato en D₂O básica (Ar-O⁻): ${fmtSigned(pShift, 2)} ppm`);
          }
        }
      }
      const confidence: NmrConfidence = hoseHit
        ? hoseConfidence(hoseHit)
        : (totalSubs <= 2 && !hasExoticSub ? 'medium' : 'low');
      return {
        delta: Math.max(5.5, Math.min(9.8, delta + solOff.aromatic)),
        js,
        multiplicity: inferMultiplicityFromJs(js, '1H'),
        label: hoseHit?.label ?? 'Ar-H',
        hoseSphere: hoseHit?.sphere,
        confidence,
        sourceRule: hoseHit ? 'hose' : 'additive',
        breakdown,
      };
    }
  }

  // Alkene proton (Pascual-Meier-Simon), plus allenes (=C=) and quinones
  if (g.hybridization[idx] === 'sp2') {
    const doubleEdge = heavyNb.find((e) => e.order === 2 && g.atoms[e.to].element === 'C');
    if (doubleEdge) {
      const partnerIdx = doubleEdge.to;
      // Allenic terminal proton (H-C=C=C)
      if (isAlleneCenter(g, partnerIdx)) {
        const selfAlkyl = heavyNb.filter((e) => e.to !== partnerIdx && g.atoms[e.to].element === 'C').length;
        const alleneH = 4.67 + 0.38 * selfAlkyl;
        const breakdown = [`Base aleno (=CH): 4.67 ppm`];
        if (selfAlkyl > 0) breakdown.push(`Sustituyente alquilo geminal (${selfAlkyl}): ${fmtSigned(0.38 * selfAlkyl, 2)} ppm`);
        appendSolventLine(breakdown, solvent, solOff.alkene, 2);
        return {
          delta: alleneH + solOff.alkene,
          js: heteroJs,
          multiplicity: inferMultiplicityFromJs(heteroJs, '1H'),
          label: '=CH (allene)',
          confidence: 'medium',
          sourceRule: 'additive',
          breakdown,
        };
      }
      // Quinone ring proton (1,4- or 1,2-quinone)
      const qKind = detectQuinoneKind(g, idx);
      if (qKind) {
        const baseQ = qKind === 'para' ? 6.78 : 6.60;
        const breakdown = [`Base quinona (${qKind === 'para' ? '1,4' : '1,2'}): ${baseQ.toFixed(2)} ppm`];
        appendSolventLine(breakdown, solvent, solOff.aromatic, 2);
        return {
          delta: baseQ + solOff.aromatic,
          js: heteroJs,
          multiplicity: inferMultiplicityFromJs(heteroJs, '1H'),
          label: '=CH (quinone)',
          confidence: 'medium',
          sourceRule: 'additive',
          breakdown,
        };
      }
      let delta = 5.25;
      const breakdown = ['Base alqueno (Pascual–Meier–Simon): 5.25 ppm'];
      const selfSubs = heavyNb.filter((e) => e.to !== partnerIdx);
      let hasExoticSub = false;
      for (const s of selfSubs) {
        if (!isKnownSubstituentElement(g.atoms[s.to].element)) hasExoticSub = true;
        const v = alkeneSubIncrementsH(g, idx, s.to).gem;
        delta += v;
        if (Math.abs(v) >= 0.005) breakdown.push(`gem ${describeSubstituent(g, idx, s.to)}: ${fmtSigned(v, 2)} ppm`);
      }
      const partnerSubs = g.adj[partnerIdx].filter((e) => e.to !== idx && g.atoms[e.to].element !== 'H');
      for (const s of partnerSubs) {
        if (!isKnownSubstituentElement(g.atoms[s.to].element)) hasExoticSub = true;
      }
      const baseJs: NmrCoupling[] = [];
      const partnerH = totalHOnAtom(g, partnerIdx);
      let ambiguousGeom = false;
      if (partnerSubs.length === 2) {
        const inc0 = alkeneSubIncrementsH(g, partnerIdx, partnerSubs[0].to);
        const inc1 = alkeneSubIncrementsH(g, partnerIdx, partnerSubs[1].to);
        const avg = (inc0.cis + inc1.trans + inc0.trans + inc1.cis) / 2;
        delta += avg;
        breakdown.push(`cis/trans promedio (${describeSubstituent(g, partnerIdx, partnerSubs[0].to)}, ${describeSubstituent(g, partnerIdx, partnerSubs[1].to)}): ${fmtSigned(avg, 2)} ppm`);
      } else if (partnerSubs.length === 1) {
        const inc = alkeneSubIncrementsH(g, partnerIdx, partnerSubs[0].to);
        const subName = describeSubstituent(g, partnerIdx, partnerSubs[0].to);
        // Terminal monosubstituted =CH2 (e.g. styrene, methyl acrylate): emit distinct H_trans and H_cis 1H dd signals
        if (hCount === 2 && selfSubs.length === 0 && partnerH === 1) {
          const dTrans = Math.max(4.0, Math.min(9.0, 5.25 + inc.cis + solOff.alkene));
          const dCis = Math.max(4.0, Math.min(9.0, 5.25 + inc.trans + solOff.alkene));
          const hiD = Math.max(dTrans, dCis);
          const loD = Math.min(dTrans, dCis);
          const hiIsTrans = dTrans >= dCis;
          const makeTerm = (dVal: number, isTransH: boolean, role: 'a' | 'b'): ProtonSignalDraft => {
            const termJs = mergeHeteroJs([
              { coupling: isTransH ? 17.3 : 10.5, multiplicity: 'd', pathLength: 3 },
              { coupling: 1.5, multiplicity: 'd', pathLength: 2 },
            ], heteroJs);
            const tBreak = [
              'Base alqueno (Pascual–Meier–Simon): 5.25 ppm',
              `${isTransH ? 'cis' : 'trans'} ${subName}: ${fmtSigned(isTransH ? inc.cis : inc.trans, 2)} ppm`,
            ];
            appendSolventLine(tBreak, solvent, solOff.alkene, 2);
            return {
              delta: dVal,
              js: termJs,
              multiplicity: inferMultiplicityFromJs(termJs, '1H'),
              label: isTransH ? '=CH₂ (trans)' : '=CH₂ (cis)',
              subRole: role,
              confidence: hasExoticSub ? 'low' : 'medium',
              sourceRule: 'additive',
              breakdown: tBreak,
            };
          };
          const draftA = makeTerm(hiD, hiIsTrans, 'a');
          const draftB = makeTerm(loD, !hiIsTrans, 'b');
          return { ...draftA, delta: (hiD + loD) / 2, pair: [draftA, draftB] };
        }
        const isTrans = detectAlkeneTrans(g.atoms, idx, partnerIdx, selfSubs[0]?.to, partnerSubs[0].to);
        if (isTrans === true) {
          delta += inc.cis;
          breakdown.push(`cis ${subName} (E/trans): ${fmtSigned(inc.cis, 2)} ppm`);
          if (partnerH === 1) baseJs.push({ coupling: 15.2, multiplicity: 'd', pathLength: 3 });
        } else if (isTrans === false) {
          delta += inc.trans;
          breakdown.push(`trans ${subName} (Z/cis): ${fmtSigned(inc.trans, 2)} ppm`);
          if (partnerH === 1) baseJs.push({ coupling: 10.2, multiplicity: 'd', pathLength: 3 });
        } else {
          ambiguousGeom = true;
          const avg = (inc.cis + inc.trans) / 2;
          delta += avg;
          breakdown.push(`cis/trans promedio ${subName}: ${fmtSigned(avg, 2)} ppm`);
          if (partnerH === 1) baseJs.push({ coupling: 12.8, multiplicity: 'd', pathLength: 3 });
        }
      } else if (partnerH === 2) {
        baseJs.push({ coupling: 17.3, multiplicity: 'd', pathLength: 3 });
        baseJs.push({ coupling: 10.5, multiplicity: 'd', pathLength: 3 });
      }
      // Also capture allylic 3J with an adjacent sp3 CHn or conjugated aldehyde -CHO substituent on the same alkene carbon
      for (const s of selfSubs) {
        if (g.atoms[s.to].element === 'C' && g.hybridization[s.to] === 'sp3') {
          const vh = totalHOnAtom(g, s.to);
          if (vh > 0) baseJs.push({ coupling: 6.4, multiplicity: multLetterForCount(vh), pathLength: 3 });
        } else if (g.atoms[s.to].element === 'C' && isCarbonylCarbon(g, s.to) && totalHOnAtom(g, s.to) >= 1) {
          baseJs.push({ coupling: 7.7, multiplicity: 'd', pathLength: 3 });
        }
      }
      appendSolventLine(breakdown, solvent, solOff.alkene, 2);
      const js = mergeHeteroJs(baseJs, heteroJs);
      const totalAlkeneSubs = selfSubs.length + partnerSubs.length;
      const strainedRing = g.ringSizes[idx].some((r) => r <= 4);
      const confidence: NmrConfidence = (totalAlkeneSubs <= 2 && !hasExoticSub && !strainedRing && !ambiguousGeom) ? 'medium' : 'low';
      return {
        delta: Math.max(4.0, Math.min(9.0, delta + solOff.alkene)),
        js,
        multiplicity: inferMultiplicityFromJs(js, '1H'),
        label: '=CH',
        confidence,
        sourceRule: 'additive',
        breakdown,
      };
    }
  }

  // Terminal alkyne proton (higher shift when conjugated with an aryl ring, e.g. phenylacetylene ~3.08 ppm)
  if (g.hybridization[idx] === 'sp') {
    const tripleEdge = heavyNb.find((e) => e.order >= 3);
    const conjAr = tripleEdge
      ? g.adj[tripleEdge.to].some((e) => e.to !== idx && g.aromaticAtom[e.to])
      : false;
    const useHose = !conjAr && Boolean(hoseHit);
    const baseDelta = conjAr ? 3.08 : (hoseHit ? hoseHit.delta : 2.35);
    const breakdown = useHose && hoseHit
      ? hoseBreakdown(hoseHit, solOff.aliphatic)
      : [`Base alquino terminal ≡CH${conjAr ? ' (conjugado Ar)' : ''}: ${baseDelta.toFixed(2)} ppm`];
    if (!useHose) appendSolventLine(breakdown, solvent, solOff.aliphatic, 2);
    const js = mergeHeteroJs([], heteroJs);
    return {
      delta: baseDelta + solOff.aliphatic,
      js,
      multiplicity: inferMultiplicityFromJs(js, '1H'),
      label: '≡CH',
      hoseSphere: useHose ? hoseHit?.sphere : undefined,
      confidence: useHose && hoseHit ? hoseConfidence(hoseHit) : 'medium',
      sourceRule: useHose ? 'hose' : 'additive',
      breakdown,
    };
  }

  // Aliphatic sp3 C-H (HOSE hit preferred, else refined Shoolery-like additive rules)
  const hasAlphaHetero = heavyNb.some((e) => ['O', 'N', 'F', 'Cl', 'Br', 'I', 'S', 'P'].includes(g.atoms[e.to].element));
  const solDelta = hasAlphaHetero ? solOff.alphaHetero : solOff.aliphatic;
  let delta: number;
  const breakdown: string[] = [];
  let confidence: NmrConfidence = 'medium';
  let sourceRule: NmrSourceRule = 'additive';

  if (hoseHit) {
    delta = hoseHit.delta;
    sourceRule = 'hose';
    confidence = hoseConfidence(hoseHit);
    breakdown.push(...hoseBreakdown(hoseHit, solDelta));
  } else {
    let base = hCount >= 3 ? 0.86 : hCount === 2 ? 1.25 : 1.50;
    const groupLbl = hCount >= 3 ? 'CH₃' : hCount === 2 ? 'CH₂' : 'CH';
    breakdown.push(`Base alifático ${groupLbl} (Shoolery): ${base.toFixed(2)} ppm`);
    let strainedOrUnusualRing = false;
    if (g.ringSizes[idx].includes(3)) {
      const isEpoxideRing = g.rings.some((r) => r.length === 3 && r.includes(idx) && r.some((v) => g.atoms[v].element !== 'C'));
      if (isEpoxideRing) {
        base += 0.0; // heterocyclic 3-ring (epoxide/aziridine) handled without strong cyclopropyl shielding
        breakdown.push('Anillo heterocíclico de 3 miembros');
      } else {
        base -= 1.03; // cyclopropane diamagnetic ring-current anisotropy (~0.22 ppm)
        breakdown.push('Anisotropía ciclopropano (anillo 3): -1.03 ppm');
      }
      strainedOrUnusualRing = true;
    } else if (g.ringSizes[idx].includes(4)) {
      base += 0.25;
      strainedOrUnusualRing = true;
      breakdown.push('Tensión anillo 4 miembros: +0.25 ppm');
    } else if (g.ringSizes[idx].includes(5)) {
      base += 0.14;
      breakdown.push('Anillo 5 miembros: +0.14 ppm');
    } else if (g.ringSizes[idx].includes(6)) {
      base += 0.08;
      breakdown.push('Anillo 6 miembros: +0.08 ppm');
    } else if (g.ringSizes[idx].some((r) => r >= 7)) {
      strainedOrUnusualRing = true;
    }

    const inEpoxide3 = g.rings.some((r) => r.length === 3 && r.includes(idx) && r.some((v) => g.atoms[v].element === 'O'));
    const incPairs = heavyNb
      .map((e) => {
        let val = shooleryIncrementH(g, idx, e.to);
        if (inEpoxide3 && g.atoms[e.to].element === 'O' && g.ringSizes[e.to].includes(3)) {
          val = 1.48; // strained oxirane ring O deshielding (~2.73 ppm for CH2, ~2.98 for CH)
        }
        return {
          nb: e.to,
          val,
          desc: describeSubstituent(g, idx, e.to),
          el: g.atoms[e.to].element,
        };
      })
      .sort((a, b) => b.val - a.val);

    delta = base;
    let strongSubCount = 0;
    let alphaHeteroCount = 0;
    let alphaOCount = 0;
    let hasExoticSub = false;
    incPairs.forEach((item, k) => {
      if (!isKnownSubstituentElement(item.el)) hasExoticSub = true;
      if (item.el !== 'C') alphaHeteroCount += 1;
      if (item.el === 'O') alphaOCount += 1;
      if (Math.abs(item.val) >= 0.8) strongSubCount += 1;
      const eff = k === 0 ? item.val : item.val * (item.val > 0.8 ? 0.78 : 0.9);
      delta += eff;
      if (Math.abs(eff) >= 0.01) {
        breakdown.push(`α ${item.desc}: ${fmtSigned(eff, 2)} ppm`);
      }
    });
    if (alphaOCount >= 2) {
      // Non-additive gem-dioxygen (acetal/hemiacetal/anomeric) attenuation on 1H
      const anomericAdj = g.ringSizes[idx].includes(6) ? -0.45 : -0.72;
      delta += anomericAdj;
      breakdown.push(`Atenuación gem-dioxygen (acetal/hemiacetal): ${fmtSigned(anomericAdj, 2)} ppm`);
    }
    delta = Math.max(0.0, Math.min(8.5, delta));
    appendSolventLine(breakdown, solvent, solDelta, 2);

    const isPolycyclicBridge = g.ringSizes[idx].length >= 2;
    if (strainedOrUnusualRing || isPolycyclicBridge || strongSubCount >= 3 || alphaHeteroCount >= 2 || hasExoticSub) {
      confidence = 'low';
    } else {
      confidence = 'medium';
    }
  }
  delta += solDelta;

  // 3D conformational axial vs. equatorial shielding on 6-membered sp3 ring CH protons
  if (conformer3d && hCount === 1 && g.ringSizes[idx].includes(6)) {
    const orient = conformer3d.ringHOrientation[idx];
    if (orient === 'axial') {
      delta -= 0.25;
      breakdown.push('Conformación 3D (anillo 6): H axial (-0.25 ppm)');
    } else if (orient === 'equatorial') {
      delta += 0.25;
      breakdown.push('Conformación 3D (anillo 6): H ecuatorial (+0.25 ppm)');
    }
  }

  // D2O pH / protonation state shifts for aliphatic amines (acidic) and carboxylic acids (basic)
  if (solvent === 'D2O' && phMode === 'acidic') {
    const hasAlphaBasicN = heavyNb.some((e) => isBasicAliphaticAmineN(g, e.to));
    const hasBetaBasicN = !hasAlphaBasicN && heavyNb.some((e) => (
      g.atoms[e.to].element === 'C' && g.adj[e.to].some((e2) => e2.to !== idx && isBasicAliphaticAmineN(g, e2.to))
    ));
    if (hasAlphaBasicN) {
      delta += 0.55;
      breakdown.push('Protonación amina en D₂O ácida (α-N⁺H): +0.55 ppm');
    } else if (hasBetaBasicN) {
      delta += 0.18;
      breakdown.push('Protonación amina en D₂O ácida (β-N⁺H): +0.18 ppm');
    }
  } else if (solvent === 'D2O' && phMode === 'basic') {
    const hasAlphaAcid = heavyNb.some((e) => isCarbonylCarbon(g, e.to) && classifyCarbonyl(g, e.to) === 'acid');
    if (hasAlphaAcid) {
      delta -= 0.20;
      breakdown.push('Desprotonación carboxilato en D₂O básica (α-COO⁻): -0.20 ppm');
    }
  }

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

      // 3D Haasnoot–Altona Karplus 3J for rigid cyclic C-C bonds when conformer3d is active
      const pairKey = idx < nb ? `${idx}-${nb}` : `${nb}-${idx}`;
      const karplusHit = !firstOrderOnly ? conformer3d?.karplusPairs[pairKey] : undefined;
      if (karplusHit && karplusHit.jList.length > 0) {
        if (hCount === 1 && vh === 1) {
          rawJs.push({ coupling: karplusHit.jList[0], hTotal: 1, pathLength: 3 });
          breakdown.push(karplusHit.summary);
        } else if (hCount === 1 && vh === 2 && karplusHit.jList.length === 2) {
          // CH coupled to rigid ring CH2 -> two distinct Karplus doublets (e.g. ax-ax ~11.5 Hz + ax-eq ~3.5 Hz)
          rawJs.push({ coupling: karplusHit.jList[0], hTotal: 1, pathLength: 3 });
          rawJs.push({ coupling: karplusHit.jList[1], hTotal: 1, pathLength: 3 });
          breakdown.push(karplusHit.summary);
        } else {
          rawJs.push({ coupling: karplusHit.avgJ, hTotal: vh, pathLength: 3 });
          breakdown.push(`Karplus 3D promedio: ${karplusHit.avgJ.toFixed(1)} Hz`);
        }
      } else if (selfIsStereo && isDiastereotopicCH2(g, nb, symClasses)) {
        // When a stereogenic CH couples to an adjacent diastereotopic CH2, split into two reciprocal d couplings (jA and jB)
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

  const js = mergeHeteroJs(mergeAndSortJs(rawJs), heteroJs);
  const label = hoseHit?.label ?? (hCount >= 3 ? 'CH₃' : hCount === 2 ? 'CH₂' : 'CH');
  return {
    delta: Math.max(0.0, Math.min(9.5, delta)),
    js,
    multiplicity: inferMultiplicityFromJs(js, '1H'),
    label: selfIsDiast ? `${label} (diast.)` : label,
    diastereotopic: selfIsDiast,
    hoseSphere: hoseHit?.sphere,
    confidence,
    sourceRule,
    breakdown,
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
  const heteroJs = computeHeteronuclearCouplings(g, idx, symClasses, '1H');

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
    const homonuclearJs = groups
      .map((grp) => ({
        coupling: Number((grp.couplingSum / grp.count).toFixed(1)),
        multiplicity: multLetterForCount(grp.hTotal),
        pathLength: grp.pathLength,
      }))
      .filter((j) => Boolean(j.multiplicity))
      .sort((a, b) => b.coupling - a.coupling);
    const js = mergeHeteroJs(homonuclearJs, heteroJs);

    const deltaShift = role === 'a' ? dp.deltaSplit : -dp.deltaSplit;
    const baseLabel = base.label.replace(/\s*\(diast\.\)\s*$/, '');
    return {
      delta: Math.max(0.0, Math.min(8.5, base.delta + deltaShift)),
      js,
      multiplicity: inferMultiplicityFromJs(js, '1H'),
      label: `${baseLabel} (H${role === 'a' ? 'ₐ' : 'b'}, diast.)`,
      diastereotopic: true,
      hoseSphere: base.hoseSphere,
      confidence: base.confidence,
      sourceRule: base.sourceRule,
      breakdown: [
        ...base.breakdown,
        `Desdoblamiento diastereotópico H${role === 'a' ? 'ₐ' : 'b'}: ${fmtSigned(deltaShift, 2)} ppm`,
      ],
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

interface CarbonSignalDraft {
  delta: number;
  label: string;
  js: NmrCoupling[];
  multiplicity: string;
  hoseSphere?: number;
  confidence: NmrConfidence;
  sourceRule: NmrSourceRule;
  breakdown: string[];
}

function predictCarbonDelta(
  g: MolGraph,
  idx: number,
  symClasses: string[],
  solvent: NmrSolvent,
  conformer3d?: Conformer3dNmrData | null,
  phMode: NmrPhMode = 'neutral',
): CarbonSignalDraft | null {
  if (g.atoms[idx].element !== 'C') return null;
  const solOff = NMR_SOLVENTS[solvent].deltaOffset13C;
  const heavyNb = g.adj[idx].filter((e) => g.atoms[e.to].element !== 'H');
  const hCount = totalHOnAtom(g, idx);

  // Heteronuclear 19F / 31P couplings on 13C{1H} (not decoupled by 1H channel)
  const js = computeHeteronuclearCouplings(g, idx, symClasses, '13C');
  const multiplicity = inferMultiplicityFromJs(js, '13C');

  // High-specificity HOSE reference match (sphere >= 2, or full-molecule sphere 1)
  const hoseCodes = getHoseCodesForAtom(g, idx, 4);
  const hoseHit = lookupHoseShift(hoseCodes, '13C', 2);
  if (hoseHit) {
    const isCarbonyl = isCarbonylCarbon(g, idx);
    const isArom = g.aromaticAtom[idx];
    const off = isCarbonyl ? solOff.carbonyl : isArom ? solOff.aromatic : solOff.aliphatic;
    const fullTag = hoseHit.sphere === hoseCodes.length ? ' (molécula completa)' : '';
    const breakdown = [`HOSE esfera ${hoseHit.sphere}${fullTag} (referencia CDCl₃): ${hoseHit.delta.toFixed(1)} ppm`];
    let phDelta = 0;
    if (solvent === 'D2O' && phMode === 'basic') {
      if (isCarbonyl && classifyCarbonyl(g, idx) === 'acid') {
        phDelta += 4.5;
        breakdown.push('Desprotonación carboxilato en D₂O básica (-COO⁻): +4.5 ppm');
      } else if (isArom && heavyNb.some((e) => g.atoms[e.to].element === 'O' && g.adj[e.to].filter((x) => g.atoms[x.to].element !== 'H').length === 1)) {
        phDelta += 8.5;
        breakdown.push('Desprotonación fenolato en D₂O básica (Ar-O⁻): +8.5 ppm');
      }
    } else if (solvent === 'D2O' && phMode === 'acidic') {
      if (!isArom && !isCarbonyl) {
        if (heavyNb.some((e) => isBasicAliphaticAmineN(g, e.to))) {
          phDelta -= 2.0;
          breakdown.push('Protonación amina en D₂O ácida (α-N⁺H): -2.0 ppm');
        } else if (heavyNb.some((e) => g.atoms[e.to].element === 'C' && g.adj[e.to].some((x) => x.to !== idx && isBasicAliphaticAmineN(g, x.to)))) {
          phDelta -= 3.5;
          breakdown.push('Protonación amina en D₂O ácida (β-N⁺H): -3.5 ppm');
        }
      }
    }
    appendSolventLine(breakdown, solvent, off, 1);
    const confidence: NmrConfidence = (hoseHit.sphere >= 3 || hoseHit.sphere === hoseCodes.length) ? 'high' : 'medium';
    return {
      delta: hoseHit.delta + phDelta + off,
      label: hoseHit.label,
      js,
      multiplicity,
      hoseSphere: hoseHit.sphere,
      confidence,
      sourceRule: 'hose',
      breakdown,
    };
  }

  // Carbonyl carbons
  if (isCarbonylCarbon(g, idx)) {
    const cType = classifyCarbonyl(g, idx);
    const isConj = heavyNb.some((e) => e.order === 1 && (g.aromaticAtom[e.to] || g.hybridization[e.to] === 'sp2'));
    const isAnhydride = cType === 'ester' && heavyNb.some((e) => e.order === 1 && g.atoms[e.to].element === 'O' && g.adj[e.to].some((x) => x.to !== idx && isCarbonylCarbon(g, x.to)));
    const isEnolEster = cType === 'ester' && heavyNb.some((e) => e.order === 1 && g.atoms[e.to].element === 'O' && g.adj[e.to].some((x) => x.to !== idx && g.hybridization[x.to] === 'sp2' && !g.aromaticAtom[x.to] && !isCarbonylCarbon(g, x.to)));
    const isHigherAcid = cType === 'acid' && heavyNb.some((e) => g.atoms[e.to].element === 'C' && g.hybridization[e.to] === 'sp3' && totalHOnAtom(g, e.to) <= 2);
    let base: number;
    let desc: string;
    const inRing4CO = g.ringSizes[idx].includes(4);
    const inRing5CO = g.ringSizes[idx].includes(5);
    const inRing6CO = g.ringSizes[idx].includes(6);
    const qKindCO = detectQuinoneKind(g, idx);
    if (qKindCO) {
      base = qKindCO === 'para' ? 187.2 : 180.0;
      desc = qKindCO === 'para' ? '1,4-quinona' : '1,2-quinona';
    } else if (cType === 'aldehyde') {
      base = isConj ? 192.4 : 201.0;
      desc = isConj ? 'aldehído conjugado' : 'aldehído alifático';
    } else if (cType === 'acid') {
      base = isConj ? 172.3 : isHigherAcid ? 180.5 : 177.5;
      desc = isConj ? 'ácido conjugado' : 'ácido carboxílico';
    } else if (cType === 'ester') {
      if (isAnhydride) { base = 166.5; desc = 'anhídrido'; }
      else if (inRing4CO) { base = 168.4; desc = 'β-lactona (anillo 4)'; }
      else if (inRing5CO) { base = isConj ? 173.5 : 177.5; desc = isConj ? 'γ-lactona conjugada (butenólida)' : 'γ-lactona (anillo 5)'; }
      else if (inRing6CO) { base = isConj ? 161.2 : 171.5; desc = isConj ? 'δ-lactona conjugada (anillo 6)' : 'δ-lactona (anillo 6)'; }
      else if (isEnolEster) { base = 168.0; desc = 'éster de enol'; }
      else { base = isConj ? 166.8 : 171.0; desc = isConj ? 'éster conjugado' : 'éster alifático'; }
    } else if (cType === 'amide') {
      const isImideN = heavyNb.some((e) => (
        g.atoms[e.to].element === 'N'
        && g.adj[e.to].some((x) => x.to !== idx && isCarbonylCarbon(g, x.to))
      ));
      if (hCount >= 1) { base = 162.6; desc = 'formamida'; }
      else if (inRing4CO) { base = 168.0; desc = 'β-lactama (anillo 4)'; }
      else if (inRing5CO) { base = isConj ? 171.0 : 178.0; desc = isConj ? 'γ-lactama conjugada (anillo 5)' : 'γ-lactama (anillo 5)'; }
      else if (inRing6CO) {
        if (isConj) {
          base = isImideN ? 158.5 : 162.0;
          desc = isImideN ? 'δ-lactama conjugada / imida (anillo 6)' : 'δ-lactama conjugada (anillo 6)';
        } else {
          base = 172.0;
          desc = 'δ-lactama (anillo 6)';
        }
      }
      else { base = isConj ? 169.6 : 171.0; desc = isConj ? 'amida conjugada' : 'amida alifática'; }
    } else if (cType === 'carbamate') {
      base = 156.5;
      desc = 'carbamato (-OCONR₂)';
    } else if (cType === 'urea') {
      const isCyclicConjUrea = inRing6CO && heavyNb.some((e) => (
        g.atoms[e.to].element === 'N'
        && g.adj[e.to].some((x) => x.to !== idx && (isCarbonylCarbon(g, x.to) || g.aromaticAtom[x.to] || g.hybridization[x.to] === 'sp2'))
      ));
      base = isCyclicConjUrea ? 152.0 : 158.0;
      desc = isCyclicConjUrea ? 'urea cíclica conjugada (anillo 6)' : 'urea (-NHCONH-)';
    } else if (cType === 'carbonate') {
      base = 156.0;
      desc = 'carbonato';
    } else {
      // Ketone (with cyclic ring strain and conjugation)
      if (isConj) { base = 198.1; desc = 'cetona conjugada'; }
      else if (inRing5CO) { base = 220.5; desc = 'cetona cíclica (5 miembros)'; }
      else if (inRing6CO) { base = 212.0; desc = 'cetona cíclica (6 miembros)'; }
      else { base = 207.5; desc = 'cetona alifática'; }
    }
    const label = cType === 'aldehyde' ? 'CHO'
      : cType === 'acid' ? 'COOH'
      : cType === 'ester' ? (inRing5CO || inRing6CO ? 'C=O (lactone)' : 'C=O (ester)')
      : cType === 'amide' ? (inRing5CO || inRing6CO ? 'C=O (lactam)' : 'C=O (amide)')
      : cType === 'carbamate' ? 'C=O (carbamate)'
      : cType === 'urea' ? 'C=O (urea)'
      : 'C=O';
    const breakdown = [`Base carbonilo (${desc}): ${base.toFixed(1)} ppm`];
    // General Stothers/Pretsch α-alkyl branching deshielding on acyclic non-conjugated carbonyl 13C
    // (e.g. butan-2-one ~209.8, pinacolone ~214.5, diisopropyl ketone ~216.5, methyl pivalate ~178.5 ppm).
    if (!isConj && !inRing5CO && !inRing6CO && !isAnhydride && !isEnolEster
        && (cType === 'ketone' || cType === 'ester' || cType === 'acid' || cType === 'amide' || cType === 'aldehyde')) {
      let branchShift = 0;
      for (const e of heavyNb) {
        if (g.atoms[e.to].element !== 'C' || g.hybridization[e.to] !== 'sp3') continue;
        // Skip α-carbons bearing electronegative heteroatoms (α-amino/alkoxy acids/amides have distinct inductive balance)
        const alphaAdj = g.adj[e.to].filter((x) => x.to !== idx && g.atoms[x.to].element !== 'H');
        if (alphaAdj.some((x) => g.atoms[x.to].element !== 'C')) continue;
        const cDeg = alphaAdj.filter((x) => g.atoms[x.to].element === 'C').length;
        if (cDeg <= 0) continue;
        if (cType === 'ketone') {
          branchShift += cDeg === 1 ? 2.2 : cDeg === 2 ? 4.6 : 7.0;
        } else if (cType === 'acid' && isHigherAcid) {
          // Higher acid base (180.5) already includes one CH2 β-carbon shift (+3.0)
          branchShift += Math.max(0, cDeg - 1) * 2.4;
        } else {
          branchShift += cDeg === 1 ? 2.5 : cDeg === 2 ? 5.0 : 7.5;
        }
      }
      if (branchShift > 0) {
        const clamped = Math.min(11.5, branchShift);
        base += clamped;
        breakdown.push(`Ramificación α (Stothers/Pretsch): ${fmtSigned(clamped, 1)} ppm`);
      }
    }
    if (cType === 'acid' && solvent === 'D2O' && phMode === 'basic') {
      base += 4.5;
      breakdown.push('Desprotonación carboxilato en D₂O básica (-COO⁻): +4.5 ppm');
    }
    appendSolventLine(breakdown, solvent, solOff.carbonyl, 1);
    const strained = g.ringSizes[idx].some((r) => r <= 4);
    return {
      delta: base + solOff.carbonyl,
      label,
      js,
      multiplicity,
      confidence: strained ? 'low' : 'medium',
      sourceRule: 'additive',
      breakdown,
    };
  }

  // Nitrile
  if (isNitrileCarbon(g, idx)) {
    const off = solOff.carbonyl * 0.4;
    const breakdown = ['Base nitrilo C≡N: 118.2 ppm'];
    appendSolventLine(breakdown, solvent, off, 1);
    return {
      delta: 118.2 + off,
      label: 'C≡N',
      js,
      multiplicity,
      confidence: 'medium',
      sourceRule: 'additive',
      breakdown,
    };
  }

  // Aromatic ring carbon (heterocycles / fused aromatics first, then benzene increments)
  if (g.aromaticAtom[idx]) {
    const hetFused = lookupHeteroOrFusedBase(g, idx, '13C');
    if (hetFused) {
      let delta = hetFused.delta;
      const rSet = new Set(hetFused.ringNodes);
      const breakdown = [`Base heterociclo/fusionado ${hetFused.label} (CDCl₃): ${hetFused.delta.toFixed(1)} ppm`];
      let exoSubs = 0;
      let hasExoticSub = false;
      for (const node of hetFused.ringNodes) {
        const subs = g.adj[node].filter((e) => !rSet.has(e.to) && g.atoms[e.to].element !== 'H');
        if (!subs.length) continue;
        const dist = ringGraphDistance(g, rSet, idx, node);
        if (dist > 3) continue;
        for (const s of subs) {
          exoSubs += 1;
          if (!isKnownSubstituentElement(g.atoms[s.to].element)) hasExoticSub = true;
          const inc = aromaticSubIncrements(g, node, s.to);
          const posName = dist === 0 ? 'ipso' : dist === 1 ? 'orto' : dist === 2 ? 'meta' : 'para';
          const val = dist === 0 ? inc.cIpso : dist === 1 ? inc.cOrtho : dist === 2 ? inc.cMeta : inc.cPara;
          delta += val;
          if (Math.abs(val) >= 0.05) {
            breakdown.push(`${posName} ${describeSubstituent(g, node, s.to)}: ${fmtSigned(val, 1)} ppm`);
          }
        }
      }
      appendSolventLine(breakdown, solvent, solOff.aromatic, 1);
      const confidence: NmrConfidence = exoSubs === 0 ? 'high' : (exoSubs <= 2 && !hasExoticSub ? 'medium' : 'low');
      return {
        delta: Math.max(92, Math.min(180, delta + solOff.aromatic)),
        label: hetFused.label,
        js,
        multiplicity,
        confidence,
        sourceRule: 'heterocycle',
        breakdown,
      };
    }

    const ring6 = g.rings.find((r) => r.length === 6 && r.includes(idx));
    if (ring6) {
      let delta = 128.5;
      const breakdown = ['Base benceno: 128.5 ppm'];
      const pos = ring6.indexOf(idx);
      let totalSubs = 0;
      let hasExoticSub = false;
      for (let d = 0; d < 6; d += 1) {
        const other = ring6[(pos + d) % 6];
        const dist = Math.min(d, 6 - d);
        const subs = g.adj[other].filter((e) => !ring6.includes(e.to) && g.atoms[e.to].element !== 'H');
        for (const s of subs) {
          totalSubs += 1;
          if (!isKnownSubstituentElement(g.atoms[s.to].element)) hasExoticSub = true;
          const inc = aromaticSubIncrements(g, other, s.to);
          const posName = dist === 0 ? 'ipso' : dist === 1 ? 'orto' : dist === 2 ? 'meta' : 'para';
          const val = dist === 0 ? inc.cIpso : dist === 1 ? inc.cOrtho : dist === 2 ? inc.cMeta : inc.cPara;
          delta += val;
          if (Math.abs(val) >= 0.05) {
            breakdown.push(`${posName} ${describeSubstituent(g, other, s.to)}: ${fmtSigned(val, 1)} ppm`);
          }
        }
      }
      appendSolventLine(breakdown, solvent, solOff.aromatic, 1);
      const confidence: NmrConfidence = (totalSubs <= 2 && !hasExoticSub) ? 'medium' : 'low';
      return {
        delta: Math.max(95, Math.min(175, delta + solOff.aromatic)),
        label: 'C(Ar)',
        js,
        multiplicity,
        confidence,
        sourceRule: 'additive',
        breakdown,
      };
    }
  }

  // Alkene carbon (Pretsch / Silverstein 13C alkene increment table), plus allenes & quinones
  if (g.hybridization[idx] === 'sp2') {
    const doubleEdge = heavyNb.find((e) => e.order === 2 && g.atoms[e.to].element === 'C');
    // Terminal allene carbon (C=C=C)
    if (doubleEdge && isAlleneCenter(g, doubleEdge.to)) {
      const selfAlkyl = heavyNb.filter((e) => e.to !== doubleEdge.to && g.atoms[e.to].element === 'C').length;
      const baseAllene = 74.8 + selfAlkyl * 10.2;
      const breakdown = ['Base carbono terminal aleno (=C): 74.8 ppm'];
      if (selfAlkyl > 0) breakdown.push(`Sustituyente alquilo (${selfAlkyl}): ${fmtSigned(selfAlkyl * 10.2, 1)} ppm`);
      appendSolventLine(breakdown, solvent, solOff.aromatic, 1);
      return {
        delta: baseAllene + solOff.aromatic,
        label: 'C=C (allene)',
        js,
        multiplicity,
        confidence: 'medium',
        sourceRule: 'additive',
        breakdown,
      };
    }
    // Quinone ring C=C carbon (1,4- or 1,2-quinone)
    const qKindC = detectQuinoneKind(g, idx);
    if (qKindC) {
      const baseQ = qKindC === 'para' ? 136.5 : 136.0;
      const breakdown = [`Base quinona C=C (${qKindC === 'para' ? '1,4' : '1,2'}): ${baseQ.toFixed(1)} ppm`];
      appendSolventLine(breakdown, solvent, solOff.aromatic, 1);
      return {
        delta: baseQ + solOff.aromatic,
        label: 'C=C (quinone)',
        js,
        multiplicity,
        confidence: 'medium',
        sourceRule: 'additive',
        breakdown,
      };
    }
    let delta = 123.3;
    const breakdown = ['Base alqueno C=C (Pretsch): 123.3 ppm'];
    let totalSubs = 0;
    let hasExoticSub = false;
    if (doubleEdge) {
      const selfSubs = heavyNb.filter((e) => e.to !== doubleEdge.to);
      const partnerSubs = g.adj[doubleEdge.to].filter((e) => e.to !== idx && g.atoms[e.to].element !== 'H');
      totalSubs = selfSubs.length + partnerSubs.length;
      const isCyclicAlkene = g.ringSizes[idx].length > 0 && g.ringSizes[doubleEdge.to].length > 0;
      for (const s of selfSubs) {
        const el = g.atoms[s.to].element;
        if (!isKnownSubstituentElement(el)) hasExoticSub = true;
        let inc = 0;
        if (el === 'O') {
          const isEsterO = g.adj[s.to].some((x) => x.to !== idx && isCarbonylCarbon(g, x.to));
          inc = isEsterO ? 18.0 : 28.0;
        } else if (el === 'N') inc = 16.0;
        else if (el === 'F') inc = 32.0;
        else if (el === 'Cl') inc = 3.0;
        else if (el === 'Br') inc = -8.0;
        else if (el === 'C') {
          if (isNitrileCarbon(g, s.to)) inc = -15.4;
          else if (isCarbonylCarbon(g, s.to)) {
            const cType = classifyCarbonyl(g, s.to);
            inc = (cType === 'acid' || cType === 'ester') ? 5.1 : 14.6;
          } else if (g.aromaticAtom[s.to]) inc = 13.6;
          else {
            const sH = totalHOnAtom(g, s.to);
            inc = (!isCyclicAlkene && sH === 2) ? 15.9 : 10.6;
          }
        }
        delta += inc;
        if (Math.abs(inc) >= 0.05) breakdown.push(`α ${describeSubstituent(g, idx, s.to)}: ${fmtSigned(inc, 1)} ppm`);
      }
      for (const s of partnerSubs) {
        const el = g.atoms[s.to].element;
        if (!isKnownSubstituentElement(el)) hasExoticSub = true;
        let inc = 0;
        if (el === 'O') {
          const isEsterO = g.adj[s.to].some((x) => x.to !== doubleEdge.to && isCarbonylCarbon(g, x.to));
          inc = isEsterO ? -25.7 : -37.0;
        } else if (el === 'N') inc = -20.0;
        else if (el === 'F') inc = -15.0;
        else if (el === 'Cl') inc = -6.0;
        else if (el === 'Br') inc = -1.0;
        else if (el === 'C') {
          if (isNitrileCarbon(g, s.to)) inc = 14.1;
          else if (isCarbonylCarbon(g, s.to)) {
            const cType = classifyCarbonyl(g, s.to);
            inc = (cType === 'acid' || cType === 'ester') ? 7.5 : 12.5;
          } else if (g.aromaticAtom[s.to]) inc = -9.5;
          else inc = -7.9;
        }
        delta += inc;
        if (Math.abs(inc) >= 0.05) breakdown.push(`β ${describeSubstituent(g, doubleEdge.to, s.to)}: ${fmtSigned(inc, 1)} ppm`);
      }
      if (isCyclicAlkene && selfSubs.length === 1 && partnerSubs.length === 1) {
        delta += 1.2; // cyclohexene calibration (~127.2 ppm)
        breakdown.push('Alqueno cíclico: +1.2 ppm');
      } else if (!isCyclicAlkene && selfSubs.length === 1 && partnerSubs.length === 1) {
        const selfEwg = isCarbonylCarbon(g, selfSubs[0].to) || isNitrileCarbon(g, selfSubs[0].to);
        const partEwg = isCarbonylCarbon(g, partnerSubs[0].to) || isNitrileCarbon(g, partnerSubs[0].to);
        if (selfEwg && partEwg && detectAlkeneTrans(g.atoms, idx, doubleEdge.to, selfSubs[0].to, partnerSubs[0].to) === false) {
          delta -= 5.5; // cis-1,2-dicarbonyl/nitrile steric deconjugation (e.g. diethyl maleate 129.8 vs fumarate 133.6)
          breakdown.push('Deconjugación estérica Z (cis-1,2-aceptor): -5.5 ppm');
        }
      }
    }
    appendSolventLine(breakdown, solvent, solOff.aromatic, 1);
    const strained = g.ringSizes[idx].some((r) => r <= 4);
    const confidence: NmrConfidence = (totalSubs <= 2 && !hasExoticSub && !strained) ? 'medium' : 'low';
    return {
      delta: Math.max(85, Math.min(165, delta + solOff.aromatic)),
      label: 'C=C',
      js,
      multiplicity,
      confidence,
      sourceRule: 'additive',
      breakdown,
    };
  }

  // Cumulated sp carbon (allene =C= / ketene) and alkyne carbon (terminal vs internal)
  if (g.hybridization[idx] === 'sp') {
    const doubleEdges = heavyNb.filter((e) => e.order === 2);
    if (doubleEdges.length >= 2) {
      const hasO = doubleEdges.some((e) => g.atoms[e.to].element === 'O');
      if (hasO) {
        const breakdown = ['Base cetena (=C=O): 194.0 ppm'];
        appendSolventLine(breakdown, solvent, solOff.carbonyl, 1);
        return {
          delta: 194.0 + solOff.carbonyl,
          label: '=C=O',
          js,
          multiplicity,
          confidence: 'medium',
          sourceRule: 'additive',
          breakdown,
        };
      }
      // Allene central sp carbon (=C=): 212.6 ppm minus ~3.3 ppm per alkyl substituent on either terminus
      let termAlkyl = 0;
      for (const de of doubleEdges) {
        termAlkyl += g.adj[de.to].filter((x) => x.to !== idx && g.atoms[x.to].element === 'C').length;
      }
      const alleneShift = 212.6 - termAlkyl * 3.3;
      const breakdown = ['Base aleno central (=C=): 212.6 ppm'];
      if (termAlkyl > 0) breakdown.push(`Sustitución alquílica terminal (${termAlkyl}): ${fmtSigned(-termAlkyl * 3.3, 1)} ppm`);
      appendSolventLine(breakdown, solvent, solOff.aliphatic, 1);
      return {
        delta: alleneShift + solOff.aliphatic,
        label: '=C=',
        js,
        multiplicity,
        confidence: 'medium',
        sourceRule: 'additive',
        breakdown,
      };
    }
    const tripleEdge = heavyNb.find((e) => e.order >= 3);
    const partnerIdx = tripleEdge?.to;
    const selfAr = heavyNb.some((e) => g.aromaticAtom[e.to]);
    const partnerAr = partnerIdx !== undefined && g.adj[partnerIdx].some((e) => e.to !== idx && g.aromaticAtom[e.to]);
    const isTerminal = hCount > 0 || (partnerIdx !== undefined && totalHOnAtom(g, partnerIdx) > 0);
    let baseC: number;
    let desc: string;
    if (hCount > 0) {
      baseC = partnerAr ? 77.2 : 68.2;
      desc = partnerAr ? '≡CH conjugado Ar' : '≡CH terminal';
    } else if (isTerminal) {
      baseC = selfAr ? 83.6 : 84.9;
      desc = selfAr ? '≡C-Ar terminal' : '≡C-R terminal';
    } else {
      baseC = selfAr ? 89.3 : partnerAr ? 80.5 : 74.8;
      desc = selfAr || partnerAr ? 'C≡C interno conjugado Ar' : 'C≡C interno';
    }
    const breakdown = [`Base alquino (${desc}): ${baseC.toFixed(1)} ppm`];
    appendSolventLine(breakdown, solvent, solOff.aliphatic, 1);
    return {
      delta: baseC + solOff.aliphatic,
      label: 'C≡C',
      js,
      multiplicity,
      confidence: 'medium',
      sourceRule: 'additive',
      breakdown,
    };
  }

  // Trifluoromethyl carbon (-CF3): well-defined experimental range (~124.3 Ar-CF3, ~126.5 R-CF3, ~115.5 CF3-CO)
  const alphaFCount = heavyNb.filter((e) => g.atoms[e.to].element === 'F').length;
  if (alphaFCount >= 3) {
    const attachedAr = heavyNb.some((e) => g.aromaticAtom[e.to]);
    const attachedCO = heavyNb.some((e) => isCarbonylCarbon(g, e.to));
    const baseCf3 = attachedCO ? 115.5 : attachedAr ? 124.3 : 126.5;
    const ctx = attachedCO ? 'CF₃–C=O' : attachedAr ? 'Ar–CF₃' : 'R–CF₃';
    const breakdown = [`Base trifluorometilo (${ctx}): ${baseCf3.toFixed(1)} ppm`];
    appendSolventLine(breakdown, solvent, solOff.aliphatic, 1);
    return {
      delta: baseCf3 + solOff.aliphatic,
      label: 'CF₃',
      js,
      multiplicity,
      confidence: 'medium',
      sourceRule: 'additive',
      breakdown,
    };
  }

  // Aliphatic sp3 carbon using Grant–Paul / Pretsch α, β, γ-gauche, δ additive rules
  // Pre-populate BFS distance sets so ring edges never double-count α/β/γ atoms.
  let delta = -2.3;
  const breakdown = ['Base alcano (Grant–Paul): -2.3 ppm'];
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
  let alphaHeteroCount = 0;
  let strongFunctionalCount = 0;
  let hasExoticSub = false;
  const hasAlphaO = heavyNb.some((e) => g.atoms[e.to].element === 'O');
  const hasAlphaN = heavyNb.some((e) => g.atoms[e.to].element === 'N');
  const inRing5 = g.ringSizes[idx].includes(5);
  const inRing6 = g.ringSizes[idx].includes(6);

  const visitedBeta = new Set<number>();
  const visitedGamma = new Set<number>();
  const funcNotes: string[] = [];

  for (const e1 of heavyNb) {
    const a1 = e1.to;
    const el1 = g.atoms[a1].element;
    if (!isKnownSubstituentElement(el1)) hasExoticSub = true;
    if (el1 !== 'C') {
      alphaHeteroCount += 1;
      strongFunctionalCount += 1;
    }

    let alphaInc = 0;
    if (el1 === 'O') {
      if (isEsterOxygen(g, a1)) alphaInc = hCount >= 2 ? 54.0 : 48.0;
      else if (isPhosphorylOxygen(g, a1)) alphaInc = hCount >= 2 ? 54.5 : 50.0;
      else alphaInc = hCount >= 2 ? 49.0 : hCount === 1 ? 48.6 : 44.0;
    } else if (el1 === 'N') {
      if (isNitroNitrogen(g, a1)) alphaInc = 63.0;
      else if (isAmideNitrogen(g, a1)) {
        const isFormamide = g.adj[a1].some((x) => x.to !== idx && isCarbonylCarbon(g, x.to) && totalHOnAtom(g, x.to) >= 1);
        alphaInc = isFormamide ? 34.3 : 35.0;
      } else {
        alphaInc = hCount >= 2 ? 29.0 : hCount === 1 ? 26.0 : 24.0;
      }
    } else if (el1 === 'F') alphaInc = hCount >= 2 ? 68.0 : 62.0;
    else if (el1 === 'Cl') alphaInc = hCount >= 2 ? 31.0 : hCount === 1 ? 35.0 : 40.0;
    else if (el1 === 'Br') alphaInc = hCount >= 2 ? 20.0 : hCount === 1 ? 25.0 : 30.0;
    else if (el1 === 'I') alphaInc = -6.0;
    else if (el1 === 'S') {
      if (isSulfonylS(g, a1)) alphaInc = 43.0; // -SO2R / -SO2NR2
      else if (isSulfoxideS(g, a1)) alphaInc = 39.0; // -S(=O)R
      else alphaInc = 20.0;
    } else if (el1 === 'B') alphaInc = 12.0;
    else if (el1 === 'P') alphaInc = isPhosphonylP(g, a1) ? 12.2 : 11.5;
    else if (el1 === 'C') {
      if (isCarbonylCarbon(g, a1)) {
        strongFunctionalCount += 1;
        const coHeavy = g.adj[a1].filter((e) => e.to !== idx && g.atoms[e.to].element !== 'H');
        const hasO = coHeavy.some((e) => e.order === 1 && g.atoms[e.to].element === 'O');
        const hasN = coHeavy.some((e) => g.atoms[e.to].element === 'N');
        const isAld = totalHOnAtom(g, a1) >= 1;
        const isConjAr = coHeavy.some((e) => g.aromaticAtom[e.to]);
        // Pretsch/Grant-Paul alpha-carbonyl increments (attenuated for 2°/3°/4° substitution and Ar-CO)
        if (hasO) alphaInc = hCount >= 3 ? 22.8 : hCount === 2 ? 20.7 : hCount === 1 ? 18.0 : 14.5;
        else if (hasN) alphaInc = hCount === 0 ? 18.0 : 24.5;
        else if (isAld) alphaInc = hCount === 0 ? 22.0 : 31.8;
        else alphaInc = isConjAr ? (hCount === 0 ? 18.0 : 25.0) : (hCount >= 3 ? 31.2 : hCount === 2 ? 30.2 : hCount === 1 ? 26.5 : 20.0);
        delta += alphaInc;
        funcNotes.push(`α ${describeSubstituent(g, idx, a1)}: ${fmtSigned(alphaInc, 1)} ppm`);
        continue;
      }
      if (isNitrileCarbon(g, a1)) {
        strongFunctionalCount += 1;
        delta += 4.2;
        funcNotes.push('α -CN: +4.2 ppm');
        continue;
      }
      if (g.aromaticAtom[a1]) {
        strongFunctionalCount += 1;
        delta += 23.7;
        funcNotes.push('α -Ar: +23.7 ppm');
        continue;
      }
      if (g.hybridization[a1] === 'sp2') {
        strongFunctionalCount += 1;
        delta += 20.1;
        funcNotes.push('α -C=C: +20.1 ppm');
        continue;
      }
      if (g.hybridization[a1] === 'sp') {
        strongFunctionalCount += 1;
        delta += 4.5;
        funcNotes.push('α -C≡C: +4.5 ppm');
        continue;
      }
      alphaC += 1;
    }

    if (alphaInc !== 0) {
      delta += alphaInc;
      funcNotes.push(`α ${describeSubstituent(g, idx, a1)}: ${fmtSigned(alphaInc, 1)} ppm`);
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
              funcNotes.push('β C=O: +1.0 ppm');
            } else if (isNitrileCarbon(g, a2)) {
              delta += 1.5;
              funcNotes.push('β -CN: +1.5 ppm');
            } else if (g.aromaticAtom[a2]) {
              delta += 8.8; // β-aryl (e.g. ethylbenzene CH3 ~15.6 ppm)
              funcNotes.push('β -Ar: +8.8 ppm');
            } else {
              betaC += 1;
            }
          } else {
            // Attenuated beta effect transmitted through a heteroatom:
            // ester O-C(=O) is already included in the 54.0 alpha increment
            if (el1 === 'O' && isCarbonylCarbon(g, a2)) continue;
            if (el1 === 'N' && isCarbonylCarbon(g, a2)) continue;
            const bInc = g.aromaticAtom[a2] ? 2.5 : (inRing6 && el1 === 'O' ? 7.5 : 4.5);
            delta += bInc;
            funcNotes.push(`β vía ${el1}: ${fmtSigned(bInc, 1)} ppm`);
          }
        } else if (el2 === 'O') {
          // β-OH/OR only applies across a carbon backbone (C-C-O); oxo oxygens on P(=O)(OR)2, -NO2, or -SO2- are already baked into the α increment
          if (el1 === 'C') {
            const inEpoxideBeta = g.rings.some((r) => r.length === 3 && r.includes(a1) && r.includes(a2));
            const parentHeavy = g.adj[a1].filter((x) => g.atoms[x.to].element !== 'H').length;
            const bInc = inEpoxideBeta ? 1.8 : hasAlphaO ? 5.5 : (hCount >= 3 && parentHeavy >= 4 ? 7.2 : 9.5);
            delta += bInc;
            funcNotes.push(`β -O-: ${fmtSigned(bInc, 1)} ppm`);
          }
        } else if (el2 === 'N') {
          if (el1 === 'C') {
            delta += 8.0;
            funcNotes.push('β -N-: +8.0 ppm');
          }
        } else if (el2 === 'F' || el2 === 'Cl') {
          if (el1 === 'C') {
            delta += 9.0;
            funcNotes.push(`β -${el2}: +9.0 ppm`);
          }
        } else if (el2 === 'Br') {
          if (el1 === 'C') {
            delta += 8.0;
            funcNotes.push('β -Br: +8.0 ppm');
          }
        } else if (el2 === 'I') {
          if (el1 === 'C') {
            delta += 5.0;
            funcNotes.push('β -I: +5.0 ppm');
          }
        }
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
            // γ-OH/OR shielding (-5.0 ppm) applies across a carbon chain (C-C-C-O),
            // not carbonyl =O or oxo/ester oxygens on P(=O), -NO2, or -SO2-
            const isCarbonChainO = g.atoms[a2].element === 'C' && !(e3.order === 2 && isCarbonylCarbon(g, a2));
            if (isCarbonChainO) {
              delta -= 5.0;
              funcNotes.push('γ -O-: -5.0 ppm');
            }
          } else if ((el3 === 'N' || el3 === 'Cl' || el3 === 'Br') && g.atoms[a2].element === 'C') {
            delta -= 3.2;
            funcNotes.push(`γ -${el3}: -3.2 ppm`);
          }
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

  const skelParts: string[] = [];
  if (alphaC > 0) skelParts.push(`${alphaC}α (${fmtSigned(alphaC * 9.1, 1)})`);
  if (betaC > 0) skelParts.push(`${betaC}β (${fmtSigned(betaC * 9.4, 1)})`);
  if (gammaC > 0) skelParts.push(`${gammaC}γ (${fmtSigned(gammaC * -2.5, 1)})`);
  if (deltaC > 0) skelParts.push(`${Math.min(deltaC, 4)}δ (${fmtSigned(Math.min(deltaC, 4) * 0.3, 1)})`);
  if (skelParts.length > 0) {
    breakdown.push(`Esqueleto C: ${skelParts.join(', ')} ppm`);
  }
  for (const note of funcNotes.slice(0, 4)) breakdown.push(note);

  delta += alphaC * 9.1 + betaC * 9.4 + gammaC * (-2.5) + Math.min(deltaC, 4) * 0.3;

  // Heavy-atom relativistic spin-orbit (HALA) pairwise shielding on geminal polyhalomethanes / haloalkanes (Cl, Br, I)
  const nCl = heavyNb.filter((e) => g.atoms[e.to].element === 'Cl').length;
  const nBr = heavyNb.filter((e) => g.atoms[e.to].element === 'Br').length;
  const nI = heavyNb.filter((e) => g.atoms[e.to].element === 'I').length;
  const nHeavyHal = nCl + nBr + nI;
  const threeBodyScale = nHeavyHal >= 4 ? 1.18 : 1.0;
  const halaShift = (
    (nCl * (nCl - 1) / 2) * (-9.0)
    + (nBr * (nBr - 1) / 2) * (-20.5)
    + (nI * (nI - 1) / 2) * (-41.0)
    + nBr * nI * (-29.0)
    + nCl * nBr * (-14.0)
    + nCl * nI * (-22.0)
  ) * threeBodyScale;
  if (halaShift !== 0) {
    delta += halaShift;
    breakdown.push(`Apantallamiento espín-órbita geminal (HALA): ${fmtSigned(halaShift, 1)} ppm`);
  }

  // Geminal dioxygen (acetal / hemiacetal / glycosidic anomeric O-C-O) non-additivity attenuation
  const alphaOCount = heavyNb.filter((e) => g.atoms[e.to].element === 'O').length;
  if (alphaOCount >= 2) {
    const anomericShift = inRing6 ? -18.5 : -7.5;
    delta += anomericShift;
    breakdown.push(`Atenuación gem-dioxygen (acetal/hemiacetal): ${fmtSigned(anomericShift, 1)} ppm`);
  }

  // Steric branching corrections (Grant–Paul, J. Am. Chem. Soc. 1964, 86, 2984; Lindeman–Adams 1971)
  // Measure bulky sp3 carbon neighbor degree separately so planar sp2 C=O/Ar doesn't spuriously trigger steric crowding,
  // while totalAlphaC includes C=O so quaternary carbons α-to-carbonyl adjacent to 3°/4° sp3 centers (e.g. camphor C1) are properly shielded.
  const totalAlphaC = heavyNb.filter((e) => g.atoms[e.to].element === 'C').length;
  const maxNbSp3Deg = heavyNb.reduce((max, e) => {
    if (g.atoms[e.to].element !== 'C' || g.hybridization[e.to] !== 'sp3') return max;
    const deg = g.adj[e.to].filter((x) => g.atoms[x.to].element === 'C').length;
    return Math.max(max, deg);
  }, 0);
  const maxNbDeg = heavyNb.reduce((max, e) => {
    if (g.atoms[e.to].element !== 'C') return max;
    const deg = g.adj[e.to].filter((x) => g.atoms[x.to].element === 'C').length;
    return Math.max(max, deg);
  }, 0);
  let stericCorr = 0;
  if (hCount === 3 && alphaC === 1) {
    if (maxNbSp3Deg === 3) stericCorr = -1.1;
    else if (maxNbSp3Deg >= 4) stericCorr = -3.4;
  } else if (hCount === 2 && alphaC >= 2) {
    if (maxNbSp3Deg === 3) stericCorr = -2.5;
    else if (maxNbSp3Deg >= 4) stericCorr = -7.2;
  } else if (hCount === 1 && alphaC >= 3) {
    if (maxNbSp3Deg === 2) stericCorr = -3.7;
    else if (maxNbSp3Deg === 3) stericCorr = -9.5;
    else if (maxNbSp3Deg >= 4) stericCorr = -15.0; // Grant–Paul / Lindeman–Adams 3°(4°)
  } else if (hCount === 0 && totalAlphaC >= 4) {
    if (alphaC >= 4 && maxNbSp3Deg === 2) stericCorr = -8.4;
    else if (maxNbSp3Deg >= 3) stericCorr = -15.0;
  }
  if (stericCorr !== 0) {
    delta += stericCorr;
    breakdown.push(`Corrección estérica: ${fmtSigned(stericCorr, 1)} ppm`);
  }

  // Ring-strain corrections for saturated cycles (calibrated with BFS distance layers)
  let strainedOrUnusualRing = false;
  let ringCorr = 0;
  if (g.ringSizes[idx].includes(3)) {
    ringCorr = -18.5;
    strainedOrUnusualRing = true;
  } else if (g.ringSizes[idx].includes(4)) {
    ringCorr = -2.9;
    strainedOrUnusualRing = true;
  } else if (inRing5) {
    const hasRing5Het = g.rings.some((r) => r.length === 5 && r.includes(idx) && r.some((v) => g.atoms[v].element !== 'C'));
    ringCorr = -(hasRing5Het ? ((hasAlphaO || hasAlphaN) ? 1.8 : 9.1) : 9.1);
  } else if (inRing6) {
    const hasRing6Carbonyl = g.rings.some((r) => r.length === 6 && r.includes(idx) && r.some((v) => isCarbonylCarbon(g, v)));
    const hasRing6Alkene = g.rings.some((r) => r.length === 6 && r.includes(idx) && r.some((v) => g.hybridization[v] === 'sp2' && !g.aromaticAtom[v] && !isCarbonylCarbon(g, v)));
    // Only apply +1.0 endocyclic heteroatom offset (THP, piperidine, dioxane, pyranoses) when the O/N is INSIDE the 6-ring;
    // exocyclic -OH/-NH2 on a carbocyclic cyclohexane (cyclohexanol, menthol, 4-tBu-cyclohexanol) keeps the -5.3 cyclohexane ring shift.
    const hasEndoRing6O = heavyNb.some((e) => g.atoms[e.to].element === 'O' && g.rings.some((r) => r.length === 6 && r.includes(idx) && r.includes(e.to)));
    const hasEndoRing6N = heavyNb.some((e) => g.atoms[e.to].element === 'N' && g.rings.some((r) => r.length === 6 && r.includes(idx) && r.includes(e.to)));
    if (hasRing6Carbonyl) {
      const nextToCO = heavyNb.some((e) => isCarbonylCarbon(g, e.to));
      const betaToCO = Array.from(betaSet).some((b) => isCarbonylCarbon(g, b));
      ringCorr = -(nextToCO ? 3.2 : betaToCO ? -3.0 : 6.0);
    } else if (hasRing6Alkene) {
      const allylic = heavyNb.some((e) => g.hybridization[e.to] === 'sp2' && !g.aromaticAtom[e.to]);
      ringCorr = -(allylic ? 8.6 : 9.5); // cyclohexene half-chair (C3 25.2, C4 22.7)
    } else if (hasEndoRing6O) ringCorr = 1.0;
    else if (hasEndoRing6N) ringCorr = 1.0;
    else ringCorr = -5.3;
  } else if (g.ringSizes[idx].some((r) => r >= 7)) {
    strainedOrUnusualRing = true;
  }
  if (ringCorr !== 0) {
    delta += ringCorr;
    breakdown.push(`Corrección de anillo: ${fmtSigned(ringCorr, 1)} ppm`);
  }

  // Secondary/tertiary alcohol β-C attenuation (2-butanol C2 69.3 vs 2-propanol 64.5)
  if (hasAlphaO && hCount === 1 && betaC >= 1) delta -= 4.6;
  // Benzylic CH2 branching attenuation (ibuprofen ArCH2 45.1 ppm)
  if (hCount === 2 && heavyNb.some((e) => g.aromaticAtom[e.to]) && maxNbDeg >= 3) delta -= 3.5;

  // α-Amino acid / α-aryl-propionic steric attenuation (tyrosine CH, ibuprofen CH)
  const hasAlphaCO = heavyNb.some((e) => g.atoms[e.to].element === 'C' && isCarbonylCarbon(g, e.to));
  if (hasAlphaCO && hasAlphaN && hCount === 1) delta -= 2.8;
  if (hasAlphaCO && heavyNb.some((e) => g.aromaticAtom[e.to]) && hCount === 1) delta -= 4.5;

  // 3D axial substituent 1,3-diaxial shielding on 6-membered rings (Eliel / Grant–Cheney):
  // when a monosubstituted cyclohexane CH-X has an equatorial H, its substituent X is axial and experiences 1,3-diaxial compression (~ -4.8 ppm).
  if (inRing6 && hCount === 1 && conformer3d?.ringHOrientation[idx] === 'equatorial') {
    const hasExocyclicSub = heavyNb.some((e) => !g.rings.some((r) => r.length === 6 && r.includes(idx) && r.includes(e.to)));
    if (hasExocyclicSub) {
      delta -= 4.8;
      breakdown.push('Sustituyente axial en silla (compresión 1,3-diaxial 3D): -4.8 ppm');
    }
  }

  // 3D γ-gauche steric shielding (Grant–Cheney / Beierbeck–Saunders) or 2D cis-wedge fallback on rings
  const gauche3d = conformer3d?.gammaGaucheCounts[idx] ?? 0;
  if (gauche3d > 0) {
    const gShift = Math.max(-6.5, -2.6 * gauche3d);
    delta += gShift;
    breakdown.push(`Efecto γ-gauche 3D (${gauche3d} interacción${gauche3d > 1 ? 'es' : ''}): ${fmtSigned(gShift, 1)} ppm`);
  } else if (inRing5 || inRing6) {
    // 2D wedge/hash fallback: detect cis-1,2 exocyclic substituents on the same ring face
    const selfStereo = heavyNb.find((e) => (e.kind === 'wedge' || e.kind === 'hash') && !g.rings.some((r) => r.includes(idx) && r.includes(e.to)));
    if (selfStereo) {
      const cisNeighbor = heavyNb.some((ringEdge) => (
        ringEdge.to !== selfStereo.to
        && g.rings.some((r) => r.includes(idx) && r.includes(ringEdge.to))
        && g.adj[ringEdge.to].some((nbE) => nbE.to !== idx && nbE.kind === selfStereo.kind)
      ));
      if (cisNeighbor) {
        delta -= 3.2;
        breakdown.push('Compresión cis-1,2 en anillo (cuñas 2D): -3.2 ppm');
      }
    }
  }

  // D2O acidic amine protonation on 13C (α -2.0 ppm, β -3.5 ppm)
  if (solvent === 'D2O' && phMode === 'acidic') {
    const hasAlphaBasicN = heavyNb.some((e) => isBasicAliphaticAmineN(g, e.to));
    const hasBetaBasicN = !hasAlphaBasicN && Array.from(betaSet).some((b) => isBasicAliphaticAmineN(g, b));
    if (hasAlphaBasicN) {
      delta -= 2.0;
      breakdown.push('Protonación amina en D₂O ácida (α-N⁺H): -2.0 ppm');
    } else if (hasBetaBasicN) {
      delta -= 3.5;
      breakdown.push('Protonación amina en D₂O ácida (β-N⁺H): -3.5 ppm');
    }
  }

  appendSolventLine(breakdown, solvent, solOff.aliphatic, 1);

  const isPolycyclicBridge = g.ringSizes[idx].length >= 2;
  const confidence: NmrConfidence = (
    strainedOrUnusualRing || isPolycyclicBridge || strongFunctionalCount >= 3 || alphaHeteroCount >= 2 || hasExoticSub
  ) ? 'low' : 'medium';

  const label = hCount >= 3 ? 'CH₃' : hCount === 2 ? 'CH₂' : hCount === 1 ? 'CH' : 'C';
  const minDelta = nI > 0 ? -310 : nBr > 0 ? -60 : -25;
  return {
    delta: Math.max(minDelta, Math.min(125, delta + solOff.aliphatic)),
    label,
    js,
    multiplicity,
    confidence,
    sourceRule: 'additive',
    breakdown,
  };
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
 * tables, Grant–Paul/Pretsch 13C rules, multi-J 1H splitting, heteronuclear 19F/31P
 * couplings, diastereotopic CH2 detection, transparent shift breakdowns, and
 * deuterated solvent offsets.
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
    conformer3d?: Conformer3dNmrData | null;
    phMode?: NmrPhMode;
  },
): NmrPrediction {
  const includeExchangeable = Boolean(meta?.includeExchangeable);
  const firstOrderOnly = Boolean(meta?.firstOrderOnly);
  const solvent: NmrSolvent = meta?.solvent ?? 'CDCl3';
  const conformer3d = meta?.conformer3d ?? null;
  const phMode: NmrPhMode = meta?.phMode ?? 'neutral';
  if (nucleus === '19F' || nucleus === '31P') {
    const res = predictHeteroNucleusOffline(drawing, nucleus, molfile, solvent);
    return {
      ...res,
      usedFallback: Boolean(meta?.usedFallback),
      fallbackReason: meta?.fallbackReason,
    };
  }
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
    confidence: NmrConfidence;
    sourceRule: NmrSourceRule;
    breakdown: string[];
    intensitySum: number;
  };
  const buckets = new Map<string, Bucket>();

  for (let i = 0; i < g.atoms.length; i += 1) {
    if (!REAL_ELEMENTS.has(g.atoms[i].element)) continue;

    if (nucleus === '1H') {
      const res = predictProtonDeltaAndJs(g, i, symClasses, includeExchangeable, solvent, firstOrderOnly, conformer3d, phMode);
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
            confidence: draft.confidence,
            sourceRule: draft.sourceRule,
            breakdown: draft.breakdown,
            intensitySum: count,
          });
        }
      }
    } else {
      const res = predictCarbonDelta(g, i, symClasses, solvent, conformer3d, phMode);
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
          js: res.js,
          multiplicity: res.multiplicity,
          label: res.label,
          hoseSphere: res.hoseSphere,
          confidence: res.confidence,
          sourceRule: res.sourceRule,
          breakdown: res.breakdown,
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
      multiplicity: b.multiplicity || 's',
      js: b.js,
      heavyAtomIndices: b.heavyAtomIndices.sort((a, b2) => a - b2),
      label: b.label,
      exchangeable: b.exchangeable,
      diastereotopic: b.diastereotopic,
      hoseSphere: b.hoseSphere,
      confidence: b.confidence,
      sourceRule: b.sourceRule,
      breakdown: b.breakdown,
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
    conformer3d = null,
    phMode = 'neutral',
    timeoutMs = 9000,
    fetchImpl = globalThis.fetch,
    signal: externalSignal,
  } = options;

  // Strictly block all network activity when airplane / private mode is active, or for 19F/31P (local-only)
  const endpoint = ZAKODIUM_ENDPOINTS[nucleus];
  if (offlineMode || preferredEngine === 'offline' || !endpoint) {
    return predictNmrOffline(drawing, nucleus, molfile, { includeExchangeable, firstOrderOnly, solvent, conformer3d, phMode });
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
      conformer3d,
      phMode,
    });
  }

  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchImpl(endpoint, {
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
      conformer3d,
      phMode,
    });
  } finally {
    globalThis.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}
