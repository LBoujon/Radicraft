import type { NmrNucleus, NmrSignal } from './nmrPredictor.ts';

export interface SubPeak {
  ppm: number;
  weight: number; // sums to signal.nbAtoms across a multiplet (or scaled by NOE/T1 factor in 13C visual curve)
  signalId: string;
  gammaPpm?: number; // optional per-peak half-width at half-maximum (HWHM) in ppm
}

export interface SpectrumPoint {
  x: number; // ppm
  y: number; // normalized intensity [0..1]
}

export interface IntegralSpan {
  signalId: string;
  delta: number;
  nbAtoms: number;
  fromPpm: number; // high ppm side
  toPpm: number; // low ppm side
  yStart: number; // normalized cumulative integral [0..1]
  yEnd: number;
}

export interface IntegralPoint {
  x: number; // ppm (descending from maxPpm to minPpm)
  y: number; // normalized cumulative integral [0..1]
}

export type C13DeptMode = 'off' | 'dept135' | 'dept90';

export interface SimulatedSpectrum {
  nucleus: NmrNucleus;
  frequencyMHz: number;
  lineWidthHz: number;
  minPpm: number;
  maxPpm: number;
  points: SpectrumPoint[];
  subPeaks: SubPeak[];
  integralCurve: IntegralPoint[];
  integralSpans: IntegralSpan[];
  totalAtoms: number;
  c13DeptMode?: C13DeptMode;
  deptSigns?: Record<string, -1 | 0 | 1>;
}

export interface SimulateSpectrumOptions {
  nucleus: NmrNucleus;
  signals: NmrSignal[];
  frequencyMHz: number;
  lineWidthHz: number;
  minPpm?: number;
  maxPpm?: number;
  /** Apply approximate NOE/T1 relative peak height attenuation in 13C{1H} spectra (default true). */
  applyC13Noe?: boolean;
  /** Optional fallback intensity factors keyed by signal.id (e.g. for online 13C signals lacking intensityFactor). */
  c13IntensityFactors?: Record<string, number>;
  /** 13C DEPT editing mode: 'off' (13C{1H}), 'dept135' (CH/CH3 up, CH2 down), or 'dept90' (CH only). */
  c13DeptMode?: C13DeptMode;
  /** Attached proton counts keyed by signal.id (0=C, 1=CH, 2=CH2, 3=CH3) for DEPT editing. */
  c13HCounts?: Record<string, number>;
  /** Apply subtle AB-like roofing tilt to coupled 1H multiplets (default true). */
  enableRoofing?: boolean;
}

/** Pascal triangle coefficients for a splitting of multiplicity n (d=2, t=3, q=4, ...). */
function pascalWeights(lines: number): number[] {
  const n = Math.max(1, Math.min(9, Math.round(lines)));
  let row = [1];
  for (let i = 1; i < n; i += 1) {
    const next = new Array<number>(row.length + 1).fill(0);
    for (let j = 0; j < row.length; j += 1) {
      next[j] += row[j];
      next[j + 1] += row[j];
    }
    row = next;
  }
  const sum = row.reduce((a, b) => a + b, 0);
  return row.map((v) => v / sum);
}

function couplingLineCount(multiplicity: string | undefined): number {
  if (!multiplicity) return 2;
  switch (multiplicity.toLowerCase().trim()) {
    case 's': return 1;
    case 'd': return 2;
    case 't': return 3;
    case 'q': return 4;
    case 'p':
    case 'quint':
    case 'quin': return 5;
    case 'sext':
    case 'h': return 6;
    case 'sept':
    case 'hep': return 7;
    case 'oct': return 8;
    default: return 2;
  }
}

/**
 * Returns the effective FWHM line width (Hz) for a signal:
 * - Exchangeable / `br s` protons (OH, NH, COOH, SH) broaden significantly so they don't dominate peak heights.
 * - `br d`, `br t`, `br m` broaden moderately.
 */
export function getEffectiveLineWidthHz(signal: NmrSignal, baseLineWidthHz: number): number {
  const base = Math.max(0.1, baseLineWidthHz);
  if (signal.nucleus === '13C') return base;
  const mult = (signal.multiplicity ?? '').toLowerCase().trim();
  if (signal.exchangeable || mult === 'br s' || mult === 'br' || mult === 'bs') {
    return Math.max(base * 4.5, 6.0);
  }
  if (mult.startsWith('br ') || mult === 'brm' || mult === 'brd') {
    return Math.max(base * 2.2, 2.8);
  }
  return base;
}

/** Envelope used when a 1H signal is reported as an unresolved multiplet (`m`) with no explicit `js`. */
const UNRESOLVED_MULTIPLET_OFFSETS_HZ = [-7.5, -5.0, -2.5, 0, 2.5, 5.0, 7.5];
const UNRESOLVED_MULTIPLET_WEIGHTS = [0.06, 0.13, 0.20, 0.22, 0.20, 0.13, 0.06];

/**
 * Expands a single NMR signal into first-order multiplet sub-peaks using
 * successive J-splitting trees (`deltaOffset = J / frequencyMHz`).
 */
export function expandSignalToSubPeaks(signal: NmrSignal, frequencyMHz: number, baseLineWidthHz?: number): SubPeak[] {
  const freq = Math.max(1, frequencyMHz);
  const baseWeight = Math.max(0.01, signal.nbAtoms);
  const gammaPpm = baseLineWidthHz !== undefined
    ? (getEffectiveLineWidthHz(signal, baseLineWidthHz) / freq) / 2
    : undefined;

  if (signal.nucleus === '13C') {
    return [{ ppm: signal.delta, weight: baseWeight, signalId: signal.id, gammaPpm }];
  }

  const mult = (signal.multiplicity ?? '').toLowerCase().trim();
  const validJs = Array.isArray(signal.js)
    ? signal.js.filter((j) => Number.isFinite(j.coupling) && j.coupling > 0)
    : [];
  const hasJs = validJs.length > 0;
  const isUnresolvedM = mult === 'm' || mult === 'br m' || mult === 'brm';

  // Unresolved multiplet ('m') with no detailed coupling multiplicities: render as a multi-line envelope instead of a tall singlet/doublet spike
  if (isUnresolvedM && (!hasJs || validJs.every((j) => !j.multiplicity || j.multiplicity.toLowerCase() === 'm'))) {
    const spreadScale = hasJs ? Math.max(0.85, Math.min(2.2, validJs[0].coupling / 6.5)) : 1.0;
    return UNRESOLVED_MULTIPLET_OFFSETS_HZ.map((hz, i) => ({
      ppm: signal.delta + (hz * spreadScale) / freq,
      weight: baseWeight * UNRESOLVED_MULTIPLET_WEIGHTS[i],
      signalId: signal.id,
      gammaPpm,
    }));
  }

  if (!hasJs) {
    return [{ ppm: signal.delta, weight: baseWeight, signalId: signal.id, gammaPpm }];
  }

  let peaks: Array<{ ppm: number; weight: number }> = [{ ppm: signal.delta, weight: baseWeight }];
  for (let ji = 0; ji < validJs.length; ji += 1) {
    const j = validJs[ji];
    // If API omits j.multiplicity on a single-J signal, infer line count from signal.multiplicity
    const inferredMult = j.multiplicity || (validJs.length === 1 ? mult : undefined);
    const lines = couplingLineCount(inferredMult);
    if (lines <= 1) continue;
    const weights = pascalWeights(lines);
    const jPpm = j.coupling / freq;
    const next: Array<{ ppm: number; weight: number }> = [];
    const center = (lines - 1) / 2;
    for (const p of peaks) {
      for (let k = 0; k < lines; k += 1) {
        next.push({
          ppm: p.ppm + (k - center) * jPpm,
          weight: p.weight * weights[k],
        });
      }
    }
    peaks = next;
    if (peaks.length > 256) break; // safety guard against exotic high-order trees
  }

  return peaks.map((p) => ({ ppm: p.ppm, weight: p.weight, signalId: signal.id, gammaPpm }));
}

/**
 * Applies a subtle second-order AB-like "roofing" tilt to 1H multiplet sub-peaks,
 * leaning intensity slightly toward the closest coupled neighbor while strictly
 * conserving total integrated weight.
 */
function applyRoofingToSignal(
  subPeaks: SubPeak[],
  signal: NmrSignal,
  allSignals: NmrSignal[],
  frequencyMHz: number,
): SubPeak[] {
  if (signal.nucleus !== '1H' || subPeaks.length < 2 || !signal.js?.length) return subPeaks;
  const validJs = signal.js.filter((j) => Number.isFinite(j.coupling) && j.coupling > 0);
  if (!validJs.length) return subPeaks;

  // Prefer geminal AB coupling (pathLength === 2) when present, otherwise use the largest coupling
  const gemJ = validJs.find((j) => j.pathLength === 2);
  const dominantJ = gemJ ?? validJs.reduce((a, b) => (b.coupling > a.coupling ? b : a));
  const targetJ = dominantJ.coupling;
  const targetPath = dominantJ.pathLength;

  // Find closest partner sharing the same coupling type (strict <= 0.3 Hz for geminal 2J, <= 0.6 Hz otherwise)
  let bestPartner: NmrSignal | null = null;
  let bestScore = Infinity;
  let bestDistHz = Infinity;
  const tolHz = targetPath === 2 ? 0.3 : 0.6;
  for (const other of allSignals) {
    if (other.id === signal.id || other.exchangeable || !other.js?.length) continue;
    const distHz = Math.abs(other.delta - signal.delta) * frequencyMHz;
    if (distHz < targetJ * 1.4 || distHz > targetJ * 32) continue;

    let bestDiff = Infinity;
    for (const oj of other.js) {
      if (!Number.isFinite(oj.coupling) || oj.coupling <= 0) continue;
      // Never pair a geminal 2J coupling with a vicinal 3J coupling
      if (targetPath === 2 && oj.pathLength !== 2) continue;
      if (targetPath !== undefined && oj.pathLength !== undefined && targetPath !== oj.pathLength) continue;
      const diff = Math.abs(oj.coupling - targetJ);
      if (diff <= tolHz && diff < bestDiff) bestDiff = diff;
    }
    if (!Number.isFinite(bestDiff)) continue;

    // Prefer exact J match first, then closest chemical shift separation
    const score = bestDiff * 500 + distHz;
    if (score < bestScore) {
      bestScore = score;
      bestDistHz = distHz;
      bestPartner = other;
    }
  }
  if (!bestPartner) return subPeaks;

  const tiltDir = Math.sign(bestPartner.delta - signal.delta); // +1 leans toward higher ppm, -1 toward lower ppm
  if (tiltDir === 0) return subPeaks;

  // Mild physical lean proportional to J / (2 Δν); dampen slightly on complex >= 8-line multiplets
  const complexDamp = subPeaks.length >= 8 ? 0.65 : 1.0;
  const strength = Math.max(0, Math.min(0.38, (targetJ / (2 * bestDistHz)) * 1.15 * complexDamp));
  if (strength < 0.02) return subPeaks;

  const minP = Math.min(...subPeaks.map((p) => p.ppm));
  const maxP = Math.max(...subPeaks.map((p) => p.ppm));
  const span = Math.max(1e-6, maxP - minP);
  const mid = (minP + maxP) / 2;

  const origTotal = subPeaks.reduce((s, p) => s + p.weight, 0);
  const tilted = subPeaks.map((p) => {
    const rel = ((p.ppm - mid) / (span / 2)) * tiltDir; // [-1 .. +1], positive on side facing partner
    const factor = Math.max(0.45, 1 + strength * rel);
    return { ...p, weight: p.weight * factor };
  });
  const newTotal = tilted.reduce((s, p) => s + p.weight, 0);
  const scale = newTotal > 0 ? origTotal / newTotal : 1;
  return tilted.map((p) => ({ ...p, weight: p.weight * scale }));
}

export function getDefaultRange(nucleus: NmrNucleus, signals: NmrSignal[]): { minPpm: number; maxPpm: number } {
  const baseMin = nucleus === '1H' ? -0.5 : 0;
  const baseMax = nucleus === '1H' ? 12.0 : 220.0;
  if (!signals.length) return { minPpm: baseMin, maxPpm: baseMax };

  const lo = Math.min(...signals.map((s) => s.delta));
  const hi = Math.max(...signals.map((s) => s.delta));
  const pad = nucleus === '1H' ? 0.8 : 10.0;
  return {
    minPpm: Math.min(baseMin, Math.floor(lo - pad)),
    maxPpm: Math.max(baseMax, Math.ceil(hi + pad)),
  };
}

/**
 * Generates an adaptive high-resolution x-axis (in ppm) concentrating sample
 * points around each sub-peak Lorentzian core so even narrow 1 Hz peaks across
 * a 220 ppm 13C window preserve their true peak height.
 */
function buildAdaptivePpmGrid(
  minPpm: number,
  maxPpm: number,
  subPeaks: SubPeak[],
  baseGammaPpm: number,
  basePoints = 650,
): number[] {
  const xs: number[] = [];
  const step = (maxPpm - minPpm) / Math.max(100, basePoints);
  for (let i = 0; i <= basePoints; i += 1) {
    xs.push(minPpm + i * step);
  }

  // Dense sampling around every sub-peak core and shoulders using each peak's own width
  const offsets = [
    -24, -14, -8, -5, -3.5, -2.2, -1.4, -0.9, -0.55, -0.3, -0.14, 0,
    0.14, 0.3, 0.55, 0.9, 1.4, 2.2, 3.5, 5, 8, 14, 24,
  ];
  for (const peak of subPeaks) {
    const g = peak.gammaPpm ?? baseGammaPpm;
    for (const m of offsets) {
      const x = peak.ppm + m * g;
      if (x >= minPpm && x <= maxPpm) xs.push(x);
    }
  }

  xs.sort((a, b) => a - b);

  // Deduplicate ultra-close points to keep SVG paths lean
  const eps = Math.max(1e-6, baseGammaPpm * 0.03);
  const dedup: number[] = [];
  for (const x of xs) {
    if (dedup.length === 0 || x - dedup[dedup.length - 1] >= eps) {
      dedup.push(x);
    }
  }
  return dedup;
}

/**
 * Simulates a Lorentzian NMR spectrum with:
 * - Adaptive per-peak sampling (preserves crisp 13C heights across 220 ppm)
 * - Per-signal effective line widths (broad OH/NH humps)
 * - Unresolved multiplet envelopes for `m` without explicit `js`
 * - Mild second-order AB roofing in 1H
 * - Optional NOE/T1 peak height attenuation in 13C{1H}
 * - Exact analytical cumulative integrals for 1H
 */
export function simulateNmrSpectrum(options: SimulateSpectrumOptions): SimulatedSpectrum {
  const { nucleus, signals, frequencyMHz } = options;
  const freq = Math.max(1, frequencyMHz);
  const lineWidthHz = Math.max(0.1, options.lineWidthHz);
  const applyC13Noe = options.applyC13Noe ?? true;
  const c13DeptMode: C13DeptMode = nucleus === '13C' ? (options.c13DeptMode ?? 'off') : 'off';
  const enableRoofing = options.enableRoofing ?? true;
  const range = getDefaultRange(nucleus, signals);
  const minPpm = options.minPpm ?? range.minPpm;
  const maxPpm = options.maxPpm ?? range.maxPpm;

  const baseGammaPpm = (lineWidthHz / freq) / 2;

  const subPeaks = signals.flatMap((s) => {
    let expanded = expandSignalToSubPeaks(s, freq, lineWidthHz);
    if (nucleus === '1H' && enableRoofing) {
      expanded = applyRoofingToSignal(expanded, s, signals, freq);
    }
    return expanded;
  });

  // Visual weights for Lorentzian curve (DEPT uses 1H polarization transfer; 13C{1H} uses optional NOE/T1)
  const factorById = new Map<string, number>();
  const deptSigns: Record<string, -1 | 0 | 1> | undefined = c13DeptMode !== 'off' ? {} : undefined;
  for (const s of signals) {
    if (nucleus === '13C' && c13DeptMode !== 'off') {
      const h = options.c13HCounts?.[s.id] ?? (s.label === 'CH₂' ? 2 : s.label === 'CH' ? 1 : s.label === 'CH₃' ? 3 : 0);
      let sign: -1 | 0 | 1 = 0;
      if (c13DeptMode === 'dept135') {
        sign = h === 2 ? -1 : (h === 1 || h === 3) ? 1 : 0;
      } else {
        sign = h === 1 ? 1 : 0;
      }
      if (deptSigns) deptSigns[s.id] = sign;
      factorById.set(s.id, sign);
    } else if (nucleus === '13C' && applyC13Noe) {
      const f = s.intensityFactor ?? options.c13IntensityFactors?.[s.id] ?? 1.0;
      factorById.set(s.id, Math.max(0.1, Math.min(1.5, f)));
    } else {
      factorById.set(s.id, 1.0);
    }
  }

  const totalAtoms = signals.reduce((sum, s) => sum + s.nbAtoms, 0);

  if (subPeaks.length === 0) {
    const emptyPoints: SpectrumPoint[] = [
      { x: minPpm, y: 0 },
      { x: maxPpm, y: 0 },
    ];
    return {
      nucleus,
      frequencyMHz: freq,
      lineWidthHz,
      minPpm,
      maxPpm,
      points: emptyPoints,
      subPeaks: [],
      integralCurve: [
        { x: maxPpm, y: 0 },
        { x: minPpm, y: 0 },
      ],
      integralSpans: [],
      totalAtoms: 0,
      c13DeptMode,
      deptSigns,
    };
  }

  const maxGamma = subPeaks.reduce((m, p) => Math.max(m, p.gammaPpm ?? baseGammaPpm), baseGammaPpm);
  const cutoff = maxGamma * 120;
  const sortedPeaks = [...subPeaks].sort((a, b) => a.ppm - b.ppm);
  const grid = buildAdaptivePpmGrid(minPpm, maxPpm, sortedPeaks, baseGammaPpm);

  const rawPoints: SpectrumPoint[] = [];
  let maxAbsY = 0;

  let startIdx = 0;
  for (const x of grid) {
    while (startIdx < sortedPeaks.length && sortedPeaks[startIdx].ppm < x - cutoff) {
      startIdx += 1;
    }
    let y = 0;
    for (let k = startIdx; k < sortedPeaks.length; k += 1) {
      const p = sortedPeaks[k];
      if (p.ppm > x + cutoff) break;
      const g = p.gammaPpm ?? baseGammaPpm;
      const dx = x - p.ppm;
      const visWeight = p.weight * (factorById.get(p.signalId) ?? 1);
      if (visWeight === 0) continue;
      // Area-normalized Lorentzian using each peak's own width so broad OH/NH peaks are naturally shorter
      y += visWeight * (g / (Math.PI * (dx * dx + g * g)));
    }
    const ay = Math.abs(y);
    if (ay > maxAbsY) maxAbsY = ay;
    rawPoints.push({ x, y });
  }

  const invMax = maxAbsY > 0 ? 1 / maxAbsY : 1;
  const points: SpectrumPoint[] = rawPoints.map((pt) => ({ x: pt.x, y: pt.y * invMax }));

  // Build exact analytical stepwise integral curve descending from maxPpm to minPpm (using true nbAtoms weight)
  const descGrid = [...grid].reverse();
  const invTotal = totalAtoms > 0 ? 1 / totalAtoms : 1;
  const integralCurve: IntegralPoint[] = [];
  if (nucleus === '1H' && totalAtoms > 0) {
    for (const x of descGrid) {
      let sum = 0;
      for (const p of sortedPeaks) {
        const g = p.gammaPpm ?? baseGammaPpm;
        // ∫_{x}^{+∞} L(t; p, γ) dt = 0.5 - atan((x - p)/γ)/π
        sum += p.weight * (0.5 - Math.atan((x - p.ppm) / g) / Math.PI);
      }
      integralCurve.push({ x, y: Math.max(0, Math.min(1, sum * invTotal)) });
    }
  }

  // Per-signal integral spans sorted high-to-low ppm
  const descSignals = [...signals].sort((a, b) => b.delta - a.delta);
  let cum = 0;
  const integralSpans: IntegralSpan[] = descSignals.map((s) => {
    const sPeaks = subPeaks.filter((p) => p.signalId === s.id);
    const hi = sPeaks.length ? Math.max(...sPeaks.map((p) => p.ppm)) : s.delta;
    const lo = sPeaks.length ? Math.min(...sPeaks.map((p) => p.ppm)) : s.delta;
    const pad = Math.max(baseGammaPpm * 6, nucleus === '1H' ? 0.08 : 0.6);
    const yStart = cum * invTotal;
    cum += s.nbAtoms;
    const yEnd = cum * invTotal;
    return {
      signalId: s.id,
      delta: s.delta,
      nbAtoms: s.nbAtoms,
      fromPpm: hi + pad,
      toPpm: lo - pad,
      yStart,
      yEnd,
    };
  });

  return {
    nucleus,
    frequencyMHz: freq,
    lineWidthHz,
    minPpm,
    maxPpm,
    points,
    subPeaks,
    integralCurve,
    integralSpans,
    totalAtoms,
    c13DeptMode,
    deptSigns,
  };
}

/**
 * Formats NMR signals into ACS publication style:
 * - ¹H: `¹H NMR (400 MHz) δ 4.10 (q, J = 7.1 Hz, 2H), 2.04 (s, 3H), 1.16 (t, J = 7.1 Hz, 3H).`
 * - ¹³C: `¹³C NMR (100 MHz) δ 170.7, 60.4, 20.9, 14.4.`
 */
export function formatAcsNmrText(
  signals: NmrSignal[],
  nucleus: NmrNucleus,
  frequencyMHz: number,
  solventLabel?: string,
  deptMode?: C13DeptMode,
  deptSigns?: Record<string, -1 | 0 | 1>,
): string {
  const activeDept = nucleus === '13C' && deptMode && deptMode !== 'off' ? deptMode : 'off';
  const sorted = [...signals]
    .filter((s) => activeDept === 'off' || (deptSigns?.[s.id] ?? 0) !== 0)
    .sort((a, b) => b.delta - a.delta);
  const paren = solventLabel
    ? `${Math.round(frequencyMHz)} MHz, ${solventLabel}`
    : `${Math.round(frequencyMHz)} MHz`;
  const header = nucleus === '1H'
    ? `¹H NMR (${paren}) δ `
    : activeDept === 'dept135'
      ? `DEPT-135 (${paren}) δ `
      : activeDept === 'dept90'
        ? `DEPT-90 (${paren}) δ `
        : `¹³C NMR (${paren}) δ `;

  if (sorted.length === 0) {
    return `${header}—.`;
  }

  if (nucleus === '13C') {
    const list = sorted.map((s) => {
      const ppm = s.delta.toFixed(1);
      if (activeDept === 'dept135') {
        const sign = deptSigns?.[s.id] ?? 1;
        return `${ppm} (${sign < 0 ? '−' : '+'})`;
      }
      return ppm;
    }).join(', ');
    return `${header}${list}.`;
  }

  const entries = sorted.map((s) => {
    const ppm = s.delta.toFixed(2);
    const parts: string[] = [s.multiplicity || 's'];
    const jValues = (s.js ?? [])
      .map((j) => j.coupling)
      .filter((v) => Number.isFinite(v) && v > 0)
      .sort((a, b) => b - a);
    if (jValues.length > 0) {
      parts.push(`J = ${jValues.map((v) => v.toFixed(1)).join(', ')} Hz`);
    }
    const count = Math.round(s.nbAtoms);
    parts.push(`${count > 0 ? count : 1}H`);
    return `${ppm} (${parts.join(', ')})`;
  });

  return `${header}${entries.join(', ')}.`;
}

function formatSignalAtomsList(signal: NmrSignal, elements?: string[]): string {
  if (!signal.heavyAtomIndices.length) return signal.label ?? '';
  return signal.heavyAtomIndices
    .map((idx) => `${elements?.[idx] ?? 'C'}${idx + 1}`)
    .join(', ');
}

function csvEscape(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Exports NMR signals as RFC-4180 CSV sorted from high to low ppm.
 */
export function formatNmrCsv(
  signals: NmrSignal[],
  nucleus: NmrNucleus,
  elements?: string[],
): string {
  const sorted = [...signals].sort((a, b) => b.delta - a.delta);
  if (nucleus === '13C') {
    const rows = ['delta_ppm,multiplicity,atoms,label'];
    for (const s of sorted) {
      rows.push([
        s.delta.toFixed(1),
        's',
        csvEscape(formatSignalAtomsList(s, elements)),
        csvEscape(s.label ?? ''),
      ].join(','));
    }
    return rows.join('\n');
  }

  const rows = ['delta_ppm,multiplicity,J_Hz,integral_H,atoms,label'];
  for (const s of sorted) {
    const jStr = (s.js ?? [])
      .map((j) => j.coupling.toFixed(1))
      .join('; ');
    rows.push([
      s.delta.toFixed(2),
      csvEscape(`${s.multiplicity || 's'}${s.exchangeable ? '*' : ''}`),
      csvEscape(jStr),
      String(Math.round(s.nbAtoms)),
      csvEscape(formatSignalAtomsList(s, elements)),
      csvEscape(s.label ?? ''),
    ].join(','));
  }
  return rows.join('\n');
}

function latexEscape(text: string): string {
  return text
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/([&%$#_{}])/g, '\\$1')
    .replace(/₂/g, '$_2$')
    .replace(/₃/g, '$_3$')
    .replace(/≡/g, '$\\equiv$');
}

/**
 * Exports NMR signals as a clean booktabs LaTeX table sorted high-to-low ppm.
 */
export function formatNmrLatexTable(
  signals: NmrSignal[],
  nucleus: NmrNucleus,
  frequencyMHz: number,
  title?: string,
  elements?: string[],
): string {
  const sorted = [...signals].sort((a, b) => b.delta - a.delta);
  const nucLabel = nucleus === '1H' ? '$^{1}$H' : '$^{13}$C';
  const total = sorted.reduce((sum, s) => sum + Math.round(s.nbAtoms), 0);
  const captionTitle = title ? ` for ${latexEscape(title)}` : '';

  if (nucleus === '13C') {
    const body = sorted.map((s) => {
      const atoms = latexEscape(formatSignalAtomsList(s, elements) || '---');
      const label = s.label ? ` (${latexEscape(s.label)})` : '';
      return `    ${s.delta.toFixed(1)} & s & ${atoms}${label} \\\\`;
    });
    return [
      '\\begin{table}[htbp]',
      '  \\centering',
      `  \\caption{${nucLabel} NMR (${Math.round(frequencyMHz)} MHz)${captionTitle}.}`,
      '  \\begin{tabular}{rcl}',
      '    \\toprule',
      '    $\\delta$ (ppm) & Mult. & Atoms \\\\',
      '    \\midrule',
      ...body,
      '    \\midrule',
      `    \\textbf{Total} & & ${total}C \\\\`,
      '    \\bottomrule',
      '  \\end{tabular}',
      '\\end{table}',
    ].join('\n');
  }

  const body = sorted.map((s) => {
    const mult = latexEscape(`${s.multiplicity || 's'}${s.exchangeable ? '*' : ''}`);
    const jStr = s.js && s.js.length > 0
      ? s.js.map((j) => j.coupling.toFixed(1)).join(', ')
      : '---';
    const intStr = `${Math.round(s.nbAtoms)}H`;
    const atoms = latexEscape(formatSignalAtomsList(s, elements) || '---');
    const label = s.label ? ` (${latexEscape(s.label)})` : '';
    return `    ${s.delta.toFixed(2)} & ${mult} & ${jStr} & ${intStr} & ${atoms}${label} \\\\`;
  });

  return [
    '\\begin{table}[htbp]',
    '  \\centering',
    `  \\caption{${nucLabel} NMR (${Math.round(frequencyMHz)} MHz)${captionTitle}.}`,
    '  \\begin{tabular}{rccrl}',
    '    \\toprule',
    '    $\\delta$ (ppm) & Mult. & $J$ (Hz) & Int. & Atoms \\\\',
    '    \\midrule',
    ...body,
    '    \\midrule',
    `    \\textbf{Total} & & & ${total}H & \\\\`,
    '    \\bottomrule',
    '  \\end{tabular}',
    '\\end{table}',
  ].join('\n');
}

