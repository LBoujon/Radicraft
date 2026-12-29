/**
 * Pure-TypeScript schematic 2D NMR correlation generator (COSY, HSQC, HMBC).
 * Computes expected cross-peaks directly from the molecular graph and predicted 1H / 13C shifts.
 * NOTE: This is a fast topological correlation map (not a time-domain 2D FT simulation).
 * Zero external dependencies, MIT-clean, 100% offline.
 */
import type { NmrDrawing, NmrSignal } from './nmrPredictor.ts';

export type Nmr2dKind = 'cosy' | 'hsqc' | 'hmbc';

export interface Nmr2dPeak {
  id: string;
  /** F2 axis shift (horizontal, 1H ppm). */
  f2: number;
  /** F1 axis shift (vertical: 1H ppm for COSY, 13C ppm for HSQC/HMBC). */
  f1: number;
  kind: 'diag' | 'cosy' | 'hsqc' | 'hmbc-2j' | 'hmbc-3j';
  label: string;
  hLabel: string;
  xLabel: string;
  /** Heavy atom indices in the drawing involved in this correlation (for structure highlight). */
  atomIndices: number[];
}

export interface Nmr2dSpectrum {
  mode: Nmr2dKind;
  peaks: Nmr2dPeak[];
  f2Min: number;
  f2Max: number;
  f1Min: number;
  f1Max: number;
}

function buildDistanceMatrix(drawing: NmrDrawing): number[][] {
  const n = drawing.atoms.length;
  const adj: number[][] = Array.from({ length: n }, () => []);
  const idToIdx = new Map<string, number>();
  drawing.atoms.forEach((a, i) => idToIdx.set(a.id, i));
  for (const b of drawing.bonds) {
    const u = idToIdx.get(b.a);
    const v = idToIdx.get(b.b);
    if (u !== undefined && v !== undefined && u !== v) {
      adj[u].push(v);
      adj[v].push(u);
    }
  }
  const dist: number[][] = Array.from({ length: n }, () => Array(n).fill(Infinity));
  for (let s = 0; s < n; s += 1) {
    dist[s][s] = 0;
    const q = [s];
    for (let qi = 0; qi < q.length; qi += 1) {
      const u = q[qi];
      for (const v of adj[u]) {
        if (dist[s][v] === Infinity) {
          dist[s][v] = dist[s][u] + 1;
          q.push(v);
        }
      }
    }
  }
  return dist;
}

function minHeavyDist(dist: number[][], aList: number[], bList: number[]): number {
  let best = Infinity;
  for (const a of aList) {
    if (a < 0 || a >= dist.length) continue;
    for (const b of bList) {
      if (b < 0 || b >= dist.length) continue;
      if (dist[a][b] < best) best = dist[a][b];
    }
  }
  return best;
}

function padRange(vals: number[], fallbackMin: number, fallbackMax: number, pad: number): [number, number] {
  if (!vals.length) return [fallbackMin, fallbackMax];
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  return [Math.max(0, min - pad), max + pad];
}

export function build2dCorrelations(
  drawing: NmrDrawing,
  hSignals: NmrSignal[],
  cSignals: NmrSignal[],
  mode: Nmr2dKind,
): Nmr2dSpectrum {
  const dist = buildDistanceMatrix(drawing);
  const peaks: Nmr2dPeak[] = [];
  const seen = new Set<string>();

  const pushUnique = (p: Nmr2dPeak) => {
    const key = `${p.kind}|${p.f2.toFixed(2)}|${p.f1.toFixed(2)}`;
    if (seen.has(key)) return;
    seen.add(key);
    peaks.push(p);
  };

  if (mode === 'cosy') {
    for (const h of hSignals) {
      const hLbl = h.label ?? `${h.delta.toFixed(2)} ppm`;
      pushUnique({
        id: `d_${h.id}`,
        f2: h.delta,
        f1: h.delta,
        kind: 'diag',
        label: `diag ${h.delta.toFixed(2)}`,
        hLabel: hLbl,
        xLabel: hLbl,
        atomIndices: [...h.heavyAtomIndices],
      });
    }
    for (let i = 0; i < hSignals.length; i += 1) {
      for (let j = i + 1; j < hSignals.length; j += 1) {
        const a = hSignals[i];
        const b = hSignals[j];
        if (a.exchangeable || b.exchangeable) continue;
        const d = minHeavyDist(dist, a.heavyAtomIndices, b.heavyAtomIndices);
        // Adjacent heavy atoms (3J vicinal) or geminal diastereotopic pair (d === 0, distinct delta)
        if (d === 1 || (d === 0 && Math.abs(a.delta - b.delta) > 0.04)) {
          const aLbl = a.label ?? `${a.delta.toFixed(2)} ppm`;
          const bLbl = b.label ?? `${b.delta.toFixed(2)} ppm`;
          const pairAtoms = Array.from(new Set([...a.heavyAtomIndices, ...b.heavyAtomIndices]));
          pushUnique({
            id: `c_${a.id}_${b.id}`,
            f2: a.delta,
            f1: b.delta,
            kind: 'cosy',
            label: `${aLbl} ↔ ${bLbl}`,
            hLabel: aLbl,
            xLabel: bLbl,
            atomIndices: pairAtoms,
          });
          pushUnique({
            id: `c_${b.id}_${a.id}`,
            f2: b.delta,
            f1: a.delta,
            kind: 'cosy',
            label: `${bLbl} ↔ ${aLbl}`,
            hLabel: bLbl,
            xLabel: aLbl,
            atomIndices: pairAtoms,
          });
        }
      }
    }
    const hVals = hSignals.map((s) => s.delta);
    const [hMin, hMax] = padRange(hVals, 0, 10, 0.8);
    return { mode, peaks, f2Min: hMin, f2Max: hMax, f1Min: hMin, f1Max: hMax };
  }

  if (mode === 'hsqc') {
    for (const h of hSignals) {
      if (h.exchangeable) continue;
      for (const c of cSignals) {
        const shares = h.heavyAtomIndices.some((idx) => c.heavyAtomIndices.includes(idx));
        if (!shares) continue;
        const hLbl = h.label ?? `${h.delta.toFixed(2)} ppm`;
        const cLbl = c.label ?? `${c.delta.toFixed(1)} ppm`;
        const sharedAtoms = Array.from(new Set([...h.heavyAtomIndices, ...c.heavyAtomIndices]));
        pushUnique({
          id: `hq_${h.id}_${c.id}`,
          f2: h.delta,
          f1: c.delta,
          kind: 'hsqc',
          label: `¹J: ${hLbl} ↔ ${cLbl}`,
          hLabel: hLbl,
          xLabel: cLbl,
          atomIndices: sharedAtoms,
        });
      }
    }
    const [hMin, hMax] = padRange(hSignals.filter((s) => !s.exchangeable).map((s) => s.delta), 0, 10, 0.8);
    const [cMin, cMax] = padRange(cSignals.map((s) => s.delta), 0, 200, 12);
    return { mode, peaks, f2Min: hMin, f2Max: hMax, f1Min: cMin, f1Max: cMax };
  }

  // HMBC (2J and 3J C-H correlations; graph distance 1 or 2 between proton's heavy atom and carbon)
  for (const h of hSignals) {
    if (h.exchangeable) continue;
    for (const c of cSignals) {
      const d = minHeavyDist(dist, h.heavyAtomIndices, c.heavyAtomIndices);
      if (d === 1 || d === 2) {
        const isTwo = d === 1;
        const hLbl = h.label ?? `${h.delta.toFixed(2)} ppm`;
        const cLbl = c.label ?? `${c.delta.toFixed(1)} ppm`;
        const pairAtoms = Array.from(new Set([...h.heavyAtomIndices, ...c.heavyAtomIndices]));
        pushUnique({
          id: `hm_${h.id}_${c.id}`,
          f2: h.delta,
          f1: c.delta,
          kind: isTwo ? 'hmbc-2j' : 'hmbc-3j',
          label: `${isTwo ? '²J' : '³J'}: ${hLbl} → ${cLbl}`,
          hLabel: hLbl,
          xLabel: cLbl,
          atomIndices: pairAtoms,
        });
      }
    }
  }
  const [hMin, hMax] = padRange(hSignals.filter((s) => !s.exchangeable).map((s) => s.delta), 0, 10, 0.8);
  const [cMin, cMax] = padRange(cSignals.map((s) => s.delta), 0, 200, 12);
  return { mode, peaks, f2Min: hMin, f2Max: hMax, f1Min: cMin, f1Max: cMax };
}
