import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  NMR_EXPORT_PRESETS,
  NMR_FIG_W,
  buildNmrPublicationSvg,
  clampBoxPos,
  createDefaultFigureConfig,
  getActiveInsets,
  getFigureLayout,
  resolveSingleInsetBox,
  resolveStructureBox,
  suggestInsetRanges,
  type NmrExportFont,
  type NmrExportInset,
  type NmrExportPresetId,
  type NmrFigureConfig,
  type NmrIntegralStyle,
  type NmrPeakLabelStyle,
  type NmrStackMode,
  type NmrStackPanel,
} from '../chemistry/nmrFigureExport';
import {
  applyStyleSnapshot,
  extractStyleSnapshot,
  loadCustomNmrPresets,
  loadNmrExportPrefs,
  saveCustomNmrPresets,
  saveNmrExportPrefs,
  type NmrCustomPreset,
} from '../chemistry/nmrExportPrefs';
import {
  buildNmrJcampDx,
  buildPdfFromJpegBytes,
  buildTiffFromRgba,
  dataUrlToBytes,
  parseJcampDx,
  type ParsedJcampSpectrum,
} from '../chemistry/nmrFigureFormats';
import { buildC13HCounts, type NmrDrawing, type NmrNucleus, type NmrSignal } from '../chemistry/nmrPredictor';
import { simulateNmrSpectrum, type SimulatedSpectrum } from '../chemistry/nmrSimulator';

type Lang = 'es' | 'en';
type DragTarget = { kind: 'structure' } | { kind: 'inset'; id: string };

interface DragState {
  target: DragTarget;
  mode: 'move' | 'resize';
  startClientX: number;
  startClientY: number;
  origX: number;
  origY: number;
  origScale: number;
  w: number;
  h: number;
}

interface Props {
  lang?: Lang;
  title: string;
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
  startMono: boolean;
  onClose: () => void;
  onDownloadSvg: (filename: string, svgText: string) => void;
  onCopyText?: (text: string, label: string) => void;
}

function bi(lang: Lang, es: string, en: string): string {
  return lang === 'en' ? en : es;
}

export function NmrExportModal({
  lang = 'es',
  title,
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
  startMono,
  onClose,
  onDownloadSvg,
  onCopyText,
}: Props) {
  const defaultSub = nucleus === '13C' && spectrum.c13DeptMode === 'dept135'
    ? `DEPT-135 (${frequency} MHz, ${solventLabel})`
    : nucleus === '13C' && spectrum.c13DeptMode === 'dept90'
      ? `DEPT-90 (${frequency} MHz, ${solventLabel})`
      : `${nucleus === '1H' ? '¹H' : nucleus === '19F' ? '¹⁹F' : nucleus === '31P' ? '³¹P{¹H}' : '¹³C'} NMR (${frequency} MHz, ${solventLabel})`;
  const isDeptActive = nucleus === '13C' && Boolean(spectrum.c13DeptMode && spectrum.c13DeptMode !== 'off');
  const [config, setConfig] = useState<NmrFigureConfig>(() => {
    const base = createDefaultFigureConfig(title, defaultSub, Boolean(insetRange), startMono, insetRange, !isDeptActive);
    const saved = loadNmrExportPrefs();
    return saved ? applyStyleSnapshot(base, saved, true) : base;
  });
  const [exportRange, setExportRange] = useState<{ min: number; max: number }>(() => ({
    min: Number(viewMin.toFixed(nucleus === '1H' ? 2 : 1)),
    max: Number(viewMax.toFixed(nucleus === '1H' ? 2 : 1)),
  }));
  const [copiedLabel, setCopiedLabel] = useState<string | null>(null);
  const [copyingPng, setCopyingPng] = useState(false);
  const [openMenu, setOpenMenu] = useState<'copy' | 'download' | null>(null);
  const [presetsMenuOpen, setPresetsMenuOpen] = useState(false);
  const [customPresets, setCustomPresets] = useState<NmrCustomPreset[]>(() => loadCustomNmrPresets());
  const [activeCustomId, setActiveCustomId] = useState<string | null>(null);
  const [newPresetName, setNewPresetName] = useState('');
  const [stackMode, setStackMode] = useState<NmrStackMode>('single');
  const [overlay, setOverlay] = useState<ParsedJcampSpectrum | null>(null);
  const [overlayOffset, setOverlayOffset] = useState(0);
  const [overlayError, setOverlayError] = useState<string | null>(null);
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const footerRef = useRef<HTMLDivElement | null>(null);
  const presetsRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const insetSeqRef = useRef(1);

  useEffect(() => {
    saveNmrExportPrefs(config);
  }, [config]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (openMenu) {
          setOpenMenu(null);
        } else if (presetsMenuOpen) {
          setPresetsMenuOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose, openMenu, presetsMenuOpen]);

  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (footerRef.current && !footerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    window.addEventListener('mousedown', onPointerDown, true);
    return () => window.removeEventListener('mousedown', onPointerDown, true);
  }, [openMenu]);

  useEffect(() => {
    if (!presetsMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (presetsRef.current && !presetsRef.current.contains(e.target as Node)) {
        setPresetsMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown, true);
    return () => window.removeEventListener('mousedown', onPointerDown, true);
  }, [presetsMenuOpen]);

  const applyPreset = (id: NmrExportPresetId) => {
    const preset = NMR_EXPORT_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    setActiveCustomId(null);
    setConfig((prev) => ({
      ...prev,
      preset: preset.id,
      font: preset.font,
      curveColor: preset.curveColor,
      integralColor: preset.integralColor,
      peakLabelColor: preset.peakLabelColor,
      backgroundColor: preset.backgroundColor,
      textColor: preset.textColor,
      mutedColor: preset.mutedColor,
      lineWidth: preset.lineWidth,
      peakLabelStyle: preset.peakLabelStyle,
      showFrame: preset.showFrame,
      showGrid: preset.showGrid,
    }));
  };

  const handleSaveCustomPreset = () => {
    const name = newPresetName.trim().slice(0, 40);
    if (!name) return;
    const item: NmrCustomPreset = {
      id: `user-${Date.now().toString(36)}`,
      name,
      style: extractStyleSnapshot(config),
    };
    const next = [...customPresets, item];
    setCustomPresets(next);
    saveCustomNmrPresets(next);
    setActiveCustomId(item.id);
    setNewPresetName('');
  };

  const handleApplyCustomPreset = (preset: NmrCustomPreset) => {
    setConfig((prev) => applyStyleSnapshot(prev, preset.style, true));
    setActiveCustomId(preset.id);
    setPresetsMenuOpen(false);
  };

  const handleDeleteCustomPreset = (id: string) => {
    const next = customPresets.filter((p) => p.id !== id);
    setCustomPresets(next);
    saveCustomNmrPresets(next);
    if (activeCustomId === id) setActiveCustomId(null);
  };

  const handleOverlayFile = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const parsed = parseJcampDx(text);
      if (!parsed || parsed.points.length < 2) {
        setOverlay(null);
        setOverlayError(bi(lang, 'No se pudo leer un espectro JCAMP-DX válido.', 'Could not parse a valid JCAMP-DX spectrum.'));
        return;
      }
      setOverlayError(null);
      setOverlay({ ...parsed, title: parsed.title || file.name.replace(/\.[^.]+$/, '') });
    };
    reader.onerror = () => {
      setOverlayError(bi(lang, 'Error al leer el archivo.', 'Failed to read file.'));
    };
    reader.readAsText(file);
  };

  const patch = <K extends keyof NmrFigureConfig>(key: K, value: NmrFigureConfig[K]) => {
    setConfig((prev) => ({ ...prev, [key]: value }));
  };

  const isStack = nucleus === '13C' && stackMode !== 'single';
  const stackPanels = useMemo<NmrStackPanel[]>(() => {
    if (!isStack) return [];
    const c13HCounts = buildC13HCounts(drawing, signals);
    const makePanel = (label: string, deptMode: 'off' | 'dept135' | 'dept90'): NmrStackPanel => {
      const currentMode = spectrum.c13DeptMode ?? 'off';
      const panelSpec = currentMode === deptMode
        ? spectrum
        : simulateNmrSpectrum({
          nucleus: '13C',
          signals,
          frequencyMHz: spectrum.frequencyMHz,
          lineWidthHz: spectrum.lineWidthHz,
          minPpm: spectrum.minPpm,
          maxPpm: spectrum.maxPpm,
          c13DeptMode: deptMode,
          c13HCounts,
        });
      return { label, deptMode, spectrum: panelSpec };
    };
    const panels = [
      makePanel('¹³C{¹H}', 'off'),
      makePanel('DEPT-135', 'dept135'),
    ];
    if (stackMode === 'c13-dept135-90') {
      panels.push(makePanel('DEPT-90', 'dept90'));
    }
    return panels;
  }, [isStack, stackMode, drawing, signals, spectrum]);

  const suggestions = useMemo(() => suggestInsetRanges(signals, nucleus), [signals, nucleus]);
  const layout = useMemo(
    () => getFigureLayout(config, acsText, isStack ? stackPanels.length : 1),
    [config, acsText, isStack, stackPanels.length],
  );
  const activeViewMin = Math.min(exportRange.min, exportRange.max);
  const activeViewMax = Math.max(activeViewMin + (nucleus === '1H' ? 0.1 : 1.0), Math.max(exportRange.min, exportRange.max));
  const isZoomed = activeViewMin > spectrum.minPpm + 0.05 || activeViewMax < spectrum.maxPpm - 0.05;

  const activeInsets = useMemo(
    () => (isStack ? [] : getActiveInsets(config, insetRange, isZoomed)),
    [isStack, config, insetRange, isZoomed],
  );
  const insetRectEntries = useMemo(
    () => activeInsets.map((inset, idx) => ({ inset, rect: resolveSingleInsetBox(inset, layout, idx) })),
    [activeInsets, layout],
  );
  const structRect = useMemo(
    () => (config.showStructure && drawing.atoms.length > 0
      ? resolveStructureBox(config, spectrum, activeViewMin, activeViewMax, layout, insetRectEntries.map((e) => e.rect))
      : null),
    [config, drawing.atoms.length, spectrum, activeViewMin, activeViewMax, layout, insetRectEntries],
  );

  const svgText = useMemo(() => buildNmrPublicationSvg({
    lang,
    config,
    nucleus,
    frequency,
    solventLabel,
    residualPpm,
    sourceLabel,
    signals,
    spectrum,
    drawing,
    viewMin: activeViewMin,
    viewMax: activeViewMax,
    insetRange,
    acsText,
    stackPanels: isStack ? stackPanels : undefined,
    overlaySpectrum: overlay && !isStack
      ? { label: overlay.title, points: overlay.points, offset: overlayOffset }
      : null,
  }), [
    lang,
    config,
    nucleus,
    frequency,
    solventLabel,
    residualPpm,
    sourceLabel,
    signals,
    spectrum,
    drawing,
    activeViewMin,
    activeViewMax,
    insetRange,
    acsText,
    isStack,
    stackPanels,
    overlay,
    overlayOffset,
  ]);

  const figH = layout.H;
  const pxW = NMR_FIG_W * config.pngScale;
  const pxH = figH * config.pngScale;
  const previewDataUrl = useMemo(
    () => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`,
    [svgText],
  );

  const addInset = (min: number, max: number) => {
    insetSeqRef.current += 1;
    const id = `inset-${insetSeqRef.current}`;
    const lo = Number(Math.min(min, max).toFixed(nucleus === '1H' ? 2 : 1));
    const hi = Number(Math.max(min, max).toFixed(nucleus === '1H' ? 2 : 1));
    const next: NmrExportInset = { id, min: lo, max: hi, pos: null, scale: 1 };
    setConfig((prev) => ({ ...prev, showInset: true, insets: [...prev.insets, next] }));
  };

  const updateInset = (id: string, partial: Partial<NmrExportInset>) => {
    setConfig((prev) => ({
      ...prev,
      insets: prev.insets.map((it) => (it.id === id ? { ...it, ...partial } : it)),
    }));
  };

  const removeInset = (id: string) => {
    setConfig((prev) => {
      const next = prev.insets.filter((it) => it.id !== id);
      return { ...prev, insets: next, showInset: next.length > 0 };
    });
  };

  const startBoxDrag = (target: DragTarget, rect: { x: number; y: number; w: number; h: number }) => (
    e: ReactPointerEvent<HTMLDivElement>,
  ) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const origScale = target.kind === 'structure'
      ? config.structureScale
      : (config.insets.find((it) => it.id === target.id)?.scale ?? 1);
    dragRef.current = {
      target,
      mode: 'move',
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: rect.x,
      origY: rect.y,
      origScale,
      w: rect.w,
      h: rect.h,
    };
    setDraggingKey(target.kind === 'structure' ? 'structure' : target.id);
  };

  const startBoxResize = (target: DragTarget, rect: { x: number; y: number; w: number; h: number }) => (
    e: ReactPointerEvent<HTMLDivElement>,
  ) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const boxEl = e.currentTarget.parentElement;
    boxEl?.setPointerCapture(e.pointerId);
    const origScale = target.kind === 'structure'
      ? config.structureScale
      : (config.insets.find((it) => it.id === target.id)?.scale ?? 1);
    dragRef.current = {
      target,
      mode: 'resize',
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: rect.x,
      origY: rect.y,
      origScale,
      w: rect.w,
      h: rect.h,
    };
    setDraggingKey(target.kind === 'structure' ? 'structure' : target.id);
  };

  const moveBoxDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const state = dragRef.current;
    const wrap = wrapRef.current;
    if (!state || !wrap) return;
    const bounds = wrap.getBoundingClientRect();
    const scaleX = layout.W / Math.max(1, bounds.width);
    const scaleY = layout.H / Math.max(1, bounds.height);
    if (state.mode === 'resize') {
      const dx = (e.clientX - state.startClientX) * scaleX;
      const dy = (e.clientY - state.startClientY) * scaleY;
      const baseDiag = Math.max(40, Math.hypot(state.w, state.h));
      const deltaDiag = (dx * state.w + dy * state.h) / baseDiag;
      const rawScale = state.origScale * ((baseDiag + deltaDiag) / baseDiag);
      const nextScale = Math.round(Math.max(0.6, Math.min(1.6, rawScale)) * 100) / 100;
      setConfig((prev) => {
        if (state.target.kind === 'structure') {
          return { ...prev, structureScale: nextScale };
        }
        const targetId = state.target.id;
        return {
          ...prev,
          insets: prev.insets.map((it) => (it.id === targetId ? { ...it, scale: nextScale } : it)),
        };
      });
      return;
    }
    const nextPos = clampBoxPos(
      {
        x: state.origX + (e.clientX - state.startClientX) * scaleX,
        y: state.origY + (e.clientY - state.startClientY) * scaleY,
      },
      state.w,
      state.h,
      layout,
    );
    setConfig((prev) => {
      if (state.target.kind === 'structure') {
        return { ...prev, structurePos: nextPos };
      }
      const targetId = state.target.id;
      return {
        ...prev,
        insets: prev.insets.map((it) => (it.id === targetId ? { ...it, pos: nextPos } : it)),
      };
    });
  };

  const endBoxDrag = () => {
    dragRef.current = null;
    setDraggingKey(null);
  };

  const safeSlug = (config.title || title || 'radicraft').replace(/[^a-zA-Z0-9_-]/g, '_');

  const handleDownloadSvg = () => {
    onDownloadSvg(`${safeSlug}_${nucleus}_NMR.svg`, svgText);
  };

  const renderExportCanvas = (): Promise<HTMLCanvasElement | null> => new Promise((resolve) => {
    const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = pxW;
      canvas.height = pxH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        resolve(null);
        return;
      }
      ctx.fillStyle = config.backgroundColor;
      ctx.fillRect(0, 0, pxW, pxH);
      ctx.scale(config.pngScale, config.pngScale);
      ctx.drawImage(img, 0, 0, NMR_FIG_W, figH);
      URL.revokeObjectURL(url);
      resolve(canvas);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });

  const renderPngBlob = async (): Promise<Blob | null> => {
    const canvas = await renderExportCanvas();
    if (!canvas) return null;
    return new Promise((resolve) => canvas.toBlob((out) => resolve(out), 'image/png'));
  };

  const downloadBlob = (blob: Blob, filename: string) => {
    const outUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = outUrl;
    link.download = filename;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(outUrl), 1000);
  };

  const dpi = config.pngScale * 100;

  const handleDownloadPng = async () => {
    const blob = await renderPngBlob();
    if (!blob) return;
    downloadBlob(blob, `${safeSlug}_${nucleus}_NMR_${config.pngScale}x.png`);
  };

  const handleDownloadPdf = async () => {
    const canvas = await renderExportCanvas();
    if (!canvas) return;
    const jpegBytes = dataUrlToBytes(canvas.toDataURL('image/jpeg', 0.96));
    const pdfBytes = buildPdfFromJpegBytes(jpegBytes, canvas.width, canvas.height, 468);
    const pdfBlob = new Blob([pdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
    downloadBlob(pdfBlob, `${safeSlug}_${nucleus}_NMR_${dpi}dpi.pdf`);
  };

  const handleDownloadTiff = async () => {
    const canvas = await renderExportCanvas();
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const tiffBytes = buildTiffFromRgba(imgData.data, canvas.width, canvas.height, dpi);
    const tiffBlob = new Blob([tiffBytes.buffer as ArrayBuffer], { type: 'image/tiff' });
    downloadBlob(tiffBlob, `${safeSlug}_${nucleus}_NMR_${dpi}dpi.tif`);
  };

  const handleDownloadJcamp = () => {
    const jdx = buildNmrJcampDx({
      title: config.title || title || 'Radicraft NMR',
      nucleus,
      frequencyMHz: frequency,
      solventLabel,
      spectrum,
    });
    const jdxBlob = new Blob([jdx], { type: 'chemical/x-jcamp-dx;charset=utf-8' });
    downloadBlob(jdxBlob, `${safeSlug}_${nucleus}_NMR.jdx`);
  };

  const handleCopyPng = async () => {
    setOpenMenu(null);
    if (copyingPng || typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) return;
    setCopyingPng(true);
    try {
      const blob = await renderPngBlob();
      if (blob) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        setCopiedLabel('PNG');
        window.setTimeout(() => setCopiedLabel(null), 1800);
      }
    } finally {
      setCopyingPng(false);
    }
  };

  const handleCopySvg = () => {
    setOpenMenu(null);
    const label = bi(lang, 'SVG copiado al portapapeles', 'SVG copied to clipboard');
    if (onCopyText) onCopyText(svgText, label);
    else void navigator.clipboard?.writeText(svgText);
    setCopiedLabel('SVG');
    window.setTimeout(() => setCopiedLabel(null), 1800);
  };

  const activePreset = NMR_EXPORT_PRESETS.find((p) => p.id === config.preset);
  const hasManualPos = Boolean(config.structurePos || config.insets.some((it) => it.pos));

  return (
    <div className="modal-backdrop nmr-export-backdrop" onClick={(e) => { e.stopPropagation(); onClose(); }}>
      <div className="dialog nmr-export-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head nmr-head">
          <div>
            <span className="eyebrow">{bi(lang, 'EXPORTAR FIGURA DE PUBLICACIÓN', 'EXPORT PUBLICATION FIGURE')}</span>
            <h2>{bi(lang, 'Vista previa y estilo de figura', 'Figure preview & journal styling')}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label={bi(lang, 'Cerrar', 'Close')}>×</button>
        </div>

        {/* Preset bar */}
        <div className="nmr-exp-presets">
          <span className="nmr-exp-label">{bi(lang, 'Estilo', 'Preset')}</span>
          <div className="nmr-exp-preset-row">
            {NMR_EXPORT_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={!activeCustomId && config.preset === p.id ? 'active' : ''}
                title={bi(lang, p.descEs, p.descEn)}
                onClick={() => applyPreset(p.id)}
              >
                <span className="nmr-exp-swatch" style={{ background: p.curveColor, borderColor: p.integralColor }} />
                {bi(lang, p.labelEs, p.labelEn)}
              </button>
            ))}

            <div className="nmr-exp-drop nmr-exp-preset-drop" ref={presetsRef}>
              <button
                type="button"
                className={`nmr-exp-drop-trigger ${activeCustomId ? 'active' : ''}`}
                aria-expanded={presetsMenuOpen}
                aria-haspopup="menu"
                onClick={() => setPresetsMenuOpen((o) => !o)}
              >
                <span>
                  {activeCustomId
                    ? (customPresets.find((c) => c.id === activeCustomId)?.name ?? bi(lang, 'Mis estilos', 'My presets'))
                    : bi(lang, 'Mis estilos', 'My presets')}
                  {customPresets.length > 0 && !activeCustomId ? ` (${customPresets.length})` : ''}
                </span>
                <span className={`nmr-exp-caret ${presetsMenuOpen ? 'open' : ''}`} aria-hidden="true">▾</span>
              </button>
              {presetsMenuOpen && (
                <div className="nmr-exp-menu down" role="menu">
                  <span className="nmr-exp-menu-label">{bi(lang, 'Guardar estilo actual', 'Save current style')}</span>
                  <div className="nmr-exp-save-row">
                    <input
                      type="text"
                      value={newPresetName}
                      maxLength={40}
                      placeholder={bi(lang, 'Nombre del estilo…', 'Preset name…')}
                      onChange={(e) => setNewPresetName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSaveCustomPreset();
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="primary-btn"
                      disabled={!newPresetName.trim()}
                      onClick={handleSaveCustomPreset}
                    >
                      {bi(lang, 'Guardar', 'Save')}
                    </button>
                  </div>
                  <div className="nmr-exp-menu-sep" role="separator" />
                  <span className="nmr-exp-menu-label">{bi(lang, 'Guardados', 'Saved presets')}</span>
                  {customPresets.length === 0 ? (
                    <span className="nmr-exp-custom-empty">
                      {bi(lang, 'Sin estilos guardados todavía.', 'No saved presets yet.')}
                    </span>
                  ) : (
                    <div className="nmr-exp-custom-list">
                      {customPresets.map((cp) => (
                        <div key={cp.id} className={`nmr-exp-custom-row ${activeCustomId === cp.id ? 'active' : ''}`}>
                          <button
                            type="button"
                            className="nmr-exp-custom-apply"
                            role="menuitem"
                            onClick={() => handleApplyCustomPreset(cp)}
                          >
                            <span
                              className="nmr-exp-swatch"
                              style={{ background: cp.style.curveColor, borderColor: cp.style.integralColor }}
                            />
                            <span className="nmr-exp-custom-name">{cp.name}</span>
                          </button>
                          <button
                            type="button"
                            className="nmr-exp-del"
                            title={bi(lang, 'Eliminar estilo', 'Delete preset')}
                            onClick={() => handleDeleteCustomPreset(cp.id)}
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
          <span className="export-preview-dims">{pxW} × {pxH} px</span>
        </div>

        {/* Main split: Live preview with draggable overlays + customization controls */}
        <div className="nmr-exp-body">
          <div className="nmr-exp-stage">
            <div className="nmr-exp-stage-inner">
              <div className="nmr-exp-canvas-wrap" ref={wrapRef}>
                <img src={previewDataUrl} alt={config.title || title} draggable={false} />

                {insetRectEntries.map(({ inset, rect }) => (
                  <div
                    key={inset.id}
                    className={`nmr-exp-drag-box ${draggingKey === inset.id ? 'dragging' : ''}`}
                    style={{
                      left: `${(rect.x / layout.W) * 100}%`,
                      top: `${(rect.y / layout.H) * 100}%`,
                      width: `${(rect.w / layout.W) * 100}%`,
                      height: `${(rect.h / layout.H) * 100}%`,
                    }}
                    title={bi(lang, 'Arrastra para mover este recuadro de expansión', 'Drag to reposition this expansion inset')}
                    onPointerDown={startBoxDrag({ kind: 'inset', id: inset.id }, rect)}
                    onPointerMove={moveBoxDrag}
                    onPointerUp={endBoxDrag}
                    onPointerCancel={endBoxDrag}
                  >
                    <span className="nmr-exp-drag-tag">{`${Math.max(inset.min, inset.max).toFixed(nucleus === '1H' ? 2 : 1)}–${Math.min(inset.min, inset.max).toFixed(nucleus === '1H' ? 2 : 1)}`}</span>
                    <span
                      className="nmr-exp-resize-handle"
                      title={bi(lang, 'Arrastra para cambiar el tamaño', 'Drag to resize')}
                      onPointerDown={startBoxResize({ kind: 'inset', id: inset.id }, rect)}
                    />
                  </div>
                ))}

                {structRect && (
                  <div
                    className={`nmr-exp-drag-box ${draggingKey === 'structure' ? 'dragging' : ''}`}
                    style={{
                      left: `${(structRect.x / layout.W) * 100}%`,
                      top: `${(structRect.y / layout.H) * 100}%`,
                      width: `${(structRect.w / layout.W) * 100}%`,
                      height: `${(structRect.h / layout.H) * 100}%`,
                    }}
                    title={bi(lang, 'Arrastra para mover la estructura 2D', 'Drag to reposition 2D structure')}
                    onPointerDown={startBoxDrag({ kind: 'structure' }, structRect)}
                    onPointerMove={moveBoxDrag}
                    onPointerUp={endBoxDrag}
                    onPointerCancel={endBoxDrag}
                  >
                    <span className="nmr-exp-drag-tag">{bi(lang, 'Mover molécula', 'Drag molecule')}</span>
                    <span
                      className="nmr-exp-resize-handle"
                      title={bi(lang, 'Arrastra para cambiar el tamaño', 'Drag to resize')}
                      onPointerDown={startBoxResize({ kind: 'structure' }, structRect)}
                    />
                  </div>
                )}
              </div>
              <div className="nmr-exp-hint-row">
                <span>
                  {activePreset ? bi(lang, activePreset.descEs, activePreset.descEn) : ''}
                </span>
                {(structRect || insetRectEntries.length > 0) && (
                  <span className="nmr-exp-drag-hint">
                    {bi(lang, '· Arrastra la molécula o las expansiones para colocarlas libremente', '· Drag molecule or insets to reposition')}
                  </span>
                )}
              </div>
            </div>
          </div>

          <aside className="nmr-exp-side">
            <div className="nmr-exp-group">
              <label className="nmr-exp-field">
                <span>{bi(lang, 'Título', 'Title')}</span>
                <input
                  type="text"
                  value={config.title}
                  onChange={(e) => patch('title', e.target.value)}
                  placeholder={title || 'Compound 1'}
                />
              </label>
              <label className="nmr-exp-field">
                <span>{bi(lang, 'Subtítulo', 'Subtitle')}</span>
                <input
                  type="text"
                  value={config.subtitle}
                  onChange={(e) => patch('subtitle', e.target.value)}
                  placeholder={defaultSub}
                />
              </label>
            </div>

            <div className="nmr-exp-group">
              <div className="nmr-exp-row2">
                <label className="nmr-exp-field">
                  <span>{bi(lang, 'Fuente', 'Font')}</span>
                  <select value={config.font} onChange={(e) => patch('font', e.target.value as NmrExportFont)}>
                    <option value="sans">Sans (Arial)</option>
                    <option value="serif">Serif (Georgia)</option>
                    <option value="mono">Mono (Consolas)</option>
                  </select>
                </label>
                <label className="nmr-exp-field">
                  <span>{bi(lang, 'Resolución', 'Resolution')}</span>
                  <select value={config.pngScale} onChange={(e) => patch('pngScale', Number(e.target.value) as 2 | 3 | 4 | 6)}>
                    <option value={2}>2× (~200 DPI)</option>
                    <option value={3}>3× (~300 DPI)</option>
                    <option value={4}>4× (~400 DPI)</option>
                    <option value={6}>6× (~600 DPI)</option>
                  </select>
                </label>
              </div>
              <div className="nmr-exp-field">
                <span>{bi(lang, 'Estilo de ppm', 'PPM label style')}</span>
                <div className="nmr-seg nmr-exp-seg" role="group" aria-label={bi(lang, 'Estilo de ppm', 'PPM label style')}>
                  <button
                    type="button"
                    className={config.peakLabelStyle === 'vertical' ? 'active' : ''}
                    title={bi(lang, 'Etiquetas verticales con línea guía (ACS / MNova / TopSpin)', 'Vertical peak picks with leader ticks (ACS / MNova / TopSpin)')}
                    onClick={() => patch('peakLabelStyle', 'vertical' as NmrPeakLabelStyle)}
                  >
                    {bi(lang, 'Verticales', 'Vertical')}
                  </button>
                  <button
                    type="button"
                    className={config.peakLabelStyle === 'horizontal' ? 'active' : ''}
                    title={bi(lang, 'Etiquetas horizontales con recolocación automática (Nature / Editorial / Diapositiva)', 'Horizontal peak labels with auto anti-collision (Nature / Editorial / Slide)')}
                    onClick={() => patch('peakLabelStyle', 'horizontal' as NmrPeakLabelStyle)}
                  >
                    {bi(lang, 'Horizontales', 'Horizontal')}
                  </button>
                </div>
              </div>
              {nucleus === '1H' && (
                <label className="nmr-exp-field">
                  <span>{bi(lang, 'Integrales', 'Integrals')}</span>
                  <select
                    value={config.integralStyle}
                    onChange={(e) => patch('integralStyle', e.target.value as NmrIntegralStyle)}
                  >
                    <option value="grouped">{bi(lang, 'Agrupadas por región', 'Grouped by region')}</option>
                    <option value="individual">{bi(lang, 'Individuales con guía', 'Individual with leader')}</option>
                  </select>
                </label>
              )}
              {nucleus === '13C' && (
                <label className="nmr-exp-field">
                  <span>{bi(lang, 'Apilar espectros', 'Stack plot')}</span>
                  <select
                    value={stackMode}
                    onChange={(e) => setStackMode(e.target.value as NmrStackMode)}
                  >
                    <option value="single">{bi(lang, 'Individual', 'Single')}</option>
                    <option value="c13-dept135">¹³C + DEPT-135</option>
                    <option value="c13-dept135-90">¹³C + DEPT-135 + DEPT-90</option>
                  </select>
                </label>
              )}
              <label className="nmr-exp-field">
                <span>{bi(lang, 'Grosor del trazo', 'Stroke width')}: <b>{config.lineWidth.toFixed(2)} px</b></span>
                <input
                  type="range"
                  min={0.65}
                  max={2.4}
                  step={0.05}
                  value={config.lineWidth}
                  onChange={(e) => patch('lineWidth', Number(e.target.value))}
                />
              </label>
              {config.showStructure && drawing.atoms.length > 0 && (
                <label className="nmr-exp-field">
                  <span>
                    {bi(lang, 'Tamaño molécula', 'Molecule size')}: <b>{Math.round(config.structureScale * 100)}%</b>
                  </span>
                  <input
                    type="range"
                    min={0.6}
                    max={1.6}
                    step={0.05}
                    value={config.structureScale}
                    onChange={(e) => patch('structureScale', Number(e.target.value))}
                  />
                </label>
              )}
              {hasManualPos && (
                <button
                  type="button"
                  className="nmr-exp-reset-pos"
                  onClick={() => setConfig((prev) => ({
                    ...prev,
                    structurePos: null,
                    insets: prev.insets.map((it) => ({ ...it, pos: null })),
                  }))}
                >
                  {bi(lang, 'Restablecer posición automática', 'Reset auto placement')}
                </button>
              )}
            </div>

            {/* Spectrum ppm Window & Expansion Insets Manager */}
            <div className="nmr-exp-group">
              <span className="nmr-exp-subhead">{bi(lang, 'Rango ppm y expansiones', 'PPM range & insets')}</span>
              <div className="nmr-exp-inset-card">
                <div className="nmr-exp-inset-row">
                  <input
                    type="number"
                    step={nucleus === '1H' ? 0.1 : 1}
                    value={exportRange.max}
                    aria-label={bi(lang, 'ppm máximo', 'max ppm')}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v)) setExportRange((prev) => ({ ...prev, max: v }));
                    }}
                  />
                  <span>–</span>
                  <input
                    type="number"
                    step={nucleus === '1H' ? 0.1 : 1}
                    value={exportRange.min}
                    aria-label={bi(lang, 'ppm mínimo', 'min ppm')}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v)) setExportRange((prev) => ({ ...prev, min: v }));
                    }}
                  />
                  <span className="nmr-exp-unit">ppm</span>
                  {isZoomed && (
                    <button
                      type="button"
                      className="nmr-exp-chip"
                      title={bi(lang, 'Restablecer al espectro completo', 'Reset to full spectrum')}
                      onClick={() => setExportRange({
                        min: Number(spectrum.minPpm.toFixed(nucleus === '1H' ? 2 : 1)),
                        max: Number(spectrum.maxPpm.toFixed(nucleus === '1H' ? 2 : 1)),
                      })}
                    >
                      {bi(lang, 'Todo', 'Full')}
                    </button>
                  )}
                </div>
              </div>

              {isStack ? (
                <span className="nmr-exp-note">
                  {bi(lang, 'Las expansiones se desactivan al apilar espectros.', 'Insets are disabled in stacked mode.')}
                </span>
              ) : !isZoomed ? (
                <>
                  <div className="nmr-exp-chip-row">
                    {suggestions.map((sg) => (
                      <button
                        key={`${sg.labelEn}-${sg.min}`}
                        type="button"
                        className="nmr-exp-chip"
                        onClick={() => addInset(sg.min, sg.max)}
                        title={`${sg.max}–${sg.min} ppm`}
                      >
                        + {bi(lang, sg.labelEs, sg.labelEn)}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="nmr-exp-chip"
                      onClick={() => addInset(
                        nucleus === '1H' ? 6.5 : 115,
                        nucleus === '1H' ? 7.5 : 145,
                      )}
                    >
                      + {bi(lang, 'Rango manual', 'Custom')}
                    </button>
                  </div>
                  {config.insets.map((it) => (
                    <div key={it.id} className="nmr-exp-inset-card">
                      <div className="nmr-exp-inset-row">
                        <input
                          type="number"
                          step={nucleus === '1H' ? 0.05 : 0.5}
                          value={it.max}
                          aria-label="ppm max"
                          onChange={(e) => updateInset(it.id, { max: Number(e.target.value) })}
                        />
                        <span>–</span>
                        <input
                          type="number"
                          step={nucleus === '1H' ? 0.05 : 0.5}
                          value={it.min}
                          aria-label="ppm min"
                          onChange={(e) => updateInset(it.id, { min: Number(e.target.value) })}
                        />
                        <span className="nmr-exp-unit">ppm</span>
                        <button
                          type="button"
                          className="nmr-exp-del"
                          title={bi(lang, 'Quitar expansión', 'Remove inset')}
                          onClick={() => removeInset(it.id)}
                        >
                          ×
                        </button>
                      </div>
                      <input
                        type="range"
                        min={0.6}
                        max={1.6}
                        step={0.05}
                        value={it.scale}
                        title={bi(lang, 'Tamaño del recuadro', 'Inset size')}
                        onChange={(e) => updateInset(it.id, { scale: Number(e.target.value) })}
                      />
                    </div>
                  ))}
                </>
              ) : (
                <span className="nmr-exp-note">
                  {bi(lang, 'Pulsa «Todo» para mostrar el espectro completo y añadir recuadros de expansión.', 'Click "Full" to view the entire spectrum and add expansion insets.')}
                </span>
              )}
            </div>

            <div className="nmr-exp-group">
              <span className="nmr-exp-subhead">{bi(lang, 'Colores', 'Colors')}</span>
              <div className="nmr-exp-colors">
                <label title={bi(lang, 'Color de la curva', 'Trace color')}>
                  <input type="color" value={config.curveColor} onChange={(e) => patch('curveColor', e.target.value)} />
                  <span>{bi(lang, 'Trazo', 'Trace')}</span>
                </label>
                <label title={bi(lang, 'Color de integrales', 'Integral color')}>
                  <input type="color" value={config.integralColor} onChange={(e) => patch('integralColor', e.target.value)} />
                  <span>{bi(lang, 'Integral', 'Integral')}</span>
                </label>
                <label title={bi(lang, 'Color de etiquetas ppm', 'Peak label color')}>
                  <input type="color" value={config.peakLabelColor} onChange={(e) => patch('peakLabelColor', e.target.value)} />
                  <span>{bi(lang, 'Picos ppm', 'Peak ppm')}</span>
                </label>
                <label title={bi(lang, 'Color de fondo', 'Background color')}>
                  <input type="color" value={config.backgroundColor} onChange={(e) => patch('backgroundColor', e.target.value)} />
                  <span>{bi(lang, 'Fondo', 'Canvas')}</span>
                </label>
                <label title={bi(lang, 'Color de texto y ejes', 'Text & axis color')}>
                  <input type="color" value={config.textColor} onChange={(e) => patch('textColor', e.target.value)} />
                  <span>{bi(lang, 'Texto', 'Ink')}</span>
                </label>
              </div>
            </div>

            <div className="nmr-exp-group">
              <span className="nmr-exp-subhead">{bi(lang, 'Elementos', 'Elements')}</span>
              <div className="nmr-exp-checks">
                <label className="nmr-check">
                  <input type="checkbox" checked={config.showHeader} onChange={(e) => patch('showHeader', e.target.checked)} />
                  <span>{bi(lang, 'Cabecera', 'Header')}</span>
                </label>
                {config.showHeader && (
                  <label className="nmr-check">
                    <input type="checkbox" checked={config.showSourceTag} onChange={(e) => patch('showSourceTag', e.target.checked)} />
                    <span>{bi(lang, 'Mostrar fuente', 'Show engine source')}</span>
                  </label>
                )}
                {config.showHeader && isDeptActive && (
                  <label className="nmr-check">
                    <input type="checkbox" checked={config.showDeptLegend} onChange={(e) => patch('showDeptLegend', e.target.checked)} />
                    <span>{bi(lang, 'Leyenda DEPT', 'DEPT legend')}</span>
                  </label>
                )}
                <label className="nmr-check">
                  <input type="checkbox" checked={config.showStructure} onChange={(e) => patch('showStructure', e.target.checked)} />
                  <span>{bi(lang, 'Estructura 2D', '2D structure')}</span>
                </label>
                <label className="nmr-check">
                  <input type="checkbox" checked={config.showFrame} onChange={(e) => patch('showFrame', e.target.checked)} />
                  <span>{bi(lang, 'Marco cerrado', 'Closed frame')}</span>
                </label>
                <label className="nmr-check">
                  <input type="checkbox" checked={config.showGrid} onChange={(e) => patch('showGrid', e.target.checked)} />
                  <span>{bi(lang, 'Rejilla', 'Grid')}</span>
                </label>
                <label className="nmr-check">
                  <input type="checkbox" checked={config.showPeakLabels} onChange={(e) => patch('showPeakLabels', e.target.checked)} />
                  <span>{bi(lang, 'Etiquetas ppm', 'Peak ppm')}</span>
                </label>
                {nucleus === '1H' && (
                  <label className="nmr-check">
                    <input type="checkbox" checked={config.showIntegrals} onChange={(e) => patch('showIntegrals', e.target.checked)} />
                    <span>{bi(lang, 'Integrales', 'Integrals')}</span>
                  </label>
                )}
                <label className="nmr-check">
                  <input type="checkbox" checked={config.showSolvent} onChange={(e) => patch('showSolvent', e.target.checked)} />
                  <span>{bi(lang, 'Disolvente', 'Solvent')}</span>
                </label>
                <label className="nmr-check">
                  <input type="checkbox" checked={config.showAcsFooter} onChange={(e) => patch('showAcsFooter', e.target.checked)} />
                  <span>{bi(lang, 'Pie ACS', 'ACS footer')}</span>
                </label>
                <label className="nmr-check">
                  <input type="checkbox" checked={config.showAssignments} onChange={(e) => patch('showAssignments', e.target.checked)} />
                  <span>{bi(lang, 'Asignar (a, b, c…)', 'Assign (a, b, c…)')}</span>
                </label>
              </div>
            </div>

            {!isStack && (
              <div className="nmr-exp-group">
                <span className="nmr-exp-subhead">{bi(lang, 'Superponer (.jdx)', 'Overlay (.jdx)')}</span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".jdx,.dx,.jcamp,.txt"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    handleOverlayFile(file);
                    e.target.value = '';
                  }}
                />
                {!overlay ? (
                  <button
                    type="button"
                    className="nmr-exp-chip nmr-exp-jdx-btn"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {bi(lang, 'Importar espectro .jdx', 'Import .jdx spectrum')}
                  </button>
                ) : (
                  <div className="nmr-exp-jdx-box">
                    <div className="nmr-exp-jdx-row">
                      <span className="nmr-exp-jdx-name" title={overlay.title}>{overlay.title}</span>
                      <button
                        type="button"
                        className="nmr-exp-del"
                        title={bi(lang, 'Quitar superposición', 'Remove overlay')}
                        onClick={() => { setOverlay(null); setOverlayError(null); }}
                      >
                        ×
                      </button>
                    </div>
                    <label className="nmr-exp-field">
                      <span>{bi(lang, 'Desplazamiento vertical', 'Vertical offset')}: <b>{Math.round(overlayOffset * 100)}%</b></span>
                      <input
                        type="range"
                        min={0}
                        max={0.5}
                        step={0.02}
                        value={overlayOffset}
                        onChange={(e) => setOverlayOffset(Number(e.target.value))}
                      />
                    </label>
                  </div>
                )}
                {overlayError && <span className="nmr-exp-jdx-err">{overlayError}</span>}
              </div>
            )}
          </aside>
        </div>

        {/* Footer actions */}
        <div className="export-preview-actions nmr-exp-footer" ref={footerRef}>
          <div className="nmr-exp-drop">
            <button
              type="button"
              className="outline-btn nmr-exp-drop-trigger"
              aria-expanded={openMenu === 'copy'}
              aria-haspopup="menu"
              onClick={() => setOpenMenu((m) => (m === 'copy' ? null : 'copy'))}
              disabled={copyingPng}
            >
              <span>
                {copiedLabel
                  ? bi(lang, `✓ ${copiedLabel} copiado`, `✓ ${copiedLabel} copied`)
                  : bi(lang, 'Copiar', 'Copy')}
              </span>
              <span className={`nmr-exp-caret ${openMenu === 'copy' ? 'open' : ''}`} aria-hidden="true">▾</span>
            </button>
            {openMenu === 'copy' && (
              <div className="nmr-exp-menu" role="menu">
                <button type="button" className="nmr-exp-menu-item" role="menuitem" onClick={handleCopyPng} disabled={copyingPng}>
                  <strong>{`PNG (${dpi} DPI)`}</strong>
                  <small>{bi(lang, 'Word, PowerPoint y diapositivas', 'Word, PowerPoint & slides')}</small>
                </button>
                <button type="button" className="nmr-exp-menu-item" role="menuitem" onClick={handleCopySvg}>
                  <strong>{bi(lang, 'SVG vectorial', 'Vector SVG')}</strong>
                  <small>{bi(lang, 'Illustrator, Inkscape o Figma', 'Illustrator, Inkscape, or Figma')}</small>
                </button>
              </div>
            )}
          </div>

          <div className="nmr-exp-drop">
            <button
              type="button"
              className="primary-btn nmr-exp-drop-trigger"
              aria-expanded={openMenu === 'download'}
              aria-haspopup="menu"
              onClick={() => setOpenMenu((m) => (m === 'download' ? null : 'download'))}
            >
              <span>{bi(lang, 'Descargar', 'Download')}</span>
              <span className={`nmr-exp-caret ${openMenu === 'download' ? 'open' : ''}`} aria-hidden="true">▾</span>
            </button>
            {openMenu === 'download' && (
              <div className="nmr-exp-menu" role="menu">
                <span className="nmr-exp-menu-label">{bi(lang, 'Figura', 'Figure')}</span>
                <button
                  type="button"
                  className="nmr-exp-menu-item"
                  role="menuitem"
                  onClick={() => { setOpenMenu(null); handleDownloadSvg(); }}
                >
                  <strong>
                    SVG
                    <em className="nmr-exp-menu-tag">{bi(lang, 'Vector', 'Vector')}</em>
                  </strong>
                  <small>{bi(lang, 'Escalable sin pérdida de nitidez', 'Infinitely scalable, crisp lines')}</small>
                </button>
                <button
                  type="button"
                  className="nmr-exp-menu-item"
                  role="menuitem"
                  onClick={() => { setOpenMenu(null); void handleDownloadPdf(); }}
                >
                  <strong>{`PDF (${dpi} DPI)`}</strong>
                  <small>{bi(lang, 'LaTeX y Supporting Info (6.5 in)', 'LaTeX & Supporting Info (6.5 in)')}</small>
                </button>
                <button
                  type="button"
                  className="nmr-exp-menu-item"
                  role="menuitem"
                  onClick={() => { setOpenMenu(null); void handleDownloadTiff(); }}
                >
                  <strong>{`TIFF (${dpi} DPI)`}</strong>
                  <small>{bi(lang, 'Revistas (ACS, Wiley, RSC, Nature)', 'Journals (ACS, Wiley, RSC, Nature)')}</small>
                </button>
                <button
                  type="button"
                  className="nmr-exp-menu-item"
                  role="menuitem"
                  onClick={() => { setOpenMenu(null); void handleDownloadPng(); }}
                >
                  <strong>{`PNG (${config.pngScale}×)`}</strong>
                  <small>{`${pxW}×${pxH} px · ${bi(lang, 'Web y presentaciones', 'Web & slides')}`}</small>
                </button>
                <div className="nmr-exp-menu-sep" role="separator" />
                <span className="nmr-exp-menu-label">{bi(lang, 'Datos espectrales', 'Spectral data')}</span>
                <button
                  type="button"
                  className="nmr-exp-menu-item"
                  role="menuitem"
                  onClick={() => { setOpenMenu(null); handleDownloadJcamp(); }}
                >
                  <strong>JCAMP-DX (.jdx)</strong>
                  <small>{bi(lang, 'MestReNova, TopSpin o NMRium', 'MestReNova, TopSpin, or NMRium')}</small>
                </button>
              </div>
            )}
          </div>

          <button type="button" className="outline-btn export-preview-close" onClick={onClose}>
            {bi(lang, 'Cerrar', 'Close')}
          </button>
        </div>
      </div>
    </div>
  );
}
