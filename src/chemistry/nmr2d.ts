/**
 * Pure-TypeScript schematic 2D NMR correlation generator (COSY, HSQC, HMBC).
 * Computes expected cross-peaks directly from the molecular graph and predicted 1H / 13C shifts.
 * NOTE: This is a fast topological correlation map (not a time-domain 2D FT simulation).
 * Zero external dependencies, MIT-clean, 100% offline.
 */
import type { NmrDrawing, NmrSignal } from './nmrPredictor.ts';
import type { Conformer3dNmrData, NoePair3d } from './nmrKarplus3d.ts';

export type Nmr2dKind = 'cosy' | 'noesy' | 'hsqc' | 'hmbc';

export interface Nmr2dPeak {
  id: string;
  /** F2 axis shift (horizontal, 1H ppm). */
  f2: number;
  /** F1 axis shift (vertical: 1H ppm for COSY/NOESY, 13C ppm for HSQC/HMBC). */
  f1: number;
  kind: 'diag' | 'cosy' | 'noesy-strong' | 'noesy-med' | 'noesy-weak' | 'hsqc' | 'hmbc-2j' | 'hmbc-3j';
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
  /** True when NOESY intensities were derived from a 3D conformer (r^-6). */
  used3dNoesy?: boolean;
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

function medianBondLength(drawing: NmrDrawing): number {
  const idMap = new Map(drawing.atoms.map((a) => [a.id, a]));
  const lens: number[] = [];
  for (const b of drawing.bonds) {
    if (b.kind === 'hbond') continue;
    const u = idMap.get(b.a);
    const v = idMap.get(b.b);
    if (!u || !v) continue;
    const d = Math.hypot(v.x - u.x, v.y - u.y);
    if (d > 1e-3) lens.push(d);
  }
  if (lens.length === 0) return 40;
  lens.sort((a, b) => a - b);
  return lens[Math.floor(lens.length / 2)];
}

function minSpatialBondUnits(drawing: NmrDrawing, aList: number[], bList: number[], bondLen: number): number {
  if (bondLen <= 1e-3) return Infinity;
  let best = Infinity;
  for (const ai of aList) {
    const a = drawing.atoms[ai];
    if (!a) continue;
    for (const bi of bList) {
      const b = drawing.atoms[bi];
      if (!b) continue;
      const d = Math.hypot(a.x - b.x, a.y - b.y) / bondLen;
      if (d < best) best = d;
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

function bestNoePair3d(
  conformer3d: Conformer3dNmrData | null | undefined,
  aList: number[],
  bList: number[],
): NoePair3d | null {
  if (!conformer3d) return null;
  let best: NoePair3d | null = null;
  for (const ai of aList) {
    for (const bi of bList) {
      if (ai === bi) continue;
      const key = ai < bi ? `${ai}-${bi}` : `${bi}-${ai}`;
      const hit = conformer3d.noePairs[key];
      if (hit && (!best || hit.minDistAng < best.minDistAng)) {
        best = hit;
      }
    }
  }
  return best;
}

export function build2dCorrelations(
  drawing: NmrDrawing,
  hSignals: NmrSignal[],
  cSignals: NmrSignal[],
  mode: Nmr2dKind,
  conformer3d?: Conformer3dNmrData | null,
): Nmr2dSpectrum {
  const dist = buildDistanceMatrix(drawing);
  const peaks: Nmr2dPeak[] = [];
  const seen = new Set<string>();
  const has3dNoe = Boolean(mode === 'noesy' && conformer3d && Object.keys(conformer3d.noePairs).length > 0);

  const pushUnique = (p: Nmr2dPeak) => {
    const key = `${p.kind}|${p.f2.toFixed(2)}|${p.f1.toFixed(2)}`;
    if (seen.has(key)) return;
    seen.add(key);
    peaks.push(p);
  };

  if (mode === 'cosy' || mode === 'noesy') {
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

    const bondLen = mode === 'noesy' ? medianBondLength(drawing) : 40;
    for (let i = 0; i < hSignals.length; i += 1) {
      for (let j = i + 1; j < hSignals.length; j += 1) {
        const a = hSignals[i];
        const b = hSignals[j];
        if (a.exchangeable || b.exchangeable) continue;
        const d = minHeavyDist(dist, a.heavyAtomIndices, b.heavyAtomIndices);
        const aLbl = a.label ?? `${a.delta.toFixed(2)} ppm`;
        const bLbl = b.label ?? `${b.delta.toFixed(2)} ppm`;
        const pairAtoms = Array.from(new Set([...a.heavyAtomIndices, ...b.heavyAtomIndices]));

        if (mode === 'cosy') {
          // Adjacent heavy atoms (3J vicinal) or geminal diastereotopic pair (d === 0, distinct delta)
          if (d === 1 || (d === 0 && Math.abs(a.delta - b.delta) > 0.04)) {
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
        } else {
          // NOESY through-space dipole-dipole proximity (r^-6):
          // Prefer true 3D conformer inter-proton distances when available; fall back to 2D bond units.
          let noesyKind: 'noesy-strong' | 'noesy-med' | 'noesy-weak' | null = null;
          let strengthTag = '';
          if (d === 0 && Math.abs(a.delta - b.delta) > 0.04) {
            noesyKind = 'noesy-strong';
            strengthTag = has3dNoe ? 'NOE fuerte (~1.77 Å geminal, 3D)' : 'NOE fuerte (<2.5 Å)';
          } else if (has3dNoe) {
            const noe3d = bestNoePair3d(conformer3d, a.heavyAtomIndices, b.heavyAtomIndices);
            if (noe3d) {
              noesyKind = noe3d.strength === 'strong'
                ? 'noesy-strong'
                : noe3d.strength === 'med'
                  ? 'noesy-med'
                  : 'noesy-weak';
              const tagWord = noe3d.strength === 'strong'
                ? 'NOE fuerte'
                : noe3d.strength === 'med'
                  ? 'NOE medio'
                  : 'NOE débil';
              strengthTag = `${tagWord} (${noe3d.minDistAng.toFixed(2)} Å, 3D r⁻⁶)`;
            }
          } else {
            const rSpatial = minSpatialBondUnits(drawing, a.heavyAtomIndices, b.heavyAtomIndices, bondLen);
            if (d === 1) {
              noesyKind = 'noesy-strong';
              strengthTag = 'NOE fuerte (<2.5 Å)';
            } else if (d === 2 || rSpatial <= 1.85) {
              noesyKind = 'noesy-med';
              strengthTag = 'NOE medio (~2.5–3.5 Å)';
            } else if (rSpatial <= 2.35 && d <= 4) {
              noesyKind = 'noesy-weak';
              strengthTag = 'NOE débil (~3.5–4.5 Å)';
            }
          }

          if (noesyKind) {
            pushUnique({
              id: `n_${a.id}_${b.id}`,
              f2: a.delta,
              f1: b.delta,
              kind: noesyKind,
              label: `${strengthTag}: ${aLbl} ↔ ${bLbl}`,
              hLabel: aLbl,
              xLabel: bLbl,
              atomIndices: pairAtoms,
            });
            pushUnique({
              id: `n_${b.id}_${a.id}`,
              f2: b.delta,
              f1: a.delta,
              kind: noesyKind,
              label: `${strengthTag}: ${bLbl} ↔ ${aLbl}`,
              hLabel: bLbl,
              xLabel: aLbl,
              atomIndices: pairAtoms,
            });
          }
        }
      }
    }
    const hVals = hSignals.map((s) => s.delta);
    const [hMin, hMax] = padRange(hVals, 0, 10, 0.8);
    return { mode, peaks, f2Min: hMin, f2Max: hMax, f1Min: hMin, f1Max: hMax, used3dNoesy: has3dNoe };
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
