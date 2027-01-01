import { Suspense, lazy, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react';
import type { Nmr2dKind } from '../chemistry/nmr2d';

const Nmr2dView = lazy(() => import('./Nmr2dView').then((m) => ({ default: m.Nmr2dView })));
import {
  NMR_SOLVENT_LIST,
  NMR_SOLVENTS,
  buildC13HCounts,
  buildC13IntensityFactors,
  type NmrConfidence,
  type NmrCoupling,
  type NmrDrawing,
  type NmrEngine,
  type NmrNucleus,
  type NmrPhMode,
  type NmrPrediction,
  type NmrSignal,
  type NmrSolvent,
  type NmrSourceRule,
  predictNmr,
} from '../chemistry/nmrPredictor';
import { analyze3dConformerGeometry, ensureKarplus3dResources } from '../chemistry/nmrKarplus3d';
import {
  extractConnectedComponents,
  predictMixtureNmrOffline,
  type MixturePredictionResult,
} from '../chemistry/nmrMixture';
import {
  computeShiftMetrics,
  parseExperimentalShiftList,
} from '../chemistry/nmrMetrics';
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

import {
  GIAO_REFERENCE_DEFAULTS,
  giaoEntriesToSignals,
  parseGiaoNmrOutput,
  type ParsedGiaoOutput,
} from '../chemistry/nmrGiaoParser';
import {
  LAB_IMPURITIES,
  buildSolventImpurityOverlay,
  type LabImpurityId,
} from '../chemistry/nmrSolventImpurities';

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

const ENABLE_HETERONUCLEI_UI = false;

const FREQ_OPTIONS: Record<NmrNucleus, number[]> = {
  '1H': [300, 400, 500, 600],
  '13C': [75, 100, 125, 150],
  '19F': [282, 376, 470, 565],
  '31P': [121, 162, 202, 243],
};

function defaultFreqForNucleus(n: NmrNucleus): number {
  if (n === '1H') return 400;
  if (n === '19F') return 376;
  if (n === '31P') return 162;
  return 100;
}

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

function confidenceLabel(conf: NmrConfidence, lang: Lang): string {
  if (conf === 'high') return bi(lang, 'Alta', 'High');
  if (conf === 'medium') return bi(lang, 'Media', 'Med');
  return bi(lang, 'Baja', 'Low');
}

function sourceRuleLabel(rule: NmrSourceRule | undefined, lang: Lang): string {
  switch (rule) {
    case 'hose':
      return bi(lang, 'HOSE empírico', 'Empirical HOSE');
    case 'heterocycle':
      return bi(lang, 'Heterociclo', 'Heterocycle');
    case 'additive':
      return bi(lang, 'Reglas aditivas', 'Additive rules');
    case 'online':
      return 'nmrdb.org / Zakodium';
    case 'giao':
      return 'GIAO DFT (Gaussian / ORCA)';
    case 'manual':
      return bi(lang, 'Editado manualmente', 'Manually edited');
    default:
      return bi(lang, 'Estimación local', 'Local estimate');
  }
}

function formatCouplingDisplay(j: NmrCoupling): string {
  const val = j.coupling.toFixed(1);
  if (j.partnerNucleus === '19F') return `${val} (¹⁹F)`;
  if (j.partnerNucleus === '31P') return `${val} (³¹P)`;
  return val;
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
  const safeInitialNucleus: NmrNucleus =
    ENABLE_HETERONUCLEI_UI || initialNucleus === '1H' || initialNucleus === '13C'
      ? initialNucleus
      : '1H';
  const [nucleus, setNucleus] = useState<NmrNucleus>(safeInitialNucleus);
  const [frequency, setFrequency] = useState<number>(defaultFreqForNucleus(safeInitialNucleus));
  const [lineWidthHz, setLineWidthHz] = useState<number>(safeInitialNucleus === '1H' ? 1.2 : 1.5);
  const [advancedOpen, setAdvancedOpen] = useState<boolean>(false);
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

  // GIAO DFT import (Gaussian / ORCA)
  const [giaoData, setGiaoData] = useState<{ filename: string; parsed: ParsedGiaoOutput } | null>(null);
  const [giaoSigmaRef, setGiaoSigmaRef] = useState<number>(GIAO_REFERENCE_DEFAULTS[initialNucleus].defaultSigmaRef);
  const [giaoMode, setGiaoMode] = useState<'replace' | 'overlay'>('overlay');
  const [giaoError, setGiaoError] = useState<string | null>(null);
  const giaoFileRef = useRef<HTMLInputElement | null>(null);

  // Solvent residual multiplet + Gottlieb lab impurities overlay
  const [showSolventMultiplet, setShowSolventMultiplet] = useState<boolean>(false);
  const [selectedImpurities, setSelectedImpurities] = useState<LabImpurityId[]>([]);
  const [impurityMenuOpen, setImpurityMenuOpen] = useState<boolean>(false);
  const impurityWrapRef = useRef<HTMLDivElement | null>(null);

  // 3D Karplus (Haasnoot–Altona) + D2O pH state
  const [enable3dKarplus, setEnable3dKarplus] = useState<boolean>(
    () => drawing.atoms.length > 0 && drawing.atoms.length <= 60,
  );
  const [ocl3dReady, setOcl3dReady] = useState<boolean>(false);
  const [phMode, setPhMode] = useState<NmrPhMode>('neutral');

  // Multi-component reaction crude / mixture simulator
  const components = useMemo(() => extractConnectedComponents(drawing), [drawing]);
  const [mixtureMode, setMixtureMode] = useState<boolean>(false);
  const [mixtureRatios, setMixtureRatios] = useState<number[]>(() => components.map(() => 50));

  // MestReNova-style interactive J-ruler (Hz caliper)
  const [rulerMode, setRulerMode] = useState<boolean>(false);
  const [rulerSpan, setRulerSpan] = useState<{ startPpm: number; endPpm: number } | null>(null);
  const [rulerDragging, setRulerDragging] = useState<boolean>(false);

  // Experimental peak-list comparison (MAE / RMSE / CMAE / R²)
  const [expCompareOpen, setExpCompareOpen] = useState<boolean>(false);
  const [expInput, setExpInput] = useState<string>('');
  const expWrapRef = useRef<HTMLDivElement | null>(null);

  // Inline manual signal editing overrides
  const [manualOverrides, setManualOverrides] = useState<Record<string, { delta?: number; js?: NmrCoupling[] }>>({});
  const [editingCell, setEditingCell] = useState<{ signalId: string; field: 'delta' | 'j'; raw: string } | null>(null);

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
  const [breakdownPopover, setBreakdownPopover] = useState<{
    signal: NmrSignal;
    x: number;
    y: number;
    pinned: boolean;
  } | null>(null);

  const isLocalOnlyNucleus = nucleus === '19F' || nucleus === '31P';
  const effectiveEngine: NmrEngine = (offlineMode || isLocalOnlyNucleus) ? 'offline' : engine;

  useEffect(() => {
    if (!breakdownPopover) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBreakdownPopover(null);
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('.nmr-breakdown-popover') || target?.closest('.nmr-conf-badge')) return;
      setBreakdownPopover(null);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [breakdownPopover]);

  const openBreakdownPopover = (signal: NmrSignal, el: HTMLElement, pinned: boolean) => {
    const rect = el.getBoundingClientRect();
    const popW = 280;
    const popH = 165;
    const x = Math.max(12, Math.min(window.innerWidth - popW - 12, rect.left + rect.width / 2 - popW / 2));
    const preferTop = rect.top > popH + 18;
    const y = preferTop ? Math.max(12, rect.top - 8) : Math.min(window.innerHeight - 24, rect.bottom + 8);
    setBreakdownPopover({ signal, x, y: preferTop ? -y : y, pinned });
  };

  useEffect(() => {
    if (offlineMode) setEngine('offline');
  }, [offlineMode]);

  useEffect(() => {
    if (!impurityMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (impurityWrapRef.current && !impurityWrapRef.current.contains(e.target as Node)) {
        setImpurityMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown, true);
    return () => window.removeEventListener('mousedown', onPointerDown, true);
  }, [impurityMenuOpen]);

  useEffect(() => {
    if (!expCompareOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (expWrapRef.current && !expWrapRef.current.contains(e.target as Node)) {
        setExpCompareOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown, true);
    return () => window.removeEventListener('mousedown', onPointerDown, true);
  }, [expCompareOpen]);

  useEffect(() => {
    if (components.length < 2) {
      setMixtureMode(false);
    }
    setMixtureRatios((prev) =>
      prev.length === components.length ? prev : components.map(() => Math.round(100 / Math.max(1, components.length))),
    );
  }, [components]);

  // Switch default frequency/linewidth sensibly when nucleus changes
  const handleNucleusChange = (next: NmrNucleus) => {
    if (next === nucleus) return;
    setNucleus(next);
    setFrequency(defaultFreqForNucleus(next));
    setLineWidthHz(next === '1H' ? 1.2 : 1.5);
    setGiaoSigmaRef(GIAO_REFERENCE_DEFAULTS[next].defaultSigmaRef);
    setC13DeptMode('off');
    setZoomRange(null);
    setInsetRange(null);
    setInsetPos(null);
    setInsetScale(1);
    setHoveredSignalId(null);
    setHoveredAtomIdx(null);
    setManualOverrides({});
    setEditingCell(null);
  };

  const handleGiaoFile = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const parsed = parseGiaoNmrOutput(text);
      if (parsed.entries.length === 0) {
        setGiaoError(bi(lang, 'No se encontraron tensores GIAO (Gaussian u ORCA) en este archivo.', 'No GIAO shielding tensors (Gaussian or ORCA) found in this file.'));
        return;
      }
      setGiaoError(null);
      setGiaoData({ filename: file.name, parsed });
      setGiaoSigmaRef(GIAO_REFERENCE_DEFAULTS[nucleus].defaultSigmaRef);
    };
    reader.onerror = () => {
      setGiaoError(bi(lang, 'Error al leer el archivo GIAO.', 'Failed to read GIAO file.'));
    };
    reader.readAsText(file);
  };

  const toggleImpurity = (id: LabImpurityId) => {
    setSelectedImpurities((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  useEffect(() => {
    if (!enable3dKarplus || ocl3dReady) return;
    let active = true;
    void ensureKarplus3dResources().then((ok) => {
      if (active && ok) setOcl3dReady(true);
    });
    return () => { active = false; };
  }, [enable3dKarplus, ocl3dReady]);

  const conformer3d = useMemo(() => {
    if (!enable3dKarplus || !ocl3dReady || effectiveEngine !== 'offline' || mixtureMode || !molfile) return null;
    return analyze3dConformerGeometry(molfile, drawing);
  }, [enable3dKarplus, ocl3dReady, effectiveEngine, mixtureMode, molfile, drawing]);

  const mixtureResult: MixturePredictionResult | null = useMemo(() => {
    if (!mixtureMode || components.length < 2 || effectiveEngine !== 'offline') return null;
    return predictMixtureNmrOffline({
      components,
      ratios: mixtureRatios,
      nucleus,
      solvent,
      includeExchangeable: showExchangeable,
      firstOrderOnly,
      phMode: solvent === 'D2O' ? phMode : 'neutral',
    });
  }, [mixtureMode, components, mixtureRatios, effectiveEngine, nucleus, solvent, showExchangeable, firstOrderOnly, phMode]);

  // Run prediction when inputs change
  useEffect(() => {
    if (mixtureResult) {
      setPrediction(mixtureResult.prediction);
      setLoading(false);
      return;
    }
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
      conformer3d,
      phMode: solvent === 'D2O' ? phMode : 'neutral',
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
  }, [nucleus, molfile, drawing, effectiveEngine, offlineMode, showExchangeable, firstOrderOnly, solvent, conformer3d, phMode, mixtureResult, retryToken]);

  const giaoSignals = useMemo(
    () => (giaoData ? giaoEntriesToSignals(giaoData.parsed, nucleus, { sigmaRef: giaoSigmaRef }) : []),
    [giaoData, nucleus, giaoSigmaRef],
  );

  const baseSignals = useMemo(
    () => (giaoData && giaoMode === 'replace' && giaoSignals.length > 0
      ? giaoSignals
      : mixtureResult
        ? mixtureResult.prediction.signals
        : (prediction?.signals ?? [])),
    [giaoData, giaoMode, giaoSignals, mixtureResult, prediction?.signals],
  );

  const hasManualEdits = Object.keys(manualOverrides).length > 0;

  const signals = useMemo(() => {
    if (!hasManualEdits) return baseSignals;
    return baseSignals
      .map((s) => {
        const ov = manualOverrides[s.id];
        if (!ov) return s;
        const nextDelta = ov.delta !== undefined ? ov.delta : s.delta;
        const nextJs = ov.js !== undefined ? ov.js : s.js;
        const extraLine = bi(
          lang,
          `Ajustado manualmente: δ = ${nextDelta.toFixed(nucleus === '1H' ? 2 : 1)} ppm`,
          `Manually adjusted: δ = ${nextDelta.toFixed(nucleus === '1H' ? 2 : 1)} ppm`,
        );
        return {
          ...s,
          delta: nextDelta,
          js: nextJs,
          sourceRule: 'manual' as NmrSourceRule,
          breakdown: [...(s.breakdown ?? []), extraLine],
        };
      })
      .sort((a, b) => b.delta - a.delta);
  }, [baseSignals, manualOverrides, hasManualEdits, lang, nucleus]);

  useEffect(() => {
    setManualOverrides({});
    setEditingCell(null);
  }, [molfile, nucleus]);

  useEffect(() => {
    setBreakdownPopover(null);
  }, [nucleus, signals]);

  const commitInlineEdit = () => {
    if (!editingCell) return;
    const { signalId, field, raw } = editingCell;
    const target = baseSignals.find((s) => s.id === signalId);
    setEditingCell(null);
    if (!target) return;
    if (field === 'delta') {
      const val = parseFloat(raw.replace(',', '.'));
      if (!Number.isFinite(val)) return;
      const rounded = Number(val.toFixed(nucleus === '1H' ? 2 : 1));
      setManualOverrides((prev) => ({
        ...prev,
        [signalId]: { ...prev[signalId], delta: rounded },
      }));
    } else {
      const parts = raw
        .split(/[,;]+/)
        .map((p) => parseFloat(p.replace(',', '.').trim()))
        .filter((v) => Number.isFinite(v) && v > 0);
      const nextJs: NmrCoupling[] = parts.map((v, idx) => ({
        ...(target.js[idx] ?? { multiplicity: 'd' }),
        coupling: Number(v.toFixed(1)),
      }));
      setManualOverrides((prev) => ({
        ...prev,
        [signalId]: { ...prev[signalId], js: nextJs },
      }));
    }
  };

  const defaultRange = useMemo(() => {
    const allForRange = giaoData && giaoMode === 'overlay' && giaoSignals.length > 0
      ? [...signals, ...giaoSignals]
      : signals;
    return getDefaultRange(nucleus, allForRange);
  }, [nucleus, signals, giaoData, giaoMode, giaoSignals]);
  const viewMin = zoomRange?.min ?? defaultRange.minPpm;
  const viewMax = zoomRange?.max ?? defaultRange.maxPpm;
  const viewSpan = Math.max(0.05, viewMax - viewMin);

  const c13IntensityFactors = useMemo(() => {
    if (nucleus !== '13C' || c13DeptMode !== 'off') return undefined;
    if (mixtureResult) {
      const base = showC13Noe ? buildC13IntensityFactors(drawing, signals) : {};
      const out: Record<string, number> = {};
      for (const s of signals) {
        const noe = showC13Noe ? (base[s.id] ?? 1) : 1;
        out[s.id] = noe * (s.intensityFactor ?? 1);
      }
      return out;
    }
    return showC13Noe ? buildC13IntensityFactors(drawing, signals) : undefined;
  }, [nucleus, showC13Noe, c13DeptMode, drawing, signals, mixtureResult]);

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

  const giaoOverlaySpectrum = useMemo(() => {
    if (!giaoData || giaoMode !== 'overlay' || giaoSignals.length === 0) return null;
    return simulateNmrSpectrum({
      nucleus,
      signals: giaoSignals,
      frequencyMHz: frequency,
      lineWidthHz,
      minPpm: defaultRange.minPpm,
      maxPpm: defaultRange.maxPpm,
      applyC13Noe: false,
      enableRoofing: false,
    });
  }, [giaoData, giaoMode, giaoSignals, nucleus, frequency, lineWidthHz, defaultRange.minPpm, defaultRange.maxPpm]);

  const giaoMetrics = useMemo(() => {
    if (!giaoData || giaoMode !== 'overlay' || giaoSignals.length === 0 || signals.length === 0) return null;
    return computeShiftMetrics(signals.map((s) => s.delta), giaoSignals.map((s) => s.delta));
  }, [giaoData, giaoMode, giaoSignals, signals]);

  const expParsedShifts = useMemo(() => parseExperimentalShiftList(expInput), [expInput]);
  const expMetrics = useMemo(() => {
    if (expParsedShifts.length === 0 || signals.length === 0) return null;
    return computeShiftMetrics(signals.map((s) => s.delta), expParsedShifts);
  }, [expParsedShifts, signals]);

  const impurityOverlay = useMemo(() => {
    if (!showSolventMultiplet && selectedImpurities.length === 0) return null;
    if (nucleus !== '1H' && nucleus !== '13C') return null;
    return buildSolventImpurityOverlay({
      nucleus,
      solvent,
      includeResidualMultiplet: showSolventMultiplet,
      impurityIds: selectedImpurities,
      frequencyMHz: frequency,
      lineWidthHz,
      minPpm: viewMin,
      maxPpm: viewMax,
    });
  }, [showSolventMultiplet, selectedImpurities, nucleus, solvent, frequency, lineWidthHz, viewMin, viewMax]);

  const solventMeta = NMR_SOLVENTS[solvent];
  const residualPpm = nucleus === '1H' ? solventMeta.residual1H : nucleus === '13C' ? solventMeta.residual13C : 0;
  const showResidualMarker = residualPpm > 0
    && !showSolventMultiplet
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

  const giaoOverlayPath = useMemo(() => {
    if (!giaoOverlaySpectrum) return '';
    const pad = viewSpan * 0.05;
    const pts = giaoOverlaySpectrum.points.filter((p) => p.x >= viewMin - pad && p.x <= viewMax + pad);
    if (pts.length < 2) return '';
    return pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${xOfPpm(p.x).toFixed(2)},${yOfIntensity(p.y * 0.85).toFixed(2)}`)
      .join(' ');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [giaoOverlaySpectrum, viewMin, viewMax, viewSpan, nucleus, showIntegrals, c13DeptMode]);

  const impurityOverlayPath = useMemo(() => {
    if (!impurityOverlay || impurityOverlay.points.length < 2) return '';
    return impurityOverlay.points
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${xOfPpm(p.x).toFixed(2)},${yOfIntensity(p.y).toFixed(2)}`)
      .join(' ');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [impurityOverlay, viewMin, viewMax, nucleus, showIntegrals, c13DeptMode]);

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

  const snapPpmToPeak = (rawPpm: number): number => {
    const rawX = xOfPpm(rawPpm);
    let bestPpm = rawPpm;
    let bestPx = 7;
    for (const sp of spectrum.subPeaks) {
      if (sp.ppm < viewMin || sp.ppm > viewMax) continue;
      const distPx = Math.abs(xOfPpm(sp.ppm) - rawX);
      if (distPx < bestPx) {
        bestPx = distPx;
        bestPpm = sp.ppm;
      }
    }
    return bestPpm;
  };

  const handlePointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    const x = svgClientToLocalX(e.clientX);
    e.currentTarget.setPointerCapture(e.pointerId);
    if (rulerMode || e.shiftKey) {
      const p = snapPpmToPeak(ppmOfX(x));
      setRulerDragging(true);
      setRulerSpan({ startPpm: p, endPpm: p });
      return;
    }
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
    if (rulerDragging) {
      const p = snapPpmToPeak(ppmOfX(x));
      setRulerSpan((prev) => (prev ? { ...prev, endPpm: p } : null));
      return;
    }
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
    if (rulerDragging) {
      setRulerDragging(false);
      setRulerSpan((prev) => {
        if (!prev) return null;
        return Math.abs(prev.endPpm - prev.startPpm) * frequency < 0.05 ? null : prev;
      });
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
          <div className={`nmr-toolbar-row${effectiveEngine === 'offline' ? ' nmr-row-spread' : ''}`}>
            <div className="nmr-seg">
              <button
                type="button"
                className={view2dMode === '1d' && nucleus === '1H' ? 'active' : ''}
                onClick={() => { setView2dMode('1d'); handleNucleusChange('1H'); }}
              >
                ¹H
              </button>
              <button
                type="button"
                className={view2dMode === '1d' && nucleus === '13C' ? 'active' : ''}
                onClick={() => { setView2dMode('1d'); handleNucleusChange('13C'); }}
              >
                ¹³C
              </button>
              {ENABLE_HETERONUCLEI_UI && (
                <>
                  <button
                    type="button"
                    className={view2dMode === '1d' && nucleus === '19F' ? 'active' : ''}
                    title={bi(lang, 'Espectro ¹⁹F RMN (ref. CFCl₃ = 0 ppm)', '¹⁹F NMR spectrum (ref. CFCl₃ = 0 ppm)')}
                    onClick={() => { setView2dMode('1d'); handleNucleusChange('19F'); }}
                  >
                    ¹⁹F
                  </button>
                  <button
                    type="button"
                    className={view2dMode === '1d' && nucleus === '31P' ? 'active' : ''}
                    title={bi(lang, 'Espectro ³¹P{¹H} RMN (ref. H₃PO₄ 85% = 0 ppm)', '³¹P{¹H} NMR spectrum (ref. 85% H₃PO₄ = 0 ppm)')}
                    onClick={() => { setView2dMode('1d'); handleNucleusChange('31P'); }}
                  >
                    ³¹P
                  </button>
                </>
              )}
              <button
                type="button"
                className={view2dMode !== '1d' ? 'active' : ''}
                title={bi(
                  lang,
                  'Mapas 2D esquemáticos — COSY, NOESY (espacial), HSQC (¹J) y HMBC (²J/³J)',
                  'Schematic 2D maps — COSY, NOESY (through-space), HSQC (¹J), and HMBC (²J/³J)',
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

          {solvent === 'D2O' && effectiveEngine === 'offline' && (
            <label
              className="nmr-ctrl nmr-ph-select"
              title={bi(
                lang,
                'Estado de protonación en D₂O: DCl/TFA protona aminas/piridinas (+δ), NaOD desprotona ácidos y fenoles (−δ)',
                'Protonation state in D₂O: DCl/TFA protonates amines/pyridines (+δ), NaOD deprotonates acids & phenols (−δ)',
              )}
            >
              <span>pH (D₂O)</span>
              <select value={phMode} onChange={(e) => setPhMode(e.target.value as NmrPhMode)}>
                <option value="neutral">{bi(lang, 'Neutro', 'Neutral')}</option>
                <option value="acidic">{bi(lang, 'Ácido (DCl)', 'Acidic (DCl)')}</option>
                <option value="basic">{bi(lang, 'Básico (NaOD)', 'Basic (NaOD)')}</option>
              </select>
            </label>
          )}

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
          {effectiveEngine === 'offline' && !mixtureMode && (nucleus === '1H' || nucleus === '13C' || view2dMode !== '1d') && (
            <label
              className="nmr-check"
              title={bi(
                lang,
                'Geometría 3D MMFF94: ecuación de Karplus (Haasnoot–Altona) para ³J en anillos, axial vs ecuatorial en ciclos de 6, apantallamiento γ-gauche en ¹³C y NOESY 3D (r⁻⁶)',
                '3D MMFF94 geometry: Haasnoot–Altona Karplus ³J in rings, axial vs equatorial in 6-rings, ¹³C γ-gauche shielding, and 3D r⁻⁶ NOESY',
              )}
            >
              <input
                type="checkbox"
                checked={enable3dKarplus}
                onChange={(e) => setEnable3dKarplus(e.target.checked)}
              />
              <span>3D Karplus</span>
            </label>
          )}
          </div>

          <div className="nmr-toolbar-row">
            <div className="nmr-toolbar-left-tools">
              <div
                className="nmr-seg nmr-engine"
                title={
                  offlineMode
                    ? bi(lang, 'Bloqueado en local porque el modo avión está activo', 'Locked to local while airplane mode is active')
                    : isLocalOnlyNucleus
                      ? bi(lang, '¹⁹F y ³¹P se calculan siempre con el motor local', '¹⁹F and ³¹P always run on the local engine')
                      : undefined
                }
              >
                <button
                  type="button"
                  className={effectiveEngine === 'online' ? 'active' : ''}
                  disabled={offlineMode || isLocalOnlyNucleus}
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

              {view2dMode === '1d' && (() => {
                const advCount =
                  ((nucleus === '1H' || nucleus === '13C') && (showSolventMultiplet || selectedImpurities.length > 0) ? 1 : 0) +
                  (giaoData ? 1 : 0) +
                  (rulerMode || rulerSpan ? 1 : 0) +
                  (expMetrics ? 1 : 0) +
                  (mixtureMode && components.length >= 2 && effectiveEngine === 'offline' ? 1 : 0);
                return (
                  <div className={`nmr-adv-wrap ${advancedOpen ? 'open' : ''}`}>
                    <button
                      type="button"
                      className={`outline-btn nmr-compact-btn nmr-adv-toggle ${advancedOpen || advCount > 0 ? 'active' : ''}`}
                      aria-expanded={advancedOpen}
                      title={bi(
                        lang,
                        'Mostrar u ocultar herramientas avanzadas (impurezas, GIAO DFT, regla ΔHz, comparar experimental, mezcla)',
                        'Show or hide advanced tools (impurities, GIAO DFT, ΔHz ruler, compare exp., mixture)',
                      )}
                      onClick={() => {
                        setAdvancedOpen((o) => {
                          if (o) {
                            setImpurityMenuOpen(false);
                            setExpCompareOpen(false);
                          }
                          return !o;
                        });
                      }}
                    >
                      <span>{bi(lang, 'Avanzado', 'Advanced')}{!advancedOpen && advCount > 0 ? ` (${advCount})` : ''}</span>
                      <svg className="nmr-adv-chevron" width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                        <path d="M4.5 2.5L8 6L4.5 9.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </button>
                    {advancedOpen && (
                      <div className="nmr-adv-slider">
                        {(nucleus === '1H' || nucleus === '13C') && (
                          <div className="nmr-pop-wrap" ref={impurityWrapRef}>
                            <button
                              type="button"
                              className={`outline-btn nmr-compact-btn ${(showSolventMultiplet || selectedImpurities.length > 0) ? 'active' : ''}`}
                              title={bi(lang, 'Superponer pico residual real del disolvente e impurezas de laboratorio (Gottlieb 1997)', 'Overlay real deuterated solvent multiplet and Gottlieb lab impurities')}
                              onClick={() => setImpurityMenuOpen((o) => !o)}
                            >
                              {bi(lang, 'Impurezas', 'Impurities')}
                              {(showSolventMultiplet || selectedImpurities.length > 0)
                                ? ` (${(showSolventMultiplet ? 1 : 0) + selectedImpurities.length})`
                                : ''}
                            </button>
                            {impurityMenuOpen && (
                              <div className="nmr-impurity-popover">
                                <div className="nmr-imp-head">
                                  <span>{bi(lang, 'Disolvente e impurezas (Gottlieb)', 'Solvent & lab impurities')}</span>
                                  {(showSolventMultiplet || selectedImpurities.length > 0) && (
                                    <button
                                      type="button"
                                      className="nmr-link-btn"
                                      onClick={() => { setShowSolventMultiplet(false); setSelectedImpurities([]); }}
                                    >
                                      {bi(lang, 'Limpiar', 'Clear')}
                                    </button>
                                  )}
                                </div>
                                <label className="nmr-imp-item strong">
                                  <input
                                    type="checkbox"
                                    checked={showSolventMultiplet}
                                    onChange={(e) => setShowSolventMultiplet(e.target.checked)}
                                  />
                                  <span>{bi(lang, `Pico residual ${solventMeta.label} (multiplete real)`, `Real ${solventMeta.label} residual multiplet`)}</span>
                                </label>
                                <div className="nmr-imp-grid">
                                  {LAB_IMPURITIES.map((imp) => (
                                    <label key={imp.id} className="nmr-imp-item">
                                      <input
                                        type="checkbox"
                                        checked={selectedImpurities.includes(imp.id)}
                                        onChange={() => toggleImpurity(imp.id)}
                                      />
                                      <span>{bi(lang, imp.nameEs, imp.nameEn)}</span>
                                    </label>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        <input
                          ref={giaoFileRef}
                          type="file"
                          accept=".log,.out,.txt"
                          style={{ display: 'none' }}
                          onChange={(e) => {
                            handleGiaoFile(e.target.files?.[0] ?? null);
                            e.target.value = '';
                          }}
                        />
                        <button
                          type="button"
                          className={`outline-btn nmr-compact-btn ${giaoData ? 'active' : ''}`}
                          title={bi(lang, 'Importar tensores de apantallamiento GIAO DFT desde Gaussian (.log/.out) u ORCA (.out)', 'Import DFT GIAO shielding tensors from Gaussian (.log/.out) or ORCA (.out)')}
                          onClick={() => giaoFileRef.current?.click()}
                        >
                          GIAO DFT
                        </button>
                        <button
                          type="button"
                          className={`outline-btn nmr-compact-btn ${rulerMode || rulerSpan ? 'active' : ''}`}
                          title={bi(lang, 'Regla interactiva de acoplamiento J en Hz (también funciona con Shift+arrastrar)', 'Interactive J-coupling caliper in Hz (also works via Shift+drag)')}
                          onClick={() => {
                            setRulerMode((m) => {
                              if (m) setRulerSpan(null);
                              return !m;
                            });
                          }}
                        >
                          ΔHz
                        </button>
                        <div className="nmr-pop-wrap" ref={expWrapRef}>
                          <button
                            type="button"
                            className={`outline-btn nmr-compact-btn ${expMetrics ? 'active' : ''}`}
                            title={bi(lang, 'Pegar desplazamientos experimentales para calcular MAE, RMSE, CMAE y R²', 'Paste experimental shifts to compute MAE, RMSE, CMAE, and R²')}
                            onClick={() => setExpCompareOpen((o) => !o)}
                          >
                            {bi(lang, 'Comparar exp.', 'Compare exp.')}
                            {expMetrics ? ` (${expMetrics.mae.toFixed(nucleus === '1H' ? 2 : 1)})` : ''}
                          </button>
                          {expCompareOpen && (
                            <div className="nmr-exp-compare-popover">
                              <div className="nmr-imp-head">
                                <span>{bi(lang, `Validación cuantitativa (${nucleus})`, `Quantitative benchmark (${nucleus})`)}</span>
                                {expInput && (
                                  <button type="button" className="nmr-link-btn" onClick={() => setExpInput('')}>
                                    {bi(lang, 'Limpiar', 'Clear')}
                                  </button>
                                )}
                              </div>
                              <textarea
                                className="nmr-exp-textarea"
                                rows={3}
                                value={expInput}
                                onChange={(e) => setExpInput(e.target.value)}
                                placeholder={bi(
                                  lang,
                                  'Pega picos experimentales o texto ACS, ej.: 7.26, 6.91, 3.79 o 7.28 (d, 2H), 3.81 (s, 3H)',
                                  'Paste experimental shifts or ACS text, e.g. 7.26, 6.91, 3.79 or 7.28 (d, 2H), 3.81 (s, 3H)',
                                )}
                              />
                              {expMetrics ? (
                                <>
                                  <div className="nmr-metrics-strip">
                                    <span><b>MAE</b> {expMetrics.mae.toFixed(nucleus === '1H' ? 2 : 1)}</span>
                                    <span><b>RMSE</b> {expMetrics.rmse.toFixed(nucleus === '1H' ? 2 : 1)}</span>
                                    <span><b>CMAE</b> {expMetrics.cmae.toFixed(nucleus === '1H' ? 2 : 1)}</span>
                                    <span><b>R²</b> {expMetrics.rSquared.toFixed(4)}</span>
                                    <span><b>Max</b> {expMetrics.maxError.toFixed(nucleus === '1H' ? 2 : 1)}</span>
                                  </div>
                                  <div className="nmr-metrics-pairs">
                                    {expMetrics.pairs.slice(0, 8).map((p, i) => (
                                      <div key={i} className="nmr-metric-pair-row">
                                        <span>{p.calc.toFixed(nucleus === '1H' ? 2 : 1)}</span>
                                        <span>vs {p.exp.toFixed(nucleus === '1H' ? 2 : 1)}</span>
                                        <span className={Math.abs(p.diff) <= (nucleus === '1H' ? 0.25 : 2.5) ? 'ok' : 'warn'}>
                                          {p.diff >= 0 ? '+' : ''}{p.diff.toFixed(nucleus === '1H' ? 2 : 1)}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                </>
                              ) : (
                                <div className="nmr-breakdown-empty">
                                  {bi(lang, 'Introduce al menos 1 desplazamiento en ppm para emparejar automáticamente.', 'Enter at least 1 shift in ppm for automatic optimal matching.')}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                        {components.length >= 2 && effectiveEngine === 'offline' && (
                          <button
                            type="button"
                            className={`outline-btn nmr-compact-btn ${mixtureMode ? 'active' : ''}`}
                            title={bi(lang, 'Simular crudo de reacción / mezcla con fracciones molares ajustables por componente', 'Simulate reaction crude / mixture with adjustable molar fractions per component')}
                            onClick={() => setMixtureMode((m) => !m)}
                          >
                            {bi(lang, `Mezcla (${components.length})`, `Mixture (${components.length})`)}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}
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
        {giaoError && (
          <div className="nmr-banner warn">
            <span>{giaoError}</span>
            <button type="button" onClick={() => setGiaoError(null)}>×</button>
          </div>
        )}
        {giaoData && (
          <div className="nmr-banner info nmr-giao-bar">
            <span>
              <strong>GIAO ({giaoData.parsed.software === 'orca' ? 'ORCA' : 'Gaussian'})</strong>
              {' · '}{giaoData.filename}{' · '}
              {giaoSignals.length} {bi(lang, 'señales', 'signals')} ({nucleus})
              {giaoMetrics && (
                <span className="nmr-giao-metrics">
                  {' · '}MAE {giaoMetrics.mae.toFixed(nucleus === '1H' ? 2 : 1)} · RMSE {giaoMetrics.rmse.toFixed(nucleus === '1H' ? 2 : 1)} · R² {giaoMetrics.rSquared.toFixed(4)}
                </span>
              )}
            </span>
            <div className="nmr-giao-controls">
              <label>
                <span>σ<sub>ref</sub> ({GIAO_REFERENCE_DEFAULTS[nucleus].refName}):</span>
                <input
                  type="number"
                  step="0.05"
                  value={giaoSigmaRef}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (Number.isFinite(v)) setGiaoSigmaRef(v);
                  }}
                />
              </label>
              <div className="nmr-seg">
                <button
                  type="button"
                  className={giaoMode === 'overlay' ? 'active' : ''}
                  onClick={() => setGiaoMode('overlay')}
                >
                  {bi(lang, 'Superponer', 'Overlay')}
                </button>
                <button
                  type="button"
                  className={giaoMode === 'replace' ? 'active' : ''}
                  onClick={() => setGiaoMode('replace')}
                >
                  {bi(lang, 'Solo GIAO', 'GIAO only')}
                </button>
              </div>
              <button type="button" onClick={() => setGiaoData(null)}>
                {bi(lang, 'Quitar', 'Clear')}
              </button>
            </div>
          </div>
        )}
        {mixtureMode && components.length >= 2 && effectiveEngine === 'offline' && (
          <div className="nmr-mixture-bar">
            <span className="nmr-mix-title">{bi(lang, 'Crudo / Mezcla (% mol):', 'Crude / Mixture (mol %):')}</span>
            <div className="nmr-mix-list">
              {components.map((comp, idx) => {
                const frac = mixtureResult?.normalizedFractions[idx] ?? (1 / components.length);
                const pct = Math.round(frac * 100);
                return (
                  <label key={comp.index} className="nmr-mix-row">
                    <i className="nmr-comp-dot" style={{ background: comp.color }} />
                    <span className="nmr-mix-formula">{comp.formula}</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={mixtureRatios[idx] ?? 50}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setMixtureRatios((prev) => prev.map((r, i) => (i === idx ? val : r)));
                      }}
                    />
                    <span className="nmr-mix-pct">{pct}%</span>
                  </label>
                );
              })}
            </div>
            <button
              type="button"
              className="nmr-link-btn"
              onClick={() => setMixtureRatios(components.map(() => Math.round(100 / components.length)))}
            >
              {bi(lang, 'Igualar', 'Equal')}
            </button>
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

        {/* Top: Interactive SVG Spectrum (or lazy 2D COSY/NOESY/HSQC/HMBC view) */}
        <div className="nmr-spectrum-card">
          {view2dMode !== '1d' ? (
            <Suspense fallback={<div style={{ padding: 24, textAlign: 'center', fontSize: 12, opacity: 0.7 }}>{bi(lang, 'Cargando vista 2D…', 'Loading 2D view…')}</div>}>
              <Nmr2dView
                lang={lang}
                drawing={drawing}
                molfile={molfile}
                solvent={solvent}
                mode={view2dMode}
                title={title}
                conformer3d={conformer3d}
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
                  : nucleus === '19F'
                    ? '¹⁹F'
                    : nucleus === '31P'
                      ? '³¹P{¹H}'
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
                  : giaoData && giaoMode === 'replace'
                    ? `GIAO DFT (${giaoData.parsed.software === 'orca' ? 'ORCA' : 'Gaussian'})`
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
                      ? `Total: ${totalIntegrated} H`
                      : nucleus === '19F'
                        ? `Total: ${totalIntegrated} F`
                        : nucleus === '31P'
                          ? `Total: ${totalIntegrated} P`
                          : `Total: ${totalIntegrated} C`}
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
              <span className="nmr-zoom-hint">
                {rulerMode
                  ? bi(lang, 'Arrastra para medir ΔHz', 'Drag to measure ΔHz')
                  : bi(lang, 'Arrastra zoom · Shift+arrastra ΔHz', 'Drag zoom · Shift+drag ΔHz')}
              </span>
              {rulerSpan && (
                <button type="button" className="nmr-reset-btn" onClick={() => setRulerSpan(null)}>
                  {bi(lang, 'Quitar regla', 'Clear ruler')}
                </button>
              )}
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
            className={`nmr-svg ${monoStyle ? 'mono' : ''} ${rulerMode ? 'ruler-cursor' : ''}`}
            viewBox={`0 0 ${SVG_W} ${SVG_H}`}
            onWheel={handleWheel}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={() => { setHoveredSignalId(null); setDragSel(null); setRulerDragging(false); }}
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

            {/* Solvent residual multiplet + Gottlieb lab impurities overlay */}
            {impurityOverlayPath && (
              <g clipPath="url(#nmr-modal-plot-clip)">
                <path className="nmr-impurity-curve" d={impurityOverlayPath} fill="none" />
              </g>
            )}
            {impurityOverlay && impurityOverlay.markers.map((m, idx) => {
              if (m.ppm < viewMin || m.ppm > viewMax) return null;
              const mx = xOfPpm(m.ppm);
              return (
                <text
                  key={`imp-${m.label}-${idx}`}
                  className="nmr-impurity-label"
                  x={mx}
                  y={PAD_T + 10}
                  textAnchor="middle"
                >
                  {m.label}
                </text>
              );
            })}

            {/* GIAO DFT overlay comparison curve */}
            {giaoOverlayPath && (
              <g clipPath="url(#nmr-modal-plot-clip)">
                <path className="nmr-giao-curve" d={giaoOverlayPath} fill="none" />
              </g>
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

            {/* MestReNova-style interactive J-ruler (Hz caliper) */}
            {rulerSpan && (() => {
              const dPpm = Math.abs(rulerSpan.endPpm - rulerSpan.startPpm);
              const dHz = dPpm * frequency;
              if (dHz < 0.04) return null;
              const rx1 = Math.max(PAD_L, Math.min(SVG_W - PAD_R, xOfPpm(rulerSpan.startPpm)));
              const rx2 = Math.max(PAD_L, Math.min(SVG_W - PAD_R, xOfPpm(rulerSpan.endPpm)));
              const midX = Math.max(PAD_L + 78, Math.min(SVG_W - PAD_R - 78, (rx1 + rx2) / 2));
              const barY = PAD_T + 20;
              const label = `Δδ = ${dPpm.toFixed(nucleus === '1H' ? 3 : 2)} ppm · J = ${dHz.toFixed(1)} Hz`;
              const pillW = Math.max(136, label.length * 6.1 + 14);
              return (
                <g className="nmr-ruler-group" pointerEvents="none">
                  <line className="nmr-ruler-guide" x1={rx1} y1={barY} x2={rx1} y2={PAD_T + PLOT_H} />
                  <line className="nmr-ruler-guide" x1={rx2} y1={barY} x2={rx2} y2={PAD_T + PLOT_H} />
                  <line className="nmr-ruler-bar" x1={rx1} y1={barY} x2={rx2} y2={barY} />
                  <line className="nmr-ruler-bar" x1={rx1} y1={barY - 5} x2={rx1} y2={barY + 5} />
                  <line className="nmr-ruler-bar" x1={rx2} y1={barY - 5} x2={rx2} y2={barY + 5} />
                  <rect
                    className="nmr-ruler-pill"
                    x={midX - pillW / 2}
                    y={barY - 17}
                    width={pillW}
                    height={16}
                    rx={4}
                  />
                  <text className="nmr-ruler-label" x={midX} y={barY - 6} textAnchor="middle">
                    {label}
                  </text>
                </g>
              );
            })()}

            {/* Empty / loading state text */}
            {!loading && signals.length === 0 && (
              <text className="nmr-empty-text" x={SVG_W / 2} y={PAD_T + PLOT_H / 2} textAnchor="middle">
                {nucleus === '1H'
                  ? bi(lang, 'No se detectaron protones (H) en esta estructura.', 'No protons (H) detected in this structure.')
                  : nucleus === '19F'
                    ? bi(lang, 'No se detectaron átomos de flúor (F) en esta estructura.', 'No fluorine (F) atoms detected in this structure.')
                    : nucleus === '31P'
                      ? bi(lang, 'No se detectaron átomos de fósforo (P) en esta estructura.', 'No phosphorus (P) atoms detected in this structure.')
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
                  <span
                    className="nmr-total-badge"
                    title={
                      nucleus === '1H'
                        ? bi(lang, 'Suma total de protones integrados', 'Sum of integrated protons')
                        : nucleus === '19F'
                          ? bi(lang, 'Número total de núcleos ¹⁹F', 'Total ¹⁹F nuclei')
                          : nucleus === '31P'
                            ? bi(lang, 'Número total de núcleos ³¹P', 'Total ³¹P nuclei')
                            : bi(lang, 'Número total de carbonos asignados', 'Total assigned carbons')
                    }
                  >
                    {nucleus === '1H'
                      ? `Σ ${totalIntegrated}H`
                      : nucleus === '19F'
                        ? `Σ ${totalIntegrated}F`
                        : nucleus === '31P'
                          ? `Σ ${totalIntegrated}P`
                          : `Σ ${totalIntegrated}C`}
                  </span>
                )}
                {hasManualEdits && (
                  <button
                    type="button"
                    className="nmr-link-btn"
                    title={bi(lang, 'Descartar ediciones manuales de δ y J', 'Reset manual δ and J edits')}
                    onClick={() => { setManualOverrides({}); setEditingCell(null); }}
                  >
                    {bi(lang, 'Restablecer', 'Reset')}
                  </button>
                )}
              </div>
              <small>{bi(lang, 'Clic en δ o J para editar', 'Click δ or J to edit')}</small>
            </div>
            <div className="nmr-table-wrap" onScroll={() => setBreakdownPopover((p) => (p?.pinned ? p : null))}>
              {(() => {
                const hasAnyJs = signals.some((s) => s.js.length > 0);
                const showJCol = nucleus === '1H' || hasAnyJs;
                const showConfCol = signals.some((s) => Boolean(s.confidence));
                const colCount = 3 + (showJCol ? 1 : 0) + (nucleus === '1H' ? 1 : 0) + (showConfCol ? 1 : 0);
                return (
              <table className="nmr-table">
                <thead>
                  <tr>
                    <th>δ (ppm)</th>
                    <th>{bi(lang, 'Mult.', 'Mult.')}</th>
                    {showJCol && <th>J (Hz)</th>}
                    {nucleus === '1H' && <th>Int.</th>}
                    {showConfCol && <th>{bi(lang, 'Conf.', 'Conf.')}</th>}
                    <th>{bi(lang, 'Átomos', 'Atoms')}</th>
                  </tr>
                </thead>
                <tbody>
                  {signals.length === 0 ? (
                    <tr>
                      <td colSpan={colCount} className="nmr-table-empty">
                        {loading ? bi(lang, 'Calculando…', 'Calculating…') : bi(lang, 'Sin señales', 'No signals')}
                      </td>
                    </tr>
                  ) : signals.map((s) => {
                    const active = activeSignalIds.has(s.id);
                    const jStr = s.js.length
                      ? s.js.map(formatCouplingDisplay).join(', ')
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
                    const isEdited = Boolean(manualOverrides[s.id]);
                    const rowClass = [
                      active ? 'active' : '',
                      deptActive && deptSign === 0 ? 'nmr-dept-suppressed' : '',
                      isEdited ? 'nmr-row-edited' : '',
                    ].filter(Boolean).join(' ');
                    const conf = s.confidence;
                    const isPinnedThis = breakdownPopover?.pinned && breakdownPopover.signal.id === s.id;
                    const isEditingDelta = editingCell?.signalId === s.id && editingCell.field === 'delta';
                    const isEditingJ = editingCell?.signalId === s.id && editingCell.field === 'j';
                    return (
                      <tr
                        key={s.id}
                        className={rowClass}
                        onPointerEnter={() => setHoveredSignalId(s.id)}
                        onPointerLeave={() => setHoveredSignalId(null)}
                      >
                        <td
                          className="num nmr-editable-cell"
                          title={bi(lang, 'Clic para editar δ (ppm)', 'Click to edit δ (ppm)')}
                          onClick={() => {
                            if (!isEditingDelta) {
                              setEditingCell({ signalId: s.id, field: 'delta', raw: s.delta.toFixed(nucleus === '1H' ? 2 : 1) });
                            }
                          }}
                        >
                          {isEditingDelta ? (
                            <input
                              type="text"
                              className="nmr-inline-input"
                              autoFocus
                              value={editingCell.raw}
                              onChange={(e) => setEditingCell({ ...editingCell, raw: e.target.value })}
                              onBlur={commitInlineEdit}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitInlineEdit();
                                else if (e.key === 'Escape') setEditingCell(null);
                              }}
                            />
                          ) : (
                            <>
                              {mixtureResult?.signalComponentMap[s.id] && (
                                <i
                                  className="nmr-comp-dot inline"
                                  style={{ background: mixtureResult.signalComponentMap[s.id].color }}
                                  title={`${mixtureResult.signalComponentMap[s.id].formula} (${mixtureResult.signalComponentMap[s.id].molarPct}%)`}
                                />
                              )}
                              <b>{s.delta.toFixed(nucleus === '1H' ? 2 : 1)}</b>
                            </>
                          )}
                        </td>
                        <td>{s.multiplicity || 's'}{s.exchangeable ? '*' : ''}</td>
                        {showJCol && (
                          <td
                            className="num nmr-editable-cell"
                            title={bi(lang, 'Clic para editar constantes J (Hz, separadas por coma)', 'Click to edit J couplings (Hz, comma-separated)')}
                            onClick={() => {
                              if (!isEditingJ) {
                                setEditingCell({
                                  signalId: s.id,
                                  field: 'j',
                                  raw: s.js.map((j) => j.coupling.toFixed(1)).join(', '),
                                });
                              }
                            }}
                          >
                            {isEditingJ ? (
                              <input
                                type="text"
                                className="nmr-inline-input j"
                                autoFocus
                                value={editingCell.raw}
                                onChange={(e) => setEditingCell({ ...editingCell, raw: e.target.value })}
                                onBlur={commitInlineEdit}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') commitInlineEdit();
                                  else if (e.key === 'Escape') setEditingCell(null);
                                }}
                              />
                            ) : jStr}
                          </td>
                        )}
                        {nucleus === '1H' && (
                          <td className="num">
                            {mixtureResult && Math.abs(s.nbAtoms - Math.round(s.nbAtoms)) > 0.04
                              ? `${s.nbAtoms.toFixed(1)}H`
                              : `${Math.round(s.nbAtoms)}H`}
                          </td>
                        )}
                        {showConfCol && (
                          <td className="conf">
                            {conf ? (
                              <button
                                type="button"
                                className={`nmr-conf-badge ${conf} ${isPinnedThis ? 'pinned' : ''}`}
                                aria-label={bi(lang, `Confianza ${confidenceLabel(conf, lang)}: ver desglose`, `${confidenceLabel(conf, lang)} confidence: view breakdown`)}
                                title={s.breakdown?.join(' · ') || confidenceLabel(conf, lang)}
                                onMouseEnter={(e) => {
                                  if (!breakdownPopover?.pinned) {
                                    openBreakdownPopover(s, e.currentTarget, false);
                                  }
                                }}
                                onMouseLeave={() => {
                                  setBreakdownPopover((prev) => (prev && !prev.pinned ? null : prev));
                                }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (isPinnedThis) {
                                    setBreakdownPopover(null);
                                  } else {
                                    openBreakdownPopover(s, e.currentTarget, true);
                                  }
                                }}
                              >
                                <span className="nmr-conf-dot" aria-hidden="true" />
                                {confidenceLabel(conf, lang)}
                              </button>
                            ) : '—'}
                          </td>
                        )}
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
                );
              })()}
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

      {breakdownPopover && (
        <div
          className={`nmr-breakdown-popover ${breakdownPopover.y < 0 ? 'above' : 'below'}`}
          style={{
            left: `${breakdownPopover.x}px`,
            top: `${Math.abs(breakdownPopover.y)}px`,
          }}
          role="dialog"
          aria-label={bi(lang, 'Protocolo de cálculo de desplazamiento', 'Shift calculation breakdown')}
        >
          <div className="nmr-breakdown-head">
            <div className="nmr-breakdown-title">
              <strong>δ {breakdownPopover.signal.delta.toFixed(nucleus === '1H' ? 2 : 1)} ppm</strong>
              {breakdownPopover.signal.confidence && (
                <span className={`nmr-conf-pill ${breakdownPopover.signal.confidence}`}>
                  {confidenceLabel(breakdownPopover.signal.confidence, lang)}
                </span>
              )}
            </div>
            {breakdownPopover.pinned && (
              <button
                type="button"
                className="nmr-breakdown-close"
                onClick={() => setBreakdownPopover(null)}
                aria-label={bi(lang, 'Cerrar desglose', 'Close breakdown')}
              >
                ×
              </button>
            )}
          </div>
          <div className="nmr-breakdown-source">
            {sourceRuleLabel(breakdownPopover.signal.sourceRule, lang)}
          </div>
          {breakdownPopover.signal.breakdown && breakdownPopover.signal.breakdown.length > 0 ? (
            <ul className="nmr-breakdown-list">
              {breakdownPopover.signal.breakdown.map((line, idx) => (
                <li key={idx}>{line}</li>
              ))}
            </ul>
          ) : (
            <div className="nmr-breakdown-empty">
              {bi(lang, 'Sin pasos adicionales disponibles.', 'No additional breakdown steps available.')}
            </div>
          )}
        </div>
      )}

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
