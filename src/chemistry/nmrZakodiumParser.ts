import {
  DEFAULT_VALENCE,
  REAL_ELEMENTS,
  type NmrConfidence,
  type NmrCoupling,
  type NmrNucleus,
  type NmrSignal,
  type NmrSourceRule,
  type ZakodiumJoinedSignal,
  type ZakodiumPredictionResponse,
  type ZakodiumResponseData,
} from './nmrTypes.ts';

// ---------------------------------------------------------------------------
// Molfile parsing & atom index mapping (for Zakodium 1H explicit-H responses)
// ---------------------------------------------------------------------------

export interface ParsedMolfileGraph {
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

export function inferMultiplicityFromJs(js: NmrCoupling[], _nucleus: NmrNucleus): string {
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

