import { Suspense, lazy, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react';
import type { Nmr2dKind } from '../chemistry/nmr2d';

const Nmr2dView = lazy(() => import('./Nmr2dView').then((m) => ({ default: m.Nmr2dView })));
import {
  NMR_SOLVENT_LIST,
  NMR_SOLVENTS,
  buildC13HCounts,
  buildC13IntensityFactors,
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
  formatPeakLabelMap,
  layoutHorizontalPeakLabels,
  type HorizontalPeakLabelInput,
} from '../chemistry/nmrFigureExport';
import { NmrMiniStructure } from './nmr/NmrMiniStructure';
import { NmrBreakdownPopover } from './nmr/NmrBreakdownPopover';
import { NmrSignalsTable } from './nmr/NmrSignalsTable';
import { NmrBanners } from './nmr/NmrBanners';
import { NmrToolbar } from './nmr/NmrToolbar';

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

import {
  ENABLE_HETERONUCLEI_UI,
  FREQ_OPTIONS,
  PAD_B,
  PAD_L,
  PAD_R,
  PAD_T,
  PLOT_H,
  PLOT_W,
  SVG_H,
  SVG_W,
  bi,
  computeTicks,
  defaultFreqForNucleus,
  formatTickLabel,
  type NmrModalLang as Lang,
} from './nmr/nmrModalUtils';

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
        <NmrToolbar
          lang={lang}
          view2dMode={view2dMode}
          nucleus={nucleus}
          frequency={frequency}
          solvent={solvent}
          solventLabel={solventMeta.label}
          phMode={phMode}
          lineWidthHz={lineWidthHz}
          showIntegrals={showIntegrals}
          showExchangeable={showExchangeable}
          firstOrderOnly={firstOrderOnly}
          c13DeptMode={c13DeptMode}
          showC13Noe={showC13Noe}
          enable3dKarplus={enable3dKarplus}
          effectiveEngine={effectiveEngine}
          offlineMode={offlineMode}
          isLocalOnlyNucleus={isLocalOnlyNucleus}
          prediction={prediction}
          mixtureMode={mixtureMode}
          componentsCount={components.length}
          advancedOpen={advancedOpen}
          showSolventMultiplet={showSolventMultiplet}
          selectedImpurities={selectedImpurities}
          impurityMenuOpen={impurityMenuOpen}
          impurityWrapRef={impurityWrapRef}
          giaoFileRef={giaoFileRef}
          hasGiaoData={Boolean(giaoData)}
          rulerMode={rulerMode}
          hasRulerSpan={Boolean(rulerSpan)}
          expWrapRef={expWrapRef}
          expCompareOpen={expCompareOpen}
          expInput={expInput}
          expMetrics={expMetrics}
          signalsCount={signals.length}
          copiedKey={copiedKey}
          onSelect1dNucleus={(n) => { setView2dMode('1d'); handleNucleusChange(n); }}
          onToggle2dMode={() => { setHovered2dAtoms([]); setView2dMode((m) => (m === '1d' ? 'hsqc' : '1d')); }}
          onChangeFrequency={setFrequency}
          onChangeSolvent={setSolvent}
          onChangePhMode={setPhMode}
          onChangeLineWidth={setLineWidthHz}
          onToggleIntegrals={setShowIntegrals}
          onToggleExchangeable={setShowExchangeable}
          onToggleFirstOrder={setFirstOrderOnly}
          onChangeDeptMode={setC13DeptMode}
          onToggleC13Noe={setShowC13Noe}
          onToggle3dKarplus={setEnable3dKarplus}
          onChangeEngine={setEngine}
          onToggleAdvanced={() => {
            setAdvancedOpen((o) => {
              if (o) {
                setImpurityMenuOpen(false);
                setExpCompareOpen(false);
              }
              return !o;
            });
          }}
          onToggleImpurityMenu={() => setImpurityMenuOpen((o) => !o)}
          onClearImpurities={() => { setShowSolventMultiplet(false); setSelectedImpurities([]); }}
          onToggleSolventMultiplet={setShowSolventMultiplet}
          onToggleImpurity={toggleImpurity}
          onGiaoFile={handleGiaoFile}
          onToggleRuler={() => {
            setRulerMode((m) => {
              if (m) setRulerSpan(null);
              return !m;
            });
          }}
          onToggleExpCompare={() => setExpCompareOpen((o) => !o)}
          onChangeExpInput={setExpInput}
          onToggleMixture={() => setMixtureMode((m) => !m)}
          onCopyAcs={handleCopyAcs}
          onOpenExport={() => setShowExportPreview(true)}
        />

        {/* Discreet notices */}
        <NmrBanners
          lang={lang}
          offlineMode={offlineMode}
          nucleus={nucleus}
          effectiveEngine={effectiveEngine}
          prediction={prediction}
          giaoError={giaoError}
          giaoData={giaoData}
          giaoSignals={giaoSignals}
          giaoMetrics={giaoMetrics}
          giaoSigmaRef={giaoSigmaRef}
          giaoMode={giaoMode}
          mixtureMode={mixtureMode}
          components={components}
          mixtureResult={mixtureResult}
          mixtureRatios={mixtureRatios}
          onClearGiaoError={() => setGiaoError(null)}
          onSetGiaoSigmaRef={setGiaoSigmaRef}
          onSetGiaoMode={setGiaoMode}
          onClearGiaoData={() => setGiaoData(null)}
          onSetMixtureRatios={setMixtureRatios}
          onRetryOnline={() => setRetryToken((n) => n + 1)}
        />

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
          <NmrMiniStructure
            lang={lang}
            drawing={drawing}
            signals={signals}
            activeAtomIndices={activeAtomIndices}
            onHoverAtom={setHoveredAtomIdx}
          />

          <NmrSignalsTable
            lang={lang}
            nucleus={nucleus}
            drawing={drawing}
            signals={signals}
            spectrum={spectrum}
            loading={loading}
            totalIntegrated={totalIntegrated}
            hasManualEdits={hasManualEdits}
            manualOverrides={manualOverrides}
            editingCell={editingCell}
            activeSignalIds={activeSignalIds}
            c13DeptMode={c13DeptMode}
            c13HCounts={c13HCounts}
            mixtureResult={mixtureResult}
            breakdownPopover={breakdownPopover}
            copiedKey={copiedKey}
            acsText={acsText}
            onResetManualEdits={() => { setManualOverrides({}); setEditingCell(null); }}
            onSetEditingCell={setEditingCell}
            onCommitInlineEdit={commitInlineEdit}
            onHoverSignal={setHoveredSignalId}
            onOpenBreakdown={openBreakdownPopover}
            onCloseBreakdown={(onlyUnpinned) => setBreakdownPopover((p) => (onlyUnpinned && p?.pinned ? p : null))}
            onCopyTable={handleCopyTable}
            onDownloadTable={handleDownloadTable}
          />
        </div>
      </div>

      {breakdownPopover && (
        <NmrBreakdownPopover
          lang={lang}
          nucleus={nucleus}
          popover={breakdownPopover}
          onClose={() => setBreakdownPopover(null)}
        />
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
