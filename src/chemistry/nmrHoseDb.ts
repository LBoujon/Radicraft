import type { NmrNucleus } from './nmrPredictor.ts';

export interface HoseEntry {
  delta: number;
  label: string;
  /** Optional hint for 1H multiplicity when matched cleanly (e.g. 's', 'q', 't'). */
  multiplicity?: string;
}

export interface HoseMatch extends HoseEntry {
  code: string;
  sphere: number;
}

/**
 * Solvent metadata for experimental chemical shift offsets and residual peak markers.
 * Residual peak shifts follow Gottlieb, Kotlyar & Nudelman (J. Org. Chem. 1997, 62, 7512).
 */
export type NmrSolvent = 'CDCl3' | 'DMSO-d6' | 'D2O' | 'MeOD' | 'acetone-d6';

export interface NmrSolventMeta {
  id: NmrSolvent;
  label: string;
  acsLabel: string;
  residual1H: number;
  residual13C: number;
  /** Typical offset relative to CDCl3 for polar/aromatic/carbonyl protons (ppm). */
  deltaOffset1H: {
    aliphatic: number;
    alphaHetero: number;
    aromatic: number;
    aldehyde: number;
    alkene: number;
    oh: number;
    arOh: number;
    cooh: number;
    nh: number;
    conh: number;
  };
  /** Typical offset relative to CDCl3 for 13C carbons (ppm). */
  deltaOffset13C: {
    aliphatic: number;
    aromatic: number;
    carbonyl: number;
  };
}

export const NMR_SOLVENTS: Record<NmrSolvent, NmrSolventMeta> = {
  'CDCl3': {
    id: 'CDCl3',
    label: 'CDCl₃',
    acsLabel: 'CDCl₃',
    residual1H: 7.26,
    residual13C: 77.16,
    deltaOffset1H: { aliphatic: 0, alphaHetero: 0, aromatic: 0, aldehyde: 0, alkene: 0, oh: 0, arOh: 0, cooh: 0, nh: 0, conh: 0 },
    deltaOffset13C: { aliphatic: 0, aromatic: 0, carbonyl: 0 },
  },
  'DMSO-d6': {
    id: 'DMSO-d6',
    label: 'DMSO-d₆',
    acsLabel: 'DMSO-d₆',
    residual1H: 2.50,
    residual13C: 39.52,
    deltaOffset1H: { aliphatic: -0.04, alphaHetero: 0.04, aromatic: 0.14, aldehyde: 0.18, alkene: 0.08, oh: 2.1, arOh: 4.1, cooh: 0.9, nh: 1.0, conh: 1.4 },
    deltaOffset13C: { aliphatic: -0.3, aromatic: 0.2, carbonyl: 0.6 },
  },
  'D2O': {
    id: 'D2O',
    label: 'D₂O',
    acsLabel: 'D₂O',
    residual1H: 4.79,
    residual13C: 0,
    deltaOffset1H: { aliphatic: 0.02, alphaHetero: 0.12, aromatic: 0.18, aldehyde: 0.10, alkene: 0.10, oh: 2.2, arOh: 0, cooh: 0, nh: 0, conh: 0 },
    deltaOffset13C: { aliphatic: 0.2, aromatic: 0.5, carbonyl: 2.0 },
  },
  'MeOD': {
    id: 'MeOD',
    label: 'CD₃OD',
    acsLabel: 'CD₃OD',
    residual1H: 3.31,
    residual13C: 49.00,
    deltaOffset1H: { aliphatic: -0.02, alphaHetero: 0.06, aromatic: 0.08, aldehyde: 0.12, alkene: 0.05, oh: 2.2, arOh: 0, cooh: 0, nh: 0, conh: 0 },
    deltaOffset13C: { aliphatic: 0.1, aromatic: 0.3, carbonyl: 1.2 },
  },
  'acetone-d6': {
    id: 'acetone-d6',
    label: 'Acetona-d₆',
    acsLabel: 'acetone-d₆',
    residual1H: 2.05,
    residual13C: 29.84,
    deltaOffset1H: { aliphatic: -0.02, alphaHetero: 0.05, aromatic: 0.10, aldehyde: 0.14, alkene: 0.06, oh: 1.2, arOh: 2.8, cooh: 0.4, nh: 0.5, conh: 0.9 },
    deltaOffset13C: { aliphatic: 0.0, aromatic: 0.2, carbonyl: 0.4 },
  },
};

export const NMR_SOLVENT_LIST: NmrSolvent[] = ['CDCl3', 'DMSO-d6', 'D2O', 'MeOD', 'acetone-d6'];

/** Minimal graph contract needed for HOSE code generation. */
export interface HoseGraphInput {
  elements: string[];
  hybridization: Array<'sp' | 'sp2' | 'sp3' | 'other'>;
  aromatic: boolean[];
  hCounts: number[];
  adj: Array<Array<{ to: number; order: number; aromatic: boolean }>>;
}

function atomToken(g: HoseGraphInput, idx: number): string {
  const el = g.elements[idx] ?? 'C';
  const hyb = g.aromatic[idx] ? 'a' : g.hybridization[idx] === 'sp2' ? '2' : g.hybridization[idx] === 'sp' ? '1' : '3';
  const h = g.hCounts[idx] ?? 0;
  return `${el}${hyb}H${h}`;
}

function bondToken(order: number, aromatic: boolean): string {
  if (aromatic) return '*';
  if (order >= 3) return '%';
  if (order === 2) return '=';
  return '-';
}

/**
 * Computes hierarchical simplified canonical HOSE codes (spheres 1..maxSpheres)
 * centered on atom `centerIdx`. Compatible with future expansion from external
 * open databases (e.g. nmrshiftdb2).
 */
export function computeHoseCodes(
  g: HoseGraphInput,
  centerIdx: number,
  maxSpheres = 4,
): string[] {
  const root = atomToken(g, centerIdx);
  const visited = new Set<number>([centerIdx]);
  let frontier: number[] = [centerIdx];
  const spheres: string[] = [];

  for (let depth = 1; depth <= maxSpheres; depth += 1) {
    const layerTokens: string[] = [];
    const nextFrontier: number[] = [];

    for (const u of frontier) {
      const branches: string[] = [];
      for (const edge of g.adj[u]) {
        if (g.elements[edge.to] === 'H') continue;
        if (visited.has(edge.to)) continue;
        branches.push(`${bondToken(edge.order, edge.aromatic)}${atomToken(g, edge.to)}`);
        if (!nextFrontier.includes(edge.to)) nextFrontier.push(edge.to);
      }
      branches.sort();
      if (branches.length > 0) {
        layerTokens.push(branches.join(''));
      }
    }

    for (const v of nextFrontier) visited.add(v);
    if (layerTokens.length === 0) break;
    layerTokens.sort();
    spheres.push(layerTokens.join(','));
    frontier = nextFrontier;
  }

  const codes: string[] = [];
  for (let s = 1; s <= spheres.length; s += 1) {
    codes.push(`${root};${spheres.slice(0, s).join('/')}`);
  }
  return codes;
}

/**
 * Curated experimental HOSE reference dictionary (CDCl3, 298 K, MIT-compatible).
 * Compiled from standard organic NMR reference values (Pretsch, Silverstein, Gottlieb).
 * Entries are keyed by exact canonical strings produced by `computeHoseCodes`.
 */
export const HOSE_DB_1H: Record<string, HoseEntry> = {
  // Common methyl / ethyl / alkyl motifs
  'C3H3;-C3H2/-O3H0': { delta: 1.24, label: 'CH₃', multiplicity: 't' },
  'C3H3;-C3H2/-O3H1': { delta: 1.24, label: 'CH₃', multiplicity: 't' },
  'C3H3;-C3H2/-O3H0/-C2H0': { delta: 1.26, label: 'CH₃', multiplicity: 't' },
  'C3H3;-C2H0/-O3H0=O2H0': { delta: 2.04, label: 'CH₃CO', multiplicity: 's' },
  'C3H3;-C2H0/-O3H0=O2H0/-CaH0': { delta: 2.31, label: 'ArOCOCH₃', multiplicity: 's' },
  'C3H3;-C2H0/-C3H3=O2H0': { delta: 2.16, label: 'CH₃CO', multiplicity: 's' },
  'C3H3;-C2H0/-C2H1=O2H0': { delta: 2.14, label: 'CH₃CO', multiplicity: 's' },
  'C3H3;-C2H0/-CaH0=O2H0': { delta: 2.60, label: 'ArCOCH₃', multiplicity: 's' },
  'C3H3;-C2H0/-N3H0=O2H0': { delta: 2.08, label: 'CH₃CON', multiplicity: 's' },
  'C3H3;-C2H0/-N3H1=O2H0': { delta: 2.06, label: 'CH₃CONH', multiplicity: 's' },
  'C3H3;-C2H0/-N3H1=O2H0/-CaH0': { delta: 2.15, label: 'ArNHCOCH₃', multiplicity: 's' },
  'C3H3;-O3H0/-C2H0/=O2H0': { delta: 3.68, label: 'COOCH₃', multiplicity: 's' },
  'C3H3;-O3H0/-C2H0/-CaH0=O2H0': { delta: 3.90, label: 'ArCOOCH₃', multiplicity: 's' },
  'C3H3;-O3H0/-CaH0': { delta: 3.79, label: 'ArOCH₃', multiplicity: 's' },
  'C3H3;-O3H0/-C3H3': { delta: 3.31, label: 'OCH₃', multiplicity: 's' },
  'C3H3;-O3H0/-C3H2': { delta: 3.34, label: 'OCH₃', multiplicity: 's' },
  'C3H3;-C3H2/-O3H0/-CaH0': { delta: 1.41, label: 'CH₃', multiplicity: 't' },
  'C3H3;-N3H0/-C2H0/=O2H0': { delta: 2.94, label: 'CONCH₃', multiplicity: 's' },
  'C3H3;-N3H1/-C2H0/=O2H0': { delta: 2.80, label: 'CONHCH₃', multiplicity: 'd' },
  'C3H3;-N3H0/-CaH0': { delta: 2.92, label: 'ArNCH₃', multiplicity: 's' },
  'C3H3;-CaH0/*CaH1*CaH1': { delta: 2.34, label: 'ArCH₃', multiplicity: 's' },
  'C3H3;-S3H0/-C3H3': { delta: 2.10, label: 'SCH₃', multiplicity: 's' },
  'C3H3;-S3H0/-CaH0': { delta: 2.47, label: 'ArSCH₃', multiplicity: 's' },
  'C3H3;-S2H0/-CaH0=O2H0=O2H0': { delta: 3.05, label: 'ArSO₂CH₃', multiplicity: 's' },
  'C3H3;-S2H0/-N3H1=O2H0=O2H0': { delta: 2.98, label: 'SO₂CH₃', multiplicity: 's' },
  'C3H3;-S2H0/-O3H0=O2H0=O2H0': { delta: 3.01, label: 'OSO₂CH₃', multiplicity: 's' },
  'C3H3;-S2H0/-C3H3=O2H0=O2H0': { delta: 3.00, label: 'SO₂CH₃', multiplicity: 's' },
  'C3H3;-C3H0/-C3H3-C3H3-CaH0': { delta: 1.32, label: 'Ar-tBu', multiplicity: 's' },
  'C3H3;-C3H0/-C3H3-C3H3-O3H0/-C2H0': { delta: 1.45, label: 'Boc / OtBu', multiplicity: 's' },
  'C3H3;-C3H0/-C3H2-C3H3-C3H3': { delta: 0.90, label: 'tBu', multiplicity: 's' },
  'C3H3;-C3H1/-C3H3-CaH0': { delta: 1.25, label: 'Ar-iPr', multiplicity: 'd' },
  'C3H3;-C3H1/-C3H3-O3H0': { delta: 1.22, label: 'OCH(CH₃)₂', multiplicity: 'd' },
  'C3H3;-C1H0/%N1H0': { delta: 2.00, label: 'CH₃CN', multiplicity: 's' },
  'C3H3;-Cl3H0': { delta: 3.05, label: 'CH₃Cl', multiplicity: 's' },
  'C3H3;-Br3H0': { delta: 2.68, label: 'CH₃Br', multiplicity: 's' },
  'C3H3;-I3H0': { delta: 2.16, label: 'CH₃I', multiplicity: 's' },
  'C3H3;-Si3H0': { delta: 0.00, label: 'SiCH₃', multiplicity: 's' },
  // Common CH2 motifs
  'C3H2;-C3H3-O3H1': { delta: 3.71, label: 'CH₂OH', multiplicity: 'q' },
  'C3H2;-C3H3-O3H0/-C2H0': { delta: 4.12, label: 'OCH₂', multiplicity: 'q' },
  'C3H2;-C3H3-O3H0/-CaH0': { delta: 4.02, label: 'ArOCH₂', multiplicity: 'q' },
  'C3H2;-C3H3-O3H0/-C3H2': { delta: 3.48, label: 'OCH₂', multiplicity: 'q' },
  'C3H2;-C2H0-C3H3/=O2H0': { delta: 2.45, label: 'CH₂CO', multiplicity: 'q' },
  'C3H2;-CaH0-O3H1': { delta: 4.68, label: 'ArCH₂OH', multiplicity: 's' },
  'C3H2;-Br3H0-CaH0': { delta: 4.49, label: 'ArCH₂Br', multiplicity: 's' },
  'C3H2;-CaH0-Cl3H0': { delta: 4.58, label: 'ArCH₂Cl', multiplicity: 's' },
  'C3H2;-Cl3H0-Cl3H0': { delta: 5.30, label: 'CH₂Cl₂', multiplicity: 's' },
  'C3H2;-Br3H0-Br3H0': { delta: 4.94, label: 'CH₂Br₂', multiplicity: 's' },
  // Common CH motifs
  'C3H1;-Cl3H0-Cl3H0-Cl3H0': { delta: 7.26, label: 'CHCl₃', multiplicity: 's' },
  'C3H1;-C3H3-C3H3-CaH0': { delta: 2.89, label: 'ArCH(CH₃)₂', multiplicity: 'sept' },
  // Common aldehydes / formyl
  'C2H1;-C3H3=O2H0': { delta: 9.79, label: 'CHO', multiplicity: 'q' },
  'C2H1;-C3H2=O2H0': { delta: 9.78, label: 'CHO', multiplicity: 't' },
  'C2H1;-CaH0=O2H0': { delta: 10.02, label: 'ArCHO', multiplicity: 's' },
  'C2H1;-N3H0=O2H0': { delta: 8.02, label: 'HCON', multiplicity: 's' },
  'C2H1;-O3H0=O2H0': { delta: 8.06, label: 'HCOO', multiplicity: 's' },
  // Benzene (sphere 3 avoids wrongly matching para positions of substituted Ph-X rings)
  'CaH1;*CaH1*CaH1/*CaH1,*CaH1/*CaH1': { delta: 7.36, label: 'Ph-H', multiplicity: 's' },
  'C1H1;%C1H0': { delta: 2.35, label: '≡CH', multiplicity: 's' },
};

export const HOSE_DB_13C: Record<string, HoseEntry> = {
  // Methyl / ethyl / methoxy / acetyl / solvents
  'C3H3;-C3H2/-O3H1': { delta: 18.4, label: 'CH₃' },
  'C3H3;-C3H2/-O3H0/-C2H0': { delta: 14.2, label: 'CH₃' },
  'C3H3;-C3H2/-O3H0/-CaH0': { delta: 14.9, label: 'CH₃' },
  'C3H3;-C3H2/-O3H0/-C3H2': { delta: 15.3, label: 'CH₃' },
  'C3H3;-C2H0/-O3H0=O2H0': { delta: 21.0, label: 'CH₃CO' },
  'C3H3;-C2H0/-O3H0=O2H0/-CaH0': { delta: 21.1, label: 'ArOCOCH₃' },
  'C3H3;-C2H0/-C3H3=O2H0': { delta: 30.9, label: 'CH₃CO' },
  'C3H3;-C2H0/-CaH0=O2H0': { delta: 26.6, label: 'ArCOCH₃' },
  'C3H3;-C2H0/-N3H0=O2H0': { delta: 22.0, label: 'CH₃CON' },
  'C3H3;-C2H0/-N3H1=O2H0/-CaH0': { delta: 24.4, label: 'ArNHCOCH₃' },
  'C3H3;-O3H0/-C2H0/=O2H0': { delta: 51.6, label: 'COOCH₃' },
  'C3H3;-O3H0/-C2H0/-CaH0=O2H0': { delta: 52.1, label: 'ArCOOCH₃' },
  'C3H3;-O3H0/-CaH0': { delta: 55.2, label: 'ArOCH₃' },
  'C3H3;-O3H0/-C3H3': { delta: 60.4, label: 'OCH₃' },
  'C3H3;-N3H0/-C2H0/=O2H0': { delta: 35.8, label: 'CONCH₃' },
  'C3H3;-N3H1/-C2H0/=O2H0': { delta: 26.5, label: 'CONHCH₃' },
  'C3H3;-N3H0/-CaH0': { delta: 30.8, label: 'ArNCH₃' },
  'C3H3;-CaH0/*CaH1*CaH1': { delta: 21.4, label: 'ArCH₃' },
  'C3H3;-S3H0/-C3H3': { delta: 18.2, label: 'SCH₃' },
  'C3H3;-S3H0/-CaH0': { delta: 15.8, label: 'ArSCH₃' },
  'C3H3;-S2H0/-CaH0=O2H0=O2H0': { delta: 44.5, label: 'ArSO₂CH₃' },
  'C3H3;-S2H0/-N3H1=O2H0=O2H0': { delta: 39.8, label: 'SO₂CH₃' },
  'C3H3;-S2H0/-O3H0=O2H0=O2H0': { delta: 37.4, label: 'OSO₂CH₃' },
  'C3H3;-C3H0/-C3H3-C3H3-CaH0': { delta: 31.4, label: 'Ar-tBu' },
  'C3H3;-C3H0/-C3H3-C3H3-O3H0/-C2H0': { delta: 28.4, label: 'Boc / OtBu' },
  'C3H3;-C3H1/-C3H3-CaH0': { delta: 24.0, label: 'Ar-iPr' },
  'C3H3;-C1H0/%N1H0': { delta: 1.9, label: 'CH₃CN' },
  'C3H3;-Cl3H0': { delta: 25.1, label: 'CH₃Cl' },
  'C3H3;-Br3H0': { delta: 10.2, label: 'CH₃Br' },
  'C3H3;-I3H0': { delta: -20.7, label: 'CH₃I' },
  'C3H3;-Si3H0': { delta: 0.0, label: 'SiCH₃' },
  // CH2 / CH / CF3
  'C3H2;-C3H3-O3H1': { delta: 58.3, label: 'CH₂OH' },
  'C3H2;-C3H3-O3H0/-C2H0': { delta: 60.4, label: 'OCH₂' },
  'C3H2;-C3H3-O3H0/-CaH0': { delta: 63.4, label: 'ArOCH₂' },
  'C3H2;-C3H3-O3H0/-C3H2': { delta: 65.9, label: 'OCH₂' },
  'C3H2;-CaH0-O3H1': { delta: 65.3, label: 'ArCH₂OH' },
  'C3H2;-Br3H0-CaH0': { delta: 33.6, label: 'ArCH₂Br' },
  'C3H2;-CaH0-Cl3H0': { delta: 46.2, label: 'ArCH₂Cl' },
  'C3H2;-Cl3H0-Cl3H0': { delta: 53.8, label: 'CH₂Cl₂' },
  'C3H1;-Cl3H0-Cl3H0-Cl3H0': { delta: 77.2, label: 'CHCl₃' },
  'C3H1;-C3H3-C3H3-CaH0': { delta: 34.1, label: 'ArCH(CH₃)₂' },
  'C3H0;-CaH0-F3H0-F3H0-F3H0': { delta: 124.2, label: 'ArCF₃' },
  // Carbonyls & nitriles
  'C2H0;-C3H3-O3H0=O2H0': { delta: 171.1, label: 'C=O (ester)' },
  'C2H0;-C3H3-O3H0=O2H0/-CaH0': { delta: 169.5, label: 'ArOCO' },
  'C2H0;-C3H3-O3H1=O2H0': { delta: 177.2, label: 'COOH' },
  'C2H0;-C3H3-N3H0=O2H0': { delta: 170.5, label: 'C=O (amide)' },
  'C2H0;-C3H3-N3H1=O2H0': { delta: 171.0, label: 'C=O (amide)' },
  'C2H0;-C3H3-N3H1=O2H0/-CaH0': { delta: 168.8, label: 'ArNHCO' },
  'C2H0;-C3H3-N3H2=O2H0': { delta: 173.4, label: 'C=O (amide)' },
  'C2H0;-C3H3-C3H3=O2H0': { delta: 207.1, label: 'C=O' },
  'C2H0;-C3H3-CaH0=O2H0': { delta: 198.1, label: 'ArC=O' },
  'C2H0;-CaH0-O3H0=O2H0': { delta: 166.7, label: 'ArCOO' },
  'C2H0;-CaH0-O3H1=O2H0': { delta: 172.4, label: 'ArCOOH' },
  'C2H1;-C3H3=O2H0': { delta: 200.5, label: 'CHO' },
  'C2H1;-CaH0=O2H0': { delta: 192.4, label: 'ArCHO' },
  'C2H1;-N3H0=O2H0': { delta: 162.6, label: 'HCON' },
  'C1H0;%N1H0-C3H3': { delta: 116.4, label: 'C≡N' },
  'C1H0;%N1H0-CaH0': { delta: 118.8, label: 'ArC≡N' },
  // Benzene (sphere 3 avoids wrongly matching para positions of substituted Ph-X rings)
  'CaH1;*CaH1*CaH1/*CaH1,*CaH1/*CaH1': { delta: 128.4, label: 'C(Ar)' },
};

/**
 * Looks up the longest matching HOSE sphere (4 -> 3 -> 2).
 * Only matches sphere 1 when `codes.length === 1` (the entire heavy-atom
 * environment terminates within sphere 1, e.g. ethanol CH2OH, CHCl3, CH3Cl),
 * so partial sphere-1 fragments in larger molecules never override additive rules.
 */
export function lookupHoseShift(
  codes: string[],
  nucleus: NmrNucleus,
  minSphere = 2,
): HoseMatch | null {
  if (nucleus !== '1H' && nucleus !== '13C') return null;
  const db = nucleus === '1H' ? HOSE_DB_1H : HOSE_DB_13C;
  const effectiveMin = codes.length === 1 ? 1 : minSphere;
  for (let i = codes.length - 1; i >= effectiveMin - 1; i -= 1) {
    const code = codes[i];
    if (!code) continue;
    const hit = db[code];
    if (hit) {
      return { ...hit, code, sphere: i + 1 };
    }
  }
  return null;
}
