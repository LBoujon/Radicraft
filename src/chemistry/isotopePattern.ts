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

export type IsotopeAdductKey = 'M' | 'MH+' | 'MNa+' | 'MK+' | 'M-H-' | 'MCl-' | 'M2H2+';

export interface IsotopeAdductOption {
  key: IsotopeAdductKey;
  label: string;
  charge: number;
  deltaCounts: Record<string, number>;
  /** Signed electron count adjustment (+1 removes 1e-, -1 adds 1e-). */
  electronShift: number;
}

export const ISOTOPE_ADDUCTS: IsotopeAdductOption[] = [
  { key: 'M', label: 'M', charge: 1, deltaCounts: {}, electronShift: 0 },
  { key: 'MH+', label: '[M+H]⁺', charge: 1, deltaCounts: { H: 1 }, electronShift: 1 },
  { key: 'MNa+', label: '[M+Na]⁺', charge: 1, deltaCounts: { Na: 1 }, electronShift: 1 },
  { key: 'MK+', label: '[M+K]⁺', charge: 1, deltaCounts: { K: 1 }, electronShift: 1 },
  { key: 'M-H-', label: '[M−H]⁻', charge: 1, deltaCounts: { H: -1 }, electronShift: -1 },
  { key: 'MCl-', label: '[M+Cl]⁻', charge: 1, deltaCounts: { Cl: 1 }, electronShift: -1 },
  { key: 'M2H2+', label: '[M+2H]²⁺', charge: 2, deltaCounts: { H: 2 }, electronShift: 2 },
];

export interface AdductIsotopeResult {
  adduct: IsotopeAdductOption;
  peaks: IsotopePeak[];
  monoisotopicMz: number;
  averageMz: number;
  basePeakMz: number;
  valid: boolean;
}

const ELECTRON_MASS = 0.0005485799;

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

/**
 * Compute the full MS isotopic envelope for a given neutral formula and ESI adduct/ion.
 * Includes monoisotopic m/z, average m/z, base peak m/z, and charge scaling (z).
 */
export function calcAdductIsotopePattern(
  neutralCounts: Record<string, number>,
  adductKey: IsotopeAdductKey = 'M',
  options: { maxPeaks?: number; minRelPct?: number } = {},
): AdductIsotopeResult {
  const adduct = ISOTOPE_ADDUCTS.find((a) => a.key === adductKey) ?? ISOTOPE_ADDUCTS[0];
  const ionCounts: Record<string, number> = { ...neutralCounts };
  for (const [el, delta] of Object.entries(adduct.deltaCounts)) {
    const next = (ionCounts[el] ?? 0) + delta;
    if (next < 0) {
      return { adduct, peaks: [], monoisotopicMz: 0, averageMz: 0, basePeakMz: 0, valid: false };
    }
    if (next === 0) delete ionCounts[el];
    else ionCounts[el] = next;
  }

  const rawPeaks = calcIsotopePattern(ionCounts, {
    maxPeaks: options.maxPeaks ?? 80,
    minRelPct: options.minRelPct ?? 0.2,
    chargeOffset: -adduct.electronShift * ELECTRON_MASS,
  });
  if (rawPeaks.length === 0) {
    return { adduct, peaks: [], monoisotopicMz: 0, averageMz: 0, basePeakMz: 0, valid: false };
  }

  const z = Math.max(1, adduct.charge);
  const peaks = z === 1
    ? rawPeaks
    : rawPeaks.map((p) => ({ ...p, mz: Number((p.mz / z).toFixed(4)) }));

  // Compute exact monoisotopic & average m/z from the isotope table
  let monoMass = -adduct.electronShift * ELECTRON_MASS;
  let avgMass = -adduct.electronShift * ELECTRON_MASS;
  for (const [el, rawCount] of Object.entries(ionCounts)) {
    const count = Math.floor(rawCount);
    if (count <= 0) continue;
    const iso = ISOTOPES[el];
    if (!iso) continue;
    const mostAbund = iso.reduce((best, cur) => (cur.abund > best.abund ? cur : best), iso[0]);
    const elAvg = iso.reduce((sum, cur) => sum + cur.mass * cur.abund, 0);
    monoMass += mostAbund.mass * count;
    avgMass += elAvg * count;
  }
  const basePeak = peaks.reduce((best, cur) => (cur.rel > best.rel ? cur : best), peaks[0]);

  return {
    adduct,
    peaks,
    monoisotopicMz: Number((monoMass / z).toFixed(4)),
    averageMz: Number((avgMass / z).toFixed(4)),
    basePeakMz: basePeak.mz,
    valid: true,
  };
}

/** Generate a smooth Gaussian-broadened MS profile curve from stick peaks. */
export function buildIsotopeProfile(
  peaks: IsotopePeak[],
  minMz: number,
  maxMz: number,
  fwhm = 0.14,
  samples = 320,
): Array<{ mz: number; rel: number }> {
  if (!peaks.length || maxMz <= minMz) return [];
  const sigma = Math.max(0.01, fwhm / 2.35482);
  const inv2s2 = 1 / (2 * sigma * sigma);
  const step = (maxMz - minMz) / Math.max(20, samples);
  const pts: Array<{ mz: number; rel: number }> = [];
  let maxVal = 0;
  for (let i = 0; i <= samples; i += 1) {
    const mz = minMz + i * step;
    let y = 0;
    for (let k = 0; k < peaks.length; k += 1) {
      const dm = mz - peaks[k].mz;
      if (Math.abs(dm) > sigma * 4.5) continue;
      y += peaks[k].rel * Math.exp(-dm * dm * inv2s2);
    }
    if (y > maxVal) maxVal = y;
    pts.push({ mz, rel: y });
  }
  if (maxVal > 0) {
    const scale = 100 / maxVal;
    for (const p of pts) p.rel *= scale;
  }
  return pts;
}

export function isotopePatternToCsv(peaks: IsotopePeak[], baseMz: number, charge = 1): string {
  const lines = ['Peak,m/z,Rel. Intensity (%),Abundance (%)'];
  for (const p of peaks) {
    const shift = Math.round((p.mz - baseMz) * charge);
    const tag = shift <= 0 ? 'M' : `M+${shift}`;
    lines.push(`${tag},${p.mz.toFixed(4)},${p.rel.toFixed(2)},${(p.prob * 100).toFixed(2)}`);
  }
  return lines.join('\n');
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface IsotopeSvgOptions {
  formula: string;
  result: AdductIsotopeResult;
  plotMode: 'stick' | 'profile';
  width?: number;
  height?: number;
  accentColor?: string;
  transparent?: boolean;
}

/** Build a standalone, publication-ready SVG of the MS isotopic stick or profile spectrum. */
export function buildIsotopePatternSvg(opts: IsotopeSvgOptions): string {
  const {
    formula,
    result,
    plotMode,
    width = 640,
    height = 316,
    accentColor = '#4f46e5',
    transparent = false,
  } = opts;
  const peaks = result.peaks;
  const padL = 56;
  const padR = 24;
  const padT = 62;
  const padB = 46;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const minMz = peaks.length ? Math.floor(peaks[0].mz) - 0.8 : 0;
  const maxMz = peaks.length ? Math.ceil(peaks[peaks.length - 1].mz) + 0.8 : 10;
  const span = Math.max(2, maxMz - minMz);
  const xOf = (mz: number) => padL + ((mz - minMz) / span) * plotW;
  const yOf = (rel: number) => padT + plotH - (rel / 100) * plotH;

  const lines: string[] = [];
  lines.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
  );
  if (!transparent) {
    lines.push(`  <rect width="${width}" height="${height}" fill="#ffffff"/>`);
  }

  const font = 'Arial, Helvetica, sans-serif';
  const titleText = `${formula} · ${result.adduct.label} (${plotMode === 'profile' ? 'Profile' : 'Stick'})`;
  const subText = `Monoisotopic m/z ${result.monoisotopicMz.toFixed(4)} · Avg ${result.averageMz.toFixed(4)} · Base ${result.basePeakMz.toFixed(4)}`;
  lines.push(
    `  <text x="${padL}" y="20" font-family="${font}" font-size="13" font-weight="700" fill="#1e293b">${escapeXml(titleText)}</text>`,
  );
  lines.push(
    `  <text x="${padL}" y="34" font-family="${font}" font-size="10" fill="#64748b">${escapeXml(subText)}</text>`,
  );

  // Horizontal gridlines & Y ticks
  for (const tick of [0, 25, 50, 75, 100]) {
    const y = yOf(tick).toFixed(2);
    if (tick > 0) {
      lines.push(
        `  <line x1="${padL}" y1="${y}" x2="${width - padR}" y2="${y}" stroke="#e2e8f0" stroke-width="0.9"/>`,
      );
    }
    lines.push(
      `  <line x1="${padL - 4}" y1="${y}" x2="${padL}" y2="${y}" stroke="#475569" stroke-width="1.1"/>`,
    );
    lines.push(
      `  <text x="${padL - 8}" y="${(yOf(tick) + 3.5).toFixed(2)}" text-anchor="end" font-family="${font}" font-size="10" fill="#475569">${tick}</text>`,
    );
  }

  // Axes
  lines.push(
    `  <line x1="${padL}" y1="${(padT + plotH).toFixed(2)}" x2="${width - padR}" y2="${(padT + plotH).toFixed(2)}" stroke="#334155" stroke-width="1.3"/>`,
  );
  lines.push(
    `  <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${(padT + plotH).toFixed(2)}" stroke="#334155" stroke-width="1.3"/>`,
  );

  // X ticks (integer m/z marks)
  const tickStep = span > 18 ? 4 : span > 10 ? 2 : 1;
  const firstTick = Math.ceil(minMz / tickStep) * tickStep;
  for (let mz = firstTick; mz <= maxMz; mz += tickStep) {
    const x = xOf(mz).toFixed(2);
    lines.push(
      `  <line x1="${x}" y1="${(padT + plotH).toFixed(2)}" x2="${x}" y2="${(padT + plotH + 4).toFixed(2)}" stroke="#475569" stroke-width="1.1"/>`,
    );
    lines.push(
      `  <text x="${x}" y="${(padT + plotH + 16).toFixed(2)}" text-anchor="middle" font-family="${font}" font-size="10" fill="#475569">${mz}</text>`,
    );
  }

  // Profile curve
  if (plotMode === 'profile' && peaks.length > 0) {
    const fwhm = result.adduct.charge > 1 ? 0.08 : 0.14;
    const pts = buildIsotopeProfile(peaks, minMz, maxMz, fwhm, 420);
    const d = pts
      .map((pt, i) => `${i === 0 ? 'M' : 'L'}${xOf(pt.mz).toFixed(2)},${yOf(pt.rel).toFixed(2)}`)
      .join(' ');
    if (d) {
      lines.push(
        `  <path d="${d}" fill="none" stroke="${escapeXml(accentColor)}" stroke-width="2" stroke-linejoin="round"/>`,
      );
    }
  }

  // Stick bars + m/z labels
  for (const p of peaks) {
    const x = xOf(p.mz);
    const y = yOf(p.rel);
    const opacity = plotMode === 'profile' ? '0.28' : '1';
    lines.push(
      `  <line x1="${x.toFixed(2)}" y1="${(padT + plotH).toFixed(2)}" x2="${x.toFixed(2)}" y2="${y.toFixed(2)}" stroke="${escapeXml(accentColor)}" stroke-opacity="${opacity}" stroke-width="${plotMode === 'profile' ? '1.4' : '2.4'}" stroke-linecap="round"/>`,
    );
    if (p.rel >= 5) {
      lines.push(
        `  <text x="${x.toFixed(2)}" y="${(y - 6).toFixed(2)}" text-anchor="middle" font-family="${font}" font-size="9.5" font-weight="600" fill="#1e293b">${p.mz.toFixed(2)}</text>`,
      );
    }
  }

  // Axis titles
  lines.push(
    `  <text x="${(padL + plotW / 2).toFixed(2)}" y="${height - 10}" text-anchor="middle" font-family="${font}" font-size="11" font-weight="600" fill="#334155">${escapeXml(`m/z (${result.adduct.label})`)}</text>`,
  );
  lines.push(
    `  <text x="16" y="${(padT + plotH / 2).toFixed(2)}" text-anchor="middle" font-family="${font}" font-size="11" font-weight="600" fill="#334155" transform="rotate(-90 16 ${(padT + plotH / 2).toFixed(2)})">Rel. Intensity (%)</text>`,
  );
  lines.push('</svg>');
  return lines.join('\n');
}
