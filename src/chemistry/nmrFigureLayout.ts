import type { NmrNucleus, NmrSignal } from './nmrPredictor.ts';
import type { SimulatedSpectrum } from './nmrSimulator.ts';

export type NmrExportPresetId = 'acs' | 'mnova' | 'topspin' | 'rsc' | 'serif' | 'dark';
export type NmrExportFont = 'sans' | 'serif' | 'mono';
export type NmrPeakLabelStyle = 'vertical' | 'horizontal';
export type NmrIntegralStyle = 'grouped' | 'individual';
export type NmrStackMode = 'single' | 'c13-dept135' | 'c13-dept135-90';

export interface NmrStackPanel {
  label: string;
  deptMode: 'off' | 'dept135' | 'dept90';
  spectrum: SimulatedSpectrum;
}

export interface NmrOverlaySpectrum {
  label: string;
  points: Array<{ x: number; y: number }>;
  color?: string;
  offset?: number;
}

export interface BoxPos {
  x: number;
  y: number;
}

export interface NmrExportInset {
  id: string;
  min: number;
  max: number;
  pos: BoxPos | null;
  scale: number;
}

export interface NmrFigureConfig {
  preset: NmrExportPresetId;
  title: string;
  subtitle: string;
  font: NmrExportFont;
  curveColor: string;
  integralColor: string;
  peakLabelColor: string;
  backgroundColor: string;
  textColor: string;
  mutedColor: string;
  lineWidth: number;
  peakLabelStyle: NmrPeakLabelStyle;
  integralStyle: NmrIntegralStyle;
  showHeader: boolean;
  showSourceTag: boolean;
  showDeptLegend: boolean;
  showFrame: boolean;
  showGrid: boolean;
  showPeakLabels: boolean;
  showIntegrals: boolean;
  showSolvent: boolean;
  showStructure: boolean;
  structureScale: number;
  structurePos: BoxPos | null;
  showAcsFooter: boolean;
  showAssignments: boolean;
  showInset: boolean;
  insetPos: BoxPos | null;
  insets: NmrExportInset[];
  pngScale: 2 | 3 | 4 | 6;
}

export interface NmrExportPreset {
  id: NmrExportPresetId;
  labelEs: string;
  labelEn: string;
  descEs: string;
  descEn: string;
  font: NmrExportFont;
  curveColor: string;
  integralColor: string;
  peakLabelColor: string;
  backgroundColor: string;
  textColor: string;
  mutedColor: string;
  lineWidth: number;
  peakLabelStyle: NmrPeakLabelStyle;
  showFrame: boolean;
  showGrid: boolean;
}

export const NMR_EXPORT_PRESETS: NmrExportPreset[] = [
  {
    id: 'acs',
    labelEs: 'ACS (B/N)',
    labelEn: 'ACS (B/W)',
    descEs: 'Estilo clásico JACS / JOC en blanco y negro puro, marco fino cerrado y etiquetas verticales.',
    descEn: 'Classic JACS / JOC pure black-and-white style with thin closed frame and vertical peak picks.',
    font: 'sans',
    curveColor: '#000000',
    integralColor: '#262626',
    peakLabelColor: '#000000',
    backgroundColor: '#ffffff',
    textColor: '#000000',
    mutedColor: '#404040',
    lineWidth: 1.0,
    peakLabelStyle: 'vertical',
    showFrame: true,
    showGrid: false,
  },
  {
    id: 'mnova',
    labelEs: 'MestReNova',
    labelEn: 'MestReNova',
    descEs: 'Paleta clásica MNova: trazo burdeos, integrales verdes, picos verticales azul marino y rejilla suave.',
    descEn: 'Classic MNova palette: maroon trace, green integrals, navy vertical peak picks, and light grid.',
    font: 'sans',
    curveColor: '#8b0000',
    integralColor: '#007a33',
    peakLabelColor: '#000080',
    backgroundColor: '#ffffff',
    textColor: '#111111',
    mutedColor: '#555555',
    lineWidth: 1.05,
    peakLabelStyle: 'vertical',
    showFrame: false,
    showGrid: true,
  },
  {
    id: 'topspin',
    labelEs: 'TopSpin',
    labelEn: 'TopSpin',
    descEs: 'Inspirado en Bruker TopSpin: trazo azul marino, integrales verde oscuro y picos verticales granate.',
    descEn: 'Bruker TopSpin-inspired: navy trace, dark green integrals, and maroon vertical peak picks.',
    font: 'sans',
    curveColor: '#000080',
    integralColor: '#006400',
    peakLabelColor: '#800000',
    backgroundColor: '#ffffff',
    textColor: '#000000',
    mutedColor: '#4a4a4a',
    lineWidth: 0.95,
    peakLabelStyle: 'vertical',
    showFrame: false,
    showGrid: false,
  },
  {
    id: 'rsc',
    labelEs: 'Nature / RSC',
    labelEn: 'Nature / RSC',
    descEs: 'Estilo editorial moderno: eje inferior limpio, etiquetas horizontales y paleta sobria.',
    descEn: 'Modern journal style: open bottom axis, horizontal labels, and restrained palette.',
    font: 'sans',
    curveColor: '#1b365d',
    integralColor: '#9f1239',
    peakLabelColor: '#1e293b',
    backgroundColor: '#ffffff',
    textColor: '#0f172a',
    mutedColor: '#475569',
    lineWidth: 1.3,
    peakLabelStyle: 'horizontal',
    showFrame: false,
    showGrid: false,
  },
  {
    id: 'serif',
    labelEs: 'Editorial',
    labelEn: 'Editorial',
    descEs: 'Estética clásica de tesis o monografía con tipografía serif y papel marfil cálido.',
    descEn: 'Classic thesis/monograph aesthetic with serif typography and warm ivory canvas.',
    font: 'serif',
    curveColor: '#111827',
    integralColor: '#52525b',
    peakLabelColor: '#111827',
    backgroundColor: '#fffdf9',
    textColor: '#111827',
    mutedColor: '#52525b',
    lineWidth: 1.1,
    peakLabelStyle: 'horizontal',
    showFrame: true,
    showGrid: false,
  },
  {
    id: 'dark',
    labelEs: 'Diapositiva oscura',
    labelEn: 'Slide Dark',
    descEs: 'Alto contraste sobre fondo oscuro para presentaciones y pósters.',
    descEn: 'High-contrast dark canvas tailored for presentations and posters.',
    font: 'sans',
    curveColor: '#93c5fd',
    integralColor: '#fb7185',
    peakLabelColor: '#e2e8f0',
    backgroundColor: '#0f172a',
    textColor: '#f1f5f9',
    mutedColor: '#94a3b8',
    lineWidth: 1.35,
    peakLabelStyle: 'horizontal',
    showFrame: false,
    showGrid: true,
  },
];

export const NMR_FONT_STACKS: Record<NmrExportFont, string> = {
  sans: 'Arial, Helvetica, Inter, sans-serif',
  serif: "Georgia, 'Times New Roman', Times, serif",
  mono: "ui-monospace, SFMono-Regular, Consolas, 'Liberation Mono', monospace",
};

export const NMR_FIG_W = 920;
export const NMR_STRUCT_BASE_W = 168;
export const NMR_STRUCT_BASE_H = 104;
export const NMR_INSET_W = 248;
export const NMR_INSET_H = 104;

export interface FigureLayout {
  W: number;
  H: number;
  padL: number;
  padR: number;
  padT: number;
  plotW: number;
  plotH: number;
  axisH: number;
  footerH: number;
  acsLines: string[];
}

export interface BoxRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Wraps the ACS characterization string onto multiple full lines without truncating,
 * preferring clean breaks after "), " so individual peak assignments stay intact.
 */
export function wrapAcsText(text: string, maxChars = 158): string[] {
  const clean = text.trim();
  if (!clean) return [];
  const rawChunks = clean.split(/(?<=\),)\s+/);
  const tokens: string[] = [];
  for (const chunk of rawChunks) {
    if (chunk.length <= maxChars) {
      tokens.push(chunk);
    } else {
      tokens.push(...chunk.split(/\s+/));
    }
  }
  const lines: string[] = [];
  let current = '';
  for (const token of tokens) {
    if (!current) {
      current = token;
    } else if (current.length + 1 + token.length <= maxChars) {
      current += ` ${token}`;
    } else {
      lines.push(current);
      current = token;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function getFigureLayout(config: NmrFigureConfig, acsText = '', stackCount = 1): FigureLayout {
  const padL = 40;
  const padR = 28;
  const padT = config.showHeader ? 48 : 18;
  const plotW = NMR_FIG_W - padL - padR;
  const plotH = stackCount >= 3 ? 470 : stackCount === 2 ? 380 : 280;
  const axisH = config.showIntegrals && stackCount === 1 ? 70 : 44;
  const acsLines = config.showAcsFooter ? wrapAcsText(acsText) : [];
  const footerH = config.showAcsFooter && acsLines.length > 0
    ? Math.max(34, acsLines.length * 13 + 20)
    : 10;
  return {
    W: NMR_FIG_W,
    H: padT + plotH + axisH + footerH,
    padL,
    padR,
    padT,
    plotW,
    plotH,
    axisH,
    footerH,
    acsLines,
  };
}

export function getFigureHeight(config: NmrFigureConfig, acsText = '', stackCount = 1): number {
  return getFigureLayout(config, acsText, stackCount).H;
}

export function clampBoxPos(pos: BoxPos, w: number, h: number, layout: FigureLayout): BoxPos {
  const minX = layout.padL + 2;
  const maxX = Math.max(minX, layout.padL + layout.plotW - w - 2);
  const minY = layout.padT + 2;
  const maxY = Math.max(minY, layout.padT + layout.plotH - h - 2);
  return {
    x: Math.round(Math.max(minX, Math.min(maxX, pos.x))),
    y: Math.round(Math.max(minY, Math.min(maxY, pos.y))),
  };
}

export function resolveSingleInsetBox(
  inset: NmrExportInset,
  layout: FigureLayout,
  index = 0,
): BoxRect {
  const scale = Math.max(0.7, Math.min(1.4, inset.scale || 1));
  const w = Math.round(NMR_INSET_W * scale);
  const h = Math.round(NMR_INSET_H * scale);
  const fallback: BoxPos = {
    x: layout.padL + 12 + index * 24,
    y: layout.padT + 10 + index * 20,
  };
  const clamped = clampBoxPos(inset.pos ?? fallback, w, h, layout);
  return { x: clamped.x, y: clamped.y, w, h };
}

export function resolveInsetBox(config: NmrFigureConfig, layout: FigureLayout): BoxRect {
  const first = config.insets[0];
  if (first) return resolveSingleInsetBox(first, layout, 0);
  const fallback: BoxPos = { x: layout.padL + 12, y: layout.padT + 10 };
  const clamped = clampBoxPos(config.insetPos ?? fallback, NMR_INSET_W, NMR_INSET_H, layout);
  return { x: clamped.x, y: clamped.y, w: NMR_INSET_W, h: NMR_INSET_H };
}

/**
 * Returns the active insets to render (prefers config.insets, falls back to legacy insetRange).
 */
export function getActiveInsets(
  config: NmrFigureConfig,
  legacyInsetRange: { min: number; max: number } | null,
  isZoomed: boolean,
): NmrExportInset[] {
  if (isZoomed) return [];
  if (config.insets && config.insets.length > 0) {
    return config.insets.filter((it) => Number.isFinite(it.min) && Number.isFinite(it.max) && it.max - it.min >= 0.05);
  }
  if (config.showInset && legacyInsetRange) {
    return [{ id: 'legacy-inset', min: legacyInsetRange.min, max: legacyInsetRange.max, pos: config.insetPos, scale: 1 }];
  }
  return [];
}

/**
 * Suggests useful expansion regions (aromatic, aliphatic/hetero, or tightest cluster)
 * for 1-click zoom inset creation inside the export preview modal.
 */
export function suggestInsetRanges(
  signals: NmrSignal[],
  nucleus: NmrNucleus,
): Array<{ labelEs: string; labelEn: string; min: number; max: number }> {
  if (!signals.length) return [];
  const out: Array<{ labelEs: string; labelEn: string; min: number; max: number }> = [];
  if (nucleus === '1H') {
    const ar = signals.filter((s) => s.delta >= 6.0 && s.delta <= 8.8);
    if (ar.length >= 1) {
      const min = Math.max(0, Math.min(...ar.map((s) => s.delta)) - 0.22);
      const max = Math.max(...ar.map((s) => s.delta)) + 0.22;
      out.push({ labelEs: 'Aromáticos', labelEn: 'Aromatic', min: Number(min.toFixed(2)), max: Number(max.toFixed(2)) });
    }
    const mid = signals.filter((s) => s.delta >= 2.8 && s.delta < 5.6);
    if (mid.length >= 1) {
      const min = Math.max(0, Math.min(...mid.map((s) => s.delta)) - 0.22);
      const max = Math.max(...mid.map((s) => s.delta)) + 0.22;
      out.push({ labelEs: 'Región 3–5 ppm', labelEn: '3–5 ppm', min: Number(min.toFixed(2)), max: Number(max.toFixed(2)) });
    }
    const ali = signals.filter((s) => s.delta >= 0.4 && s.delta < 2.8);
    if (ali.length >= 1) {
      const min = Math.max(0, Math.min(...ali.map((s) => s.delta)) - 0.2);
      const max = Math.max(...ali.map((s) => s.delta)) + 0.2;
      out.push({ labelEs: 'Alifáticos', labelEn: 'Aliphatic', min: Number(min.toFixed(2)), max: Number(max.toFixed(2)) });
    }
  } else {
    const ar = signals.filter((s) => s.delta >= 110 && s.delta <= 165);
    if (ar.length >= 1) {
      const min = Math.min(...ar.map((s) => s.delta)) - 4;
      const max = Math.max(...ar.map((s) => s.delta)) + 4;
      out.push({ labelEs: 'Aromáticos', labelEn: 'Aromatic', min: Number(min.toFixed(1)), max: Number(max.toFixed(1)) });
    }
    const ali = signals.filter((s) => s.delta >= 0 && s.delta < 85);
    if (ali.length >= 1) {
      const min = Math.max(0, Math.min(...ali.map((s) => s.delta)) - 4);
      const max = Math.max(...ali.map((s) => s.delta)) + 4;
      out.push({ labelEs: 'Alifáticos', labelEn: 'Aliphatic', min: Number(min.toFixed(1)), max: Number(max.toFixed(1)) });
    }
  }
  return out;
}

/**
 * Computes the 2D structure box rect, automatically picking the quietest
 * corner (lowest peak density) without colliding with any active zoom inset.
 */
export function resolveStructureBox(
  config: NmrFigureConfig,
  spectrum: SimulatedSpectrum,
  viewMin: number,
  viewMax: number,
  layout: FigureLayout,
  insetRects: BoxRect[] | boolean,
): BoxRect {
  const scale = Math.max(0.65, Math.min(1.45, config.structureScale || 1));
  const w = Math.round(NMR_STRUCT_BASE_W * scale);
  const h = Math.round(NMR_STRUCT_BASE_H * scale);

  if (config.structurePos) {
    const c = clampBoxPos(config.structurePos, w, h, layout);
    return { x: c.x, y: c.y, w, h };
  }

  const obstacles: BoxRect[] = Array.isArray(insetRects)
    ? insetRects
    : insetRects
      ? [resolveInsetBox(config, layout)]
      : [];

  const candidates: BoxPos[] = [
    { x: layout.padL + layout.plotW - w - 12, y: layout.padT + 10 },
    { x: layout.padL + 12, y: layout.padT + 10 },
    { x: layout.padL + Math.round((layout.plotW - w) / 2), y: layout.padT + 10 },
    { x: layout.padL + 12, y: layout.padT + 124 },
  ];

  const viewSpan = Math.max(0.05, viewMax - viewMin);
  const xToPpm = (x: number) => viewMax - ((x - layout.padL) / layout.plotW) * viewSpan;
  const isOverlapping = (a: BoxRect, b: BoxRect) => !(
    a.x + a.w + 8 < b.x || b.x + b.w + 8 < a.x || a.y + a.h + 8 < b.y || b.y + b.h + 8 < a.y
  );

  let best = candidates[0];
  let bestScore = Infinity;
  for (const cand of candidates) {
    const rect: BoxRect = { ...clampBoxPos(cand, w, h, layout), w, h };
    if (obstacles.some((ob) => isOverlapping(rect, ob))) continue;
    const ppmHigh = xToPpm(rect.x);
    const ppmLow = xToPpm(rect.x + rect.w);
    let maxY = 0;
    let sumY = 0;
    let n = 0;
    for (const pt of spectrum.points) {
      if (pt.x >= ppmLow && pt.x <= ppmHigh) {
        const ay = Math.abs(pt.y);
        if (ay > maxY) maxY = ay;
        sumY += ay;
        n += 1;
      }
    }
    const meanY = n > 0 ? sumY / n : 0;
    const tieBias = cand === candidates[0] ? -0.02 : (cand === candidates[3] ? 0.1 : 0);
    const score = maxY * 0.75 + meanY * 0.25 + tieBias;
    if (score < bestScore) {
      bestScore = score;
      best = { x: rect.x, y: rect.y };
    }
  }
  return { x: best.x, y: best.y, w, h };
}

export function isDarkHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (!Number.isFinite(r + g + b)) return false;
  return (0.299 * r + 0.587 * g + 0.114 * b) < 128;
}

export function createDefaultFigureConfig(
  title: string,
  subtitle: string,
  hasInset: boolean,
  startMono: boolean,
  initialInsetRange?: { min: number; max: number } | null,
  showSolventDefault = true,
): NmrFigureConfig {
  const preset = NMR_EXPORT_PRESETS.find((p) => p.id === (startMono ? 'acs' : 'mnova'))!;
  const seededInsets: NmrExportInset[] = initialInsetRange
    ? [{ id: 'pinned-1', min: initialInsetRange.min, max: initialInsetRange.max, pos: null, scale: 1 }]
    : [];
  return {
    preset: preset.id,
    title: title || 'Radicraft',
    subtitle,
    font: preset.font,
    curveColor: preset.curveColor,
    integralColor: preset.integralColor,
    peakLabelColor: preset.peakLabelColor,
    backgroundColor: preset.backgroundColor,
    textColor: preset.textColor,
    mutedColor: preset.mutedColor,
    lineWidth: preset.lineWidth,
    peakLabelStyle: preset.peakLabelStyle,
    integralStyle: 'grouped',
    showHeader: true,
    showSourceTag: false,
    showDeptLegend: true,
    showFrame: preset.showFrame,
    showGrid: preset.showGrid,
    showPeakLabels: true,
    showIntegrals: true,
    showSolvent: showSolventDefault,
    showStructure: true,
    structureScale: 1,
    structurePos: null,
    showAcsFooter: true,
    showAssignments: false,
    showInset: hasInset,
    insetPos: null,
    insets: seededInsets,
    pngScale: 3,
  };
}

export function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function computeNiceTicks(minPpm: number, maxPpm: number, nucleus: NmrNucleus): { major: number[]; minor: number[] } {
  const span = Math.max(0.05, maxPpm - minPpm);
  const rawStep = span / 10;
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / mag;
  const nice = norm < 1.5 ? 1 : norm < 3.5 ? 2 : norm < 7.5 ? 5 : 10;
  const step = nice * mag;
  const minorStep = step / (nice === 2 ? 4 : 5);

  const major: number[] = [];
  for (let v = Math.ceil(minPpm / step) * step; v <= maxPpm + step * 0.001; v += step) {
    major.push(Number(v.toFixed(6)));
  }
  const minor: number[] = [];
  for (let v = Math.ceil(minPpm / minorStep) * minorStep; v <= maxPpm + minorStep * 0.001; v += minorStep) {
    if (major.every((maj) => Math.abs(maj - v) > minorStep * 0.25)) {
      minor.push(Number(v.toFixed(6)));
    }
  }
  if (nucleus === '13C' && step < 1) {
    return { major: major.map((v) => Number(v.toFixed(1))), minor: [] };
  }
  return { major, minor };
}

export function fmtTick(val: number, span: number): string {
  if (Math.abs(val) < 1e-6) return '0';
  if (span < 2) return val.toFixed(2);
  if (span < 10) return val.toFixed(1);
  return String(Math.round(val));
}

/**
 * Formats peak ppm labels, automatically switching colliding 13C signals
 * (same rounded 1-decimal value) to 2 decimals so distinct carbons remain clear.
 */
export function formatPeakLabelMap(signals: NmrSignal[], nucleus: NmrNucleus): Map<string, string> {
  const out = new Map<string, string>();
  if (nucleus === '1H') {
    for (const s of signals) out.set(s.id, s.delta.toFixed(2));
    return out;
  }
  const counts = new Map<string, number>();
  for (const s of signals) {
    const key = s.delta.toFixed(1);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  for (const s of signals) {
    const key = s.delta.toFixed(1);
    out.set(s.id, (counts.get(key) ?? 0) > 1 ? s.delta.toFixed(2) : key);
  }
  return out;
}

function assignmentLetter(index: number): string {
  const alpha = 'abcdefghijklmnopqrstuvwxyz';
  const base = alpha[index % 26];
  const primes = Math.floor(index / 26);
  return primes > 0 ? `${base}${"'".repeat(primes)}` : base;
}

/**
 * Assigns letters (a, b, c...) ordered high-to-low ppm across visible signals,
 * returning both per-signal labels and per-heavy-atom merged badges.
 */
export function computeSignalAssignments(
  signals: NmrSignal[],
  deptMode: 'off' | 'dept135' | 'dept90' = 'off',
  deptSigns?: Record<string, -1 | 0 | 1>,
): { bySignalId: Map<string, string>; byAtomIndex: Map<number, string[]> } {
  const visible = [...signals]
    .filter((s) => deptMode === 'off' || (deptSigns?.[s.id] ?? 0) !== 0)
    .sort((a, b) => b.delta - a.delta);
  const bySignalId = new Map<string, string>();
  const byAtomIndex = new Map<number, string[]>();
  visible.forEach((s, idx) => {
    const letter = assignmentLetter(idx);
    bySignalId.set(s.id, letter);
    for (const atomIdx of s.heavyAtomIndices) {
      if (!byAtomIndex.has(atomIdx)) byAtomIndex.set(atomIdx, []);
      byAtomIndex.get(atomIdx)!.push(letter);
    }
  });
  return { bySignalId, byAtomIndex };
}

/**
 * Symmetrically relaxes label x-positions so crowded groups fan both left and right
 * around their true anchors instead of drifting monotonically to one side.
 */
export function spreadLabelsSymmetrically(
  anchors: number[],
  minSpacing: number,
  leftBound: number,
  rightBound: number,
): number[] {
  const xs = [...anchors];
  if (xs.length <= 1) return xs.map((x) => Math.max(leftBound, Math.min(rightBound, x)));
  for (let iter = 0; iter < 24; iter += 1) {
    let moved = false;
    for (let i = 0; i < xs.length - 1; i += 1) {
      const gap = xs[i + 1] - xs[i];
      if (gap < minSpacing) {
        const push = (minSpacing - gap) * 0.5;
        xs[i] -= push;
        xs[i + 1] += push;
        moved = true;
      }
    }
    // Gentle spring toward original anchor so neighbors stay balanced
    for (let i = 0; i < xs.length; i += 1) {
      xs[i] = Math.max(leftBound, Math.min(rightBound, xs[i] + (anchors[i] - xs[i]) * 0.12));
    }
    if (!moved) break;
  }
  // Final hard enforce left-to-right then right-to-left clamp
  for (let i = 1; i < xs.length; i += 1) {
    if (xs[i] - xs[i - 1] < minSpacing) xs[i] = xs[i - 1] + minSpacing;
  }
  const over = xs[xs.length - 1] - rightBound;
  if (over > 0) {
    for (let i = 0; i < xs.length; i += 1) xs[i] = Math.max(leftBound, xs[i] - over);
  }
  for (let i = xs.length - 2; i >= 0; i -= 1) {
    if (xs[i + 1] - xs[i] < minSpacing) xs[i] = Math.max(leftBound, xs[i + 1] - minSpacing);
  }
  return xs;
}

export interface HorizontalPeakLabelInput {
  id: string;
  anchorX: number;
  tipY: number;
  text: string;
}

export interface HorizontalPeakLabelPlacement {
  id: string;
  anchorX: number;
  tipY: number;
  x: number;
  y: number;
  text: string;
  needsLeader: boolean;
}

/**
 * Places horizontal peak labels in 2D with zero bounding-box overlaps:
 * first tries stacking vertically away from the peak tip (up for positive peaks,
 * down for negative DEPT-135 peaks) without any row-wrap cap; if blocked by the
 * plot ceiling/floor, nudges horizontally to the nearest open slot.
 */
export function layoutHorizontalPeakLabels(opts: {
  items: HorizontalPeakLabelInput[];
  direction: 'up' | 'down';
  fontSize: number;
  lineHeight?: number;
  leftBound: number;
  rightBound: number;
  minY: number;
  maxY: number;
  tipOffset?: number;
  gapX?: number;
}): HorizontalPeakLabelPlacement[] {
  const {
    items,
    direction,
    fontSize,
    leftBound,
    rightBound,
    minY,
    maxY,
  } = opts;
  if (items.length === 0) return [];
  const lh = opts.lineHeight ?? Math.max(11.5, fontSize + 2.8);
  const tipOffset = opts.tipOffset ?? (direction === 'up' ? 8 : 13);
  const gapX = opts.gapX ?? 3;
  const dir = direction === 'up' ? -1 : 1;

  const placed: Array<{ x: number; y: number; hw: number }> = [];
  const overlaps = (cx: number, cy: number, hw: number): boolean => placed.some((r) => (
    Math.abs(cx - r.x) < hw + r.hw + gapX && Math.abs(cy - r.y) < lh
  ));

  const sorted = [...items].sort((a, b) => a.anchorX - b.anchorX);
  const out = new Map<string, HorizontalPeakLabelPlacement>();

  for (const item of sorted) {
    const hw = Math.max(13, item.text.length * fontSize * 0.33 + 3.5);
    const minX = Math.min(rightBound, leftBound + hw);
    const maxX = Math.max(minX, rightBound - hw);
    const baseX = Math.max(minX, Math.min(maxX, item.anchorX));
    const idealY = Math.max(minY, Math.min(maxY, item.tipY + dir * tipOffset));

    // Candidate vertical tiers moving away from the peak tip toward the boundary
    const yCandidates: number[] = [];
    for (let k = 0; k < 24; k += 1) {
      const cy = idealY + dir * k * lh;
      if (direction === 'up' && cy < minY) {
        if (yCandidates.length === 0 || yCandidates[yCandidates.length - 1] !== minY) yCandidates.push(minY);
        break;
      }
      if (direction === 'down' && cy > maxY) {
        if (yCandidates.length === 0 || yCandidates[yCandidates.length - 1] !== maxY) yCandidates.push(maxY);
        break;
      }
      yCandidates.push(cy);
    }

    let bestX = baseX;
    let bestY = idealY;
    let found = false;

    // 1. Try stacking cleanly directly above/below the peak tip first
    for (const cy of yCandidates) {
      if (!overlaps(baseX, cy, hw)) {
        bestX = baseX;
        bestY = cy;
        found = true;
        break;
      }
    }

    // 2. If the vertical column hits the ceiling/floor, search nearby horizontal offsets
    if (!found) {
      let bestScore = Infinity;
      const maxSpan = Math.max(220, rightBound - leftBound);
      const stepX = 8;
      // Include full range of tiers from idealY down/up to the boundary for dense clusters
      const searchYs = [...yCandidates];
      const extremeY = direction === 'up' ? minY : maxY;
      for (let k = 1; k < 24; k += 1) {
        const cy = extremeY - dir * k * lh;
        if (cy < minY || cy > maxY) break;
        if (!searchYs.some((v) => Math.abs(v - cy) < lh * 0.5)) searchYs.push(cy);
      }
      for (let dist = stepX; dist <= maxSpan; dist += stepX) {
        for (const sgn of [-1, 1]) {
          const cx = baseX + sgn * dist;
          if (cx < minX || cx > maxX) continue;
          for (const cy of searchYs) {
            if (!overlaps(cx, cy, hw)) {
              const score = Math.abs(cx - item.anchorX) * 0.9 + Math.abs(cy - idealY) * 0.65;
              if (score < bestScore) {
                bestScore = score;
                bestX = cx;
                bestY = cy;
                found = true;
              }
              break;
            }
          }
        }
        if (found && dist > bestScore * 1.15) break;
      }
    }

    // 3. Final safety fallback (virtually unreachable): force place at least-crowded tier edge
    if (!found) {
      bestY = direction === 'up' ? minY : maxY;
      const sameTier = placed.filter((r) => Math.abs(r.y - bestY) < lh);
      if (sameTier.length > 0) {
        const rightmost = Math.max(...sameTier.map((r) => r.x + r.hw));
        bestX = Math.min(maxX, rightmost + hw + gapX);
      }
    }

    placed.push({ x: bestX, y: bestY, hw });
    const needsLeader = Math.abs(bestX - item.anchorX) > 2.5 || Math.abs(bestY - idealY) > 5.5;
    out.set(item.id, {
      id: item.id,
      anchorX: item.anchorX,
      tipY: item.tipY,
      x: bestX,
      y: bestY,
      text: item.text,
      needsLeader,
    });
  }

  return items.map((it) => out.get(it.id)!);
}
