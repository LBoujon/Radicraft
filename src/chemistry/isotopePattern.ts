/**
 * Pure-TypeScript natural-abundance MS isotopic pattern calculator.
 * Uses IUPAC standard isotopic masses and abundances for common organic/inorganic elements.
 * Zero external dependencies, MIT-clean, 100% offline.
 */

export interface IsotopePeak {
  mz: number;
  /** Relative intensity normalized so the base peak equals 100. */
  rel: number;
  /** Raw probability (0..1). */
  prob: number;
}

const ISOTOPES: Record<string, Array<{ mass: number; abund: number }>> = {
  H: [{ mass: 1.007825032, abund: 0.999885 }, { mass: 2.014101778, abund: 0.000115 }],
  B: [{ mass: 10.01293695, abund: 0.199 }, { mass: 11.00930536, abund: 0.801 }],
  C: [{ mass: 12.0, abund: 0.9893 }, { mass: 13.003354835, abund: 0.0107 }],
  N: [{ mass: 14.003074004, abund: 0.99636 }, { mass: 15.000108899, abund: 0.00364 }],
  O: [
    { mass: 15.99491462, abund: 0.99757 },
    { mass: 16.999131757, abund: 0.00038 },
    { mass: 17.999159613, abund: 0.00205 },
  ],
  F: [{ mass: 18.998403163, abund: 1.0 }],
  Na: [{ mass: 22.989769282, abund: 1.0 }],
  Mg: [
    { mass: 23.985041697, abund: 0.7899 },
    { mass: 24.985836976, abund: 0.1000 },
    { mass: 25.982592968, abund: 0.1101 },
  ],
  Si: [
    { mass: 27.976926535, abund: 0.92223 },
    { mass: 28.976494665, abund: 0.04685 },
    { mass: 29.973770136, abund: 0.03092 },
  ],
  P: [{ mass: 30.973761998, abund: 1.0 }],
  S: [
    { mass: 31.972071174, abund: 0.9499 },
    { mass: 32.97145891, abund: 0.0075 },
    { mass: 33.967867004, abund: 0.0425 },
    { mass: 35.96708071, abund: 0.0001 },
  ],
  Cl: [{ mass: 34.968852682, abund: 0.7576 }, { mass: 36.965902602, abund: 0.2424 }],
  K: [
    { mass: 38.963706486, abund: 0.932581 },
    { mass: 40.961825258, abund: 0.067302 },
  ],
  Br: [{ mass: 78.9183376, abund: 0.5069 }, { mass: 80.9162897, abund: 0.4931 }],
  I: [{ mass: 126.9044719, abund: 1.0 }],
  Se: [
    { mass: 73.9224759, abund: 0.0089 },
    { mass: 75.9192137, abund: 0.0937 },
    { mass: 76.9199142, abund: 0.0763 },
    { mass: 77.9173093, abund: 0.2377 },
    { mass: 79.9165218, abund: 0.4961 },
    { mass: 81.9166995, abund: 0.0873 },
  ],
  Sn: [
    { mass: 115.9017428, abund: 0.1454 },
    { mass: 116.902954, abund: 0.0768 },
    { mass: 117.9016066, abund: 0.2422 },
    { mass: 118.9033112, abund: 0.0859 },
    { mass: 119.9022016, abund: 0.3258 },
    { mass: 121.9034438, abund: 0.0463 },
    { mass: 123.9052766, abund: 0.0579 },
  ],
};

function mergeClosePeaks(peaks: IsotopePeak[], tolDa = 0.005): IsotopePeak[] {
  if (peaks.length <= 1) return peaks;
  const sorted = [...peaks].sort((a, b) => a.mz - b.mz);
  const out: IsotopePeak[] = [];
  for (const p of sorted) {
    const last = out[out.length - 1];
    if (last && Math.abs(p.mz - last.mz) <= tolDa) {
      const total = last.prob + p.prob;
      last.mz = (last.mz * last.prob + p.mz * p.prob) / total;
      last.prob = total;
    } else {
      out.push({ ...p });
    }
  }
  return out;
}

function convolve(a: IsotopePeak[], b: IsotopePeak[], minProb: number, maxPeaks: number): IsotopePeak[] {
  const raw: IsotopePeak[] = [];
  for (let i = 0; i < a.length; i += 1) {
    const pa = a[i];
    for (let j = 0; j < b.length; j += 1) {
      const pb = b[j];
      const prob = pa.prob * pb.prob;
      if (prob < minProb) continue;
      raw.push({ mz: pa.mz + pb.mz, prob, rel: 0 });
    }
  }
  let merged = mergeClosePeaks(raw, 0.008);
  if (merged.length > maxPeaks) {
    merged = merged.sort((x, y) => y.prob - x.prob).slice(0, maxPeaks);
  }
  return merged;
}

function powerDist(base: IsotopePeak[], count: number, minProb: number, maxPeaks: number): IsotopePeak[] {
  let result: IsotopePeak[] = [{ mz: 0, prob: 1, rel: 100 }];
  let cur = base;
  let n = count;
  while (n > 0) {
    if (n & 1) result = convolve(result, cur, minProb, maxPeaks);
    n >>= 1;
    if (n > 0) cur = convolve(cur, cur, minProb, maxPeaks);
  }
  return result;
}

/**
 * Compute natural-abundance isotopic envelope for a molecular formula count map.
 * Uses binary exponentiation + peak pruning for O(log n) speed on typical organic molecules.
 */
export function calcIsotopePattern(
  counts: Record<string, number>,
  options: { maxPeaks?: number; minRelPct?: number; chargeOffset?: number } = {},
): IsotopePeak[] {
  const maxPeaks = options.maxPeaks ?? 80;
  const minRelPct = options.minRelPct ?? 0.2;
  const minProb = 1e-5;
  let dist: IsotopePeak[] = [{ mz: 0, prob: 1, rel: 100 }];

  for (const [el, rawCount] of Object.entries(counts)) {
    const count = Math.floor(rawCount);
    if (count <= 0) continue;
    const iso = ISOTOPES[el];
    if (!iso) return []; // unsupported element — skip silently
    if (iso.length === 1) {
      const dm = iso[0].mass * count;
      dist = dist.map((p) => ({ ...p, mz: p.mz + dm }));
      continue;
    }
    const base: IsotopePeak[] = iso.map((i) => ({ mz: i.mass, prob: i.abund, rel: 0 }));
    const elDist = powerDist(base, count, minProb, maxPeaks);
    dist = convolve(dist, elDist, minProb, maxPeaks);
  }

  // Group to nominal ~0.15 Da bins so hyperfine isotopes coalesce into standard MS peaks (M, M+1, M+2...)
  const grouped = mergeClosePeaks(dist, 0.25);
  const maxProb = Math.max(0, ...grouped.map((p) => p.prob));
  if (maxProb <= 0) return [];
  const offset = options.chargeOffset ?? 0;
  return grouped
    .map((p) => ({
      mz: Number((p.mz + offset).toFixed(4)),
      prob: p.prob,
      rel: (p.prob / maxProb) * 100,
    }))
    .filter((p) => p.rel >= minRelPct)
    .sort((a, b) => a.mz - b.mz);
}

/** Parse a compact molecular formula string (e.g. "C6H5Br" or "C₆H₅Br") into element counts. */
export function parseFormulaCounts(formula: string): Record<string, number> {
  const normalized = formula.replace(/[₀₁₂₃₄₅₆₇₈₉]/g, (ch) => String('₀₁₂₃₄₅₆₇₈₉'.indexOf(ch)));
  const counts: Record<string, number> = {};
  const re = /([A-Z][a-z]?)(\d*)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(normalized)) !== null) {
    if (!m[1]) continue;
    const el = m[1];
    const n = m[2] ? parseInt(m[2], 10) : 1;
    counts[el] = (counts[el] ?? 0) + (Number.isFinite(n) ? n : 1);
  }
  return counts;
}
