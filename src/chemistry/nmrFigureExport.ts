import type { NmrAtom, NmrDrawing, NmrNucleus, NmrSignal } from './nmrPredictor.ts';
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

const CPK_LIGHT: Record<string, string> = {
  O: '#b91c1c',
  N: '#1d4ed8',
  S: '#a16207',
  P: '#c2410c',
  F: '#0f766e',
  Cl: '#15803d',
  Br: '#7f1d1d',
  I: '#6d28d9',
  Si: '#57534e',
  B: '#9a3412',
};

const CPK_DARK: Record<string, string> = {
  O: '#f87171',
  N: '#60a5fa',
  S: '#facc15',
  P: '#fb923c',
  F: '#2dd4bf',
  Cl: '#4ade80',
  Br: '#f87171',
  I: '#c084fc',
  Si: '#d6d3d1',
  B: '#fdba74',
};

const SUB_DIGITS = ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉'];
const STANDARD_VALENCE: Record<string, number> = {
  O: 2,
  N: 3,
  S: 2,
  P: 3,
  Se: 2,
  B: 3,
  Si: 4,
  F: 1,
  Cl: 1,
  Br: 1,
  I: 1,
};

function toSubscript(n: number): string {
  return String(n).split('').map((ch) => SUB_DIGITS[Number(ch)] ?? ch).join('');
}

/**
 * Formats a heteroatom label with ChemDraw-style implicit hydrogens and formal charge
 * (e.g., OH, HO, NH₂, H₂N, O⁻, NH₃⁺). Returns null for implicit carbon atoms.
 */
export function getHeteroatomLabel(atom: NmrAtom, drawing: NmrDrawing): string | null {
  if (atom.element === 'C') return null;
  if (atom.element === 'H') return 'H';
  const baseVal = STANDARD_VALENCE[atom.element];
  if (baseVal === undefined) return atom.element;

  let bondOrderSum = 0;
  let neighborCount = 0;
  let rightNeighbors = 0;
  const idMap = new Map(drawing.atoms.map((a) => [a.id, a]));
  for (const b of drawing.bonds) {
    if (b.kind === 'hbond') continue;
    let other: NmrAtom | undefined;
    if (b.a === atom.id) other = idMap.get(b.b);
    else if (b.b === atom.id) other = idMap.get(b.a);
    else continue;
    neighborCount += 1;
    if (other && other.x > atom.x + 2) rightNeighbors += 1;
    if (b.kind === 'double') bondOrderSum += 2;
    else if (b.kind === 'triple') bondOrderSum += 3;
    else if (b.kind === 'aromatic') bondOrderSum += 1.5;
    else bondOrderSum += 1;
  }

  const charge = atom.charge ?? 0;
  const effectiveVal = baseVal + charge;
  const hCount = Math.max(0, Math.round(effectiveVal - bondOrderSum));
  const hPart = hCount === 0 ? '' : hCount === 1 ? 'H' : `H${toSubscript(hCount)}`;
  const chargePart = charge === 0
    ? ''
    : charge > 0
      ? (charge === 1 ? '⁺' : `${charge}⁺`)
      : (charge === -1 ? '⁻' : `${Math.abs(charge)}⁻`);

  // Put hydrogens on the left (HO, H₂N) when all bonds extend to the right
  const prefixH = hCount > 0 && neighborCount > 0 && rightNeighbors === neighborCount;
  return prefixH ? `${hPart}${atom.element}${chargePart}` : `${atom.element}${hPart}${chargePart}`;
}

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

export interface BoxRect {
  x: number;
  y: number;
  w: number;
  h: number;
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

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function computeNiceTicks(minPpm: number, maxPpm: number, nucleus: NmrNucleus): { major: number[]; minor: number[] } {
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

function fmtTick(val: number, span: number): string {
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
function spreadLabelsSymmetrically(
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

export function computeMedianBondLength(drawing: NmrDrawing): number {
  const lens: number[] = [];
  const idMap = new Map(drawing.atoms.map((a) => [a.id, a]));
  for (const b of drawing.bonds) {
    if (b.kind === 'hbond') continue;
    const a1 = idMap.get(b.a);
    const a2 = idMap.get(b.b);
    if (!a1 || !a2) continue;
    const d = Math.hypot(a2.x - a1.x, a2.y - a1.y);
    if (d > 1e-3) lens.push(d);
  }
  if (!lens.length) return 40;
  lens.sort((a, b) => a - b);
  return lens[Math.floor(lens.length / 2)];
}

export function findBondRingCentroid2D(
  bond: NmrDrawing['bonds'][number],
  atoms: NmrDrawing['atoms'],
  bonds: NmrDrawing['bonds'],
): { x: number; y: number } | null {
  const adj = new Map<string, string[]>();
  for (const b of bonds) {
    if (b.id === bond.id || b.kind === 'hbond') continue;
    if (!adj.has(b.a)) adj.set(b.a, []);
    if (!adj.has(b.b)) adj.set(b.b, []);
    adj.get(b.a)!.push(b.b);
    adj.get(b.b)!.push(b.a);
  }
  const visited = new Set<string>([bond.a]);
  const queue: Array<{ node: string; path: string[] }> = [{ node: bond.a, path: [bond.a] }];
  while (queue.length) {
    const cur = queue.shift()!;
    if (cur.path.length > 8) continue;
    if (cur.node === bond.b && cur.path.length >= 3) {
      const ringSet = new Set(cur.path);
      const ringAtoms = atoms.filter((at) => ringSet.has(at.id));
      if (ringAtoms.length >= 3) {
        return ringAtoms.reduce(
          (c, at) => ({ x: c.x + at.x / ringAtoms.length, y: c.y + at.y / ringAtoms.length }),
          { x: 0, y: 0 },
        );
      }
    }
    for (const next of adj.get(cur.node) ?? []) {
      if (!visited.has(next) || (next === bond.b && cur.path.length >= 2)) {
        if (next !== bond.b) visited.add(next);
        queue.push({ node: next, path: [...cur.path, next] });
      }
    }
  }
  return null;
}

function renderMiniStructureSvg(
  drawing: NmrDrawing,
  box: BoxRect,
  strokeColor: string,
  bgColor: string,
  dark: boolean,
  bwOnly: boolean,
  atomAssignments?: Map<number, string[]>,
  assignColor?: string,
): string {
  if (!drawing.atoms.length) return '';
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const a of drawing.atoms) {
    if (a.x < minX) minX = a.x;
    if (a.x > maxX) maxX = a.x;
    if (a.y < minY) minY = a.y;
    if (a.y > maxY) maxY = a.y;
  }
  const w = Math.max(30, maxX - minX);
  const h = Math.max(30, maxY - minY);
  const pad = Math.max(14, Math.max(w, h) * 0.22);
  const innerW = box.w - 16;
  const innerH = box.h - 16;
  const scale = Math.min(innerW / (w + pad * 2), innerH / (h + pad * 2));
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const tx = (x: number) => box.x + box.w / 2 + (x - cx) * scale;
  const ty = (y: number) => box.y + box.h / 2 + (y - cy) * scale;
  const idMap = new Map(drawing.atoms.map((a) => [a.id, a]));
  const medianScaledLen = computeMedianBondLength(drawing) * scale;
  const sw = Math.max(0.85, Math.min(1.3, medianScaledLen * 0.052));
  const gap = Math.max(1.8, Math.min(3.4, medianScaledLen * 0.16));
  const cpk = dark ? CPK_DARK : CPK_LIGHT;

  const bondEls = drawing.bonds.map((b) => {
    if (b.kind === 'hbond') return '';
    const a1 = idMap.get(b.a);
    const a2 = idMap.get(b.b);
    if (!a1 || !a2) return '';
    const x1 = tx(a1.x);
    const y1 = ty(a1.y);
    const x2 = tx(a2.x);
    const y2 = ty(a2.y);
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.max(1e-3, Math.hypot(dx, dy));
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy * gap;
    const ny = ux * gap;
    if (b.kind === 'double') {
      const ringCenter = findBondRingCentroid2D(b, drawing.atoms, drawing.bonds);
      if (ringCenter) {
        const rx = tx(ringCenter.x);
        const ry = ty(ringCenter.y);
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;
        const sign = (rx - mx) * (-uy) + (ry - my) * ux >= 0 ? 1 : -1;
        const inset = len * 0.15;
        return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${strokeColor}" stroke-width="${sw.toFixed(2)}" stroke-linecap="round"/>`
          + `<line x1="${(x1 + nx * sign + ux * inset).toFixed(1)}" y1="${(y1 + ny * sign + uy * inset).toFixed(1)}" x2="${(x2 + nx * sign - ux * inset).toFixed(1)}" y2="${(y2 + ny * sign - uy * inset).toFixed(1)}" stroke="${strokeColor}" stroke-width="${(sw * 0.88).toFixed(2)}" stroke-linecap="round"/>`;
      }
      return `<line x1="${(x1 + nx * 0.5).toFixed(1)}" y1="${(y1 + ny * 0.5).toFixed(1)}" x2="${(x2 + nx * 0.5).toFixed(1)}" y2="${(y2 + ny * 0.5).toFixed(1)}" stroke="${strokeColor}" stroke-width="${(sw * 0.88).toFixed(2)}" stroke-linecap="round"/>`
        + `<line x1="${(x1 - nx * 0.5).toFixed(1)}" y1="${(y1 - ny * 0.5).toFixed(1)}" x2="${(x2 - nx * 0.5).toFixed(1)}" y2="${(y2 - ny * 0.5).toFixed(1)}" stroke="${strokeColor}" stroke-width="${(sw * 0.88).toFixed(2)}" stroke-linecap="round"/>`;
    }
    if (b.kind === 'triple') {
      const tnx = -uy * gap * 0.9;
      const tny = ux * gap * 0.9;
      return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${strokeColor}" stroke-width="${(sw * 0.85).toFixed(2)}" stroke-linecap="round"/>`
        + `<line x1="${(x1 + tnx).toFixed(1)}" y1="${(y1 + tny).toFixed(1)}" x2="${(x2 + tnx).toFixed(1)}" y2="${(y2 + tny).toFixed(1)}" stroke="${strokeColor}" stroke-width="${(sw * 0.8).toFixed(2)}" stroke-linecap="round"/>`
        + `<line x1="${(x1 - tnx).toFixed(1)}" y1="${(y1 - tny).toFixed(1)}" x2="${(x2 - tnx).toFixed(1)}" y2="${(y2 - tny).toFixed(1)}" stroke="${strokeColor}" stroke-width="${(sw * 0.8).toFixed(2)}" stroke-linecap="round"/>`;
    }
    if (b.kind === 'aromatic') {
      const ringCenter = findBondRingCentroid2D(b, drawing.atoms, drawing.bonds);
      if (ringCenter) {
        const rx = tx(ringCenter.x);
        const ry = ty(ringCenter.y);
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;
        const sign = (rx - mx) * (-uy) + (ry - my) * ux >= 0 ? 1 : -1;
        const inset = len * 0.16;
        return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${strokeColor}" stroke-width="${sw.toFixed(2)}" stroke-linecap="round"/>`
          + `<line x1="${(x1 + nx * sign + ux * inset).toFixed(1)}" y1="${(y1 + ny * sign + uy * inset).toFixed(1)}" x2="${(x2 + nx * sign - ux * inset).toFixed(1)}" y2="${(y2 + ny * sign - uy * inset).toFixed(1)}" stroke="${strokeColor}" stroke-width="${(sw * 0.8).toFixed(2)}" stroke-dasharray="2.4 2" stroke-linecap="round"/>`;
      }
      return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${strokeColor}" stroke-width="${sw.toFixed(2)}" stroke-dasharray="2.6 2" stroke-linecap="round"/>`;
    }
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${strokeColor}" stroke-width="${sw.toFixed(2)}" stroke-linecap="round"/>`;
  }).join('');

  const atomFs = Math.max(7.2, Math.min(9.5, medianScaledLen * 0.44));
  const atomEls = drawing.atoms.map((a) => {
    const label = getHeteroatomLabel(a, drawing);
    if (!label) return '';
    const x = tx(a.x);
    const y = ty(a.y);
    const fill = bwOnly ? strokeColor : (cpk[a.element] ?? strokeColor);
    const pillW = Math.max(atomFs * 1.15, label.length * atomFs * 0.56 + 3);
    const pillH = atomFs * 1.15;
    return `<rect x="${(x - pillW / 2).toFixed(1)}" y="${(y - pillH / 2).toFixed(1)}" width="${pillW.toFixed(1)}" height="${pillH.toFixed(1)}" rx="2.5" fill="${bgColor}"/>`
      + `<text x="${x.toFixed(1)}" y="${(y + atomFs * 0.34).toFixed(1)}" text-anchor="middle" font-size="${atomFs.toFixed(1)}" font-weight="700" fill="${fill}">${escapeXml(label)}</text>`;
  }).join('');

  // Optional signal assignment badges (a, b, c...) offset away from bonded neighbors
  let assignEls = '';
  if (atomAssignments && atomAssignments.size > 0) {
    const badgeColor = bwOnly ? strokeColor : (assignColor || (dark ? '#fb7185' : '#4f46e5'));
    const bondAdj = new Map<string, NmrAtom[]>();
    for (const b of drawing.bonds) {
      if (b.kind === 'hbond') continue;
      const a1 = idMap.get(b.a);
      const a2 = idMap.get(b.b);
      if (!a1 || !a2) continue;
      if (!bondAdj.has(a1.id)) bondAdj.set(a1.id, []);
      if (!bondAdj.has(a2.id)) bondAdj.set(a2.id, []);
      bondAdj.get(a1.id)!.push(a2);
      bondAdj.get(a2.id)!.push(a1);
    }
    const badgeFs = Math.max(6.4, Math.min(8.2, medianScaledLen * 0.36));
    const offsetDist = Math.max(7.5, Math.min(11.5, medianScaledLen * 0.42));
    assignEls = drawing.atoms.map((a, idx) => {
      const letters = atomAssignments.get(idx);
      if (!letters || letters.length === 0) return '';
      const text = letters.join(',');
      const ax = tx(a.x);
      const ay = ty(a.y);
      const neighbors = bondAdj.get(a.id) ?? [];
      let vx = 0;
      let vy = 0;
      for (const nb of neighbors) {
        const dx = tx(nb.x) - ax;
        const dy = ty(nb.y) - ay;
        const d = Math.hypot(dx, dy);
        if (d > 1e-3) {
          vx += dx / d;
          vy += dy / d;
        }
      }
      const vLen = Math.hypot(vx, vy);
      const ox = vLen > 0.1 ? (-vx / vLen) * offsetDist : 0;
      const oy = vLen > 0.1 ? (-vy / vLen) * offsetDist : -offsetDist;
      const bx = Math.max(box.x + 8, Math.min(box.x + box.w - 8, ax + ox));
      const by = Math.max(box.y + 8, Math.min(box.y + box.h - 6, ay + oy));
      const pw = Math.max(badgeFs * 1.15, text.length * badgeFs * 0.56 + 3.5);
      const ph = badgeFs * 1.18;
      return `<rect x="${(bx - pw / 2).toFixed(1)}" y="${(by - ph / 2).toFixed(1)}" width="${pw.toFixed(1)}" height="${ph.toFixed(1)}" rx="2.5" fill="${bgColor}" fill-opacity="0.92"/>`
        + `<text x="${bx.toFixed(1)}" y="${(by + badgeFs * 0.33).toFixed(1)}" text-anchor="middle" font-size="${badgeFs.toFixed(1)}" font-weight="700" font-style="italic" fill="${badgeColor}">${escapeXml(text)}</text>`;
    }).join('');
  }

  const borderHex = dark ? '#94a3b8' : '#0f172a';
  return `<g>`
    + `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="3" fill="${bgColor}" fill-opacity="0.94" stroke="${borderHex}" stroke-opacity="${dark ? '0.28' : '0.18'}" stroke-width="0.75"/>`
    + bondEls
    + atomEls
    + assignEls
    + `</g>`;
}

export interface BuildPublicationSvgInput {
  lang?: 'es' | 'en';
  config: NmrFigureConfig;
  nucleus: NmrNucleus;
  frequency: number;
  solventLabel: string;
  residualPpm: number;
  sourceLabel: string;
  signals: NmrSignal[];
  spectrum: SimulatedSpectrum;
  drawing: NmrDrawing;
  viewMin: number;
  viewMax: number;
  insetRange: { min: number; max: number } | null;
  acsText: string;
  stackPanels?: NmrStackPanel[];
  overlaySpectrum?: NmrOverlaySpectrum | null;
}

/**
 * Generates a crisp publication-grade SVG NMR figure faithfully matching
 * ACS (JACS/JOC B/W), MestReNova, Bruker TopSpin, Nature/RSC, Editorial,
 * and Slide Dark conventions, with strict XML 1.1 compliance.
 */
export function buildNmrPublicationSvg(input: BuildPublicationSvgInput): string {
  const {
    lang = 'es',
    config,
    nucleus,
    frequency,
    solventLabel,
    residualPpm,
    sourceLabel,
    signals,
    spectrum,
    drawing,
    viewMin,
    viewMax,
    insetRange,
    acsText,
    stackPanels,
    overlaySpectrum,
  } = input;

  const isStack = Boolean(stackPanels && stackPanels.length >= 2 && nucleus === '13C');
  const stackCount = isStack ? stackPanels!.length : 1;

  const dark = isDarkHex(config.backgroundColor);
  const bwOnly = config.preset === 'acs' && config.curveColor.toLowerCase() === '#000000';
  const classicTicks = config.preset === 'acs' || config.preset === 'mnova' || config.preset === 'topspin';
  const gridHex = dark ? '#94a3b8' : '#64748b';
  const gridOp = dark ? '0.18' : '0.22';
  const frameHex = dark ? '#cbd5e1' : (config.preset === 'acs' ? '#000000' : '#334155');
  const frameOp = config.preset === 'acs' ? '0.95' : '0.45';
  const axisColor = dark ? '#cbd5e1' : config.textColor;
  const fontStack = NMR_FONT_STACKS[config.font];

  const layout = getFigureLayout(config, acsText, stackCount);
  const { W, H, padL, padR, padT, plotW, plotH, acsLines } = layout;

  const viewSpan = Math.max(0.05, viewMax - viewMin);
  const xOfPpm = (ppm: number) => padL + ((viewMax - ppm) / viewSpan) * plotW;

  const deptMode = nucleus === '13C' ? (spectrum.c13DeptMode ?? 'off') : 'off';
  const isDept135 = !isStack && deptMode === 'dept135';
  const isIntVisible = !isStack && nucleus === '1H' && config.showIntegrals;
  const verticalLabels = config.peakLabelStyle === 'vertical';
  const assignColor = bwOnly ? config.textColor : (dark ? '#fb7185' : '#4f46e5');
  const assignments = config.showAssignments
    ? computeSignalAssignments(signals, isStack ? 'off' : deptMode, spectrum.deptSigns)
    : null;
  const topReserve = verticalLabels
    ? (isIntVisible ? 0.30 : 0.22)
    : (isIntVisible ? 0.26 : 0.16);
  const deptBaseY = padT + plotH * 0.50;
  const deptAmp = plotH * (verticalLabels ? 0.30 : 0.34);
  const yOf = (y: number) => (isDept135
    ? deptBaseY - y * deptAmp
    : padT + plotH * (1 - y * (1 - topReserve)));

  // Normalize visible points when zoomed
  const pad = viewSpan * 0.04;
  const rawVis = spectrum.points.filter((p) => p.x >= viewMin - pad && p.x <= viewMax + pad);
  const isZoomed = viewMin > spectrum.minPpm + 0.05 || viewMax < spectrum.maxPpm - 0.05;
  const localMax = isZoomed ? Math.max(0.02, ...rawVis.map((p) => Math.abs(p.y))) : 1;
  const visPts = rawVis.map((p) => ({ x: p.x, y: p.y / localMax }));
  const curvePath = visPts.length >= 2
    ? visPts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOfPpm(p.x).toFixed(2)},${yOf(p.y).toFixed(2)}`).join(' ')
    : '';
  const deptBaselineEl = isDept135
    ? `<line x1="${padL}" y1="${deptBaseY.toFixed(1)}" x2="${padL + plotW}" y2="${deptBaseY.toFixed(1)}" stroke="${axisColor}" stroke-opacity="0.28" stroke-width="0.75"/>`
    : '';

  const ticks = computeNiceTicks(viewMin, viewMax, nucleus);

  // Subtle dashed grid lines
  const gridEls = config.showGrid
    ? ticks.major.map((t) => {
        const x = xOfPpm(t).toFixed(1);
        return `<line x1="${x}" y1="${padT}" x2="${x}" y2="${padT + plotH}" stroke="${gridHex}" stroke-opacity="${gridOp}" stroke-width="0.65" stroke-dasharray="2.5 3"/>`;
      }).join('')
      + [0.25, 0.5, 0.75].map((f) => {
        const y = (padT + plotH * (1 - f * (1 - topReserve))).toFixed(1);
        return `<line x1="${padL}" y1="${y}" x2="${padL + plotW}" y2="${y}" stroke="${gridHex}" stroke-opacity="${gridOp}" stroke-width="0.6" stroke-dasharray="2.5 3"/>`;
      }).join('')
    : '';

  // Frame / axes
  const frameEl = config.showFrame
    ? `<rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="none" stroke="${frameHex}" stroke-opacity="${frameOp}" stroke-width="${config.preset === 'acs' ? '0.95' : '0.9'}"/>`
      + `<line x1="${padL}" y1="${padT + plotH}" x2="${padL + plotW}" y2="${padT + plotH}" stroke="${axisColor}" stroke-width="1.05"/>`
    : `<line x1="${padL}" y1="${padT + plotH}" x2="${padL + plotW}" y2="${padT + plotH}" stroke="${axisColor}" stroke-width="1.05"/>`;

  // Clean header: no duplicate nucleus/frequency/solvent on right; optional source tag off by default
  const headerEl = config.showHeader ? (() => {
    const titleStr = config.title.trim() || 'Radicraft';
    const subStr = config.subtitle.trim()
      || (deptMode === 'dept135'
        ? `DEPT-135 (${frequency} MHz, ${solventLabel})`
        : deptMode === 'dept90'
          ? `DEPT-90 (${frequency} MHz, ${solventLabel})`
          : `${nucleus === '1H' ? '¹H' : nucleus === '19F' ? '¹⁹F' : nucleus === '31P' ? '³¹P{¹H}' : '¹³C'} NMR (${frequency} MHz, ${solventLabel})`);
    const sourceRight = config.showSourceTag && sourceLabel
      ? `<text x="${W - padR}" y="22" text-anchor="end" font-size="8.8" fill="${config.mutedColor}">${escapeXml(sourceLabel)}</text>`
      : '';
    const deptLegend = !config.showDeptLegend
      ? ''
      : deptMode === 'dept135'
        ? `<text x="${W - padR}" y="36" text-anchor="end" font-size="8.6" font-weight="600" fill="${config.mutedColor}">CH, CH₃ ↑ · CH₂ ↓</text>`
        : deptMode === 'dept90'
          ? `<text x="${W - padR}" y="36" text-anchor="end" font-size="8.6" font-weight="600" fill="${config.mutedColor}">${lang === 'en' ? 'CH only' : 'Solo CH'}</text>`
          : '';
    return `<text x="${padL}" y="21" font-size="13.5" font-weight="700" fill="${config.textColor}">${escapeXml(titleStr)}</text>`
      + `<text x="${padL}" y="36" font-size="10" fill="${config.mutedColor}">${escapeXml(subStr)}</text>`
      + sourceRight
      + deptLegend;
  })() : '';

  // Residual solvent marker (always 2 decimals, e.g., CDCl₃ 77.16)
  const showSolvent = config.showSolvent && residualPpm > 0 && residualPpm >= viewMin && residualPpm <= viewMax;
  const solventEl = showSolvent ? (() => {
    const sx = xOfPpm(residualPpm).toFixed(1);
    const lbl = `${solventLabel} ${residualPpm.toFixed(2)}`;
    return `<line x1="${sx}" y1="${padT + 12}" x2="${sx}" y2="${padT + plotH}" stroke="${config.mutedColor}" stroke-width="0.8" stroke-dasharray="3 3" stroke-opacity="0.45"/>`
      + `<text x="${sx}" y="${padT + 9}" text-anchor="middle" font-size="7.8" font-weight="600" fill="${config.mutedColor}" fill-opacity="0.8">${escapeXml(lbl)}</text>`;
  })() : '';

  // Integral curve + grouped regional brackets OR individual labels with leader lines
  let intCurveEl = '';
  let intLabelsEl = '';
  if (isIntVisible && spectrum.integralCurve.length >= 2) {
    const intPts = spectrum.integralCurve.filter((p) => p.x >= viewMin - pad && p.x <= viewMax + pad);
    if (intPts.length >= 2) {
      const base = padT + plotH * (verticalLabels ? 0.28 : 0.22);
      const height = plotH * 0.14;
      const intPath = intPts
        .map((p, i) => `${i === 0 ? 'M' : 'L'}${xOfPpm(p.x).toFixed(2)},${(base - p.y * height).toFixed(2)}`)
        .join(' ');
      intCurveEl = `<path d="${intPath}" fill="none" stroke="${config.integralColor}" stroke-width="${Math.max(0.85, config.lineWidth * 0.85).toFixed(2)}" stroke-opacity="0.9"/>`;
    }

    const ordered = signals
      .filter((s) => s.delta >= viewMin && s.delta <= viewMax)
      .sort((a, b) => b.delta - a.delta);

    const axisY = padT + plotH;
    const bracketY = axisY + 28;
    const labelY = axisY + 46;

    if (config.integralStyle === 'grouped' && ordered.length > 0) {
      const mergeGap = Math.max(0.28, viewSpan * 0.032);
      const groups: NmrSignal[][] = [[ordered[0]]];
      for (let i = 1; i < ordered.length; i += 1) {
        const prev = groups[groups.length - 1];
        const prevMin = prev[prev.length - 1].delta;
        if (prevMin - ordered[i].delta <= mergeGap) {
          prev.push(ordered[i]);
        } else {
          groups.push([ordered[i]]);
        }
      }
      const centers = groups.map((g) => (xOfPpm(g[0].delta) + xOfPpm(g[g.length - 1].delta)) / 2);
      const drawXs = spreadLabelsSymmetrically(centers, 28, padL + 12, padL + plotW - 12);

      intLabelsEl = groups.map((g, idx) => {
        const total = g.reduce((sum, s) => sum + s.nbAtoms, 0);
        const rawL = xOfPpm(g[0].delta);
        const rawR = xOfPpm(g[g.length - 1].delta);
        const midX = centers[idx];
        const drawX = drawXs[idx];
        const halfMin = 6.5;
        const bxL = Math.max(padL, rawR - rawL < halfMin * 2 ? midX - halfMin : rawL - 3);
        const bxR = Math.min(padL + plotW, rawR - rawL < halfMin * 2 ? midX + halfMin : rawR + 3);
        const txt = classicTicks ? total.toFixed(2) : `${Math.round(total)}H`;
        const leader = Math.abs(drawX - midX) > 2.0
          ? `<path d="M${midX.toFixed(1)},${bracketY.toFixed(1)} L${midX.toFixed(1)},${(bracketY + 4).toFixed(1)} L${drawX.toFixed(1)},${(labelY - 10).toFixed(1)}" fill="none" stroke="${config.integralColor}" stroke-width="0.65" stroke-opacity="0.78"/>`
          : `<line x1="${midX.toFixed(1)}" y1="${bracketY.toFixed(1)}" x2="${midX.toFixed(1)}" y2="${(labelY - 9.5).toFixed(1)}" stroke="${config.integralColor}" stroke-width="0.65" stroke-opacity="0.78"/>`;
        return `<path d="M${bxL.toFixed(1)},${(bracketY - 3).toFixed(1)} L${bxL.toFixed(1)},${bracketY.toFixed(1)} L${bxR.toFixed(1)},${bracketY.toFixed(1)} L${bxR.toFixed(1)},${(bracketY - 3).toFixed(1)}" fill="none" stroke="${config.integralColor}" stroke-width="0.8" stroke-opacity="0.85"/>`
          + leader
          + `<text x="${drawX.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" font-size="${classicTicks ? '8.0' : '8.5'}" font-weight="700" fill="${config.integralColor}">${txt}</text>`;
      }).join('');
    } else if (ordered.length > 0) {
      const anchors = ordered.map((s) => xOfPpm(s.delta));
      const drawXs = spreadLabelsSymmetrically(anchors, 25, padL + 12, padL + plotW - 12);
      intLabelsEl = ordered.map((s, idx) => {
        const px = anchors[idx];
        const drawX = drawXs[idx];
        const txt = classicTicks ? s.nbAtoms.toFixed(2) : `${Math.round(s.nbAtoms)}H`;
        const tickTop = bracketY - 3.5;
        const leader = Math.abs(drawX - px) > 1.5
          ? `<path d="M${px.toFixed(1)},${tickTop.toFixed(1)} L${px.toFixed(1)},${(bracketY + 2).toFixed(1)} L${drawX.toFixed(1)},${(labelY - 10).toFixed(1)}" fill="none" stroke="${config.integralColor}" stroke-width="0.65" stroke-opacity="0.78"/>`
          : `<line x1="${px.toFixed(1)}" y1="${tickTop.toFixed(1)}" x2="${px.toFixed(1)}" y2="${(labelY - 9.5).toFixed(1)}" stroke="${config.integralColor}" stroke-width="0.65" stroke-opacity="0.78"/>`;
        return leader
          + `<line x1="${(drawX - 8).toFixed(1)}" y1="${(labelY - 9).toFixed(1)}" x2="${(drawX + 8).toFixed(1)}" y2="${(labelY - 9).toFixed(1)}" stroke="${config.integralColor}" stroke-width="0.65" stroke-opacity="0.65"/>`
          + `<text x="${drawX.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" font-size="${classicTicks ? '7.8' : '8.4'}" font-weight="700" fill="${config.integralColor}">${txt}</text>`;
      }).join('');
    }
  }

  // Optional stacked plot tracks for ¹³C{¹H} + DEPT-135 (+ DEPT-90)
  let stackBodyEl = '';
  const stackClipDefs: string[] = [];
  if (isStack) {
    const gapH = 10;
    const trackH = (plotH - gapH * (stackCount - 1)) / stackCount;
    stackBodyEl = stackPanels!.map((panel, pIdx) => {
      const ty0 = padT + pIdx * (trackH + gapH);
      const isP135 = panel.deptMode === 'dept135';
      const pBaseY = isP135 ? ty0 + trackH * 0.52 : ty0 + trackH - 4;
      const pAmp = isP135 ? trackH * 0.40 : trackH * 0.78;
      const pPts = panel.spectrum.points.filter((p) => p.x >= viewMin - pad && p.x <= viewMax + pad);
      const pMax = isZoomed ? Math.max(0.02, ...pPts.map((p) => Math.abs(p.y))) : 1;
      const pPath = pPts.length >= 2
        ? pPts.map((p, k) => `${k === 0 ? 'M' : 'L'}${xOfPpm(p.x).toFixed(2)},${(pBaseY - (p.y / pMax) * pAmp).toFixed(2)}`).join(' ')
        : '';
      const clipId = `nmr-stack-clip-${pIdx}`;
      stackClipDefs.push(`<clipPath id="${clipId}"><rect x="${padL}" y="${ty0.toFixed(1)}" width="${plotW}" height="${trackH.toFixed(1)}"/></clipPath>`);
      const divider = pIdx > 0
        ? `<line x1="${padL}" y1="${(ty0 - gapH / 2).toFixed(1)}" x2="${padL + plotW}" y2="${(ty0 - gapH / 2).toFixed(1)}" stroke="${gridHex}" stroke-opacity="0.22" stroke-width="0.7" stroke-dasharray="3 3"/>`
        : '';
      const baseLine = `<line x1="${padL}" y1="${pBaseY.toFixed(1)}" x2="${padL + plotW}" y2="${pBaseY.toFixed(1)}" stroke="${axisColor}" stroke-opacity="${isP135 ? '0.32' : '0.22'}" stroke-width="0.7"/>`;
      const trackBadge = `<text x="${padL + 8}" y="${(ty0 + 13).toFixed(1)}" font-size="8.8" font-weight="700" fill="${config.mutedColor}">${escapeXml(panel.label)}</text>`;
      return divider
        + baseLine
        + `<g clip-path="url(#${clipId})">${pPath ? `<path d="${pPath}" fill="none" stroke="${config.curveColor}" stroke-width="${Math.max(0.85, config.lineWidth * 0.94).toFixed(2)}" stroke-linejoin="round"/>` : ''}</g>`
        + trackBadge;
    }).join('');
  }

  // Experimental JCAMP-DX overlay curve (clipped inside plot area)
  let overlayEl = '';
  let overlayLegendEl = '';
  if (!isStack && overlaySpectrum && overlaySpectrum.points.length >= 2) {
    const oPts = overlaySpectrum.points.filter((p) => p.x >= viewMin - pad && p.x <= viewMax + pad);
    if (oPts.length >= 2) {
      const oMax = isZoomed ? Math.max(0.02, ...oPts.map((p) => Math.abs(p.y))) : Math.max(0.02, ...overlaySpectrum.points.map((p) => Math.abs(p.y)));
      const oColor = overlaySpectrum.color || (dark ? '#38bdf8' : '#0284c7');
      const oOffset = Math.max(0, Math.min(0.55, overlaySpectrum.offset ?? 0));
      const oPath = oPts.map((p, k) => {
        const yNorm = p.y / oMax;
        const py = isDept135
          ? deptBaseY - yNorm * deptAmp - oOffset * (plotH * 0.45)
          : padT + plotH * (1 - (yNorm * (1 - topReserve) * 0.92 + oOffset * 0.72));
        return `${k === 0 ? 'M' : 'L'}${xOfPpm(p.x).toFixed(2)},${py.toFixed(2)}`;
      }).join(' ');
      overlayEl = `<path d="${oPath}" fill="none" stroke="${oColor}" stroke-opacity="0.78" stroke-width="${Math.max(0.85, config.lineWidth * 0.9).toFixed(2)}" stroke-linejoin="round"/>`;
      const lgX = padL + 10;
      const lgY = padT + 14;
      overlayLegendEl = `<g>`
        + `<line x1="${lgX}" y1="${lgY - 3}" x2="${lgX + 14}" y2="${lgY - 3}" stroke="${config.curveColor}" stroke-width="1.4"/>`
        + `<text x="${lgX + 18}" y="${lgY}" font-size="8.0" font-weight="600" fill="${config.mutedColor}">Pred.</text>`
        + `<line x1="${lgX + 46}" y1="${lgY - 3}" x2="${lgX + 60}" y2="${lgY - 3}" stroke="${oColor}" stroke-opacity="0.85" stroke-width="1.4"/>`
        + `<text x="${lgX + 64}" y="${lgY}" font-size="8.0" font-weight="600" fill="${oColor}">${escapeXml(`Exp: ${overlaySpectrum.label.slice(0, 28)}`)}</text>`
        + `</g>`;
    }
  }

  // Peak picking labels: vertical rotated with leader ticks OR clean horizontal (DEPT-aware + 2-decimal disambiguation + optional assignment letters)
  let peakLabelsEl = '';
  if (!isStack && config.showPeakLabels) {
    const ordered = signals
      .filter((s) => s.delta >= viewMin && s.delta <= viewMax)
      .filter((s) => (deptMode === 'off' ? true : (spectrum.deptSigns?.[s.id] ?? 0) !== 0))
      .sort((a, b) => b.delta - a.delta);
    const labelMap = formatPeakLabelMap(ordered, nucleus);
    const lblColor = config.peakLabelColor || config.textColor;
    const peakWindow = nucleus === '1H' ? Math.max(0.08, viewSpan * 0.012) : Math.max(0.25, viewSpan * 0.003);
    if (verticalLabels) {
      const posOrdered = ordered.filter((s) => !(isDept135 && (spectrum.deptSigns?.[s.id] ?? 1) < 0));
      const negOrdered = ordered.filter((s) => isDept135 && (spectrum.deptSigns?.[s.id] ?? 1) < 0);
      const posXs = spreadLabelsSymmetrically(posOrdered.map((s) => xOfPpm(s.delta)), 11, padL + 6, padL + plotW - 4);
      const negXs = spreadLabelsSymmetrically(negOrdered.map((s) => xOfPpm(s.delta)), 11, padL + 6, padL + plotW - 4);
      const posEls = posOrdered.map((s, idx) => {
        const px = xOfPpm(s.delta);
        const drawX = posXs[idx];
        const peakY = visPts.reduce((m, p) => (
          Math.abs(p.x - s.delta) <= peakWindow && p.y > m ? p.y : m
        ), 0);
        const topY = yOf(peakY);
        const tickBottom = Math.min(isDept135 ? deptBaseY - 6 : padT + plotH - 18, topY - 4);
        const tickTop = Math.max(padT + 34, tickBottom - 13);
        const textY = tickTop - 3;
        const letter = assignments?.bySignalId.get(s.id);
        const leader = Math.abs(drawX - px) > 1.2
          ? `<path d="M${px.toFixed(1)},${tickBottom.toFixed(1)} L${px.toFixed(1)},${(tickBottom - 5).toFixed(1)} L${drawX.toFixed(1)},${tickTop.toFixed(1)}" fill="none" stroke="${lblColor}" stroke-width="0.6" stroke-opacity="0.78"/>`
          : `<line x1="${px.toFixed(1)}" y1="${tickBottom.toFixed(1)}" x2="${px.toFixed(1)}" y2="${tickTop.toFixed(1)}" stroke="${lblColor}" stroke-width="0.6" stroke-opacity="0.78"/>`;
        const lblText = labelMap.get(s.id) ?? s.delta.toFixed(1);
        const assignTag = letter
          ? `<text x="${(drawX + 0.4).toFixed(1)}" y="${(textY - lblText.length * 4.9 - 5).toFixed(1)}" text-anchor="middle" font-size="7.8" font-weight="700" font-style="italic" fill="${assignColor}">${escapeXml(letter)}</text>`
          : '';
        return leader
          + `<text x="${(drawX + 2.8).toFixed(1)}" y="${textY.toFixed(1)}" font-size="8.4" font-weight="600" fill="${lblColor}" transform="rotate(-90 ${(drawX + 2.8).toFixed(1)} ${textY.toFixed(1)})">${lblText}</text>`
          + assignTag;
      });
      const negEls = negOrdered.map((s, idx) => {
        const px = xOfPpm(s.delta);
        const drawX = negXs[idx];
        const peakNeg = visPts.reduce((m, p) => (
          Math.abs(p.x - s.delta) <= peakWindow && p.y < m ? p.y : m
        ), 0);
        const tipY = yOf(peakNeg);
        const tickTop = Math.max(deptBaseY + 6, tipY + 4);
        const tickBot = Math.min(padT + plotH - 36, tickTop + 12);
        const textY = tickBot + 3;
        const letter = assignments?.bySignalId.get(s.id);
        const leader = Math.abs(drawX - px) > 1.2
          ? `<path d="M${px.toFixed(1)},${tickTop.toFixed(1)} L${px.toFixed(1)},${(tickTop + 5).toFixed(1)} L${drawX.toFixed(1)},${tickBot.toFixed(1)}" fill="none" stroke="${lblColor}" stroke-width="0.6" stroke-opacity="0.78"/>`
          : `<line x1="${px.toFixed(1)}" y1="${tickTop.toFixed(1)}" x2="${px.toFixed(1)}" y2="${tickBot.toFixed(1)}" stroke="${lblColor}" stroke-width="0.6" stroke-opacity="0.78"/>`;
        const lblText = labelMap.get(s.id) ?? s.delta.toFixed(1);
        const assignTag = letter
          ? `<text x="${(drawX + 0.4).toFixed(1)}" y="${(textY + lblText.length * 4.9 + 9).toFixed(1)}" text-anchor="middle" font-size="7.8" font-weight="700" font-style="italic" fill="${assignColor}">${escapeXml(letter)}</text>`
          : '';
        return leader
          + `<text x="${(drawX + 2.8).toFixed(1)}" y="${textY.toFixed(1)}" text-anchor="end" font-size="8.4" font-weight="600" fill="${lblColor}" transform="rotate(-90 ${(drawX + 2.8).toFixed(1)} ${textY.toFixed(1)})">${lblText}</text>`
          + assignTag;
      });
      peakLabelsEl = [...posEls, ...negEls].join('');
    } else {
      const hFont = 9.0;
      const posInputs: HorizontalPeakLabelInput[] = [];
      const negInputs: HorizontalPeakLabelInput[] = [];
      for (const s of ordered) {
        const anchorX = xOfPpm(s.delta);
        const isNeg = isDept135 && (spectrum.deptSigns?.[s.id] ?? 1) < 0;
        const baseTxt = labelMap.get(s.id) ?? s.delta.toFixed(nucleus === '1H' ? 2 : 1);
        const letter = assignments?.bySignalId.get(s.id);
        const displayTxt = letter ? `${letter} ${baseTxt}` : baseTxt;
        if (isNeg) {
          const peakNeg = visPts.reduce((m, p) => (
            Math.abs(p.x - s.delta) <= peakWindow && p.y < m ? p.y : m
          ), 0);
          negInputs.push({
            id: s.id,
            anchorX,
            tipY: yOf(peakNeg),
            text: displayTxt,
          });
        } else {
          const peakY = visPts.reduce((m, p) => (
            Math.abs(p.x - s.delta) <= peakWindow && p.y > m ? p.y : m
          ), 0);
          posInputs.push({
            id: s.id,
            anchorX,
            tipY: yOf(peakY),
            text: displayTxt,
          });
        }
      }
      const posPlaced = layoutHorizontalPeakLabels({
        items: posInputs,
        direction: 'up',
        fontSize: hFont,
        leftBound: padL + 4,
        rightBound: padL + plotW - 4,
        minY: padT + 11,
        maxY: isDept135 ? deptBaseY - 7 : padT + plotH - 14,
      });
      const negPlaced = layoutHorizontalPeakLabels({
        items: negInputs,
        direction: 'down',
        fontSize: hFont,
        leftBound: padL + 4,
        rightBound: padL + plotW - 4,
        minY: deptBaseY + 13,
        maxY: padT + plotH - 6,
      });
      const fmtTextContent = (id: string, raw: string) => {
        const letter = assignments?.bySignalId.get(id);
        if (!letter) return escapeXml(raw);
        const rest = raw.slice(letter.length + 1);
        return `<tspan font-style="italic" font-weight="700" fill="${assignColor}">${escapeXml(letter)}</tspan> ${escapeXml(rest)}`;
      };
      const renderPos = posPlaced.map((pl) => {
        const leader = pl.needsLeader
          ? `<path d="M${pl.anchorX.toFixed(1)},${Math.max(pl.y + 2.5, pl.tipY - 3).toFixed(1)} L${pl.x.toFixed(1)},${(pl.y + 2.2).toFixed(1)}" fill="none" stroke="${lblColor}" stroke-width="0.58" stroke-opacity="0.62"/>`
          : '';
        return leader
          + `<text x="${pl.x.toFixed(1)}" y="${pl.y.toFixed(1)}" text-anchor="middle" font-size="${hFont.toFixed(1)}" font-weight="600" fill="${lblColor}">${fmtTextContent(pl.id, pl.text)}</text>`;
      });
      const renderNeg = negPlaced.map((pl) => {
        const textTop = pl.y - hFont * 0.82;
        const leader = pl.needsLeader
          ? `<path d="M${pl.anchorX.toFixed(1)},${Math.min(textTop - 1.5, pl.tipY + 3).toFixed(1)} L${pl.x.toFixed(1)},${(textTop - 1.2).toFixed(1)}" fill="none" stroke="${lblColor}" stroke-width="0.58" stroke-opacity="0.62"/>`
          : '';
        return leader
          + `<text x="${pl.x.toFixed(1)}" y="${pl.y.toFixed(1)}" text-anchor="middle" font-size="${hFont.toFixed(1)}" font-weight="600" fill="${lblColor}">${fmtTextContent(pl.id, pl.text)}</text>`;
      });
      peakLabelsEl = [...renderPos, ...renderNeg].join('');
    }
  }

  // Draggable zoomed expansion insets (supports multiple simultaneously!)
  const activeInsets = getActiveInsets(config, insetRange, isZoomed);
  const insetRects: BoxRect[] = [];
  const insetClipDefs: string[] = [];
  const insetEl = activeInsets.map((inset, idx) => {
    const iMin = Math.min(inset.min, inset.max);
    const iMax = Math.max(inset.min, inset.max);
    const iSpan = Math.max(0.05, iMax - iMin);
    const iPts = spectrum.points.filter((p) => p.x >= iMin && p.x <= iMax);
    if (iPts.length < 2) return '';
    const box = resolveSingleInsetBox(inset, layout, idx);
    insetRects.push(box);
    const iMaxY = Math.max(0.02, ...iPts.map((p) => Math.abs(p.y)));
    const il = box.x + 12;
    const ir = box.x + box.w - 12;
    const it = box.y + 20;
    const ib = box.y + box.h - 21;
    const iw = ir - il;
    const ih = ib - it;
    const iMidY = it + ih / 2;
    const iBaseY = isDept135 ? iMidY : ib;
    const clipId = `nmr-inset-clip-${idx}`;
    insetClipDefs.push(`<clipPath id="${clipId}"><rect x="${il}" y="${it}" width="${iw}" height="${ih}"/></clipPath>`);
    const mx = (ppm: number) => il + ((iMax - ppm) / iSpan) * iw;
    const my = (y: number) => (isDept135
      ? iMidY - (y / iMaxY) * (ih * 0.44)
      : ib - (y / iMaxY) * ih * 0.92);
    const iPath = iPts.map((p, k) => `${k === 0 ? 'M' : 'L'}${mx(p.x).toFixed(2)},${my(p.y).toFixed(2)}`).join(' ');
    const iTicks = computeNiceTicks(iMin, iMax, nucleus).major.filter((_, k, arr) => arr.length <= 5 || k % 2 === 0);
    const sx1 = Math.max(padL, Math.min(padL + plotW, xOfPpm(iMax)));
    const sx2 = Math.max(padL, Math.min(padL + plotW, xOfPpm(iMin)));
    const bandHex = dark ? '#93c5fd' : config.curveColor;
    const connX1 = box.x + box.w * 0.25;
    const connX2 = box.x + box.w * 0.75;
    const connY = box.y + box.h;
    const bandTop = padT + plotH - 22;
    return `<rect x="${sx1.toFixed(1)}" y="${bandTop.toFixed(1)}" width="${Math.max(4, sx2 - sx1).toFixed(1)}" height="22" fill="${bandHex}" fill-opacity="0.08" stroke="${config.mutedColor}" stroke-width="0.7" stroke-dasharray="2 2"/>`
      + (connY < bandTop - 10
        ? `<line x1="${sx1.toFixed(1)}" y1="${bandTop.toFixed(1)}" x2="${connX1.toFixed(1)}" y2="${connY.toFixed(1)}" stroke="${config.mutedColor}" stroke-opacity="0.28" stroke-width="0.65" stroke-dasharray="3 3"/>`
          + `<line x1="${sx2.toFixed(1)}" y1="${bandTop.toFixed(1)}" x2="${connX2.toFixed(1)}" y2="${connY.toFixed(1)}" stroke="${config.mutedColor}" stroke-opacity="0.28" stroke-width="0.65" stroke-dasharray="3 3"/>`
        : '')
      + `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="3" fill="${config.backgroundColor}" fill-opacity="0.96" stroke="${frameHex}" stroke-opacity="${dark ? '0.45' : '0.6'}" stroke-width="0.85"/>`
      + `<text x="${box.x + 10}" y="${box.y + 13}" font-size="8.2" font-weight="700" fill="${config.mutedColor}">${escapeXml(`${iMax.toFixed(nucleus === '1H' ? 2 : 1)}–${iMin.toFixed(nucleus === '1H' ? 2 : 1)} ppm`)}</text>`
      + `<line x1="${il}" y1="${iBaseY.toFixed(1)}" x2="${ir}" y2="${iBaseY.toFixed(1)}" stroke="${axisColor}" stroke-opacity="${isDept135 ? '0.45' : '1'}" stroke-width="0.8"/>`
      + `<g clip-path="url(#${clipId})"><path d="${iPath}" fill="none" stroke="${config.curveColor}" stroke-width="${Math.max(0.88, config.lineWidth * 0.92).toFixed(2)}" stroke-linejoin="round"/></g>`
      + iTicks.map((t) => (
        `<line x1="${mx(t).toFixed(1)}" y1="${ib}" x2="${mx(t).toFixed(1)}" y2="${ib + 3.5}" stroke="${axisColor}" stroke-width="0.75"/>`
        + `<text x="${mx(t).toFixed(1)}" y="${ib + 12}" text-anchor="middle" font-size="7.8" fill="${config.mutedColor}">${escapeXml(fmtTick(t, iSpan))}</text>`
      )).join('');
  }).join('');

  // Draggable 2D chemical structure box (auto-avoids peaks and all active zoom insets)
  const structEl = config.showStructure && drawing.atoms.length > 0
    ? renderMiniStructureSvg(
        drawing,
        resolveStructureBox(config, spectrum, viewMin, viewMax, layout, insetRects),
        config.textColor,
        config.backgroundColor,
        dark,
        bwOnly,
        assignments?.byAtomIndex,
        assignColor,
      )
    : '';

  // Axis ticks
  const minorTickEls = ticks.minor.map((t) => (
    `<line x1="${xOfPpm(t).toFixed(1)}" y1="${padT + plotH}" x2="${xOfPpm(t).toFixed(1)}" y2="${padT + plotH + 3.5}" stroke="${config.mutedColor}" stroke-width="0.7"/>`
  )).join('');
  const majorTickEls = ticks.major.map((t) => {
    const x = xOfPpm(t).toFixed(1);
    return `<line x1="${x}" y1="${padT + plotH}" x2="${x}" y2="${padT + plotH + 6.5}" stroke="${axisColor}" stroke-width="0.95"/>`
      + `<text x="${x}" y="${padT + plotH + 19}" text-anchor="middle" font-size="9.8" fill="${config.textColor}">${escapeXml(fmtTick(t, viewSpan))}</text>`;
  }).join('');

  const axisTitleY = padT + plotH + (isIntVisible ? 63 : 37);
  const footerLineY = padT + plotH + layout.axisH + 2;
  const footerEl = config.showAcsFooter && acsLines.length > 0
    ? `<line x1="${padL}" y1="${footerLineY}" x2="${padL + plotW}" y2="${footerLineY}" stroke="${gridHex}" stroke-opacity="0.3" stroke-width="0.8"/>`
      + acsLines.map((ln, i) => (
        `<text x="${padL}" y="${(footerLineY + 15 + i * 13).toFixed(1)}" font-size="8.4" font-family="${escapeXml(NMR_FONT_STACKS.mono)}" fill="${config.mutedColor}">${escapeXml(ln)}</text>`
      )).join('')
    : '';

  const defsEl = `<defs><clipPath id="nmr-plot-clip"><rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}"/></clipPath>${insetClipDefs.join('')}${stackClipDefs.join('')}</defs>`;

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${escapeXml(fontStack)}">`,
    defsEl,
    `<rect width="${W}" height="${H}" fill="${config.backgroundColor}"/>`,
    gridEls,
    solventEl,
    isStack
      ? stackBodyEl
      : `${deptBaselineEl}<g clip-path="url(#nmr-plot-clip)">${intCurveEl}${overlayEl}${curvePath ? `<path d="${curvePath}" fill="none" stroke="${config.curveColor}" stroke-width="${config.lineWidth.toFixed(2)}" stroke-linejoin="round"/>` : ''}</g>${overlayLegendEl}`,
    peakLabelsEl,
    isStack ? '' : insetEl,
    structEl,
    frameEl,
    minorTickEls,
    majorTickEls,
    intLabelsEl,
    headerEl,
    `<text x="${padL + plotW / 2}" y="${axisTitleY}" text-anchor="middle" font-size="10.5" font-weight="700" fill="${config.textColor}">δ (ppm)</text>`,
    footerEl,
    `</svg>`,
  ].join('\n');
}
