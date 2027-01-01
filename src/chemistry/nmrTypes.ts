import type { NmrSolvent } from './nmrHoseDb.ts';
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

export const REAL_ELEMENTS = new Set([
  'H', 'He', 'Li', 'Be', 'B', 'C', 'N', 'O', 'F', 'Ne',
  'Na', 'Mg', 'Al', 'Si', 'P', 'S', 'Cl', 'Ar', 'K', 'Ca',
  'Sc', 'Ti', 'V', 'Cr', 'Mn', 'Fe', 'Co', 'Ni', 'Cu', 'Zn',
  'Ga', 'Ge', 'As', 'Se', 'Br', 'Kr', 'Rb', 'Sr', 'Y', 'Zr',
  'Nb', 'Mo', 'Tc', 'Ru', 'Rh', 'Pd', 'Ag', 'Cd', 'In', 'Sn',
  'Sb', 'Te', 'I', 'Xe', 'Cs', 'Ba', 'Pt', 'Au', 'Hg', 'Pb', 'Bi',
]);

export const DEFAULT_VALENCE: Record<string, number> = {
  H: 1, B: 3, C: 4, N: 3, O: 2, F: 1, Si: 4, P: 3, S: 2, Cl: 1, Br: 1, I: 1, Se: 2,
};

// Session memory cache keyed by `${nucleus}::${molfile}`

export interface BondEdge {
  to: number;
  order: number;
  aromatic: boolean;
  kind: string;
}

export interface MolGraph {
  atoms: NmrAtom[];
  adj: BondEdge[][];
  aromaticAtom: boolean[];
  ringSizes: number[][]; // ring sizes containing each atom
  rings: number[][]; // unique small rings (size 3..7)
  implicitH: number[];
  hybridization: Array<'sp' | 'sp2' | 'sp3' | 'other'>;
}


export type CarbonylType = 'aldehyde' | 'acid' | 'ester' | 'amide' | 'carbamate' | 'urea' | 'carbonate' | 'ketone' | 'other';


export interface ProtonSignalDraft {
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


export interface CarbonSignalDraft {
  delta: number;
  label: string;
  js: NmrCoupling[];
  multiplicity: string;
  hoseSphere?: number;
  confidence: NmrConfidence;
  sourceRule: NmrSourceRule;
  breakdown: string[];
}

