import { Suspense, lazy, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react';
import type { Nmr2dKind } from '../chemistry/nmr2d';

const Nmr2dView = lazy(() => import('./Nmr2dView').then((m) => ({ default: m.Nmr2dView })));
import {
  NMR_SOLVENT_LIST,
  NMR_SOLVENTS,
  buildC13HCounts,
  buildC13IntensityFactors,
  type NmrDrawing,
  type NmrEngine,
  type NmrNucleus,
  type NmrPrediction,
  type NmrSignal,
  type NmrSolvent,
  predictNmr,
} from '../chemistry/nmrPredictor';
import {
  formatAcsNmrText,
  formatNmrCsv,
  formatNmrLatexTable,
  getDefaultRange,
  simulateNmrSpectrum,
  type C13DeptMode,
} from '../chemistry/nmrSimulator';
import { NmrExportModal } from './NmrExportModal';
import {
  computeMedianBondLength,
  findBondRingCentroid2D,
  formatPeakLabelMap,
  getHeteroatomLabel,
  layoutHorizontalPeakLabels,
  type HorizontalPeakLabelInput,
} from '../chemistry/nmrFigureExport';

type Lang = 'es' | 'en';

interface Props {
  lang?: Lang;
  drawing: NmrDrawing;
  molfile: string;
  title: string;
  scopeLabel?: string;
  initialNucleus?: NmrNucleus;
  offlineMode?: boolean;
  onClose: () => void;
  onCopyAcs: (text: string) => void;
  onCopyText?: (text: string, label: string) => void;
  onDownloadSvg: (filename: string, svgText: string) => void;
  onDownloadFile?: (filename: string, content: string, mime: string) => void;
}

const FREQ_OPTIONS: Record<NmrNucleus, number[]> = {
  '1H': [300, 400, 500, 600],
  '13C': [75, 100, 125, 150],
};

const SVG_W = 860;
const SVG_H = 290;
const PAD_L = 44;
const PAD_R = 26;
const PAD_T = 38;
const PAD_B = 42;
const PLOT_W = SVG_W - PAD_L - PAD_R;
const PLOT_H = SVG_H - PAD_T - PAD_B;

const CPK_COLORS: Record<string, string> = {
  O: '#e14d43',
  N: '#3b66f5',
  S: '#c9a21b',
  P: '#e07a24',
  F: '#26a67a',
  Cl: '#249c56',
  Br: '#a53d2a',
  I: '#7c3aed',
  Si: '#8b7355',
  B: '#c27b66',
};

function bi(lang: Lang, es: string, en: string): string {
  return lang === 'en' ? en : es;
}

function computeTicks(minPpm: number, maxPpm: number, nucleus: NmrNucleus): { major: number[]; minor: number[] } {
  const span = Math.max(0.05, maxPpm - minPpm);
  const targetTicks = 9;
  const rawStep = span / targetTicks;
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / mag;
  const nice = norm < 1.5 ? 1 : norm < 3.5 ? 2 : norm < 7.5 ? 5 : 10;
  const step = nice * mag;
  const minorStep = step / (nice === 2 ? 4 : 5);

  const major: number[] = [];
  const start = Math.ceil(minPpm / step) * step;
  for (let v = start; v <= maxPpm + step * 0.001; v += step) {
    major.push(Number(v.toFixed(6)));
  }

  const minor: number[] = [];
  const mStart = Math.ceil(minPpm / minorStep) * minorStep;
  for (let v = mStart; v <= maxPpm + minorStep * 0.001; v += minorStep) {
    if (major.every((maj) => Math.abs(maj - v) > minorStep * 0.25)) {
      minor.push(Number(v.toFixed(6)));
    }
  }
  if (nucleus === '13C' && step < 1) {
    return { major: major.map((v) => Number(v.toFixed(1))), minor: [] };
  }
  return { major, minor };
}

function formatTickLabel(val: number, span: number): string {
  if (Math.abs(val) < 1e-6) return '0';
  if (span < 2) return val.toFixed(2);
  if (span < 10) return val.toFixed(1);
  return String(Math.round(val));
}

function formatAtomSummary(signal: NmrSignal, drawing: NmrDrawing): string {
  if (!signal.heavyAtomIndices.length) return signal.label ?? '—';
  const tags = signal.heavyAtomIndices.map((idx) => {
    const el = drawing.atoms[idx]?.element ?? 'C';
    return `${el}${idx + 1}`;
  });
  return tags.length > 4 ? `${tags.slice(0, 3).join(', ')} +${tags.length - 3}` : tags.join(', ');
}

export function NmrModal({
  lang = 'es',
  drawing,
  molfile,
  title,
  scopeLabel,
  initialNucleus = '1H',
  offlineMode = false,
  onClose,
  onCopyAcs,
  onCopyText,
  onDownloadSvg,
  onDownloadFile,
}: Props) {
  const [nucleus, setNucleus] = useState<NmrNucleus>(initialNucleus);
  const [frequency, setFrequency] = useState<number>(initialNucleus === '1H' ? 400 : 100);
  const [lineWidthHz, setLineWidthHz] = useState<number>(initialNucleus === '1H' ? 1.2 : 1.5);
  const [engine, setEngine] = useState<NmrEngine>('offline');
  const [solvent, setSolvent] = useState<NmrSolvent>('CDCl3');
  const [showIntegrals, setShowIntegrals] = useState<boolean>(true);
  const [showC13Noe, setShowC13Noe] = useState<boolean>(true);
  const [c13DeptMode, setC13DeptMode] = useState<C13DeptMode>('off');
  const [showExchangeable, setShowExchangeable] = useState<boolean>(false);
  const [firstOrderOnly, setFirstOrderOnly] = useState<boolean>(false);
  const [prediction, setPrediction] = useState<NmrPrediction | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [retryToken, setRetryToken] = useState<number>(0);

  // Zoom window (null => full default range) + optional pinned publication inset
  const [zoomRange, setZoomRange] = useState<{ min: number; max: number } | null>(null);
  const [insetRange, setInsetRange] = useState<{ min: number; max: number } | null>(null);
  const [insetPos, setInsetPos] = useState<{ x: number; y: number } | null>(null);
  const [insetScale, setInsetScale] = useState<number>(1);
  const [insetDrag, setInsetDrag] = useState<{
    mode: 'move' | 'resize';
    offsetX: number;
    offsetY: number;
    startX: number;
    startY: number;
    origScale: number;
    origW: number;
    origH: number;
  } | null>(null);
  const [monoStyle, setMonoStyle] = useState<boolean>(false);
  const [showExportPreview, setShowExportPreview] = useState<boolean>(false);
  const [view2dMode, setView2dMode] = useState<'1d' | Nmr2dKind>('1d');
  const [dragSel, setDragSel] = useState<{ startX: number; currentX: number } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  // Bidirectional highlight state
  const [hoveredSignalId, setHoveredSignalId] = useState<string | null>(null);
  const [hoveredAtomIdx, setHoveredAtomIdx] = useState<number | null>(null);
  const [hovered2dAtoms, setHovered2dAtoms] = useState<number[]>([]);
  const [copiedKey, setCopiedKey] = useState<'acs' | 'csv' | 'tex' | null>(null);

  const effectiveEngine: NmrEngine = offlineMode ? 'offline' : engine;

  useEffect(() => {
    if (offlineMode) setEngine('offline');
  }, [offlineMode]);

  // Switch default frequency/linewidth sensibly when nucleus changes
  const handleNucleusChange = (next: NmrNucleus) => {
    if (next === nucleus) return;
    setNucleus(next);
    setFrequency(next === '1H' ? 400 : 100);
    setLineWidthHz(next === '1H' ? 1.2 : 1.5);
    setC13DeptMode('off');
    setZoomRange(null);
    setInsetRange(null);
    setInsetPos(null);
    setInsetScale(1);
    setHoveredSignalId(null);
    setHoveredAtomIdx(null);
  };

  // Run prediction when inputs change
  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    setLoading(true);
    predictNmr({
      nucleus,
      molfile,
      drawing,
      preferredEngine: effectiveEngine,
      offlineMode,
      includeExchangeable: showExchangeable,
      firstOrderOnly,
      solvent,
      signal: controller.signal,
    })
      .then((res) => {
        if (!cancelled) {
          setPrediction(res);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [nucleus, molfile, drawing, effectiveEngine, offlineMode, showExchangeable, firstOrderOnly, solvent, retryToken]);

  const signals = prediction?.signals ?? [];

  const defaultRange = useMemo(() => getDefaultRange(nucleus, signals), [nucleus, signals]);
  const viewMin = zoomRange?.min ?? defaultRange.minPpm;
  const viewMax = zoomRange?.max ?? defaultRange.maxPpm;
  const viewSpan = Math.max(0.05, viewMax - viewMin);

  const c13IntensityFactors = useMemo(
    () => (nucleus === '13C' && showC13Noe && c13DeptMode === 'off' ? buildC13IntensityFactors(drawing, signals) : undefined),
    [nucleus, showC13Noe, c13DeptMode, drawing, signals],
  );

  const c13HCounts = useMemo(
    () => (nucleus === '13C' && c13DeptMode !== 'off' ? buildC13HCounts(drawing, signals) : undefined),
    [nucleus, c13DeptMode, drawing, signals],
  );

  const spectrum = useMemo(() => simulateNmrSpectrum({
    nucleus,
    signals,
    frequencyMHz: frequency,
    lineWidthHz,
    minPpm: defaultRange.minPpm,
    maxPpm: defaultRange.maxPpm,
    applyC13Noe: showC13Noe,
    c13IntensityFactors,
    c13DeptMode: nucleus === '13C' ? c13DeptMode : 'off',
    c13HCounts,
    enableRoofing: !firstOrderOnly,
  }), [nucleus, signals, frequency, lineWidthHz, defaultRange.minPpm, defaultRange.maxPpm, showC13Noe, c13IntensityFactors, c13DeptMode, c13HCounts, firstOrderOnly]);

  const solventMeta = NMR_SOLVENTS[solvent];
  const residualPpm = nucleus === '1H' ? solventMeta.residual1H : solventMeta.residual13C;
  const showResidualMarker = residualPpm > 0
    && !(nucleus === '13C' && c13DeptMode !== 'off')
    && residualPpm >= viewMin
    && residualPpm <= viewMax;

  const atomElements = useMemo(() => drawing.atoms.map((a) => a.element), [drawing.atoms]);
  const acsText = useMemo(
    () => formatAcsNmrText(
      signals,
      nucleus,
      frequency,
      solventMeta.acsLabel,
      nucleus === '13C' ? c13DeptMode : 'off',
      spectrum.deptSigns,
    ),
    [signals, nucleus, frequency, solventMeta.acsLabel, c13DeptMode, spectrum.deptSigns],
  );
  const csvText = useMemo(() => formatNmrCsv(signals, nucleus, atomElements), [signals, nucleus, atomElements]);
  const latexText = useMemo(
    () => formatNmrLatexTable(signals, nucleus, frequency, title, atomElements),
    [signals, nucleus, frequency, title, atomElements],
  );
  const totalIntegrated = Math.round(spectrum.totalAtoms);

  const isDept135 = nucleus === '13C' && c13DeptMode === 'dept135';
  const deptBaseY = PAD_T + PLOT_H * 0.50;

  // Coordinate mapping for inverted X-axis (high ppm left -> low ppm right)
  const xOfPpm = (ppm: number) => PAD_L + ((viewMax - ppm) / viewSpan) * PLOT_W;
  const ppmOfX = (x: number) => viewMax - ((x - PAD_L) / PLOT_W) * viewSpan;
  const yOfIntensity = (y: number) => {
    if (isDept135) {
      return deptBaseY - y * (PLOT_H * 0.36);
    }
    const topReserve = nucleus === '1H' && showIntegrals ? 0.24 : 0.08;
    return PAD_T + PLOT_H * (1 - y * (1 - topReserve));
  };

  // Visible slice of spectrum curve (with slight padding) normalized to visible max peak so zoom reveals weak peaks nicely
  const visiblePoints = useMemo(() => {
    const pad = viewSpan * 0.05;
    const pts = spectrum.points.filter((p) => p.x >= viewMin - pad && p.x <= viewMax + pad);
    if (pts.length === 0) return [];
    if (!zoomRange) return pts;
    const localMax = Math.max(0.02, ...pts.map((p) => Math.abs(p.y)));
    return pts.map((p) => ({ x: p.x, y: p.y / localMax }));
  }, [spectrum.points, viewMin, viewMax, viewSpan, zoomRange]);

  const curvePath = useMemo(() => {
    if (visiblePoints.length < 2) return '';
    return visiblePoints
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${xOfPpm(p.x).toFixed(2)},${yOfIntensity(p.y).toFixed(2)}`)
      .join(' ');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visiblePoints, viewMin, viewMax, nucleus, showIntegrals, c13DeptMode]);

  // Integral stepwise curve overlay (for 1H)
  const integralPath = useMemo(() => {
    if (nucleus !== '1H' || !showIntegrals || spectrum.integralCurve.length < 2) return '';
    const pad = viewSpan * 0.05;
    const pts = spectrum.integralCurve.filter((p) => p.x >= viewMin - pad && p.x <= viewMax + pad);
    if (pts.length < 2) return '';
    const base = PAD_T + PLOT_H * 0.22;
    const height = PLOT_H * 0.16;
    return pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${xOfPpm(p.x).toFixed(2)},${(base - p.y * height).toFixed(2)}`)
      .join(' ');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spectrum.integralCurve, nucleus, showIntegrals, viewMin, viewMax, viewSpan]);

  const ticks = useMemo(() => computeTicks(viewMin, viewMax, nucleus), [viewMin, viewMax, nucleus]);

  // Determine which signals are currently highlighted (either directly hovered or linked from hovered atom)
  const activeSignalIds = useMemo(() => {
    const ids = new Set<string>();
    if (hoveredSignalId) ids.add(hoveredSignalId);
    if (hoveredAtomIdx !== null) {
      for (const s of signals) {
        if (s.heavyAtomIndices.includes(hoveredAtomIdx)) ids.add(s.id);
      }
    }
    return ids;
  }, [hoveredSignalId, hoveredAtomIdx, signals]);

  const activeAtomIndices = useMemo(() => {
    const idxs = new Set<number>();
    if (hoveredAtomIdx !== null) idxs.add(hoveredAtomIdx);
    if (hoveredSignalId) {
      const sig = signals.find((s) => s.id === hoveredSignalId);
      sig?.heavyAtomIndices.forEach((i) => idxs.add(i));
    }
    for (const i of hovered2dAtoms) idxs.add(i);
    return idxs;
  }, [hoveredAtomIdx, hoveredSignalId, hovered2dAtoms, signals]);

  // Peak picking labels with 2D collision-free placement
  const peakLabels = useMemo(() => {
    const activeDept = nucleus === '13C' && c13DeptMode !== 'off';
    const visible = signals
      .filter((s) => s.delta >= viewMin && s.delta <= viewMax)
      .filter((s) => !activeDept || (spectrum.deptSigns?.[s.id] ?? 0) !== 0)
      .sort((a, b) => b.delta - a.delta);
    const sigById = new Map(visible.map((s) => [s.id, s]));
    const labelMap = formatPeakLabelMap(visible, nucleus);
    const win = nucleus === '1H' ? Math.max(0.12, viewSpan * 0.018) : Math.max(0.25, viewSpan * 0.004);
    const posInputs: HorizontalPeakLabelInput[] = [];
    const negInputs: HorizontalPeakLabelInput[] = [];
    for (const s of visible) {
      const anchorX = xOfPpm(s.delta);
      const isNeg = isDept135 && (spectrum.deptSigns?.[s.id] ?? 1) < 0;
      if (isNeg) {
        const localPeakY = visiblePoints.reduce((min, p) => (
          Math.abs(p.x - s.delta) <= win && p.y < min ? p.y : min
        ), 0);
        negInputs.push({
          id: s.id,
          anchorX,
          tipY: yOfIntensity(localPeakY),
          text: labelMap.get(s.id) ?? s.delta.toFixed(1),
        });
      } else {
        const localPeakY = visiblePoints.reduce((max, p) => (
          Math.abs(p.x - s.delta) <= win && p.y > max ? p.y : max
        ), 0);
        posInputs.push({
          id: s.id,
          anchorX,
          tipY: yOfIntensity(localPeakY),
          text: labelMap.get(s.id) ?? s.delta.toFixed(nucleus === '1H' ? 2 : 1),
        });
      }
    }
    const posPlaced = layoutHorizontalPeakLabels({
      items: posInputs,
      direction: 'up',
      fontSize: 10.5,
      lineHeight: 12,
      leftBound: PAD_L + 4,
      rightBound: SVG_W - PAD_R - 4,
      minY: 14,
      maxY: isDept135 ? deptBaseY - 7 : PAD_T + PLOT_H - 16,
    });
    const negPlaced = layoutHorizontalPeakLabels({
      items: negInputs,
      direction: 'down',
      fontSize: 10.5,
      lineHeight: 12,
      leftBound: PAD_L + 4,
      rightBound: SVG_W - PAD_R - 4,
      minY: deptBaseY + 13,
      maxY: PAD_T + PLOT_H - 6,
    });
    return [...posPlaced, ...negPlaced].map((pl) => ({
      signal: sigById.get(pl.id)!,
      x: pl.x,
      y: pl.y,
      text: pl.text,
      row: 0,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signals, visiblePoints, viewMin, viewMax, viewSpan, nucleus, showIntegrals, c13DeptMode, isDept135, spectrum.deptSigns]);

  // Anti-colliding 1H integral count labels beneath baseline
  const integralLabels = useMemo(() => {
    if (nucleus !== '1H' || !showIntegrals) return [];
    const ordered = signals
      .filter((s) => s.delta >= viewMin && s.delta <= viewMax)
      .sort((a, b) => b.delta - a.delta);
    const out: Array<{ id: string; x: number; text: string }> = [];
    let lastX = -999;
    for (const s of ordered) {
      const x = xOfPpm(s.delta);
      const drawX = x - lastX < 22 ? lastX + 22 : x;
      lastX = drawX;
      out.push({ id: s.id, x: Math.min(SVG_W - PAD_R - 6, drawX), text: `${Math.round(s.nbAtoms)}H` });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signals, nucleus, showIntegrals, viewMin, viewMax, viewSpan]);

  // Publication-style floating inset geometry when user pins a zoomed multiplet window
  const insetBox = useMemo(() => {
    if (!insetRange || zoomRange) return null;
    const { min: iMin, max: iMax } = insetRange;
    const iSpan = Math.max(0.05, iMax - iMin);
    const pts = spectrum.points.filter((p) => p.x >= iMin && p.x <= iMax);
    if (pts.length < 2) return null;
    const localMax = Math.max(0.02, ...pts.map((p) => Math.abs(p.y)));
    const bw = Math.round(248 * insetScale);
    const bh = Math.round(98 * insetScale);
    const minBx = PAD_L + 4;
    const maxBx = Math.max(minBx, SVG_W - PAD_R - bw - 4);
    const minBy = PAD_T + 4;
    const maxBy = Math.max(minBy, PAD_T + PLOT_H - bh - 4);
    const defaultBy = (nucleus === '1H' && showIntegrals)
      ? Math.round(PAD_T + PLOT_H * 0.30)
      : PAD_T + 6;
    const bx = Math.max(minBx, Math.min(maxBx, insetPos?.x ?? PAD_L + 14));
    const by = Math.max(minBy, Math.min(maxBy, insetPos?.y ?? defaultBy));
    const innerL = bx + 10;
    const innerR = bx + bw - 10;
    const innerT = by + 16;
    const innerB = by + bh - 20;
    const iw = innerR - innerL;
    const ih = innerB - innerT;
    const baseY = isDept135 ? (innerT + innerB) / 2 : innerB;
    const mapX = (ppm: number) => innerL + ((iMax - ppm) / iSpan) * iw;
    const mapY = (y: number) => isDept135
      ? baseY - (y / localMax) * ih * 0.44
      : innerB - (y / localMax) * ih * 0.92;
    const path = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${mapX(p.x).toFixed(2)},${mapY(p.y).toFixed(2)}`).join(' ');
    const iTicks = computeTicks(iMin, iMax, nucleus).major.filter((_, idx, arr) => arr.length <= 5 || idx % 2 === 0);
    return {
      bx, by, bw, bh, innerL, innerR, innerB, baseY,
      label: `${iMax.toFixed(nucleus === '1H' ? 2 : 1)}–${iMin.toFixed(nucleus === '1H' ? 2 : 1)} ppm`,
      path,
      ticks: iTicks.map((t) => ({ val: t, x: mapX(t), text: formatTickLabel(t, iSpan) })),
      srcX1: Math.max(PAD_L, Math.min(SVG_W - PAD_R, xOfPpm(iMax))),
      srcX2: Math.max(PAD_L, Math.min(SVG_W - PAD_R, xOfPpm(iMin))),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [insetRange, insetPos, insetScale, zoomRange, spectrum.points, nucleus, isDept135, viewMin, viewMax, viewSpan]);

  // Pointer & wheel zoom handlers
  const svgClientToLocal = (clientX: number, clientY: number): { x: number; y: number } => {
    const el = svgRef.current;
    if (!el) return { x: PAD_L, y: PAD_T };
    const rect = el.getBoundingClientRect();
    const scaleX = SVG_W / Math.max(1, rect.width);
    const scaleY = SVG_H / Math.max(1, rect.height);
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  };

  const svgClientToLocalX = (clientX: number): number => {
    const el = svgRef.current;
    if (!el) return PAD_L;
    const rect = el.getBoundingClientRect();
    const scaleX = SVG_W / Math.max(1, rect.width);
    return Math.max(PAD_L, Math.min(SVG_W - PAD_R, (clientX - rect.left) * scaleX));
  };

  const handleWheel = (e: ReactWheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const x = svgClientToLocalX(e.clientX);
    const pivotPpm = ppmOfX(x);
    const factor = e.deltaY > 0 ? 1.25 : 0.78;
    const minSpan = nucleus === '1H' ? 0.25 : 2.0;
    const maxSpan = (defaultRange.maxPpm - defaultRange.minPpm) * 1.15;
    const nextSpan = Math.max(minSpan, Math.min(maxSpan, viewSpan * factor));
    const ratio = (viewMax - pivotPpm) / viewSpan;
    let nextMax = pivotPpm + ratio * nextSpan;
    let nextMin = nextMax - nextSpan;
    if (nextSpan >= defaultRange.maxPpm - defaultRange.minPpm) {
      setZoomRange(null);
      return;
    }
    if (nextMin < defaultRange.minPpm - 1) {
      nextMin = defaultRange.minPpm - 1;
      nextMax = nextMin + nextSpan;
    }
    if (nextMax > defaultRange.maxPpm + 1) {
      nextMax = defaultRange.maxPpm + 1;
      nextMin = nextMax - nextSpan;
    }
    setZoomRange({ min: nextMin, max: nextMax });
  };

  const handlePointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    const x = svgClientToLocalX(e.clientX);
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragSel({ startX: x, currentX: x });
  };

  const handleInsetPointerDown = (e: ReactPointerEvent<SVGGElement>) => {
    if (e.button !== 0 || !insetBox) return;
    e.stopPropagation();
    const pt = svgClientToLocal(e.clientX, e.clientY);
    svgRef.current?.setPointerCapture(e.pointerId);
    setInsetDrag({
      mode: 'move',
      offsetX: pt.x - insetBox.bx,
      offsetY: pt.y - insetBox.by,
      startX: pt.x,
      startY: pt.y,
      origScale: insetScale,
      origW: insetBox.bw,
      origH: insetBox.bh,
    });
  };

  const handleInsetResizePointerDown = (e: ReactPointerEvent<SVGElement>) => {
    if (e.button !== 0 || !insetBox) return;
    e.stopPropagation();
    const pt = svgClientToLocal(e.clientX, e.clientY);
    svgRef.current?.setPointerCapture(e.pointerId);
    setInsetDrag({
      mode: 'resize',
      offsetX: 0,
      offsetY: 0,
      startX: pt.x,
      startY: pt.y,
      origScale: insetScale,
      origW: insetBox.bw,
      origH: insetBox.bh,
    });
  };

  const handlePointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (insetDrag && insetBox) {
      const pt = svgClientToLocal(e.clientX, e.clientY);
      if (insetDrag.mode === 'resize') {
        const dx = pt.x - insetDrag.startX;
        const dy = pt.y - insetDrag.startY;
        const baseDiag = Math.max(40, Math.hypot(insetDrag.origW, insetDrag.origH));
        const deltaDiag = (dx * insetDrag.origW + dy * insetDrag.origH) / baseDiag;
        const nextScale = Math.max(0.65, Math.min(1.6, insetDrag.origScale * ((baseDiag + deltaDiag) / baseDiag)));
        setInsetScale(Math.round(nextScale * 100) / 100);
        return;
      }
      const minBx = PAD_L + 4;
      const maxBx = Math.max(minBx, SVG_W - PAD_R - insetBox.bw - 4);
      const minBy = PAD_T + 4;
      const maxBy = Math.max(minBy, PAD_T + PLOT_H - insetBox.bh - 4);
      setInsetPos({
        x: Math.max(minBx, Math.min(maxBx, pt.x - insetDrag.offsetX)),
        y: Math.max(minBy, Math.min(maxBy, pt.y - insetDrag.offsetY)),
      });
      return;
    }
    const x = svgClientToLocalX(e.clientX);
    if (dragSel) {
      setDragSel({ ...dragSel, currentX: x });
      return;
    }
    // Nearest peak hover detection
    const ppm = ppmOfX(x);
    const threshold = viewSpan * 0.028;
    let best: NmrSignal | null = null;
    let bestDist = threshold;
    for (const s of signals) {
      const d = Math.abs(s.delta - ppm);
      if (d < bestDist) {
        bestDist = d;
        best = s;
      }
    }
    setHoveredSignalId(best?.id ?? null);
  };

  const handlePointerUp = () => {
    if (insetDrag) {
      setInsetDrag(null);
      return;
    }
    if (!dragSel) return;
    const x0 = Math.min(dragSel.startX, dragSel.currentX);
    const x1 = Math.max(dragSel.startX, dragSel.currentX);
    if (x1 - x0 >= 12) {
      const maxP = ppmOfX(x0);
      const minP = ppmOfX(x1);
      if (maxP - minP >= (nucleus === '1H' ? 0.12 : 1.0)) {
        setZoomRange({ min: minP, max: maxP });
      }
    }
    setDragSel(null);
  };

  // Close on Escape (ignored while export preview sub-modal is open)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !showExportPreview) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, showExportPreview]);

  const flashCopied = (key: 'acs' | 'csv' | 'tex') => {
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
  };

  const handleCopyAcs = () => {
    onCopyAcs(acsText);
    flashCopied('acs');
  };

  const handleCopyTable = (format: 'csv' | 'tex') => {
    const content = format === 'csv' ? csvText : latexText;
    const label = format === 'csv'
      ? bi(lang, 'Tabla CSV copiada al portapapeles', 'CSV table copied to clipboard')
      : bi(lang, 'Tabla LaTeX copiada al portapapeles', 'LaTeX table copied to clipboard');
    if (onCopyText) onCopyText(content, label);
    else void navigator.clipboard?.writeText(content);
    flashCopied(format);
  };

  const handleDownloadTable = (format: 'csv' | 'tex') => {
    const safeSlug = (title || 'radicraft').replace(/[^a-zA-Z0-9_-]/g, '_');
    const filename = `${safeSlug}_${nucleus}_NMR.${format}`;
    const content = format === 'csv' ? csvText : latexText;
    const mime = format === 'csv' ? 'text/csv;charset=utf-8' : 'application/x-tex;charset=utf-8';
    if (onDownloadFile) {
      onDownloadFile(filename, content, mime);
      return;
    }
    const url = URL.createObjectURL(new Blob([content], { type: mime }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // Mini 2D structure layout bounds
  const miniStruct = useMemo(() => {
    const atoms = drawing.atoms;
    if (!atoms.length) return null;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const a of atoms) {
      if (a.x < minX) minX = a.x;
      if (a.x > maxX) maxX = a.x;
      if (a.y < minY) minY = a.y;
      if (a.y > maxY) maxY = a.y;
    }
    const w = Math.max(40, maxX - minX);
    const h = Math.max(40, maxY - minY);
    const medianLen = computeMedianBondLength(drawing);
    const pad = Math.max(medianLen * 0.55, Math.max(w, h) * 0.12);
    const idToIdx = new Map(atoms.map((a, i) => [a.id, i]));
    return {
      viewBox: `${minX - pad} ${minY - pad} ${w + pad * 2} ${h + pad * 2}`,
      strokeW: Math.max(1.1, medianLen * 0.048),
      gap: Math.max(2.4, medianLen * 0.155),
      fontSize: Math.max(10, medianLen * 0.36),
      haloR: Math.max(9, medianLen * 0.32),
      idToIdx,
    };
  }, [drawing]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="dialog nmr-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head nmr-head">
          <div>
            <span className="eyebrow">
              {bi(lang, 'SIMULADOR DE RMN', 'NMR SIMULATOR')}
              {scopeLabel ? ` · ${scopeLabel.toUpperCase()}` : ''}
              {` · ${drawing.atoms.length} ${bi(lang, 'ÁTOMOS', 'ATOMS')}`}
            </span>
            <h2>{title || bi(lang, 'Espectro RMN', 'NMR Spectrum')}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label={bi(lang, 'Cerrar', 'Close')}>×</button>
        </div>

        {/* Control Toolbar (2 stable rows so Online/Offline never jumps) */}
        <div className="nmr-toolbar">
          <div className="nmr-toolbar-row">
            <div className="nmr-seg">
              <button
                type="button"
                className={view2dMode === '1d' && nucleus === '1H' ? 'active' : ''}
                onClick={() => { setView2dMode('1d'); handleNucleusChange('1H'); }}
              >
                {bi(lang, '¹H RMN', '¹H NMR')}
              </button>
              <button
                type="button"
                className={view2dMode === '1d' && nucleus === '13C' ? 'active' : ''}
                onClick={() => { setView2dMode('1d'); handleNucleusChange('13C'); }}
              >
                {bi(lang, '¹³C RMN', '¹³C NMR')}
              </button>
              <button
                type="button"
                className={view2dMode !== '1d' ? 'active' : ''}
                title={bi(
                  lang,
                  'Mapas 2D esquemáticos — COSY: ¹H–¹H vecinos; HSQC: ¹H–¹³C directo (¹J); HMBC: ¹H–¹³C larga distancia (²J/³J)',
                  'Schematic 2D maps — COSY: neighbor ¹H–¹H; HSQC: direct ¹H–¹³C (¹J); HMBC: long-range ¹H–¹³C (²J/³J)',
                )}
                onClick={() => { setHovered2dAtoms([]); setView2dMode((m) => (m === '1d' ? 'hsqc' : '1d')); }}
              >
                2D
              </button>
            </div>

          <label className="nmr-ctrl">
            <span>{bi(lang, 'Frecuencia', 'Frequency')}</span>
            <select value={frequency} onChange={(e) => setFrequency(Number(e.target.value))}>
              {FREQ_OPTIONS[nucleus].map((f) => (
                <option key={f} value={f}>{f} MHz</option>
              ))}
            </select>
          </label>

          <label
            className="nmr-ctrl"
            title={bi(
              lang,
              'Pico residual del disolvente y cabecera ACS (los desplazamientos se ajustan en el predictor local)',
              'Residual solvent peak and ACS header (chemical shift offsets apply in local predictor)',
            )}
          >
            <span>{bi(lang, 'Disolvente', 'Solvent')}</span>
            <select value={solvent} onChange={(e) => setSolvent(e.target.value as NmrSolvent)}>
              {NMR_SOLVENT_LIST.map((sv) => (
                <option key={sv} value={sv}>
                  {sv === 'acetone-d6' ? bi(lang, 'Acetona-d₆', 'Acetone-d₆') : NMR_SOLVENTS[sv].label}
                </option>
              ))}
            </select>
          </label>

          <label className="nmr-ctrl nmr-lw">
            <span>{bi(lang, 'Ancho', 'Line width')}: <b>{lineWidthHz.toFixed(1)} Hz</b></span>
            <input
              type="range"
              min={0.3}
              max={3.0}
              step={0.1}
              value={lineWidthHz}
              onChange={(e) => setLineWidthHz(Number(e.target.value))}
            />
          </label>

          {nucleus === '1H' && (
            <>
              <label className="nmr-check">
                <input
                  type="checkbox"
                  checked={showIntegrals}
                  onChange={(e) => setShowIntegrals(e.target.checked)}
                />
                <span>{bi(lang, 'Integrales', 'Integrals')}</span>
              </label>
              {(effectiveEngine === 'offline' || prediction?.source === 'offline') && (
                <>
                  <label
                    className="nmr-check"
                    title={bi(lang, 'Incluir protones lábiles intercambiables (OH, NH, SH) en el modo local', 'Include labile exchangeable protons (OH, NH, SH) in local mode')}
                  >
                    <input
                      type="checkbox"
                      checked={showExchangeable}
                      onChange={(e) => setShowExchangeable(e.target.checked)}
                    />
                    <span>OH/NH</span>
                  </label>
                  <label
                    className="nmr-check"
                    title={bi(
                      lang,
                      'Aproximación de primer orden (regla n+1): trata los protones CH₂ diastereotópicos como equivalentes (sin desdoblamiento geminal ²J), unifica constantes ³J casi iguales y desactiva el efecto roofing AB. Útil para comparar con predicciones simplificadas como nmrdb.org; desactivada muestra el desdoblamiento AB/ABX real.',
                      'First-order approximation (n+1 rule): treats diastereotopic CH₂ protons as equivalent (no geminal ²J splitting), merges near-equal ³J couplings, and disables AB roofing. Useful to compare with simplified predictions like nmrdb.org; disabled shows realistic AB/ABX splitting.',
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={firstOrderOnly}
                      onChange={(e) => setFirstOrderOnly(e.target.checked)}
                    />
                    <span>{bi(lang, '1.ᵉʳ orden', '1st order')}</span>
                  </label>
                </>
              )}
            </>
          )}
          {nucleus === '13C' && (
            <>
              <div
                className="nmr-seg"
                title={bi(
                  lang,
                  'DEPT-135: CH y CH₃ arriba (+), CH₂ abajo (−), cuaternarios ocultos. DEPT-90: solo CH.',
                  'DEPT-135: CH and CH₃ up (+), CH₂ down (−), quaternary suppressed. DEPT-90: CH only.',
                )}
              >
                <button
                  type="button"
                  className={c13DeptMode === 'off' ? 'active' : ''}
                  onClick={() => setC13DeptMode('off')}
                >
                  ¹³C&#123;¹H&#125;
                </button>
                <button
                  type="button"
                  className={c13DeptMode === 'dept135' ? 'active' : ''}
                  onClick={() => setC13DeptMode('dept135')}
                >
                  DEPT-135
                </button>
                <button
                  type="button"
                  className={c13DeptMode === 'dept90' ? 'active' : ''}
                  onClick={() => setC13DeptMode('dept90')}
                >
                  DEPT-90
                </button>
              </div>
              {c13DeptMode === 'off' && (
                <label
                  className="nmr-check"
                  title={bi(
                    lang,
                    'Atenuar carbonos cuaternarios y carbonilos por relajación T₁ / NOE (no cambia Σ C)',
                    'Attenuate quaternary and carbonyl carbons for T₁ / NOE relaxation (does not affect Σ C)',
                  )}
                >
                  <input
                    type="checkbox"
                    checked={showC13Noe}
                    onChange={(e) => setShowC13Noe(e.target.checked)}
                  />
                  <span>NOE/T₁</span>
                </label>
              )}
            </>
          )}
          </div>

          <div className="nmr-toolbar-row">
            <div
              className="nmr-seg nmr-engine"
              title={offlineMode ? bi(lang, 'Bloqueado en local porque el modo avión está activo', 'Locked to local while airplane mode is active') : undefined}
            >
              <button
                type="button"
                className={effectiveEngine === 'online' ? 'active' : ''}
                disabled={offlineMode}
                onClick={() => setEngine('online')}
              >
                Online (nmrdb)
              </button>
              <button
                type="button"
                className={effectiveEngine === 'offline' ? 'active' : ''}
                onClick={() => setEngine('offline')}
              >
                {bi(lang, 'Offline (local)', 'Offline (local)')}
              </button>
            </div>

            <div className="nmr-actions">
              <button type="button" className="outline-btn" onClick={handleCopyAcs} disabled={signals.length === 0}>
                {copiedKey === 'acs' ? bi(lang, '✓ Copiado', '✓ Copied') : bi(lang, 'Copiar ACS', 'Copy ACS')}
              </button>
              <button
                type="button"
                className="primary-btn"
                onClick={() => setShowExportPreview(true)}
                disabled={signals.length === 0}
                title={bi(lang, 'Abrir vista previa con estilos de publicación (ACS, Nature/RSC, MestReNova…) y personalización', 'Open publication preview with journal presets (ACS, Nature/RSC, MestReNova…) and styling')}
              >
                {bi(lang, 'Exportar figura…', 'Export figure…')}
              </button>
            </div>
          </div>
        </div>

        {/* Discreet notices */}
        {offlineMode && (
          <div className="nmr-banner info">
            <span>{bi(lang, 'Modo avión activo: usando predictor local (sin peticiones de red).', 'Airplane mode active: using local predictor (no network requests).')}</span>
          </div>
        )}
        {!offlineMode && prediction?.usedFallback && (
          <div className="nmr-banner warn">
            <span>
              {bi(
                lang,
                `No se pudo conectar con nmrdb.org (${prediction.fallbackReason ?? 'red'}). Mostrando predicción local aproximada.`,
                `Could not reach nmrdb.org (${prediction.fallbackReason ?? 'network'}). Showing approximate local prediction.`,
              )}
            </span>
            <button type="button" onClick={() => setRetryToken((n) => n + 1)}>
              {bi(lang, 'Reintentar', 'Retry')}
            </button>
          </div>
        )}

        {/* Top: Interactive SVG Spectrum (or lazy 2D COSY/HSQC/HMBC view) */}
        <div className="nmr-spectrum-card">
          {view2dMode !== '1d' ? (
            <Suspense fallback={<div style={{ padding: 24, textAlign: 'center', fontSize: 12, opacity: 0.7 }}>{bi(lang, 'Cargando vista 2D…', 'Loading 2D view…')}</div>}>
              <Nmr2dView
                lang={lang}
                drawing={drawing}
                molfile={molfile}
                solvent={solvent}
                mode={view2dMode}
                onChangeMode={(next) => { setHovered2dAtoms([]); setView2dMode(next); }}
                onHoverAtoms={setHovered2dAtoms}
                hSignalsHint={nucleus === '1H' ? signals : undefined}
                cSignalsHint={nucleus === '13C' ? signals : undefined}
              />
            </Suspense>
          ) : (
            <>
          <div className="nmr-spectrum-head">
            <span className="nmr-spectrum-meta">
              <strong>
                {nucleus === '1H'
                  ? '¹H'
                  : c13DeptMode === 'dept135'
                    ? 'DEPT-135'
                    : c13DeptMode === 'dept90'
                      ? 'DEPT-90'
                      : '¹³C'}{' '}
                ({frequency} MHz)
              </strong>
              <span>·</span>
              <span
                title={
                  prediction?.source === 'offline' && (prediction.hoseHits ?? 0) > 0
                    ? bi(
                        lang,
                        `${prediction.hoseHits} señales refinadas con tabla HOSE`,
                        `${prediction.hoseHits} signals matched via HOSE table`,
                      )
                    : undefined
                }
              >
                {loading
                  ? bi(lang, 'Calculando espectro…', 'Predicting spectrum…')
                  : prediction?.source === 'online'
                    ? 'nmrdb.org (Zakodium)'
                    : bi(lang, 'Predictor local (HOSE + reglas)', 'Local predictor (HOSE + rules)')}
              </span>
              <span>·</span>
              <span>{signals.length} {bi(lang, signals.length === 1 ? 'señal' : 'señales', signals.length === 1 ? 'signal' : 'signals')}</span>
              {signals.length > 0 && (
                <>
                  <span>·</span>
                  <span className="nmr-total-pill">
                    {nucleus === '1H'
                      ? bi(lang, `Total: ${totalIntegrated} H`, `Total: ${totalIntegrated} H`)
                      : bi(lang, `Total: ${totalIntegrated} C`, `Total: ${totalIntegrated} C`)}
                  </span>
                </>
              )}
            </span>
            <div className="nmr-spectrum-tools">
              <label
                className="nmr-check nmr-mono-check"
                title={bi(lang, 'Estilo monocromo ACS para figuras de publicación (pantalla y SVG/PNG)', 'Monochrome ACS journal style for publication figures (preview and SVG/PNG)')}
              >
                <input
                  type="checkbox"
                  checked={monoStyle}
                  onChange={(e) => setMonoStyle(e.target.checked)}
                />
                <span>{bi(lang, 'B/N', 'B/W')}</span>
              </label>
              <span className="nmr-zoom-hint">{bi(lang, 'Rueda o arrastra para zoom', 'Scroll or drag to zoom')}</span>
              {zoomRange && (
                <>
                  <button
                    type="button"
                    className="nmr-inset-btn"
                    title={bi(lang, 'Mostrar esta región ampliada como recuadro flotante en la figura completa y al exportar SVG/PNG', 'Pin this zoomed region as a floating inset on the full figure and in exported SVG/PNG')}
                    onClick={() => { setInsetRange(zoomRange); setZoomRange(null); }}
                  >
                    {bi(lang, 'Fijar recuadro', 'Pin inset')}
                  </button>
                  <button type="button" className="nmr-reset-btn" onClick={() => setZoomRange(null)}>
                    {bi(lang, 'Resetear zoom', 'Reset zoom')}
                  </button>
                </>
              )}
              {insetRange && !zoomRange && (
                <button type="button" className="nmr-reset-btn" onClick={() => { setInsetRange(null); setInsetPos(null); setInsetScale(1); }}>
                  {bi(lang, 'Quitar recuadro', 'Clear inset')}
                </button>
              )}
            </div>
          </div>

          <svg
            ref={svgRef}
            className={`nmr-svg ${monoStyle ? 'mono' : ''}`}
            viewBox={`0 0 ${SVG_W} ${SVG_H}`}
            onWheel={handleWheel}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={() => { setHoveredSignalId(null); setDragSel(null); }}
            onDoubleClick={() => setZoomRange(null)}
          >
            <defs>
              <clipPath id="nmr-modal-plot-clip">
                <rect x={PAD_L} y={PAD_T} width={PLOT_W} height={PLOT_H} />
              </clipPath>
            </defs>

            {/* Subtle horizontal baseline grid */}
            <line
              className="nmr-baseline"
              x1={PAD_L}
              y1={PAD_T + PLOT_H}
              x2={SVG_W - PAD_R}
              y2={PAD_T + PLOT_H}
            />

            {/* Subtle residual deuterated solvent peak marker (visual only, not integrated) */}
            {showResidualMarker && (() => {
              const sx = xOfPpm(residualPpm);
              const label = `${solventMeta.acsLabel} ${residualPpm.toFixed(2)}`;
              return (
                <g className="nmr-solvent-marker" pointerEvents="none">
                  <line
                    className="nmr-solvent-line"
                    x1={sx}
                    y1={PAD_T + 8}
                    x2={sx}
                    y2={PAD_T + PLOT_H}
                  />
                  <text className="nmr-solvent-label" x={sx} y={PAD_T + 4} textAnchor="middle">
                    {label}
                  </text>
                </g>
              );
            })()}

            {/* Highlighted active signal band */}
            {signals.map((s) => {
              if (!activeSignalIds.has(s.id)) return null;
              const cx = xOfPpm(s.delta);
              const halfW = Math.max(10, Math.min(28, (nucleus === '1H' ? 0.16 : 2.2) / viewSpan * PLOT_W));
              return (
                <rect
                  key={`hl-${s.id}`}
                  className="nmr-peak-band"
                  x={Math.max(PAD_L, cx - halfW)}
                  y={PAD_T}
                  width={Math.min(SVG_W - PAD_R, cx + halfW) - Math.max(PAD_L, cx - halfW)}
                  height={PLOT_H}
                  rx={4}
                />
              );
            })}

            {/* Stepwise 1H integral curve */}
            {integralPath && (
              <path className="nmr-integral-curve" d={integralPath} fill="none" />
            )}

            {/* Centered zero baseline for DEPT-135 */}
            {isDept135 && (
              <line
                className="nmr-baseline"
                x1={PAD_L}
                y1={deptBaseY}
                x2={SVG_W - PAD_R}
                y2={deptBaseY}
                opacity={0.55}
              />
            )}

            {/* Main Lorentzian spectrum path (clipped inside plot bounds) */}
            {curvePath && (
              <g clipPath="url(#nmr-modal-plot-clip)">
                <path className="nmr-curve" d={curvePath} fill="none" />
              </g>
            )}

            {/* Peak ppm labels */}
            {peakLabels.map((pl) => {
              const active = activeSignalIds.has(pl.signal.id);
              return (
                <g
                  key={`lbl-${pl.signal.id}`}
                  className={`nmr-peak-label ${active ? 'active' : ''}`}
                  onPointerEnter={() => setHoveredSignalId(pl.signal.id)}
                >
                  <text x={pl.x} y={pl.y} textAnchor="middle">{pl.text}</text>
                </g>
              );
            })}

            {/* Pinned publication inset box (floating draggable zoomed multiplet preview) */}
            {insetBox && (
              <>
                <rect
                  className="nmr-inset-source"
                  pointerEvents="none"
                  x={insetBox.srcX1}
                  y={PAD_T + PLOT_H - 18}
                  width={Math.max(4, insetBox.srcX2 - insetBox.srcX1)}
                  height={18}
                />
                <g
                  className={`nmr-inset-group ${insetDrag ? 'dragging' : ''}`}
                  onPointerDown={handleInsetPointerDown}
                >
                  <title>{bi(lang, 'Arrastra para mover el recuadro', 'Drag to move inset box')}</title>
                  <rect
                    className="nmr-inset-box"
                    x={insetBox.bx}
                    y={insetBox.by}
                    width={insetBox.bw}
                    height={insetBox.bh}
                    rx={5}
                  />
                  <text className="nmr-inset-title" x={insetBox.bx + 8} y={insetBox.by + 11.5}>
                    {`${bi(lang, 'Recuadro', 'Inset')} · ${insetBox.label}`}
                  </text>
                  <line
                    className="nmr-baseline"
                    x1={insetBox.innerL}
                    y1={insetBox.baseY}
                    x2={insetBox.innerR}
                    y2={insetBox.baseY}
                    opacity={isDept135 ? 0.55 : 1}
                  />
                  <path className="nmr-curve nmr-inset-curve" d={insetBox.path} fill="none" />
                  {insetBox.ticks.map((t) => (
                    <g key={`it-${t.val}`}>
                      <line className="nmr-tick" x1={t.x} y1={insetBox.innerB} x2={t.x} y2={insetBox.innerB + 3.5} />
                      <text className="nmr-inset-tick-label" x={t.x} y={insetBox.innerB + 12} textAnchor="middle">
                        {t.text}
                      </text>
                    </g>
                  ))}
                  {/* Bottom-right resize handle */}
                  <g
                    className="nmr-inset-resize-handle"
                    onPointerDown={handleInsetResizePointerDown}
                  >
                    <title>{bi(lang, 'Arrastra para cambiar el tamaño', 'Drag to resize')}</title>
                    <rect
                      x={insetBox.bx + insetBox.bw - 14}
                      y={insetBox.by + insetBox.bh - 14}
                      width={14}
                      height={14}
                      fill="transparent"
                    />
                    <path
                      d={`M${insetBox.bx + insetBox.bw - 9},${insetBox.by + insetBox.bh - 3} L${insetBox.bx + insetBox.bw - 3},${insetBox.by + insetBox.bh - 9} M${insetBox.bx + insetBox.bw - 5.5},${insetBox.by + insetBox.bh - 3} L${insetBox.bx + insetBox.bw - 3},${insetBox.by + insetBox.bh - 5.5}`}
                      stroke="currentColor"
                      strokeWidth="1.2"
                      strokeLinecap="round"
                    />
                  </g>
                </g>
              </>
            )}

            {/* 1H integral count markers under baseline (anti-colliding) */}
            {integralLabels.map((il) => (
              <text
                key={`int-${il.id}`}
                className={`nmr-int-label ${activeSignalIds.has(il.id) ? 'active' : ''}`}
                x={il.x}
                y={PAD_T + PLOT_H + 34}
                textAnchor="middle"
              >
                {il.text}
              </text>
            ))}

            {/* Minor & major ticks */}
            {ticks.minor.map((t) => {
              const x = xOfPpm(t);
              return (
                <line
                  key={`mt-${t}`}
                  className="nmr-tick minor"
                  x1={x}
                  y1={PAD_T + PLOT_H}
                  x2={x}
                  y2={PAD_T + PLOT_H + 3.5}
                />
              );
            })}
            {ticks.major.map((t) => {
              const x = xOfPpm(t);
              return (
                <g key={`maj-${t}`}>
                  <line
                    className="nmr-tick"
                    x1={x}
                    y1={PAD_T + PLOT_H}
                    x2={x}
                    y2={PAD_T + PLOT_H + 6.5}
                  />
                  <text className="nmr-tick-label" x={x} y={PAD_T + PLOT_H + 20} textAnchor="middle">
                    {formatTickLabel(t, viewSpan)}
                  </text>
                </g>
              );
            })}

            <text className="nmr-axis-title" x={SVG_W - PAD_R} y={PAD_T + PLOT_H + 36} textAnchor="end">
              δ (ppm)
            </text>

            {/* Drag-to-zoom selection overlay */}
            {dragSel && Math.abs(dragSel.currentX - dragSel.startX) > 4 && (
              <rect
                className="nmr-drag-rect"
                x={Math.min(dragSel.startX, dragSel.currentX)}
                y={PAD_T}
                width={Math.abs(dragSel.currentX - dragSel.startX)}
                height={PLOT_H}
              />
            )}

            {/* Empty / loading state text */}
            {!loading && signals.length === 0 && (
              <text className="nmr-empty-text" x={SVG_W / 2} y={PAD_T + PLOT_H / 2} textAnchor="middle">
                {nucleus === '1H'
                  ? bi(lang, 'No se detectaron protones (H) en esta estructura.', 'No protons (H) detected in this structure.')
                  : bi(lang, 'No se detectaron carbonos (C) en esta estructura.', 'No carbons (C) detected in this structure.')}
              </text>
            )}
          </svg>
            </>
          )}
        </div>

        {/* Bottom 2-column area: Mini 2D Structure + Signals Table */}
        <div className="nmr-bottom-grid">
          <div className="nmr-struct-card">
            <div className="nmr-card-title">
              <span>{bi(lang, 'Estructura 2D interactiva', 'Interactive 2D structure')}</span>
              <small>{bi(lang, 'Pasa el cursor por un átomo', 'Hover an atom')}</small>
            </div>
            {miniStruct ? (
              <svg className="nmr-struct-svg" viewBox={miniStruct.viewBox}>
                {/* Bonds */}
                {drawing.bonds.map((b) => {
                  const ia = miniStruct.idToIdx.get(b.a);
                  const ib = miniStruct.idToIdx.get(b.b);
                  if (ia === undefined || ib === undefined) return null;
                  const a1 = drawing.atoms[ia];
                  const a2 = drawing.atoms[ib];
                  if (b.kind === 'hbond') return null;
                  const dx = a2.x - a1.x;
                  const dy = a2.y - a1.y;
                  const len = Math.max(1e-4, Math.hypot(dx, dy));
                  const ux = dx / len;
                  const uy = dy / len;
                  const nx = -uy;
                  const ny = ux;
                  const gap = miniStruct.gap;
                  if (b.kind === 'double') {
                    const ringCenter = findBondRingCentroid2D(b, drawing.atoms, drawing.bonds);
                    if (ringCenter) {
                      const midX = (a1.x + a2.x) / 2;
                      const midY = (a1.y + a2.y) / 2;
                      const sign = (ringCenter.x - midX) * nx + (ringCenter.y - midY) * ny >= 0 ? 1 : -1;
                      const inset = len * 0.15;
                      return (
                        <g key={b.id} stroke="currentColor" strokeLinecap="round">
                          <line x1={a1.x} y1={a1.y} x2={a2.x} y2={a2.y} strokeWidth={miniStruct.strokeW} />
                          <line
                            x1={a1.x + nx * gap * sign + ux * inset}
                            y1={a1.y + ny * gap * sign + uy * inset}
                            x2={a2.x + nx * gap * sign - ux * inset}
                            y2={a2.y + ny * gap * sign - uy * inset}
                            strokeWidth={miniStruct.strokeW * 0.88}
                          />
                        </g>
                      );
                    }
                    return (
                      <g key={b.id} stroke="currentColor" strokeWidth={miniStruct.strokeW * 0.9} strokeLinecap="round">
                        <line x1={a1.x + nx * gap * 0.5} y1={a1.y + ny * gap * 0.5} x2={a2.x + nx * gap * 0.5} y2={a2.y + ny * gap * 0.5} />
                        <line x1={a1.x - nx * gap * 0.5} y1={a1.y - ny * gap * 0.5} x2={a2.x - nx * gap * 0.5} y2={a2.y - ny * gap * 0.5} />
                      </g>
                    );
                  }
                  if (b.kind === 'triple') {
                    const tg = gap * 0.9;
                    return (
                      <g key={b.id} stroke="currentColor" strokeWidth={miniStruct.strokeW * 0.82} strokeLinecap="round">
                        <line x1={a1.x} y1={a1.y} x2={a2.x} y2={a2.y} />
                        <line x1={a1.x + nx * tg} y1={a1.y + ny * tg} x2={a2.x + nx * tg} y2={a2.y + ny * tg} />
                        <line x1={a1.x - nx * tg} y1={a1.y - ny * tg} x2={a2.x - nx * tg} y2={a2.y - ny * tg} />
                      </g>
                    );
                  }
                  if (b.kind === 'aromatic') {
                    const ringCenter = findBondRingCentroid2D(b, drawing.atoms, drawing.bonds);
                    if (ringCenter) {
                      const midX = (a1.x + a2.x) / 2;
                      const midY = (a1.y + a2.y) / 2;
                      const sign = (ringCenter.x - midX) * nx + (ringCenter.y - midY) * ny >= 0 ? 1 : -1;
                      const inset = len * 0.16;
                      return (
                        <g key={b.id} stroke="currentColor" strokeLinecap="round">
                          <line x1={a1.x} y1={a1.y} x2={a2.x} y2={a2.y} strokeWidth={miniStruct.strokeW} />
                          <line
                            x1={a1.x + nx * gap * sign + ux * inset}
                            y1={a1.y + ny * gap * sign + uy * inset}
                            x2={a2.x + nx * gap * sign - ux * inset}
                            y2={a2.y + ny * gap * sign - uy * inset}
                            strokeWidth={miniStruct.strokeW * 0.82}
                            strokeDasharray={`${gap * 0.9} ${gap * 0.65}`}
                          />
                        </g>
                      );
                    }
                  }
                  return (
                    <line
                      key={b.id}
                      x1={a1.x}
                      y1={a1.y}
                      x2={a2.x}
                      y2={a2.y}
                      stroke="currentColor"
                      strokeWidth={miniStruct.strokeW}
                      strokeDasharray={b.kind === 'aromatic' ? `${gap * 1.1} ${gap * 0.75}` : undefined}
                      strokeLinecap="round"
                    />
                  );
                })}

                {/* Interactive atom halos & heteroatom labels with implicit H */}
                {drawing.atoms.map((a, idx) => {
                  const hasSignal = signals.some((s) => s.heavyAtomIndices.includes(idx));
                  const isActive = activeAtomIndices.has(idx);
                  const label = getHeteroatomLabel(a, drawing);
                  const pillW = label ? Math.max(miniStruct.fontSize * 1.15, label.length * miniStruct.fontSize * 0.56 + 4) : 0;
                  const pillH = miniStruct.fontSize * 1.18;
                  return (
                    <g
                      key={a.id}
                      className={`nmr-atom-node ${hasSignal ? 'has-signal' : ''} ${isActive ? 'active' : ''}`}
                      onPointerEnter={() => setHoveredAtomIdx(idx)}
                      onPointerLeave={() => setHoveredAtomIdx(null)}
                    >
                      <circle
                        cx={a.x}
                        cy={a.y}
                        r={miniStruct.haloR}
                        className="nmr-atom-halo"
                      />
                      {label && (
                        <>
                          <rect
                            x={a.x - pillW / 2}
                            y={a.y - pillH / 2}
                            width={pillW}
                            height={pillH}
                            rx={miniStruct.fontSize * 0.25}
                            className="nmr-atom-bg"
                          />
                          <text
                            x={a.x}
                            y={a.y}
                            textAnchor="middle"
                            dominantBaseline="central"
                            fontSize={miniStruct.fontSize}
                            fontWeight="700"
                            fill={CPK_COLORS[a.element] ?? 'currentColor'}
                          >
                            {label}
                          </text>
                        </>
                      )}
                      {isActive && (
                        <circle
                          cx={a.x}
                          cy={a.y}
                          r={miniStruct.haloR * 0.55}
                          className="nmr-atom-dot"
                        />
                      )}
                    </g>
                  );
                })}
              </svg>
            ) : (
              <div className="nmr-empty-box">{bi(lang, 'Sin estructura', 'No structure')}</div>
            )}
          </div>

          <div className="nmr-table-card">
            <div className="nmr-card-title">
              <div className="nmr-card-title-left">
                <span>{bi(lang, 'Tabla de señales', 'Signals table')}</span>
                {signals.length > 0 && (
                  <span className="nmr-total-badge" title={nucleus === '1H' ? bi(lang, 'Suma total de protones integrados', 'Sum of integrated protons') : bi(lang, 'Número total de carbonos asignados', 'Total assigned carbons')}>
                    {nucleus === '1H' ? `Σ ${totalIntegrated}H` : `Σ ${totalIntegrated}C`}
                  </span>
                )}
              </div>
              <small>{bi(lang, 'Mayor a menor ppm', 'High to low ppm')}</small>
            </div>
            <div className="nmr-table-wrap">
              <table className="nmr-table">
                <thead>
                  <tr>
                    <th>δ (ppm)</th>
                    <th>{bi(lang, 'Mult.', 'Mult.')}</th>
                    {nucleus === '1H' && <th>J (Hz)</th>}
                    {nucleus === '1H' && <th>Int.</th>}
                    <th>{bi(lang, 'Átomos', 'Atoms')}</th>
                  </tr>
                </thead>
                <tbody>
                  {signals.length === 0 ? (
                    <tr>
                      <td colSpan={nucleus === '1H' ? 5 : 3} className="nmr-table-empty">
                        {loading ? bi(lang, 'Calculando…', 'Calculating…') : bi(lang, 'Sin señales', 'No signals')}
                      </td>
                    </tr>
                  ) : signals.map((s) => {
                    const active = activeSignalIds.has(s.id);
                    const jStr = s.js.length
                      ? s.js.map((j) => j.coupling.toFixed(1)).join(', ')
                      : '—';
                    const deptActive = nucleus === '13C' && c13DeptMode !== 'off';
                    const deptSign = deptActive ? (spectrum.deptSigns?.[s.id] ?? 0) : 1;
                    const hCount = deptActive ? (c13HCounts?.[s.id] ?? 0) : 0;
                    const deptBadge = deptActive
                      ? hCount === 0
                        ? 'C'
                        : hCount === 1
                          ? 'CH ↑'
                          : hCount === 2
                            ? (c13DeptMode === 'dept135' ? 'CH₂ ↓' : 'CH₂')
                            : 'CH₃ ↑'
                      : null;
                    const rowClass = [
                      active ? 'active' : '',
                      deptActive && deptSign === 0 ? 'nmr-dept-suppressed' : '',
                    ].filter(Boolean).join(' ');
                    return (
                      <tr
                        key={s.id}
                        className={rowClass}
                        onPointerEnter={() => setHoveredSignalId(s.id)}
                        onPointerLeave={() => setHoveredSignalId(null)}
                      >
                        <td className="num"><b>{s.delta.toFixed(nucleus === '1H' ? 2 : 1)}</b></td>
                        <td>{nucleus === '13C' ? 's' : s.multiplicity}{s.exchangeable ? '*' : ''}</td>
                        {nucleus === '1H' && <td className="num">{jStr}</td>}
                        {nucleus === '1H' && <td className="num">{Math.round(s.nbAtoms)}H</td>}
                        <td className="atoms">
                          {formatAtomSummary(s, drawing)}
                          {deptBadge ? <span className="nmr-tag">{deptBadge}</span> : null}
                          {s.label ? <span className="nmr-tag">{s.label}</span> : null}
                          {s.diastereotopic && !(s.label ?? '').includes('diast') ? <span className="nmr-tag">diast.</span> : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="nmr-table-exports">
              <div className="nmr-export-group">
                <span>CSV</span>
                <button type="button" onClick={() => handleCopyTable('csv')} disabled={signals.length === 0}>
                  {copiedKey === 'csv' ? '✓' : bi(lang, 'Copiar', 'Copy')}
                </button>
                <button type="button" onClick={() => handleDownloadTable('csv')} disabled={signals.length === 0}>
                  .csv
                </button>
              </div>
              <div className="nmr-export-group">
                <span>LaTeX</span>
                <button type="button" onClick={() => handleCopyTable('tex')} disabled={signals.length === 0}>
                  {copiedKey === 'tex' ? '✓' : bi(lang, 'Copiar', 'Copy')}
                </button>
                <button type="button" onClick={() => handleDownloadTable('tex')} disabled={signals.length === 0}>
                  .tex
                </button>
              </div>
            </div>
            <div className="nmr-acs-box" title={acsText}>
              <span>{acsText}</span>
            </div>
          </div>
        </div>
      </div>

      {showExportPreview && (
        <NmrExportModal
          lang={lang}
          title={title}
          nucleus={nucleus}
          frequency={frequency}
          solventLabel={solventMeta.acsLabel}
          residualPpm={residualPpm}
          sourceLabel={
            prediction?.source === 'online'
              ? 'Predicted via nmrdb.org'
              : 'Predicted by Radicraft'
          }
          signals={signals}
          spectrum={spectrum}
          drawing={drawing}
          viewMin={viewMin}
          viewMax={viewMax}
          insetRange={insetRange}
          acsText={acsText}
          startMono={monoStyle}
          onClose={() => setShowExportPreview(false)}
          onDownloadSvg={onDownloadSvg}
          onCopyText={onCopyText}
        />
      )}
    </div>
  );
}
