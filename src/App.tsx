import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent as ReactDragEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import * as OCL from 'openchemlib';
import type { Atom, Atom3D, Bond, DocumentStyle, Drawing, Note, NoteKind } from './types';
import { ATOMIC_NUMBERS, STANDARD_ATOMIC_WEIGHT } from './chemistry/elements';
import { DEFAULT_SPHERE_RADIUS, type DetectedRing, SPHERE_COLOR_PRESETS, findAllRings, findBondRingCentroid, getAtomDisplayInfo, getDecoratorOffset, getDoubleBondLines, getSphereColors } from './chemistry/displayHelpers';
import { GROUP_DEFINITIONS, RING_LIBRARY, buildExpandedGroupSubstructure, buildTemplateFromSmiles, expandSuperatomsForEngine, normalizeGroupKey } from './chemistry/templates';
import { calcElementalAnalysis, calcMsAdducts, calcPhysChemProperties, validateDrawingStructure } from './chemistry/properties';
import { classifyFragmentsByArrow, type StoichEntry } from './chemistry/stoichiometry';
import { buildPeptideDrawing, parsePeptideSequence } from './chemistry/peptideBuilder';
import { coords3DToMolfile } from './chemistry/zmatrix';
import { alignCleaned2DCoordinates } from './chemistry/align2d';
import { detectIsomerRelation } from './chemistry/isomerDetector';
import {
  detectImportKind,
  parseCdxml,
  parseCifToMolfile,
  parseCompChemOutputTo3D,
  parsePdbToMolfile,
  parseSdfMulti,
  parseXyzToMolfile,
} from './parsers';
import { exportCdxml } from './export/cdxmlExport';
import { generateVectorPdf } from './export/pdfExport';
import { injectPngDpi } from './export/pngDpi';
import {
  RADICRAFT_META_WARN_BYTES,
  extractPngDrawing,
  extractSvgDrawing,
  injectPngDrawing,
  injectSvgDrawing,
  serializeDrawingPayload,
} from './export/radicraftMeta';
import { getCachedLatexSvg, renderLatexToSvgAsync } from './export/latexSvg';
import { ORBITAL_KIND_SET, ORBITAL_TOOLS, getDefaultSymbolSize, renderOrbitalSvg, renderOrbitalToolIcon } from './renderer/orbitalRenderer';
import type { NmrNucleus } from './chemistry/nmrPredictor';
import type { EnergyStatePoint } from './components/EnergyProfileModal';
import { QuickImportModal } from './components/QuickImportModal';
import { ColorPickerRow } from './components/ColorPickerRow';
import { LatexModal } from './components/LatexModal';
import { TextModal, renderRichTextSpans } from './components/TextModal';
import { EditableNumber } from './components/EditableNumber';
import type { CustomThemes, ThemeMode } from './components/SettingsModal';
import { EditNoteModal } from './components/EditNoteModal';

const Viewer3DModal = lazy(() => import('./components/Viewer3DModal').then((m) => ({ default: m.Viewer3DModal })));
const CompChemModal = lazy(() => import('./components/CompChemModal').then((m) => ({ default: m.CompChemModal })));
const NmrModal = lazy(() => import('./components/NmrModal').then((m) => ({ default: m.NmrModal })));
const EnergyProfileModal = lazy(() => import('./components/EnergyProfileModal').then((m) => ({ default: m.EnergyProfileModal })));
const SettingsModal = lazy(() => import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal })));
const CheatsheetModal = lazy(() => import('./components/CheatsheetModal').then((m) => ({ default: m.CheatsheetModal })));
const IsotopePatternModal = lazy(() => import('./components/IsotopePatternPopover').then((m) => ({ default: m.IsotopePatternModal })));
const StoichiometryModal = lazy(() => import('./components/StoichiometryModal').then((m) => ({ default: m.StoichiometryModal })));
import { type AppLang, type I18nKey, bi, tr, trCategory, trOrbitalShort, trOrbitalTitle, trPresetName, trRingName, trSwatches } from './i18n';
import { DEFAULT_SHORTCUTS, eventToShortcutCombo, formatShortcutCombo } from './shortcuts';

import { Icon } from './components/Icon';
import { renderColoredChemicalLabel, formulaWithSubscripts, withChemicalSubscripts } from './renderer/labelRenderer';
import {
  applyCipLabels,
  calcFormula,
  drawingFromMolecule,
  engineMetrics,
  ensureOclResources,
  id,
  isGeneratorConstructor,
  kekulizeAromatic,
  molfileOf,
  polygon,
  readCall,
  readMember,
  valence,
} from './chemistry/oclHelpers';
import {
  ARROW_TOOL_SET,
  BOND_LENGTH,
  BOND_TOOL_SET,
  CANVAS_BG_SWATCHES,
  CHARGE_ATOM_TOOL_SET,
  CUSTOM_TEMPLATES_KEY,
  DEFAULT_OPEN_SECTIONS,
  PX_PER_PT,
  SHAPE_TOOLS,
  SHAPE_TOOL_SET,
  STORAGE_KEY,
  USER_PREFS_KEY,
  buildCalloutPathD,
  colorSwatches,
  customLabels,
  documentPresets,
  download,
  elements,
  getArcInOutGeometry,
  getElectronArrowGeometry,
  getNoteDefaultBox,
  getStyleMetrics,
  initialDrawing,
  isBoxLikeKind,
  isHexDark,
  loadInitialTabs,
  loadUserPrefs,
  pxToPt,
  photochemChips,
  ringTemplates,
  snapAngle,
  toolGroups,
  type CustomTemplateData,
  type DocTab,
  type RingTemplate,
  type StoredUserPrefs,
  type Tool,
} from './appConfig';

export default function App() {
  const initialPrefs = useMemo(loadUserPrefs, []);
  const [tabs, setTabs] = useState<DocTab[]>(() => loadInitialTabs(initialPrefs.restoreSession));
  const [activeTabId, setActiveTabId] = useState<string>(() => tabs[0]?.id ?? 'tab-1');
  const activeTab = useMemo(() => tabs.find((t) => t.id === activeTabId) ?? tabs[0], [tabs, activeTabId]);
  const drawing = activeTab.drawing;
  const setDrawing = useCallback((updater: Drawing | ((prev: Drawing) => Drawing)) => {
    setTabs((prevTabs) => prevTabs.map((t) => {
      if (t.id !== activeTabId) return t;
      const nextDrawing = typeof updater === 'function' ? updater(t.drawing) : updater;
      return { ...t, drawing: nextDrawing };
    }));
  }, [activeTabId]);
  const [restoreSession, setRestoreSession] = useState(initialPrefs.restoreSession);
  const [autoLookupIupac, setAutoLookupIupac] = useState(initialPrefs.autoLookupIupac);
  const [settingsOpen, setSettingsOpen] = useState(false);
  useEffect(() => {
    if (!restoreSession) return;
    const timer = window.setTimeout(() => {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(tabs)); } catch { /* ignore */ }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [tabs, restoreSession]);
  const [tool, setTool] = useState<Tool>('select');
  const [selected, setSelected] = useState<string[]>([]);
  const [hovered, setHovered] = useState<string | null>(null);
  const [element, setElement] = useState('C');
  const [zoom, setZoom] = useState(100);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [lang, setLang] = useState<AppLang>(initialPrefs.lang);
  const t = useCallback((key: I18nKey) => tr(lang, key), [lang]);
  const L = useCallback((es: string, en: string) => bi(lang, es, en), [lang]);
  const locColorSwatches = useMemo(() => trSwatches(lang, colorSwatches), [lang]);
  const locCanvasBgSwatches = useMemo(() => trSwatches(lang, CANVAS_BG_SWATCHES), [lang]);
  const [themeMode, setThemeMode] = useState<ThemeMode>(initialPrefs.themeMode);
  const [customThemes, setCustomThemes] = useState<CustomThemes>(initialPrefs.customThemes);
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches),
  );
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!mq) return;
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);
  const dark = themeMode === 'dark' || (themeMode === 'system' && systemDark);
  const [uiScale, setUiScale] = useState<number>(initialPrefs.uiScale);
  const [uiScaleOpen, setUiScaleOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(initialPrefs.panelOpen);
  const [leftPanelOpen, setLeftPanelOpen] = useState(initialPrefs.leftPanelOpen);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportScope, setExportScope] = useState<'all' | 'selection'>('all');
  const [exportPreviewOpen, setExportPreviewOpen] = useState(false);
  const [embedMetadata, setEmbedMetadata] = useState(true);
  const [isotopeOpen, setIsotopeOpen] = useState(false);
  const [hideCanvasHints, setHideCanvasHints] = useState<boolean>(() => {
    try { return localStorage.getItem('radicraft-hide-canvas-hints') === '1'; } catch { return false; }
  });
  const canvasStageRef = useRef<HTMLDivElement>(null);
  const hintPillRef = useRef<HTMLDivElement>(null);
  const [hintDockPos, setHintDockPos] = useState<number | null>(null);
  const [stoichEntries, setStoichEntries] = useState<StoichEntry[] | null>(null);
  const [exportPreview, setExportPreview] = useState<{ url: string; width: number; height: number; empty: boolean } | null>(null);
  const [ringMenuOpen, setRingMenuOpen] = useState(false);
  const [ringTemplate, setRingTemplate] = useState<RingTemplate>(ringTemplates[0]);
  const [ringAngle, setRingAngle] = useState(0);
  const [ringCursor, setRingCursor] = useState<{ x: number; y: number } | null>(null);
  const [ringFreeDrag, setRingFreeDrag] = useState(false);
  const ringPressRef = useRef<{ x: number; y: number } | null>(null);
  const [cipEnabled, setCipEnabled] = useState(initialPrefs.cipEnabled);
  const [documentStyle, setDocumentStyle] = useState<DocumentStyle>(initialPrefs.documentStyle);
  const [customStylePresets, setCustomStylePresets] = useState<DocumentStyle[]>(() => {
    try {
      const raw = localStorage.getItem('radicraft-custom-style-presets-v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed as DocumentStyle[];
      }
    } catch { /* ignore */ }
    return [];
  });
  const saveCurrentStyleAsPreset = () => {
    const defaultName = L(`Mi estilo ${customStylePresets.length + 1}`, `My preset ${customStylePresets.length + 1}`);
    const name = window.prompt(L('Nombre del preset de estilo:', 'Style preset name:'), defaultName)?.trim();
    if (!name) return;
    const nextPreset: DocumentStyle = { ...documentStyle, id: `custom-${Date.now().toString(36)}`, name };
    const next = [...customStylePresets, nextPreset];
    setCustomStylePresets(next);
    setDocumentStyle(nextPreset);
    try { localStorage.setItem('radicraft-custom-style-presets-v1', JSON.stringify(next)); } catch { /* ignore */ }
    setNotice(L(`Preset "${name}" guardado`, `Saved preset "${name}"`));
  };
  const deleteCustomStylePreset = (id: string) => {
    const next = customStylePresets.filter((p) => p.id !== id);
    setCustomStylePresets(next);
    try { localStorage.setItem('radicraft-custom-style-presets-v1', JSON.stringify(next)); } catch { /* ignore */ }
  };
  const activeBondLen = documentStyle.bondLength ?? BOND_LENGTH;
  const applyDocumentStyle = (next: DocumentStyle) => {
    const prevLen = documentStyle.bondLength ?? BOND_LENGTH;
    const nextLen = next.bondLength ?? BOND_LENGTH;
    const shouldScale = Math.abs(nextLen - prevLen) > 0.01 || next.id !== documentStyle.id;
    if (shouldScale && drawing.atoms.length > 0 && drawing.bonds.length > 0) {
      const atomById = new Map(drawing.atoms.map((a) => [a.id, a]));
      const visited = new Set<string>();
      const adj = new Map<string, string[]>();
      drawing.bonds.forEach((b) => {
        if (!adj.has(b.a)) adj.set(b.a, []);
        if (!adj.has(b.b)) adj.set(b.b, []);
        adj.get(b.a)!.push(b.b);
        adj.get(b.b)!.push(b.a);
      });
      const scaledMap = new Map<string, { x: number; y: number }>();
      for (const atom of drawing.atoms) {
        if (visited.has(atom.id)) continue;
        const comp: Atom[] = [];
        const compIds = new Set<string>();
        const stack = [atom.id];
        while (stack.length) {
          const cur = stack.pop()!;
          if (visited.has(cur)) continue;
          visited.add(cur);
          const a = atomById.get(cur);
          if (a) {
            comp.push(a);
            compIds.add(a.id);
          }
          for (const nb of adj.get(cur) ?? []) {
            if (!visited.has(nb)) stack.push(nb);
          }
        }
        const lens: number[] = [];
        for (const b of drawing.bonds) {
          if (compIds.has(b.a) && compIds.has(b.b)) {
            const a1 = atomById.get(b.a), a2 = atomById.get(b.b);
            if (a1 && a2) {
              const d = Math.hypot(a2.x - a1.x, a2.y - a1.y);
              if (d > 1) lens.push(d);
            }
          }
        }
        if (!lens.length) continue;
        lens.sort((x, y) => x - y);
        const curLen = lens[Math.floor(lens.length / 2)];
        const ratio = nextLen / curLen;
        if (Math.abs(ratio - 1) <= 0.005) continue;
        const cx = comp.reduce((s, a) => s + a.x, 0) / (comp.length || 1);
        const cy = comp.reduce((s, a) => s + a.y, 0) / (comp.length || 1);
        comp.forEach((a) => {
          scaledMap.set(a.id, {
            x: cx + (a.x - cx) * ratio,
            y: cy + (a.y - cy) * ratio,
          });
        });
      }
      if (scaledMap.size > 0) {
        setDrawing((d) => {
          const nextAtoms = d.atoms.map((a) => {
            const p = scaledMap.get(a.id);
            return p ? { ...a, x: p.x, y: p.y } : a;
          });
          const hasAromatic = d.notes.some((n) => n.kind === 'aromatic_ring');
          if (!hasAromatic) return { ...d, atoms: nextAtoms };
          const oldRings = findAllRings(d.atoms, d.bonds);
          const newRings = findAllRings(nextAtoms, d.bonds);
          const fallbackRatio = prevLen > 0.01 ? nextLen / prevLen : 1;
          const nextNotes = d.notes.map((n) => {
            if (n.kind !== 'aromatic_ring') return n;
            const ringIdx = oldRings.findIndex(
              (r) => Math.hypot(n.x - r.cx, n.y - r.cy) <= Math.max(16, r.inradius * 0.85),
            );
            if (ringIdx >= 0 && newRings[ringIdx]) {
              const nr = newRings[ringIdx];
              return { ...n, x: nr.cx, y: nr.cy, size: nr.circleRadius };
            }
            const curSize = n.size ?? Math.max(6, Math.round(prevLen * 0.54));
            return { ...n, size: Math.max(6, Math.round(curSize * fallbackRatio * 10) / 10) };
          });
          return { ...d, atoms: nextAtoms, notes: nextNotes };
        });
      }
    }
    setDocumentStyle(next);
  };
  const cpkMode = documentStyle.cpk;
  const setCpkMode = useCallback((updater: boolean | ((prev: boolean) => boolean)) => {
    setDocumentStyle((prev) => ({ ...prev, cpk: typeof updater === 'function' ? updater(prev.cpk) : updater }));
  }, []);
  const [styleMenuOpen, setStyleMenuOpen] = useState(false);
  const [stylePanelOpen, setStylePanelOpen] = useState(false);
  const [canvasHeaderOpen, setCanvasHeaderOpen] = useState<boolean>(() => {
    try {
      const v = localStorage.getItem('radicraft-canvas-header-open') ?? localStorage.getItem('chemraw-canvas-header-open');
      return v !== '0';
    } catch { return true; }
  });
  useEffect(() => {
    try { localStorage.setItem('radicraft-canvas-header-open', canvasHeaderOpen ? '1' : '0'); } catch { /* ignore */ }
  }, [canvasHeaderOpen]);
  const styleSnapshotRef = useRef<DocumentStyle | null>(null);
  const styleSelectorRef = useRef<HTMLDivElement>(null);
  const colorPopoverRef = useRef<HTMLDivElement>(null);
  const [colorPopoverOpen, setColorPopoverOpen] = useState(false);
  const [activeDrawColor, setActiveDrawColor] = useState('');
  const openStylePanel = () => {
    styleSnapshotRef.current = { ...documentStyle };
    setStylePanelOpen(true);
  };
  const applyStylePanel = () => {
    styleSnapshotRef.current = null;
    setStylePanelOpen(false);
  };
  const cancelStylePanel = () => {
    if (styleSnapshotRef.current) {
      const snap = styleSnapshotRef.current;
      applyDocumentStyle(snap);
      styleSnapshotRef.current = null;
    }
    setStylePanelOpen(false);
  };
  useEffect(() => {
    if (!stylePanelOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cancelStylePanel();
      } else if (e.key === 'Enter') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'SELECT' || tag === 'BUTTON') return;
        if (tag === 'INPUT' && (e.target as HTMLInputElement).classList.contains('editable-num-input')) return;
        if (tag === 'INPUT' && (e.target as HTMLInputElement).classList.contains('hex-input')) return;
        e.preventDefault();
        applyStylePanel();
      }
    };
    const onOutside = (e: MouseEvent) => {
      if (styleSelectorRef.current && !styleSelectorRef.current.contains(e.target as Node)) {
        applyStylePanel();
      }
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('mousedown', onOutside);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('mousedown', onOutside);
    };
  }, [stylePanelOpen]);
  useEffect(() => {
    if (!colorPopoverOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (colorPopoverRef.current && !colorPopoverRef.current.contains(e.target as Node)) {
        setColorPopoverOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [colorPopoverOpen]);
  const [inlineLabel, setInlineLabel] = useState<{ atomId: string; value: string } | null>(null);
  const [chainStart, setChainStart] = useState<{ x: number; y: number } | null>(null);
  const [chainEnd, setChainEnd] = useState<{ x: number; y: number } | null>(null);
  const [mirrorAngle, setMirrorAngle] = useState<number>(90); // 90° = vertical mirror plane by default
  const [mirrorCursor, setMirrorCursor] = useState<{ x: number; y: number } | null>(null);
  const [orbitalAngle, setOrbitalAngle] = useState<number>(0);
  const [orbitalSize, setOrbitalSize] = useState<number>(28);
  const [orbitalShowSigns, setOrbitalShowSigns] = useState<boolean>(false);
  const [orbitalCursor, setOrbitalCursor] = useState<{ x: number; y: number; alt?: boolean } | null>(null);
  const [arrowLength, setArrowLength] = useState<number>(92);
  const [arrowWidth, setArrowWidth] = useState<number>(1.8);
  const [arrowAngle, setArrowAngle] = useState<number>(0);
  const [arrowFlip, setArrowFlip] = useState<boolean>(false);
  const [arrowCursor, setArrowCursor] = useState<{ x: number; y: number; alt?: boolean } | null>(null);
  const [curvedDrag, setCurvedDrag] = useState<{ kind: 'curved' | 'fishhook'; x1: number; y1: number; x2: number; y2: number; s1: boolean; s2: boolean } | null>(null);
  const [curveEditDrag, setCurveEditDrag] = useState<{ noteId: string; handle: 'start' | 'end' | 'apex'; anchorX: number; anchorY: number } | null>(null);
  const [cycleConfig, setCycleConfig] = useState<{ steps: 3 | 4 | 5 | 6; radius: number; preset?: 'suzuki' | 'heck'; customId?: string; angle: number }>({ steps: 3, radius: 115, angle: 0 });
  type CustomCyclePreset = { id: string; name: string; atoms: Atom[]; bonds: Bond[]; notes: Note[] };
  const [customCyclePresets, setCustomCyclePresets] = useState<CustomCyclePreset[]>(() => {
    try {
      const raw = localStorage.getItem('radicraft-custom-cycle-presets-v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed as CustomCyclePreset[];
      }
    } catch { /* ignore */ }
    return [];
  });
  const saveSelectionAsCyclePreset = () => {
    const selAtoms = drawing.atoms.filter((a) => selected.includes(a.id));
    const selAtomIds = new Set(selAtoms.map((a) => a.id));
    const selBonds = drawing.bonds.filter((b) => selAtomIds.has(b.a) && selAtomIds.has(b.b));
    const selNotes = drawing.notes.filter((n) => selected.includes(n.id));
    if (selAtoms.length === 0 && selNotes.length === 0) {
      setNotice(L('Selecciona primero el ciclo que quieras guardar', 'Select the cycle you want to save first'));
      return;
    }
    const defaultName = L(`Mi ciclo ${customCyclePresets.length + 1}`, `My cycle ${customCyclePresets.length + 1}`);
    const name = window.prompt(L('Nombre del preset de ciclo:', 'Cycle preset name:'), defaultName)?.trim();
    if (!name) return;
    const xs = [...selAtoms.map((a) => a.x), ...selNotes.map((n) => n.x)];
    const ys = [...selAtoms.map((a) => a.y), ...selNotes.map((n) => n.y)];
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const relAtoms = selAtoms.map((a) => ({ ...a, x: Number((a.x - cx).toFixed(2)), y: Number((a.y - cy).toFixed(2)) }));
    const relNotes = selNotes.map((n) => ({ ...n, x: Number((n.x - cx).toFixed(2)), y: Number((n.y - cy).toFixed(2)) }));
    const nextPreset: CustomCyclePreset = {
      id: `cycle-${Date.now().toString(36)}`,
      name,
      atoms: relAtoms,
      bonds: selBonds.map((b) => ({ ...b })),
      notes: relNotes,
    };
    const next = [...customCyclePresets, nextPreset];
    setCustomCyclePresets(next);
    try { localStorage.setItem('radicraft-custom-cycle-presets-v1', JSON.stringify(next)); } catch { /* ignore */ }
    setNotice(L(`Preset de ciclo "${name}" guardado`, `Saved cycle preset "${name}"`));
  };
  const deleteCustomCyclePreset = (presetId: string) => {
    const next = customCyclePresets.filter((p) => p.id !== presetId);
    setCustomCyclePresets(next);
    try { localStorage.setItem('radicraft-custom-cycle-presets-v1', JSON.stringify(next)); } catch { /* ignore */ }
    if (cycleConfig.customId === presetId) {
      setCycleConfig((prev) => ({ ...prev, customId: undefined }));
    }
  };
  const [cycleCursor, setCycleCursor] = useState<{ x: number; y: number } | null>(null);
  const [stereoProjKind, setStereoProjKind] = useState<'chair_ax_eq' | 'newman_stag' | 'newman_eclip'>('chair_ax_eq');
  const [projCursor, setProjCursor] = useState<{ x: number; y: number } | null>(null);
  const [activePhotochemChip, setActivePhotochemChip] = useState<string>('hν');
  const [chipCursor, setChipCursor] = useState<{ x: number; y: number } | null>(null);
  const [chipFontSize, setChipFontSize] = useState<number>(16);
  const [levelJumpConfig, setLevelJumpConfig] = useState<{
    lower: string;
    upper: string;
    gap: number;
    width: number;
    arrowType: 'hv_up' | 'hv_down' | 'nonrad_down' | 'dashed_down';
    arrowLabel: string;
  }>({
    lower: 'S₀',
    upper: 'S₁',
    gap: 108,
    width: 88,
    arrowType: 'hv_up',
    arrowLabel: 'hν',
  });
  const [levelJumpCursor, setLevelJumpCursor] = useState<{ x: number; y: number } | null>(null);
  const [energyLevelConfig, setEnergyLevelConfig] = useState<{
    text: string;
    length: number;
    strokeWidth: number;
    fontSize: number;
    borderStyle: 'solid' | 'dashed';
    labelPos: 'right' | 'left';
    color: string;
  }>({
    text: 'S₁',
    length: 76,
    strokeWidth: 2.8,
    fontSize: 13,
    borderStyle: 'solid',
    labelPos: 'right',
    color: '',
  });
  const [energyLevelCursor, setEnergyLevelCursor] = useState<{ x: number; y: number } | null>(null);
  const [highlightBoxConfig, setHighlightBoxConfig] = useState<{
    text: string;
    width: number;
    height: number;
    color: string;
    fillOpacity: number;
    borderStyle: 'dashed' | 'solid';
    cornerRadius: number;
    fontSize: number;
    labelPos: 'top' | 'bottom' | 'inside';
  }>({
    text: '',
    width: 110,
    height: 76,
    color: '#3b82f6',
    fillOpacity: 0.14,
    borderStyle: 'dashed',
    cornerRadius: 10,
    fontSize: 11,
    labelPos: 'top',
  });
  const [highlightBoxCursor, setHighlightBoxCursor] = useState<{ x: number; y: number } | null>(null);
  const [bracketCursor, setBracketCursor] = useState<{ x: number; y: number } | null>(null);
  const [bracketSize, setBracketSize] = useState<{ w: number; h: number }>({ w: 52, h: 52 });
  const [shapeConfig, setShapeConfig] = useState<{
    text: string;
    width: number;
    height: number;
    color: string;
    fillOpacity: number;
    borderStyle: 'solid' | 'dashed';
    cornerRadius: number;
    strokeWidth: number;
    fontSize: number;
    flip: boolean;
  }>({
    text: '',
    width: 124,
    height: 64,
    color: '',
    fillOpacity: 0.1,
    borderStyle: 'solid',
    cornerRadius: 8,
    strokeWidth: 1.7,
    fontSize: 12.5,
    flip: false,
  });
  const [shapeCursor, setShapeCursor] = useState<{ x: number; y: number } | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; canvasPt: { x: number; y: number }; atomId?: string; bondId?: string; noteId?: string; isSelection?: boolean } | null>(null);
  const [ctxHoverColor, setCtxHoverColor] = useState<string | null>(null);
  useEffect(() => {
    if (!contextMenu) setCtxHoverColor(null);
  }, [contextMenu]);
  const [chainCisIndices, setChainCisIndices] = useState<number[]>([]);
  const [chainLockedBaseAngle, setChainLockedBaseAngle] = useState<number | null>(null);
  const chainDragRef = useRef<{ startPt: { x: number; y: number }; moved: boolean } | null>(null);
  const [chainLengthDialog, setChainLengthDialog] = useState<{ start: { x: number; y: number }; angle: number } | null>(null);
  const [chainLengthInput, setChainLengthInput] = useState('8');
  const [chainFlip, setChainFlip] = useState<1 | -1>(1);
  const [dialog, setDialog] = useState<'smiles' | 'text' | 'name' | null>(null);
  const [dialogText, setDialogText] = useState('');
  const [textPosition, setTextPosition] = useState({ x: 460, y: 330 });
  const [notice, setNotice] = useState('');
  const [viewer3D, setViewer3D] = useState<{ atoms: Atom3D[]; xyzText: string; mol3dText?: string; totalCharge: number } | null>(null);
  const [compChemData, setCompChemData] = useState<{ atoms: Atom3D[]; totalCharge: number } | null>(null);
  const [nmrData, setNmrData] = useState<{ drawing: Drawing; molfile: string; nucleus: NmrNucleus; scopeLabel: string } | null>(null);
  const [energyProfileOpen, setEnergyProfileOpen] = useState(false);
  const [customTemplates, setCustomTemplates] = useState<CustomTemplateData[]>(() => {
    try {
      const raw = localStorage.getItem(CUSTOM_TEMPLATES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as CustomTemplateData[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch { /* ignore */ }
    return [];
  });
  useEffect(() => {
    try { localStorage.setItem(CUSTOM_TEMPLATES_KEY, JSON.stringify(customTemplates)); } catch { /* ignore */ }
  }, [customTemplates]);
  const [iupacName, setIupacName] = useState<{ smiles: string; value: string; inchiKey: string; loading: boolean }>({ smiles: '', value: '', inchiKey: '', loading: false });
  const [iupacManualSmiles, setIupacManualSmiles] = useState('');
  const iupacCacheRef = useRef<Map<string, { name: string; inchiKey: string }>>(new Map());
  const [calcBusy, setCalcBusy] = useState<{ label: string } | null>(null);
  const conformerWorkerRef = useRef<Worker | null>(null);
  const cancelConformerCalc = useCallback(() => {
    if (conformerWorkerRef.current) {
      conformerWorkerRef.current.terminate();
      conformerWorkerRef.current = null;
    }
    setCalcBusy(null);
    setNotice('Cálculo 3D cancelado');
  }, []);
  useEffect(() => {
    if (!calcBusy) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey)) {
        e.preventDefault();
        e.stopPropagation();
        cancelConformerCalc();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [calcBusy, cancelConformerCalc]);
  const [quickImportOpen, setQuickImportOpen] = useState(false);
  const [cheatsheetOpen, setCheatsheetOpen] = useState(false);
  const [rotationDialog, setRotationDialog] = useState<'ring' | 'selection' | 'mirror' | 'orbital' | 'arrow' | null>(null);
  const [rotationInput, setRotationInput] = useState('30');
  const [scaleDialogOpen, setScaleDialogOpen] = useState(false);
  const [scaleInput, setScaleInput] = useState('125');
  const [openSections, setOpenSections] = useState(initialPrefs.openSections);
  const [ringSearch, setRingSearch] = useState('');
  const [openRingCats, setOpenRingCats] = useState<Record<string, boolean>>({});
  const toggleRingCat = (cat: string) => setOpenRingCats((prev) => ({ ...prev, [cat]: !prev[cat] }));
  const toggleSection = (key: keyof typeof openSections) => setOpenSections((s) => ({ ...s, [key]: !s[key] }));
  const [editingNote, setEditingNote] = useState<Note | null>(null);
  const [latexModal, setLatexModal] = useState<{ noteId?: string; x: number; y: number; tex: string; fontSize: number; color: string } | null>(null);
  const [textModal, setTextModal] = useState<{ noteId?: string; x: number; y: number; text: string; fontFamily: string; fontSize: number; bold: boolean; italic: boolean; underline: boolean; textAlign: 'start' | 'middle' | 'end'; color: string } | null>(null);
  const [, setLatexTick] = useState(0);
  useEffect(() => {
    const missing = drawing.notes.filter((n) => n.kind === 'latex' && n.text && !getCachedLatexSvg(n.text));
    if (!missing.length) return;
    let cancelled = false;
    void Promise.all(missing.map((n) => renderLatexToSvgAsync(n.text ?? ''))).then(() => {
      if (!cancelled) setLatexTick((t) => t + 1);
    });
    return () => { cancelled = true; };
  }, [drawing.notes]);
  const [renamingTab, setRenamingTab] = useState<{ id: string; value: string } | null>(null);
  const [closingTabId, setClosingTabId] = useState<string | null>(null);
  const [closingAppOpen, setClosingAppOpen] = useState(false);
  const docTabsRef = useRef<HTMLDivElement | null>(null);
  const [tabScrollState, setTabScrollState] = useState<{ left: boolean; right: boolean }>({ left: false, right: false });
  const updateTabScrollState = useCallback(() => {
    const el = docTabsRef.current;
    if (!el) return;
    setTabScrollState({
      left: el.scrollLeft > 2,
      right: el.scrollLeft + el.clientWidth < el.scrollWidth - 2,
    });
  }, []);
  useEffect(() => {
    const hasAnyContent = tabs.some((t) => t.drawing.atoms.length > 0 || t.drawing.bonds.length > 0 || t.drawing.notes.length > 0);
    const shouldGuard = !restoreSession && hasAnyContent;
    const bridge = typeof window !== 'undefined' ? (window.radicraftDesktop ?? window.chemrawDesktop) : undefined;
    bridge?.setCloseGuard?.(shouldGuard);
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!shouldGuard || bridge?.isDesktop) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [tabs, restoreSession]);
  useEffect(() => {
    const bridge = typeof window !== 'undefined' ? (window.radicraftDesktop ?? window.chemrawDesktop) : undefined;
    if (!bridge?.onCloseRequested) return;
    return bridge.onCloseRequested(() => setClosingAppOpen(true));
  }, []);
  useEffect(() => {
    updateTabScrollState();
    window.addEventListener('resize', updateTabScrollState);
    return () => window.removeEventListener('resize', updateTabScrollState);
  }, [tabs, updateTabScrollState]);
  useLayoutEffect(() => {
    const stageEl = canvasStageRef.current;
    if (!stageEl) return;
    const measure = () => {
      const pillEl = hintPillRef.current;
      const qbEl = stageEl.querySelector('.canvas-quickbar') as HTMLElement | null;
      const zmEl = stageEl.querySelector('.zoom-controls') as HTMLElement | null;
      if (!pillEl || !qbEl || !zmEl) {
        setHintDockPos((prev) => (prev === null ? prev : null));
        return;
      }
      const stageRect = stageEl.getBoundingClientRect();
      const qbRect = qbEl.getBoundingClientRect();
      const zmRect = zmEl.getBoundingClientRect();
      const itemsEl = pillEl.querySelector('.canvas-hint-items');
      const dismissEl = pillEl.querySelector('.canvas-hint-dismiss') as HTMLElement | null;
      const itemsNaturalW = itemsEl
        ? Array.from(itemsEl.children).reduce((sum, el, i) => sum + (el as HTMLElement).offsetWidth + (i > 0 ? 10 : 0), 0)
        : 0;
      const naturalW = itemsNaturalW + (dismissEl ? dismissEl.offsetWidth + 12 : 0) + 30;
      const availLeft = qbRect.right - stageRect.left + 12;
      const availRight = zmRect.left - stageRect.left - 12;
      const avail = availRight - availLeft;
      if (avail >= naturalW) {
        const center = Math.round((availLeft + availRight) / 2);
        setHintDockPos((prev) => (prev === center ? prev : center));
      } else {
        setHintDockPos((prev) => (prev === null ? prev : null));
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(stageEl);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [hideCanvasHints, tool, selected, leftPanelOpen, panelOpen, chainStart, chainEnd, ringAngle, mirrorAngle, orbitalAngle, arrowAngle, lang]);
  const [tracingImage, setTracingImage] = useState<{ url: string; opacity: number; x: number; y: number; width: number; height: number; scale: number; angle: number; locked: boolean } | null>(null);
  const tracingUrl = tracingImage?.url;
  useEffect(() => {
    if (!tracingUrl || !tracingUrl.startsWith('blob:')) return;
    return () => { URL.revokeObjectURL(tracingUrl); };
  }, [tracingUrl]);
  const tracingDragRef = useRef<{ mode: 'move' | 'scale' | 'rotate'; startPt: { x: number; y: number }; origX: number; origY: number; origScale: number; origAngle: number; startDist: number; startAng: number } | null>(null);
  const [internalClipboard, setInternalClipboard] = useState<{ atoms: Atom[]; bonds: Bond[]; notes: Note[] } | null>(null);
  const [spacePanning, setSpacePanning] = useState(false);
  const panDragRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const pinchRef = useRef<{ dist: number; cx: number; cy: number; startZoom: number; startPan: { x: number; y: number } } | null>(null);
  const rotDragRef = useRef<{ cx: number; cy: number; startAngle: number; origAtoms: Map<string, { x: number; y: number }>; origNotes: Map<string, { x: number; y: number; angle: number }> } | null>(null);
  const scaleDragRef = useRef<{ cx: number; cy: number; startDist: number; origAtoms: Map<string, { x: number; y: number }>; origNotes: Map<string, { x: number; y: number; size?: number; length?: number; radius?: number; width?: number; height?: number; fontSize?: number; strokeWidth?: number }> } | null>(null);
  const [draggingFile, setDraggingFile] = useState(false);
  const [gridMode, setGridMode] = useState<'dots' | 'hex' | 'none'>(initialPrefs.gridMode);
  const [gridSnap, setGridSnap] = useState(initialPrefs.gridSnap);
  const [gridScale, setGridScale] = useState(initialPrefs.gridScale);
  const [gridAngle, setGridAngle] = useState(initialPrefs.gridAngle);
  const [gridContrast, setGridContrast] = useState(initialPrefs.gridContrast ?? 35);
  const [gridPopoverOpen, setGridPopoverOpen] = useState(false);
  const [smartGuidesEnabled, setSmartGuidesEnabled] = useState(initialPrefs.smartGuidesEnabled);
  const [offlineMode, setOfflineMode] = useState(Boolean(initialPrefs.offlineMode));
  const [stickyGraphicTool, setStickyGraphicTool] = useState(Boolean(initialPrefs.stickyGraphicTool));
  const getArmedSymbolSize = (kind: string) =>
    Math.max(4, Math.round(getDefaultSymbolSize(kind, 28) * (orbitalSize / 28) * 10) / 10);
  const finishGraphicPlacement = (ids: string[]) => {
    if (!stickyGraphicTool) {
      setSelected(ids);
      setTool('select');
      setOrbitalCursor(null);
      setArrowCursor(null);
      setChipCursor(null);
      setLevelJumpCursor(null);
      setEnergyLevelCursor(null);
      setHighlightBoxCursor(null);
      setBracketCursor(null);
      setShapeCursor(null);
    } else {
      // Keep the tool armed for continuous placement without leaving the placed item selected
      // so cursor scaling/rotation only affects the next item to be placed.
      setSelected([]);
    }
  };
  const [customShortcuts, setCustomShortcuts] = useState<Record<string, string>>(initialPrefs.customShortcuts ?? {});
  const resolvedShortcuts = useMemo(() => ({ ...DEFAULT_SHORTCUTS, ...customShortcuts }), [customShortcuts]);
  const shortcutByCombo = useMemo(() => {
    const map = new Map<string, string>();
    for (const [actionId, combo] of Object.entries(resolvedShortcuts)) {
      if (combo) map.set(combo, actionId);
    }
    return map;
  }, [resolvedShortcuts]);
  useEffect(() => {
    const prefs: StoredUserPrefs = {
      lang,
      themeMode,
      customThemes,
      uiScale,
      panelOpen,
      leftPanelOpen,
      cipEnabled,
      documentStyle,
      openSections,
      gridMode,
      gridSnap,
      gridScale,
      gridAngle,
      gridContrast,
      smartGuidesEnabled,
      restoreSession,
      autoLookupIupac,
      offlineMode,
      stickyGraphicTool,
      customShortcuts,
    };
    try {
      localStorage.setItem(USER_PREFS_KEY, JSON.stringify(prefs));
      localStorage.setItem('chemraw-ui-scale-v2', String(uiScale));
    } catch { /* ignore */ }
  }, [lang, themeMode, customThemes, uiScale, panelOpen, leftPanelOpen, cipEnabled, documentStyle, openSections, gridMode, gridSnap, gridScale, gridAngle, gridContrast, smartGuidesEnabled, restoreSession, autoLookupIupac, offlineMode, stickyGraphicTool, customShortcuts]);
  const [activeGuides, setActiveGuides] = useState<{ x?: number; y?: number }>({});
  const [historyByTab, setHistoryByTab] = useState<Record<string, { past: Drawing[]; future: Drawing[] }>>({});
  const history = historyByTab[activeTabId]?.past ?? [];
  const future = historyByTab[activeTabId]?.future ?? [];
  const [drag, setDrag] = useState<{ id: string; x: number; y: number; startX: number; startY: number; sticky?: boolean } | null>(null);
  const [marquee, setMarquee] = useState<{ x: number; y: number; ex: number; ey: number } | null>(null);
  const [lassoPoints, setLassoPoints] = useState<Array<{ x: number; y: number }> | null>(null);
  const [eraseCursor, setEraseCursor] = useState<{ x: number; y: number } | null>(null);
  const erasingRef = useRef(false);
  const erasedAnyRef = useRef(false);
  const [bondStart, setBondStart] = useState<string | null>(null);
  const [bondPreview, setBondPreview] = useState<{ x1: number; y1: number; x2: number; y2: number; targetId?: string } | null>(null);
  const bondDrag = useRef<{ startId: string | null; start: { x: number; y: number }; intent: 'bond' | 'atom'; endpointElement: string; shiftKey: boolean } | null>(null);
  const dragSnapshot = useRef<Drawing | null>(null);
  const movedPointer = useRef(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const atomMap = useMemo(() => new Map(drawing.atoms.map((a) => [a.id, a])), [drawing.atoms]);
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const isTransforming = Boolean(drag || rotDragRef.current || scaleDragRef.current);
  const settledDrawingRef = useRef<Drawing>(drawing);
  if (!isTransforming) {
    settledDrawingRef.current = drawing;
  }
  const chemDrawing = isTransforming ? settledDrawingRef.current : drawing;
  const isDraggingSelection = Boolean(drag);
  const smartGuideTargets = useMemo(() => {
    if (!smartGuidesEnabled || !isDraggingSelection) return [] as Array<{ cx: number; cy: number }>;
    const otherAtoms = chemDrawing.atoms.filter((a) => !selectedSet.has(a.id));
    const otherAtomMap = new Map(otherAtoms.map((a) => [a.id, a]));
    const otherAdj = new Map<string, string[]>(otherAtoms.map((a) => [a.id, []]));
    chemDrawing.bonds.forEach((b) => {
      if (otherAdj.has(b.a) && otherAdj.has(b.b)) {
        otherAdj.get(b.a)!.push(b.b);
        otherAdj.get(b.b)!.push(b.a);
      }
    });
    const seen = new Set<string>();
    const centers: Array<{ cx: number; cy: number }> = [];
    for (const oa of otherAtoms) {
      if (seen.has(oa.id)) continue;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      let count = 0;
      const q = [oa.id];
      while (q.length) {
        const cur = q.pop()!;
        if (seen.has(cur)) continue;
        seen.add(cur);
        const found = otherAtomMap.get(cur);
        if (found) {
          if (found.x < minX) minX = found.x;
          if (found.x > maxX) maxX = found.x;
          if (found.y < minY) minY = found.y;
          if (found.y > maxY) maxY = found.y;
          count += 1;
        }
        otherAdj.get(cur)?.forEach((nb) => { if (!seen.has(nb)) q.push(nb); });
      }
      if (count > 0) {
        centers.push({ cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 });
      }
    }
    chemDrawing.notes.forEach((n) => {
      if (!selectedSet.has(n.id)) centers.push({ cx: n.x, cy: n.y });
    });
    return centers;
  }, [smartGuidesEnabled, isDraggingSelection, chemDrawing, selectedSet]);
  const fallbackProperties = useMemo(() => calcFormula(chemDrawing.atoms, chemDrawing.bonds), [chemDrawing.atoms, chemDrawing.bonds]);
  const engineMolecule = useMemo(() => {
    if (!chemDrawing.atoms.length) return null;
    try { return OCL.Molecule.fromMolfile(molfileOf(expandSuperatomsForEngine(chemDrawing))); } catch { return null; }
  }, [chemDrawing]);
  const properties = useMemo(() => engineMolecule ? engineMetrics(engineMolecule) : { formula: undefined, exactMass: undefined, molecularWeight: undefined }, [engineMolecule]);
  const formula = properties.formula ? formulaWithSubscripts(properties.formula) : fallbackProperties.formula;
  const exactMass = properties.exactMass ?? fallbackProperties.mass;
  const molecularWeight = properties.molecularWeight ?? fallbackProperties.mass;
  const canonicalSmiles = useMemo(() => {
    const value = engineMolecule ? readCall(engineMolecule, 'toSmiles') : undefined;
    return typeof value === 'string' ? value : '';
  }, [engineMolecule]);
  const selectionAtoms = useMemo(() => {
    const ids = new Set<string>();
    const chemAtomIds = new Set(chemDrawing.atoms.map((a) => a.id));
    selected.forEach((selId) => {
      if (chemAtomIds.has(selId)) ids.add(selId);
    });
    chemDrawing.bonds.forEach((bond) => {
      if (selectedSet.has(bond.id)) { ids.add(bond.a); ids.add(bond.b); }
    });
    return chemDrawing.atoms.filter((atom) => ids.has(atom.id));
  }, [chemDrawing, selected, selectedSet]);
  const selectionDrawing = useMemo<Drawing>(() => {
    const ids = new Set(selectionAtoms.map((atom) => atom.id));
    return { atoms: selectionAtoms, bonds: chemDrawing.bonds.filter((bond) => ids.has(bond.a) && ids.has(bond.b)), notes: [] };
  }, [chemDrawing.bonds, selectionAtoms]);
  const selectionEngine = useMemo(() => {
    if (!selectionAtoms.length) return null;
    try { return OCL.Molecule.fromMolfile(molfileOf(expandSuperatomsForEngine(selectionDrawing))); } catch { return null; }
  }, [selectionAtoms.length, selectionDrawing]);
  const selectionMetrics = useMemo(() => selectionEngine ? engineMetrics(selectionEngine) : null, [selectionEngine]);
  const selectionCanonical = useMemo(() => selectionEngine ? readCall(selectionEngine, 'toSmiles') : undefined, [selectionEngine]);
  const activeFormula = selectionAtoms.length ? (selectionMetrics?.formula ? formulaWithSubscripts(selectionMetrics.formula) : calcFormula(selectionDrawing.atoms, selectionDrawing.bonds).formula) : formula;
  const activeExactMass = selectionAtoms.length ? (selectionMetrics?.exactMass ?? calcFormula(selectionDrawing.atoms, selectionDrawing.bonds).mass) : exactMass;
  const activeMolecularWeight = selectionAtoms.length ? (selectionMetrics?.molecularWeight ?? calcFormula(selectionDrawing.atoms, selectionDrawing.bonds).mass) : molecularWeight;
  const activeCanonicalSmiles = selectionAtoms.length ? (typeof selectionCanonical === 'string' ? selectionCanonical : '') : canonicalSmiles;
  const propertyScope = selectionAtoms.length ? L('Selección', 'Selection') : L('Documento completo', 'Full document');
  const moleculeComponentCount = useMemo(() => {
    if (!chemDrawing.atoms.length) return 0;
    const adj = new Map<string, string[]>(chemDrawing.atoms.map((a) => [a.id, []]));
    chemDrawing.bonds.forEach((b) => {
      adj.get(b.a)?.push(b.b);
      adj.get(b.b)?.push(b.a);
    });
    const visited = new Set<string>();
    let count = 0;
    for (const atom of chemDrawing.atoms) {
      if (visited.has(atom.id)) continue;
      count += 1;
      const queue = [atom.id];
      while (queue.length) {
        const cur = queue.pop()!;
        if (visited.has(cur)) continue;
        visited.add(cur);
        for (const nb of adj.get(cur) ?? []) {
          if (!visited.has(nb)) queue.push(nb);
        }
      }
    }
    return count;
  }, [chemDrawing.atoms, chemDrawing.bonds]);
  const showMolecularAnalysis = selectionAtoms.length > 0 || moleculeComponentCount === 1;

  // Automatic stereochemical isomer detector when 2 molecules are selected (or 2 exist on canvas)
  const isomerRelation = useMemo(() => {
    const scopeAtoms = selectionAtoms.length > 0 ? selectionAtoms : chemDrawing.atoms;
    if (scopeAtoms.length < 2) return null;
    const scopeIds = new Set(scopeAtoms.map((a) => a.id));
    const scopeBonds = chemDrawing.bonds.filter((b) => scopeIds.has(b.a) && scopeIds.has(b.b));
    const adj = new Map<string, string[]>();
    scopeAtoms.forEach((a) => adj.set(a.id, []));
    scopeBonds.forEach((b) => {
      adj.get(b.a)?.push(b.b);
      adj.get(b.b)?.push(b.a);
    });
    const visited = new Set<string>();
    const comps: Drawing[] = [];
    for (const a of scopeAtoms) {
      if (visited.has(a.id)) continue;
      const queue = [a.id];
      visited.add(a.id);
      const compIds = new Set<string>([a.id]);
      while (queue.length) {
        const cur = queue.pop()!;
        for (const nb of adj.get(cur) ?? []) {
          if (!visited.has(nb)) { visited.add(nb); compIds.add(nb); queue.push(nb); }
        }
      }
      comps.push({
        atoms: scopeAtoms.filter((at) => compIds.has(at.id)),
        bonds: scopeBonds.filter((bn) => compIds.has(bn.a) && compIds.has(bn.b)),
        notes: [],
      });
    }
    if (comps.length !== 2) return null;
    return detectIsomerRelation(comps[0], comps[1], lang);
  }, [selectionAtoms, chemDrawing.atoms, chemDrawing.bonds, lang]);

  // IUPAC name + InChIKey lookup (PubChem -> NCI Cactus fallback): opt-in by default (autoLookupIupac=false) or on-demand
  useEffect(() => {
    const canLookup = autoLookupIupac || (iupacManualSmiles !== '' && iupacManualSmiles === activeCanonicalSmiles.trim());
    const smi = !offlineMode && canLookup && showMolecularAnalysis ? activeCanonicalSmiles.trim() : '';
    if (!smi) {
      setIupacName({ smiles: '', value: '', inchiKey: '', loading: false });
      return;
    }
    const cached = iupacCacheRef.current.get(smi);
    if (cached !== undefined) {
      setIupacName({ smiles: smi, value: cached.name, inchiKey: cached.inchiKey, loading: false });
      return;
    }
    const controller = new AbortController();
    setIupacName({ smiles: smi, value: '', inchiKey: '', loading: true });
    const timer = window.setTimeout(async () => {
      let found = '';
      let foundKey = '';
      try {
        const resp = await fetch(
          `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/smiles/${encodeURIComponent(smi)}/property/IUPACName,InChIKey/JSON`,
          { signal: controller.signal },
        );
        if (resp.ok) {
          const data = await resp.json() as { PropertyTable?: { Properties?: Array<{ IUPACName?: string; InChIKey?: string }> } };
          found = data.PropertyTable?.Properties?.[0]?.IUPACName?.trim() ?? '';
          foundKey = data.PropertyTable?.Properties?.[0]?.InChIKey?.trim() ?? '';
        }
      } catch { /* fallback below */ }
      if (!found && !controller.signal.aborted) {
        try {
          const cactus = await fetch(
            `https://cactus.nci.nih.gov/chemical/structure/${encodeURIComponent(smi)}/iupac_name`,
            { signal: controller.signal },
          );
          if (cactus.ok) {
            const txt = (await cactus.text()).trim().split(/\r?\n/)[0]?.trim() ?? '';
            if (txt && !txt.startsWith('<')) found = txt;
          }
        } catch { /* ignore */ }
      }
      if (!controller.signal.aborted) {
        iupacCacheRef.current.set(smi, { name: found, inchiKey: foundKey });
        setIupacName({ smiles: smi, value: found, inchiKey: foundKey, loading: false });
      }
    }, 450);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [offlineMode, autoLookupIupac, iupacManualSmiles, showMolecularAnalysis, activeCanonicalSmiles]);
  const activeCalc = useMemo(() => selectionAtoms.length ? calcFormula(selectionDrawing.atoms, selectionDrawing.bonds) : fallbackProperties, [selectionAtoms.length, selectionDrawing, fallbackProperties]);
  const elementalAnalysis = useMemo(() => calcElementalAnalysis(activeCalc.counts), [activeCalc.counts]);
  const physChem = useMemo(() => calcPhysChemProperties(selectionAtoms.length ? selectionEngine : engineMolecule), [selectionAtoms.length, selectionEngine, engineMolecule]);
  const msAdducts = useMemo(() => calcMsAdducts(activeExactMass), [activeExactMass]);
  const structureWarnings = useMemo(() => validateDrawingStructure(chemDrawing, fallbackProperties.invalid, lang), [chemDrawing, fallbackProperties.invalid, lang]);
  const selectedExpandableAtom = useMemo(() => {
    if (selected.length !== 1) return null;
    const atom = atomMap.get(selected[0]);
    if (!atom) return null;
    const gKey = normalizeGroupKey(atom.element);
    return GROUP_DEFINITIONS[gKey] ? { atom, group: GROUP_DEFINITIONS[gKey] } : null;
  }, [selected, atomMap]);

  const pushHistory = useCallback((snapshot: Drawing) => {
    setHistoryByTab((prev) => {
      const cur = prev[activeTabId] ?? { past: [], future: [] };
      return { ...prev, [activeTabId]: { past: [...cur.past.slice(-49), snapshot], future: [] } };
    });
  }, [activeTabId]);
  const commit = useCallback((next: Drawing) => {
    pushHistory(drawing);
    setDrawing(next);
  }, [drawing, pushHistory, setDrawing]);
  const undo = useCallback(() => {
    const cur = historyByTab[activeTabId];
    if (!cur?.past.length) return;
    const previous = cur.past[cur.past.length - 1];
    setHistoryByTab((prev) => {
      const entry = prev[activeTabId];
      if (!entry?.past.length) return prev;
      return {
        ...prev,
        [activeTabId]: {
          past: entry.past.slice(0, -1),
          future: [drawing, ...entry.future.slice(0, 49)],
        },
      };
    });
    setDrawing(previous);
  }, [activeTabId, drawing, historyByTab, setDrawing]);
  const redo = useCallback(() => {
    const cur = historyByTab[activeTabId];
    if (!cur?.future.length) return;
    const next = cur.future[0];
    setHistoryByTab((prev) => {
      const entry = prev[activeTabId];
      if (!entry?.future.length) return prev;
      return {
        ...prev,
        [activeTabId]: {
          past: [...entry.past.slice(-49), drawing],
          future: entry.future.slice(1),
        },
      };
    });
    setDrawing(next);
  }, [activeTabId, drawing, historyByTab, setDrawing]);
  const point = (event: { clientX: number; clientY: number }) => {
    const rect = svgRef.current?.getBoundingClientRect(); if (!rect) return { x: 0, y: 0 };
    return { x: (event.clientX - rect.left - pan.x) * 100 / zoom, y: (event.clientY - rect.top - pan.y) * 100 / zoom };
  };
  const nearestAtom = (p: { x: number; y: number }) => drawing.atoms.find((a) => Math.hypot(a.x - p.x, a.y - p.y) < 15);
  const nearestBond = (p: { x: number; y: number }): Bond | null => {
    let found: Bond | null = null, best = 14;
    drawing.bonds.forEach((bond) => {
      const a = atomMap.get(bond.a), b = atomMap.get(bond.b); if (!a || !b) return;
      const dx = b.x - a.x, dy = b.y - a.y, lengthSq = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSq));
      const distance = Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
      if (distance < best) { best = distance; found = bond; }
    });
    return found;
  };
  const smartSproutAngle = (atom: Atom) => {
    const connected = drawing.bonds.flatMap((bond) => {
      if (bond.a === atom.id) { const target = atomMap.get(bond.b); return target ? [Math.atan2(target.y - atom.y, target.x - atom.x)] : []; }
      if (bond.b === atom.id) { const target = atomMap.get(bond.a); return target ? [Math.atan2(target.y - atom.y, target.x - atom.x)] : []; }
      return [];
    });
    if (connected.length === 0) return -Math.PI / 6;
    if (connected.length === 1) {
      const base = connected[0];
      const candidates = [base + 2 * Math.PI / 3, base - 2 * Math.PI / 3];
      const score = (angle: number) => {
        const p = { x: atom.x + Math.cos(angle) * activeBondLen, y: atom.y + Math.sin(angle) * activeBondLen };
        const crowd = drawing.atoms.reduce((sum, other) => sum + 1 / (1 + Math.hypot(other.x - p.x, other.y - p.y)), 0);
        return crowd + (Math.sin(angle) > 0 ? 0.15 : 0);
      };
      return candidates.sort((a, b) => score(a) - score(b))[0];
    }
    if (connected.length === 2) {
      const first = connected[0], second = connected[1];
      const outward = first + Math.PI + second;
      const sumX = Math.cos(first) + Math.cos(second), sumY = Math.sin(first) + Math.sin(second);
      let angle = Math.atan2(-sumY, -sumX);
      if (Math.hypot(sumX, sumY) < 0.001) angle = outward / 2;
      const clockwise = { x: atom.x + Math.cos(angle) * activeBondLen, y: atom.y + Math.sin(angle) * activeBondLen };
      const reverse = { x: atom.x + Math.cos(angle + Math.PI) * activeBondLen, y: atom.y + Math.sin(angle + Math.PI) * activeBondLen };
      const crowd = (p: { x: number; y: number }) => drawing.atoms.reduce((n, other) => n + 1 / (1 + Math.hypot(other.x - p.x, other.y - p.y)), 0);
      return crowd(clockwise) <= crowd(reverse) ? angle : angle + Math.PI;
    }
    const sorted = connected.map((angle) => ((angle % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)).sort((a, b) => a - b);
    let largestGap = -1, gapStart = sorted[0];
    for (let i = 0; i < sorted.length; i += 1) {
      const start = sorted[i], end = i === sorted.length - 1 ? sorted[0] + 2 * Math.PI : sorted[i + 1];
      const gap = end - start;
      if (gap > largestGap) { largestGap = gap; gapStart = start; }
    }
    return gapStart + largestGap / 2;
  };
  const hexBondLen = (gridMode === 'hex' && gridSnap) ? activeBondLen * (gridScale / 100) : activeBondLen;
  const sproutFromAtom = (atom: Atom, kind: string, endpointElement = 'C') => {
    const angle = smartSproutAngle(atom);
    let endpoint = { x: atom.x + Math.cos(angle) * hexBondLen, y: atom.y + Math.sin(angle) * hexBondLen };
    const target = nearestAtom(endpoint);
    if (target && target.id !== atom.id) endpoint = { x: target.x, y: target.y };
    const targetId = target?.id;
    const newId = id();
    const endpointId = targetId ?? newId;
    if (targetId && drawing.bonds.some((bond) => (bond.a === atom.id && bond.b === targetId) || (bond.b === atom.id && bond.a === targetId))) return;
    const drawCol = activeDrawColor ? { color: activeDrawColor } : {};
    commit({ ...drawing, atoms: targetId ? drawing.atoms : [...drawing.atoms, { id: newId, ...endpoint, element: endpointElement, ...drawCol }], bonds: [...drawing.bonds, { id: id(), a: atom.id, b: endpointId, kind, ...drawCol }] });
  };
  const regularRingOnEdge = (a: Atom, b: Atom, size: number, toward: { x: number; y: number }) => {
    const dx = b.x - a.x, dy = b.y - a.y;
    const edgeLen = Math.hypot(dx, dy) || activeBondLen;
    const cross = dx * (toward.y - (a.y + b.y) / 2) - dy * (toward.x - (a.x + b.x) / 2);
    const turn = (cross >= 0 ? 1 : -1) * Math.PI * 2 / size;
    const points = [{ x: a.x, y: a.y }];
    let x = a.x, y = a.y, angle = Math.atan2(dy, dx);
    for (let i = 1; i < size; i += 1) {
      x += edgeLen * Math.cos(angle); y += edgeLen * Math.sin(angle);
      points.push({ x, y }); angle += turn;
    }
    return points;
  };
  const HEX_W = activeBondLen * Math.sqrt(3);
  const HEX_H = activeBondLen * 3;
  const snapToHexPoint = (p: { x: number; y: number }, mode: 'vertex' | 'center', threshold = 22) => {
    if (gridMode !== 'hex' || !gridSnap) return p;
    const gScale = gridScale / 100;
    const sBond = activeBondLen * gScale;
    const sW = sBond * Math.sqrt(3);
    const sH = sBond * 3;
    const rad = (gridAngle * Math.PI) / 180;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    const u = p.x * cos + p.y * sin;
    const v = -p.x * sin + p.y * cos;
    const tx = Math.floor(u / sW);
    const ty = Math.floor(v / sH);
    const localPts: Array<[number, number]> = mode === 'center'
      ? [[sW / 2, sBond * 1.5], [0, 0]]
      : [[sW / 2, sBond * 0.5], [0, sBond], [0, sBond * 2], [sW / 2, sBond * 2.5]];
    let best = p;
    let bestD = threshold * Math.max(0.45, sBond / BOND_LENGTH);
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        const bx = (tx + dx) * sW;
        const by = (ty + dy) * sH;
        for (const [lx, ly] of localPts) {
          const cu = bx + lx;
          const cv = by + ly;
          const cx = cu * cos - cv * sin;
          const cy = cu * sin + cv * cos;
          const d = Math.hypot(cx - p.x, cy - p.y);
          if (d < bestD) { bestD = d; best = { x: cx, y: cy }; }
        }
      }
    }
    return best;
  };
  const getHexSublatticeChainFlip = (p: { x: number; y: number }): 1 | -1 | null => {
    if (gridMode !== 'hex' || !gridSnap) return null;
    const gScale = gridScale / 100;
    const sBond = activeBondLen * gScale;
    const sW = sBond * Math.sqrt(3);
    const sH = sBond * 3;
    const rad = (gridAngle * Math.PI) / 180;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    const u = p.x * cos + p.y * sin;
    const v = -p.x * sin + p.y * cos;
    const lu = ((u % sW) + sW) % sW;
    const lv = ((v % sH) + sH) % sH;
    // Sublattice A: right-going hex edge slopes down-right (+30°, flip = -1)
    // Sublattice B: right-going hex edge slopes up-right (-30°, flip = 1)
    const dA = Math.min(
      Math.hypot(lu - sW / 2, lv - sBond * 0.5),
      Math.hypot(lu, lv - sBond * 2.0),
      Math.hypot(lu - sW, lv - sBond * 2.0),
    );
    const dB = Math.min(
      Math.hypot(lu, lv - sBond * 1.0),
      Math.hypot(lu - sW, lv - sBond * 1.0),
      Math.hypot(lu - sW / 2, lv - sBond * 2.5),
    );
    return dA < dB ? -1 : 1;
  };
  const rotatePointsAround = (atoms: Atom[], cx: number, cy: number, deg: number) => {
    if (!deg) return atoms;
    const rad = (deg * Math.PI) / 180;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    return atoms.map((a) => {
      const dx = a.x - cx, dy = a.y - cy;
      return { ...a, x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
    });
  };
  const findSnapBond = (p: { x: number; y: number }, maxDist = 28): Bond | null => {
    let best: Bond | null = null;
    let bestD = maxDist;
    for (const bond of drawing.bonds) {
      const a = atomMap.get(bond.a), b = atomMap.get(bond.b);
      if (!a || !b) continue;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const dMid = Math.hypot(p.x - mx, p.y - my);
      if (dMid < bestD) { bestD = dMid; best = bond; }
    }
    return best;
  };
  const snapGeomToExistingAtoms = (geom: { atoms: Atom[]; bonds: Bond[] }, threshold = 24) => {
    if (!drawing.atoms.length || !geom.atoms.length) return geom;
    let bestDx = 0, bestDy = 0, bestScore = -1, bestDist = threshold;
    for (const ga of geom.atoms) {
      for (const ea of drawing.atoms) {
        const d = Math.hypot(ea.x - ga.x, ea.y - ga.y);
        if (d > threshold) continue;
        const dx = ea.x - ga.x, dy = ea.y - ga.y;
        let matches = 0;
        for (const ga2 of geom.atoms) {
          const sx = ga2.x + dx, sy = ga2.y + dy;
          if (drawing.atoms.some((ea2) => Math.hypot(ea2.x - sx, ea2.y - sy) <= 10)) matches += 1;
        }
        if (matches > bestScore || (matches === bestScore && d < bestDist)) {
          bestScore = matches;
          bestDist = d;
          bestDx = dx;
          bestDy = dy;
        }
      }
    }
    if (bestScore < 1) return geom;
    return {
      atoms: geom.atoms.map((a) => ({ ...a, x: a.x + bestDx, y: a.y + bestDy })),
      bonds: geom.bonds,
    };
  };
  const makeRingGeometry = (template: RingTemplate, p: { x: number; y: number }, freePlace = false) => {
    if (template.custom) {
      const centerPt = (!freePlace && gridMode === 'hex') ? snapToHexPoint(p, 'center', 30) : p;
      const totalAngle = ringAngle + (gridMode === 'hex' && !freePlace ? gridAngle : 0);
      const rad = (totalAngle * Math.PI) / 180;
      const cos = Math.cos(rad), sin = Math.sin(rad);
      const atoms: Atom[] = template.custom.atoms.map((a) => ({
        id: id(),
        x: centerPt.x + a.dx * cos - a.dy * sin,
        y: centerPt.y + a.dx * sin + a.dy * cos,
        element: a.element,
        ...(a.charge ? { charge: a.charge } : {}),
      }));
      const bonds: Bond[] = template.custom.bonds
        .filter(([i, j]) => atoms[i] && atoms[j])
        .map(([i, j, kind]) => ({ id: id(), a: atoms[i].id, b: atoms[j].id, kind }));
      return freePlace ? { atoms, bonds } : snapGeomToExistingAtoms({ atoms, bonds }, 24);
    }
    // Magnetic edge fusion for simple polygons when hovering near an existing bond
    if (!freePlace && !template.smiles && !template.special && !template.fused && drawing.bonds.length > 0) {
      const snapBond = findSnapBond(p, 30);
      if (snapBond) {
        const a = atomMap.get(snapBond.a), b = atomMap.get(snapBond.b);
        if (a && b) {
          const pts = regularRingOnEdge(a, b, template.n, p);
          const ringAtoms: Atom[] = pts.map((pt, i) => {
            let el = 'C';
            if (i >= 2) {
              if (template.el === 'N' || template.el === 'O' || template.el === 'S') el = i === 2 ? template.el : 'C';
              if (template.el === 'NH') el = i === 2 ? 'N' : 'C';
              if (template.el === 'imid' && (i === 2 || i === 4)) el = 'N';
            }
            return { id: id(), ...pt, element: el };
          });
          const sharedIsDouble = snapBond.kind === 'double';
          const ringBonds: Bond[] = ringAtoms.map((atom, i) => {
            const next = ringAtoms[(i + 1) % ringAtoms.length];
            let kind = 'single';
            if (template.aromatic && i > 0) {
              if (template.n === 6) {
                kind = sharedIsDouble ? (i === 2 || i === 4 ? 'double' : 'single') : (i === 1 || i === 3 || i === 5 ? 'double' : 'single');
              } else if (template.n === 5) {
                kind = (i === 2 || i === 4) ? 'double' : 'single';
              }
            }
            return { id: id(), a: atom.id, b: next.id, kind };
          });
          return { atoms: ringAtoms, bonds: ringBonds };
        }
      }
    }
    if (template.smiles) {
      const centerPt = (!freePlace && gridMode === 'hex') ? snapToHexPoint(p, 'center', 30) : p;
      const effLen = (!freePlace && gridMode === 'hex') ? activeBondLen * (gridScale / 100) : activeBondLen;
      const totalAngle = ringAngle + (gridMode === 'hex' && !freePlace ? gridAngle : 0);
      const built = buildTemplateFromSmiles(template.smiles, centerPt, effLen, totalAngle) ?? { atoms: [], bonds: [] };
      return freePlace ? built : snapGeomToExistingAtoms(built, 24);
    }
    if (template.special === 'chair') {
      const chairPts = [
        { x: p.x - 58, y: p.y + 8 },
        { x: p.x - 18, y: p.y - 16 },
        { x: p.x + 32, y: p.y - 3 },
        { x: p.x + 58, y: p.y - 24 },
        { x: p.x + 18, y: p.y + 19 },
        { x: p.x - 32, y: p.y + 5 },
      ];
      const atoms = rotatePointsAround(chairPts.map((pt) => ({ id: id(), ...pt, element: 'C' })), p.x, p.y, ringAngle);
      const bonds = atoms.map((a, i) => ({ id: id(), a: a.id, b: atoms[(i + 1) % 6].id, kind: 'single' }));
      return { atoms, bonds };
    }
    if (template.special === 'anthracene' || template.special === 'quinoline') {
      const ringLen = freePlace ? activeBondLen : hexBondLen;
      const r = ringLen / (2 * Math.sin(Math.PI / 6));
      const dx = r * Math.sqrt(3);
      const count = template.special === 'anthracene' ? 3 : 2;
      const startX = p.x - ((count - 1) * dx) / 2;
      const atoms: Atom[] = [];
      const bonds: Bond[] = [];
      const findOrAdd = (pt: { x: number; y: number }, el = 'C') => {
        const hit = atoms.find((a) => Math.hypot(a.x - pt.x, a.y - pt.y) < 6);
        if (hit) return hit;
        const created = { id: id(), ...pt, element: el };
        atoms.push(created);
        return created;
      };
      const edgeSet = new Set<string>();
      for (let k = 0; k < count; k += 1) {
        const pts = polygon(startX + k * dx, p.y, 6, r, -Math.PI / 2);
        const ringAtoms = pts.map((pt, i) => findOrAdd(pt, template.special === 'quinoline' && k === 1 && i === 2 ? 'N' : 'C'));
        ringAtoms.forEach((a, i) => {
          const b = ringAtoms[(i + 1) % 6];
          const key = [a.id, b.id].sort().join(':');
          if (edgeSet.has(key)) return;
          edgeSet.add(key);
          const isDouble = k === 0 ? i % 2 === 0 : (i === 0 || i === 2 || (k === count - 1 && i === 4));
          bonds.push({ id: id(), a: a.id, b: b.id, kind: isDouble ? 'double' : 'single' });
        });
      }
      return { atoms: rotatePointsAround(atoms, p.x, p.y, ringAngle), bonds };
    }
    if (template.special === 'biphenyl') {
      const ringLen = freePlace ? activeBondLen : hexBondLen;
      const r = ringLen / (2 * Math.sin(Math.PI / 6));
      const leftPts = polygon(p.x - r - ringLen * 0.5, p.y, 6, r, 0);
      const rightPts = polygon(p.x + r + ringLen * 0.5, p.y, 6, r, 0);
      const leftAtoms = leftPts.map((pt) => ({ id: id(), ...pt, element: 'C' }));
      const rightAtoms = rightPts.map((pt) => ({ id: id(), ...pt, element: 'C' }));
      const bonds: Bond[] = [
        ...leftAtoms.map((a, i) => ({ id: id(), a: a.id, b: leftAtoms[(i + 1) % 6].id, kind: i % 2 === 0 ? 'double' : 'single' })),
        ...rightAtoms.map((a, i) => ({ id: id(), a: a.id, b: rightAtoms[(i + 1) % 6].id, kind: i % 2 === 0 ? 'double' : 'single' })),
        { id: id(), a: leftAtoms[0].id, b: rightAtoms[3].id, kind: 'single' },
      ];
      return { atoms: rotatePointsAround([...leftAtoms, ...rightAtoms], p.x, p.y, ringAngle), bonds };
    }
    const anchor = freePlace ? undefined : nearestAtom(p);
    const edge = freePlace || anchor ? null : nearestBond(p);
    const edgeAtoms = edge ? [atomMap.get(edge.a), atomMap.get(edge.b)] : [];
    const edgeA = edgeAtoms[0], edgeB = edgeAtoms[1];
    const radius = (freePlace ? activeBondLen : hexBondLen) / (2 * Math.sin(Math.PI / template.n));
    let points: { x: number; y: number }[];
    if (edgeA && edgeB) points = regularRingOnEdge(edgeA, edgeB, template.n, p);
    else if (anchor) {
      const direction = smartSproutAngle(anchor);
      const center = { x: anchor.x + Math.cos(direction) * radius, y: anchor.y + Math.sin(direction) * radius };
      points = polygon(center.x, center.y, template.n, radius, direction + Math.PI);
    } else {
      const centerPt = (!freePlace && gridMode === 'hex' && gridSnap) ? snapToHexPoint(p, 'center', 30) : p;
      const isFlatGrid = gridMode === 'hex' && gridSnap && (Math.abs((gridAngle % 60) - 30) < 2);
      const baseOffset = isFlatGrid
        ? (template.n === 6 ? 0 : Math.PI / 2 - Math.PI / template.n)
        : -Math.PI / 2 + (gridMode === 'hex' && gridSnap ? (gridAngle * Math.PI) / 180 : 0);
      points = polygon(centerPt.x, centerPt.y, template.n, radius, baseOffset + (ringAngle * Math.PI) / 180);
    }
    const center = points.reduce((sum, pt) => ({ x: sum.x + pt.x / points.length, y: sum.y + pt.y / points.length }), { x: 0, y: 0 });
    const ringSpecs: Array<{ pts: { x: number; y: number }[]; isSecond?: boolean; ringSize: number }> = [{ pts: points, ringSize: template.n }];
    if ((template.fused && template.n === 6) || template.special === 'indole') {
      let outerEdge = 0, farthest = -Infinity;
      points.forEach((pt, i) => {
        const next = points[(i + 1) % points.length];
        const distance = Math.hypot((pt.x + next.x) / 2 - center.x, (pt.y + next.y) / 2 - center.y);
        if (distance > farthest) { farthest = distance; outerEdge = i; }
      });
      const a = { id: id(), ...points[outerEdge], element: 'C' };
      const b = { id: id(), ...points[(outerEdge + 1) % points.length], element: 'C' };
      const midpoint = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const outside = { x: midpoint.x + midpoint.x - center.x, y: midpoint.y + midpoint.y - center.y };
      const secondSize = template.special === 'indole' ? 5 : 6;
      ringSpecs.push({ pts: regularRingOnEdge(a, b, secondSize, outside), isSecond: true, ringSize: secondSize });
    }
    const atoms: Atom[] = [], bonds: Bond[] = [];
    ringSpecs.forEach(({ pts, isSecond, ringSize }) => {
      const ringAtoms = pts.map((pt, i) => {
        let el = 'C';
        if (!isSecond && !template.special) {
          if (template.el === 'N' || template.el === 'O' || template.el === 'S') el = i === 0 ? template.el : 'C';
          if (template.el === 'NH') el = i === 0 ? 'N' : 'C';
          if (template.el === 'imid' && (i === 0 || i === 2)) el = 'N';
        }
        if (isSecond && template.special === 'indole' && i === 4) el = 'N';
        const atom = { id: id(), ...pt, element: el };
        atoms.push(atom);
        return atom;
      });
      ringAtoms.forEach((atom, i) => {
        const next = ringAtoms[(i + 1) % ringAtoms.length];
        let kind = 'single';
        if (template.aromatic) {
          if (ringSize === 6) {
            if (!isSecond) kind = i % 2 === 0 ? 'double' : 'single';
            else kind = (i === 2 || i === 4) ? 'double' : 'single';
          } else if (ringSize === 5) {
            if (template.special === 'indole') kind = i === 2 ? 'double' : 'single';
            else if (template.el === 'imid') kind = (i === 1 || i === 3) ? 'double' : 'single';
            else kind = (i === 1 || i === 3) ? 'double' : 'single';
          }
        }
        bonds.push({ id: id(), a: atom.id, b: next.id, kind });
      });
    });
    return freePlace ? { atoms, bonds } : snapGeomToExistingAtoms({ atoms, bonds }, 22);
  };
  const placeRing = (p: { x: number; y: number }, freePlace = false) => {
    const geometry = makeRingGeometry(ringTemplate, p, freePlace);
    const atomIds = new Map<string, string>();
    const addedAtoms: Atom[] = [];
    const drawCol = activeDrawColor ? { color: activeDrawColor } : {};
    geometry.atoms.forEach((atom) => {
      const existing = drawing.atoms.find((candidate) => Math.hypot(candidate.x - atom.x, candidate.y - atom.y) <= 12);
      if (existing) atomIds.set(atom.id, existing.id);
      else { const created = { ...atom, id: id(), ...drawCol }; atomIds.set(atom.id, created.id); addedAtoms.push(created); }
    });
    const existingEdges = new Set(drawing.bonds.map((bond) => [bond.a, bond.b].sort().join(':')));
    const addedBonds: Bond[] = [];
    geometry.bonds.forEach((bond) => {
      const a = atomIds.get(bond.a), b = atomIds.get(bond.b);
      if (!a || !b || a === b) return;
      const key = [a, b].sort().join(':');
      if (!existingEdges.has(key)) { existingEdges.add(key); addedBonds.push({ ...bond, id: id(), a, b, ...drawCol }); }
    });
    if (addedAtoms.length || addedBonds.length) commit({ ...drawing, atoms: [...drawing.atoms, ...addedAtoms], bonds: [...drawing.bonds, ...addedBonds] });
    setSelected([]);
  };
  const addBond = (a: Atom, p: { x: number; y: number }, kind: string, endpoint?: Atom) => {
    const theta = snapAngle(Math.atan2(p.y - a.y, p.x - a.x));
    const snapped = { x: a.x + Math.cos(theta) * 42, y: a.y + Math.sin(theta) * 42 };
    const target = endpoint ?? nearestAtom(snapped);
    const drawCol = activeDrawColor ? { color: activeDrawColor } : {};
    const atom = target ?? { id: id(), ...snapped, element, ...drawCol };
    if (atom.id === a.id || drawing.bonds.some((b) => (b.a === atom.id && b.b === a.id) || (b.b === atom.id && b.a === a.id))) { setBondStart(null); return; }
    commit({ ...drawing, atoms: target ? drawing.atoms : [...drawing.atoms, atom], bonds: [...drawing.bonds, { id: id(), a: a.id, b: atom.id, kind, ...drawCol }] });
    setSelected([atom.id]); setBondStart(null);
  };
  const snapElectronEndpoint = (p: { x: number; y: number }, bypass = false): { x: number; y: number; snapped: boolean } => {
    if (bypass) return { x: p.x, y: p.y, snapped: false };
    let best: { x: number; y: number; d: number } | null = null;
    for (const a of drawing.atoms) {
      const d = Math.hypot(a.x - p.x, a.y - p.y);
      if (d <= 18 && (!best || d < best.d)) best = { x: a.x, y: a.y, d };
    }
    for (const b of drawing.bonds) {
      const a1 = atomMap.get(b.a), a2 = atomMap.get(b.b);
      if (!a1 || !a2) continue;
      const mx = (a1.x + a2.x) / 2, my = (a1.y + a2.y) / 2;
      const d = Math.hypot(mx - p.x, my - p.y);
      if (d <= 18 && (!best || d < best.d)) best = { x: mx, y: my, d };
    }
    for (const n of drawing.notes) {
      if (n.kind !== 'lone_pair' && n.kind !== 'radical') continue;
      const d = Math.hypot(n.x - p.x, n.y - p.y);
      if (d <= 18 && (!best || d < best.d)) best = { x: n.x, y: n.y, d };
    }
    return best ? { x: best.x, y: best.y, snapped: true } : { x: p.x, y: p.y, snapped: false };
  };
  const computeCatalyticSnap = (
    kind: NoteKind,
    p: { x: number; y: number },
    baseAngle: number,
    excludeNoteId?: string,
    bypass = false,
    arcRadiusOverride?: number,
    arcSweepDeg = 72,
  ): {
    x: number;
    y: number;
    angle: number;
    radius?: number;
    flip?: boolean;
    snapped: boolean;
    snapKind?: 'center' | 'circle';
    snapPoint?: { x: number; y: number };
    circleCenter?: { x: number; y: number; r: number };
  } => {
    if (bypass || (kind !== 'arc_converge' && kind !== 'arc_inout' && kind !== 'arc_arrow')) {
      return { x: p.x, y: p.y, angle: baseAngle, snapped: false };
    }
    const arcs = drawing.notes.filter((n) => n.kind === 'arc_arrow' && !n.flip && n.id !== excludeNoteId);
    if (!arcs.length) return { x: p.x, y: p.y, angle: baseAngle, snapped: false };

    let best: {
      distErr: number;
      sx: number;
      sy: number;
      tangentDeg: number;
      radius: number;
      snapKind: 'center' | 'circle';
      circleCenter: { x: number; y: number; r: number };
    } | null = null;

    for (const arc of arcs) {
      const R = arc.radius ?? 115;
      const theta = ((arc.angle ?? 0) * Math.PI) / 180;
      const cx = arc.x - R * Math.sin(theta);
      const cy = arc.y + R * Math.cos(theta);

      // Priority 1: dead-center snap on an arc_arrow's midpoint
      const dMid = Math.hypot(p.x - arc.x, p.y - arc.y);
      if (dMid <= 24) {
        if (!best || dMid - 100 < best.distErr) {
          best = {
            distErr: dMid - 100,
            sx: arc.x,
            sy: arc.y,
            tangentDeg: ((arc.angle ?? 0) % 360 + 360) % 360,
            radius: R,
            snapKind: 'center',
            circleCenter: { x: cx, y: cy, r: R },
          };
        }
        continue;
      }

      // Priority 2: concentric circle snap with automatic clockwise tangent alignment
      const vx = p.x - cx;
      const vy = p.y - cy;
      const dCenter = Math.hypot(vx, vy);
      const radialErr = Math.abs(dCenter - R);
      if (radialErr <= 36 && dCenter > 8) {
        const phi = Math.atan2(vy, vx);
        const sx = cx + R * Math.cos(phi);
        const sy = cy + R * Math.sin(phi);
        const tangentDeg = Math.round((((phi * 180) / Math.PI + 90) % 360 + 360) % 360);
        if (!best || radialErr < best.distErr) {
          best = {
            distErr: radialErr,
            sx,
            sy,
            tangentDeg,
            radius: R,
            snapKind: 'circle',
            circleCenter: { x: cx, y: cy, r: R },
          };
        }
      }
    }

    if (!best) return { x: p.x, y: p.y, angle: baseAngle, snapped: false };

    // For arc_arrow snapped to a cycle: curve OUTWARD (divergent exit) starting tangentially at (sx, sy) in the cycle's direction
    if (kind === 'arc_arrow') {
      const r = Math.max(40, arcRadiusOverride ?? arrowLength);
      const h = ((arcSweepDeg / 2) * Math.PI) / 180;
      const x1 = -r * Math.sin(h);
      const y1 = -r * (1 - Math.cos(h));
      const rotDeg = ((best.tangentDeg - arcSweepDeg / 2) % 360 + 360) % 360;
      const rot = (rotDeg * Math.PI) / 180;
      const offX = x1 * Math.cos(rot) - y1 * Math.sin(rot);
      const offY = x1 * Math.sin(rot) + y1 * Math.cos(rot);
      return {
        x: best.sx - offX,
        y: best.sy - offY,
        angle: rotDeg,
        radius: r,
        flip: true,
        snapped: true,
        snapKind: best.snapKind,
        snapPoint: { x: best.sx, y: best.sy },
        circleCenter: best.circleCenter,
      };
    }

    return {
      x: best.sx,
      y: best.sy,
      angle: best.tangentDeg,
      radius: best.radius,
      snapped: true,
      snapKind: best.snapKind,
      snapPoint: { x: best.sx, y: best.sy },
      circleCenter: best.circleCenter,
    };
  };

  const MULTIPLE_BOND_KINDS = new Set(['double', 'triple', 'quadruple', 'aromatic', 'partial_1_5', 'partial_2_5', 'crossed_double']);
  const stripConflictingAromaticRings = (notes: Note[], changedBond: Bond, atoms: Atom[], bonds: Bond[]): Note[] => {
    if (!MULTIPLE_BOND_KINDS.has(changedBond.kind)) return notes;
    if (!notes.some((n) => n.kind === 'aromatic_ring')) return notes;
    const rings = findAllRings(atoms, bonds).filter((r) => r.bondIds.has(changedBond.id));
    if (!rings.length) return notes;
    return notes.filter((n) => {
      if (n.kind !== 'aromatic_ring') return true;
      return !rings.some((r) => Math.hypot(n.x - r.cx, n.y - r.cy) < Math.max(18, r.inradius * 0.78));
    });
  };
  const computeOrbitalSnap = (
    kind: NoteKind,
    p: { x: number; y: number },
    baseAngle: number,
    bypass = false,
  ): { x: number; y: number; angle: number; snapTarget?: { x: number; y: number }; snapRing?: DetectedRing } => {
    if (bypass) return { x: p.x, y: p.y, angle: baseAngle };

    if (kind === 'orbital_pi') {
      const sb = findSnapBond(p, 26);
      if (sb) {
        const a = atomMap.get(sb.a), b = atomMap.get(sb.b);
        if (a && b) {
          const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
          const bondDeg = Math.round((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI);
          return { x: mx, y: my, angle: (bondDeg + baseAngle + 360) % 360, snapTarget: { x: mx, y: my } };
        }
      }
    }

    if (kind === 'aromatic_ring') {
      const rings = findAllRings(drawing.atoms, drawing.bonds);
      let bestRing: DetectedRing | null = null;
      let bestDist = Infinity;
      for (const r of rings) {
        const d = Math.hypot(p.x - r.cx, p.y - r.cy);
        if (d < r.inradius * 1.15 && d < bestDist) {
          bestDist = d;
          bestRing = r;
        }
      }
      if (bestRing) {
        return { x: bestRing.cx, y: bestRing.cy, angle: 0, snapTarget: { x: bestRing.cx, y: bestRing.cy }, snapRing: bestRing };
      }
      return { x: p.x, y: p.y, angle: 0 };
    }
    if (kind === 'ts_dagger') {
      return { x: p.x, y: p.y, angle: baseAngle };
    }
    if (CHARGE_ATOM_TOOL_SET.has(kind)) {
      let nearA: Atom | null = null;
      let nearD = 16;
      for (const a of drawing.atoms) {
        const d = Math.hypot(p.x - a.x, p.y - a.y);
        if (d < nearD) { nearD = d; nearA = a; }
      }
      if (nearA) return { x: p.x, y: p.y, angle: 0, snapTarget: { x: nearA.x, y: nearA.y } };
      return { x: p.x, y: p.y, angle: 0 };
    }
    const isAtomDecoratorSym = kind === 'lone_pair' || kind === 'lone_pair_bar' || kind === 'radical' || kind === 'radical_cation' || kind === 'radical_anion';
    let nearest: Atom | null = null;
    let bestD = isAtomDecoratorSym ? 30 : 26;
    for (const a of drawing.atoms) {
      const d = Math.hypot(p.x - a.x, p.y - a.y);
      if (d < bestD) { bestD = d; nearest = a; }
    }

    if (nearest) {
      if (isAtomDecoratorSym) {
        const radius = (kind === 'radical_cation' || kind === 'radical_anion') ? 20 : 17;
        let radialRad: number;
        if (bestD < 8) {
          const disp = getAtomDisplayInfo(nearest, drawing.bonds, atomMap, documentStyle.showMethyl);
          const off = getDecoratorOffset(nearest, drawing.bonds, atomMap, disp.hidden ? '' : disp.text);
          radialRad = Math.atan2(off.y, off.x);
        } else {
          const raw = Math.atan2(p.y - nearest.y, p.x - nearest.x);
          const step = Math.PI / 12; // 15° snap around atom
          radialRad = Math.round(raw / step) * step;
        }
        const sx = nearest.x + Math.cos(radialRad) * radius;
        const sy = nearest.y + Math.sin(radialRad) * radius;
        const radialDeg = Math.round((radialRad * 180) / Math.PI);
        const autoAng = (kind === 'lone_pair' || kind === 'lone_pair_bar') ? (radialDeg + 90 + baseAngle + 360) % 360 : baseAngle;
        return { x: sx, y: sy, angle: autoAng, snapTarget: { x: nearest.x, y: nearest.y } };
      }

      // Directional single-lobe / hybrid orbitals: center on nucleus & aim outward if cursor is around atom
      if (
        (kind === 'orbital_sp3' || kind === 'orbital_sp3_inv' || kind === 'orbital_lobe' || kind === 'orbital_lobe_empty') &&
        bestD >= 8
      ) {
        const raw = Math.atan2(p.y - nearest.y, p.x - nearest.x);
        const step = Math.PI / 12; // 15°
        const snappedRad = Math.round(raw / step) * step;
        // Lobe points along -Y (up) at 0°, so +90° points along radialRad
        const aimDeg = Math.round((snappedRad * 180) / Math.PI) + 90;
        return {
          x: nearest.x,
          y: nearest.y,
          angle: ((aimDeg + baseAngle) % 360 + 360) % 360,
          snapTarget: { x: nearest.x, y: nearest.y },
        };
      }

      return { x: nearest.x, y: nearest.y, angle: baseAngle, snapTarget: { x: nearest.x, y: nearest.y } };
    }

    // Fallback: snap to bond midpoint if hovering near a bond
    const sb = findSnapBond(p, 20);
    if (sb) {
      const a = atomMap.get(sb.a), b = atomMap.get(sb.b);
      if (a && b) {
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        return { x: mx, y: my, angle: baseAngle, snapTarget: { x: mx, y: my } };
      }
    }

    return { x: p.x, y: p.y, angle: baseAngle };
  };

  const reflectPointAcrossAngle = (pt: { x: number; y: number }, origin: { x: number; y: number }, deg: number) => {
    const rad = (deg * Math.PI) / 180;
    const ux = Math.cos(rad), uy = Math.sin(rad);
    const dx = pt.x - origin.x, dy = pt.y - origin.y;
    const dot = dx * ux + dy * uy;
    const px = origin.x + dot * ux, py = origin.y + dot * uy;
    return { x: 2 * px - pt.x, y: 2 * py - pt.y };
  };
  const onCanvasClick = (event: ReactMouseEvent<SVGSVGElement>) => {
    if (movedPointer.current) { movedPointer.current = false; return; }
    if (drag || marquee) return;
    const p = point(event); const hit = nearestAtom(p);
    if (tool === 'select' || tool === 'lasso') { if (!hit) setSelected([]); return; }
    if (tool === 'mirror') {
      const srcAtoms = selected.some((sid) => atomMap.has(sid))
        ? drawing.atoms.filter((a) => selected.includes(a.id))
        : drawing.atoms;
      if (!srcAtoms.length) {
        setNotice('Dibuja o selecciona primero una molécula para reflejarla');
        return;
      }
      const srcIds = new Set(srcAtoms.map((a) => a.id));
      const srcBonds = drawing.bonds.filter((b) => srcIds.has(b.a) && srcIds.has(b.b));
      const idMap = new Map<string, string>();
      // Reflect (x, y) across the mirror plane at `mirrorAngle` through `p`; KEEP wedge/hash => true 3D enantiomer!
      const newAtoms: Atom[] = srcAtoms.map((a) => {
        const nid = id();
        idMap.set(a.id, nid);
        const rp = reflectPointAcrossAngle(a, p, mirrorAngle);
        return { ...a, id: nid, x: rp.x, y: rp.y };
      });
      const newBonds: Bond[] = srcBonds.map((b) => ({ ...b, id: id(), a: idMap.get(b.a)!, b: idMap.get(b.b)! }));
      commit({ ...drawing, atoms: [...drawing.atoms, ...newAtoms], bonds: [...drawing.bonds, ...newBonds] });
      setSelected(newAtoms.map((a) => a.id));
      setNotice(`Imagen especular creada (plano a ${mirrorAngle}°)`);
      return;
    }
    if (CHARGE_ATOM_TOOL_SET.has(tool)) return;
    if (ORBITAL_KIND_SET.has(tool)) {
      const kind = tool as NoteKind;
      const snapped = computeOrbitalSnap(kind, p, orbitalAngle, event.altKey);
      if (kind === 'aromatic_ring' && snapped.snapRing) {
        const ring = snapped.snapRing;
        const newNote: Note = {
          id: id(),
          x: ring.cx,
          y: ring.cy,
          kind: 'aromatic_ring',
          angle: 0,
          size: ring.circleRadius,
          ...(activeDrawColor ? { color: activeDrawColor } : {}),
        };
        const cleanedNotes = drawing.notes.filter(
          (n) => !(n.kind === 'aromatic_ring' && Math.hypot(n.x - ring.cx, n.y - ring.cy) < Math.max(16, ring.inradius * 0.75)),
        );
        const updatedBonds = drawing.bonds.map((b) =>
          ring.bondIds.has(b.id) && ['double', 'aromatic', 'partial_1_5', 'crossed_double'].includes(b.kind)
            ? { ...b, kind: 'single' }
            : b,
        );
        commit({ ...drawing, bonds: updatedBonds, notes: [...cleanedNotes, newNote] });
        finishGraphicPlacement([newNote.id]);
        return;
      }
      const newNote: Note = {
        id: id(),
        x: snapped.x,
        y: snapped.y,
        kind,
        angle: snapped.angle,
        size: kind === 'aromatic_ring' ? Math.max(10, Math.round(activeBondLen * 0.54)) : getArmedSymbolSize(kind),
        showSigns: orbitalShowSigns,
        ...(activeDrawColor ? { color: activeDrawColor } : {}),
      };
      commit({ ...drawing, notes: [...drawing.notes, newNote] });
      finishGraphicPlacement([newNote.id]);
      return;
    }
    if (tool === 'chain') return;
    if (tool === 'erase') return;
    if (tool === 'ring') return;
    if (tool === 'atom') { const targetPt = snapToHexPoint(p, 'vertex', 18); const drawCol = activeDrawColor ? { color: activeDrawColor } : {}; if (hit) commit({ ...drawing, atoms: drawing.atoms.map((a) => a.id === hit.id ? { ...a, element, showLabel: element === 'C' ? (a.element === 'C' ? !a.showLabel : false) : undefined, ...drawCol } : a) }); else commit({ ...drawing, atoms: [...drawing.atoms, { id: id(), ...targetPt, element, ...drawCol }] }); return; }
    if (tool === 'text') { setTextModal({ x: p.x, y: p.y, text: '', fontFamily: documentStyle.font, fontSize: 16, bold: false, italic: false, underline: false, textAlign: 'start', color: activeDrawColor }); return; }
    if (tool === 'latex') { setLatexModal({ x: p.x, y: p.y, tex: '', fontSize: 18, color: activeDrawColor }); return; }
    if (tool === 'photochem_chip') {
      const note: Note = {
        id: id(),
        x: p.x,
        y: p.y,
        kind: 'text',
        text: activePhotochemChip,
        fontSize: chipFontSize,
        textAlign: 'middle',
        bold: true,
        ...(activeDrawColor ? { color: activeDrawColor } : {}),
      };
      commit({ ...drawing, notes: [...drawing.notes, note] });
      finishGraphicPlacement([note.id]);
      return;
    }
    if (tool === 'catalytic_cycle') {
      placeCatalyticCycleAt(p);
      return;
    }
    if (tool === 'stereo_proj') {
      placeStereoProjectionAt(p);
      return;
    }
    if (tool === 'level_jump') {
      const { lower, upper, gap, width, arrowType, arrowLabel } = levelJumpConfig;
      const halfGap = gap / 2;
      const drawCol = activeDrawColor ? { color: activeDrawColor } : {};
      const lowerNote: Note = { id: id(), x: p.x, y: p.y + halfGap, kind: 'energy_level', text: lower, length: width, strokeWidth: 2.8, fontSize: 13, ...drawCol };
      const upperNote: Note = { id: id(), x: p.x, y: p.y - halfGap, kind: 'energy_level', text: upper, length: width, strokeWidth: 2.8, fontSize: 13, ...drawCol };
      const arrowKind: NoteKind = arrowType === 'nonrad_down' ? 'nonrad_arrow' : arrowType === 'dashed_down' ? 'dashed_arrow' : 'hv_arrow';
      const arrowAng = arrowType === 'hv_up' ? -90 : 90;
      const arrowNote: Note = {
        id: id(),
        x: p.x,
        y: p.y,
        kind: arrowKind,
        topText: arrowLabel,
        length: Math.max(28, gap - 10),
        angle: arrowAng,
        strokeWidth: arrowWidth,
        ...drawCol,
      };
      commit({ ...drawing, notes: [...drawing.notes, lowerNote, upperNote, arrowNote] });
      finishGraphicPlacement([lowerNote.id, upperNote.id, arrowNote.id]);
      return;
    }
    if (['arrow', 'equilibrium', 'equilibrium_fwd', 'resonance', 'no_reaction', 'dipole_arrow', 'retro', 'hv_arrow', 'emission_arrow', 'nonrad_arrow', 'dashed_arrow', 'energy_level', 'highlight_box', 'arc_arrow', 'arc_converge', 'arc_inout', 'plus', 'bracket', 'polymer', ...SHAPE_TOOLS].includes(tool)) {
      const kind: NoteKind = tool === 'emission_arrow' ? 'hv_arrow' : (tool as NoteKind);
      const isArrow = ARROW_TOOL_SET.has(tool);
      const isShape = SHAPE_TOOL_SET.has(kind);
      const catSnap = (kind === 'arc_converge' || kind === 'arc_inout' || kind === 'arc_arrow')
        ? computeCatalyticSnap(kind, p, arrowAngle, undefined, event.altKey)
        : null;
      const placeX = catSnap?.snapped ? catSnap.x : p.x;
      const placeY = catSnap?.snapped ? catSnap.y : p.y;
      const placeAngle = catSnap?.snapped ? catSnap.angle : (tool === 'emission_arrow' ? (arrowAngle === 0 ? 90 : arrowAngle) : isArrow ? arrowAngle : 0);
      const newNote: Note = {
        id: id(),
        x: placeX,
        y: placeY,
        kind,
        cx: placeX + 8,
        cy: placeY - 40,
        length: isArrow ? arrowLength : 92,
        ...(isArrow ? { strokeWidth: arrowWidth } : {}),
        ...(kind === 'arc_arrow' ? { radius: catSnap?.radius ?? Math.max(40, arrowLength), sweepDeg: 72, flip: catSnap?.snapped ? Boolean(catSnap.flip) : arrowFlip } : {}),
        ...(kind === 'arc_converge' || kind === 'arc_inout' || kind === 'equilibrium_fwd' ? { flip: arrowFlip } : {}),
        angle: placeAngle,
        ...(kind === 'polymer' ? (() => {
          const s = activeBondLen / BOND_LENGTH;
          const sw = Math.max(1.2, Math.round(documentStyle.bondWidth * 0.85 * 10) / 10);
          const fs = Math.max(9, Math.round(documentStyle.labelSize * 0.36));
          return { subscript: 'n', width: Math.round(64 * s), height: Math.round(60 * s), strokeWidth: sw, fontSize: fs };
        })() : {}),
        ...(kind === 'bracket' ? (() => {
          const s = activeBondLen / BOND_LENGTH;
          const sw = Math.max(1.2, Math.round(documentStyle.bondWidth * 0.85 * 10) / 10);
          const fs = Math.max(9, Math.round(documentStyle.labelSize * 0.36));
          return { width: Math.round(bracketSize.w * s), height: Math.round(bracketSize.h * s), strokeWidth: sw, fontSize: fs };
        })() : {}),
        ...(tool === 'hv_arrow' ? { topText: 'hν' } : {}),
        ...(tool === 'emission_arrow' ? { topText: 'hν′' } : {}),
        ...(kind === 'nonrad_arrow' ? { topText: 'ISC / IC', angle: arrowAngle || 90, length: arrowLength } : {}),
        ...(kind === 'dashed_arrow' ? { topText: 'CT / FRET' } : {}),
        ...(activeDrawColor ? { color: activeDrawColor } : {}),
        ...(kind === 'energy_level' ? {
          text: energyLevelConfig.text,
          length: energyLevelConfig.length,
          strokeWidth: energyLevelConfig.strokeWidth,
          fontSize: energyLevelConfig.fontSize,
          borderStyle: energyLevelConfig.borderStyle,
          labelPos: energyLevelConfig.labelPos,
          ...(energyLevelConfig.color ? { color: energyLevelConfig.color } : activeDrawColor ? { color: activeDrawColor } : {}),
        } : {}),
        ...(kind === 'highlight_box' ? {
          width: highlightBoxConfig.width,
          height: highlightBoxConfig.height,
          color: highlightBoxConfig.color || activeDrawColor || '#3b82f6',
          text: highlightBoxConfig.text,
          fillOpacity: highlightBoxConfig.fillOpacity,
          borderStyle: highlightBoxConfig.borderStyle,
          cornerRadius: highlightBoxConfig.cornerRadius,
          fontSize: highlightBoxConfig.fontSize,
          labelPos: highlightBoxConfig.labelPos,
        } : {}),
        ...(isShape ? {
          width: shapeConfig.width,
          height: shapeConfig.height,
          color: shapeConfig.color || activeDrawColor || (documentStyle.darkCanvas ? '#e8edf5' : '#252d3b'),
          text: shapeConfig.text,
          fillOpacity: shapeConfig.fillOpacity,
          borderStyle: shapeConfig.borderStyle,
          cornerRadius: kind === 'shape_rounded' ? Math.round(shapeConfig.height / 2) : shapeConfig.cornerRadius,
          strokeWidth: shapeConfig.strokeWidth,
          fontSize: shapeConfig.fontSize,
          ...(kind === 'shape_callout' ? { flip: shapeConfig.flip } : {}),
        } : {}),
      };
      commit({ ...drawing, notes: [...drawing.notes, newNote] });
      finishGraphicPlacement([newNote.id]);
    }
  };
  const pointInPolygon = (pt: { x: number; y: number }, poly: Array<{ x: number; y: number }>) => {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x, yi = poly[i].y;
      const xj = poly[j].x, yj = poly[j].y;
      const intersect = ((yi > pt.y) !== (yj > pt.y)) && (pt.x < ((xj - xi) * (pt.y - yi)) / ((yj - yi) || 1e-9) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  };
  const eraseAtPoint = (p: { x: number; y: number }) => {
    setDrawing((d) => {
      const hitAtom = d.atoms.find((a) => Math.hypot(a.x - p.x, a.y - p.y) < 15);
      if (hitAtom) {
        erasedAnyRef.current = true;
        return {
          ...d,
          atoms: d.atoms.filter((a) => a.id !== hitAtom.id),
          bonds: d.bonds.filter((b) => b.a !== hitAtom.id && b.b !== hitAtom.id),
        };
      }
      const dMap = new Map(d.atoms.map((a) => [a.id, a]));
      const hitBond = d.bonds.find((b) => {
        const a = dMap.get(b.a), end = dMap.get(b.b);
        if (!a || !end) return false;
        const dx = end.x - a.x, dy = end.y - a.y, lenSq = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
        return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)) < 11;
      });
      if (hitBond) {
        erasedAnyRef.current = true;
        return { ...d, bonds: d.bonds.filter((b) => b.id !== hitBond.id) };
      }
      const hitNote = d.notes.find((n) => {
        if (isBoxLikeKind(n.kind)) {
          const def = getNoteDefaultBox(n.kind);
          const hw = (n.width ?? def.w) / 2;
          const hh = (n.height ?? def.h) / 2;
          return Math.abs(p.x - n.x) <= hw + 6 && Math.abs(p.y - n.y) <= hh + 6;
        }
        return Math.hypot(n.x - p.x, n.y - p.y) < 20;
      });
      if (hitNote) {
        erasedAnyRef.current = true;
        return { ...d, notes: d.notes.filter((n) => n.id !== hitNote.id) };
      }
      return d;
    });
  };
  const startStickyDrag = (startPt: { x: number; y: number }) => {
    if (!selected.length) return;
    dragSnapshot.current = drawing;
    movedPointer.current = false;
    setDrag({ id: selected[0] ?? 'sel-box', x: startPt.x, y: startPt.y, startX: startPt.x, startY: startPt.y, sticky: true });
  };
  const finishStickyDrag = (cancel = false) => {
    if (!drag?.sticky) return;
    const snapshot = dragSnapshot.current;
    if (cancel && snapshot) {
      setDrawing(snapshot);
    } else if (movedPointer.current && snapshot) {
      pushHistory(snapshot);
    }
    setDrag(null);
    setActiveGuides({});
    dragSnapshot.current = null;
    movedPointer.current = true;
  };
  const handlePointerDown = (event: ReactPointerEvent<SVGElement>, atom?: Atom, note?: Note) => {
    if (drag?.sticky) {
      event.stopPropagation();
      finishStickyDrag(event.button === 2);
      return;
    }
    if (spacePanning || tool === 'pan' || event.button === 1) {
      event.stopPropagation();
      panDragRef.current = { x: event.clientX, y: event.clientY, px: pan.x, py: pan.y };
      (event.currentTarget as SVGElement).setPointerCapture?.(event.pointerId);
      return;
    }
    if (tool === 'ring') {
      event.stopPropagation();
      const p = point(event);
      ringPressRef.current = p;
      setRingFreeDrag(false);
      setRingCursor(p);
      (event.currentTarget as SVGElement).setPointerCapture?.(event.pointerId);
      return;
    }
    if (tool === 'erase') {
      event.stopPropagation();
      const p = point(event);
      dragSnapshot.current = drawing;
      erasingRef.current = true;
      erasedAnyRef.current = false;
      movedPointer.current = true;
      setEraseCursor(p);
      eraseAtPoint(p);
      (event.currentTarget as SVGElement).setPointerCapture?.(event.pointerId);
      return;
    }
    if (CHARGE_ATOM_TOOL_SET.has(tool)) {
      event.stopPropagation();
      const p = point(event);
      const nearAtom = atom ?? (drawing.atoms.find((a) => Math.hypot(a.x - p.x, a.y - p.y) < 16));
      if (!nearAtom) {
        const kind = tool as NoteKind;
        const newNote: Note = {
          id: id(),
          x: p.x,
          y: p.y,
          kind,
          angle: 0,
          size: getDefaultSymbolSize(kind, orbitalSize),
          ...(activeDrawColor ? { color: activeDrawColor } : {}),
        };
        commit({ ...drawing, notes: [...drawing.notes, newNote] });
        setSelected([newNote.id]);
        return;
      }
      const targetAtom = nearAtom;
      commit({
        ...drawing,
        atoms: drawing.atoms.map((a) => {
          if (a.id !== targetAtom.id) return a;
          if (tool === 'charge_plus') {
            const next = (a.charge ?? 0) + 1;
            return { ...a, charge: next || undefined, chargeCircled: next ? false : undefined };
          }
          if (tool === 'charge_minus') {
            const next = (a.charge ?? 0) - 1;
            return { ...a, charge: next || undefined, chargeCircled: next ? false : undefined };
          }
          if (tool === 'charge_plus_circle') {
            if ((a.charge ?? 0) > 0 && !a.chargeCircled) return { ...a, chargeCircled: true };
            const next = (a.charge ?? 0) + 1;
            return { ...a, charge: next || undefined, chargeCircled: next ? true : undefined };
          }
          if (tool === 'charge_minus_circle') {
            if ((a.charge ?? 0) < 0 && !a.chargeCircled) return { ...a, chargeCircled: true };
            const next = (a.charge ?? 0) - 1;
            return { ...a, charge: next || undefined, chargeCircled: next ? true : undefined };
          }
          if (tool === 'partial_plus') {
            return { ...a, partialCharge: a.partialCharge === 'δ+' ? undefined : 'δ+' };
          }
          if (tool === 'partial_minus') {
            return { ...a, partialCharge: a.partialCharge === 'δ−' ? undefined : 'δ−' };
          }
          if (tool === 'excited_star') {
            return { ...a, excited: !a.excited || undefined };
          }
          return a;
        }),
      });
      setSelected([targetAtom.id]);
      return;
    }
    if (tool === 'atom' && atom) {
      event.stopPropagation();
      bondDrag.current = { startId: atom.id, start: { x: atom.x, y: atom.y }, intent: 'atom', endpointElement: element, shiftKey: event.shiftKey };
      movedPointer.current = false;
      setBondPreview({ x1: atom.x, y1: atom.y, x2: atom.x, y2: atom.y });
      (event.currentTarget as SVGElement).setPointerCapture?.(event.pointerId);
      return;
    }
    if (BOND_TOOL_SET.has(tool)) {
      event.stopPropagation();
      const p = point(event);
      const snappedStart = atom ? { x: atom.x, y: atom.y } : (event.altKey ? p : snapToHexPoint(p, 'vertex', 20));
      const start = atom ?? { id: '', x: snappedStart.x, y: snappedStart.y, element: 'C' };
      bondDrag.current = { startId: atom?.id ?? null, start: { x: start.x, y: start.y }, intent: 'bond', endpointElement: 'C', shiftKey: false };
      movedPointer.current = false;
      setBondPreview({ x1: start.x, y1: start.y, x2: start.x, y2: start.y });
      (event.currentTarget as SVGElement).setPointerCapture?.(event.pointerId);
      return;
    }
    if (tool === 'chain') {
      event.stopPropagation();
      const p = point(event);
      if (!chainStart) {
        const anchor = atom ?? nearestAtom(p);
        const startPt = anchor ? { x: anchor.x, y: anchor.y } : (event.altKey ? p : snapToHexPoint(p, 'vertex', 24));
        const autoFlip = event.altKey ? null : getHexSublatticeChainFlip(startPt);
        if (autoFlip !== null) setChainFlip(autoFlip);
        if (event.shiftKey) {
          setChainLengthDialog({ start: startPt, angle: 0 });
          return;
        }
        setChainStart(startPt);
        setChainEnd(startPt);
        setChainCisIndices([]);
        setChainLockedBaseAngle(null);
        chainDragRef.current = { startPt, moved: false };
        return;
      }
      // Second click commits the chain
      commitChainBetween(chainStart, p);
      chainDragRef.current = null;
      return;
    }
    if (tool === 'curved' || tool === 'fishhook') {
      event.stopPropagation();
      const p = point(event);
      const start = snapElectronEndpoint(p, event.altKey);
      movedPointer.current = false;
      setCurvedDrag({ kind: tool, x1: start.x, y1: start.y, x2: start.x, y2: start.y, s1: start.snapped, s2: false });
      (event.currentTarget as SVGElement).setPointerCapture?.(event.pointerId);
      return;
    }
    if (tool === 'lasso') {
      event.stopPropagation();
      const p = point(event);
      dragSnapshot.current = drawing;
      movedPointer.current = false;
      if (atom && selected.includes(atom.id)) {
        setDrag({ id: atom.id, x: p.x, y: p.y, startX: p.x, startY: p.y });
      } else if (note && selected.includes(note.id)) {
        setDrag({ id: note.id, x: p.x, y: p.y, startX: p.x, startY: p.y });
      } else {
        setLassoPoints([p]);
      }
      (event.currentTarget as SVGElement).setPointerCapture?.(event.pointerId);
      return;
    }
    if (tool !== 'select') return;
    event.stopPropagation();
    const p = point(event);
    dragSnapshot.current = drawing;
    movedPointer.current = false;
    if (atom) {
      if (event.shiftKey) setSelected((s) => s.includes(atom.id) ? s.filter((x) => x !== atom.id) : [...s, atom.id]);
      else setSelected((s) => s.includes(atom.id) ? s : [atom.id]);
      setDrag({ id: atom.id, x: p.x, y: p.y, startX: p.x, startY: p.y });
    } else if (note) {
      if (event.shiftKey) setSelected((s) => s.includes(note.id) ? s.filter((x) => x !== note.id) : [...s, note.id]);
      else setSelected((s) => s.includes(note.id) ? s : [note.id]);
      setDrag({ id: note.id, x: p.x, y: p.y, startX: p.x, startY: p.y });
    } else setMarquee({ x: p.x, y: p.y, ex: p.x, ey: p.y });
    (event.currentTarget as SVGElement).setPointerCapture?.(event.pointerId);
  };
  const handlePointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    if (panDragRef.current) {
      const pd = panDragRef.current;
      setPan({ x: pd.px + (event.clientX - pd.x), y: pd.py + (event.clientY - pd.y) });
      return;
    }
    const p = point(event);
    if (tool === 'mirror') {
      setMirrorCursor(p);
      return;
    }
    if (ORBITAL_KIND_SET.has(tool)) {
      setOrbitalCursor({ x: p.x, y: p.y, alt: event.altKey });
      return;
    }
    if (curveEditDrag) {
      const target = drawing.notes.find((n) => n.id === curveEditDrag.noteId);
      if (target) {
        if (target.kind === 'curved' || target.kind === 'fishhook') {
          if (curveEditDrag.handle === 'apex') {
            const rad = ((target.angle ?? 0) * Math.PI) / 180;
            const nx = -Math.sin(rad);
            const ny = Math.cos(rad);
            const signedPerp = (p.x - target.x) * nx + (p.y - target.y) * ny;
            const nextFlip = signedPerp > 0;
            const nextCy = Math.max(8, Math.min(220, Math.round(Math.abs(signedPerp) * 2)));
            setDrawing((prev) => ({
              ...prev,
              notes: prev.notes.map((n) => (n.id === curveEditDrag.noteId ? { ...n, cy: nextCy, flip: nextFlip } : n)),
            }));
          } else {
            const snapped = snapElectronEndpoint(p, event.altKey);
            const x1 = curveEditDrag.handle === 'start' ? snapped.x : curveEditDrag.anchorX;
            const y1 = curveEditDrag.handle === 'start' ? snapped.y : curveEditDrag.anchorY;
            const x2 = curveEditDrag.handle === 'end' ? snapped.x : curveEditDrag.anchorX;
            const y2 = curveEditDrag.handle === 'end' ? snapped.y : curveEditDrag.anchorY;
            const dist = Math.max(16, Math.hypot(x2 - x1, y2 - y1));
            const ang = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
            setDrawing((prev) => ({
              ...prev,
              notes: prev.notes.map((n) => (n.id === curveEditDrag.noteId
                ? { ...n, x: (x1 + x2) / 2, y: (y1 + y2) / 2, length: Math.round(dist), angle: Math.round(ang) }
                : n)),
            }));
          }
        } else if (target.kind === 'arc_arrow') {
          const R = target.radius ?? 115;
          const S = Math.max(12, Math.min(320, target.sweepDeg ?? 75));
          const rad = ((target.angle ?? 0) * Math.PI) / 180;
          const c = Math.cos(rad);
          const s = Math.sin(rad);
          const lx = (p.x - target.x) * c + (p.y - target.y) * s;
          const ly = -(p.x - target.x) * s + (p.y - target.y) * c;
          if (curveEditDrag.handle === 'apex') {
            const h = ((S / 2) * Math.PI) / 180;
            const chordY = R * (1 - Math.cos(h)) * (target.flip ? -1 : 1);
            const nextFlip = ly > chordY ? true : ly < chordY ? false : Boolean(target.flip);
            const distFromChord = Math.abs(ly - chordY);
            const nextR = Math.max(32, Math.min(380, Math.round(distFromChord / Math.max(0.08, 1 - Math.cos(h)))));
            setDrawing((prev) => ({
              ...prev,
              notes: prev.notes.map((n) => (n.id === curveEditDrag.noteId ? { ...n, radius: nextR, flip: nextFlip } : n)),
            }));
          } else {
            const halfSpan = Math.max(8, Math.min(R * 0.99, Math.abs(lx)));
            const nextSweep = Math.max(12, Math.min(320, Math.round((Math.asin(halfSpan / R) * 360) / Math.PI)));
            setDrawing((prev) => ({
              ...prev,
              notes: prev.notes.map((n) => (n.id === curveEditDrag.noteId ? { ...n, sweepDeg: nextSweep } : n)),
            }));
          }
        } else if (target.kind === 'arc_inout' || target.kind === 'arc_converge') {
          const rad = ((target.angle ?? 0) * Math.PI) / 180;
          const nx = -Math.sin(rad);
          const ny = Math.cos(rad);
          if (curveEditDrag.handle === 'apex') {
            const signedPerp = (p.x - target.x) * nx + (p.y - target.y) * ny;
            const nextFlip = target.kind === 'arc_inout' ? signedPerp > 0 : signedPerp < 0;
            setDrawing((prev) => ({
              ...prev,
              notes: prev.notes.map((n) => (n.id === curveEditDrag.noteId ? { ...n, flip: nextFlip } : n)),
            }));
          } else {
            const dist = Math.max(24, Math.min(360, Math.hypot(p.x - curveEditDrag.anchorX, p.y - curveEditDrag.anchorY)));
            const ang = (Math.atan2(
              curveEditDrag.handle === 'end' ? p.y - curveEditDrag.anchorY : curveEditDrag.anchorY - p.y,
              curveEditDrag.handle === 'end' ? p.x - curveEditDrag.anchorX : curveEditDrag.anchorX - p.x,
            ) * 180) / Math.PI;
            setDrawing((prev) => ({
              ...prev,
              notes: prev.notes.map((n) => (n.id === curveEditDrag.noteId
                ? { ...n, length: Math.round(dist), angle: Math.round(ang) }
                : n)),
            }));
          }
        }
      }
      return;
    }
    if (curvedDrag) {
      const end = snapElectronEndpoint(p, event.altKey);
      setCurvedDrag((prev) => prev ? { ...prev, x2: end.x, y2: end.y, s2: end.snapped } : null);
      return;
    }
    if (ARROW_TOOL_SET.has(tool)) {
      setArrowCursor({ x: p.x, y: p.y, alt: event.altKey });
      return;
    }
    if (tool === 'catalytic_cycle') {
      setCycleCursor(p);
      return;
    }
    if (tool === 'stereo_proj') {
      setProjCursor(p);
      return;
    }
    if (tool === 'photochem_chip') {
      setChipCursor(p);
      return;
    }
    if (tool === 'level_jump') {
      setLevelJumpCursor(p);
      return;
    }
    if (tool === 'energy_level') {
      setEnergyLevelCursor(p);
      return;
    }
    if (tool === 'highlight_box') {
      setHighlightBoxCursor(p);
      return;
    }
    if (tool === 'bracket') {
      setBracketCursor(p);
      return;
    }
    if (SHAPE_TOOL_SET.has(tool)) {
      setShapeCursor(p);
      return;
    }
    if (tracingDragRef.current) {
      const td = tracingDragRef.current;
      if (td.mode === 'move') {
        const dx = p.x - td.startPt.x;
        const dy = p.y - td.startPt.y;
        setTracingImage((prev) => prev ? { ...prev, x: Math.round(td.origX + dx), y: Math.round(td.origY + dy) } : null);
      } else if (td.mode === 'scale') {
        const curDist = Math.max(12, Math.hypot(p.x - td.origX, p.y - td.origY));
        const nextScale = Math.max(15, Math.min(400, Math.round(td.origScale * (curDist / Math.max(12, td.startDist)))));
        setTracingImage((prev) => prev ? { ...prev, scale: nextScale } : null);
      } else if (td.mode === 'rotate') {
        const curAng = Math.atan2(p.y - td.origY, p.x - td.origX);
        const deltaDeg = ((curAng - td.startAng) * 180) / Math.PI;
        let nextAng = Math.round(td.origAngle + deltaDeg);
        if (event.shiftKey) nextAng = Math.round(nextAng / 15) * 15;
        nextAng = ((nextAng % 360) + 360) % 360;
        setTracingImage((prev) => prev ? { ...prev, angle: nextAng } : null);
      }
      return;
    }
    if (scaleDragRef.current) {
      const sd = scaleDragRef.current;
      const curDist = Math.max(8, Math.hypot(p.x - sd.cx, p.y - sd.cy));
      let factor = curDist / Math.max(8, sd.startDist);
      factor = Math.max(0.25, Math.min(4, factor));
      if (event.shiftKey) factor = Math.round(factor * 20) / 20;
      movedPointer.current = true;
      setDrawing((d) => ({
        ...d,
        atoms: d.atoms.map((a) => {
          const orig = sd.origAtoms.get(a.id);
          if (!orig) return a;
          return { ...a, x: sd.cx + (orig.x - sd.cx) * factor, y: sd.cy + (orig.y - sd.cy) * factor };
        }),
        notes: d.notes.map((n) => {
          const orig = sd.origNotes.get(n.id);
          if (!orig) return n;
          return {
            ...n,
            x: sd.cx + (orig.x - sd.cx) * factor,
            y: sd.cy + (orig.y - sd.cy) * factor,
            ...(orig.size !== undefined ? { size: Math.max(3, Math.round(orig.size * factor * 10) / 10) } : {}),
            ...(orig.length !== undefined ? { length: Math.max(20, Math.round(orig.length * factor)) } : {}),
            ...(orig.radius !== undefined ? { radius: Math.max(24, Math.round(orig.radius * factor)) } : {}),
            ...(orig.width !== undefined ? { width: Math.max(24, Math.round(orig.width * factor)) } : {}),
            ...(orig.height !== undefined ? { height: Math.max(20, Math.round(orig.height * factor)) } : {}),
            ...(orig.fontSize !== undefined ? { fontSize: Math.max(8, Math.round(orig.fontSize * factor)) } : {}),
            ...(orig.strokeWidth !== undefined ? { strokeWidth: Math.max(1, Math.min(8, Math.round(orig.strokeWidth * factor * 10) / 10)) } : {}),
          };
        }),
      }));
      return;
    }
    if (rotDragRef.current) {
      const rd = rotDragRef.current;
      let delta = Math.atan2(p.y - rd.cy, p.x - rd.cx) - rd.startAngle;
      if (event.shiftKey) {
        const step = Math.PI / 12; // 15° snap
        delta = Math.round(delta / step) * step;
      }
      const deltaDeg = Math.round((delta * 180) / Math.PI);
      const cos = Math.cos(delta), sin = Math.sin(delta);
      movedPointer.current = true;
      setDrawing((d) => ({
        ...d,
        atoms: d.atoms.map((a) => {
          const orig = rd.origAtoms.get(a.id);
          if (!orig) return a;
          const dx = orig.x - rd.cx, dy = orig.y - rd.cy;
          return { ...a, x: rd.cx + dx * cos - dy * sin, y: rd.cy + dx * sin + dy * cos };
        }),
        notes: d.notes.map((n) => {
          const orig = rd.origNotes.get(n.id);
          if (!orig) return n;
          const dx = orig.x - rd.cx, dy = orig.y - rd.cy;
          return {
            ...n,
            x: rd.cx + dx * cos - dy * sin,
            y: rd.cy + dx * sin + dy * cos,
            angle: ((orig.angle + deltaDeg) % 360 + 360) % 360,
          };
        }),
      }));
      return;
    }
    if (tool === 'erase') {
      setEraseCursor(p);
      if (erasingRef.current) eraseAtPoint(p);
      return;
    }
    if (lassoPoints) {
      const last = lassoPoints[lassoPoints.length - 1];
      if (!last || Math.hypot(p.x - last.x, p.y - last.y) >= 4) {
        movedPointer.current = true;
        setLassoPoints((prev) => prev ? [...prev, p] : [p]);
      }
      return;
    }
    if (tool === 'ring') {
      setRingCursor(p);
      if (ringPressRef.current && Math.hypot(p.x - ringPressRef.current.x, p.y - ringPressRef.current.y) >= 4) {
        setRingFreeDrag(true);
      }
    }
    if (bondDrag.current) {
      const dragInfo = bondDrag.current;
      const target = nearestAtom(p);
      if (target && target.id !== dragInfo.startId) {
        setBondPreview({ x1: dragInfo.start.x, y1: dragInfo.start.y, x2: target.x, y2: target.y, targetId: target.id });
      } else if (event.altKey) {
        setBondPreview({ x1: dragInfo.start.x, y1: dragInfo.start.y, x2: p.x, y2: p.y });
      } else {
        const rawAngle = Math.atan2(p.y - dragInfo.start.y, p.x - dragInfo.start.x);
        const angle = snapAngle(rawAngle);
        const stdEnd = { x: dragInfo.start.x + Math.cos(angle) * hexBondLen, y: dragInfo.start.y + Math.sin(angle) * hexBondLen };
        const endPt = gridMode === 'hex' ? snapToHexPoint(stdEnd, 'vertex', 16) : stdEnd;
        setBondPreview({ x1: dragInfo.start.x, y1: dragInfo.start.y, x2: endPt.x, y2: endPt.y });
      }
      movedPointer.current = Math.hypot(p.x - dragInfo.start.x, p.y - dragInfo.start.y) >= 4;
    }
    if (tool === 'chain' && chainStart) {
      setChainEnd(p);
      if (chainDragRef.current && Math.hypot(p.x - chainDragRef.current.startPt.x, p.y - chainDragRef.current.startPt.y) > 16) {
        chainDragRef.current.moved = true;
      }
    }
    if (drag) {
      const baseDrawing = dragSnapshot.current ?? drawing;
      let totalDx = p.x - drag.startX;
      let totalDy = p.y - drag.startY;
      if (Math.hypot(totalDx, totalDy) > 2) movedPointer.current = true;
      let guideX: number | undefined;
      let guideY: number | undefined;

      const movedAtoms = baseDrawing.atoms.filter((a) => selectedSet.has(a.id));
      const movedNotes = baseDrawing.notes.filter((n) => selectedSet.has(n.id));

      // Magnetic snap when dragging a single catalytic side arrow (arc_converge, arc_inout, or divergent arc_arrow) near a cycle arc
      if (!movedAtoms.length && movedNotes.length === 1 && (movedNotes[0].kind === 'arc_converge' || movedNotes[0].kind === 'arc_inout' || (movedNotes[0].kind === 'arc_arrow' && Boolean(movedNotes[0].flip))) && !event.altKey) {
        const catNote = movedNotes[0];
        const snapped = computeCatalyticSnap(catNote.kind, p, catNote.angle ?? 0, catNote.id, false, catNote.radius, catNote.sweepDeg ?? 72);
        if (snapped.snapped) {
          setDrawing({
            ...baseDrawing,
            notes: baseDrawing.notes.map((n) => n.id === catNote.id ? { ...n, x: snapped.x, y: snapped.y, angle: snapped.angle } : n),
          });
          setActiveGuides({});
          setDrag({ ...drag, x: p.x, y: p.y });
          return;
        }
      }
      // Magnetic atom/bond snap when dragging a single orbital or lone pair
      if (!movedAtoms.length && movedNotes.length === 1 && ORBITAL_KIND_SET.has(movedNotes[0].kind) && !event.altKey) {
        const orb = movedNotes[0];
        const snapped = computeOrbitalSnap(orb.kind, { x: p.x, y: p.y }, orb.angle ?? 0, false);
        if (snapped.snapTarget) {
          setDrawing({
            ...baseDrawing,
            notes: baseDrawing.notes.map((n) => n.id === orb.id ? { ...n, x: snapped.x, y: snapped.y, ...(orb.kind === 'lone_pair' ? { angle: snapped.angle } : {}) } : n),
          });
          setActiveGuides({});
          setDrag({ ...drag, x: p.x, y: p.y });
          return;
        }
      }

      const movedPts = [...movedAtoms, ...movedNotes];
      if (drag.sticky && smartGuidesEnabled && movedPts.length > 0 && !event.altKey && smartGuideTargets.length > 0) {
        let mMinX = Infinity, mMaxX = -Infinity, mMinY = Infinity, mMaxY = -Infinity;
        for (const pt of movedPts) {
          if (pt.x < mMinX) mMinX = pt.x;
          if (pt.x > mMaxX) mMaxX = pt.x;
          if (pt.y < mMinY) mMinY = pt.y;
          if (pt.y > mMaxY) mMaxY = pt.y;
        }
        const mCx = (mMinX + mMaxX) / 2 + totalDx;
        const mCy = (mMinY + mMaxY) / 2 + totalDy;

        let bestDx = 9, bestDy = 9;
        for (const t of smartGuideTargets) {
          const adx = Math.abs(t.cx - mCx);
          if (adx < bestDx) { bestDx = adx; guideX = t.cx; }
          const ady = Math.abs(t.cy - mCy);
          if (ady < bestDy) { bestDy = ady; guideY = t.cy; }
        }
        if (guideX !== undefined) totalDx += guideX - mCx;
        if (guideY !== undefined) totalDy += guideY - mCy;
      }
      // Snap dragged molecules to hexagonal grid vertices only in sticky (hands-free) drag mode
      if (drag.sticky && gridMode === 'hex' && gridSnap && movedAtoms.length > 0 && !event.altKey && guideX === undefined && guideY === undefined) {
        const refAtom = movedAtoms[0];
        const targetPt = { x: refAtom.x + totalDx, y: refAtom.y + totalDy };
        const snapped = snapToHexPoint(targetPt, 'vertex', 22);
        totalDx += snapped.x - targetPt.x;
        totalDy += snapped.y - targetPt.y;
      }

      setDrawing({
        ...baseDrawing,
        atoms: baseDrawing.atoms.map((a) => selectedSet.has(a.id) ? { ...a, x: a.x + totalDx, y: a.y + totalDy } : a),
        notes: baseDrawing.notes.map((n) => selectedSet.has(n.id) ? { ...n, x: n.x + totalDx, y: n.y + totalDy } : n),
      });
      setActiveGuides(guideX !== undefined || guideY !== undefined ? { x: guideX, y: guideY } : {});
      setDrag({ ...drag, x: p.x, y: p.y });
    } else if (marquee) { if (Math.hypot(p.x - marquee.x, p.y - marquee.y) > 2) movedPointer.current = true; setMarquee({ ...marquee, ex: p.x, ey: p.y }); }
  };
  const computeChainBaseAngle = (start: { x: number; y: number }, end: { x: number; y: number }) => {
    const snapHex = gridMode === 'hex' && gridSnap;
    const rawAngle = Math.atan2(end.y - start.y, end.x - start.x);
    const gridRad = (gridAngle * Math.PI) / 180;
    return snapHex
      ? gridRad + Math.round((rawAngle - gridRad) / (Math.PI / 3)) * (Math.PI / 3)
      : rawAngle;
  };
  const commitChainBetween = (
    start: { x: number; y: number },
    end: { x: number; y: number },
    override?: { cisIndices?: number[]; lockedBaseAngle?: number | null },
  ) => {
    const distance = Math.hypot(end.x - start.x, end.y - start.y);
    if (distance > 18) {
      const cis = override?.cisIndices ?? chainCisIndices;
      const locked = override && 'lockedBaseAngle' in override ? override.lockedBaseAngle : chainLockedBaseAngle;
      const pts = buildZigzagChainPoints(start, end, cis, chainFlip, locked);
      const startAnchor = nearestAtom(start);
      const addedAtoms: Atom[] = [];
      const drawCol = activeDrawColor ? { color: activeDrawColor } : {};
      const chainIds: string[] = pts.map((pt, i) => {
        if (i === 0 && startAnchor) return startAnchor.id;
        const existing = drawing.atoms.find((a) => Math.hypot(a.x - pt.x, a.y - pt.y) < 10);
        if (existing) return existing.id;
        const created: Atom = { id: id(), x: pt.x, y: pt.y, element: 'C', ...drawCol };
        addedAtoms.push(created);
        return created.id;
      });
      const existingEdges = new Set(drawing.bonds.map((b) => [b.a, b.b].sort().join(':')));
      const bonds: Bond[] = [];
      for (let i = 0; i < chainIds.length - 1; i += 1) {
        const aId = chainIds[i], bId = chainIds[i + 1];
        if (aId === bId) continue;
        const key = [aId, bId].sort().join(':');
        if (!existingEdges.has(key)) {
          existingEdges.add(key);
          bonds.push({ id: id(), a: aId, b: bId, kind: 'single', ...drawCol });
        }
      }
      if (addedAtoms.length || bonds.length) {
        commit({ ...drawing, atoms: [...drawing.atoms, ...addedAtoms], bonds: [...drawing.bonds, ...bonds] });
      }
    }
    setChainStart(null);
    setChainEnd(null);
    setChainCisIndices([]);
    setChainLockedBaseAngle(null);
  };
  const buildZigzagChainPoints = (
    start: { x: number; y: number },
    end: { x: number; y: number },
    cisIndices: number[] = [],
    flip: 1 | -1 = 1,
    lockedBaseAngle: number | null = null,
  ) => {
    const dx = end.x - start.x, dy = end.y - start.y;
    const dist = Math.hypot(dx, dy);
    const snapHex = gridMode === 'hex' && gridSnap;
    const segLen = snapHex ? activeBondLen * (gridScale / 100) : activeBondLen;
    const stepForward = segLen * Math.cos(Math.PI / 6);
    const count = Math.max(1, Math.min(40, Math.round(dist / stepForward)));
    const baseAngle = lockedBaseAngle ?? computeChainBaseAngle(start, end);
    const cisSet = new Set(cisIndices);
    const pts: Array<{ x: number; y: number }> = [{ x: start.x, y: start.y }];
    let cx = start.x, cy = start.y;
    let prevAng = baseAngle - flip * (Math.PI / 6);
    let lastTurn: 1 | -1 = flip === 1 ? -1 : 1;
    for (let i = 0; i < count; i += 1) {
      let ang: number;
      if (i === 0) {
        ang = prevAng;
      } else if (cisSet.has(i)) {
        // Cis bend: turn 60° in the SAME direction as previous turn (exact hex edge)
        ang = prevAng + lastTurn * (Math.PI / 3);
      } else {
        // Trans continuation (default): alternate 60° opposite to previous turn
        lastTurn = lastTurn === 1 ? -1 : 1;
        ang = prevAng + lastTurn * (Math.PI / 3);
      }
      prevAng = ang;
      cx += Math.cos(ang) * segLen;
      cy += Math.sin(ang) * segLen;
      pts.push({ x: cx, y: cy });
    }
    return pts;
  };
  const handlePointerUp = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (drag?.sticky) return;
    if (erasingRef.current) {
      const snapshot = dragSnapshot.current;
      if (erasedAnyRef.current && snapshot) {
        pushHistory(snapshot);
      }
      erasingRef.current = false;
      erasedAnyRef.current = false;
      dragSnapshot.current = null;
      return;
    }
    if (curveEditDrag) {
      setCurveEditDrag(null);
      dragSnapshot.current = null;
      movedPointer.current = true;
      return;
    }
    if (curvedDrag) {
      const dist = Math.hypot(curvedDrag.x2 - curvedDrag.x1, curvedDrag.y2 - curvedDrag.y1);
      const kind = curvedDrag.kind;
      const drawCol = activeDrawColor ? { color: activeDrawColor } : {};
      const newNote: Note = dist >= 14
        ? {
            id: id(),
            x: (curvedDrag.x1 + curvedDrag.x2) / 2,
            y: (curvedDrag.y1 + curvedDrag.y2) / 2,
            kind,
            length: Math.round(dist),
            angle: Math.round((Math.atan2(curvedDrag.y2 - curvedDrag.y1, curvedDrag.x2 - curvedDrag.x1) * 180) / Math.PI),
            strokeWidth: arrowWidth,
            flip: arrowFlip,
            cy: Math.round(Math.max(18, dist * 0.48)),
            ...drawCol,
          }
        : {
            id: id(),
            x: curvedDrag.x1,
            y: curvedDrag.y1,
            kind,
            length: arrowLength,
            angle: arrowAngle,
            strokeWidth: arrowWidth,
            flip: arrowFlip,
            cy: Math.round(Math.max(18, arrowLength * 0.48)),
            ...drawCol,
          };
      commit({ ...drawing, notes: [...drawing.notes, newNote] });
      finishGraphicPlacement([newNote.id]);
      setCurvedDrag(null);
      movedPointer.current = true;
      return;
    }
    if (tool === 'chain' && chainStart && chainDragRef.current?.moved) {
      commitChainBetween(chainStart, chainEnd ?? point(event));
      chainDragRef.current = null;
      return;
    }
    if (lassoPoints) {
      if (lassoPoints.length >= 3) {
        const selAtoms = drawing.atoms.filter((a) => pointInPolygon(a, lassoPoints)).map((a) => a.id);
        const selNotes = drawing.notes.filter((n) => pointInPolygon(n, lassoPoints)).map((n) => n.id);
        const nextSel = [...selAtoms, ...selNotes];
        setSelected((prev) => event.shiftKey ? Array.from(new Set([...prev, ...nextSel])) : nextSel);
      } else {
        const hit = nearestAtom(point(event));
        setSelected(hit ? [hit.id] : []);
      }
      setLassoPoints(null);
      dragSnapshot.current = null;
      return;
    }
    if (panDragRef.current) {
      panDragRef.current = null;
      return;
    }
    if (tracingDragRef.current) {
      tracingDragRef.current = null;
      return;
    }
    if (scaleDragRef.current) {
      const snapshot = dragSnapshot.current;
      scaleDragRef.current = null;
      dragSnapshot.current = null;
      if (movedPointer.current && snapshot) pushHistory(snapshot);
      return;
    }
    if (rotDragRef.current) {
      const snapshot = dragSnapshot.current;
      rotDragRef.current = null;
      dragSnapshot.current = null;
      if (movedPointer.current && snapshot) pushHistory(snapshot);
      return;
    }
    if (tool === 'ring') {
      const p = point(event);
      setRingCursor(p);
      placeRing(p, ringFreeDrag);
      ringPressRef.current = null;
      setRingFreeDrag(false);
      movedPointer.current = false;
      return;
    }
    if (bondDrag.current) {
      const dragInfo = bondDrag.current;
      const pointer = point(event);
      const didDrag = Math.hypot(pointer.x - dragInfo.start.x, pointer.y - dragInfo.start.y) >= 4;
      const start = dragInfo.startId ? atomMap.get(dragInfo.startId) : null;
      const bondKind = dragInfo.intent === 'atom' ? 'single' : tool;
      const endpointElement = dragInfo.intent === 'atom' ? dragInfo.endpointElement : 'C';
      if (dragInfo.intent === 'atom' && start && !didDrag && !dragInfo.shiftKey && elements.includes(endpointElement)) {
        commit({ ...drawing, atoms: drawing.atoms.map((atom) => atom.id === start.id ? { ...atom, element: endpointElement, showLabel: endpointElement === 'C' ? (atom.element === 'C' ? !atom.showLabel : false) : undefined } : atom) });
        setSelected([start.id]);
        movedPointer.current = true;
      } else if (!didDrag) {
        const startAtom = start;
        if (startAtom) {
          sproutFromAtom(startAtom, bondKind, endpointElement);
          movedPointer.current = dragInfo.intent === 'atom';
        } else {
          const angle = -Math.PI / 6;
          const drawCol = activeDrawColor ? { color: activeDrawColor } : {};
          const startPoint = { id: id(), x: dragInfo.start.x, y: dragInfo.start.y, element: 'C', ...drawCol };
          const endPoint = { id: id(), x: dragInfo.start.x + Math.cos(angle) * hexBondLen, y: dragInfo.start.y + Math.sin(angle) * hexBondLen, element: 'C', ...drawCol };
          commit({ ...drawing, atoms: [...drawing.atoms, startPoint, endPoint], bonds: [...drawing.bonds, { id: id(), a: startPoint.id, b: endPoint.id, kind: bondKind, ...drawCol }] });
          movedPointer.current = false;
        }
      } else {
        movedPointer.current = true;
        const drawCol = activeDrawColor ? { color: activeDrawColor } : {};
        const cursorTarget = nearestAtom(pointer);
        const targetUnderCursor = cursorTarget && cursorTarget.id !== dragInfo.startId ? cursorTarget : undefined;
        const rawAngle = Math.atan2(pointer.y - dragInfo.start.y, pointer.x - dragInfo.start.x);
        const angle = snapAngle(rawAngle);
        const stdEnd = { x: dragInfo.start.x + Math.cos(angle) * hexBondLen, y: dragInfo.start.y + Math.sin(angle) * hexBondLen };
        const endpoint = targetUnderCursor
          ? { x: targetUnderCursor.x, y: targetUnderCursor.y }
          : event.altKey
            ? pointer
            : (gridMode === 'hex' ? snapToHexPoint(stdEnd, 'vertex', 16) : stdEnd);
        const nearbyTarget = targetUnderCursor ?? nearestAtom(endpoint);
        const target = nearbyTarget && nearbyTarget.id !== (start?.id ?? '') ? nearbyTarget : undefined;
        const startAtom = start ?? { id: id(), ...dragInfo.start, element: 'C', ...drawCol };
        const endAtom = target ?? { id: id(), ...endpoint, element: endpointElement, ...drawCol };
        const existingBond = drawing.bonds.find((bond) => (bond.a === startAtom.id && bond.b === endAtom.id) || (bond.b === startAtom.id && bond.a === endAtom.id));
        if (endAtom.id !== startAtom.id && !existingBond) {
          const newBond: Bond = { id: id(), a: startAtom.id, b: endAtom.id, kind: bondKind, ...drawCol };
          const nextAtoms = [...drawing.atoms, ...(start ? [] : [startAtom]), ...(target ? [] : [endAtom])];
          const nextBonds = [...drawing.bonds, newBond];
          const nextNotes = stripConflictingAromaticRings(drawing.notes, newBond, nextAtoms, nextBonds);
          commit({
            ...drawing,
            atoms: nextAtoms,
            bonds: nextBonds,
            notes: nextNotes,
          });
        } else if (existingBond && dragInfo.intent === 'bond') {
          const nextKind = bondKind === 'bond' ? (existingBond.kind === 'single' ? 'double' : existingBond.kind === 'double' ? 'triple' : 'single') : bondKind;
          const updatedBond: Bond = { ...existingBond, kind: nextKind };
          const nextBonds = drawing.bonds.map((b) => b.id === existingBond.id ? updatedBond : b);
          const nextNotes = stripConflictingAromaticRings(drawing.notes, updatedBond, drawing.atoms, nextBonds);
          commit({ ...drawing, bonds: nextBonds, notes: nextNotes });
        }
      }
      bondDrag.current = null; setBondPreview(null);
      setBondStart(null); if (dragInfo.intent === 'bond') setSelected([]);
    }
    const snapshot = dragSnapshot.current;
    if (drag && movedPointer.current && snapshot) pushHistory(snapshot);
    if (marquee) {
      const box = { x1: Math.min(marquee.x, marquee.ex), x2: Math.max(marquee.x, marquee.ex), y1: Math.min(marquee.y, marquee.ey), y2: Math.max(marquee.y, marquee.ey) };
      const selAtoms = drawing.atoms.filter((a) => a.x >= box.x1 && a.x <= box.x2 && a.y >= box.y1 && a.y <= box.y2).map((a) => a.id);
      const selNotes = drawing.notes.filter((n) => n.x >= box.x1 && n.x <= box.x2 && n.y >= box.y1 && n.y <= box.y2).map((n) => n.id);
      setSelected([...selAtoms, ...selNotes]);
    }
    if (drag) {
      setDrawing((d) => {
        const moved = d.atoms.find((a) => a.id === drag.id);
        if (!moved) return d;
        const target = d.atoms.find((a) => a.id !== moved.id && Math.hypot(a.x - moved.x, a.y - moved.y) < 16);
        if (!target) return d;
        const seenEdges = new Set<string>();
        const rewiredBonds: Bond[] = [];
        for (const b of d.bonds) {
          const na = b.a === moved.id ? target.id : b.a;
          const nb = b.b === moved.id ? target.id : b.b;
          if (na === nb) continue; // drop self-loop if moved & target were bonded
          const key = [na, nb].sort().join(':');
          if (seenEdges.has(key)) continue;
          seenEdges.add(key);
          rewiredBonds.push({ ...b, a: na, b: nb });
        }
        return {
          atoms: d.atoms
            .filter((a) => a.id !== moved.id)
            .map((a) => a.id === target.id ? { ...a, element: target.element === 'C' && moved.element !== 'C' ? moved.element : target.element } : a),
          bonds: rewiredBonds,
          notes: d.notes,
        };
      });
    }
    setDrag(null); setMarquee(null); setActiveGuides({}); dragSnapshot.current = null;
  };
  const rotateSelection = (flipX = false, flipY = false) => {
    const chosenAtoms = drawing.atoms.filter((a) => selected.includes(a.id));
    const chosenNotes = drawing.notes.filter((n) => selected.includes(n.id));
    const pts = [...chosenAtoms, ...chosenNotes];
    if (!pts.length) return;
    const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length, cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    commit({
      ...drawing,
      atoms: drawing.atoms.map((a) => selected.includes(a.id) ? { ...a, x: cx + (flipX ? -1 : 1) * (a.x - cx), y: cy + (flipY ? -1 : 1) * (a.y - cy) } : a),
      notes: drawing.notes.map((n) => {
        if (!selected.includes(n.id)) return n;
        const ang = n.angle ?? 0;
        const nextAng = flipX ? ((180 - ang) % 360 + 360) % 360 : flipY ? ((360 - ang) % 360 + 360) % 360 : ang;
        const shouldFlipHanded = (flipX !== flipY) && (n.kind === 'arc_arrow' || n.kind === 'arc_converge' || n.kind === 'arc_inout' || n.kind === 'curved' || n.kind === 'fishhook');
        return {
          ...n,
          x: cx + (flipX ? -1 : 1) * (n.x - cx),
          y: cy + (flipY ? -1 : 1) * (n.y - cy),
          angle: nextAng,
          ...(shouldFlipHanded ? { flip: !n.flip } : {}),
        };
      }),
    });
  };
  const rotateSelectionByDegrees = useCallback((deg: number) => {
    const chosenAtoms = drawing.atoms.filter((a) => selected.includes(a.id));
    const chosenNotes = drawing.notes.filter((n) => selected.includes(n.id));
    const pts = [...chosenAtoms, ...chosenNotes];
    if (!pts.length || !Number.isFinite(deg)) return;
    const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
    const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    const rad = (deg * Math.PI) / 180;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    commit({
      ...drawing,
      atoms: drawing.atoms.map((a) => {
        if (!selected.includes(a.id)) return a;
        const dx = a.x - cx, dy = a.y - cy;
        return { ...a, x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
      }),
      notes: drawing.notes.map((n) => {
        if (!selected.includes(n.id)) return n;
        const dx = n.x - cx, dy = n.y - cy;
        return {
          ...n,
          x: cx + dx * cos - dy * sin,
          y: cy + dx * sin + dy * cos,
          angle: (((n.angle ?? 0) + deg) % 360 + 360) % 360,
        };
      }),
    });
    setNotice(`Selección rotada ${deg}°`);
  }, [commit, drawing, selected]);
  const scaleSelectionByPercent = (pct: number) => {
    const chosenAtoms = drawing.atoms.filter((a) => selected.includes(a.id));
    const chosenNotes = drawing.notes.filter((n) => selected.includes(n.id));
    const factor = pct / 100;
    if ((!chosenAtoms.length && !chosenNotes.length) || !Number.isFinite(factor) || factor <= 0.05 || factor > 10) return;
    const pts = [...chosenAtoms, ...chosenNotes];
    const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
    const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    commit({
      ...drawing,
      atoms: drawing.atoms.map((a) => selected.includes(a.id) ? { ...a, x: cx + (a.x - cx) * factor, y: cy + (a.y - cy) * factor } : a),
      notes: drawing.notes.map((n) => {
        if (!selected.includes(n.id)) return n;
        const baseSize = n.size ?? (n.kind === 'plus' ? 9 : n.kind === 'newman_circle' ? 24 : ORBITAL_KIND_SET.has(n.kind) ? getDefaultSymbolSize(n.kind, 28) : undefined);
        const baseLength = n.length ?? (ARROW_TOOL_SET.has(n.kind) || n.kind === 'energy_level' ? 92 : undefined);
        const baseStroke = n.strokeWidth ?? (ARROW_TOOL_SET.has(n.kind) ? 1.8 : n.kind === 'energy_level' ? 2.8 : undefined);
        const defBox = isBoxLikeKind(n.kind) ? getNoteDefaultBox(n.kind) : null;
        const baseWidth = n.width ?? defBox?.w;
        const baseHeight = n.height ?? defBox?.h;
        const baseFontSize = n.fontSize ?? (n.kind === 'text' ? 16 : n.kind === 'energy_level' ? 13 : n.kind === 'latex' ? 18 : n.kind === 'polymer' ? 13 : SHAPE_TOOL_SET.has(n.kind) ? 12.5 : undefined);
        return {
          ...n,
          x: cx + (n.x - cx) * factor,
          y: cy + (n.y - cy) * factor,
          ...(baseSize !== undefined ? { size: Math.max(3, Math.round(baseSize * factor * 10) / 10) } : {}),
          ...(baseLength !== undefined ? { length: Math.max(20, Math.round(baseLength * factor)) } : {}),
          ...(baseStroke !== undefined ? { strokeWidth: Math.max(1, Math.min(8, Math.round(baseStroke * factor * 10) / 10)) } : {}),
          ...(n.radius !== undefined ? { radius: Math.max(24, Math.round(n.radius * factor)) } : {}),
          ...(baseWidth !== undefined ? { width: Math.max(24, Math.round(baseWidth * factor)) } : {}),
          ...(baseHeight !== undefined ? { height: Math.max(20, Math.round(baseHeight * factor)) } : {}),
          ...(baseFontSize !== undefined ? { fontSize: Math.max(8, Math.round(baseFontSize * factor)) } : {}),
        };
      }),
    });
    setNotice(`Selección escalada al ${pct}%`);
  };
  const rotate = () => rotateSelectionByDegrees(90);
  const alignSelection = (axis: 'h' | 'v') => {
    const chosenAtoms = drawing.atoms.filter((a) => selected.includes(a.id));
    const chosenNotes = drawing.notes.filter((n) => selected.includes(n.id));
    // Group selected atoms into separate connected molecules so each molecule aligns independently!
    const adj = new Map<string, string[]>(chosenAtoms.map((a) => [a.id, []]));
    drawing.bonds.forEach((b) => {
      if (adj.has(b.a) && adj.has(b.b)) { adj.get(b.a)!.push(b.b); adj.get(b.b)!.push(b.a); }
    });
    const seen = new Set<string>();
    const atomComps: Atom[][] = [];
    for (const a of chosenAtoms) {
      if (seen.has(a.id)) continue;
      const comp: Atom[] = [];
      const q = [a.id];
      while (q.length) {
        const cur = q.pop()!;
        if (seen.has(cur)) continue;
        seen.add(cur);
        const found = chosenAtoms.find((x) => x.id === cur);
        if (found) comp.push(found);
        adj.get(cur)?.forEach((nb) => { if (!seen.has(nb)) q.push(nb); });
      }
      if (comp.length) atomComps.push(comp);
    }
    const items = [
      ...atomComps.map((comp) => ({
        kind: 'comp' as const,
        ids: new Set(comp.map((a) => a.id)),
        cx: (Math.min(...comp.map((a) => a.x)) + Math.max(...comp.map((a) => a.x))) / 2,
        cy: (Math.min(...comp.map((a) => a.y)) + Math.max(...comp.map((a) => a.y))) / 2,
      })),
      ...chosenNotes.map((n) => ({ kind: 'note' as const, id: n.id, cx: n.x, cy: n.y })),
    ];
    if (items.length < 2) {
      setNotice('Selecciona al menos 2 moléculas o anotaciones para alinear');
      return;
    }
    const avgX = items.reduce((s, it) => s + it.cx, 0) / items.length;
    const avgY = items.reduce((s, it) => s + it.cy, 0) / items.length;
    const atomShift = new Map<string, { dx: number; dy: number }>();
    items.forEach((it) => {
      if (it.kind === 'comp') {
        const dx = axis === 'v' ? avgX - it.cx : 0;
        const dy = axis === 'h' ? avgY - it.cy : 0;
        it.ids.forEach((aid) => atomShift.set(aid, { dx, dy }));
      }
    });
    commit({
      ...drawing,
      atoms: drawing.atoms.map((a) => {
        const sh = atomShift.get(a.id);
        return sh ? { ...a, x: a.x + sh.dx, y: a.y + sh.dy } : a;
      }),
      notes: drawing.notes.map((n) => selected.includes(n.id) ? { ...n, x: axis === 'v' ? avgX : n.x, y: axis === 'h' ? avgY : n.y } : n),
    });
    setNotice(axis === 'h' ? 'Elementos centrados horizontalmente' : 'Elementos centrados verticalmente');
  };
  const duplicateSelection = useCallback(() => {
    const originals = drawing.atoms.filter((a) => selected.includes(a.id));
    const origNotes = drawing.notes.filter((n) => selected.includes(n.id));
    if (!originals.length && !origNotes.length) return;
    const copies = originals.map((a) => ({ ...a, id: id(), x: a.x + 28, y: a.y + 28 }));
    const map = new Map(originals.map((a, i) => [a.id, copies[i].id]));
    const bonds = drawing.bonds
      .filter((b) => selected.includes(b.a) && selected.includes(b.b))
      .map((b) => ({ ...b, id: id(), a: map.get(b.a)!, b: map.get(b.b)! }));
    const noteCopies = origNotes.map((n) => ({ ...n, id: id(), x: n.x + 28, y: n.y + 28 }));
    commit({
      ...drawing,
      atoms: [...drawing.atoms, ...copies],
      bonds: [...drawing.bonds, ...bonds],
      notes: [...drawing.notes, ...noteCopies],
    });
    setSelected([...copies.map((a) => a.id), ...noteCopies.map((n) => n.id)]);
  }, [commit, drawing, selected]);
  const saveSelectionAsCustomTemplate = () => {
    const srcAtoms = selected.some((sid) => atomMap.has(sid))
      ? drawing.atoms.filter((a) => selected.includes(a.id))
      : drawing.atoms;
    if (!srcAtoms.length) { setNotice(L('Dibuja o selecciona una estructura para guardarla como plantilla', 'Draw or select a structure to save as a template')); return; }
    const name = window.prompt(L('Nombre para tu plantilla personalizada:', 'Name for your custom template:'), activeTab.name || L('Mi plantilla', 'My template'))?.trim();
    if (!name) return;
    const srcIds = new Set(srcAtoms.map((a) => a.id));
    const idxMap = new Map(srcAtoms.map((a, i) => [a.id, i]));
    const cx = srcAtoms.reduce((s, a) => s + a.x, 0) / srcAtoms.length;
    const cy = srcAtoms.reduce((s, a) => s + a.y, 0) / srcAtoms.length;
    const tpl: CustomTemplateData = {
      id: id(),
      name,
      atoms: srcAtoms.map((a) => ({ dx: a.x - cx, dy: a.y - cy, element: a.element, ...(a.charge ? { charge: a.charge } : {}) })),
      bonds: drawing.bonds
        .filter((b) => srcIds.has(b.a) && srcIds.has(b.b))
        .map((b) => [idxMap.get(b.a)!, idxMap.get(b.b)!, b.kind]),
    };
    setCustomTemplates((prev) => [...prev, tpl]);
    setNotice(`Plantilla "${name}" guardada en Mis plantillas`);
  };
  const autoNumberCompounds = () => {
    if (!drawing.atoms.length) return;
    const adj = new Map<string, string[]>(drawing.atoms.map((a) => [a.id, []]));
    drawing.bonds.forEach((b) => { adj.get(b.a)?.push(b.b); adj.get(b.b)?.push(b.a); });
    const seen = new Set<string>();
    const comps: Array<{ cx: number; maxY: number; minY: number }> = [];
    for (const a of drawing.atoms) {
      if (seen.has(a.id)) continue;
      const comp: Atom[] = [];
      const q = [a.id];
      seen.add(a.id);
      while (q.length) {
        const cur = q.pop()!;
        const found = atomMap.get(cur);
        if (found) comp.push(found);
        for (const nb of adj.get(cur) ?? []) {
          if (!seen.has(nb)) { seen.add(nb); q.push(nb); }
        }
      }
      if (comp.length) {
        comps.push({
          cx: (Math.min(...comp.map((at) => at.x)) + Math.max(...comp.map((at) => at.x))) / 2,
          minY: Math.min(...comp.map((at) => at.y)),
          maxY: Math.max(...comp.map((at) => at.y)),
        });
      }
    }
    comps.sort((a, b) => (Math.abs(a.minY - b.minY) > 90 ? a.minY - b.minY : a.cx - b.cx));
    const numNotes: Note[] = comps.map((c, idx) => ({
      id: id(),
      x: c.cx,
      y: c.maxY + 34,
      kind: 'text',
      text: String(idx + 1),
      fontSize: 15,
      bold: true,
      textAlign: 'middle',
    }));
    commit({ ...drawing, notes: [...drawing.notes, ...numNotes] });
    setNotice(`Numerados ${comps.length} compuesto(s) automáticamente`);
  };
  const insertEnergyProfile = (states: EnergyStatePoint[], unit: string, color: string) => {
    if (states.length < 2) return;
    const baseX = 180;
    const baseY = 390;
    const spanX = 120;
    const energies = states.map((s) => s.energy);
    const minE = Math.min(...energies, 0);
    const maxE = Math.max(...energies, 1);
    const spanE = Math.max(1, maxE - minE);
    const mapY = (e: number) => baseY - ((e - minE) / spanE) * 210;
    const newNotes: Note[] = [];
    states.forEach((st, idx) => {
      const cx = baseX + idx * spanX;
      const cy = mapY(st.energy);
      newNotes.push({
        id: id(),
        x: cx,
        y: cy,
        kind: 'energy_level',
        length: 58,
        color,
        text: '',
      });
      newNotes.push({
        id: id(),
        x: cx,
        y: cy - 14,
        kind: 'text',
        text: `${st.energy > 0 ? `+${st.energy.toFixed(1)}` : st.energy.toFixed(1)} ${unit}`,
        fontSize: 12,
        bold: true,
        textAlign: 'middle',
        color,
      });
      newNotes.push({
        id: id(),
        x: cx,
        y: cy + 20,
        kind: 'text',
        text: st.label,
        fontSize: 13,
        bold: Boolean(st.isTS),
        textAlign: 'middle',
      });
      if (idx < states.length - 1) {
        const nx = baseX + (idx + 1) * spanX;
        const ny = mapY(states[idx + 1].energy);
        const mx = (cx + nx) / 2;
        const my = (cy + ny) / 2;
        const dist = Math.max(24, Math.hypot(nx - cx - 58, ny - cy));
        const ang = Math.round((Math.atan2(ny - cy, nx - cx - 58) * 180) / Math.PI);
        newNotes.push({
          id: id(),
          x: mx,
          y: my,
          kind: 'dashed_arrow',
          length: dist,
          angle: ang,
          color,
        });
      }
    });
    commit({ ...drawing, notes: [...drawing.notes, ...newNotes] });
    setEnergyProfileOpen(false);
    setNotice(`Perfil de energía (${states.length} estados) insertado en el lienzo`);
  };
  const buildCatalyticCycleNotes = (cx: number, cy: number, cfg = cycleConfig): { atoms: Atom[]; bonds: Bond[]; notes: Note[] } => {
    const { steps, preset, angle: rotOffset } = cfg;
    const sc = activeBondLen / 34;
    const R = Math.round(cfg.radius * sc);
    // Keep typography consistent with publication standards (2 sizes total: labelSize & step annotation)
    const labelFont = documentStyle.labelSize;
    const titleFont = documentStyle.labelSize;
    const sideFont = documentStyle.labelSize;
    const stepFont = Math.max(9, Math.round(documentStyle.labelSize * 0.85));
    const cycStroke = Math.max(arrowWidth, Number((documentStyle.bondWidth * 1.05).toFixed(2)));
    const color = '#000000';
    const sideColor = '#000000';
    const outColor = '#000000';
    const gapDeg = preset === 'suzuki' ? 46 : preset === 'heck' ? 36 : steps <= 3 ? 34 : steps === 4 ? 28 : 22;
    const sweepDeg = Math.max(20, 360 / steps - gapDeg);
    const titleText = preset === 'suzuki'
      ? 'Suzuki–Miyaura'
      : preset === 'heck'
        ? 'Mizoroki–Heck'
        : `Cycle (${steps})`;
    const newAtoms: Atom[] = [];
    const newBonds: Bond[] = [];
    const newNotes: Note[] = [
      {
        id: id(),
        x: cx,
        y: cy,
        kind: 'text',
        text: titleText,
        fontSize: titleFont,
        bold: true,
        textAlign: 'middle',
        color,
      },
    ];
    type GenericStructKind = 'ar_x' | 'ar_r' | 'r_boh2' | 'x_boh2' | 'alkene_r' | 'trans_alkene';
    type ComplexKind = 'pd_l2' | 'ar_pd_l2_x' | 'ar_pd_l2_r_cis' | 'h_pd_l2_x' | 'heck_pi_complex' | 'heck_inserted';

    const Lbond = activeBondLen;
    const pdLen = Lbond * 1.25; // Extra breathing room around 2-letter Pd/Ar labels
    const hx = Lbond * Math.cos(Math.PI / 6); // sqrt(3)/2 * L
    const hy = Lbond * 0.5;                   // 1/2 * L

    const placeAtomsEdges = (
      pts: Array<{ element: string; x: number; y: number }>,
      edges: Array<[number, number, string]>,
      anchorX: number,
      anchorY: number,
      align: 'start' | 'middle' | 'end' = 'middle',
      radialY = 0,
    ): { atoms: Atom[]; centerX: number; centerY: number; maxX: number; maxY: number } => {
      const minX = Math.min(...pts.map((p) => p.x));
      const maxX = Math.max(...pts.map((p) => p.x));
      const minY = Math.min(...pts.map((p) => p.y));
      const maxY = Math.max(...pts.map((p) => p.y));
      const midX = (minX + maxX) / 2;
      const midY = (minY + maxY) / 2;
      const halfH = (maxY - minY) / 2;
      const extraY = radialY * Math.max(0, halfH - 6 * sc);
      const dx = align === 'start' ? anchorX - minX : align === 'end' ? anchorX - maxX : anchorX - midX;
      const dy = anchorY + extraY - midY;
      const created: Atom[] = pts.map((p) => ({ id: id(), element: p.element, x: p.x + dx, y: p.y + dy }));
      newAtoms.push(...created);
      for (const [ia, ib, bKind] of edges) {
        newBonds.push({ id: id(), a: created[ia].id, b: created[ib].id, kind: bKind });
      }
      return { atoms: created, centerX: midX + dx, centerY: midY + dy, maxX: maxX + dx, maxY: maxY + dy };
    };

    const placeGenericStructure = (
      kind: GenericStructKind,
      anchorX: number,
      anchorY: number,
      align: 'start' | 'middle' | 'end',
      radialY = 0,
    ): { centerX: number; centerY: number; maxX: number; maxY: number } => {
      const pts: Array<{ element: string; x: number; y: number }> = [];
      const edges: Array<[number, number, string]> = [];
      if (kind === 'ar_x') {
        pts.push({ element: 'Ar', x: -Lbond / 2, y: 0 }, { element: 'X', x: Lbond / 2, y: 0 });
        edges.push([0, 1, 'single']);
      } else if (kind === 'ar_r') {
        pts.push({ element: 'Ar', x: -Lbond / 2, y: 0 }, { element: 'R', x: Lbond / 2, y: 0 });
        edges.push([0, 1, 'single']);
      } else if (kind === 'r_boh2') {
        pts.push(
          { element: 'R', x: -Lbond, y: 0 },
          { element: 'B', x: 0, y: 0 },
          { element: 'OH', x: hy, y: -hx },
          { element: 'OH', x: hy, y: hx },
        );
        edges.push([0, 1, 'single'], [1, 2, 'single'], [1, 3, 'single']);
      } else if (kind === 'x_boh2') {
        pts.push(
          { element: 'X', x: -Lbond, y: 0 },
          { element: 'B', x: 0, y: 0 },
          { element: 'OH', x: hy, y: -hx },
          { element: 'OH', x: hy, y: hx },
        );
        edges.push([0, 1, 'single'], [1, 2, 'single'], [1, 3, 'single']);
      } else if (kind === 'alkene_r') {
        pts.push(
          { element: 'C', x: -hx, y: hy / 2 },
          { element: 'C', x: 0, y: -hy / 2 },
          { element: 'R', x: hx, y: hy / 2 },
        );
        edges.push([0, 1, 'double'], [1, 2, 'single']);
      } else if (kind === 'trans_alkene') {
        // Explicit (E) / trans alkene geometry
        pts.push(
          { element: 'Ar', x: -1.5 * hx, y: -0.5 * hy },
          { element: 'C', x: -0.5 * hx, y: 0.5 * hy },
          { element: 'C', x: 0.5 * hx, y: -0.5 * hy },
          { element: 'R', x: 1.5 * hx, y: 0.5 * hy },
        );
        edges.push([0, 1, 'single'], [1, 2, 'double'], [2, 3, 'single']);
      }
      const res = placeAtomsEdges(pts, edges, anchorX, anchorY, align, radialY);
      return { centerX: res.centerX, centerY: res.centerY, maxX: res.maxX, maxY: res.maxY };
    };

    const placeComplexStructure = (kind: ComplexKind, centerX: number, centerY: number) => {
      const pts: Array<{ element: string; x: number; y: number }> = [];
      const edges: Array<[number, number, string]> = [];
      if (kind === 'pd_l2') {
        // Linear Pd(0)L₂
        pts.push(
          { element: 'L', x: -pdLen, y: 0 },
          { element: 'Pd', x: 0, y: 0 },
          { element: 'L', x: pdLen, y: 0 },
        );
        edges.push([0, 1, 'single'], [1, 2, 'single']);
      } else if (kind === 'ar_pd_l2_x') {
        // Square-planar trans-Ar–Pd(II)(L₂)–X
        pts.push(
          { element: 'Pd', x: 0, y: 0 },
          { element: 'Ar', x: -pdLen, y: 0 },
          { element: 'X', x: pdLen, y: 0 },
          { element: 'L', x: 0, y: -pdLen },
          { element: 'L', x: 0, y: pdLen },
        );
        edges.push([0, 1, 'single'], [0, 2, 'single'], [0, 3, 'single'], [0, 4, 'single']);
      } else if (kind === 'ar_pd_l2_r_cis') {
        // Square-planar cis-Ar–Pd(II)(L₂)–R (primed for reductive elimination)
        pts.push(
          { element: 'Pd', x: 0, y: 0 },
          { element: 'Ar', x: -pdLen, y: 0 },
          { element: 'R', x: 0, y: -pdLen },
          { element: 'L', x: pdLen, y: 0 },
          { element: 'L', x: 0, y: pdLen },
        );
        edges.push([0, 1, 'single'], [0, 2, 'single'], [0, 3, 'single'], [0, 4, 'single']);
      } else if (kind === 'h_pd_l2_x') {
        // Square-planar trans-H–Pd(II)(L₂)–X
        pts.push(
          { element: 'Pd', x: 0, y: 0 },
          { element: 'H', x: -pdLen, y: 0 },
          { element: 'X', x: pdLen, y: 0 },
          { element: 'L', x: 0, y: -pdLen },
          { element: 'L', x: 0, y: pdLen },
        );
        edges.push([0, 1, 'single'], [0, 2, 'single'], [0, 3, 'single'], [0, 4, 'single']);
      } else if (kind === 'heck_pi_complex') {
        // 4-coordinate η²-alkene π-complex: [Ar–Pd(L)(X)(η²-CH₂=CHR)]
        pts.push(
          { element: 'Pd', x: 0, y: 0 },                  // 0
          { element: 'Ar', x: -pdLen, y: 0 },             // 1
          { element: 'X', x: pdLen, y: 0 },               // 2
          { element: 'L', x: 0, y: -pdLen },              // 3
          { element: 'C', x: -0.5 * Lbond, y: pdLen },    // 4
          { element: 'C', x: 0.5 * Lbond, y: pdLen },     // 5
          { element: 'R', x: 0.5 * Lbond + hy, y: pdLen + hx }, // 6
        );
        edges.push(
          [0, 1, 'single'],
          [0, 2, 'single'],
          [0, 3, 'single'],
          [4, 5, 'double'],
          [5, 6, 'single'],
          [0, 4, 'partial_0_5'],
          [0, 5, 'partial_0_5'],
        );
        const { atoms: created } = placeAtomsEdges(pts, edges, centerX, centerY, 'middle');
        const pd = created[0];
        const c1 = created[4];
        const c2 = created[5];
        // Electron-pushing arrows for concerted syn migratory insertion (Ar–Pd -> C1, C=C -> Pd)
        newNotes.push({
          id: id(),
          x: (pd.x - pdLen * 0.5 + c1.x) / 2 - 10 * sc,
          y: (pd.y + c1.y) / 2,
          kind: 'curved',
          length: Math.round(Lbond * 0.72),
          angle: 96,
          flip: true,
          cy: Math.round(10 * sc),
          strokeWidth: Math.max(1.3, Number((documentStyle.bondWidth * 0.85).toFixed(2))),
          color: '#dc2626',
        });
        newNotes.push({
          id: id(),
          x: (c1.x + c2.x) / 2 + 11 * sc,
          y: (pd.y + c1.y) / 2 + 2 * sc,
          kind: 'curved',
          length: Math.round(Lbond * 0.68),
          angle: -98,
          flip: true,
          cy: Math.round(9 * sc),
          strokeWidth: Math.max(1.3, Number((documentStyle.bondWidth * 0.85).toFixed(2))),
          color: '#dc2626',
        });
        return;
      } else if (kind === 'heck_inserted') {
        // 3-coordinate / β-agostic Pd(II) intermediate [Pd(L)(X)(CH(R)–CH₂Ar)] after syn insertion & Cα–Cβ rotation:
        // - 1 L ligand (open cis coordination site above Pd ready for syn β-H transfer)
        // - Pd and β-H syn-coplanar (in-plane single bonds on the same side of Cα–Cβ)
        // - Ar (wedge, front) and R (hash, back) anti to each other -> yields (E)-alkene
        const hAng = (220 * Math.PI) / 180;
        const cBetaX = pdLen + hy;
        const cBetaY = -hx;
        pts.push(
          { element: 'Pd', x: 0, y: 0 },                                          // 0
          { element: 'L', x: -pdLen, y: 0 },                                      // 1
          { element: 'X', x: 0, y: pdLen },                                       // 2
          { element: 'C', x: pdLen, y: 0 },                                       // 3 (Cα)
          { element: 'C', x: cBetaX, y: cBetaY },                                 // 4 (Cβ)
          { element: 'H', x: cBetaX + Lbond * Math.cos(hAng), y: cBetaY + Lbond * Math.sin(hAng) }, // 5 (syn β-H, in-plane)
          { element: 'Ar', x: cBetaX + Lbond, y: cBetaY },                        // 6 (Ar on Cβ, wedge)
          { element: 'R', x: pdLen + hy, y: hx },                                 // 7 (R on Cα, hash)
        );
        edges.push(
          [0, 1, 'single'],
          [0, 2, 'single'],
          [0, 3, 'single'],
          [3, 4, 'single'],
          [4, 5, 'single'],
          [4, 6, 'wedge'],
          [3, 7, 'hash'],
        );
      }
      placeAtomsEdges(pts, edges, centerX, centerY, 'middle');
    };

    const nodeComplexes: ComplexKind[] = preset === 'suzuki'
      ? ['pd_l2', 'ar_pd_l2_x', 'ar_pd_l2_r_cis']
      : preset === 'heck'
        ? ['pd_l2', 'ar_pd_l2_x', 'heck_pi_complex', 'heck_inserted', 'h_pd_l2_x']
        : [];
    const nodeLabels = preset
      ? []
      : Array.from({ length: steps }, (_, i) => (i === 0 ? 'Cat' : `Int ${i}`));

    type StepSpec = {
      name: string;
      arrowKind: 'converge' | 'inout' | 'diverge' | 'none';
      inStruct?: GenericStructKind;
      inLabel?: string;
      inLabelSide?: 'below' | 'right';
      outStruct?: GenericStructKind;
      outLabel?: string;
    };
    const stepSpecs: StepSpec[] = preset === 'suzuki'
      ? [
          { name: 'Oxidative\naddition', arrowKind: 'converge', inStruct: 'ar_x' },
          { name: 'Trans-\nmetallation', arrowKind: 'inout', inStruct: 'r_boh2', inLabel: '+ OH^−', inLabelSide: 'right', outLabel: 'B(OH)_3 + X^−' },
          { name: 'Reductive\nelimination', arrowKind: 'diverge', outStruct: 'ar_r' },
        ]
      : preset === 'heck'
        ? [
            { name: 'Oxidative\naddition', arrowKind: 'converge', inStruct: 'ar_x' },
            { name: 'Coordination', arrowKind: 'inout', inStruct: 'alkene_r', outLabel: 'L' },
            { name: 'syn insertion\n& rotation', arrowKind: 'none' },
            { name: 'syn β-H\nelimination', arrowKind: 'inout', inLabel: 'L', outStruct: 'trans_alkene', outLabel: '(E)' },
            { name: 'Reductive\nelimination', arrowKind: 'inout', inLabel: 'Base', outLabel: '[BaseH]^+ X^−' },
          ]
        : [];

    const alignForX = (dx: number): 'start' | 'middle' | 'end' => (dx > 18 ? 'start' : dx < -18 ? 'end' : 'middle');
    const smartAlign = (lx: number, refX: number): 'start' | 'middle' | 'end' =>
      Math.abs(lx - refX) > 22 ? alignForX(lx - refX) : alignForX(lx - cx);

    for (let i = 0; i < steps; i += 1) {
      const aNodeDeg = -90 + rotOffset + (360 / steps) * i;
      const aNode = (aNodeDeg * Math.PI) / 180;
      const cosN = Math.cos(aNode), sinN = Math.sin(aNode);
      // Every catalytic species sits directly ON the circle (radius R)
      const nx = cx + cosN * R;
      const ny = cy + sinN * R;

      if (preset && nodeComplexes[i]) {
        placeComplexStructure(nodeComplexes[i], nx, ny);
      } else {
        newNotes.push({
          id: id(),
          x: nx,
          y: ny,
          kind: 'text',
          text: nodeLabels[i],
          fontSize: labelFont,
          bold: true,
          textAlign: 'middle',
        });
      }

      const aMidDeg = -90 + rotOffset + (360 / steps) * (i + 0.5);
      const aMid = (aMidDeg * Math.PI) / 180;
      const ox = Math.cos(aMid), oy = Math.sin(aMid);
      const mx = cx + ox * R;
      const my = cy + oy * R;
      const tangentDeg = ((aMidDeg + 90) % 360 + 360) % 360;
      const tRad = (tangentDeg * Math.PI) / 180;
      const tx = Math.cos(tRad), ty = Math.sin(tRad);

      newNotes.push({
        id: id(),
        x: mx,
        y: my,
        kind: 'arc_arrow',
        radius: R,
        sweepDeg,
        strokeWidth: cycStroke,
        angle: tangentDeg,
        color,
      });

      const spec = stepSpecs[i];
      if (spec) {
        // Step name neatly inside the cycle arc with generous clearance from complexes & arcs
        const innerR = Math.max(48 * sc, R - (preset === 'heck' ? 84 : 68) * sc);
        // Multi-line labels grow downward from y: shift up by half the extra height to keep them centred
        const nameLines = spec.name.split('\n').length;
        newNotes.push({
          id: id(),
          x: cx + ox * innerR,
          y: cy + oy * innerR - ((nameLines - 1) * stepFont * 1.35) / 2,
          kind: 'text',
          text: spec.name,
          fontSize: stepFont,
          textAlign: 'middle',
          color: '#000000',
        });

        if (spec.arrowKind === 'converge') {
          const len = Math.round(68 * sc);
          newNotes.push({
            id: id(),
            x: mx,
            y: my,
            kind: 'arc_converge',
            length: len,
            strokeWidth: cycStroke,
            angle: tangentDeg,
            flip: false,
            color: sideColor,
          });
          const tailX = mx - len * 0.82 * tx + len * 0.56 * ox;
          const tailY = my - len * 0.82 * ty + len * 0.56 * oy;
          const lx = tailX + ox * 18 * sc - tx * 10 * sc;
          const ly = tailY + oy * 18 * sc - ty * 10 * sc;
          const align = alignForX(lx - cx);
          if (spec.inStruct) {
            const box = placeGenericStructure(spec.inStruct, lx, ly, align, oy);
            if (spec.inLabel) {
              newNotes.push({
                id: id(),
                x: box.centerX,
                y: box.maxY + Math.round(documentStyle.labelSize * 0.75 + sideFont * 1.25),
                kind: 'text',
                text: spec.inLabel,
                fontSize: sideFont,
                bold: true,
                textAlign: 'middle',
                color: sideColor,
              });
            }
          } else if (spec.inLabel) {
            newNotes.push({
              id: id(),
              x: lx,
              y: ly,
              kind: 'text',
              text: spec.inLabel,
              fontSize: sideFont,
              bold: true,
              textAlign: align,
              color: sideColor,
            });
          }
        } else if (spec.arrowKind === 'inout') {
          const len = Math.round(84 * sc);
          const g = getArcInOutGeometry(len, false);
          newNotes.push({
            id: id(),
            x: mx,
            y: my,
            kind: 'arc_inout',
            length: len,
            strokeWidth: cycStroke,
            angle: tangentDeg,
            flip: false,
            color: sideColor,
          });
          const outDist = Math.abs(g.y1);
          const span = Math.abs(g.x1);
          if (spec.inStruct || spec.inLabel) {
            const lx = mx - (span + 14 * sc) * tx + (outDist + 18 * sc) * ox;
            const ly = my - (span + 14 * sc) * ty + (outDist + 18 * sc) * oy;
            const align = smartAlign(lx, mx);
            if (spec.inStruct) {
              const box = placeGenericStructure(spec.inStruct, lx, ly, align, oy);
              if (spec.inLabel) {
                if (spec.inLabelSide === 'right') {
                  newNotes.push({
                    id: id(),
                    x: box.maxX + Math.round(documentStyle.labelSize * 1.15),
                    y: box.centerY + Math.round(sideFont * 0.34),
                    kind: 'text',
                    text: spec.inLabel,
                    fontSize: sideFont,
                    bold: true,
                    textAlign: 'start',
                    color: sideColor,
                  });
                } else {
                  newNotes.push({
                    id: id(),
                    x: box.centerX,
                    y: box.maxY + Math.round(documentStyle.labelSize * 0.75 + sideFont * 1.25),
                    kind: 'text',
                    text: spec.inLabel,
                    fontSize: sideFont,
                    bold: true,
                    textAlign: 'middle',
                    color: sideColor,
                  });
                }
              }
            } else if (spec.inLabel) {
              newNotes.push({
                id: id(),
                x: lx,
                y: ly,
                kind: 'text',
                text: spec.inLabel,
                fontSize: sideFont,
                bold: true,
                textAlign: align,
                color: sideColor,
              });
            }
          }
          if (spec.outStruct || spec.outLabel) {
            const lx = mx + (span + 14 * sc) * tx + (outDist + 18 * sc) * ox;
            const ly = my + (span + 14 * sc) * ty + (outDist + 18 * sc) * oy;
            const align = smartAlign(lx, mx);
            if (spec.outStruct) {
              const box = placeGenericStructure(spec.outStruct, lx, ly, align, oy);
              if (spec.outLabel) {
                newNotes.push({
                  id: id(),
                  x: box.centerX,
                  y: box.maxY + Math.round(documentStyle.labelSize * 0.65 + stepFont * 1.15),
                  kind: 'text',
                  text: spec.outLabel,
                  fontSize: stepFont,
                  bold: true,
                  textAlign: 'middle',
                  color: outColor,
                });
              }
            } else if (spec.outLabel) {
              // Position text-only exit labels (e.g. [BaseH]+ X-) cleanly over the exit arrow tip, away from adjacent Pd complexes
              const isUpperExit = oy < -0.2;
              const oxLabel = isUpperExit ? mx + (span * 0.32) * tx + (outDist + 24 * sc) * ox : lx;
              const oyLabel = isUpperExit ? my + (span * 0.32) * ty + (outDist + 24 * sc) * oy : ly;
              newNotes.push({
                id: id(),
                x: oxLabel,
                y: oyLabel,
                kind: 'text',
                text: spec.outLabel,
                fontSize: sideFont,
                bold: true,
                textAlign: isUpperExit ? 'middle' : align,
                color: outColor,
              });
            }
          }
        } else if (spec.arrowKind === 'diverge') {
          const rDiv = Math.round(66 * sc);
          const sDiv = 68;
          const hDiv = ((sDiv / 2) * Math.PI) / 180;
          const x1 = -rDiv * Math.sin(hDiv);
          const y1 = -rDiv * (1 - Math.cos(hDiv));
          const rotDeg = ((tangentDeg - sDiv / 2) % 360 + 360) % 360;
          const rot = (rotDeg * Math.PI) / 180;
          const offX = x1 * Math.cos(rot) - y1 * Math.sin(rot);
          const offY = x1 * Math.sin(rot) + y1 * Math.cos(rot);
          const px = mx - offX;
          const py = my - offY;
          newNotes.push({
            id: id(),
            x: px,
            y: py,
            kind: 'arc_arrow',
            radius: rDiv,
            sweepDeg: sDiv,
            strokeWidth: cycStroke,
            angle: rotDeg,
            flip: true,
            color: '#000000',
          });
          if (spec.outStruct || spec.outLabel) {
            const tipX = px + (-x1 * Math.cos(rot) - y1 * Math.sin(rot));
            const tipY = py + (-x1 * Math.sin(rot) + y1 * Math.cos(rot));
            const lx = tipX + ox * 18 * sc + tx * 12 * sc;
            const ly = tipY + oy * 18 * sc + ty * 12 * sc;
            const align = alignForX(lx - cx);
            if (spec.outStruct) {
              const box = placeGenericStructure(spec.outStruct, lx, ly, align, oy);
              if (spec.outLabel) {
                newNotes.push({
                  id: id(),
                  x: box.centerX,
                  y: box.maxY + Math.round(documentStyle.labelSize * 0.65 + stepFont * 1.15),
                  kind: 'text',
                  text: spec.outLabel,
                  fontSize: stepFont,
                  bold: true,
                  textAlign: 'middle',
                  color: outColor,
                });
              }
            } else if (spec.outLabel) {
              newNotes.push({
                id: id(),
                x: lx,
                y: ly,
                kind: 'text',
                text: spec.outLabel,
                fontSize: sideFont,
                bold: true,
                textAlign: align,
                color: outColor,
              });
            }
          }
        }
      }
    }
    return { atoms: newAtoms, bonds: newBonds, notes: newNotes };
  };
  const buildStereoProjection = (cx: number, cy: number, kind = stereoProjKind): { atoms: Atom[]; bonds: Bond[]; notes: Note[] } => {
    if (kind === 'chair_ax_eq') {
      // Classic textbook cyclohexane chair with all 6 axial + 6 equatorial C–H bonds
      // Ring vertices: 0=leftmost(up), 1=top-left(down?), standard chair:
      // C1 (far-left, tip up): (-76, -8), C2 (top-mid-left, up?):
      // Let's use crisp textbook chair coordinates:
      // v0 (left tip, DOWN): (-74, +14) -> axial DOWN, eq UP-LEFT
      // v1 (back-left, UP):  (-34, -22) -> axial UP,   eq DOWN-LEFT
      // v2 (back-right, DOWN): (+22, -8) -> axial DOWN, eq UP-RIGHT
      // v3 (right tip, UP):  (+74, -14)? Wait: classic chair has parallel opposite bonds!
      // Exact parallel-edge chair:
      // Edge v0->v1 = (+42, -34)  ||  Edge v4->v3 = (+42, -34)
      // Edge v1->v2 = (+54, +14)  ||  Edge v5->v4 = (+54, +14)
      // Edge v2->v3 = (+42, +20)? Wait:
      // v1=(-38, -22), v2=(+18, -6)  [d=(+56, +16)]
      // v3=(+74, +24)                [v2->v3 = (+56, +30)]
      // v4=(+38, +22), v5=(-18, +6)  [v4->v5 = (-56, -16) => v5->v4 = (+56, +16) parallel to v1->v2!]
      // v0=(-74, -24)                [v5->v0 = (-56, -30) => v0->v2 parallel to v3->v5!]
      // Check vertex up/down alternation around v0 -> v1 -> v2 -> v3 -> v4 -> v5:
      // v0=(-74, -20) [UP peak!]: neighbors v1(-34,-28? no, v0 must be HIGHER than both v1 and v5 or LOWER than both!)
      // Classic textbook chair (leftmost C4 DOWN, rightmost C1 UP):
      // C4 = (-76, +16)  [DOWN: axial +Y]
      // C5 = (-34, -20)  [UP:   axial -Y]  (C4->C5 = (+42, -36))
      // C6 = (+24, -6)   [DOWN: axial +Y]  (C5->C6 = (+58, +14))
      // C1 = (+76, -16)  [UP:   axial -Y]  (C6->C1 = (+52, -10))
      // C2 = (+34, +20)  [DOWN: axial +Y]  (C1->C2 = (-42, +36) || C5->C4!)
      // C3 = (-24, +6)   [UP:   axial -Y]  (C2->C3 = (-58, -14) || C6->C5, and C3->C4 = (-52, +10) || C1->C6!)
      const ringOffsets: Array<{ dx: number; dy: number; axSign: -1 | 1; eqFrom: number; eqTo: number }> = [
        { dx: -76, dy: 16, axSign: 1, eqFrom: 1, eqTo: 2 },   // C4 (down): eq parallel to C5-C6 (pointing left: C6->C5)
        { dx: -34, dy: -20, axSign: -1, eqFrom: 2, eqTo: 3 }, // C5 (up):   eq parallel to C6-C1 (pointing left: C1->C6)
        { dx: 24, dy: -6, axSign: 1, eqFrom: 0, eqTo: 1 },    // C6 (down): eq parallel to C4-C5 (pointing up-right)
        { dx: 76, dy: -16, axSign: -1, eqFrom: 4, eqTo: 5 },  // C1 (up):   eq parallel to C2-C3 (pointing right: C3->C2)
        { dx: 34, dy: 20, axSign: 1, eqFrom: 5, eqTo: 0 },    // C2 (down): eq parallel to C3-C4 (pointing right: C4->C3)
        { dx: -24, dy: 6, axSign: -1, eqFrom: 3, eqTo: 4 },   // C3 (up):   eq parallel to C1-C2 (pointing down-left)
      ];
      const ringAtoms: Atom[] = ringOffsets.map((o) => ({ id: id(), x: cx + o.dx, y: cy + o.dy, element: 'C' }));
      const bonds: Bond[] = ringAtoms.map((a, i) => ({
        id: id(),
        a: a.id,
        b: ringAtoms[(i + 1) % 6].id,
        kind: 'single',
      }));
      const subAtoms: Atom[] = [];
      const axLen = 38;
      const eqLen = 38;
      ringOffsets.forEach((o, i) => {
        const cAtom = ringAtoms[i];
        // Axial substituent (strictly vertical)
        const axAtom: Atom = { id: id(), x: cAtom.x, y: cAtom.y + o.axSign * axLen, element: 'H' };
        subAtoms.push(axAtom);
        bonds.push({ id: id(), a: cAtom.id, b: axAtom.id, kind: 'single' });

        // Equatorial substituent (parallel to bond two positions away, pointing outward from ring center)
        const pA = ringOffsets[o.eqFrom], pB = ringOffsets[o.eqTo];
        let vx = pB.dx - pA.dx, vy = pB.dy - pA.dy;
        const vLen = Math.hypot(vx, vy) || 1;
        vx /= vLen; vy /= vLen;
        // Ensure vector points outward relative to ring center
        if (vx * o.dx + vy * o.dy < 0) { vx = -vx; vy = -vy; }
        const eqAtom: Atom = { id: id(), x: Math.round(cAtom.x + vx * eqLen), y: Math.round(cAtom.y + vy * eqLen), element: 'H' };
        subAtoms.push(eqAtom);
        bonds.push({ id: id(), a: cAtom.id, b: eqAtom.id, kind: 'single' });
      });
      return { atoms: [...ringAtoms, ...subAtoms], bonds, notes: [] };
    }

    // Newman projection (staggered 60° or eclipsed 18° offset)
    const R = 24;
    const frontLen = 54;
    const rearLen = 56;
    const frontAngles = [-90, 30, 150];
    const rearAngles = kind === 'newman_stag' ? [-30, 90, 210] : [-70, 50, 170];
    const atoms: Atom[] = [];
    const bonds: Bond[] = [];
    const frontCenter: Atom = { id: id(), x: cx, y: cy, element: 'C' };
    atoms.push(frontCenter);
    for (const deg of frontAngles) {
      const rad = (deg * Math.PI) / 180;
      const sub: Atom = { id: id(), x: Math.round(cx + Math.cos(rad) * frontLen), y: Math.round(cy + Math.sin(rad) * frontLen), element: 'H' };
      atoms.push(sub);
      bonds.push({ id: id(), a: frontCenter.id, b: sub.id, kind: 'single' });
    }
    for (const deg of rearAngles) {
      const rad = (deg * Math.PI) / 180;
      // Anchor on the circle perimeter + short invisible continuance? Note: degree-1 C without showMethyl is hidden only if degree >= 2, so keep a rear triangle/ring?
      // Wait: in getAtomDisplayInfo, degree-1 'C' IS hidden when !documentStyle.showMethyl! What if showMethyl is true? Connecting the 3 perimeter anchors with 0-opacity or using element ''? No, let's check getAtomDisplayInfo: if element is 'C' and degree === 2, it's CH2 (always hidden!). Even simpler: connect the 3 perimeter anchors in a tiny circle-perimeter triangle? No, that draws 3 chords! Instead, only when showMethyl is false, degree-1 C is hidden — OR if we set `element: ' '`? No, OCL wouldn't parse `' '`. Degree-1 C is hidden by default (`showMethyl` is false in ACS/RSC/Wiley!).
      const anchor: Atom = { id: id(), x: Math.round(cx + Math.cos(rad) * R), y: Math.round(cy + Math.sin(rad) * R), element: 'C' };
      const sub: Atom = { id: id(), x: Math.round(cx + Math.cos(rad) * rearLen), y: Math.round(cy + Math.sin(rad) * rearLen), element: 'H' };
      atoms.push(anchor, sub);
      bonds.push({ id: id(), a: anchor.id, b: sub.id, kind: 'single' });
    }
    const notes: Note[] = [{ id: id(), x: cx, y: cy, kind: 'newman_circle', size: R }];
    return { atoms, bonds, notes };
  };
  const placeStereoProjectionAt = (p: { x: number; y: number }) => {
    const built = buildStereoProjection(p.x, p.y, stereoProjKind);
    commit({
      ...drawing,
      atoms: [...drawing.atoms, ...built.atoms],
      bonds: [...drawing.bonds, ...built.bonds],
      notes: [...drawing.notes, ...built.notes],
    });
    setSelected([...built.atoms.map((a) => a.id), ...built.notes.map((n) => n.id)]);
    setProjCursor(null);
    setTool('select');
    setNotice(
      stereoProjKind === 'chair_ax_eq'
        ? L('Silla con enlaces axiales y ecuatoriales colocada', 'Chair with axial & equatorial bonds placed')
        : stereoProjKind === 'newman_stag'
          ? L('Proyección de Newman (alternada) colocada', 'Newman projection (staggered) placed')
          : L('Proyección de Newman (eclipsada) colocada', 'Newman projection (eclipsed) placed'),
    );
  };
  const activateStereoProj = (kind: 'chair_ax_eq' | 'newman_stag' | 'newman_eclip') => {
    setStereoProjKind(kind);
    setTool('stereo_proj');
    setNotice(L('Haz 1 clic donde quieras colocar la proyección (Esc para cancelar)', 'Click once where you want to place the projection (Esc to cancel)'));
  };
  const getConnectedAtomIds = (seedAtomId: string): string[] => {
    const adj = new Map<string, string[]>(drawing.atoms.map((a) => [a.id, []]));
    drawing.bonds.forEach((b) => {
      if (adj.has(b.a) && adj.has(b.b)) {
        adj.get(b.a)!.push(b.b);
        adj.get(b.b)!.push(b.a);
      }
    });
    const visited = new Set<string>([seedAtomId]);
    const q = [seedAtomId];
    while (q.length) {
      const cur = q.pop()!;
      for (const nb of adj.get(cur) ?? []) {
        if (!visited.has(nb)) { visited.add(nb); q.push(nb); }
      }
    }
    return Array.from(visited);
  };
  const selectedColorValue = useMemo(() => {
    if (!selected.length) return '';
    const colors = new Set<string>();
    const selSet = new Set(selected);
    drawing.atoms.forEach((a) => { if (selSet.has(a.id)) colors.add(a.color ?? ''); });
    drawing.bonds.forEach((b) => { if (selSet.has(b.id) || (selSet.has(b.a) && selSet.has(b.b))) colors.add(b.color ?? ''); });
    drawing.notes.forEach((n) => { if (selSet.has(n.id)) colors.add(n.color ?? ''); });
    if (colors.size === 1) return Array.from(colors)[0];
    return '';
  }, [drawing.atoms, drawing.bonds, drawing.notes, selected]);
  const applySelectionColor = (color: string) => {
    if (!selected.length) return;
    const selSet = new Set(selected);
    const val = color || undefined;
    commit({
      ...drawing,
      atoms: drawing.atoms.map((a) => selSet.has(a.id) ? { ...a, color: val } : a),
      bonds: drawing.bonds.map((b) => (selSet.has(b.id) || (selSet.has(b.a) && selSet.has(b.b))) ? { ...b, color: val } : b),
      notes: drawing.notes.map((n) => selSet.has(n.id) ? { ...n, color: val } : n),
    });
  };
  const handleCanvasContextMenu = (e: ReactMouseEvent<SVGSVGElement>) => {
    e.preventDefault();
    const p = point(e);
    const stageRect = e.currentTarget.parentElement?.getBoundingClientRect();
    const mx = stageRect ? Math.min(stageRect.width - 235, Math.max(8, e.clientX - stageRect.left)) : 120;
    const my = stageRect ? Math.min(stageRect.height - 340, Math.max(8, e.clientY - stageRect.top)) : 120;
    const hitAtom = drawing.atoms.find((a) => Math.hypot(a.x - p.x, a.y - p.y) <= 20);
    if (hitAtom) {
      if (!selected.includes(hitAtom.id)) {
        setSelected(getConnectedAtomIds(hitAtom.id));
      }
      setContextMenu({ x: mx, y: my, canvasPt: p, atomId: hitAtom.id });
      return;
    }
    const distToSeg = (px: number, py: number, x1: number, y1: number, x2: number, y2: number) => {
      const dx = x2 - x1, dy = y2 - y1;
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
      const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
      return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    };
    const hitBond = drawing.bonds.find((b) => {
      const a = atomMap.get(b.a), bb = atomMap.get(b.b);
      return a && bb ? distToSeg(p.x, p.y, a.x, a.y, bb.x, bb.y) <= 10 : false;
    });
    if (hitBond) {
      if (!selected.includes(hitBond.a) || !selected.includes(hitBond.b)) {
        setSelected(getConnectedAtomIds(hitBond.a));
      }
      setContextMenu({ x: mx, y: my, canvasPt: p, bondId: hitBond.id });
      return;
    }
    const hitNote = drawing.notes.find((n) => {
      if (isBoxLikeKind(n.kind)) {
        const def = getNoteDefaultBox(n.kind);
        const hw = (n.width ?? def.w) / 2;
        const hh = (n.height ?? def.h) / 2;
        return Math.abs(p.x - n.x) <= hw + 8 && Math.abs(p.y - n.y) <= hh + 8;
      }
      if (['arrow', 'equilibrium', 'retro', 'hv_arrow', 'nonrad_arrow', 'dashed_arrow', 'energy_level'].includes(n.kind)) {
        const half = (n.length ?? (n.kind === 'energy_level' ? 76 : 92)) / 2;
        const rad = ((n.angle ?? 0) * Math.PI) / 180;
        const dx = Math.cos(rad) * half, dy = Math.sin(rad) * half;
        return distToSeg(p.x, p.y, n.x - dx, n.y - dy, n.x + dx, n.y + dy) <= 14;
      }
      if (n.kind === 'text' || n.kind === 'latex') {
        const fs = n.fontSize ?? (n.kind === 'latex' ? 18 : 16);
        const lines = (n.text ?? '').split('\n');
        const estW = Math.max(24, Math.max(1, ...lines.map((l) => l.length)) * fs * 0.62);
        const topY = n.y - fs;
        const botY = n.y + (lines.length - 1) * fs * 1.35 + fs * 0.4;
        const leftX = n.textAlign === 'middle' ? n.x - estW / 2 : n.textAlign === 'end' ? n.x - estW : n.x;
        return p.x >= leftX - 8 && p.x <= leftX + estW + 8 && p.y >= topY - 8 && p.y <= botY + 8;
      }
      return Math.hypot(n.x - p.x, n.y - p.y) <= 28;
    });
    if (hitNote) {
      if (!selected.includes(hitNote.id)) setSelected([hitNote.id]);
      setContextMenu({ x: mx, y: my, canvasPt: p, noteId: hitNote.id });
      return;
    }
    if (selected.length > 0) {
      const selAtoms = drawing.atoms.filter((a) => selected.includes(a.id));
      const selNotes = drawing.notes.filter((n) => selected.includes(n.id));
      if (selAtoms.length > 0 || selNotes.length > 0) {
        const xs = [...selAtoms.map((a) => a.x), ...selNotes.map((n) => n.x)];
        const ys = [...selAtoms.map((a) => a.y), ...selNotes.map((n) => n.y)];
        const minX = Math.min(...xs) - 24, maxX = Math.max(...xs) + 24;
        const minY = Math.min(...ys) - 24, maxY = Math.max(...ys) + 24;
        if (p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY) {
          setContextMenu({ x: mx, y: my, canvasPt: p, isSelection: true });
          return;
        }
      }
    }
    setContextMenu({ x: mx, y: my, canvasPt: p });
  };
  const placeCatalyticCycleAt = (p: { x: number; y: number }) => {
    if (cycleConfig.customId) {
      const cp = customCyclePresets.find((c) => c.id === cycleConfig.customId);
      if (cp) {
        const atomIdMap = new Map<string, string>();
        const newAtoms: Atom[] = cp.atoms.map((a) => {
          const nid = id();
          atomIdMap.set(a.id, nid);
          return { ...a, id: nid, x: a.x + p.x, y: a.y + p.y };
        });
        const newBonds: Bond[] = cp.bonds
          .filter((b) => atomIdMap.has(b.a) && atomIdMap.has(b.b))
          .map((b) => ({ ...b, id: id(), a: atomIdMap.get(b.a)!, b: atomIdMap.get(b.b)! }));
        const newNotes: Note[] = cp.notes.map((n) => ({ ...n, id: id(), x: n.x + p.x, y: n.y + p.y }));
        commit({
          ...drawing,
          atoms: [...drawing.atoms, ...newAtoms],
          bonds: [...drawing.bonds, ...newBonds],
          notes: [...drawing.notes, ...newNotes],
        });
        setSelected([...newAtoms.map((a) => a.id), ...newNotes.map((n) => n.id)]);
        setCycleCursor(null);
        setTool('select');
        setNotice(L(`Preset de ciclo "${cp.name}" colocado`, `Cycle preset "${cp.name}" placed`));
        return;
      }
    }
    const { atoms: newAtoms, bonds: newBonds, notes: newNotes } = buildCatalyticCycleNotes(p.x, p.y, cycleConfig);
    commit({
      ...drawing,
      atoms: [...drawing.atoms, ...newAtoms],
      bonds: [...drawing.bonds, ...newBonds],
      notes: [...drawing.notes, ...newNotes],
    });
    setSelected([...newAtoms.map((a) => a.id), ...newNotes.map((n) => n.id)]);
    setCycleCursor(null);
    setTool('select');
    setNotice(
      cycleConfig.preset === 'suzuki'
        ? L('Ciclo circular de Suzuki–Miyaura colocado', 'Suzuki–Miyaura catalytic cycle placed')
        : cycleConfig.preset === 'heck'
          ? L('Ciclo circular de Mizoroki–Heck colocado', 'Mizoroki–Heck catalytic cycle placed')
          : L(`Ciclo circular de ${cycleConfig.steps} etapas colocado`, `${cycleConfig.steps}-step circular cycle placed`),
    );
  };
  const activateCatalyticCycle = (steps: 3 | 4 | 5 | 6, preset?: 'suzuki' | 'heck') => {
    setCycleConfig((prev) => ({
      ...prev,
      steps,
      preset,
      customId: undefined,
      radius: preset === 'heck' ? Math.max(270, prev.radius) : preset === 'suzuki' ? Math.max(210, prev.radius) : prev.radius,
    }));
    setTool('catalytic_cycle');
    setNotice(L('Mueve el ratón donde quieras colocar el ciclo y haz 1 clic (R para girar)', 'Move the cursor where you want to place the cycle and click once (R to rotate)'));
  };
  const activateCustomCyclePreset = (customId: string) => {
    setCycleConfig((prev) => ({ ...prev, preset: undefined, customId }));
    setTool('catalytic_cycle');
    setNotice(L('Haz clic en el lienzo para colocar tu preset de ciclo', 'Click on the canvas to place your cycle preset'));
  };
  const insertJablonskiDiagram = () => {
    const baseX = drawing.atoms.length ? Math.max(...drawing.atoms.map((a) => a.x)) + 170 : 420;
    const baseY = 330;
    const jablonskiNotes: Note[] = [
      { id: id(), x: baseX, y: baseY, kind: 'energy_level', text: 'S₀', length: 90, color: '#1e293b' },
      { id: id(), x: baseX, y: baseY - 120, kind: 'energy_level', text: 'S₁', length: 90, color: '#2563eb' },
      { id: id(), x: baseX + 135, y: baseY - 82, kind: 'energy_level', text: 'T₁', length: 84, color: '#dc2626' },
      { id: id(), x: baseX - 18, y: baseY - 60, kind: 'hv_arrow', topText: 'Abs (hν)', length: 112, angle: -90, color: '#2563eb' },
      { id: id(), x: baseX + 18, y: baseY - 60, kind: 'arrow', topText: 'Fluo', length: 112, angle: 90, color: '#16a34a' },
      { id: id(), x: baseX + 68, y: baseY - 102, kind: 'nonrad_arrow', topText: 'ISC', length: 76, angle: 26, color: '#ea580c' },
      { id: id(), x: baseX + 135, y: baseY - 41, kind: 'dashed_arrow', topText: 'Phos', length: 76, angle: 90, color: '#dc2626' },
    ];
    commit({ ...drawing, notes: [...drawing.notes, ...jablonskiNotes] });
    setSelected(jablonskiNotes.map((n) => n.id));
    setNotice('Diagrama de Jablonski insertado (doble clic en cualquier flecha/nivel para editar)');
  };
  const removeSelection = () => { if (selected.length) { commit({ ...drawing, atoms: drawing.atoms.filter((a) => !selected.includes(a.id)), bonds: drawing.bonds.filter((b) => !selected.includes(b.id) && !selected.includes(b.a) && !selected.includes(b.b)), notes: drawing.notes.filter((n) => !selected.includes(n.id)) }); setSelected([]); } };
  const clean = () => {
    if (!drawing.atoms.length) return;
    const selectedSet = new Set(selected);
    let workAtoms = drawing.atoms;
    let workBonds = drawing.bonds;
    if (selectedSet.size) {
      const included = new Set<string>();
      const queue = drawing.atoms.filter((atom) => selectedSet.has(atom.id)).map((atom) => atom.id);
      while (queue.length) {
        const atomId = queue.shift()!; if (included.has(atomId)) continue;
        included.add(atomId);
        drawing.bonds.forEach((bond) => {
          if (bond.a === atomId && !included.has(bond.b)) queue.push(bond.b);
          if (bond.b === atomId && !included.has(bond.a)) queue.push(bond.a);
        });
      }
      workAtoms = drawing.atoms.filter((atom) => included.has(atom.id));
      workBonds = drawing.bonds.filter((bond) => included.has(bond.a) && included.has(bond.b));
    }
    const adjacency = new Map(workAtoms.map((atom) => [atom.id, [] as string[]]));
    workBonds.forEach((bond) => {
      adjacency.get(bond.a)?.push(bond.b);
      adjacency.get(bond.b)?.push(bond.a);
    });
    const components: Array<{ atoms: Atom[]; originals: Map<string, { x: number; y: number }> }> = [];
    const visited = new Set<string>();
    workAtoms.forEach((atom) => {
      if (visited.has(atom.id)) return;
      const component: Atom[] = [], queue = [atom.id];
      while (queue.length) {
        const atomId = queue.pop()!;
        if (visited.has(atomId)) continue;
        visited.add(atomId);
        const member = workAtoms.find((candidate) => candidate.id === atomId);
        if (member) component.push(member);
        adjacency.get(atomId)?.forEach((neighbor) => { if (!visited.has(neighbor)) queue.push(neighbor); });
      }
      components.push({ atoms: component, originals: new Map(component.map((member) => [member.id, { x: member.x, y: member.y }])) });
    });
    try {
      const remapped = new Map<string, { x: number; y: number }>();
      const remappedStereo = new Map<string, { a: string; b: string; kind: string }>();
      const cUp = readMember(OCL.Molecule, 'cBondTypeUp');
      const cDown = readMember(OCL.Molecule, 'cBondTypeDown');
      const cCross = readMember(OCL.Molecule, 'cBondTypeCross');
      components.forEach(({ atoms: component, originals }) => {
        const componentIds = new Set(component.map((atom) => atom.id));
        const componentBonds = workBonds.filter((bond) => componentIds.has(bond.a) && componentIds.has(bond.b));
        const molecule = OCL.Molecule.fromMolfile(molfileOf({ atoms: component, bonds: componentBonds, notes: [] }, true));
        readCall(molecule, 'inventCoordinates', [{ keepHydrogens: true, seed: 1 }]);
        readCall(molecule, 'ensureHelperArrays', [7]);
        const count = readCall(molecule, 'getAllAtoms');
        if (typeof count !== 'number' || count !== component.length) throw new Error('OpenChemLib no pudo recalcular los átomos.');
        // Map coordinates back using V2000 atomMapNo so OCL atom reordering (e.g. explicit H) never swaps atoms
        const cleanById = new Map<string, { id: string; x: number; y: number }>();
        const oclIdxToId = new Map<number, string>();
        for (let i = 0; i < count; i += 1) {
          const x = readCall(molecule, 'getAtomX', [i]), y = readCall(molecule, 'getAtomY', [i]);
          const mapNo = readCall(molecule, 'getAtomMapNo', [i]);
          if (typeof x !== 'number' || typeof y !== 'number') throw new Error('Coordenadas 2D no disponibles.');
          const origAtom = (typeof mapNo === 'number' && mapNo >= 1 && mapNo <= component.length) ? component[mapNo - 1] : component[i];
          cleanById.set(origAtom.id, { id: origAtom.id, x, y });
          oclIdxToId.set(i, origAtom.id);
        }
        // Sync recomputed 2D stereo wedges/hashes & bond direction with the newly invented 2D coordinates
        const bCount = readCall(molecule, 'getAllBonds');
        if (typeof bCount === 'number') {
          const bondByPair = new Map<string, Bond>();
          componentBonds.forEach((b) => bondByPair.set([b.a, b.b].sort().join(':'), b));
          for (let i = 0; i < bCount; i += 1) {
            const aIdx = readCall(molecule, 'getBondAtom', [0, i]);
            const bIdx = readCall(molecule, 'getBondAtom', [1, i]);
            if (typeof aIdx !== 'number' || typeof bIdx !== 'number') continue;
            const idA = oclIdxToId.get(aIdx), idB = oclIdxToId.get(bIdx);
            if (!idA || !idB) continue;
            const origBond = bondByPair.get([idA, idB].sort().join(':'));
            if (!origBond) continue;
            if (origBond.kind === 'dative' || origBond.kind === 'hbond') continue;
            const bType = readCall(molecule, 'getBondType', [i]);
            if (bType === cUp) remappedStereo.set(origBond.id, { a: idA, b: idB, kind: 'wedge' });
            else if (bType === cDown) remappedStereo.set(origBond.id, { a: idA, b: idB, kind: 'hash' });
            else if (bType === cCross) remappedStereo.set(origBond.id, { a: idA, b: idB, kind: 'wavy' });
            else if (origBond.kind === 'wedge' || origBond.kind === 'hash' || origBond.kind === 'wavy') {
              remappedStereo.set(origBond.id, { a: idA, b: idB, kind: 'single' });
            }
          }
        }
        const aligned = alignCleaned2DCoordinates(
          component.map((atom) => atom.id),
          originals,
          cleanById,
          componentBonds,
          activeBondLen,
        );
        aligned.forEach((pos, atomId) => remapped.set(atomId, pos));
      });

      const nextAtoms = drawing.atoms.map((atom) => remapped.has(atom.id) ? { ...atom, ...remapped.get(atom.id)! } : atom);
      const nextBonds = drawing.bonds.map((bond) => remappedStereo.has(bond.id) ? { ...bond, ...remappedStereo.get(bond.id)! } : bond);
      commit(kekulizeAromatic({ ...drawing, atoms: nextAtoms, bonds: nextBonds }));
      setNotice(selectedSet.size ? 'Fragmento optimizado con OpenChemLib' : 'Estructura optimizada con OpenChemLib');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'OpenChemLib no pudo optimizar la estructura.');
    }
  };
  const importFromName = async () => {
    const raw = dialogText.trim(); if (!raw) return;
    const spanishAliases: Record<string, string> = {
      nifedipina: 'nifedipine', cafeina: 'caffeine', 'cafeína': 'caffeine', aspirina: 'aspirin',
      benceno: 'benzene', tolueno: 'toluene', fenol: 'phenol', anilina: 'aniline', anisol: 'anisole',
      etanol: 'ethanol', metanol: 'methanol', acetona: 'acetone', cloroformo: 'chloroform',
      estilbeno: 'stilbene', flavona: 'flavone', fluoresceina: 'fluorescein', 'fluoresceína': 'fluorescein',
      ibuprofeno: 'ibuprofen', paracetamol: 'acetaminophen', naftaleno: 'naphthalene', piridina: 'pyridine',
      'acido benzoico': 'benzoic acid', 'ácido benzoico': 'benzoic acid',
      'acido acetico': 'acetic acid', 'ácido acético': 'acetic acid',
      'acido acetilsalicilico': 'aspirin', 'ácido acetilsalicílico': 'aspirin',
      'acido niflumico': 'niflumic acid', 'ácido niflúmico': 'niflumic acid',
      rufinamida: 'rufinamide', nilutamida: 'nilutamide',
    };
    const directSmiles: Record<string, string> = {
      dmf: 'CN(C)C=O', dmso: 'CS(=O)C', thf: 'C1CCOC1', dcm: 'ClCCl', mecn: 'CC#N', etoac: 'CCOC(=O)C',
    };
    const key = raw.toLowerCase();
    const query = spanishAliases[key] ?? raw;
    try {
      let smiles: string | undefined = directSmiles[key];
      let source = 'diccionario local';
      if (!smiles) {
        if (offlineMode) throw new Error(L('Aviso: modo avión (privado) activo. Desactívalo para buscar compuestos online o usa SMILES / archivos locales.', 'Warning: airplane (private) mode is active. Disable it to search online, or use SMILES / local files.'));
        setNotice(`Buscando "${query}" en PubChem…`);
        const response = await fetch(`https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encodeURIComponent(query)}/property/IsomericSMILES,CanonicalSMILES/JSON`);
        if (response.ok) {
          const data = await response.json() as {
            PropertyTable?: { Properties?: Array<{ SMILES?: string; ConnectivitySMILES?: string; IsomericSMILES?: string; CanonicalSMILES?: string }> };
          };
          const prop = data.PropertyTable?.Properties?.[0];
          smiles = prop?.SMILES ?? prop?.IsomericSMILES ?? prop?.CanonicalSMILES ?? prop?.ConnectivitySMILES;
          if (smiles) source = 'PubChem';
        }
      }
      if (!smiles) {
        setNotice(`Probando OPSIN (IUPAC) para "${query}"…`);
        try {
          const opsinResp = await fetch(`https://opsin.ch.cam.ac.uk/opsin/${encodeURIComponent(query)}.json`);
          if (opsinResp.ok) {
            const opsinData = await opsinResp.json() as { smiles?: string };
            if (opsinData.smiles) { smiles = opsinData.smiles; source = 'OPSIN'; }
          }
        } catch { /* fallback below */ }
      }
      if (!smiles) {
        setNotice(`Probando NCI Cactus para "${query}"…`);
        try {
          const cactusResp = await fetch(`https://cactus.nci.nih.gov/chemical/structure/${encodeURIComponent(query)}/smiles`);
          if (cactusResp.ok) {
            const txt = (await cactusResp.text()).trim().split(/\r?\n/)[0]?.trim();
            if (txt && !txt.startsWith('<')) { smiles = txt; source = 'NCI Cactus'; }
          }
        } catch { /* handled below */ }
      }
      if (!smiles) throw new Error(`No se encontró estructura para "${raw}" en PubChem, OPSIN ni Cactus.`);
      const mol = OCL.Molecule.fromSmiles(smiles);
      readCall(mol, 'inventCoordinates', [{ keepHydrogens: false, seed: 1 }]);
      const imported = kekulizeAromatic(drawingFromMolecule(mol));
      pushHistory(drawing); setDrawing(imported); setSelected([]); setDialog(null);
      setNotice(`Importada desde ${source}: ${raw}`);
    } catch (error) { setNotice(error instanceof Error ? error.message : 'No se pudo importar el compuesto.'); }
  };
  const parseSmiles = () => {
    try {
      const imported = drawingFromMolecule(OCL.Molecule.fromSmiles(dialogText.trim()));
      pushHistory(drawing); setDrawing(imported); setSelected([]); setDialog(null); setNotice(`Se importaron ${imported.atoms.length} átomos.`);
    } catch (error) { setNotice(error instanceof Error ? `SMILES no válido: ${error.message}` : 'No se pudo leer la estructura SMILES.'); }
  };
  const getExportDrawing = (): Drawing => {
    if (exportScope !== 'selection' || !selected.length) return drawing;
    const selSet = new Set(selected);
    const atoms = drawing.atoms.filter((a) => selSet.has(a.id));
    const atomIds = new Set(atoms.map((a) => a.id));
    const bonds = drawing.bonds.filter((b) => selSet.has(b.id) || (atomIds.has(b.a) && atomIds.has(b.b)));
    const notes = drawing.notes.filter((n) => selSet.has(n.id));
    if (!atoms.length && !bonds.length && !notes.length) return drawing;
    return { atoms, bonds, notes };
  };
  const exportSmiles = () => {
    try {
      const target = getExportDrawing();
      const molecule = (target === drawing ? engineMolecule : null) ?? OCL.Molecule.fromMolfile(molfileOf(target));
      const smiles = readCall(molecule, 'toSmiles');
      if (typeof smiles !== 'string') throw new Error('SMILES no disponible');
      download('molecula.smi', `${smiles}\n`, 'chemical/x-daylight-smiles');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'No se pudo generar SMILES para esta estructura.'); }
  };
  const exportMol = (sdf = false) => {
    try {
      const target = getExportDrawing();
      const molecule = (target === drawing ? engineMolecule : null) ?? OCL.Molecule.fromMolfile(molfileOf(target));
      const molfile = readCall(molecule, 'toMolfile');
      if (typeof molfile !== 'string') throw new Error('MOL no disponible');
      download(sdf ? 'molecula.sdf' : 'molecula.mol', molfile + (sdf ? '$$$$\n' : ''), 'chemical/x-mdl-molfile');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'No se pudo exportar la molécula.'); }
  };
  const fitDrawingToView = useCallback((target: Drawing) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || (!target.atoms.length && !target.notes.length)) {
      setPan({ x: 0, y: 0 });
      setZoom(100);
      return;
    }
    const xs = [...target.atoms.map((a) => a.x), ...target.notes.map((n) => n.x)];
    const ys = [...target.atoms.map((a) => a.y), ...target.notes.map((n) => n.y)];
    const minX = Math.min(...xs) - 60, maxX = Math.max(...xs) + 60;
    const minY = Math.min(...ys) - 60, maxY = Math.max(...ys) + 60;
    const bw = Math.max(120, maxX - minX), bh = Math.max(120, maxY - minY);
    const nextZoom = Math.max(50, Math.min(160, Math.round(Math.min(rect.width / bw, rect.height / bh) * 85)));
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    setZoom(nextZoom);
    setPan({
      x: Math.round(rect.width / 2 - cx * (nextZoom / 100)),
      y: Math.round(rect.height / 2 - cy * (nextZoom / 100)),
    });
  }, []);

  const appendOrReplaceDrawing = useCallback((rawImported: Drawing, mode: 'append' | 'replace') => {
    // Normalize imported bond lengths to match the active document style
    let imported = rawImported;
    if (rawImported.bonds.length > 0 && rawImported.atoms.length > 1) {
      const aMap = new Map(rawImported.atoms.map((a) => [a.id, a]));
      const lens = rawImported.bonds
        .map((b) => {
          const a = aMap.get(b.a), c = aMap.get(b.b);
          return a && c ? Math.hypot(c.x - a.x, c.y - a.y) : 0;
        })
        .filter((l) => l > 1e-2)
        .sort((x, y) => x - y);
      if (lens.length > 0) {
        const med = lens[Math.floor(lens.length / 2)];
        const factor = activeBondLen / med;
        if (Math.abs(factor - 1) > 0.02) {
          const cx = rawImported.atoms.reduce((s, a) => s + a.x, 0) / rawImported.atoms.length;
          const cy = rawImported.atoms.reduce((s, a) => s + a.y, 0) / rawImported.atoms.length;
          imported = {
            ...rawImported,
            atoms: rawImported.atoms.map((a) => ({
              ...a,
              x: cx + (a.x - cx) * factor,
              y: cy + (a.y - cy) * factor,
            })),
            notes: rawImported.notes.map((n) => ({
              ...n,
              x: cx + (n.x - cx) * factor,
              y: cy + (n.y - cy) * factor,
            })),
          };
        }
      }
    }
    if (mode === 'replace' || (!drawing.atoms.length && !drawing.notes.length)) {
      commit(imported);
      setSelected(imported.atoms.map((a) => a.id));
      fitDrawingToView(imported);
      return;
    }
    const existingMaxX = Math.max(
      ...drawing.atoms.map((a) => a.x),
      ...drawing.notes.map((n) => n.x + (n.length ?? 40) / 2),
      260,
    );
    const existingCenterY = drawing.atoms.length
      ? drawing.atoms.reduce((s, a) => s + a.y, 0) / drawing.atoms.length
      : 270;
    const impMinX = imported.atoms.length ? Math.min(...imported.atoms.map((a) => a.x)) : 0;
    const impCenterY = imported.atoms.length
      ? imported.atoms.reduce((s, a) => s + a.y, 0) / imported.atoms.length
      : 270;
    const dx = existingMaxX + 95 - impMinX;
    const dy = existingCenterY - impCenterY;
    const shiftedAtoms = imported.atoms.map((a) => ({ ...a, x: a.x + dx, y: a.y + dy }));
    const shiftedNotes = imported.notes.map((n) => ({ ...n, x: n.x + dx, y: n.y + dy }));
    commit({
      atoms: [...drawing.atoms, ...shiftedAtoms],
      bonds: [...drawing.bonds, ...imported.bonds],
      notes: [...drawing.notes, ...shiftedNotes],
    });
    setSelected([...shiftedAtoms.map((a) => a.id), ...shiftedNotes.map((n) => n.id)]);
  }, [commit, drawing, fitDrawingToView, activeBondLen]);

  const handleSmartImportQuery = async (rawInput: string, mode: 'append' | 'replace') => {
    const raw = rawInput.trim();
    if (!raw) return;
    const peptide = parsePeptideSequence(raw);
    if (peptide) {
      const layout = buildPeptideDrawing(peptide.codes3, activeBondLen, id);
      appendOrReplaceDrawing({ atoms: layout.atoms, bonds: layout.bonds, notes: [] }, mode);
      setNotice(L(`Péptido importado: ${peptide.label}`, `Imported peptide: ${peptide.label}`));
      return;
    }
    const kind = detectImportKind(raw);
    const spanishAliases: Record<string, string> = {
      nifedipina: 'nifedipine', cafeina: 'caffeine', 'cafeína': 'caffeine', aspirina: 'aspirin',
      benceno: 'benzene', tolueno: 'toluene', fenol: 'phenol', anilina: 'aniline', anisol: 'anisole',
      etanol: 'ethanol', metanol: 'methanol', acetona: 'acetone', cloroformo: 'chloroform',
      estilbeno: 'stilbene', flavona: 'flavone', fluoresceina: 'fluorescein', 'fluoresceína': 'fluorescein',
      cumarina: 'coumarin', pireno: 'pyrene', antraceno: 'anthracene', rodamina: 'rhodamine',
      ibuprofeno: 'ibuprofen', paracetamol: 'acetaminophen', naftaleno: 'naphthalene', piridina: 'pyridine',
      'acido benzoico': 'benzoic acid', 'ácido benzoico': 'benzoic acid',
      'acido acetico': 'acetic acid', 'ácido acético': 'acetic acid',
      'acido acetilsalicilico': 'aspirin', 'ácido acetilsalicílico': 'aspirin',
      'acido niflumico': 'niflumic acid', 'ácido niflúmico': 'niflumic acid',
      rufinamida: 'rufinamide', nilutamida: 'nilutamide',
    };
    const directSmiles: Record<string, string> = {
      dmf: 'CN(C)C=O', dmso: 'CS(=O)C', thf: 'C1CCOC1', dcm: 'ClCCl', mecn: 'CC#N', etoac: 'CCOC(=O)C',
      bodipy: 'F[B-]1(F)n2cccc2c(c3ccc[n+]13)',
    };
    try {
      if (kind === 'mol') {
        const imported = kekulizeAromatic(drawingFromMolecule(OCL.Molecule.fromMolfile(raw)));
        appendOrReplaceDrawing(imported, mode);
        setQuickImportOpen(false);
        setNotice(`MOL importado (${imported.atoms.length} átomos)`);
        return;
      }
      if (kind === 'smiles') {
        const mol = OCL.Molecule.fromSmiles(raw);
        readCall(mol, 'inventCoordinates', [{ keepHydrogens: false, seed: 1 }]);
        const imported = kekulizeAromatic(drawingFromMolecule(mol));
        appendOrReplaceDrawing(imported, mode);
        setQuickImportOpen(false);
        setNotice(`SMILES importado (${imported.atoms.length} átomos)`);
        return;
      }
      let smiles: string | undefined;
      let source = 'PubChem';
      const key = raw.toLowerCase();
      if (directSmiles[key]) {
        smiles = directSmiles[key];
        source = 'diccionario local';
      } else if (offlineMode) {
        const msg = L(
          'Aviso: el modo avión (privado) está activo. No se pueden consultar bases de datos externas (PubChem / OPSIN / Cactus). Desactívalo arriba o introduce un SMILES, bloque MOL o archivo local.',
          'Warning: airplane (private) mode is active. External databases (PubChem / OPSIN / Cactus) cannot be queried. Disable it in the top bar or use a SMILES, MOL block, or local file.',
        );
        setNotice(msg);
        return msg;
      } else if (kind === 'cid') {
        const cid = raw.replace(/[^0-9]/g, '');
        setNotice(`Buscando CID ${cid} en PubChem…`);
        const resp = await fetch(`https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/${cid}/property/IsomericSMILES,CanonicalSMILES/JSON`);
        if (resp.ok) {
          const data = await resp.json() as { PropertyTable?: { Properties?: Array<{ SMILES?: string; IsomericSMILES?: string; CanonicalSMILES?: string }> } };
          const p = data.PropertyTable?.Properties?.[0];
          smiles = p?.IsomericSMILES ?? p?.CanonicalSMILES ?? p?.SMILES;
        }
      } else if (kind === 'inchikey') {
        setNotice(`Buscando InChIKey en PubChem…`);
        const resp = await fetch(`https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/inchikey/${encodeURIComponent(raw)}/property/IsomericSMILES,CanonicalSMILES/JSON`);
        if (resp.ok) {
          const data = await resp.json() as { PropertyTable?: { Properties?: Array<{ SMILES?: string; IsomericSMILES?: string; CanonicalSMILES?: string }> } };
          const p = data.PropertyTable?.Properties?.[0];
          smiles = p?.IsomericSMILES ?? p?.CanonicalSMILES ?? p?.SMILES;
        }
      } else if (kind === 'inchi') {
        setNotice(`Resolviendo InChI en NCI Cactus / PubChem…`);
        try {
          const cactus = await fetch(`https://cactus.nci.nih.gov/chemical/structure/${encodeURIComponent(raw)}/smiles`);
          if (cactus.ok) {
            const txt = (await cactus.text()).trim().split(/\r?\n/)[0]?.trim();
            if (txt && !txt.startsWith('<')) { smiles = txt; source = 'NCI Cactus'; }
          }
        } catch { /* fallback */ }
        if (!smiles) {
          const resp = await fetch('https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/inchi/property/IsomericSMILES,CanonicalSMILES/JSON', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: `inchi=${encodeURIComponent(raw)}`,
          });
          if (resp.ok) {
            const data = await resp.json() as { PropertyTable?: { Properties?: Array<{ SMILES?: string; IsomericSMILES?: string; CanonicalSMILES?: string }> } };
            const p = data.PropertyTable?.Properties?.[0];
            smiles = p?.IsomericSMILES ?? p?.CanonicalSMILES ?? p?.SMILES;
          }
        }
      } else {
        const query = spanishAliases[key] ?? raw;
        setNotice(`Buscando "${query}" en PubChem…`);
        const response = await fetch(`https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encodeURIComponent(query)}/property/IsomericSMILES,CanonicalSMILES/JSON`);
        if (response.ok) {
          const data = await response.json() as { PropertyTable?: { Properties?: Array<{ SMILES?: string; ConnectivitySMILES?: string; IsomericSMILES?: string; CanonicalSMILES?: string }> } };
          const prop = data.PropertyTable?.Properties?.[0];
          smiles = prop?.IsomericSMILES ?? prop?.CanonicalSMILES ?? prop?.SMILES ?? prop?.ConnectivitySMILES;
        }
        if (!smiles) {
          setNotice(`Probando OPSIN (IUPAC) para "${query}"…`);
          try {
            const opsinResp = await fetch(`https://opsin.ch.cam.ac.uk/opsin/${encodeURIComponent(query)}.json`);
            if (opsinResp.ok) {
              const opsinData = await opsinResp.json() as { smiles?: string };
              if (opsinData.smiles) { smiles = opsinData.smiles; source = 'OPSIN'; }
            }
          } catch { /* fallback */ }
        }
        if (!smiles) {
          setNotice(`Probando NCI Cactus para "${query}"…`);
          try {
            const cactusResp = await fetch(`https://cactus.nci.nih.gov/chemical/structure/${encodeURIComponent(query)}/smiles`);
            if (cactusResp.ok) {
              const txt = (await cactusResp.text()).trim().split(/\r?\n/)[0]?.trim();
              if (txt && !txt.startsWith('<')) { smiles = txt; source = 'NCI Cactus'; }
            }
          } catch { /* handled below */ }
        }
      }
      if (!smiles) throw new Error(`No se encontró estructura para "${raw}".`);
      const mol = OCL.Molecule.fromSmiles(smiles);
      readCall(mol, 'inventCoordinates', [{ keepHydrogens: false, seed: 1 }]);
      const imported = kekulizeAromatic(drawingFromMolecule(mol));
      appendOrReplaceDrawing(imported, mode);
      setQuickImportOpen(false);
      setNotice(`Importada desde ${source}: ${raw}`);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'No se pudo importar el compuesto.';
      setNotice(msg);
      return msg;
    }
  };

  const generate3DConformer = async (busyLabel = 'Generando geometría 3D (MMFF94)…'): Promise<{ atoms: Atom3D[]; xyzText: string; mol3dText?: string; totalCharge: number } | null> => {
    const selAtomIds = new Set(drawing.atoms.filter((a) => selected.includes(a.id)).map((a) => a.id));
    const targetDrawing: Drawing = selAtomIds.size > 0
      ? {
          atoms: drawing.atoms.filter((a) => selAtomIds.has(a.id)),
          bonds: drawing.bonds.filter((b) => selAtomIds.has(b.a) && selAtomIds.has(b.b)),
          notes: [],
        }
      : drawing;
    if (!targetDrawing.atoms.length) throw new Error(L('Dibuja o importa una estructura primero.', 'Draw or import a structure first.'));
    const expanded = expandSuperatomsForEngine(targetDrawing);
    const genericLabels = Array.from(new Set(expanded.atoms.map((a) => a.element).filter((el) => !(el in ATOMIC_NUMBERS))));
    if (genericLabels.length > 0) {
      throw new Error(
        L(
          `Selecciona una molécula concreta o sustituye los grupos genéricos (${genericLabels.join(', ')}) por átomos reales para generar geometría 3D / Gaussian / ORCA.`,
          `Select a concrete molecule or replace generic placeholders (${genericLabels.join(', ')}) with real atoms to generate 3D / Gaussian / ORCA geometry.`,
        ),
      );
    }
    if (conformerWorkerRef.current) {
      conformerWorkerRef.current.terminate();
      conformerWorkerRef.current = null;
    }
    const molfile = molfileOf(expanded);
    const totalCharge = targetDrawing.atoms.reduce((sum, a) => sum + (a.charge ?? 0), 0);
    setCalcBusy({ label: selAtomIds.size > 0 ? `${busyLabel} (selección)` : busyLabel });
    return new Promise((resolve, reject) => {
      let worker: Worker;
      try {
        worker = new Worker(new URL('./workers/conformerWorker.ts', import.meta.url), { type: 'module' });
      } catch (err) {
        setCalcBusy(null);
        reject(err instanceof Error ? err : new Error('No se pudo iniciar el hilo de cálculo 3D.'));
        return;
      }
      conformerWorkerRef.current = worker;
      worker.onmessage = (event: MessageEvent<{ ok: true; atoms: Atom3D[]; xyzText: string; totalCharge: number } | { ok: false; error: string }>) => {
        if (conformerWorkerRef.current === worker) conformerWorkerRef.current = null;
        worker.terminate();
        setCalcBusy(null);
        if (event.data.ok) resolve({ atoms: event.data.atoms, xyzText: event.data.xyzText, totalCharge: event.data.totalCharge });
        else reject(new Error(event.data.error));
      };
      worker.onerror = (err) => {
        if (conformerWorkerRef.current === worker) conformerWorkerRef.current = null;
        worker.terminate();
        setCalcBusy(null);
        reject(new Error(err.message || 'Error en el cálculo 3D.'));
      };
      worker.postMessage({ molfile, totalCharge });
    });
  };
  const exportXyz = async () => {
    try {
      const conf = await generate3DConformer('Generando conformero 3D (MMFF94)…');
      if (conf) { setViewer3D(conf); setNotice(''); }
    } catch (error) { setNotice(error instanceof Error ? error.message : 'No se pudo generar el conformero 3D.'); }
  };
  const openCompChemBuilder = async () => {
    try {
      const conf = await generate3DConformer('Calculando geometría 3D para input…');
      if (conf) { setCompChemData({ atoms: conf.atoms, totalCharge: conf.totalCharge }); setNotice(''); }
    } catch (error) { setNotice(error instanceof Error ? error.message : 'No se pudo preparar la geometría 3D.'); }
  };
  const openStoichiometryForArrow = (arrow: Note) => {
    const frags = classifyFragmentsByArrow(drawing, arrow);
    const atomSetMap = new Map(drawing.atoms.map((a) => [a.id, a]));
    let rIdx = 0;
    let pIdx = 0;
    const entries: StoichEntry[] = frags.map((f) => {
      const fAtoms = f.atomIds.map((aid) => atomSetMap.get(aid)).filter((a): a is Atom => Boolean(a));
      const idSet = new Set(f.atomIds);
      const fBonds = drawing.bonds.filter((b) => idSet.has(b.a) && idSet.has(b.b));
      const res = calcFormula(fAtoms, fBonds);
      const isReactant = f.defaultRole === 'reactant';
      const label = isReactant
        ? `${L('Reactivo', 'Reactant')} ${++rIdx}`
        : `${L('Producto', 'Product')} ${++pIdx}`;
      return {
        id: f.id,
        name: label,
        formula: res.formula || '—',
        mw: res.mass || 0,
        role: f.defaultRole,
        coeff: 1,
        equiv: 1.0,
      };
    });
    setStoichEntries(entries);
  };

  const openNmrSimulator = (nucleus: NmrNucleus = '1H') => {
    const hasChemSel = selectionDrawing.atoms.length > 0;
    const targetDrawing = hasChemSel ? selectionDrawing : chemDrawing;
    if (!targetDrawing.atoms.length) {
      setNotice(L('Dibuja o importa una estructura primero.', 'Draw or import a structure first.'));
      return;
    }
    const expanded = expandSuperatomsForEngine(targetDrawing);
    const molfile = molfileOf(expanded);
    const scopeLabel = hasChemSel ? L('Selección', 'Selection') : L('Documento', 'Document');
    setNmrData({ drawing: expanded, molfile, nucleus, scopeLabel });
    setNotice('');
  };
  const exportPdf = () => {
    try {
      const target = getExportDrawing();
      const pdfBytes = generateVectorPdf(target, documentStyle, cpkMode);
      download(`${activeTab.name.toLowerCase().replace(/\s+/g, '_')}.pdf`, new Uint8Array(pdfBytes), 'application/pdf');
      setNotice(target === drawing ? L('PDF vectorial exportado', 'Vector PDF exported') : L('PDF de la selección exportado', 'Selection PDF exported'));
    } catch (error) { setNotice(error instanceof Error ? error.message : 'No se pudo exportar PDF.'); }
  };
  const exportCdxmlFile = () => {
    try {
      const target = getExportDrawing();
      download(`${activeTab.name.toLowerCase().replace(/\s+/g, '_')}.cdxml`, exportCdxml(target, documentStyle), 'chemical/x-cdxml');
      setNotice(target === drawing ? L('Archivo CDXML exportado', 'CDXML file exported') : L('CDXML de la selección exportado', 'Selection CDXML exported'));
    } catch (error) { setNotice(error instanceof Error ? error.message : 'No se pudo exportar CDXML.'); }
  };
  const makeExportSvg = () => {
    const source = svgRef.current;
    if (!source) throw new Error(L('El lienzo no está disponible para exportar.', 'Canvas is not available for export.'));
    const target = getExportDrawing();
    const isSelOnly = target !== drawing;
    const xs: number[] = [...target.atoms.map((a) => a.x)];
    const ys: number[] = [...target.atoms.map((a) => a.y)];
    for (const n of target.notes) {
      if (n.kind === 'arc_arrow') {
        const R = n.radius ?? 115;
        const h = ((Math.max(12, Math.min(320, n.sweepDeg ?? 75)) / 2) * Math.PI) / 180;
        const fl = n.flip ? -1 : 1;
        const rad = ((n.angle ?? 0) * Math.PI) / 180;
        const c = Math.cos(rad), s = Math.sin(rad);
        for (const [px, py] of [[0, 0], [-R * Math.sin(h), R * (1 - Math.cos(h)) * fl], [R * Math.sin(h), R * (1 - Math.cos(h)) * fl]]) {
          xs.push(n.x + px * c - py * s);
          ys.push(n.y + px * s + py * c);
        }
      } else if (n.kind === 'text' || n.kind === 'latex') {
        const approxW = Math.max(48, (n.text?.length ?? 4) * ((n.fontSize ?? 14) * 0.58));
        const approxH = Math.max(24, ((n.text?.split('\n').length ?? 1)) * ((n.fontSize ?? 14) * 1.4));
        if (n.textAlign === 'start') { xs.push(n.x - 8, n.x + approxW); }
        else if (n.textAlign === 'end') { xs.push(n.x - approxW, n.x + 8); }
        else { xs.push(n.x - approxW / 2, n.x + approxW / 2); }
        ys.push(n.y - approxH * 0.6, n.y + approxH * 0.6);
      } else if (isBoxLikeKind(n.kind)) {
        const def = getNoteDefaultBox(n.kind);
        const hw = (n.width ?? def.w) / 2 + 16;
        const hh = (n.height ?? def.h) / 2 + 22;
        const rad = ((n.angle ?? 0) * Math.PI) / 180;
        const c = Math.abs(Math.cos(rad)), s = Math.abs(Math.sin(rad));
        const rx = hw * c + hh * s;
        const ry = hw * s + hh * c;
        xs.push(n.x - rx, n.x + rx);
        ys.push(n.y - ry, n.y + ry);
      } else {
        const span = Math.max(48, (n.length ?? n.width ?? n.size ?? 72) * 0.72);
        xs.push(n.x - span, n.x + span);
        ys.push(n.y - span, n.y + span);
      }
    }
    const pad = 32;
    const minX = xs.length ? Math.min(...xs) - pad : 0;
    const maxX = xs.length ? Math.max(...xs) + pad : 300;
    const minY = ys.length ? Math.min(...ys) - pad : 0;
    const maxY = ys.length ? Math.max(...ys) + pad : 200;
    const width = Math.max(60, Math.ceil(maxX - minX));
    const height = Math.max(60, Math.ceil(maxY - minY));
    const expScale = documentStyle.exportScale ?? 1;
    const widthPt = (width / PX_PER_PT) * expScale;
    const heightPt = (height / PX_PER_PT) * expScale;
    const clone = source.cloneNode(true) as SVGSVGElement;
    clone.removeAttribute('class');
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', `${widthPt.toFixed(2)}pt`);
    clone.setAttribute('height', `${heightPt.toFixed(2)}pt`);
    clone.setAttribute('viewBox', `${minX.toFixed(1)} ${minY.toFixed(1)} ${width} ${height}`);
    clone.style.width = `${widthPt.toFixed(2)}pt`;
    clone.style.height = `${heightPt.toFixed(2)}pt`;

    const styleProperties = [
      'color', 'fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray',
      'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'font-family', 'font-size',
      'font-weight', 'text-anchor', 'dominant-baseline', 'visibility', 'display', 'paint-order',
      'shape-rendering',
    ];
    const sourceElements = Array.from(source.querySelectorAll('*'));
    const cloneElements = Array.from(clone.querySelectorAll('*'));
    sourceElements.forEach((el, index) => {
      if (el.closest('svg') !== source) return;
      const computed = window.getComputedStyle(el);
      styleProperties.forEach((property) => {
        const value = computed.getPropertyValue(property);
        if (value) (cloneElements[index] as SVGElement).style.setProperty(property, value);
      });
    });

    // Reset pan/zoom root group transform so export uses exact molecule coordinates
    const mainGroup = clone.querySelector(':scope > g[transform]');
    if (mainGroup) mainGroup.removeAttribute('transform');

    clone.querySelectorAll('.atom-hit, .atom-focus, .ring-ghost, .bond-preview, .chain-preview, .selection-rot-handle, .tracing-underlay, .lasso-preview, .erase-preview, .align-guide, .selection-box').forEach((el) => el.remove());
    // Restore real colors/stroke-widths for any elements currently selected or hovered on the canvas
    // so export preview and exported files never bake in the theme selection highlight color.
    const normalizeColorToRgb = (c: string): string => {
      const probe = document.createElement('span');
      probe.style.color = c;
      document.body.appendChild(probe);
      const out = window.getComputedStyle(probe).color;
      document.body.removeChild(probe);
      return out;
    };
    const accentRgb = normalizeColorToRgb(accentColor);
    clone.querySelectorAll('[data-export-selected="1"]').forEach((el) => {
      const baseCol = el.getAttribute('data-export-color');
      const baseSw = el.getAttribute('data-export-sw');
      const svgEl = el as SVGElement;
      if (baseCol) {
        const nodes = [svgEl, ...Array.from(svgEl.querySelectorAll('*')) as SVGElement[]];
        nodes.forEach((node) => {
          (['stroke', 'fill', 'color'] as const).forEach((prop) => {
            const val = node.style.getPropertyValue(prop);
            if (val && val === accentRgb) {
              node.style.setProperty(prop, baseCol);
            }
          });
        });
      }
      if (baseSw) {
        const isShape = svgEl.classList.contains('note-mark');
        if (isShape) {
          svgEl.querySelectorAll('rect, ellipse, polygon, path').forEach((child) => {
            (child as SVGElement).style.setProperty('stroke-width', baseSw);
          });
        } else {
          svgEl.style.setProperty('stroke-width', baseSw);
          svgEl.querySelectorAll('*').forEach((child) => {
            const cEl = child as SVGElement;
            if (cEl.style.getPropertyValue('stroke-width') && cEl.getAttribute('stroke') !== 'transparent') {
              cEl.style.setProperty('stroke-width', baseSw);
            }
          });
        }
      }
    });
    if (isSelOnly) {
      const keepIds = new Set([
        ...target.atoms.map((a) => a.id),
        ...target.bonds.map((b) => b.id),
        ...target.notes.map((n) => n.id),
      ]);
      clone.querySelectorAll('[data-export-id]').forEach((el) => {
        const eid = el.getAttribute('data-export-id');
        if (eid && !keepIds.has(eid)) el.remove();
      });
    }
    clone.querySelectorAll('foreignObject').forEach((el) => el.remove());
    // Remove only top-level grid <defs> and background grid <rect>, preserving any inner SVG <defs> (e.g. LaTeX)
    clone.querySelectorAll(':scope > defs, :scope > rect').forEach((el) => el.remove());
    if (!documentStyle.transparent) {
      const background = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      background.setAttribute('x', minX.toFixed(1));
      background.setAttribute('y', minY.toFixed(1));
      background.setAttribute('width', String(width));
      background.setAttribute('height', String(height));
      background.setAttribute('fill', documentStyle.canvasBg || (documentStyle.darkCanvas ? '#20222c' : '#ffffff'));
      clone.insertBefore(background, clone.firstChild);
    }
    return { svg: clone, width, height, widthPt, heightPt };
  };
  useEffect(() => {
    if (!exportPreviewOpen) {
      setExportPreview(null);
      return;
    }
    let url: string | null = null;
    try {
      const target = getExportDrawing();
      const empty = target.atoms.length === 0 && target.notes.length === 0;
      const { svg, width, height } = makeExportSvg();
      const xml = new XMLSerializer().serializeToString(svg);
      url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
      setExportPreview({ url, width, height, empty });
    } catch {
      setExportPreview(null);
    }
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exportPreviewOpen, exportScope, documentStyle, selected, drawing, cpkMode, dark, cipEnabled]);
  const getPngExportMetrics = (width: number, height: number) => {
    const expScale = documentStyle.exportScale ?? 1;
    const dpi = documentStyle.pngResolution === 1 ? 96 : documentStyle.pngResolution;
    const scale = documentStyle.pngResolution === 1
      ? expScale
      : (dpi / (72 * PX_PER_PT)) * expScale;
    return {
      dpi,
      pxWidth: Math.max(1, Math.round(width * scale)),
      pxHeight: Math.max(1, Math.round(height * scale)),
    };
  };
  const rasterizeCanvas = async () => {
    const { svg, width, height } = makeExportSvg();
    const { pxWidth, pxHeight } = getPngExportMetrics(width, height);
    // Set explicit pixel dimensions on the temporary SVG clone so browsers rasterize at full DPI crispness
    svg.setAttribute('width', String(pxWidth));
    svg.setAttribute('height', String(pxHeight));
    svg.style.width = `${pxWidth}px`;
    svg.style.height = `${pxHeight}px`;
    const imageUrl = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml;charset=utf-8' }));
    try {
      const image = new Image();
      image.src = imageUrl;
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error('No se pudo rasterizar el lienzo SVG.'));
      });
      const canvas = document.createElement('canvas');
      canvas.width = pxWidth;
      canvas.height = pxHeight;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('No se pudo crear el lienzo PNG.');
      if (!documentStyle.transparent) {
        context.fillStyle = documentStyle.canvasBg || (documentStyle.darkCanvas ? '#20222c' : '#ffffff');
        context.fillRect(0, 0, canvas.width, canvas.height);
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return canvas;
    } finally {
      URL.revokeObjectURL(imageUrl);
    }
  };
  const canvasToPngBlob = async (canvas: HTMLCanvasElement, includeMeta = false) => {
    const raw = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('No se pudo crear el archivo PNG.')), 'image/png');
    });
    const dpi = documentStyle.pngResolution === 1 ? 96 : documentStyle.pngResolution;
    const withDpi = await injectPngDpi(raw, dpi);
    if (!includeMeta) return withDpi;
    const { byteLength } = serializeDrawingPayload(drawing);
    if (byteLength > RADICRAFT_META_WARN_BYTES) {
      setNotice(L(
        `Aviso: metadatos editables grandes (${Math.round(byteLength / 1024)} KB) incrustados en el PNG.`,
        `Note: large editable metadata (${Math.round(byteLength / 1024)} KB) embedded in PNG.`,
      ));
    }
    return injectPngDrawing(withDpi, drawing);
  };
  const safeTabSlug = () => activeTab.name.trim().toLowerCase().replace(/[^a-z0-9_\-]+/gi, '_') || 'radicraft';
  const exportSvg = () => {
    try {
      const { svg } = makeExportSvg();
      const raw = new XMLSerializer().serializeToString(svg);
      const out = embedMetadata ? injectSvgDrawing(raw, drawing) : raw;
      download(`${safeTabSlug()}.svg`, out, 'image/svg+xml');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'No se pudo exportar SVG.');
    }
  };
  const exportPng = async () => {
    try {
      const canvas = await rasterizeCanvas();
      download(`${safeTabSlug()}.png`, await canvasToPngBlob(canvas, embedMetadata), 'image/png');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'No se pudo exportar PNG.');
    }
  };
  const writeTextToClipboard = async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fallback below for non-HTTPS or browsers denying async clipboard write
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.top = '-9999px';
      textarea.style.left = '-9999px';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  };
  const copyCdxmlToClipboard = async () => {
    try {
      const target = getExportDrawing();
      const cdxml = exportCdxml(target, documentStyle);
      const ok = await writeTextToClipboard(cdxml);
      if (ok) {
        setNotice(
          target === drawing
            ? L('CDXML copiado al portapapeles (compatible con ChemDraw)', 'CDXML copied to clipboard (ChemDraw compatible)')
            : L('CDXML de la selección copiado al portapapeles', 'Selection CDXML copied to clipboard')
        );
      } else {
        setNotice(L('No se pudo copiar CDXML al portapapeles', 'Could not copy CDXML to clipboard'));
      }
    } catch {
      setNotice(L('No se pudo copiar CDXML al portapapeles', 'Could not copy CDXML to clipboard'));
    }
  };
  const copySvgToClipboard = async () => {
    try {
      const { svg } = makeExportSvg();
      const ok = await writeTextToClipboard(new XMLSerializer().serializeToString(svg));
      setNotice(ok ? L('SVG copiado al portapapeles', 'SVG copied to clipboard') : L('No se pudo copiar el SVG.', 'Could not copy SVG.'));
    } catch (error) { setNotice(error instanceof Error ? error.message : 'No se pudo copiar el SVG.'); }
  };
  const copyPngToClipboard = async () => {
    try {
      const canvas = await rasterizeCanvas();
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': await canvasToPngBlob(canvas) })]);
      setNotice('PNG copiado al portapapeles');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'No se pudo copiar el PNG.'); }
  };
  const fitToContent = () => {
    fitDrawingToView(drawing);
  };
  const newProject = () => {
    if (drawing.atoms.length === 0 && drawing.notes.length === 0) {
      setSelected([]);
      setTool('select');
      return;
    }
    addTab();
    setTool('select');
    setNotice(L('Nueva pestaña creada (tu dibujo anterior sigue abierto)', 'New tab created (your previous drawing is still open)'));
  };
  const saveProject = () => download(`${safeTabSlug()}.radicraft.json`, JSON.stringify({ version: 1, name: activeTab.name, drawing, documentStyle }, null, 2), 'application/json');
  const openProject = async (file?: File) => {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text()) as { name?: string; drawing?: Drawing; documentStyle?: DocumentStyle; tabs?: DocTab[] };
      if (Array.isArray(data.tabs) && data.tabs.length > 0 && data.tabs[0].drawing?.atoms) {
        const restored = data.tabs.map((t) => ({
          id: t.id || id(),
          name: t.name || 'Molécula',
          drawing: { atoms: t.drawing.atoms ?? [], bonds: t.drawing.bonds ?? [], notes: t.drawing.notes ?? [] },
        }));
        setTabs(restored);
        setActiveTabId(restored[0].id);
        setSelected([]);
        setNotice(L(`Sesión abierta (${restored.length} pestañas)`, `Session opened (${restored.length} tabs)`));
        return;
      }
      if (!data.drawing || !Array.isArray(data.drawing.atoms) || !Array.isArray(data.drawing.bonds)) throw new Error(L('Formato no reconocido', 'Unrecognized format'));
      pushHistory(drawing); setDrawing({ atoms: data.drawing.atoms, bonds: data.drawing.bonds, notes: data.drawing.notes ?? [] });
      if (data.name) setTabs((prev) => prev.map((t) => t.id === activeTab.id ? { ...t, name: data.name! } : t));
      if (data.documentStyle) { setDocumentStyle(data.documentStyle); setCpkMode(data.documentStyle.cpk); }
      setSelected([]); setNotice(L('Proyecto abierto correctamente', 'Project opened'));
    } catch (error) { setNotice(error instanceof Error ? `${L('No se pudo abrir', 'Could not open')}: ${error.message}` : L('No se pudo abrir el proyecto', 'Could not open project')); }
  };
  const openMolFile = async (file?: File, mode: 'append' | 'replace' = 'replace') => {
    if (!file) return;
    try {
      const name = file.name.toLowerCase();
      if (name.endsWith('.png')) {
        const embedded = await extractPngDrawing(file);
        if (embedded) {
          appendOrReplaceDrawing(embedded, mode);
          setDialog(null); setQuickImportOpen(false);
          setNotice(L(`Dibujo editable recuperado desde ${file.name}`, `Editable drawing recovered from ${file.name}`));
          return;
        }
        setNotice(L('Este PNG no contiene metadatos editables de Radicraft.', 'This PNG does not contain editable Radicraft metadata.'));
        return;
      }
      const text = await file.text();
      if (name.endsWith('.svg')) {
        const embedded = extractSvgDrawing(text);
        if (embedded) {
          appendOrReplaceDrawing(embedded, mode);
          setDialog(null); setQuickImportOpen(false);
          setNotice(L(`Dibujo editable recuperado desde ${file.name}`, `Editable drawing recovered from ${file.name}`));
          return;
        }
        setNotice(L('Este SVG no contiene metadatos editables de Radicraft.', 'This SVG does not contain editable Radicraft metadata.'));
        return;
      }
      if (name.endsWith('.json')) { await openProject(file); setDialog(null); setQuickImportOpen(false); return; }
      if (name.endsWith('.log') || name.endsWith('.out') || name.endsWith('.cube') || name.endsWith('.cub')) {
        setDialog(null);
        setQuickImportOpen(false);
        setNotice(L('Los archivos de resultados (.log, .out, .cube) se analizan en Eigenblick.', 'Quantum output and volumetric files (.log, .out, .cube) open in Eigenblick.'));
        return;
      }
      if (name.endsWith('.sdf')) {
        const blocks = parseSdfMulti(text);
        if (blocks.length > 1) {
          const cols = Math.min(4, Math.ceil(Math.sqrt(blocks.length)));
          const allAtoms: Atom[] = [];
          const allBonds: Bond[] = [];
          blocks.forEach((blk, idx) => {
            try {
              const d = kekulizeAromatic(drawingFromMolecule(OCL.Molecule.fromMolfile(blk)));
              const col = idx % cols, row = Math.floor(idx / cols);
              const ox = 220 + col * 240, oy = 180 + row * 210;
              const cx = d.atoms.reduce((s, a) => s + a.x, 0) / (d.atoms.length || 1);
              const cy = d.atoms.reduce((s, a) => s + a.y, 0) / (d.atoms.length || 1);
              allAtoms.push(...d.atoms.map((a) => ({ ...a, x: a.x - cx + ox, y: a.y - cy + oy })));
              allBonds.push(...d.bonds);
            } catch { /* skip bad entry */ }
          });
          appendOrReplaceDrawing({ atoms: allAtoms, bonds: allBonds, notes: [] }, mode);
          setDialog(null); setQuickImportOpen(false);
          setNotice(`Importadas ${blocks.length} moléculas desde ${file.name} en cuadrícula`);
          return;
        }
      }
      let imported: Drawing;
      if (name.endsWith('.cdxml')) {
        const parsed = parseCdxml(text);
        imported = /<!--\s*radicraft-drawing:/i.test(text) ? parsed : kekulizeAromatic(parsed);
      } else if (name.endsWith('.xyz')) {
        const mol = OCL.Molecule.fromMolfile(parseXyzToMolfile(text));
        readCall(mol, 'inventCoordinates', [{ keepHydrogens: false, seed: 1 }]);
        imported = kekulizeAromatic(drawingFromMolecule(mol));
      } else if (name.endsWith('.cif')) {
        const mol = OCL.Molecule.fromMolfile(parseCifToMolfile(text));
        readCall(mol, 'inventCoordinates', [{ keepHydrogens: false, seed: 1 }]);
        imported = kekulizeAromatic(drawingFromMolecule(mol));
      } else if (name.endsWith('.pdb')) {
        const mol = OCL.Molecule.fromMolfile(parsePdbToMolfile(text));
        readCall(mol, 'inventCoordinates', [{ keepHydrogens: false, seed: 1 }]);
        imported = kekulizeAromatic(drawingFromMolecule(mol));
      } else if (name.endsWith('.com') || name.endsWith('.gjf') || name.endsWith('.inp')) {
        const atoms3D = parseCompChemOutputTo3D(text);
        const mol = OCL.Molecule.fromMolfile(coords3DToMolfile(atoms3D));
        readCall(mol, 'inventCoordinates', [{ keepHydrogens: false, seed: 1 }]);
        imported = kekulizeAromatic(drawingFromMolecule(mol));
      } else {
        imported = kekulizeAromatic(drawingFromMolecule(OCL.Molecule.fromMolfile(text)));
      }
      appendOrReplaceDrawing(imported, mode);
      setDialog(null); setQuickImportOpen(false);
      setNotice(`Importados ${imported.atoms.length} átomos desde ${file.name}`);
    } catch (error) { setNotice(error instanceof Error ? `No se pudo importar: ${error.message}` : 'No se pudo leer el archivo.'); }
  };
  const handleDropFile = (event: ReactDragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDraggingFile(false);
    const files = Array.from(event.dataTransfer.files ?? []);
    if (!files.length) return;
    if (files.length > 1) {
      void (async () => {
        for (const f of files) {
          if (f.type.startsWith('image/') && !f.name.toLowerCase().endsWith('.png') && !f.name.toLowerCase().endsWith('.svg')) continue;
          const newId = `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
          const baseName = f.name.replace(/\.[^.]+$/, '') || 'Documento';
          setTabs((prev) => [...prev, { id: newId, name: baseName, drawing: { atoms: [], bonds: [], notes: [] }, history: [], future: [] }]);
          setActiveTabId(newId);
          await openMolFile(f, 'replace');
        }
      })();
      return;
    }
    const file = files[0];
    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith('.png') || file.type === 'image/png') {
      void extractPngDrawing(file).then((embedded) => {
        if (embedded) {
          appendOrReplaceDrawing(embedded, drawing.atoms.length ? 'append' : 'replace');
          setNotice(L(`Dibujo editable recuperado desde ${file.name}`, `Editable drawing recovered from ${file.name}`));
          return;
        }
        const url = URL.createObjectURL(file);
        setTracingImage({ url, opacity: 0.35, x: 450, y: 280, width: 580, height: 380, scale: 100, angle: 0, locked: false });
        setNotice(L('Imagen cargada como calco (arrastra para mover/escalar/rotar y pulsa 🔒 para fijarla)', 'Tracing image loaded (drag to move/resize/rotate, click 🔒 to lock)'));
      });
      return;
    }
    if (lowerName.endsWith('.svg') || file.type === 'image/svg+xml') {
      void file.text().then((text) => {
        const embedded = extractSvgDrawing(text);
        if (embedded) {
          appendOrReplaceDrawing(embedded, drawing.atoms.length ? 'append' : 'replace');
          setNotice(L(`Dibujo editable recuperado desde ${file.name}`, `Editable drawing recovered from ${file.name}`));
          return;
        }
        const url = URL.createObjectURL(file);
        setTracingImage({ url, opacity: 0.35, x: 450, y: 280, width: 580, height: 380, scale: 100, angle: 0, locked: false });
        setNotice(L('Imagen cargada como calco (arrastra para mover/escalar/rotar y pulsa 🔒 para fijarla)', 'Tracing image loaded (drag to move/resize/rotate, click 🔒 to lock)'));
      });
      return;
    }
    if (file.type.startsWith('image/')) {
      const url = URL.createObjectURL(file);
      setTracingImage({ url, opacity: 0.35, x: 450, y: 280, width: 580, height: 380, scale: 100, angle: 0, locked: false });
      setNotice(L('Imagen cargada como calco (arrastra para mover/escalar/rotar y pulsa 🔒 para fijarla)', 'Tracing image loaded (drag to move/resize/rotate, click 🔒 to lock)'));
      return;
    }
    void openMolFile(file, drawing.atoms.length ? 'append' : 'replace');
  };
  // Receive geometry handed off from Eigenblick via URL hash (#open-mol= or #open-xyz=<base64url>)
  useEffect(() => {
    const hash = window.location.hash || '';
    const isMol = hash.startsWith('#open-mol=');
    const isXyz = hash.startsWith('#open-xyz=');
    if (!isMol && !isXyz) return;
    try {
      const b64url = hash.slice(isMol ? '#open-mol='.length : '#open-xyz='.length);
      const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
      const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
      const bin = atob(b64 + pad);
      const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
      const content = new TextDecoder().decode(bytes);
      const file = new File(
        [content],
        isMol ? 'from_eigenblick.mol' : 'from_eigenblick.xyz',
        { type: isMol ? 'chemical/x-mdl-molfile' : 'chemical/x-xyz' },
      );
      void openMolFile(file, 'replace');
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    } catch {
      // ignore malformed hash
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const expandSelectedGroup = () => {
    if (!selectedExpandableAtom) return;
    const { atom, group } = selectedExpandableAtom;
    const key = normalizeGroupKey(atom.element);
    const parentBond = drawing.bonds.find((b) => b.a === atom.id || b.b === atom.id);
    const parentId = parentBond ? (parentBond.a === atom.id ? parentBond.b : parentBond.a) : null;
    const parentAtom = parentId ? atomMap.get(parentId) ?? null : null;
    const sub = buildExpandedGroupSubstructure(key, atom, parentAtom, activeBondLen, 'grp');
    if (!sub) { setNotice('No se pudo expandir el grupo'); return; }
    const rewiredBonds = drawing.bonds.map((b) => ({
      ...b,
      a: b.a === atom.id ? sub.rootId : b.a,
      b: b.b === atom.id ? sub.rootId : b.b,
    }));
    commit({
      ...drawing,
      atoms: [...drawing.atoms.filter((a) => a.id !== atom.id), ...sub.atoms],
      bonds: [...rewiredBonds, ...sub.bonds],
    });
    setSelected(sub.atoms.map((a) => a.id));
    setNotice(`Grupo ${group.label} expandido con conectividad exacta`);
  };
  const insertAnalysisBox = () => {
    if (!drawing.atoms.length) return;
    const maxY = Math.max(...drawing.atoms.map((a) => a.y));
    const cx = drawing.atoms.reduce((s, a) => s + a.x, 0) / drawing.atoms.length;
    const summary = `${activeFormula} · Masa exacta: ${activeExactMass.toFixed(4)} · MW: ${activeMolecularWeight.toFixed(2)} · ${elementalAnalysis.text}`;
    commit({ ...drawing, notes: [...drawing.notes, { id: id(), x: cx - 120, y: maxY + 46, kind: 'text', text: summary }] });
    setNotice(L('Análisis elemental insertado en el lienzo', 'Elemental analysis inserted on canvas'));
  };
  const copyFullSummary = () => {
    if (!showMolecularAnalysis) return;
    const parts: string[] = [
      activeTab.name,
      `${L('Fórmula', 'Formula')}: ${activeFormula}`,
      `${L('Masa exacta', 'Exact mass')}: ${activeExactMass.toFixed(4)} Da`,
      `${L('Peso mol.', 'MW')}: ${activeMolecularWeight.toFixed(2)} g/mol`,
    ];
    if (msAdducts) {
      parts.push(`ESI: [M+H]+ ${msAdducts.mhPlus.toFixed(4)} | [M+Na]+ ${msAdducts.mNaPlus.toFixed(4)} | [M-H]- ${msAdducts.mhMinus.toFixed(4)}`);
    }
    if (activeCanonicalSmiles) parts.push(`SMILES: ${activeCanonicalSmiles}`);
    if (iupacName.value) parts.push(`IUPAC: ${iupacName.value}`);
    if (iupacName.inchiKey) parts.push(`InChIKey: ${iupacName.inchiKey}`);
    parts.push(`${L('Análisis elemental', 'Elemental analysis')}: ${elementalAnalysis.text}`);
    if (physChem.cLogP !== undefined || physChem.tpsa !== undefined) {
      parts.push(`cLogP: ${physChem.cLogP?.toFixed(2) ?? '—'} | TPSA: ${physChem.tpsa?.toFixed(1) ?? '—'} A² | HBD/HBA: ${physChem.hbd ?? 0}/${physChem.hba ?? 0}`);
    }
    void writeTextToClipboard(parts.join('\n')).then((ok) => {
      setNotice(
        ok
          ? L('Ficha completa copiada al portapapeles', 'Full summary copied to clipboard')
          : L('No se pudo copiar al portapapeles', 'Could not copy to clipboard')
      );
    });
  };
  const addTab = () => {
    const nextNum = tabs.length + 1;
    const nextTab: DocTab = { id: id(), name: L(`Molécula ${nextNum}`, `Molecule ${nextNum}`), drawing: { atoms: [], bonds: [], notes: [] } };
    setTabs((prev) => [...prev, nextTab]);
    setActiveTabId(nextTab.id);
    setSelected([]);
    requestAnimationFrame(() => {
      const el = docTabsRef.current;
      if (el) {
        el.scrollTo({ left: el.scrollWidth, behavior: 'smooth' });
        updateTabScrollState();
      }
    });
  };
  const forceCloseTab = (tabId: string) => {
    if (tabs.length <= 1) return;
    const remaining = tabs.filter((t) => t.id !== tabId);
    setTabs(remaining);
    setHistoryByTab((prev) => {
      if (!(tabId in prev)) return prev;
      const next = { ...prev };
      delete next[tabId];
      return next;
    });
    if (activeTabId === tabId) setActiveTabId(remaining[0].id);
    setSelected([]);
    setClosingTabId(null);
  };
  const closeTab = (tabId: string) => {
    if (tabs.length <= 1) return;
    const target = tabs.find((t) => t.id === tabId);
    if (target && (target.drawing.atoms.length > 0 || target.drawing.bonds.length > 0 || target.drawing.notes.length > 0)) {
      setClosingTabId(tabId);
      return;
    }
    forceCloseTab(tabId);
  };
  const saveTabAndClose = (tabId: string) => {
    const target = tabs.find((t) => t.id === tabId);
    if (target) {
      const safeName = target.name.replace(/[^a-z0-9_\-]+/gi, '_').toLowerCase() || 'radicraft';
      download(`${safeName}.radicraft.json`, JSON.stringify({ name: target.name, drawing: target.drawing }, null, 2), 'application/json');
      setNotice(L(`Guardado ${safeName}.radicraft.json`, `Saved ${safeName}.radicraft.json`));
    }
    forceCloseTab(tabId);
  };
  const addTextNote = () => { if (dialogText.trim()) commit({ ...drawing, notes: [...drawing.notes, { id: id(), ...textPosition, kind: 'text', text: dialogText.trim() }] }); setDialog(null); };
  const handleKey = useCallback((event: KeyboardEvent) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
    if (settingsOpen) return;
    if (event.code === 'Space') { setSpacePanning(true); return; }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !event.shiftKey) {
      event.preventDefault(); setQuickImportOpen(true); return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); event.shiftKey ? redo() : undo(); return; }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') { event.preventDefault(); redo(); return; }
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'k') { event.preventDefault(); clean(); return; }
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'c') { event.preventDefault(); void copyPngToClipboard(); return; }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
      event.preventDefault();
      setSelected([...drawing.atoms.map((a) => a.id), ...drawing.notes.map((n) => n.id)]);
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'd') {
      event.preventDefault(); duplicateSelection(); return;
    }
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'c') {
      if (selected.length) {
        event.preventDefault();
        const atoms = drawing.atoms.filter((a) => selected.includes(a.id));
        const bonds = drawing.bonds.filter((b) => selected.includes(b.a) && selected.includes(b.b));
        const notes = drawing.notes.filter((n) => selected.includes(n.id));
        const selectionDrawing: Drawing = { atoms, bonds, notes };
        setInternalClipboard(selectionDrawing);
        try {
          const cdxml = exportCdxml(selectionDrawing, documentStyle);
          void writeTextToClipboard(cdxml);
        } catch {
          if (activeCanonicalSmiles) void writeTextToClipboard(activeCanonicalSmiles);
        }
        setNotice(L('Selección copiada', 'Selection copied'));
      }
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'v') {
      // Handled by the native window 'paste' listener below so it works reliably
      // across browsers (Chrome, Firefox, Safari) and without clipboard permission prompts.
      return;
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      if (hovered && atomMap.has(hovered)) {
        commit({ ...drawing, atoms: drawing.atoms.filter((atom) => atom.id !== hovered), bonds: drawing.bonds.filter((bond) => bond.a !== hovered && bond.b !== hovered) });
      } else if (hovered) {
        commit({ ...drawing, bonds: drawing.bonds.filter((bond) => bond.id !== hovered), notes: drawing.notes.filter((note) => note.id !== hovered) });
      } else removeSelection();
      setHovered(null);
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key === ',') {
      event.preventDefault(); setSettingsOpen((o) => !o); return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'b') {
      event.preventDefault(); setLeftPanelOpen((o) => !o); return;
    }
    if (event.key === 'F1' || (event.key === '?' && !event.ctrlKey && !event.metaKey)) {
      event.preventDefault(); setCheatsheetOpen((o) => !o); return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key === '0') {
      event.preventDefault(); setPan({ x: 0, y: 0 }); setZoom(100); return;
    }
    if ((event.ctrlKey || event.metaKey) && (event.key === '+' || event.key === '=' || event.code === 'NumpadAdd')) {
      event.preventDefault(); setZoom((z) => Math.min(300, z + 10)); return;
    }
    if ((event.ctrlKey || event.metaKey) && (event.key === '-' || event.key === '_' || event.code === 'NumpadSubtract')) {
      event.preventDefault(); setZoom((z) => Math.max(25, z - 10)); return;
    }
    if (event.key === 'Escape' && drag?.sticky) { event.preventDefault(); finishStickyDrag(true); return; }
    if (event.key === 'Enter' && drag?.sticky) { event.preventDefault(); finishStickyDrag(false); return; }
    if (event.key === 'Escape') { setSelected([]); setTool('select'); setRingMenuOpen(false); setColorPopoverOpen(false); setInlineLabel(null); setEditingNote(null); setQuickImportOpen(false); setCheatsheetOpen(false); setRotationDialog(null); setScaleDialogOpen(false); setLatexModal(null); setTextModal(null); setClosingTabId(null); setClosingAppOpen(false); setContextMenu(null); setChainStart(null); setChainEnd(null); setChainCisIndices([]); setChainLockedBaseAngle(null); setMirrorCursor(null); setOrbitalCursor(null); setArrowCursor(null); setCurvedDrag(null); setCurveEditDrag(null); setCycleCursor(null); setProjCursor(null); setChipCursor(null); setLevelJumpCursor(null); setEnergyLevelCursor(null); setHighlightBoxCursor(null); setBracketCursor(null); return; }
    if (event.key === 'Enter' && hovered) {
      const atom = atomMap.get(hovered);
      if (atom) { setInlineLabel({ atomId: atom.id, value: atom.element === 'C' ? '' : atom.element }); return; }
    }
    const key = event.key.toLowerCase();
    const atom = hovered ? atomMap.get(hovered) : undefined;
    const hoveredBond = hovered ? drawing.bonds.find((b) => b.id === hovered) : undefined;

    // Hover on bond: 1/2/3 bond order, w/d/u stereochemistry (with Undo support)
    if (hoveredBond && ['1', '2', '3', 'w', 'd', 'u'].includes(key)) {
      const kindMap: Record<string, string> = { '1': 'single', '2': 'double', '3': 'triple', w: 'wedge', d: 'hash', u: 'wavy' };
      commit({ ...drawing, bonds: drawing.bonds.map((b) => b.id === hoveredBond.id ? { ...b, kind: kindMap[key] } : b) });
      return;
    }

    // Hover on atom: ChemDraw-style quick edits WITHOUT leaving current tool
    const shortcutElement: Record<string, string> = { c: 'C', h: 'H', n: 'N', o: 'O', f: 'F', s: 'S', p: 'P', b: 'B', i: 'I', l: 'Cl', r: 'Br' };
    const chosenElement = shortcutElement[key];
    if (atom) {
      if (event.key === '+' || event.key === '=') {
        commit({ ...drawing, atoms: drawing.atoms.map((a) => a.id === atom.id ? { ...a, charge: (a.charge ?? 0) + 1 } : a) });
        return;
      }
      if (event.key === '-') {
        commit({ ...drawing, atoms: drawing.atoms.map((a) => a.id === atom.id ? { ...a, charge: (a.charge ?? 0) - 1 } : a) });
        return;
      }
      if (key === 'k') { sproutFromAtom(atom, 'double', 'O'); return; }
      if (chosenElement) {
        commit({ ...drawing, atoms: drawing.atoms.map((a) => a.id === atom.id ? { ...a, element: chosenElement, showLabel: chosenElement === 'C' ? (a.element === 'C' ? !a.showLabel : false) : undefined } : a) });
        return;
      }
    }

    // Live cis/trans toggle on the NEXT bond index while placing a 2-click aliphatic chain
    if (tool === 'chain' && chainStart && chainEnd) {
      if (key === 'r' || key === 'f') {
        event.preventDefault();
        const snapHex = gridMode === 'hex' && gridSnap;
        const segLen = snapHex ? activeBondLen * (gridScale / 100) : activeBondLen;
        const stepForward = segLen * Math.cos(Math.PI / 6);
        const curCount = Math.max(1, Math.min(24, Math.round(Math.hypot(chainEnd.x - chainStart.x, chainEnd.y - chainStart.y) / stepForward)));
        const nextBondIdx = Math.min(23, curCount);
        setChainCisIndices((prev) => {
          const exists = prev.includes(nextBondIdx);
          const next = exists
            ? prev.filter((idx) => idx !== nextBondIdx)
            : [...prev.filter((idx) => idx < curCount), nextBondIdx];
          if (next.length > 0 && chainLockedBaseAngle === null) {
            setChainLockedBaseAngle(computeChainBaseAngle(chainStart, chainEnd));
          } else if (next.length === 0) {
            setChainLockedBaseAngle(null);
          }
          return next;
        });
        return;
      }
      if (event.key === 'Tab') {
        event.preventDefault();
        setChainFlip((v) => (v === 1 ? -1 : 1));
        return;
      }
    }

    // Tab opens custom rotation dialog (for ring template or active selection)
    if (event.key === 'Tab') {
      if (tool === 'ring') {
        event.preventDefault();
        setRotationInput(String(ringAngle));
        setRotationDialog('ring');
        return;
      }
      if (tool === 'mirror') {
        event.preventDefault();
        setRotationInput(String(mirrorAngle));
        setRotationDialog('mirror');
        return;
      }
      if (ORBITAL_KIND_SET.has(tool)) {
        event.preventDefault();
        setRotationInput(String(orbitalAngle));
        setRotationDialog('orbital');
        return;
      }
      if (ARROW_TOOL_SET.has(tool)) {
        event.preventDefault();
        setRotationInput(String(arrowAngle));
        setRotationDialog('arrow');
        return;
      }
      if (selected.some((sid) => atomMap.has(sid) || drawing.notes.some((n) => n.id === sid))) {
        event.preventDefault();
        setRotationInput('30');
        setRotationDialog('selection');
        return;
      }
    }

    // Rotate selected orbitals/notes/atoms in select/lasso mode with R, [, ]
    if ((tool === 'select' || tool === 'lasso') && !atom && selected.length > 0 && (key === 'r' || event.key === ']' || event.key === '[')) {
      const hasNotesOrMulti = drawing.notes.some((n) => selected.includes(n.id)) || selected.filter((sid) => atomMap.has(sid)).length >= 2;
      if (hasNotesOrMulti) {
        event.preventDefault();
        const step = event.shiftKey ? 15 : 30;
        const dir = event.key === '[' ? -1 : 1;
        rotateSelectionByDegrees(dir * step);
        return;
      }
    }

    // Flip catalytic, equilibrium, or electron-movement arrow curvature/direction (F)
    // Works for both selected notes on canvas and the active placement tool.
    if (!atom && key === 'f') {
      const flippableKinds = new Set(['arc_converge', 'arc_inout', 'arc_arrow', 'curved', 'fishhook', 'equilibrium_fwd']);
      const rotatableKinds = new Set(['arrow', 'dashed_arrow', 'hv_arrow', 'retro', 'no_reaction', 'nonrad_arrow', 'dipole_arrow']);
      const selNotes = drawing.notes.filter((n) => selected.includes(n.id));
      if (selNotes.length > 0 && (tool === 'select' || tool === 'lasso')) {
        const hasToggleable = selNotes.some((n) => flippableKinds.has(n.kind) || rotatableKinds.has(n.kind));
        if (hasToggleable) {
          event.preventDefault();
          commit({
            ...drawing,
            notes: drawing.notes.map((n) => {
              if (!selected.includes(n.id)) return n;
              if (flippableKinds.has(n.kind)) return { ...n, flip: !n.flip };
              if (rotatableKinds.has(n.kind)) return { ...n, angle: ((n.angle ?? 0) + 180) % 360 };
              return n;
            }),
          });
          return;
        }
      }
      if (flippableKinds.has(tool)) {
        event.preventDefault();
        setArrowFlip((f) => !f);
        return;
      }
      if (rotatableKinds.has(tool)) {
        event.preventDefault();
        setArrowAngle((a) => (a + 180) % 360);
        return;
      }
    }

    // Rotate ring template, mirror plane, orbital, arrow, or catalytic cycle preview before placing (R, [, ])
    if ((tool === 'ring' || tool === 'mirror' || tool === 'catalytic_cycle' || ORBITAL_KIND_SET.has(tool) || ARROW_TOOL_SET.has(tool)) && !atom && (key === 'r' || event.key === ']' || event.key === '[')) {
      event.preventDefault();
      const step = event.shiftKey ? 15 : (tool === 'mirror' ? 15 : 30);
      const dir = event.key === '[' ? -1 : 1;
      if (tool === 'ring') setRingAngle((a) => (a + dir * step + 360) % 360);
      else if (tool === 'mirror') setMirrorAngle((a) => (a + dir * step + 360) % 180);
      else if (tool === 'catalytic_cycle') setCycleConfig((c) => ({ ...c, angle: (c.angle + dir * step + 360) % 360 }));
      else if (ARROW_TOOL_SET.has(tool)) setArrowAngle((a) => (a + dir * step + 360) % 360);
      else setOrbitalAngle((a) => (a + dir * step + 360) % 360);
      return;
    }

    // Custom & default configurable shortcuts (tools, rings, arrows, cycles, atoms, orbitals & actions)
    const combo = eventToShortcutCombo(event);
    const matchedAction = combo ? shortcutByCombo.get(combo) : undefined;
    if (matchedAction) {
      if (matchedAction.startsWith('atom_')) {
        const elName = matchedAction.slice(5);
        const displayEl = elName === 'NH2' ? 'NH₂' : elName;
        event.preventDefault();
        if (atom) {
          commit({ ...drawing, atoms: drawing.atoms.map((a) => a.id === atom.id ? { ...a, element: displayEl } : a) });
        } else {
          setElement(displayEl);
          setTool('atom');
        }
        return;
      }
      if (matchedAction === 'ring_benzene') { event.preventDefault(); setRingTemplate(ringTemplates[0]); setTool('ring'); return; }
      if (matchedAction === 'ring_cyclohexane') { event.preventDefault(); setRingTemplate(ringTemplates[1]); setTool('ring'); return; }
      if (matchedAction === 'ring_chair') { event.preventDefault(); setRingTemplate(ringTemplates[2]); setTool('ring'); return; }
      if (matchedAction === 'ring_5') { event.preventDefault(); setRingTemplate(ringTemplates[3]); setTool('ring'); return; }
      if (matchedAction === 'ring_4') { event.preventDefault(); setRingTemplate(ringTemplates[4]); setTool('ring'); return; }
      if (matchedAction === 'ring_3') { event.preventDefault(); setRingTemplate({ name: 'Ciclo 3', n: 3, el: 'cyclo', aromatic: false }); setTool('ring'); return; }
      if (matchedAction === 'cycle_suzuki') { event.preventDefault(); activateCatalyticCycle(3, 'suzuki'); return; }
      if (matchedAction === 'cycle_heck') { event.preventDefault(); activateCatalyticCycle(5, 'heck'); return; }
      if (matchedAction === 'latex') { event.preventDefault(); setTool('latex'); setLatexModal({ x: 460, y: 330, tex: '', fontSize: 18, color: activeDrawColor }); return; }
      if (matchedAction === 'action_clean') { event.preventDefault(); clean(); return; }
      if (matchedAction === 'action_import') { event.preventDefault(); setQuickImportOpen(true); return; }
      if (matchedAction === 'action_new_tab') { event.preventDefault(); addTab(); return; }
      if (matchedAction === 'action_toggle_left_panel') { event.preventDefault(); setLeftPanelOpen((o) => !o); return; }
      if (matchedAction === 'action_toggle_right_panel') { event.preventDefault(); setPanelOpen((o) => !o); return; }
      if (matchedAction === 'action_toggle_continuous') {
        event.preventDefault();
        setStickyGraphicTool((prev) => {
          const next = !prev;
          setNotice(next
            ? L('Colocación continua ACTIVADA (flechas/símbolos se repiten)', 'Continuous placement ON (arrows/symbols stay armed)')
            : L('Colocación única ACTIVADA (edita el elemento al colocarlo)', 'Single placement ON (selects element right after placing)'));
          return next;
        });
        return;
      }
      event.preventDefault();
      setTool(matchedAction as Tool);
      return;
    }

    // Fallback punctuation aliases for single/double bond
    if (!event.ctrlKey && !event.metaKey && !event.altKey) {
      if (event.key === '-') { setTool('bond'); return; }
      if (event.key === '=') { setTool('double'); return; }
    }
  }, [L, activeCanonicalSmiles, arrowAngle, atomMap, commit, documentStyle, drawing, duplicateSelection, hovered, mirrorAngle, orbitalAngle, redo, removeSelection, ringAngle, rotateSelectionByDegrees, selected, settingsOpen, shortcutByCombo, tool, undo]);
  const handlePaste = useCallback((event: ClipboardEvent) => {
    const target = event.target;
    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      (target instanceof HTMLElement && target.isContentEditable)
    ) {
      return;
    }
    if (settingsOpen) return;

    const clipboardData = event.clipboardData;
    const files = clipboardData?.files;
    if (files && files.length > 0) {
      const chemFile = Array.from(files).find((f) =>
        /\.(cdxml|mol|sdf|xyz|cif|pdb|com|gjf|inp|json)$/i.test(f.name)
      );
      if (chemFile) {
        event.preventDefault();
        openMolFile(chemFile, drawing.atoms.length ? 'append' : 'replace');
        return;
      }
    }

    const rawText =
      clipboardData?.getData('chemical/x-cdxml') ||
      clipboardData?.getData('text/plain') ||
      clipboardData?.getData('text/xml') ||
      clipboardData?.getData('application/xml') ||
      '';
    const value = rawText.trim();
    event.preventDefault();

    if (value && value !== activeCanonicalSmiles) {
      const isCdxml = /<cdxml\b/i.test(value);
      const isRadicraftCdxml = isCdxml && /<!--\s*radicraft-drawing:/i.test(value);
      try {
        const imported = isCdxml
          ? parseCdxml(value)
          : value.includes('V2000') || value.includes('M  END')
            ? drawingFromMolecule(OCL.Molecule.fromMolfile(value))
            : (() => {
                const mol = OCL.Molecule.fromSmiles(value);
                readCall(mol, 'inventCoordinates', [{ keepHydrogens: false, seed: 1 }]);
                return drawingFromMolecule(mol);
              })();
        const finalDrawing = isRadicraftCdxml ? imported : kekulizeAromatic(imported);
        appendOrReplaceDrawing(finalDrawing, drawing.atoms.length || drawing.notes.length ? 'append' : 'replace');
        setNotice(isCdxml ? L('CDXML pegado desde el portapapeles', 'CDXML pasted from clipboard') : L('Estructura añadida desde el portapapeles', 'Structure added from clipboard'));
        return;
      } catch (error) {
        if (isCdxml) {
          setNotice(error instanceof Error ? error.message : L('Archivo CDXML inválido.', 'Invalid CDXML file.'));
          return;
        }
        /* fall through to internal clipboard */
      }
    }

    if (internalClipboard && (internalClipboard.atoms.length || internalClipboard.notes.length)) {
      const copies = internalClipboard.atoms.map((a) => ({ ...a, id: id(), x: a.x + 32, y: a.y + 32 }));
      const map = new Map(internalClipboard.atoms.map((a, i) => [a.id, copies[i].id]));
      const bonds = internalClipboard.bonds.map((b) => ({ ...b, id: id(), a: map.get(b.a)!, b: map.get(b.b)! }));
      const notes = internalClipboard.notes.map((n) => ({ ...n, id: id(), x: n.x + 32, y: n.y + 32 }));
      commit({ ...drawing, atoms: [...drawing.atoms, ...copies], bonds: [...drawing.bonds, ...bonds], notes: [...drawing.notes, ...notes] });
      setSelected([...copies.map((a) => a.id), ...notes.map((n) => n.id)]);
      setNotice(L('Fragmento pegado', 'Fragment pasted'));
    } else {
      setNotice(L('El portapapeles no contiene un CDXML, SMILES o MOL válido', 'Clipboard does not contain valid CDXML, SMILES, or MOL'));
    }
  }, [L, activeCanonicalSmiles, appendOrReplaceDrawing, commit, drawing, internalClipboard, openMolFile, settingsOpen]);
  useEffect(() => {
    const onKeyUp = (e: KeyboardEvent) => { if (e.code === 'Space') setSpacePanning(false); };
    window.addEventListener('keydown', handleKey);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('paste', handlePaste);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('paste', handlePaste);
    };
  }, [handleKey, handlePaste]);
  useEffect(() => { if (!notice) return; const timer = window.setTimeout(() => setNotice(''), 3500); return () => window.clearTimeout(timer); }, [notice]);


  const atomDisplayMap = useMemo(() => new Map(
    drawing.atoms.map((a) => [a.id, getAtomDisplayInfo(a, drawing.bonds, atomMap, documentStyle.showMethyl)]),
  ), [drawing.atoms, drawing.bonds, atomMap, documentStyle.showMethyl]);

  const selectionBounds = useMemo(() => {
    const selAtoms = drawing.atoms.filter((a) => selected.includes(a.id));
    const selNotes = drawing.notes.filter((n) => selected.includes(n.id));
    if (selAtoms.length + selNotes.length === 0) return null;
    if (selAtoms.length === 1 && selNotes.length === 0) return null;
    const minXs: number[] = selAtoms.map((a) => a.x);
    const maxXs: number[] = selAtoms.map((a) => a.x);
    const minYs: number[] = selAtoms.map((a) => a.y);
    const maxYs: number[] = selAtoms.map((a) => a.y);
    for (const n of selNotes) {
      let rx = 24, ry = 24;
      if (ORBITAL_KIND_SET.has(n.kind)) {
        const s = n.size ?? getDefaultSymbolSize(n.kind, 28);
        rx = Math.max(12, s * 1.05);
        ry = Math.max(12, s * 1.05);
      } else if (isBoxLikeKind(n.kind)) {
        const def = getNoteDefaultBox(n.kind);
        const hw = (n.width ?? def.w) / 2;
        const hh = (n.height ?? def.h) / 2;
        const rad = ((n.angle ?? 0) * Math.PI) / 180;
        const c = Math.abs(Math.cos(rad)), s = Math.abs(Math.sin(rad));
        rx = hw * c + hh * s + (n.kind === 'polymer' ? 8 : 0);
        ry = hw * s + hh * c + (n.kind === 'polymer' ? Math.max(8, Math.round((n.fontSize ?? 13) * 0.72)) : 0);
      } else if (n.kind === 'text') {
        const fs = n.fontSize ?? 16;
        const lines = (n.text ?? '').split('\n');
        const maxChars = Math.max(1, ...lines.map((l) => l.length));
        const estW = Math.max(18, maxChars * fs * 0.62);
        const topY = n.y - fs * 0.85;
        const botY = n.y + (lines.length - 1) * fs * 1.35 + fs * 0.35;
        if (n.textAlign === 'middle') {
          minXs.push(n.x - estW / 2); maxXs.push(n.x + estW / 2);
        } else if (n.textAlign === 'end') {
          minXs.push(n.x - estW); maxXs.push(n.x);
        } else {
          minXs.push(n.x); maxXs.push(n.x + estW);
        }
        minYs.push(topY); maxYs.push(botY);
        continue;
      } else if (n.kind === 'arc_arrow') {
        const R = n.radius ?? 115;
        const h = ((Math.max(12, Math.min(320, n.sweepDeg ?? 75)) / 2) * Math.PI) / 180;
        const fl = n.flip ? -1 : 1;
        const x1 = -R * Math.sin(h), y1 = R * (1 - Math.cos(h)) * fl;
        const x2 = R * Math.sin(h), y2 = y1;
        const rad = ((n.angle ?? 0) * Math.PI) / 180;
        const c = Math.cos(rad), s = Math.sin(rad);
        const pts: [number, number][] = [[0, 0], [x1, y1], [x2, y2]];
        for (const [px, py] of pts) {
          const wx = n.x + px * c - py * s;
          const wy = n.y + px * s + py * c;
          minXs.push(wx - 10); maxXs.push(wx + 10);
          minYs.push(wy - 10); maxYs.push(wy + 10);
        }
        continue;
      } else if (n.kind === 'arc_converge') {
        const L = n.length ?? 86;
        const fl = n.flip ? -1 : 1;
        const rad = ((n.angle ?? 0) * Math.PI) / 180;
        const c = Math.cos(rad), s = Math.sin(rad);
        const pts: [number, number][] = [[-L * 0.82, -L * 0.56 * fl], [0, 0], [L * 0.34, 0]];
        for (const [px, py] of pts) {
          const wx = n.x + px * c - py * s;
          const wy = n.y + px * s + py * c;
          minXs.push(wx - 10); maxXs.push(wx + 10);
          minYs.push(wy - 10); maxYs.push(wy + 10);
        }
        continue;
      } else if (n.kind === 'arc_inout') {
        const g = getArcInOutGeometry(n.length ?? 92, Boolean(n.flip));
        const rad = ((n.angle ?? 0) * Math.PI) / 180;
        const c = Math.cos(rad), s = Math.sin(rad);
        const pts: [number, number][] = [[g.x1, g.y1], [0, 0], [g.x2, g.y2]];
        for (const [px, py] of pts) {
          const wx = n.x + px * c - py * s;
          const wy = n.y + px * s + py * c;
          minXs.push(wx - 10); maxXs.push(wx + 10);
          minYs.push(wy - 10); maxYs.push(wy + 10);
        }
        continue;
      } else if (n.kind === 'curved' || n.kind === 'fishhook') {
        const g = getElectronArrowGeometry(n.length ?? 84, Boolean(n.flip), n.cy && n.cy >= 8 && n.cy <= 220 ? n.cy : undefined, n.kind === 'fishhook');
        const rad = ((n.angle ?? 0) * Math.PI) / 180;
        const c = Math.cos(rad), s = Math.sin(rad);
        const pts: [number, number][] = [[-g.half, 0], [0, -g.h * 0.55 * g.fl], [g.half, 0]];
        for (const [px, py] of pts) {
          const wx = n.x + px * c - py * s;
          const wy = n.y + px * s + py * c;
          minXs.push(wx - 10); maxXs.push(wx + 10);
          minYs.push(wy - 10); maxYs.push(wy + 10);
        }
        continue;
      } else if (n.kind === 'newman_circle') {
        rx = (n.size ?? 24) + 4;
        ry = (n.size ?? 24) + 4;
      } else if (n.kind === 'plus') {
        const pr = Math.max(12, (n.size ?? 9) + 3);
        rx = pr;
        ry = pr;
      } else if (['arrow', 'equilibrium', 'equilibrium_fwd', 'resonance', 'no_reaction', 'dipole_arrow', 'retro', 'hv_arrow', 'nonrad_arrow', 'dashed_arrow', 'energy_level'].includes(n.kind)) {
        const half = (n.length ?? 92) / 2;
        const rad = ((n.angle ?? 0) * Math.PI) / 180;
        const c = Math.abs(Math.cos(rad)), s = Math.abs(Math.sin(rad));
        rx = Math.max(16, half * c + 14 * s);
        ry = Math.max(16, half * s + 14 * c);
      }
      minXs.push(n.x - rx); maxXs.push(n.x + rx);
      minYs.push(n.y - ry); maxYs.push(n.y + ry);
    }
    const minX = Math.min(...minXs), maxX = Math.max(...maxXs), minY = Math.min(...minYs), maxY = Math.max(...maxYs);
    const cx = selAtoms.length + selNotes.length === 1 && selNotes.length === 1 ? selNotes[0].x : (minX + maxX) / 2;
    const cy = selAtoms.length + selNotes.length === 1 && selNotes.length === 1 ? selNotes[0].y : (minY + maxY) / 2;
    return { minX, maxX, minY, maxY, cx, cy };
  }, [drawing.atoms, drawing.notes, selected]);

  const activeThemePal = dark ? customThemes.dark : customThemes.light;
  const accentColor = activeThemePal.accent && /^#[0-9a-fA-F]{6}$/.test(activeThemePal.accent)
    ? activeThemePal.accent
    : (dark ? '#818cf8' : '#5d6ee5');
  const previewColor = activeDrawColor || accentColor;

  const styleMetrics = getStyleMetrics(documentStyle);
  const renderBond = (bond: Bond) => {
    const a = atomMap.get(bond.a), b = atomMap.get(bond.b); if (!a || !b) return null;
    const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy) || 1;
    const gapOffset = Math.max(2.6, length * (documentStyle.doubleGap / 100));
    const nux = -dy / length, nuy = dx / length;
    const ox = nux * gapOffset, oy = nuy * gapOffset;
    const halfBold = styleMetrics.boldWidth / 2;
    const wnx = nux * halfBold, wny = nuy * halfBold;
    const active = hovered === bond.id || selected.includes(bond.id) || (selected.includes(a.id) && selected.includes(b.id));
    const defaultBondCol = cpkMode ? (documentStyle.darkCanvas ? '#e8edf5' : '#273142') : (documentStyle.darkCanvas ? '#e8edf5' : '#000000');
    const baseColor = bond.color ?? defaultBondCol;
    const color = (active && ctxHoverColor !== null) ? (ctxHoverColor || defaultBondCol) : active ? accentColor : baseColor;
    const tux = dx / length, tuy = dy / length;
    const labelPad = (atom: Atom) => {
      if (atom.sphere) return Math.min(length * 0.48, atom.sphereRadius ?? DEFAULT_SPHERE_RADIUS);
      const info = atomDisplayMap.get(atom.id);
      if (!info || info.hidden) return 0;
      const textLen = (info.text || atom.element || '').length;
      const halfW = Math.max(documentStyle.labelSize * 0.36, textLen * documentStyle.labelSize * 0.32) + styleMetrics.marginWidth;
      const halfH = documentStyle.labelSize * 0.40 + styleMetrics.marginWidth;
      const rDir = Math.abs(tux) * halfW + Math.abs(tuy) * halfH;
      return Math.min(length * 0.42, Math.max(8, rDir));
    };
    const ax = a.x + tux * labelPad(a), ay = a.y + tuy * labelPad(a);
    const bx = b.x - tux * labelPad(b), by = b.y - tuy * labelPad(b);
    const clickBond = (event: ReactMouseEvent<SVGGElement>) => {
      event.stopPropagation();
      if (tool === 'erase') { commit({ ...drawing, bonds: drawing.bonds.filter((b) => b.id !== bond.id) }); return; }
      if (tool === 'bond' || tool === 'double' || tool === 'triple') {
        const next = tool === 'triple' ? 'triple' : tool === 'double' ? 'double' : bond.kind === 'single' ? 'double' : bond.kind === 'double' ? 'triple' : 'single';
        const updatedBond = { ...bond, kind: next };
        const nextBonds = drawing.bonds.map((b) => b.id === bond.id ? updatedBond : b);
        const nextNotes = stripConflictingAromaticRings(drawing.notes, updatedBond, drawing.atoms, nextBonds);
        commit({ ...drawing, bonds: nextBonds, notes: nextNotes }); setSelected([bond.id]); return;
      }
      if (BOND_TOOL_SET.has(tool)) {
        if ((tool === 'dative' || tool === 'dative_dashed' || tool === 'hollow_wedge') && bond.kind === tool) {
          commit({ ...drawing, bonds: drawing.bonds.map((b) => b.id === bond.id ? { ...b, a: b.b, b: b.a } : b) });
          setSelected([bond.id]);
          return;
        }
        const kind = bond.kind === tool && (tool === 'wedge' || tool === 'hash') ? (tool === 'wedge' ? 'hash' : 'wedge') : tool;
        const updatedBond = { ...bond, kind };
        const nextBonds = drawing.bonds.map((b) => b.id === bond.id ? updatedBond : b);
        const nextNotes = stripConflictingAromaticRings(drawing.notes, updatedBond, drawing.atoms, nextBonds);
        commit({ ...drawing, bonds: nextBonds, notes: nextNotes }); setSelected([bond.id]); return;
      }
      setSelected([bond.id]);
    };
    const canvasBgFill = documentStyle.canvasBg ?? (documentStyle.darkCanvas ? '#20222c' : '#ffffff');
    const baseStrokeWidth =
      bond.kind === 'hash' ? documentStyle.bondWidth
      : bond.kind === 'bold' ? styleMetrics.boldWidth
      : bond.kind === 'quadruple' ? Math.max(1, documentStyle.bondWidth * 0.85)
      : documentStyle.bondWidth;
    const exportAttrs = active ? { 'data-export-selected': '1', 'data-export-color': baseColor, 'data-export-sw': bond.kind === 'wedge' ? undefined : String(baseStrokeWidth) } : {};
    if (bond.kind === 'wedge') {
      return (
        <g key={bond.id} data-export-id={bond.id} {...exportAttrs} onClick={clickBond} onMouseEnter={() => setHovered(bond.id)} onMouseLeave={() => setHovered(null)}>
          <path d={`M${ax} ${ay} L${bx + wnx} ${by + wny} L${bx - wnx} ${by - wny} Z`} fill={color} stroke={color} strokeWidth="0.4" strokeLinejoin="round"/>
        </g>
      );
    }
    if (bond.kind === 'hollow_wedge') {
      return (
        <g key={bond.id} data-export-id={bond.id} {...exportAttrs} onClick={clickBond} onMouseEnter={() => setHovered(bond.id)} onMouseLeave={() => setHovered(null)}>
          <path d={`M${ax} ${ay} L${bx + wnx} ${by + wny} L${bx - wnx} ${by - wny} Z`} fill={canvasBgFill} stroke={color} strokeWidth={documentStyle.bondWidth} strokeLinejoin="round"/>
        </g>
      );
    }
    if (bond.kind === 'hash') {
      const visLen = Math.hypot(bx - ax, by - ay);
      const steps = Math.max(3, Math.round(visLen / Math.max(2, styleMetrics.hashSpacing)));
      return (
        <g key={bond.id} data-export-id={bond.id} {...exportAttrs} onClick={clickBond} onMouseEnter={() => setHovered(bond.id)} onMouseLeave={() => setHovered(null)} stroke={color} strokeWidth={documentStyle.bondWidth} strokeLinecap="round">
          <line x1={ax} y1={ay} x2={bx} y2={by} stroke="transparent" strokeWidth="10"/>
          {Array.from({ length: steps }, (_, idx) => {
            const f = (idx + 1) / steps;
            const mx = ax + (bx - ax) * f, my = ay + (by - ay) * f;
            return <line key={idx} x1={mx + wnx * f} y1={my + wny * f} x2={mx - wnx * f} y2={my - wny * f}/>;
          })}
        </g>
      );
    }
    if (bond.kind === 'dative' || bond.kind === 'dative_dashed') {
      const hLen = 9, hW = 4.6;
      const hx = bx - tux * hLen, hy = by - tuy * hLen;
      return (
        <g key={bond.id} data-export-id={bond.id} {...exportAttrs} onClick={clickBond} onMouseEnter={() => setHovered(bond.id)} onMouseLeave={() => setHovered(null)} stroke={color} strokeWidth={active ? documentStyle.bondWidth + 0.6 : documentStyle.bondWidth} strokeLinecap="round">
          <line x1={ax} y1={ay} x2={bx} y2={by} stroke="transparent" strokeWidth="10"/>
          <line x1={ax} y1={ay} x2={hx} y2={hy} strokeDasharray={bond.kind === 'dative_dashed' ? '4.5 3.2' : undefined}/>
          <path d={`M${bx} ${by} L${hx - tuy * hW} ${hy + tux * hW} L${hx + tuy * hW} ${hy - tux * hW} Z`} fill={color} stroke="none"/>
        </g>
      );
    }
    if (bond.kind === 'hbond') {
      return (
        <g key={bond.id} data-export-id={bond.id} {...exportAttrs} onClick={clickBond} onMouseEnter={() => setHovered(bond.id)} onMouseLeave={() => setHovered(null)} stroke={color} strokeWidth={active ? documentStyle.bondWidth + 0.6 : documentStyle.bondWidth} strokeLinecap="round">
          <line x1={ax} y1={ay} x2={bx} y2={by} stroke="transparent" strokeWidth="10"/>
          <line x1={ax} y1={ay} x2={bx} y2={by} strokeDasharray="2.2 4.2"/>
        </g>
      );
    }
    if (bond.kind === 'partial_0_5') {
      return (
        <g key={bond.id} data-export-id={bond.id} {...exportAttrs} onClick={clickBond} onMouseEnter={() => setHovered(bond.id)} onMouseLeave={() => setHovered(null)} stroke={color} strokeWidth={active ? documentStyle.bondWidth + 0.6 : documentStyle.bondWidth} strokeLinecap="round">
          <line x1={ax} y1={ay} x2={bx} y2={by} stroke="transparent" strokeWidth="10"/>
          <line x1={ax} y1={ay} x2={bx} y2={by} strokeDasharray="6 4"/>
        </g>
      );
    }
    if (bond.kind === 'bold') {
      return (
        <g key={bond.id} data-export-id={bond.id} {...exportAttrs} onClick={clickBond} onMouseEnter={() => setHovered(bond.id)} onMouseLeave={() => setHovered(null)} stroke={color} strokeWidth={active ? baseStrokeWidth + 0.6 : baseStrokeWidth} strokeLinecap="round">
          <line x1={ax} y1={ay} x2={bx} y2={by} stroke="transparent" strokeWidth="12"/>
          <line x1={ax} y1={ay} x2={bx} y2={by}/>
        </g>
      );
    }
    if (bond.kind === 'crossed_double') {
      return (
        <g key={bond.id} data-export-id={bond.id} {...exportAttrs} onClick={clickBond} onMouseEnter={() => setHovered(bond.id)} onMouseLeave={() => setHovered(null)} stroke={color} strokeWidth={active ? documentStyle.bondWidth + 0.6 : documentStyle.bondWidth} strokeLinecap="round">
          <line x1={ax} y1={ay} x2={bx} y2={by} stroke="transparent" strokeWidth="10"/>
          <line x1={ax + ox * 0.5} y1={ay + oy * 0.5} x2={bx - ox * 0.5} y2={by - oy * 0.5}/>
          <line x1={ax - ox * 0.5} y1={ay - oy * 0.5} x2={bx + ox * 0.5} y2={by + oy * 0.5}/>
        </g>
      );
    }
    if (bond.kind === 'wavy') {
      const wLen = Math.hypot(bx - ax, by - ay) || 1;
      const waves = Math.max(4, Math.round(wLen / Math.max(8, halfBold * 2.2)));
      const amp = Math.max(2.6, halfBold * 1.15);
      const sx = (bx - ax) / waves;
      const sy = (by - ay) / waves;
      let d = `M${ax.toFixed(2)} ${ay.toFixed(2)}`;
      for (let i = 0; i < waves; i += 1) {
        const sign = i % 2 === 0 ? 1 : -1;
        const cwx = ax + sx * (i + 0.5) + nux * amp * sign;
        const cwy = ay + sy * (i + 0.5) + nuy * amp * sign;
        const ewx = ax + sx * (i + 1);
        const ewy = ay + sy * (i + 1);
        d += ` Q${cwx.toFixed(2)} ${cwy.toFixed(2)} ${ewx.toFixed(2)} ${ewy.toFixed(2)}`;
      }
      return (
        <g key={bond.id} data-export-id={bond.id} {...exportAttrs} onClick={clickBond} onMouseEnter={() => setHovered(bond.id)} onMouseLeave={() => setHovered(null)} stroke={color} strokeWidth={active ? documentStyle.bondWidth + 0.6 : documentStyle.bondWidth} strokeLinecap="round" strokeLinejoin="round">
          <line x1={ax} y1={ay} x2={bx} y2={by} stroke="transparent" strokeWidth="12"/>
          <path d={d} fill="none"/>
        </g>
      );
    }
    if (bond.kind === 'quadruple') {
      const qx = ox * 0.62, qy = oy * 0.62;
      return (
        <g key={bond.id} data-export-id={bond.id} {...exportAttrs} onClick={clickBond} onMouseEnter={() => setHovered(bond.id)} onMouseLeave={() => setHovered(null)} stroke={color} strokeWidth={active ? baseStrokeWidth + 0.5 : baseStrokeWidth} strokeLinecap="round">
          <line x1={ax} y1={ay} x2={bx} y2={by} stroke="transparent" strokeWidth="14"/>
          <line x1={ax - qx * 1.5} y1={ay - qy * 1.5} x2={bx - qx * 1.5} y2={by - qy * 1.5}/>
          <line x1={ax - qx * 0.5} y1={ay - qy * 0.5} x2={bx - qx * 0.5} y2={by - qy * 0.5}/>
          <line x1={ax + qx * 0.5} y1={ay + qy * 0.5} x2={bx + qx * 0.5} y2={by + qy * 0.5}/>
          <line x1={ax + qx * 1.5} y1={ay + qy * 1.5} x2={bx + qx * 1.5} y2={by + qy * 1.5}/>
        </g>
      );
    }
    const ringCenter = findBondRingCentroid(bond, drawing.atoms, drawing.bonds);
    const midpoint = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const n1x = -dy / length, n1y = dx / length;
    const inwardDot = ringCenter ? (ringCenter.x - midpoint.x) * n1x + (ringCenter.y - midpoint.y) * n1y : 1;
    const nx = inwardDot >= 0 ? n1x : -n1x;
    const ny = inwardDot >= 0 ? n1y : -n1y;
    const inset = length * 0.14;
    const p1 = { x: ax + nx * gapOffset + tux * inset, y: ay + ny * gapOffset + tuy * inset };
    const p2 = { x: bx + nx * gapOffset - tux * inset, y: by + ny * gapOffset - tuy * inset };
    const dbl = (bond.kind === 'double' || bond.kind === 'partial_1_5')
      ? getDoubleBondLines(
          bond, a, b, ax, ay, bx, by, gapOffset, drawing.bonds, atomMap, ringCenter,
          Boolean(atomDisplayMap.get(a.id) && !atomDisplayMap.get(a.id)!.hidden),
          Boolean(atomDisplayMap.get(b.id) && !atomDisplayMap.get(b.id)!.hidden),
        )
      : null;
    return (
      <g key={bond.id} data-export-id={bond.id} {...exportAttrs} onClick={clickBond} onMouseEnter={() => setHovered(bond.id)} onMouseLeave={() => setHovered(null)} stroke={color} strokeWidth={active ? documentStyle.bondWidth + 0.6 : documentStyle.bondWidth} strokeLinecap="round">
        <line x1={ax} y1={ay} x2={bx} y2={by} stroke="transparent" strokeWidth="10"/>
        {dbl ? (
          <>
            <line x1={dbl.primary.x1} y1={dbl.primary.y1} x2={dbl.primary.x2} y2={dbl.primary.y2}/>
            <line x1={dbl.secondary.x1} y1={dbl.secondary.y1} x2={dbl.secondary.x2} y2={dbl.secondary.y2} strokeDasharray={bond.kind === 'partial_1_5' ? '4.5 3.2' : undefined}/>
          </>
        ) : (
          <line x1={ax} y1={ay} x2={bx} y2={by}/>
        )}
        {bond.kind === 'triple' && <><line x1={ax + ox} y1={ay + oy} x2={bx + ox} y2={by + oy}/><line x1={ax - ox} y1={ay - oy} x2={bx - ox} y2={by - oy}/></>}
        {bond.kind === 'partial_2_5' && <><line x1={ax - ox} y1={ay - oy} x2={bx - ox} y2={by - oy}/><line x1={ax + ox} y1={ay + oy} x2={bx + ox} y2={by + oy} strokeDasharray="4.5 3.2"/></>}
        {bond.kind === 'aromatic' && <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} strokeDasharray="2 3"/>}
      </g>
    );
  };
  const templates = ringTemplates;
  const ringPreviewGeometry = tool === 'ring' && ringCursor ? makeRingGeometry(ringTemplate, ringCursor, ringFreeDrag) : null;
  const renderTemplate = (item: typeof templates[number]) => <button className="template" key={item.name} title={item.name} onClick={() => {
    const pts = polygon(44, 32, item.n, item.n === 6 ? 20 : 17); const atoms = pts.map((p, i) => ({ id: `t${i}`, ...p, element: (item.el === 'N' || item.el === 'NH') && i === 0 || item.el === 'O' && i === 0 || item.el === 'S' && i === 0 ? item.el === 'NH' ? 'N' : item.el : 'C' }));
    if (item.el === 'imid') { atoms[0].element = 'N'; atoms[2].element = 'N'; }
    const bs = atoms.map((a, i) => ({ id: `tb${i}`, a: a.id, b: atoms[(i + 1) % atoms.length].id, kind: item.el === 'cyclo' ? 'single' : i % 2 ? 'single' : 'double' }));
    if (item.el === 'naph') {
      const ring = polygon(430, 260, 6, 42, -Math.PI / 6);
      const first = ring.map((p) => ({ id: id(), ...p, element: 'C' }));
      const secondPoints = polygon(430 + 42 * Math.sqrt(3), 260, 6, 42, -Math.PI / 6);
      const secondMap = new Map<number, string>([[3, first[1].id], [4, first[0].id]]);
      const second = secondPoints.map((p, i) => secondMap.has(i) ? first.find((a) => a.id === secondMap.get(i))! : { id: id(), ...p, element: 'C' });
      const all = [...first, ...second.filter((a) => !first.some((f) => f.id === a.id))];
      const bonds = [
        ...first.map((a, i) => ({ id: id(), a: a.id, b: first[(i + 1) % first.length].id, kind: i % 2 ? 'single' : 'double' })),
        ...second.map((a, i) => ({ id: id(), a: a.id, b: second[(i + 1) % second.length].id, kind: i % 2 ? 'single' : 'double' })).filter((b) => !(b.a === first[1].id && b.b === first[0].id) && !(b.a === first[0].id && b.b === first[1].id)),
      ];
      commit({ ...drawing, atoms: [...drawing.atoms, ...all], bonds: [...drawing.bonds, ...bonds] }); return;
    }
    const cx = 430, cy = 260; const newAtoms = atoms.map((a) => ({ ...a, id: id(), x: a.x + cx - 44, y: a.y + cy - 32 })); const map = new Map(atoms.map((a, i) => [a.id, newAtoms[i].id]));
    commit({ ...drawing, atoms: [...drawing.atoms, ...newAtoms], bonds: [...drawing.bonds, ...bs.map((b) => ({ ...b, id: id(), a: map.get(b.a)!, b: map.get(b.b)! }))] });
  }}>{item.name === 'naph' ? <svg viewBox="0 0 90 60"><path d="m8 30 12-20h22l12 20-12 20H20z m44 0 12-20h15l12 20-12 20H66z" fill="none" stroke="currentColor" strokeWidth="1.4"/><circle cx="31" cy="30" r="11" fill="none" stroke="currentColor" strokeDasharray="2 2"/><circle cx="76" cy="30" r="11" fill="none" stroke="currentColor" strokeDasharray="2 2"/></svg> : <svg viewBox="0 0 90 60">{polygon(45, 30, item.n, 23).map((p, i, ps) => <line key={i} x1={p.x} y1={p.y} x2={ps[(i + 1) % ps.length].x} y2={ps[(i + 1) % ps.length].y} stroke="currentColor" strokeWidth="1.5"/>)}{item.el && item.el !== 'cyclo' && <text x="45" y="10" textAnchor="middle" fontSize="10" fill="#5368d8">{item.el === 'imid' ? 'N  N' : item.el}</text>}</svg>}<span>{item.name}</span></button>;

  const customThemeStyle: Record<string, string | number> = {
    '--ui-scale': (uiScale / 100) * 1.15,
    ...(activeThemePal.accent && /^#[0-9a-fA-F]{6}$/.test(activeThemePal.accent)
      ? { '--indigo': activeThemePal.accent, '--indigo-soft': `${activeThemePal.accent}24` }
      : {}),
    ...(activeThemePal.side && /^#[0-9a-fA-F]{6}$/.test(activeThemePal.side)
      ? { '--side': activeThemePal.side, '--paper': activeThemePal.side }
      : {}),
    ...(activeThemePal.soft && /^#[0-9a-fA-F]{6}$/.test(activeThemePal.soft)
      ? { '--soft': activeThemePal.soft }
      : {}),
    ...(activeThemePal.ink && /^#[0-9a-fA-F]{6}$/.test(activeThemePal.ink)
      ? { '--ink': activeThemePal.ink }
      : {}),
    ...(activeThemePal.line && /^#[0-9a-fA-F]{6}$/.test(activeThemePal.line)
      ? { '--line': activeThemePal.line }
      : {}),
  };

  return <main className={`${dark ? 'app dark' : 'app'} ${documentStyle.darkCanvas ? 'dark-document-style' : ''}`} style={customThemeStyle as React.CSSProperties} onClick={() => { if (contextMenu) setContextMenu(null); }}>
    <header className="topbar">
      <div className="topbar-left">
        <button
          type="button"
          className={`icon-btn ${leftPanelOpen ? 'active' : ''}`}
          title={leftPanelOpen ? L('Ocultar barra de herramientas (Q / Ctrl+B)', 'Hide toolbar (Q / Ctrl+B)') : L('Mostrar barra de herramientas (Q / Ctrl+B)', 'Show toolbar (Q / Ctrl+B)')}
          onClick={() => setLeftPanelOpen((open) => !open)}
        >
          <Icon name="panelLeft" size={16}/>
        </button>
        <div className="brand">
          <div className="brand-mark">
            <svg viewBox="0 0 40 40" fill="none">
              <path d="M21.9 20.5 L23.5 20.7 M21.9 17.4 L24.5 17.8 M21.9 14.3 L25.5 14.9 M21.9 11.3 L26.5 12.1" stroke={dark ? '#94a3b8' : '#64748b'} strokeWidth="1.3" strokeLinecap="round" opacity=".5"/>
              <path d="M22 25 L30.42 13.51 L34.05 17.4 Z" fill={dark ? '#818cf8' : '#4f46e5'}/>
              <path d="M31.03 12.69 L32.05 11.29 L36.38 15.93 L34.91 16.85 Z" fill={dark ? '#cbd5e1' : '#94a3b8'} opacity=".92"/>
              <path d="M32.59 10.55 L33.79 8.91 C36.04 8.24 39.7 12.16 38.87 14.36 L37.15 15.44 Z" fill={dark ? '#fb7185' : '#f43f5e'}/>
              <path d="M4.5 33 L11 25 L22 25 L28.5 33" stroke={dark ? '#e2e8f0' : '#1e293b'} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round"/>
              <path d="M8 34.4 L13.1 28.1" stroke={dark ? '#e2e8f0' : '#1e293b'} strokeWidth="2" strokeLinecap="round"/>
              <circle cx="9.6" cy="20.4" r="2.0" fill={dark ? '#fb7185' : '#f43f5e'}/>
            </svg>
          </div>
          <strong>Radicraft</strong>
        </div>
      </div>

      <div className="topbar-center">
        <button type="button" className="tb-btn" onClick={newProject} title={t('newDoc')}>
          <Icon name="filePlus" size={14}/>
          <span className="tb-label">{t('newDoc')}</span>
        </button>
        <label className="tb-btn file-command" title={L('Abrir archivo químico o proyecto', 'Open chemistry file or project')}>
          <Icon name="folder" size={14}/>
          <span className="tb-label">{t('open')}</span>
          <input type="file" accept=".json,.mol,.sdf,.cdxml,.xyz,.cif,.pdb,.com,.gjf,.inp,.png,.svg" onChange={(e) => openMolFile(e.target.files?.[0], drawing.atoms.length ? 'append' : 'replace')}/>
        </label>
        <button type="button" className="tb-btn" onClick={() => setQuickImportOpen(true)} title={L('Buscar por nombre, CAS, SMILES, InChI o archivo (Ctrl+K)', 'Search by name, CAS, SMILES, InChI, or file (Ctrl+K)')}>
          <Icon name="globe" size={14}/>
          <span className="tb-label">{t('importBtn')}</span>
        </button>
        <button type="button" className="tb-btn" onClick={openCompChemBuilder} title={L('Generar input para Gaussian 16 u ORCA 5/6', 'Generate input for Gaussian 16 or ORCA 5/6')}>
          <Icon name="terminal" size={14}/>
          <span className="tb-label">Gaussian / ORCA</span>
        </button>
        <button type="button" className="tb-btn" onClick={() => openNmrSimulator('1H')} title={L('Simular espectro RMN (¹H y ¹³C)', 'Simulate NMR spectrum (¹H & ¹³C)')}>
          <Icon name="nmr" size={14}/>
          <span className="tb-label">{t('nmrBtn')}</span>
        </button>
        <div className="export-wrap">
          <button type="button" className="primary-btn" onClick={() => setExportMenuOpen((open) => !open)}>
            <Icon name="download" size={14}/>
            <span className="tb-export-label">{t('exportBtn')}</span>
            <span>⌄</span>
          </button>
          {exportMenuOpen && (
            <div className="export-menu">
              <button type="button" onClick={() => { setExportPreviewOpen(true); setExportMenuOpen(false); }}><strong>{L('Vista previa…', 'Preview…')}</strong></button>
              <div className="menu-divider"/>
              {selected.length > 0 && (
                <div className="export-scope-row" style={{ margin: '2px 4px 6px' }}>
                  <button type="button" className={exportScope === 'all' ? 'active' : ''} onClick={() => setExportScope('all')}>{L('Lienzo', 'Canvas')}</button>
                  <button type="button" className={exportScope === 'selection' ? 'active' : ''} onClick={() => setExportScope('selection')}>{L('Selección', 'Selection')}</button>
                </div>
              )}
              <button onClick={() => { exportSvg(); setExportMenuOpen(false); }}>{L('SVG (vectorial)', 'SVG (vector)')}</button>
              <button onClick={() => { exportPdf(); setExportMenuOpen(false); }}>{L('PDF (vectorial)', 'PDF (vector)')}</button>
              <button onClick={() => { exportPng(); setExportMenuOpen(false); }}>PNG ({documentStyle.pngResolution} DPI)</button>
              <button onClick={() => { exportCdxmlFile(); setExportMenuOpen(false); }}>CDXML (ChemDraw)</button>
              <button onClick={() => { exportMol(); setExportMenuOpen(false); }}>MOL / SDF</button>
              <button onClick={() => { exportXyz(); setExportMenuOpen(false); }}>{L('Vista 3D / XYZ / Z-Matrix', '3D View / XYZ / Z-Matrix')}</button>
              <div className="menu-divider"/>
              <button onClick={() => { copyPngToClipboard(); setExportMenuOpen(false); }}>{L('Copiar PNG (Word / PPT · Ctrl+⇧+C)', 'Copy PNG (Word / PPT · Ctrl+⇧+C)')}</button>
              <button onClick={() => { copySvgToClipboard(); setExportMenuOpen(false); }}>{L('Copiar SVG (vectorial)', 'Copy SVG (vector)')}</button>
              <button onClick={() => { void copyCdxmlToClipboard(); setExportMenuOpen(false); }}>{L('Copiar CDXML (ChemDraw)', 'Copy CDXML (ChemDraw)')}</button>
            </div>
          )}
        </div>
        <span className="tb-sep"/>
        <button type="button" className="icon-btn" title={`${L('Deshacer (Ctrl+Z)', 'Undo (Ctrl+Z)')}${history.length ? ` · ${history.length}` : ''}`} onClick={undo} disabled={!history.length}><Icon name="undo" size={16}/></button>
        <button type="button" className="icon-btn" title={`${L('Rehacer (Ctrl+Y)', 'Redo (Ctrl+Y)')}${future.length ? ` · ${future.length}` : ''}`} onClick={redo} disabled={!future.length}><Icon name="redo" size={16}/></button>
      </div>

      <div className="topbar-right">
        <button type="button" className="tb-btn" onClick={saveProject} title={t('saveJson')}>
          <Icon name="save" size={14}/>
          <span className="tb-label">{t('saveJson')}</span>
        </button>
        <div className="export-wrap">
          <button type="button" className={`tb-chip ${uiScale !== 100 ? 'active' : ''}`} title={L(`Tamaño de interfaz (${uiScale}%)`, `Interface scale (${uiScale}%)`)} onClick={() => setUiScaleOpen((o) => !o)}>Aa</button>
          {uiScaleOpen && (
            <div className="export-menu ui-scale-menu">
              {[85, 100, 115, 130].map((pct) => (
                <button key={pct} className={uiScale === pct ? 'active-scale' : ''} onClick={() => { setUiScale(pct); setUiScaleOpen(false); }}>
                  {L(`Interfaz ${pct}%`, `UI Scale ${pct}%`)}
                </button>
              ))}
            </div>
          )}
        </div>
        <button
          type="button"
          className="tb-chip"
          title={L('Cambiar idioma (ES / EN)', 'Switch language (ES / EN)')}
          onClick={() => setLang(lang === 'es' ? 'en' : 'es')}
        >
          {lang.toUpperCase()}
        </button>
        <button
          type="button"
          className={`icon-btn ${offlineMode ? 'active' : ''}`}
          aria-pressed={offlineMode}
          title={offlineMode ? L('Modo avión / privado activo (0 red · clic para desactivar)', 'Airplane / private mode active (0 network · click to disable)') : L('Modo avión / privado (sin peticiones de red)', 'Airplane / private mode (no network requests)')}
          onClick={() => {
            const next = !offlineMode;
            setOfflineMode(next);
            setNotice(next
              ? L('Modo avión (privado) activado: 0 peticiones de red', 'Airplane (private) mode enabled: 0 network requests')
              : L('Modo avión desactivado: búsquedas online disponibles', 'Airplane mode disabled: online lookups available'));
          }}
        >
          <Icon name="plane" size={16}/>
        </button>
        <button type="button" className="icon-btn" title={L('Tema claro / oscuro', 'Light / Dark theme')} onClick={() => setThemeMode(dark ? 'light' : 'dark')}>
          <Icon name={dark ? 'sun' : 'moon'} size={16}/>
        </button>
        <button type="button" className="icon-btn" title={L('Atajos de teclado (?)', 'Keyboard shortcuts (?)')} onClick={() => setCheatsheetOpen((v) => !v)}>
          <Icon name="help" size={16}/>
        </button>
        <button type="button" className="icon-btn" title={L('Opciones y preferencias de usuario (Ctrl+,)', 'User settings & preferences (Ctrl+,)')} onClick={() => setSettingsOpen(true)}>
          <Icon name="settings" size={16}/>
        </button>
        <button
          type="button"
          className={`icon-btn ${panelOpen ? 'active' : ''}`}
          title={panelOpen ? L('Ocultar panel de propiedades (E)', 'Hide properties panel (E)') : L('Mostrar panel de propiedades (E)', 'Show properties panel (E)')}
          onClick={() => setPanelOpen((open) => !open)}
        >
          <Icon name="panelRight" size={16}/>
        </button>
      </div>
    </header>
    <div className="workspace">
      <aside className={`leftbar ${leftPanelOpen ? '' : 'panel-collapsed'}`}>
        <div className="leftbar-head">
          {leftPanelOpen && <span className="eyebrow">{L('HERRAMIENTAS', 'TOOLS')}</span>}
          <button
            type="button"
            className="dots-btn"
            aria-label={leftPanelOpen ? L('Contraer herramientas', 'Collapse toolbar') : L('Expandir herramientas', 'Expand toolbar')}
            title={leftPanelOpen ? L('Contraer barra de herramientas (Q / Ctrl+B)', 'Collapse toolbar (Q / Ctrl+B)') : L('Expandir barra de herramientas (Q / Ctrl+B)', 'Expand toolbar (Q / Ctrl+B)')}
            onClick={() => setLeftPanelOpen((open) => !open)}
          >
            {leftPanelOpen ? '‹' : '›'}
          </button>
        </div>
        {leftPanelOpen && <div className="tool-scroll">
          <div className="tool-group">
            <button className="group-toggle" onClick={() => toggleSection('select')}><span>{t('secSelect')}</span><span className="chev">{openSections.select ? '▾' : '▸'}</span></button>
            {openSections.select && <div className="tool-grid"><button className={`tool-button ${tool === 'select' ? 'active' : ''}`} title={L('Seleccionar rectangular (V)', 'Box select (V)')} onClick={() => setTool('select')}><Icon name="cursor"/></button><button className={`tool-button ${tool === 'lasso' ? 'active' : ''}`} title={L('Selector de lazo libre (Z)', 'Freehand lasso select (Z)')} onClick={() => setTool('lasso')}><Icon name="lasso"/></button><button className={`tool-button ${tool === 'pan' ? 'active' : ''}`} title={L('Mover lienzo / Mano (M o Space)', 'Pan canvas / Hand (M or Space)')} onClick={() => setTool('pan')}><Icon name="hand"/></button><button className={`tool-button ${tool === 'erase' ? 'active' : ''}`} title={L('Borrador continuo (X)', 'Continuous eraser (X)')} onClick={() => setTool('erase')}><Icon name="eraser"/></button></div>}
          </div>
          <div className="tool-group">
            <button className="group-toggle" onClick={() => toggleSection('bonds')}><span>{t('secBonds')}</span><span className="chev">{openSections.bonds ? '▾' : '▸'}</span></button>
            {openSections.bonds && <>
              <div className="tool-grid">{toolGroups[1].tools.slice(0, 4).map((bt) => <button key={bt.id} title={({ bond: L('Enlace sencillo', 'Single bond'), double: L('Enlace doble', 'Double bond'), triple: L('Enlace triple', 'Triple bond'), wedge: L('Cuña sólida', 'Solid wedge') } as Partial<Record<Tool, string>>)[bt.id] ?? bt.label} className={`tool-button ${tool === bt.id ? 'active' : ''}`} onClick={() => setTool(bt.id)}><Icon name={bt.icon}/></button>)}</div>
              {openSections.bondsMore && (
                <div style={{ marginTop: 6 }}>
                  <div className="orbital-subhead">{L('Estereo y perspectiva', 'Stereo & perspective')}</div>
                  <div className="tool-grid">
                    {([
                      { id: 'hash', title: L('Cuña discontinua', 'Hashed wedge') },
                      { id: 'hollow_wedge', title: L('Cuña hueca', 'Hollow wedge') },
                      { id: 'wavy', title: L('Enlace ondulado', 'Wavy bond') },
                      { id: 'bold', title: L('Enlace en negrita (Haworth / perspectiva)', 'Bold bond (Haworth / perspective)') },
                      { id: 'crossed_double', title: L('Doble enlace cruzado (E/Z desconocido)', 'Crossed double bond (unknown E/Z)') },
                    ] as Array<{ id: Tool; title: string }>).map((bt) => (
                      <button key={bt.id} title={bt.title} className={`tool-button ${tool === bt.id ? 'active' : ''}`} onClick={() => setTool(bt.id)}><Icon name={bt.id}/></button>
                    ))}
                  </div>
                  <div className="orbital-subhead" style={{ marginTop: 6 }}>{L('Intermedios y resonancia', 'Intermediate & resonance')}</div>
                  <div className="tool-grid">
                    {([
                      { id: 'partial_0_5', title: L('Enlace parcial / TS (0.5)', 'Partial / TS bond (0.5)') },
                      { id: 'partial_1_5', title: L('Enlace intermedio simple–doble (1.5)', 'Single–double intermediate bond (1.5)') },
                      { id: 'partial_2_5', title: L('Enlace intermedio doble–triple (2.5)', 'Double–triple intermediate bond (2.5)') },
                      { id: 'aromatic', title: L('Aromático en anillo', 'Ring aromatic bond') },
                    ] as Array<{ id: Tool; title: string }>).map((bt) => (
                      <button key={bt.id} title={bt.title} className={`tool-button ${tool === bt.id ? 'active' : ''}`} onClick={() => setTool(bt.id)}><Icon name={bt.id}/></button>
                    ))}
                  </div>
                  <div className="orbital-subhead" style={{ marginTop: 6 }}>{L('Coordinación y metal–metal', 'Coordination & metal–metal')}</div>
                  <div className="tool-grid">
                    {([
                      { id: 'dative', title: L('Enlace coordinado / dativo (→)', 'Dative / coordination bond (→)') },
                      { id: 'dative_dashed', title: L('Dativo discontinuo / coordinación débil (⇢)', 'Dashed dative / weak coordination (⇢)') },
                      { id: 'hbond', title: L('Puente de H / interacción no covalente (⋯)', 'H-bond / non-covalent interaction (⋯)') },
                      { id: 'quadruple', title: L('Enlace cuádruple (4 · metal–metal)', 'Quadruple bond (4 · metal–metal)') },
                    ] as Array<{ id: Tool; title: string }>).map((bt) => (
                      <button key={bt.id} title={bt.title} className={`tool-button ${tool === bt.id ? 'active' : ''}`} onClick={() => setTool(bt.id)}><Icon name={bt.id}/></button>
                    ))}
                  </div>
                </div>
              )}
              <button className="section-more-btn" onClick={() => toggleSection('bondsMore')}>{openSections.bondsMore ? t('lessBonds') : t('moreBonds')}</button>
            </>}
          </div>
          <div className="tool-group">
            <button className="group-toggle" onClick={() => toggleSection('atoms')}><span>{t('secAtoms')}</span><span className="chev">{openSections.atoms ? '▾' : '▸'}</span></button>
            {openSections.atoms && <>
              <div className="element-grid">{elements.map((e) => <button key={e} className={`element-button ${element === e ? 'chosen' : ''}`} onClick={() => { setElement(e); setTool('atom'); }} title={L(`Átomo ${e}`, `Atom ${e}`)}>{e}</button>)}</div>
              <div className="custom-labels">
                {['OH', 'NH₂', 'OMe', 'COOH', 'NO₂'].map((s) => <button key={s} onClick={() => { setElement(s); setTool('atom'); }}>{s}</button>)}
                {openSections.groupsMore && customLabels.filter((s) => !['OH', 'NH₂', 'OMe', 'COOH', 'NO₂'].includes(s)).map((s) => <button key={s} onClick={() => { setElement(s); setTool('atom'); }}>{s}</button>)}
              </div>
              <button className="section-more-btn" onClick={() => toggleSection('groupsMore')}>{openSections.groupsMore ? t('lessGroups') : t('moreGroups')}</button>
            </>}
          </div>
          <div className="tool-group ring-group">
            <button className="group-toggle" onClick={() => toggleSection('rings')}><span>{t('secRings')}</span><span className="chev">{openSections.rings ? '▾' : '▸'}</span></button>
            {openSections.rings && <>
              <div className="ring-grid"><button className={`ring-tool ${tool === 'ring' && ringTemplate.name === 'Benceno' ? 'active' : ''}`} title={L('Benceno y plantillas (A)', 'Benzene & templates (A)')} onClick={() => { setRingTemplate(ringTemplates[0]); setTool('ring'); setRingMenuOpen((open) => !open); }}><Icon name="ring"/><span>⌄</span></button><button className={`ring-tool ${tool === 'ring' && ringTemplate.name === 'Ciclohexano' ? 'active' : ''}`} title={L('Ciclohexano (6)', 'Cyclohexane (6)')} onClick={() => { setRingTemplate(ringTemplates[1]); setTool('ring'); setRingMenuOpen(false); }}><svg viewBox="0 0 30 30">{polygon(15, 15, 6, 11).map((p, i, arr) => <line key={i} x1={p.x} y1={p.y} x2={arr[(i + 1) % arr.length].x} y2={arr[(i + 1) % arr.length].y} stroke="currentColor" strokeWidth="1.5"/>)}</svg><span>6</span></button>{[5, 4, 3].map((n) => <button className={`ring-tool ${tool === 'ring' && ringTemplate.n === n && !ringTemplate.aromatic && !ringTemplate.fused && !ringTemplate.smiles ? 'active' : ''}`} key={n} title={L(`Cicloalcano de ${n} miembros`, `${n}-membered cycloalkane`)} onClick={() => { setRingTemplate({ name: `Ciclo ${n}`, n, el: 'cyclo', aromatic: false }); setTool('ring'); setRingMenuOpen(false); }}><svg viewBox="0 0 30 30">{polygon(15, 15, n, 11).map((p, i, arr) => <line key={i} x1={p.x} y1={p.y} x2={arr[(i + 1) % arr.length].x} y2={arr[(i + 1) % arr.length].y} stroke="currentColor" strokeWidth="1.5"/>)}</svg><span>{n}</span></button>)}</div>
              <div className="construct-row">
                <button type="button" className={`construct-btn ${tool === 'chain' ? 'active' : ''}`} title={L('Cadena acíclica (G)', 'Acyclic chain (G)')} onClick={() => { setTool('chain'); setRingMenuOpen(false); }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M3 17 8 7l5 10 8-10"/><circle cx="3" cy="17" r="1"/><circle cx="8" cy="7" r="1"/><circle cx="13" cy="17" r="1"/><circle cx="21" cy="7" r="1"/></svg>
                  <span>{L('Cadena', 'Chain')}</span>
                </button>
                <button type="button" className={`construct-btn ${tool === 'polymer' ? 'active' : ''}`} title={L('Corchete de polímero (doble clic para editar n y tamaño)', 'Polymer bracket (double-click to edit n & size)')} onClick={() => { setTool('polymer'); setRingMenuOpen(false); }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M8 4H5v16h3m8-16h3v16h-3"/><text x="12" y="15" textAnchor="middle" fontSize="9" fill="currentColor" stroke="none">n</text></svg>
                  <span>{L('Polímero', 'Polymer')}</span>
                </button>
              </div>
              {ringMenuOpen && <div className="ring-popover">{templates.map((item) => <button className={tool === 'ring' && ringTemplate.name === item.name ? 'active' : ''} key={item.name} onClick={() => { setRingTemplate(item); setTool('ring'); setRingMenuOpen(false); }}>{trRingName(lang, item.name)}</button>)}</div>}
            </>}
          </div>
          <div className="tool-group">
            <button className="group-toggle" onClick={() => toggleSection('ringsMore')}><span>{L(`BIBLIOTECA (${RING_LIBRARY.length + 1})`, `LIBRARY (${RING_LIBRARY.length + 1})`)}</span><span className="chev">{openSections.ringsMore ? '▾' : '▸'}</span></button>
            {openSections.ringsMore && <div className="ring-library-box">
                <div className="custom-tpl-bar">
                  <button type="button" className="save-tpl-btn" onClick={saveSelectionAsCustomTemplate} title={L('Guardar la molécula o selección actual en Mis plantillas', 'Save current molecule or selection to My Templates')}>{t('saveCustomTpl')}</button>
                  {customTemplates.length > 0 && (
                    <div className="custom-labels" style={{ marginTop: 4 }}>
                      {customTemplates.map((ct) => (
                        <span key={ct.id} className="custom-tpl-chip">
                          <button type="button" className={tool === 'ring' && ringTemplate.name === ct.name ? 'active-chip' : ''} onClick={() => { setRingTemplate({ name: ct.name, n: 6, el: '', custom: ct }); setTool('ring'); setRingMenuOpen(false); }}>{ct.name}</button>
                          <button type="button" className="tpl-del-x" title={L('Eliminar plantilla', 'Delete template')} onClick={() => setCustomTemplates((prev) => prev.filter((x) => x.id !== ct.id))}>×</button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <input className="ring-search-input" value={ringSearch} onChange={(e) => setRingSearch(e.target.value)} placeholder={L('Filtrar: DMSO, THF, hexano, oleico, PPh3…', 'Filter: DMSO, THF, hexane, oleic, PPh3…')}/>
                {(['Aromáticos / PAH', 'Fullerenos y Nanocarbono', 'Macromoléculas y Supramolecular', 'Heterociclos', 'Fusionados', 'Azúcares y Ciclos', 'Aminoácidos', 'Ácidos grasos', 'Inorgánicas', 'Organometálica', 'Disolventes · Polares próticos', 'Disolventes · Polares apróticos', 'Disolventes · Apolares'] as const).map((cat) => {
                  const q = ringSearch.trim().toLowerCase();
                  const items = [
                    ...(cat === 'Azúcares y Ciclos' ? [{ name: 'Ciclohexano (silla)', category: cat, smiles: '', meta: undefined }] : []),
                    ...RING_LIBRARY.filter((r) => r.category === cat),
                  ].filter((r) => !q || r.name.toLowerCase().includes(q) || trRingName(lang, r.name).toLowerCase().includes(q) || (r.meta?.toLowerCase().includes(q) ?? false));
                  if (!items.length) return null;
                  const isCatOpen = Boolean(q) || Boolean(openRingCats[cat]);
                  return (
                    <div key={cat} className="ring-cat">
                      <button type="button" className="ring-cat-toggle" onClick={() => toggleRingCat(cat)}>
                        <span>{trCategory(lang, cat)} <small>({items.length})</small></span>
                        <span>{isCatOpen ? '▾' : '▸'}</span>
                      </button>
                      {isCatOpen && (
                        <div className="custom-labels">
                          {items.map((item) => {
                            const dispName = trRingName(lang, item.name);
                            return (
                              <button key={item.name} title={item.meta ? `${dispName} — ${item.meta}` : dispName} className={tool === 'ring' && ringTemplate.name === item.name ? 'active-chip' : ''} onClick={() => {
                                if (item.name === 'Ciclohexano (silla)') setRingTemplate(ringTemplates[2]);
                                else setRingTemplate({ name: item.name, n: 6, el: '', smiles: item.smiles });
                                setTool('ring');
                                setRingMenuOpen(false);
                              }}>{dispName}</button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>}
          </div>
          <div className="tool-group">
            <button className="group-toggle" onClick={() => toggleSection('tools')}><span>{t('secTools')}</span><span className="chev">{openSections.tools ? '▾' : '▸'}</span></button>
            {openSections.tools && (
              <div className="text-tools-grid">
                <button type="button" className={`construct-btn ${tool === 'text' ? 'active' : ''}`} title={L('Texto enriquecido (T)', 'Rich text (T)')} onClick={() => { setTool('text'); setTextModal({ x: 460, y: 330, text: '', fontFamily: documentStyle.font, fontSize: 16, bold: false, italic: false, underline: false, textAlign: 'start', color: activeDrawColor }); }}>
                  <span>T₂</span>
                  <span>{L('Texto', 'Text')}</span>
                </button>
                <button type="button" className={`construct-btn ${tool === 'latex' ? 'active' : ''}`} title={L('Ecuación LaTeX vectorial (soporta \\ce{})', 'Vector LaTeX equation (supports \\ce{})')} onClick={() => { setTool('latex'); setLatexModal({ x: 460, y: 330, tex: '', fontSize: 18, color: activeDrawColor }); }}>
                  <span style={{ fontWeight: 700, fontSize: 14 }}>Σ</span>
                  <span>LaTeX</span>
                </button>
              </div>
            )}
          </div>
          <div className="tool-group">
            <button className="group-toggle" onClick={() => toggleSection('charges')}><span>{t('secCharges')}</span><span className="chev">{openSections.charges ? '▾' : '▸'}</span></button>
            {openSections.charges && (
              <>
                <div className="orbital-subhead">{L('Cargas (clic en átomo o libre)', 'Charges (atom or free click)')}</div>
                <div className="tool-grid">
                  {([
                    { id: 'charge_plus', title: L('Carga positiva plana (+)', 'Plain positive charge (+)') },
                    { id: 'charge_minus', title: L('Carga negativa plana (−)', 'Plain negative charge (−)') },
                    { id: 'charge_plus_circle', title: L('Carga positiva en círculo (⊕)', 'Circled positive charge (⊕)') },
                    { id: 'charge_minus_circle', title: L('Carga negativa en círculo (⊖)', 'Circled negative charge (⊖)') },
                    { id: 'partial_plus', title: L('Carga parcial positiva (δ+)', 'Partial positive charge (δ+)') },
                    { id: 'partial_minus', title: L('Carga parcial negativa (δ−)', 'Partial negative charge (δ−)') },
                    { id: 'excited_star', title: L('Estado excitado (*)', 'Excited state (*)') },
                  ] as Array<{ id: Tool; title: string }>).map((ct) => (
                    <button key={ct.id} type="button" title={ct.title} className={`tool-button ${tool === ct.id ? 'active' : ''}`} onClick={() => setTool(ct.id)}><Icon name={ct.id}/></button>
                  ))}
                </div>
                <div className="orbital-subhead" style={{ marginTop: 6 }}>{L('Electrones, TS y dipolo', 'Electrons, TS & dipole')}</div>
                <div className="tool-grid">
                  {([
                    { id: 'lone_pair', title: L('Par electrónico solitario (:)', 'Lone electron pair (:)') },
                    { id: 'lone_pair_bar', title: L('Par solitario en barra (—)', 'Lone pair bar (—)') },
                    { id: 'radical', title: L('Electrón desapareado / Radical (•)', 'Unpaired electron / Radical (•)') },
                    { id: 'radical_cation', title: L('Catión radical (⊕•)', 'Radical cation (⊕•)') },
                    { id: 'radical_anion', title: L('Anión radical (⊖•)', 'Radical anion (⊖•)') },
                    { id: 'ts_dagger', title: L('Estado de transición (‡)', 'Transition state (‡)') },
                    { id: 'dipole_arrow', title: L('Flecha de momento dipolar (+→)', 'Dipole moment arrow (+→)') },
                    { id: 'aromatic_ring', title: L('Círculo de aromaticidad (benceno / Cp⁻)', 'Aromaticity circle (benzene / Cp⁻)') },
                  ] as Array<{ id: Tool; title: string }>).map((st) => (
                    <button key={st.id} type="button" title={st.title} className={`tool-button ${tool === st.id ? 'active' : ''}`} onClick={() => setTool(st.id)}><Icon name={st.id}/></button>
                  ))}
                </div>
                <label className="check-row" style={{ fontSize: 11, display: 'flex', alignItems: 'center', gap: 6, marginTop: 7, color: 'var(--muted)' }}>
                  <input type="checkbox" checked={Boolean(documentStyle.circledCharges)} onChange={(e) => setDocumentStyle((s) => ({ ...s, circledCharges: e.target.checked }))} />
                  {L('Cargas en círculo (⊕/⊖)', 'Circled charges (⊕/⊖)')}
                </label>
              </>
            )}
          </div>
          <div className="tool-group">
            <button className="group-toggle" onClick={() => toggleSection('reaction')}><span>{t('secReaction')}</span><span className="chev">{openSections.reaction ? '▾' : '▸'}</span></button>
            {openSections.reaction && <>
              <div className="tool-grid">{(['arrow', 'equilibrium', 'equilibrium_fwd', 'resonance', 'no_reaction', 'retro', 'arc_arrow', 'arc_converge', 'arc_inout', 'curved', 'fishhook', 'plus', 'bracket'] as Tool[]).map((rt) => <button key={rt} title={({ arrow: L('Flecha (doble clic para condiciones)', 'Reaction arrow (double-click for conditions)'), arc_arrow: L('Flecha en arco circular / divergente (al acercarla a un ciclo sale hacia fuera tangencialmente · F invertir)', 'Circular / divergent arc arrow (snaps tangentially outward from catalytic cycles · F flip)'), arc_converge: L('Flecha convergente de ciclo (se imanta al ciclo en el mismo sentido · F invertir)', 'Convergent cycle arrow (snaps tangentially in cycle direction · F flip)'), arc_inout: L('Flecha de entrada/salida de ciclo (se une tangencialmente por el medio para reactivo → producto · F invertir)', 'Cycle entry/exit arrow (snaps tangentially at midpoint for reagent → product · F flip)'), equilibrium: L('Equilibrio (⇌)', 'Equilibrium (⇌)'), equilibrium_fwd: L('Equilibrio desplazado (F invertir)', 'Unequal equilibrium (F flip)'), resonance: L('Flecha de resonancia (↔)', 'Resonance arrow (↔)'), no_reaction: L('No reacción (↛)', 'No reaction arrow (↛)'), retro: L('Retrosíntesis (⇒)', 'Retrosynthesis (⇒)'), curved: L('Flecha curva de movimiento electrónico (2 e⁻ · arrastra de donador a aceptor · F invertir)', 'Curved electron-pushing arrow (2 e⁻ · drag donor → acceptor · F flip)'), fishhook: L('Flecha radicalaria / anzuelo (1 e⁻ · arrastra de donador a aceptor · F invertir)', 'Fishhook radical arrow (1 e⁻ · drag donor → acceptor · F flip)'), plus: L('Signo más', 'Plus sign'), bracket: L('Corchetes', 'Brackets') } as Partial<Record<Tool, string>>)[rt] ?? rt} className={`tool-button ${tool === rt ? 'active' : ''}`} onClick={() => setTool(rt)}><Icon name={rt}/></button>)}</div>
              <div className="subtool-config">
                <div className="sp-label-row">
                  <span>{L('Largo flecha', 'Arrow length')}</span>
                  <EditableNumber lang={lang} value={arrowLength} min={30} max={360} suffix=" px" onChange={setArrowLength} />
                </div>
                <input type="range" min={36} max={260} step={4} value={Math.min(260, Math.max(36, arrowLength))} onChange={(e) => setArrowLength(Number(e.target.value))} />
                <div className="sp-label-row">
                  <span>{L('Grosor (ancho)', 'Thickness (width)')}</span>
                  <EditableNumber lang={lang} value={arrowWidth} min={0.8} max={6} step={0.2} decimals={1} suffix=" px" onChange={setArrowWidth} />
                </div>
                <input type="range" min={1} max={5} step={0.2} value={Math.min(5, Math.max(1, arrowWidth))} onChange={(e) => setArrowWidth(Number(e.target.value))} />
                <div className="sp-label-row">
                  <span>{L('Ángulo', 'Angle')}</span>
                  <EditableNumber lang={lang} value={arrowAngle} min={-180} max={360} suffix="°" onChange={(v) => setArrowAngle(((v % 360) + 360) % 360)} />
                </div>
                <div className="gp-chips">
                  {[0, 45, 90, 180, 270].map((deg) => (
                    <button key={deg} type="button" className={arrowAngle === deg ? 'active' : ''} onClick={() => setArrowAngle(deg)}>{deg === 270 ? '−90°' : `${deg}°`}</button>
                  ))}
                  <button
                    type="button"
                    className={arrowFlip ? 'active' : ''}
                    title={L('Invertir curvatura o sentido de la flecha (atajo F)', 'Flip arrow curvature or direction (shortcut F)')}
                    onClick={() => {
                      const flippableKinds = new Set(['arc_converge', 'arc_inout', 'arc_arrow', 'curved', 'fishhook', 'equilibrium_fwd']);
                      const selFlip = drawing.notes.some((n) => selected.includes(n.id) && flippableKinds.has(n.kind));
                      if (selFlip) {
                        commit({
                          ...drawing,
                          notes: drawing.notes.map((n) => (selected.includes(n.id) && flippableKinds.has(n.kind) ? { ...n, flip: !n.flip } : n)),
                        });
                      } else {
                        setArrowFlip((f) => !f);
                      }
                    }}
                  >
                    ⇄ {L('Invertir (F)', 'Flip (F)')}
                  </button>
                </div>
                <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 4 }}>
                  {L('F: invertir sentido/curvatura · Shift+rueda: tamaño', 'F: flip direction/curvature · Shift+wheel: size')}
                </div>
              </div>
              <div className="orbital-subhead" style={{ marginTop: 8 }}>{L('Ciclos catalíticos circulares (1 clic)', 'Circular catalytic cycles (1 click)')}</div>
              <div className="gp-chips">
                <button type="button" className={tool === 'catalytic_cycle' && !cycleConfig.preset && cycleConfig.steps === 3 ? 'active' : ''} onClick={() => activateCatalyticCycle(3)} title={L('Colocar ciclo circular de 3 arcos donde hagas clic', 'Place 3-arc circular cycle where you click')}>{L('↻ 3 arcos', '↻ 3 arcs')}</button>
                <button type="button" className={tool === 'catalytic_cycle' && !cycleConfig.preset && cycleConfig.steps === 4 ? 'active' : ''} onClick={() => activateCatalyticCycle(4)} title={L('Colocar ciclo circular de 4 arcos donde hagas clic', 'Place 4-arc circular cycle where you click')}>{L('↻ 4 arcos', '↻ 4 arcs')}</button>
                <button type="button" className={tool === 'catalytic_cycle' && !cycleConfig.preset && cycleConfig.steps === 5 ? 'active' : ''} onClick={() => activateCatalyticCycle(5)} title={L('Colocar ciclo circular de 5 arcos donde hagas clic', 'Place 5-arc circular cycle where you click')}>{L('↻ 5 arcos', '↻ 5 arcs')}</button>
                <button type="button" className={tool === 'catalytic_cycle' && !cycleConfig.preset && cycleConfig.steps === 6 ? 'active' : ''} onClick={() => activateCatalyticCycle(6)} title={L('Colocar ciclo circular de 6 arcos donde hagas clic', 'Place 6-arc circular cycle where you click')}>{L('↻ 6 arcos', '↻ 6 arcs')}</button>
                <button type="button" className={tool === 'catalytic_cycle' && cycleConfig.preset === 'suzuki' ? 'active' : ''} onClick={() => activateCatalyticCycle(3, 'suzuki')} title={L('Colocar ciclo circular Suzuki–Miyaura (Pd(0)/Pd(II)) con flechas de entrada, entrada/salida y salida', 'Place Suzuki–Miyaura circular cycle (Pd(0)/Pd(II)) with convergent, entry/exit & divergent arrows')}>↻ Suzuki</button>
                <button type="button" className={tool === 'catalytic_cycle' && cycleConfig.preset === 'heck' ? 'active' : ''} onClick={() => activateCatalyticCycle(5, 'heck')} title={L('Colocar ciclo circular Mizoroki–Heck (5 etapas, Pd(0)/Pd(II)) con estructuras Ar/R/X y flechas electrónicas', 'Place Mizoroki–Heck circular cycle (5-step, Pd(0)/Pd(II)) with general Ar/R/X structures & electron-pushing arrows')}>↻ Heck</button>
              </div>
              <div className="gp-chips" style={{ marginTop: 4 }}>
                <button
                  type="button"
                  onClick={saveSelectionAsCyclePreset}
                  title={L('Guardar los átomos, enlaces y notas seleccionados como preset de ciclo', 'Save the selected atoms, bonds and notes as a reusable cycle preset')}
                  style={{ width: '100%' }}
                >
                  + {L('Guardar selección como ciclo…', 'Save selection as cycle…')}
                </button>
                {customCyclePresets.map((cp) => (
                  <span key={cp.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                    <button
                      type="button"
                      className={tool === 'catalytic_cycle' && cycleConfig.customId === cp.id ? 'active' : ''}
                      onClick={() => activateCustomCyclePreset(cp.id)}
                      title={L(`Colocar preset "${cp.name}"`, `Place preset "${cp.name}"`)}
                    >
                      ★ {cp.name}
                    </button>
                    <button
                      type="button"
                      title={L('Eliminar preset de ciclo', 'Delete cycle preset')}
                      style={{ padding: '0 4px', minWidth: 18, color: 'var(--muted)' }}
                      onClick={(e) => { e.stopPropagation(); deleteCustomCyclePreset(cp.id); }}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
              {tool === 'catalytic_cycle' && (
                <div className="subtool-config" style={{ marginTop: 6 }}>
                  <div className="sp-label-row">
                    <span>{L('Radio del ciclo', 'Cycle radius')}</span>
                    <EditableNumber lang={lang} value={cycleConfig.radius} min={60} max={340} suffix=" px" onChange={(v) => setCycleConfig((c) => ({ ...c, radius: v }))} />
                  </div>
                  <input type="range" min={70} max={340} step={5} value={Math.min(340, Math.max(70, cycleConfig.radius))} onChange={(e) => setCycleConfig((c) => ({ ...c, radius: Number(e.target.value) }))} />
                </div>
              )}
            </>}
          </div>
          <div className="tool-group">
            <button className="group-toggle" onClick={() => toggleSection('excited')}><span>{t('secExcited')}</span><span className="chev">{openSections.excited ? '▾' : '▸'}</span></button>
            {openSections.excited && <>
              <div className="tool-grid">
                {(['hv_arrow', 'emission_arrow', 'nonrad_arrow', 'dashed_arrow', 'energy_level', 'level_jump', 'highlight_box'] as Tool[]).map((et) => (
                  <button
                    key={et}
                    title={({
                      hv_arrow: L('Excitación vertical (↑ hν)', 'Vertical excitation (↑ hν)'),
                      emission_arrow: L('Emisión vertical (↓ hν′ / Fluo)', 'Vertical emission (↓ hν′ / Fluo)'),
                      nonrad_arrow: L('Decaimiento no radiativo (IC / ISC)', 'Non-radiative decay (IC / ISC)'),
                      dashed_arrow: L('Transferencia / Fosforescencia (CT / FRET / Phos)', 'Charge transfer / Phosphorescence (CT / FRET / Phos)'),
                      energy_level: L('Nivel de energía editable (S₀, S₁, T₁…)', 'Editable energy level (S₀, S₁, T₁…)'),
                      level_jump: L('Salto de niveles en 1 clic (2 niveles + flecha vertical)', '1-click level jump (2 levels + vertical arrow)'),
                      highlight_box: L('Recuadro de resaltado (Donador/Aceptor)', 'Highlight box (Donor/Acceptor)'),
                    } as Partial<Record<Tool, string>>)[et] ?? et}
                    className={`tool-button ${tool === et ? 'active' : ''}`}
                    onClick={() => {
                      if (et === 'hv_arrow') setArrowAngle(-90);
                      else if (et === 'emission_arrow') setArrowAngle(90);
                      else if (et === 'nonrad_arrow') setArrowAngle(90);
                      setTool(et);
                    }}
                  >
                    <Icon name={et}/>
                  </button>
                ))}
              </div>
              {tool === 'level_jump' && (
                <div className="subtool-config" style={{ marginTop: 6 }}>
                  <div className="cc-inline-pair">
                    <label style={{ display: 'grid', gap: 3, fontSize: 10, color: 'var(--muted)' }}>
                      <span>{L('Nivel inferior', 'Lower level')}</span>
                      <input className="text-input" style={{ height: 26, padding: '0 6px', fontSize: 11.5 }} value={levelJumpConfig.lower} onChange={(e) => setLevelJumpConfig((c) => ({ ...c, lower: e.target.value }))} placeholder="S₀"/>
                    </label>
                    <label style={{ display: 'grid', gap: 3, fontSize: 10, color: 'var(--muted)' }}>
                      <span>{L('Nivel superior', 'Upper level')}</span>
                      <input className="text-input" style={{ height: 26, padding: '0 6px', fontSize: 11.5 }} value={levelJumpConfig.upper} onChange={(e) => setLevelJumpConfig((c) => ({ ...c, upper: e.target.value }))} placeholder="S₁"/>
                    </label>
                  </div>
                  <div className="gp-chips">
                    {[
                      { id: 'hv_up' as const, label: '↑ hν', defaultTxt: 'hν' },
                      { id: 'hv_down' as const, label: '↓ hν′', defaultTxt: 'hν′' },
                      { id: 'nonrad_down' as const, label: '↓∿ IC', defaultTxt: 'IC' },
                      { id: 'dashed_down' as const, label: '↓⇢ Phos', defaultTxt: 'Phos' },
                    ].map((opt) => (
                      <button key={opt.id} type="button" className={levelJumpConfig.arrowType === opt.id ? 'active' : ''} onClick={() => setLevelJumpConfig((c) => ({ ...c, arrowType: opt.id, arrowLabel: opt.defaultTxt }))}>{opt.label}</button>
                    ))}
                  </div>
                  <div className="sp-label-row">
                    <span>{L('Altura salto', 'Jump height')}</span>
                    <EditableNumber lang={lang} value={levelJumpConfig.gap} min={44} max={240} suffix=" px" onChange={(v) => setLevelJumpConfig((c) => ({ ...c, gap: v }))} />
                  </div>
                  <input type="range" min={48} max={200} step={4} value={Math.min(200, Math.max(48, levelJumpConfig.gap))} onChange={(e) => setLevelJumpConfig((c) => ({ ...c, gap: Number(e.target.value) }))} />
                  <div className="sp-label-row">
                    <span>{L('Ancho niveles', 'Level width')}</span>
                    <EditableNumber lang={lang} value={levelJumpConfig.width} min={36} max={220} suffix=" px" onChange={(v) => setLevelJumpConfig((c) => ({ ...c, width: v }))} />
                  </div>
                  <input type="range" min={40} max={180} step={4} value={Math.min(180, Math.max(40, levelJumpConfig.width))} onChange={(e) => setLevelJumpConfig((c) => ({ ...c, width: Number(e.target.value) }))} />
                </div>
              )}
              {tool === 'energy_level' && (
                <div className="subtool-config" style={{ marginTop: 6 }}>
                  <label style={{ display: 'grid', gap: 3, fontSize: 10, color: 'var(--muted)' }}>
                    <span>{L('Etiqueta del nivel', 'Level label')}</span>
                    <input className="text-input" style={{ height: 26, padding: '0 6px', fontSize: 11.5 }} value={energyLevelConfig.text} onChange={(e) => setEnergyLevelConfig((c) => ({ ...c, text: e.target.value }))} placeholder="S₁"/>
                  </label>
                  <div className="gp-chips">
                    {['S₀', 'S₁', 'S₂', 'T₁', 'T₂', 'CT', 'HOMO', 'LUMO'].map((st) => (
                      <button key={st} type="button" className={energyLevelConfig.text === st ? 'active' : ''} onClick={() => setEnergyLevelConfig((c) => ({ ...c, text: st }))}>{st}</button>
                    ))}
                  </div>
                  <div className="gp-chips">
                    <button type="button" className={energyLevelConfig.borderStyle === 'solid' ? 'active' : ''} onClick={() => setEnergyLevelConfig((c) => ({ ...c, borderStyle: 'solid' }))}>{L('Continua', 'Solid')}</button>
                    <button type="button" className={energyLevelConfig.borderStyle === 'dashed' ? 'active' : ''} onClick={() => setEnergyLevelConfig((c) => ({ ...c, borderStyle: 'dashed' }))}>{L('Discontinua', 'Dashed')}</button>
                    <button type="button" className={energyLevelConfig.labelPos === 'right' ? 'active' : ''} onClick={() => setEnergyLevelConfig((c) => ({ ...c, labelPos: 'right' }))}>{L('Texto der.', 'Label R')}</button>
                    <button type="button" className={energyLevelConfig.labelPos === 'left' ? 'active' : ''} onClick={() => setEnergyLevelConfig((c) => ({ ...c, labelPos: 'left' }))}>{L('Texto izq.', 'Label L')}</button>
                  </div>
                  <div className="sp-label-row">
                    <span>{L('Ancho', 'Width')}</span>
                    <EditableNumber lang={lang} value={energyLevelConfig.length} min={28} max={280} suffix=" px" onChange={(v) => setEnergyLevelConfig((c) => ({ ...c, length: v }))} />
                  </div>
                  <input type="range" min={32} max={220} step={4} value={Math.min(220, Math.max(32, energyLevelConfig.length))} onChange={(e) => setEnergyLevelConfig((c) => ({ ...c, length: Number(e.target.value) }))} />
                  <div className="sp-label-row">
                    <span>{L('Grosor / Texto', 'Thickness / Size')}</span>
                    <span style={{ display: 'inline-flex', gap: 6 }}>
                      <EditableNumber lang={lang} value={energyLevelConfig.strokeWidth} min={1} max={7} step={0.2} decimals={1} suffix="px" onChange={(v) => setEnergyLevelConfig((c) => ({ ...c, strokeWidth: v }))} />
                      <EditableNumber lang={lang} value={energyLevelConfig.fontSize} min={8} max={32} suffix="pt" onChange={(v) => setEnergyLevelConfig((c) => ({ ...c, fontSize: v }))} />
                    </span>
                  </div>
                  <ColorPickerRow lang={lang} label={L('Color', 'Color')} swatches={locColorSwatches} value={energyLevelConfig.color} onChange={(c) => setEnergyLevelConfig((prev) => ({ ...prev, color: c }))} />
                </div>
              )}
              {tool === 'highlight_box' && (
                <div className="subtool-config" style={{ marginTop: 6 }}>
                  <label style={{ display: 'grid', gap: 3, fontSize: 10, color: 'var(--muted)' }}>
                    <span>{L('Etiqueta (vacío = sin texto)', 'Label (blank = no text)')}</span>
                    <input className="text-input" style={{ height: 26, padding: '0 6px', fontSize: 11.5 }} value={highlightBoxConfig.text} onChange={(e) => setHighlightBoxConfig((c) => ({ ...c, text: e.target.value }))} placeholder={L('Sin etiqueta', 'No label')}/>
                  </label>
                  <div className="gp-chips">
                    {[
                      { label: L('Donador', 'Donor'), val: L('Donador (D)', 'Donor (D)') },
                      { label: L('Aceptor', 'Acceptor'), val: L('Aceptor (A)', 'Acceptor (A)') },
                      { label: L('Cromóforo', 'Chromophore'), val: L('Cromóforo', 'Chromophore') },
                      { label: L('Ligando', 'Ligand'), val: L('Ligando', 'Ligand') },
                      { label: L('Sitio activo', 'Active site'), val: L('Sitio activo', 'Active site') },
                      { label: L('Sin texto', 'None'), val: '' },
                    ].map((preset) => (
                      <button key={preset.label} type="button" className={highlightBoxConfig.text === preset.val ? 'active' : ''} onClick={() => setHighlightBoxConfig((c) => ({ ...c, text: preset.val }))}>{preset.label}</button>
                    ))}
                  </div>
                  <div className="gp-chips">
                    <button type="button" className={highlightBoxConfig.borderStyle === 'dashed' ? 'active' : ''} onClick={() => setHighlightBoxConfig((c) => ({ ...c, borderStyle: 'dashed' }))}>{L('Discontinuo', 'Dashed')}</button>
                    <button type="button" className={highlightBoxConfig.borderStyle === 'solid' ? 'active' : ''} onClick={() => setHighlightBoxConfig((c) => ({ ...c, borderStyle: 'solid' }))}>{L('Sólido', 'Solid')}</button>
                    <button type="button" className={highlightBoxConfig.labelPos === 'top' ? 'active' : ''} onClick={() => setHighlightBoxConfig((c) => ({ ...c, labelPos: 'top' }))}>{L('Arriba', 'Top')}</button>
                    <button type="button" className={highlightBoxConfig.labelPos === 'inside' ? 'active' : ''} onClick={() => setHighlightBoxConfig((c) => ({ ...c, labelPos: 'inside' }))}>{L('Dentro', 'Inside')}</button>
                    <button type="button" className={highlightBoxConfig.labelPos === 'bottom' ? 'active' : ''} onClick={() => setHighlightBoxConfig((c) => ({ ...c, labelPos: 'bottom' }))}>{L('Abajo', 'Bottom')}</button>
                  </div>
                  <div className="cc-inline-pair">
                    <label style={{ display: 'grid', gap: 2, fontSize: 10, color: 'var(--muted)' }}>
                      <span className="sp-label-row">{L('Ancho', 'Width')} <EditableNumber lang={lang} value={highlightBoxConfig.width} min={36} max={420} suffix="px" onChange={(v) => setHighlightBoxConfig((c) => ({ ...c, width: v }))} /></span>
                      <input type="range" min={40} max={280} step={4} value={Math.min(280, Math.max(40, highlightBoxConfig.width))} onChange={(e) => setHighlightBoxConfig((c) => ({ ...c, width: Number(e.target.value) }))} />
                    </label>
                    <label style={{ display: 'grid', gap: 2, fontSize: 10, color: 'var(--muted)' }}>
                      <span className="sp-label-row">{L('Alto', 'Height')} <EditableNumber lang={lang} value={highlightBoxConfig.height} min={28} max={320} suffix="px" onChange={(v) => setHighlightBoxConfig((c) => ({ ...c, height: v }))} /></span>
                      <input type="range" min={30} max={240} step={4} value={Math.min(240, Math.max(30, highlightBoxConfig.height))} onChange={(e) => setHighlightBoxConfig((c) => ({ ...c, height: Number(e.target.value) }))} />
                    </label>
                  </div>
                  <div className="sp-label-row">
                    <span>{L('Opacidad relleno', 'Fill opacity')}</span>
                    <EditableNumber lang={lang} value={Math.round(highlightBoxConfig.fillOpacity * 100)} min={0} max={60} suffix="%" onChange={(v) => setHighlightBoxConfig((c) => ({ ...c, fillOpacity: v / 100 }))} />
                  </div>
                  <input type="range" min={0} max={50} step={2} value={Math.round(highlightBoxConfig.fillOpacity * 100)} onChange={(e) => setHighlightBoxConfig((c) => ({ ...c, fillOpacity: Number(e.target.value) / 100 }))} />
                  <ColorPickerRow lang={lang} label={L('Color', 'Color')} swatches={locColorSwatches} value={highlightBoxConfig.color} onChange={(c) => setHighlightBoxConfig((prev) => ({ ...prev, color: c || '#3b82f6' }))} />
                </div>
              )}
              <button className="jablonski-btn" onClick={insertJablonskiDiagram} title={L('Insertar diagrama de Jablonski editable (S₀, S₁, T₁)', 'Insert editable Jablonski diagram (S₀, S₁, T₁)')}>{t('jablonskiBtn')}</button>
              <button className="jablonski-btn" style={{ marginTop: 4 }} onClick={() => setEnergyProfileOpen(true)} title={L('Generar diagrama de coordenada de reacción (ΔG / TS‡)', 'Generate reaction coordinate diagram (ΔG / TS‡)')}>{t('energyProfileBtn')}</button>
              <div className="custom-labels">{photochemChips.map((chip) => <button key={chip} type="button" className={tool === 'photochem_chip' && activePhotochemChip === chip ? 'active-chip' : ''} title={L(`Colocar símbolo ${chip} con el ratón`, `Place ${chip} symbol with mouse`)} onClick={() => { setActivePhotochemChip(chip); setTool('photochem_chip'); }}>{chip}</button>)}</div>
              {tool === 'photochem_chip' && (
                <div className="subtool-config" style={{ marginTop: 6 }}>
                  <div className="sp-label-row">
                    <span>{L('Tamaño símbolo', 'Symbol size')}</span>
                    <EditableNumber lang={lang} value={chipFontSize} min={10} max={56} suffix=" px" onChange={setChipFontSize} />
                  </div>
                  <input type="range" min={10} max={42} step={1} value={Math.min(42, Math.max(10, chipFontSize))} onChange={(e) => setChipFontSize(Number(e.target.value))} />
                </div>
              )}
            </>}
          </div>
          <div className="tool-group">
            <button className="group-toggle" onClick={() => toggleSection('stereo')}><span>{t('secStereo')}</span><span className="chev">{openSections.stereo ? '▾' : '▸'}</span></button>
            {openSections.stereo && (
              <>
                <div className="tool-grid">
                  <button className={`tool-button ${tool === 'mirror' ? 'active' : ''}`} title={L('Espejo en 1 clic (vertical por defecto, ángulo personalizable)', '1-click mirror plane (vertical by default, custom angle)')} onClick={() => setTool('mirror')}><Icon name="mirror"/></button>
                  <button className={`tool-button ${cipEnabled ? 'active' : ''}`} title={L('Mostrar/ocultar descriptores CIP (R/S, E/Z)', 'Show/hide CIP descriptors (R/S, E/Z)')} onClick={() => setCipEnabled((v) => !v)} style={{ fontSize: 11, fontWeight: 700 }}>R/S</button>
                </div>
                <div className="subtool-config">
                  <div className="sp-label-row">
                    <span>{L('Plano espejo', 'Mirror plane')}</span>
                    <EditableNumber lang={lang} value={mirrorAngle} min={-180} max={180} suffix="°" onChange={(v) => setMirrorAngle(((v % 180) + 180) % 180)} />
                  </div>
                  <input type="range" min={0} max={180} step={5} value={((mirrorAngle % 180) + 180) % 180} onChange={(e) => { setMirrorAngle(Number(e.target.value)); setTool('mirror'); }} />
                  <div className="gp-chips">
                    {[
                      { l: '| Vertical', v: 90 },
                      { l: '— Horiz.', v: 0 },
                      { l: '╲ 45°', v: 45 },
                      { l: '╱ 135°', v: 135 },
                      { l: '30°', v: 30 },
                      { l: '60°', v: 60 },
                    ].map((pr) => (
                      <button key={pr.l} type="button" className={mirrorAngle === pr.v ? 'active' : ''} onClick={() => { setMirrorAngle(pr.v); setTool('mirror'); }}>{pr.l}</button>
                    ))}
                  </div>
                </div>
                <div className="orbital-subhead" style={{ marginTop: 8 }}>{L('Proyecciones 3D en 1 clic', '1-click 3D projections')}</div>
                <div className="gp-chips">
                  <button type="button" className={tool === 'stereo_proj' && stereoProjKind === 'chair_ax_eq' ? 'active' : ''} onClick={() => activateStereoProj('chair_ax_eq')} title={L('Silla de ciclohexano con los 12 enlaces axiales y ecuatoriales listos para editar', 'Cyclohexane chair with all 12 axial & equatorial bonds ready to edit')}>{L('⬡ Silla ax/eq', '⬡ Chair ax/eq')}</button>
                  <button type="button" className={tool === 'stereo_proj' && stereoProjKind === 'newman_stag' ? 'active' : ''} onClick={() => activateStereoProj('newman_stag')} title={L('Proyección de Newman alternada (60°)', 'Staggered Newman projection (60°)')}>{L('⊙ Newman alt.', '⊙ Newman stag.')}</button>
                  <button type="button" className={tool === 'stereo_proj' && stereoProjKind === 'newman_eclip' ? 'active' : ''} onClick={() => activateStereoProj('newman_eclip')} title={L('Proyección de Newman eclipsada', 'Eclipsed Newman projection')}>{L('⊙ Newman eclip.', '⊙ Newman eclip.')}</button>
                </div>
              </>
            )}
          </div>
          <div className="tool-group">
            <button className="group-toggle" onClick={() => toggleSection('orbitals')}><span>{t('secOrbitals')}</span><span className="chev">{openSections.orbitals ? '▾' : '▸'}</span></button>
            {openSections.orbitals && (
              <>
                <div className="orbital-subhead">{L('s · p · Híbridos · Pares', 's · p · Hybrids · Lone Pairs')}</div>
                <div className="orbital-grid">
                  {ORBITAL_TOOLS.filter((o) => o.group === 'pares' || o.group === 'sp').map((o) => (
                    <button key={o.id} type="button" className={`orbital-btn ${tool === o.id ? 'active' : ''}`} title={trOrbitalTitle(lang, o.id, o.title)} onClick={() => setTool(o.id as Tool)}>
                      {renderOrbitalToolIcon(o.id)}
                      <span>{trOrbitalShort(lang, o.short)}</span>
                    </button>
                  ))}
                </div>
                <div className="orbital-subhead" style={{ marginTop: 8 }}>{L('Orbitales d y f', 'd & f Orbitals')}</div>
                <div className="orbital-grid">
                  {ORBITAL_TOOLS.filter((o) => o.group === 'df').map((o) => (
                    <button key={o.id} type="button" className={`orbital-btn ${tool === o.id ? 'active' : ''}`} title={trOrbitalTitle(lang, o.id, o.title)} onClick={() => setTool(o.id as Tool)}>
                      {renderOrbitalToolIcon(o.id)}
                      <span>{trOrbitalShort(lang, o.short)}</span>
                    </button>
                  ))}
                </div>
                <div className="subtool-config">
                  <div className="sp-label-row">
                    <span>{L('Ángulo orbital', 'Orbital angle')}</span>
                    <EditableNumber lang={lang} value={orbitalAngle} min={-180} max={360} suffix="°" onChange={(v) => setOrbitalAngle(((v % 360) + 360) % 360)} />
                  </div>
                  <div className="gp-chips">
                    {[0, 30, 45, 60, 90, 180].map((deg) => (
                      <button key={deg} type="button" className={orbitalAngle === deg ? 'active' : ''} onClick={() => setOrbitalAngle(deg)}>{deg}°</button>
                    ))}
                  </div>
                  <div className="sp-label-row" style={{ marginTop: 4 }}>
                    <span>{L('Tamaño', 'Size')}</span>
                    <EditableNumber lang={lang} value={orbitalSize} min={10} max={80} suffix=" px" onChange={setOrbitalSize} />
                  </div>
                  <label className="check-row" style={{ fontSize: 11.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input type="checkbox" checked={orbitalShowSigns} onChange={(e) => setOrbitalShowSigns(e.target.checked)} />
                    {L('Mostrar signos de fase (+ / −)', 'Show phase signs (+ / −)')}
                  </label>
                </div>
              </>
            )}
          </div>
          <div className="tool-group">
            <button className="group-toggle" onClick={() => toggleSection('shapes')}><span>{L('FORMAS Y FLUJO', 'SHAPES & FLOW')}</span><span className="chev">{openSections.shapes ? '▾' : '▸'}</span></button>
            {openSections.shapes && (
              <>
                <div className="tool-grid shape-tool-grid">
                  {([
                    { id: 'shape_rect', title: L('Rectángulo / proceso', 'Rectangle / process') },
                    { id: 'shape_rounded', title: L('Cápsula / inicio-fin', 'Capsule / start-end') },
                    { id: 'shape_diamond', title: L('Rombo de decisión', 'Decision diamond') },
                    { id: 'shape_ellipse', title: L('Óvalo / nodo', 'Oval / node') },
                    { id: 'shape_triangle', title: L('Triángulo', 'Triangle') },
                    { id: 'shape_callout', title: L('Cuadro de diálogo / bocadillo', 'Speech callout bubble') },
                  ] as Array<{ id: Tool; title: string }>).map((st) => (
                    <button key={st.id} type="button" className={`tool-button ${tool === st.id ? 'active' : ''}`} title={st.title} onClick={() => {
                      const def = getNoteDefaultBox(st.id);
                      setShapeConfig((c) => ({ ...c, width: def.w, height: def.h, cornerRadius: st.id === 'shape_rounded' ? Math.round(def.h / 2) : st.id === 'shape_callout' ? 10 : 8 }));
                      setTool(st.id);
                    }}>
                      <Icon name={st.id}/>
                    </button>
                  ))}
                </div>
                <div className="gp-chips" style={{ marginTop: 6 }}>
                  <button type="button" className={tool === 'arrow' ? 'active' : ''} onClick={() => setTool('arrow')}>{L('Flecha', 'Arrow')}</button>
                  <button type="button" className={tool === 'dashed_arrow' ? 'active' : ''} onClick={() => setTool('dashed_arrow')}>{L('Conector punteado', 'Dashed connector')}</button>
                  <button type="button" className={tool === 'highlight_box' ? 'active' : ''} onClick={() => setTool('highlight_box')}>{L('Resaltado', 'Highlight')}</button>
                </div>
                {SHAPE_TOOL_SET.has(tool) && (
                  <div className="subtool-config" style={{ marginTop: 6 }}>
                    <label style={{ display: 'grid', gap: 3, fontSize: 11 }}>
                      <span>{L('Texto interior', 'Label text')}</span>
                      <input className="text-input" style={{ height: 26, padding: '0 6px', fontSize: 11.5 }} value={shapeConfig.text} onChange={(e) => setShapeConfig((c) => ({ ...c, text: e.target.value }))} placeholder={L('Etiqueta opcional…', 'Optional label…')}/>
                    </label>
                    <div className="gp-chips">
                      <button type="button" className={shapeConfig.borderStyle === 'solid' ? 'active' : ''} onClick={() => setShapeConfig((c) => ({ ...c, borderStyle: 'solid' }))}>{L('Sólido', 'Solid')}</button>
                      <button type="button" className={shapeConfig.borderStyle === 'dashed' ? 'active' : ''} onClick={() => setShapeConfig((c) => ({ ...c, borderStyle: 'dashed' }))}>{L('Discontinuo', 'Dashed')}</button>
                      {tool === 'shape_callout' && (
                        <button type="button" className={shapeConfig.flip ? 'active' : ''} onClick={() => setShapeConfig((c) => ({ ...c, flip: !c.flip }))}>{shapeConfig.flip ? L('Cola izq.', 'Tail left') : L('Cola der.', 'Tail right')}</button>
                      )}
                    </div>
                    <div className="cc-inline-pair">
                      <label>
                        <span className="sp-label-row">{L('Ancho', 'W')} <EditableNumber lang={lang} value={shapeConfig.width} min={36} max={420} suffix="px" onChange={(v) => setShapeConfig((c) => ({ ...c, width: v }))} /></span>
                        <input type="range" min={44} max={280} step={4} value={Math.min(280, Math.max(44, shapeConfig.width))} onChange={(e) => setShapeConfig((c) => ({ ...c, width: Number(e.target.value) }))} />
                      </label>
                      <label>
                        <span className="sp-label-row">{L('Alto', 'H')} <EditableNumber lang={lang} value={shapeConfig.height} min={28} max={320} suffix="px" onChange={(v) => setShapeConfig((c) => ({ ...c, height: v }))} /></span>
                        <input type="range" min={32} max={220} step={4} value={Math.min(220, Math.max(32, shapeConfig.height))} onChange={(e) => setShapeConfig((c) => ({ ...c, height: Number(e.target.value) }))} />
                      </label>
                    </div>
                    <div className="sp-label-row">
                      <span>{L('Relleno', 'Fill')}</span>
                      <EditableNumber lang={lang} value={Math.round(shapeConfig.fillOpacity * 100)} min={0} max={80} suffix="%" onChange={(v) => setShapeConfig((c) => ({ ...c, fillOpacity: v / 100 }))} />
                    </div>
                    <input type="range" min={0} max={60} step={2} value={Math.round(shapeConfig.fillOpacity * 100)} onChange={(e) => setShapeConfig((c) => ({ ...c, fillOpacity: Number(e.target.value) / 100 }))} />
                    <ColorPickerRow lang={lang} label={L('Color', 'Color')} swatches={locColorSwatches} value={shapeConfig.color} onChange={(c) => setShapeConfig((prev) => ({ ...prev, color: c }))} />
                  </div>
                )}
              </>
            )}
          </div>
        </div>}
      </aside>
      <section className="center-column">
        <div className="canvas-toolbar"><div className="doc-tabs-wrap">{(tabScrollState.left || tabScrollState.right) && <button type="button" className="doc-tab-nav" disabled={!tabScrollState.left} title={L('Desplazar pestañas a la izquierda', 'Scroll tabs left')} onClick={() => { docTabsRef.current?.scrollBy({ left: -170, behavior: 'smooth' }); setTimeout(updateTabScrollState, 220); }}>‹</button>}<div className="doc-tabs" ref={docTabsRef} onScroll={updateTabScrollState}>{tabs.map((tab) => <button key={tab.id} className={`doc-tab ${tab.id === activeTab.id ? 'active' : ''}`} onClick={() => { setActiveTabId(tab.id); setSelected([]); }} onDoubleClick={() => setRenamingTab({ id: tab.id, value: tab.name })}>{renamingTab?.id === tab.id ? <input className="tab-rename-input" value={renamingTab.value} autoFocus onClick={(e) => e.stopPropagation()} onChange={(e) => setRenamingTab({ id: tab.id, value: e.target.value })} onBlur={() => { const v = renamingTab.value.trim(); if (v) setTabs((prev) => prev.map((t) => t.id === tab.id ? { ...t, name: v } : t)); setRenamingTab(null); }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur(); }}/> : <span>{tab.name}</span>}{tabs.length > 1 && <span className="tab-x" onClick={(e) => { e.stopPropagation(); closeTab(tab.id); }}>×</span>}</button>)}</div>{(tabScrollState.left || tabScrollState.right) && <button type="button" className="doc-tab-nav" disabled={!tabScrollState.right} title={L('Desplazar pestañas a la derecha', 'Scroll tabs right')} onClick={() => { docTabsRef.current?.scrollBy({ left: 170, behavior: 'smooth' }); setTimeout(updateTabScrollState, 220); }}>›</button>}<button className="doc-tab-add" title={L('Nueva pestaña de molécula', 'New molecule tab')} onClick={addTab}>+</button></div><div className="canvas-actions"><button className="subtle-btn cpk-toggle" onClick={() => setCpkMode((mode) => !mode)} title={L('Alternar color CPK / blanco y negro', 'Toggle CPK color / black & white')}><span>{cpkMode ? t('colorCpk') : t('bwAcs')}</span></button><button className="subtle-btn" onClick={clean} title={L('Optimizar estructura 2D (Ctrl+Shift+K)', 'Clean 2D structure (Ctrl+Shift+K)')}><Icon name="clean"/> {t('optimize2d')}</button><span className="vsep"/><button className="subtle-btn" onClick={rotate} title={L('Girar 90° (Tab para ángulo exacto)', 'Rotate 90° (Tab for exact angle)')}><Icon name="rotate"/></button><button className="subtle-btn" title={L('Escalar selección (porcentaje personalizado)', 'Scale selection (custom percentage)')} disabled={!selected.length} onClick={() => { setScaleInput('125'); setScaleDialogOpen(true); }}>⤢</button><button className="subtle-btn" title={L('Voltear horizontalmente', 'Flip horizontally')} onClick={() => rotateSelection(true, false)}><Icon name="flip"/></button><button className="subtle-btn" title={L('Alinear horizontalmente', 'Align horizontally')} onClick={() => alignSelection('h')}>⬌</button><button className="subtle-btn" title={L('Alinear verticalmente', 'Align vertically')} onClick={() => alignSelection('v')}>⬍</button><button className="subtle-btn" title={L('Duplicar selección (Ctrl+D)', 'Duplicate selection (Ctrl+D)')} onClick={duplicateSelection}><span className="duplicate-icon">▢</span></button><div className="color-toolbar-wrap" ref={colorPopoverRef}><button type="button" className={`subtle-btn color-toolbar-btn ${colorPopoverOpen ? 'open' : ''}`} title={selected.length ? L('Color de la selección', 'Selection color') : L('Color activo para dibujar', 'Active drawing color')} onClick={() => setColorPopoverOpen((o) => !o)}><span className="color-toolbar-dot" style={{ background: (selected.length ? selectedColorValue : activeDrawColor) || (dark ? '#e8edf5' : '#252d3b') }}/></button>{colorPopoverOpen && <div className="color-popover" onClick={(e) => e.stopPropagation()}><div className="color-popover-head"><span>{selected.length ? L('COLOR DE SELECCIÓN', 'SELECTION COLOR') : L('COLOR PARA DIBUJAR', 'DRAWING COLOR')}</span><button type="button" onClick={() => setColorPopoverOpen(false)}>×</button></div><ColorPickerRow lang={lang} label={L('Tono', 'Color')} swatches={locColorSwatches} value={selected.length ? selectedColorValue : activeDrawColor} onChange={(hex) => { if (selected.length) applySelectionColor(hex); else setActiveDrawColor(hex); }} /><button type="button" className="color-popover-reset" onClick={() => { if (selected.length) applySelectionColor(''); else setActiveDrawColor(''); setColorPopoverOpen(false); }}>{L('Restablecer (Auto)', 'Reset (Auto)')}</button></div>}</div><button className="subtle-btn" title={L('Numerar automáticamente todos los compuestos del lienzo (1, 2, 3…)', 'Auto-number all compounds on canvas (1, 2, 3…)')} onClick={autoNumberCompounds} disabled={!drawing.atoms.length}>#1</button><label className="subtle-btn file-command" title={L('Cargar imagen de fondo para calcar (oculta al exportar)', 'Load background tracing image (hidden on export)')}>{t('trace')}<input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) { setTracingImage({ url: URL.createObjectURL(f), opacity: 0.35, x: 450, y: 280, width: 580, height: 380, scale: 100, angle: 0, locked: false }); setNotice(L('Imagen de calco cargada (arrastra para mover/escalar/rotar y pulsa 🔒 para fijarla)', 'Tracing image loaded (drag to move/resize/rotate, click 🔒 to lock)')); } }}/></label>{tracingImage && <span className="tracing-controls"><button type="button" className={`subtle-btn ${!tracingImage.locked ? 'active' : ''}`} style={!tracingImage.locked ? { color: '#5d6ee5', fontWeight: 700 } : undefined} onClick={() => setTracingImage({ ...tracingImage, locked: !tracingImage.locked })} title={tracingImage.locked ? L('Desbloquear calco para mover, escalar y rotar', 'Unlock tracing image to move, resize & rotate') : L('Fijar calco para dibujar encima sin moverlo', 'Lock tracing image to draw over it')}>{tracingImage.locked ? '🔒' : '🔓'}</button><EditableNumber lang={lang} value={Math.round(tracingImage.opacity * 100)} min={5} max={100} suffix="%" onChange={(pct) => setTracingImage({ ...tracingImage, opacity: pct / 100 })} /><input type="range" min="0.1" max="0.85" step="0.05" value={tracingImage.opacity} onChange={(e) => setTracingImage({ ...tracingImage, opacity: Number(e.target.value) })} title={L('Opacidad del calco', 'Tracing opacity')}/>{!tracingImage.locked && <><span style={{ fontSize: 10, color: 'var(--muted)' }}>⤢</span><EditableNumber lang={lang} value={tracingImage.scale} min={15} max={400} suffix="%" onChange={(sc) => setTracingImage({ ...tracingImage, scale: sc })} /><span style={{ fontSize: 10, color: 'var(--muted)' }}>↻</span><EditableNumber lang={lang} value={tracingImage.angle} min={0} max={359} suffix="°" onChange={(ang) => setTracingImage({ ...tracingImage, angle: ((ang % 360) + 360) % 360 })} /></>}<button className="subtle-btn" onClick={() => setTracingImage(null)} title={L('Quitar imagen de calco', 'Remove tracing image')}>×</button></span>}</div></div>
        <div ref={canvasStageRef} className="canvas-stage" style={documentStyle.canvasBg ? ({ background: documentStyle.canvasBg, '--canvas': documentStyle.canvasBg } as React.CSSProperties) : undefined} onDragOver={(e) => { e.preventDefault(); setDraggingFile(true); }} onDragLeave={() => setDraggingFile(false)} onDrop={handleDropFile}>{draggingFile && <div className="drop-overlay">{L('Suelta aquí un archivo químico (.mol, .sdf, .cdxml, .xyz, .cif, .pdb, .com/.inp) o una imagen para calcar', 'Drop a chemistry file (.mol, .sdf, .cdxml, .xyz, .cif, .pdb, .com/.inp) or tracing image here')}</div>}<div className={`paper-label ${canvasHeaderOpen ? '' : 'collapsed'}`}>{!canvasHeaderOpen ? <button type="button" className="paper-expand-btn" title={L('Mostrar opciones del lienzo', 'Show canvas options')} onClick={() => setCanvasHeaderOpen(true)}><span className="paper-icon">◈</span><span>{t('styleBtnShort')}</span><span className="paper-chev">▸</span></button> : <><span className="paper-icon">◈</span> {t('canvasTitle')} <span className="paper-dot"/><div className="style-selector" ref={styleSelectorRef}><button onClick={() => setStyleMenuOpen((open) => !open)}>{trPresetName(lang, documentStyle.name)} <span>⌄</span></button>{styleMenuOpen && <div className="style-menu">{documentPresets.map((preset) => <button key={preset.id} className={documentStyle.id === preset.id ? 'active' : ''} onClick={() => { applyDocumentStyle(preset); setStyleMenuOpen(false); styleSnapshotRef.current = null; setStylePanelOpen(false); }}><strong>{trPresetName(lang, preset.name)}</strong><small>{pxToPt(preset.bondLength ?? BOND_LENGTH).toFixed(1)} pt · {pxToPt(preset.bondWidth).toFixed(2)} pt · {pxToPt(preset.labelSize).toFixed(0)} pt · {preset.doubleGap}%</small></button>)}{customStylePresets.length > 0 && <div className="menu-divider" />}{customStylePresets.map((preset) => <div key={preset.id} style={{ display: 'flex', alignItems: 'center', gap: 4 }}><button style={{ flex: 1 }} className={documentStyle.id === preset.id ? 'active' : ''} onClick={() => { applyDocumentStyle(preset); setStyleMenuOpen(false); styleSnapshotRef.current = null; setStylePanelOpen(false); }}><strong>★ {preset.name}</strong><small>{pxToPt(preset.bondLength ?? BOND_LENGTH).toFixed(1)} pt · {pxToPt(preset.bondWidth).toFixed(2)} pt</small></button><button type="button" title={L('Eliminar preset', 'Delete preset')} style={{ width: 22, padding: 0, textAlign: 'center', color: 'var(--muted)' }} onClick={(e) => { e.stopPropagation(); deleteCustomStylePreset(preset.id); }}>×</button></div>)}<div className="menu-divider" /><button type="button" onClick={() => { saveCurrentStyleAsPreset(); setStyleMenuOpen(false); }}><strong>+ {L('Guardar estilo actual…', 'Save current style…')}</strong></button></div>}<button className="style-customize" onClick={() => (stylePanelOpen ? applyStylePanel() : openStylePanel())}>{t('customizeStyle')}</button>{stylePanelOpen && <div className="style-panel"><div className="sp-head"><span>{L('ESTILO DEL LIENZO', 'CANVAS STYLE')}</span><button type="button" title={L('Cancelar (Esc)', 'Cancel (Esc)')} onClick={cancelStylePanel}>×</button></div><label><span className="sp-label-row">{L('Longitud de enlace', 'Bond length')} <EditableNumber lang={lang} value={Number(pxToPt(activeBondLen).toFixed(1))} min={6} max={24} step={0.2} decimals={1} suffix=" pt" onChange={(v) => applyDocumentStyle({ ...documentStyle, bondLength: Number((v * PX_PER_PT).toFixed(2)) })} /></span><input type="range" min="24" max="80" step="0.75" value={Math.min(80, Math.max(24, activeBondLen))} onChange={(e) => applyDocumentStyle({ ...documentStyle, bondLength: Number(e.target.value) })}/></label><label><span className="sp-label-row">{L('Grosor de enlace', 'Line width')} <EditableNumber lang={lang} value={Number(pxToPt(documentStyle.bondWidth).toFixed(2))} min={0.2} max={1.5} step={0.05} decimals={2} suffix=" pt" onChange={(v) => setDocumentStyle({ ...documentStyle, bondWidth: Number((v * PX_PER_PT).toFixed(3)) })} /></span><input type="range" min="0.75" max="4.5" step="0.1" value={Math.min(4.5, Math.max(0.75, documentStyle.bondWidth))} onChange={(e) => setDocumentStyle({ ...documentStyle, bondWidth: Number(e.target.value) })}/></label><label><span className="sp-label-row">{L('Grosor bold / cuña', 'Bold / wedge width')} <EditableNumber lang={lang} value={Number(pxToPt(styleMetrics.boldWidth).toFixed(2))} min={0.8} max={4.0} step={0.1} decimals={2} suffix=" pt" onChange={(v) => setDocumentStyle({ ...documentStyle, boldWidth: Number((v * PX_PER_PT).toFixed(3)) })} /></span><input type="range" min="3" max="14" step="0.25" value={Math.min(14, Math.max(3, styleMetrics.boldWidth))} onChange={(e) => setDocumentStyle({ ...documentStyle, boldWidth: Number(e.target.value) })}/></label><label><span className="sp-label-row">{L('Separación doble/triple', 'Double/triple spacing')} <EditableNumber lang={lang} value={documentStyle.doubleGap} min={8} max={35} suffix="%" onChange={(v) => setDocumentStyle({ ...documentStyle, doubleGap: v })} /></span><input type="range" min="10" max="35" step="1" value={Math.min(35, Math.max(10, documentStyle.doubleGap))} onChange={(e) => setDocumentStyle({ ...documentStyle, doubleGap: Number(e.target.value) })}/></label><label>{L('Tipografía', 'Font')} <select value={documentStyle.font} onChange={(e) => setDocumentStyle({ ...documentStyle, font: e.target.value })}><option value="Arial, Helvetica, sans-serif">Arial / Helvetica</option><option value="Helvetica, Arial, sans-serif">Helvetica / Arial</option><option value="Inter, Arial, sans-serif">Inter</option><option value="Times New Roman, Georgia, serif">Times / Serif</option></select></label><label><span className="sp-label-row">{L('Tamaño de etiqueta', 'Label size')} <EditableNumber lang={lang} value={Number(pxToPt(documentStyle.labelSize).toFixed(1))} min={5} max={18} step={0.5} decimals={1} suffix=" pt" onChange={(v) => setDocumentStyle({ ...documentStyle, labelSize: Number((v * PX_PER_PT).toFixed(2)) })} /></span><input type="range" min="18" max="56" step="0.75" value={Math.min(56, Math.max(18, documentStyle.labelSize))} onChange={(e) => setDocumentStyle({ ...documentStyle, labelSize: Number(e.target.value) })}/></label><label><span>{L('Heteroátomos', 'Heteroatoms')}</span><select value={documentStyle.cpk ? 'cpk' : 'bw'} onChange={(e) => { const cpk = e.target.value === 'cpk'; setDocumentStyle({ ...documentStyle, cpk }); setCpkMode(cpk); }}><option value="bw">{L('Blanco y negro', 'Black & white')}</option><option value="cpk">{L('Colores CPK', 'CPK colors')}</option></select></label><div className="sp-section"><ColorPickerRow lang={lang} label={L('Fondo del lienzo', 'Canvas background')} swatches={locCanvasBgSwatches} value={documentStyle.canvasBg || (documentStyle.darkCanvas ? '#20222c' : '#fafbfc')} onChange={(hex) => setDocumentStyle({ ...documentStyle, canvasBg: hex, darkCanvas: isHexDark(hex) })} /></div><label className="check-row"><input type="checkbox" checked={documentStyle.showMethyl} onChange={(e) => setDocumentStyle({ ...documentStyle, showMethyl: e.target.checked })}/> {L('Mostrar CH₃ explícitos', 'Show explicit CH₃')}</label><label className="check-row"><input type="checkbox" checked={documentStyle.transparent} onChange={(e) => setDocumentStyle({ ...documentStyle, transparent: e.target.checked })}/> {L('Fondo transparente al exportar', 'Transparent background on export')}</label><label>{L('Resolución PNG', 'PNG Resolution')} <select value={documentStyle.pngResolution} onChange={(e) => setDocumentStyle({ ...documentStyle, pngResolution: Number(e.target.value) as 1 | 300 | 600 })}><option value="1">{L('1× / pantalla', '1× / screen')}</option><option value="300">300 DPI</option><option value="600">600 DPI</option></select></label><label>{L('Escala de publicación', 'Publication scale')} <select value={documentStyle.exportScale ?? 1} onChange={(e) => setDocumentStyle({ ...documentStyle, exportScale: Number(e.target.value) })}><option value="1">100% (ACS 1996)</option><option value="1.5">{L('150% (Diapositiva)', '150% (Slide)')}</option><option value="2">{L('200% (Póster)', '200% (Poster)')}</option></select></label><div className="sp-actions"><button type="button" className="outline-btn" onClick={cancelStylePanel}>{L('Cancelar (Esc)', 'Cancel (Esc)')}</button><button type="button" className="primary-btn" onClick={applyStylePanel}>{L('Aplicar (Enter)', 'Apply (Enter)')}</button></div></div>}</div><button type="button" className="paper-collapse-btn" title={L('Minimizar opciones del lienzo', 'Collapse canvas options')} onClick={() => { setStyleMenuOpen(false); applyStylePanel(); setCanvasHeaderOpen(false); }}>◂</button></>}</div><svg ref={svgRef} className={`canvas ${tool !== 'select' && tool !== 'pan' ? 'drawing' : ''} ${spacePanning || tool === 'pan' ? 'panning' : ''}`} onClick={onCanvasClick} onPointerDown={(e) => { if (drag?.sticky || e.target === e.currentTarget || tool === 'erase' || tool === 'lasso' || tool === 'ring' || tool === 'pan' || tool === 'chain') handlePointerDown(e); }} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} onPointerLeave={() => { setRingCursor(null); setEraseCursor(null); setMirrorCursor(null); setOrbitalCursor(null); setArrowCursor(null); setCycleCursor(null); setProjCursor(null); setChipCursor(null); setLevelJumpCursor(null); setEnergyLevelCursor(null); setHighlightBoxCursor(null); setBracketCursor(null); setShapeCursor(null); }} onWheel={(e) => {
  if (e.ctrlKey || e.metaKey) {
    e.preventDefault();
    setZoom((z) => Math.max(40, Math.min(200, z + (e.deltaY < 0 ? 10 : -10))));
  } else if (e.shiftKey || e.altKey) {
    const step = e.deltaY < 0 ? 1 : -1;
    const factor = step > 0 ? 1.1 : 1 / 1.1;
    const widthOnly = e.altKey && !e.shiftKey;
    // Scale selected items ONLY in select/lasso mode so already-placed items are never modified while a placement tool is armed
    if (tool === 'select' || tool === 'lasso') {
      const selAtoms = drawing.atoms.filter((a) => selected.includes(a.id));
      const selNotes = drawing.notes.filter((n) => selected.includes(n.id));
      const isMultiOrGroup = selAtoms.length > 0 || selNotes.length > 1;
      if (isMultiOrGroup) {
        // Group / cycle uniform scaling around selection centroid: Shift + wheel only (ignore Alt + wheel so cycles are never stretched)
        if (!widthOnly) {
          e.preventDefault();
          const pts = [...selAtoms, ...selNotes];
          const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
          const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
          commit({
            ...drawing,
            atoms: drawing.atoms.map((a) => selected.includes(a.id)
              ? {
                  ...a,
                  x: cx + (a.x - cx) * factor,
                  y: cy + (a.y - cy) * factor,
                  ...(a.sphereRadius !== undefined ? { sphereRadius: Math.max(8, Math.min(36, Math.round(a.sphereRadius * factor * 10) / 10)) } : {}),
                }
              : a),
            notes: drawing.notes.map((n) => {
              if (!selected.includes(n.id)) return n;
              const baseLen = n.length ?? (ARROW_TOOL_SET.has(n.kind) || n.kind === 'energy_level' ? 92 : undefined);
              const baseStroke = n.strokeWidth ?? (ARROW_TOOL_SET.has(n.kind) ? 1.8 : n.kind === 'energy_level' ? 2.8 : undefined);
              const baseSize = n.size ?? (n.kind === 'plus' ? 9 : n.kind === 'newman_circle' ? 24 : ORBITAL_KIND_SET.has(n.kind) ? getDefaultSymbolSize(n.kind, 28) : undefined);
              return {
                ...n,
                x: cx + (n.x - cx) * factor,
                y: cy + (n.y - cy) * factor,
                ...(baseLen !== undefined ? { length: Math.max(18, Math.min(480, Math.round(baseLen * factor))) } : {}),
                ...(baseStroke !== undefined ? { strokeWidth: Math.max(1, Math.min(8, Math.round(baseStroke * factor * 10) / 10)) } : {}),
                ...(n.width !== undefined ? { width: Math.max(16, Math.min(600, Math.round(n.width * factor))) } : {}),
                ...(n.height !== undefined ? { height: Math.max(14, Math.min(480, Math.round(n.height * factor))) } : {}),
                ...(n.radius !== undefined ? { radius: Math.max(18, Math.min(420, Math.round(n.radius * factor))) } : {}),
                ...(n.cy !== undefined ? { cy: Math.max(8, Math.min(220, Math.round(n.cy * factor))) } : {}),
                ...(baseSize !== undefined ? { size: Math.max(3, Math.min(120, Math.round(baseSize * factor * 10) / 10)) } : {}),
                ...(n.fontSize !== undefined ? { fontSize: Math.max(7, Math.min(72, Math.round(n.fontSize * factor * 10) / 10)) } : {}),
              };
            }),
          });
        }
        return;
      }
      if (selNotes.length === 1) {
        e.preventDefault();
        commit({
          ...drawing,
          notes: drawing.notes.map((n) => {
            if (!selected.includes(n.id)) return n;
            const baseLen = n.length ?? (ARROW_TOOL_SET.has(n.kind) || n.kind === 'energy_level' ? 92 : undefined);
            if (widthOnly) {
              return {
                ...n,
                ...(n.width !== undefined ? { width: Math.max(16, Math.min(600, Math.round(n.width * factor))) } : {}),
                ...(baseLen !== undefined ? { length: Math.max(18, Math.min(480, Math.round(baseLen * factor))) } : {}),
              };
            }
            const baseStroke = n.strokeWidth ?? (ARROW_TOOL_SET.has(n.kind) ? 1.8 : n.kind === 'energy_level' ? 2.8 : undefined);
            const baseSize = n.size ?? (n.kind === 'plus' ? 9 : n.kind === 'newman_circle' ? 24 : ORBITAL_KIND_SET.has(n.kind) ? getDefaultSymbolSize(n.kind, 28) : undefined);
            return {
              ...n,
              ...(baseLen !== undefined ? { length: Math.max(18, Math.min(480, Math.round(baseLen * factor))) } : {}),
              ...(baseStroke !== undefined ? { strokeWidth: Math.max(1, Math.min(8, Math.round(baseStroke * factor * 10) / 10)) } : {}),
              ...(n.width !== undefined ? { width: Math.max(16, Math.min(600, Math.round(n.width * factor))) } : {}),
              ...(n.height !== undefined ? { height: Math.max(14, Math.min(480, Math.round(n.height * factor))) } : {}),
              ...(n.radius !== undefined ? { radius: Math.max(18, Math.min(420, Math.round(n.radius * factor))) } : {}),
              ...(n.cy !== undefined ? { cy: Math.max(8, Math.min(220, Math.round(n.cy * factor))) } : {}),
              ...(baseSize !== undefined ? { size: Math.max(3, Math.min(120, Math.round(baseSize * factor * 10) / 10)) } : {}),
              ...(n.fontSize !== undefined ? { fontSize: Math.max(7, Math.min(72, Math.round(n.fontSize * factor * 10) / 10)) } : {}),
            };
          }),
        });
        return;
      }
    }
    // Scale the armed preview item on the cursor (works identically in both single & continuous placement modes)
    if (ARROW_TOOL_SET.has(tool)) {
      e.preventDefault();
      setArrowLength((len) => Math.max(30, Math.min(360, Math.round(len * factor))));
      if (!widthOnly) {
        setArrowWidth((w) => Math.max(1, Math.min(8, Math.round(w * factor * 10) / 10)));
      }
      return;
    }
    if (ORBITAL_KIND_SET.has(tool)) {
      e.preventDefault();
      setOrbitalSize((s) => Math.max(10, Math.min(80, Math.round(s * factor))));
      return;
    }
    if (SHAPE_TOOL_SET.has(tool)) {
      e.preventDefault();
      setShapeConfig((c) => ({
        ...c,
        width: Math.max(36, Math.min(420, Math.round(c.width * factor))),
        ...(widthOnly ? {} : { height: Math.max(28, Math.min(320, Math.round(c.height * factor))) }),
      }));
      return;
    }
    if (tool === 'highlight_box') {
      e.preventDefault();
      setHighlightBoxConfig((c) => ({
        ...c,
        width: Math.max(40, Math.min(480, Math.round(c.width * factor))),
        ...(widthOnly ? {} : { height: Math.max(30, Math.min(360, Math.round(c.height * factor))) }),
      }));
      return;
    }
    if (tool === 'bracket') {
      e.preventDefault();
      setBracketSize((c) => ({
        w: Math.max(24, Math.min(360, Math.round(c.w * factor))),
        h: widthOnly ? c.h : Math.max(24, Math.min(360, Math.round(c.h * factor))),
      }));
      return;
    }
    if (tool === 'catalytic_cycle' && !widthOnly) {
      e.preventDefault();
      setCycleConfig((c) => ({
        ...c,
        radius: Math.max(70, Math.min(280, Math.round(c.radius * factor))),
      }));
      return;
    }
    if (tool === 'energy_level') {
      e.preventDefault();
      setEnergyLevelConfig((c) => ({ ...c, length: Math.max(32, Math.min(320, Math.round(c.length * factor))) }));
      return;
    }
    if (tool === 'photochem_chip') {
      e.preventDefault();
      setChipFontSize((fs) => Math.max(9, Math.min(42, Math.round(fs * factor))));
      return;
    }
    setPan((p) => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }));
  } else {
    setPan((p) => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }));
  }
}} onTouchStart={(e) => { if (e.touches.length === 2) { const [t1, t2] = [e.touches[0], e.touches[1]]; pinchRef.current = { dist: Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY) || 1, cx: (t1.clientX + t2.clientX) / 2, cy: (t1.clientY + t2.clientY) / 2, startZoom: zoom, startPan: { ...pan } }; } }} onTouchMove={(e) => { if (e.touches.length === 2 && pinchRef.current) { e.preventDefault(); const [t1, t2] = [e.touches[0], e.touches[1]]; const d = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY) || 1; const cx = (t1.clientX + t2.clientX) / 2, cy = (t1.clientY + t2.clientY) / 2; const nextZoom = Math.round(Math.max(30, Math.min(250, pinchRef.current.startZoom * (d / pinchRef.current.dist)))); setZoom(nextZoom); setPan({ x: pinchRef.current.startPan.x + (cx - pinchRef.current.cx), y: pinchRef.current.startPan.y + (cy - pinchRef.current.cy) }); } }} onTouchEnd={(e) => { if (e.touches.length < 2) pinchRef.current = null; }} onContextMenu={handleCanvasContextMenu}>
          {gridMode === 'dots' && <><defs><pattern id="dots" width={40 * (gridScale / 100)} height={40 * (gridScale / 100)} patternUnits="userSpaceOnUse"><circle cx="1.5" cy="1.5" r="1.2" fill={documentStyle.darkCanvas ? '#94a3b8' : '#64748b'} fillOpacity={gridContrast / 100}/></pattern></defs><rect width="100%" height="100%" fill="url(#dots)" pointerEvents="none"/></>}
          {gridMode === 'hex' && <><defs><pattern id="hexgrid" width={HEX_W.toFixed(3)} height={HEX_H} patternUnits="userSpaceOnUse" patternTransform={`translate(${pan.x} ${pan.y}) scale(${(zoom / 100) * (gridScale / 100)}) rotate(${gridAngle})`}><path d={`M${(HEX_W / 2).toFixed(3)} 0 V${activeBondLen * 0.5} L${HEX_W.toFixed(3)} ${activeBondLen} V${activeBondLen * 2} L${(HEX_W / 2).toFixed(3)} ${activeBondLen * 2.5} V${HEX_H} M${(HEX_W / 2).toFixed(3)} ${activeBondLen * 0.5} L0 ${activeBondLen} V${activeBondLen * 2} L${(HEX_W / 2).toFixed(3)} ${activeBondLen * 2.5}`} fill="none" stroke={documentStyle.darkCanvas ? '#94a3b8' : '#64748b'} strokeOpacity={gridContrast / 100} strokeWidth="1"/></pattern></defs><rect width="100%" height="100%" fill="url(#hexgrid)" pointerEvents="none"/></>}
          <g transform={`translate(${pan.x} ${pan.y}) scale(${zoom / 100})`}>
            {tracingImage && (() => {
              const tw = tracingImage.width * (tracingImage.scale / 100);
              const th = tracingImage.height * (tracingImage.scale / 100);
              const hw = tw / 2, hh = th / 2;
              return (
                <g className="tracing-underlay" transform={`translate(${tracingImage.x} ${tracingImage.y}) rotate(${tracingImage.angle})`}>
                  <image href={tracingImage.url} x={-hw} y={-hh} width={tw} height={th} opacity={tracingImage.opacity} preserveAspectRatio="xMidYMid meet" pointerEvents={tracingImage.locked ? 'none' : 'auto'} style={{ cursor: tracingImage.locked ? undefined : 'grab' }} onPointerDown={(e) => {
                    if (tracingImage.locked) return;
                    e.stopPropagation();
                    const p = point(e);
                    tracingDragRef.current = { mode: 'move', startPt: p, origX: tracingImage.x, origY: tracingImage.y, origScale: tracingImage.scale, origAngle: tracingImage.angle, startDist: 1, startAng: 0 };
                    (e.currentTarget as SVGElement).setPointerCapture?.(e.pointerId);
                  }}/>
                  {!tracingImage.locked && (
                    <g>
                      <rect x={-hw} y={-hh} width={tw} height={th} fill="none" stroke={accentColor} strokeWidth="1.5" strokeDasharray="6 4" pointerEvents="none"/>
                      <line x1="0" y1={-hh} x2="0" y2={-hh - 26} stroke={accentColor} strokeWidth="1.5" pointerEvents="none"/>
                      <circle cx="0" cy={-hh - 28} r="6.5" fill="#fff" stroke={accentColor} strokeWidth="1.8" style={{ cursor: 'grab' }} onPointerDown={(e) => {
                        e.stopPropagation();
                        const p = point(e);
                        tracingDragRef.current = { mode: 'rotate', startPt: p, origX: tracingImage.x, origY: tracingImage.y, origScale: tracingImage.scale, origAngle: tracingImage.angle, startDist: 1, startAng: Math.atan2(p.y - tracingImage.y, p.x - tracingImage.x) };
                        (e.currentTarget as SVGElement).setPointerCapture?.(e.pointerId);
                      }}/>
                      {[[-hw, -hh, 'nwse-resize'], [hw, -hh, 'nesw-resize'], [-hw, hh, 'nesw-resize'], [hw, hh, 'nwse-resize']].map(([cx, cy, cur], idx) => (
                        <rect key={idx} x={(cx as number) - 5} y={(cy as number) - 5} width="10" height="10" rx="2" fill="#fff" stroke={accentColor} strokeWidth="1.8" style={{ cursor: cur as string }} onPointerDown={(e) => {
                          e.stopPropagation();
                          const p = point(e);
                          tracingDragRef.current = { mode: 'scale', startPt: p, origX: tracingImage.x, origY: tracingImage.y, origScale: tracingImage.scale, origAngle: tracingImage.angle, startDist: Math.max(12, Math.hypot(p.x - tracingImage.x, p.y - tracingImage.y)), startAng: 0 };
                          (e.currentTarget as SVGElement).setPointerCapture?.(e.pointerId);
                        }}/>
                      ))}
                    </g>
                  )}
                </g>
              );
            })()}
            {drawing.notes.filter((n) => n.kind === 'highlight_box' || SHAPE_TOOL_SET.has(n.kind)).map((note) => {
              const isHighlight = note.kind === 'highlight_box';
              const def = getNoteDefaultBox(note.kind);
              const w = note.width ?? def.w, h = note.height ?? def.h;
              const defaultShapeCol = isHighlight ? '#3b82f6' : (documentStyle.darkCanvas ? '#e8edf5' : '#252d3b');
              const sel = selected.includes(note.id);
              const col = (sel && ctxHoverColor !== null) ? (ctxHoverColor || defaultShapeCol) : (note.color ?? defaultShapeCol);
              const strokeCol = (sel && ctxHoverColor === null) ? accentColor : col;
              const fillOp = note.fillOpacity ?? (isHighlight ? 0.14 : 0.1);
              const rx = note.cornerRadius ?? (note.kind === 'shape_rounded' ? h / 2 : note.kind === 'shape_rect' ? 6 : 10);
              const dash = (note.borderStyle ?? (isHighlight ? 'dashed' : 'solid')) === 'dashed' ? '5 3' : undefined;
              const sw = sel ? Math.max(2, (note.strokeWidth ?? 1.5) + 0.4) : (note.strokeWidth ?? (isHighlight ? 1.4 : 1.7));
              const lp = note.labelPos ?? 'top';
              const fs = note.fontSize ?? (isHighlight ? 11 : 12.5);
              const lines = note.text ? note.text.split('\n') : [];
              const lineH = fs * 1.28;
              const hw = w / 2, hh = h / 2;
              const yCenterOff = note.kind === 'shape_triangle' ? hh * 0.25 : note.kind === 'shape_callout' ? -Math.min(18, h * 0.28) / 2 : 0;
              const startY = isHighlight
                ? (lp === 'bottom' ? hh + 14 : lp === 'inside' ? -hh + 16 : -hh - 6)
                : yCenterOff - ((lines.length - 1) * lineH) / 2 + fs * 0.34;
              const ang = note.angle ?? 0;
              return (
                <g key={note.id} data-export-id={note.id} {...(sel ? { 'data-export-selected': '1', 'data-export-color': col, 'data-export-sw': String(note.strokeWidth ?? (isHighlight ? 1.4 : 1.7)) } : {})} transform={`translate(${note.x} ${note.y})${ang ? ` rotate(${ang})` : ''}`} className={`note-mark ${sel ? 'selected-note' : ''}`} onPointerDown={(e) => handlePointerDown(e, undefined, note)} onDoubleClick={(e) => { e.stopPropagation(); setEditingNote(note); }} onClick={(e) => { e.stopPropagation(); if (tool === 'erase') commit({ ...drawing, notes: drawing.notes.filter((n) => n.id !== note.id) }); else setSelected([note.id]); }}>
                  {note.kind === 'shape_ellipse' ? (
                    <ellipse cx="0" cy="0" rx={hw} ry={hh} fill={col} fillOpacity={fillOp} stroke={strokeCol} strokeWidth={sw} strokeDasharray={dash}/>
                  ) : note.kind === 'shape_diamond' ? (
                    <polygon points={`0,${-hh} ${hw},0 0,${hh} ${-hw},0`} fill={col} fillOpacity={fillOp} stroke={strokeCol} strokeWidth={sw} strokeDasharray={dash} strokeLinejoin="round"/>
                  ) : note.kind === 'shape_triangle' ? (
                    <polygon points={`0,${-hh} ${hw},${hh} ${-hw},${hh}`} fill={col} fillOpacity={fillOp} stroke={strokeCol} strokeWidth={sw} strokeDasharray={dash} strokeLinejoin="round"/>
                  ) : note.kind === 'shape_callout' ? (
                    <path d={buildCalloutPathD(w, h, rx, Boolean(note.flip))} fill={col} fillOpacity={fillOp} stroke={strokeCol} strokeWidth={sw} strokeDasharray={dash} strokeLinejoin="round"/>
                  ) : (
                    <rect x={-hw} y={-hh} width={w} height={h} rx={Math.min(hw, hh, note.kind === 'shape_rounded' ? hh : rx)} fill={col} fillOpacity={fillOp} stroke={strokeCol} strokeWidth={sw} strokeDasharray={dash}/>
                  )}
                  {lines.length > 0 && (
                    <text x="0" y={startY} textAnchor="middle" style={{ fill: col, fontSize: fs, fontWeight: isHighlight ? 700 : 600, stroke: 'none' }}>
                      {lines.map((ln, idx) => <tspan key={idx} x="0" dy={idx === 0 ? 0 : lineH}>{withChemicalSubscripts(ln)}</tspan>)}
                    </text>
                  )}
                </g>
              );
            })}
            {drawing.bonds.map(renderBond)}
            {drawing.notes.filter((n) => n.kind !== 'highlight_box' && !SHAPE_TOOL_SET.has(n.kind)).map((note) => {
              const len = note.length ?? 92;
              const half = len / 2;
              const sw = note.strokeWidth ?? 1.8;
              const ak = Math.max(0.55, Math.min(3.5, sw / 1.8));
              const ah = 8 * ak;
              const aw = 5 * ak;
              const eqGap = 4 * ak;
              const ang = note.angle ?? 0;
              const sel = selected.includes(note.id);
              const defaultNoteCol = documentStyle.darkCanvas ? '#e8edf5' : '#252d3b';
              const strokeCol = (sel && ctxHoverColor !== null) ? (ctxHoverColor || defaultNoteCol) : sel ? accentColor : (note.color ?? defaultNoteCol);
              const wavyPath = () => {
                const segs = 8;
                const amp = 5 * ak;
                let d = `M${-half} 0`;
                for (let i = 1; i <= segs; i += 1) {
                  const x1 = -half + (len * (i - 0.5)) / segs;
                  const x2 = -half + (len * i) / segs;
                  const y1 = i % 2 === 0 ? -amp : amp;
                  d += ` Q${x1.toFixed(1)} ${y1.toFixed(1)} ${x2.toFixed(1)} 0`;
                }
                return d;
              };
              return (
                <g key={note.id} data-export-id={note.id} {...(sel ? { 'data-export-selected': '1', 'data-export-color': note.color ?? (documentStyle.darkCanvas ? '#e8edf5' : '#252d3b') } : {})} transform={`translate(${note.x} ${note.y})`} className={`note-mark ${sel ? 'selected-note' : ''}`} style={{ stroke: strokeCol, color: strokeCol, cursor: tool === 'select' ? 'grab' : undefined }} onPointerDown={(e) => handlePointerDown(e, undefined, note)} onDoubleClick={(e) => { e.stopPropagation(); if (note.kind === 'latex') setLatexModal({ noteId: note.id, x: note.x, y: note.y, tex: note.text ?? '', fontSize: note.fontSize ?? 18, color: note.color ?? '' }); else if (note.kind === 'text') setTextModal({ noteId: note.id, x: note.x, y: note.y, text: note.text ?? '', fontFamily: note.fontFamily ?? documentStyle.font, fontSize: note.fontSize ?? 16, bold: Boolean(note.bold), italic: Boolean(note.italic), underline: Boolean(note.underline), textAlign: note.textAlign ?? 'start', color: note.color ?? '' }); else setEditingNote(note); }} onClick={(e) => { e.stopPropagation(); if (tool === 'erase') commit({ ...drawing, notes: drawing.notes.filter((n) => n.id !== note.id) }); else setSelected([note.id]); }}>
                  <g transform={ang ? `rotate(${ang})` : undefined} strokeWidth={ARROW_TOOL_SET.has(note.kind) ? sw : undefined}>
                    {note.kind === 'arrow' && <><line x1={-half} y1="0" x2={half} y2="0" stroke="transparent" strokeWidth={Math.max(14, 10 * ak)}/><line x1={-half} y1="0" x2={half} y2="0"/><path d={`M${(half - ah).toFixed(1)} ${(-aw).toFixed(1)} L${half.toFixed(1)} 0 L${(half - ah).toFixed(1)} ${aw.toFixed(1)}`}/></>}
                    {note.kind === 'hv_arrow' && <><line x1={-half} y1="0" x2={half} y2="0" stroke="transparent" strokeWidth={Math.max(14, 10 * ak)}/><line x1={-half} y1="0" x2={half} y2="0"/><path d={`M${(half - ah).toFixed(1)} ${(-aw).toFixed(1)} L${half.toFixed(1)} 0 L${(half - ah).toFixed(1)} ${aw.toFixed(1)}`}/></>}
                    {note.kind === 'dashed_arrow' && <><line x1={-half} y1="0" x2={half} y2="0" stroke="transparent" strokeWidth={Math.max(14, 10 * ak)}/><line x1={-half} y1="0" x2={half} y2="0" strokeDasharray={`${(5 * ak).toFixed(1)} ${(4 * ak).toFixed(1)}`}/><path d={`M${(half - ah).toFixed(1)} ${(-aw).toFixed(1)} L${half.toFixed(1)} 0 L${(half - ah).toFixed(1)} ${aw.toFixed(1)}`}/></>}
                    {note.kind === 'nonrad_arrow' && <><line x1={-half} y1="0" x2={half} y2="0" stroke="transparent" strokeWidth={Math.max(14, 10 * ak)}/><path d={wavyPath()}/><path d={`M${(half - 7 * ak).toFixed(1)} ${(-aw).toFixed(1)} L${half.toFixed(1)} 0 L${(half - 7 * ak).toFixed(1)} ${aw.toFixed(1)}`}/></>}
                    {note.kind === 'equilibrium' && <><line x1={-half} y1="0" x2={half} y2="0" stroke="transparent" strokeWidth={Math.max(16, 12 * ak)}/><path d={`M${-half} ${(-eqGap).toFixed(1)} H${half} l${(-ah).toFixed(1)} ${(-aw).toFixed(1)} M${half} ${eqGap.toFixed(1)} H${-half} l${ah.toFixed(1)} ${aw.toFixed(1)}`}/></>}
                    {note.kind === 'equilibrium_fwd' && (() => {
                      const sh = half * 0.55;
                      const sah = 7 * ak, saw = 4.5 * ak;
                      return <>
                        <line x1={-half} y1="0" x2={half} y2="0" stroke="transparent" strokeWidth={Math.max(16, 12 * ak)}/>
                        {note.flip
                          ? <path d={`M${-sh} ${(-eqGap).toFixed(1)} H${sh} l${(-sah).toFixed(1)} ${(-saw).toFixed(1)} M${half} ${eqGap.toFixed(1)} H${-half} l${ah.toFixed(1)} ${aw.toFixed(1)}`}/>
                          : <path d={`M${-half} ${(-eqGap).toFixed(1)} H${half} l${(-ah).toFixed(1)} ${(-aw).toFixed(1)} M${sh} ${eqGap.toFixed(1)} H${-sh} l${sah.toFixed(1)} ${saw.toFixed(1)}`}/>
                        }
                      </>;
                    })()}
                    {note.kind === 'resonance' && <><line x1={-half} y1="0" x2={half} y2="0" stroke="transparent" strokeWidth={Math.max(14, 10 * ak)}/><line x1={-half} y1="0" x2={half} y2="0"/><path d={`M${(half - ah).toFixed(1)} ${(-aw).toFixed(1)} L${half.toFixed(1)} 0 L${(half - ah).toFixed(1)} ${aw.toFixed(1)} M${(-half + ah).toFixed(1)} ${(-aw).toFixed(1)} L${(-half).toFixed(1)} 0 L${(-half + ah).toFixed(1)} ${aw.toFixed(1)}`}/></>}
                    {note.kind === 'no_reaction' && <><line x1={-half} y1="0" x2={half} y2="0" stroke="transparent" strokeWidth={Math.max(14, 10 * ak)}/><line x1={-half} y1="0" x2={half} y2="0"/><path d={`M${(half - ah).toFixed(1)} ${(-aw).toFixed(1)} L${half.toFixed(1)} 0 L${(half - ah).toFixed(1)} ${aw.toFixed(1)} M${(-5 * ak).toFixed(1)} ${(-6 * ak).toFixed(1)} L${(5 * ak).toFixed(1)} ${(6 * ak).toFixed(1)} M${(5 * ak).toFixed(1)} ${(-6 * ak).toFixed(1)} L${(-5 * ak).toFixed(1)} ${(6 * ak).toFixed(1)}`}/></>}
                    {note.kind === 'dipole_arrow' && <><line x1={-half} y1="0" x2={half} y2="0" stroke="transparent" strokeWidth={Math.max(14, 10 * ak)}/><line x1={-half} y1="0" x2={half} y2="0"/><path d={`M${(half - ah).toFixed(1)} ${(-aw).toFixed(1)} L${half.toFixed(1)} 0 L${(half - ah).toFixed(1)} ${aw.toFixed(1)} M${(-half + 10 * ak).toFixed(1)} ${(-6 * ak).toFixed(1)} V${(6 * ak).toFixed(1)}`}/></>}
                    {note.kind === 'retro' && <><line x1={-half} y1="0" x2={half} y2="0" stroke="transparent" strokeWidth={Math.max(16, 12 * ak)}/><line x1={half} y1={-3 * ak} x2={-half + 6 * ak} y2={-3 * ak}/><line x1={half} y1={3 * ak} x2={-half + 6 * ak} y2={3 * ak}/><path d={`M${(-half + 10 * ak).toFixed(1)} ${(-7 * ak).toFixed(1)} L${(-half).toFixed(1)} 0 L${(-half + 10 * ak).toFixed(1)} ${(7 * ak).toFixed(1)}`}/></>}
                    {note.kind === 'energy_level' && <><line x1={-half} y1="0" x2={half} y2="0" stroke="transparent" strokeWidth="14"/><line x1={-half} y1="0" x2={half} y2="0" strokeWidth={note.strokeWidth ?? 2.8} strokeDasharray={note.borderStyle === 'dashed' ? '5 4' : undefined}/></>}
                    {note.kind === 'plus' && (() => {
                      const pr = note.size ?? 9;
                      const psw = note.strokeWidth ?? Math.max(1.6, Math.round(pr * 0.2 * 10) / 10);
                      return <><circle r={Math.max(11, pr + 2)} fill="transparent" stroke="none"/><path d={`M${-pr} 0h${pr * 2}M0 ${-pr}V${pr}`} strokeWidth={psw}/></>;
                    })()}
                    {note.kind === 'bracket' && (() => {
                      const bw = note.width ?? 52, bh = note.height ?? 52;
                      const hw = bw / 2, hh = bh / 2;
                      const lip = Math.max(6, Math.min(18, bw * 0.18));
                      return <>
                        <rect x={-hw - 4} y={-hh - 4} width={bw + 8} height={bh + 8} fill="transparent" stroke="none"/>
                        <path strokeWidth={note.strokeWidth ?? 1.8} d={`M${(-hw + lip).toFixed(1)} ${(-hh).toFixed(1)} H${(-hw).toFixed(1)} V${hh.toFixed(1)} H${(-hw + lip).toFixed(1)} M${(hw - lip).toFixed(1)} ${(-hh).toFixed(1)} H${hw.toFixed(1)} V${hh.toFixed(1)} H${(hw - lip).toFixed(1)}`}/>
                        {note.text && <text x={hw + 5} y={-hh + 4} textAnchor="start" className="polymer-subscript" style={{ fill: strokeCol, fontSize: note.fontSize ?? Math.max(9, Math.round(documentStyle.labelSize * 0.36)), fontFamily: note.fontFamily ?? documentStyle.font, fontWeight: styleMetrics.fontWeight }}>{withChemicalSubscripts(note.text)}</text>}
                      </>;
                    })()}
                    {note.kind === 'polymer' && (() => {
                      const bw = note.width ?? 64, bh = note.height ?? 60;
                      const hw = bw / 2, hh = bh / 2;
                      const lip = Math.max(7, Math.min(18, bw * 0.18));
                      const sub = note.subscript ?? 'n';
                      const fs = note.fontSize ?? Math.max(9, Math.round(documentStyle.labelSize * 0.36));
                      const subY = hh + Math.max(7, Math.round(fs * 0.72));
                      return <>
                        <rect x={-hw - 4} y={-hh - 4} width={bw + 18} height={bh + subY - hh + 8} fill="transparent" stroke="none"/>
                        <path strokeWidth={note.strokeWidth ?? 1.8} d={`M${(-hw + lip).toFixed(1)} ${(-hh).toFixed(1)} H${(-hw).toFixed(1)} V${hh.toFixed(1)} H${(-hw + lip).toFixed(1)} M${(hw - lip).toFixed(1)} ${(-hh).toFixed(1)} H${hw.toFixed(1)} V${hh.toFixed(1)} H${(hw - lip).toFixed(1)}`}/>
                        {sub !== '' && <text x={hw + 5} y={subY} textAnchor="start" className="polymer-subscript" style={{ fill: strokeCol, fontSize: fs, fontFamily: note.fontFamily ?? documentStyle.font, fontWeight: styleMetrics.fontWeight }}>{sub}</text>}
                      </>;
                    })()}
                    {(note.kind === 'curved' || note.kind === 'fishhook') && (() => {
                      const g = getElectronArrowGeometry(len, Boolean(note.flip), note.cy && note.cy >= 8 && note.cy <= 220 ? note.cy : undefined, note.kind === 'fishhook');
                      return <><path d={g.pathD} fill="none" stroke="transparent" strokeWidth="14"/><path d={g.pathD} fill="none"/><path d={g.headD} fill="none"/></>;
                    })()}
                    {note.kind === 'arc_arrow' && (() => {
                      const R = note.radius ?? 115;
                      const S = Math.max(12, Math.min(320, note.sweepDeg ?? 75));
                      const h = ((S / 2) * Math.PI) / 180;
                      const fl = note.flip ? -1 : 1;
                      const x1 = -R * Math.sin(h), y1 = R * (1 - Math.cos(h)) * fl;
                      const x2 = R * Math.sin(h), y2 = y1;
                      const tx = Math.cos(h), ty = Math.sin(h) * fl;
                      const nx = -ty, ny = tx;
                      const sweepFlag = fl > 0 ? 1 : 0;
                      const arcD = `M${x1.toFixed(1)} ${y1.toFixed(1)} A${R} ${R} 0 ${S > 180 ? 1 : 0} ${sweepFlag} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
                      const headD = `M${(x2 - tx * 9 - nx * 5).toFixed(1)} ${(y2 - ty * 9 - ny * 5).toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)} L${(x2 - tx * 9 + nx * 5).toFixed(1)} ${(y2 - ty * 9 + ny * 5).toFixed(1)}`;
                      return <><path d={arcD} fill="none" stroke="transparent" strokeWidth="14"/><path d={arcD} fill="none"/><path d={headD} fill="none"/></>;
                    })()}
                    {note.kind === 'arc_converge' && (() => {
                      const fl = note.flip ? -1 : 1;
                      const x0 = -len * 0.82, y0 = -len * 0.56 * fl;
                      const x2 = len * 0.34;
                      const pathD = `M${x0.toFixed(1)} ${y0.toFixed(1)} C${(-len * 0.58).toFixed(1)} ${(-len * 0.08 * fl).toFixed(1)} ${(-len * 0.22).toFixed(1)} 0 ${x2.toFixed(1)} 0`;
                      const headD = `M${(x2 - 8).toFixed(1)} -5 L${x2.toFixed(1)} 0 L${(x2 - 8).toFixed(1)} 5`;
                      return <><path d={pathD} fill="none" stroke="transparent" strokeWidth="14"/><path d={pathD} fill="none"/><path d={headD} fill="none"/></>;
                    })()}
                    {note.kind === 'arc_inout' && (() => {
                      const g = getArcInOutGeometry(len, Boolean(note.flip));
                      return <><path d={g.arcD} fill="none" stroke="transparent" strokeWidth="14"/><path d={g.arcD} fill="none"/><path d={g.headD} fill="none"/></>;
                    })()}
                    {note.kind === 'newman_circle' && <circle cx="0" cy="0" r={note.size ?? 24} fill="none" strokeWidth={documentStyle.bondWidth}/>}
                    {ORBITAL_KIND_SET.has(note.kind) && renderOrbitalSvg(note.kind, strokeCol, note.size ?? 28, Boolean(note.showSigns), documentStyle.bondWidth)}
                  </g>
                  {note.kind === 'energy_level' && note.text && (() => {
                    const onLeft = note.labelPos === 'left';
                    return <text x={onLeft ? -half - 8 : half + 8} y="4" textAnchor={onLeft ? 'end' : 'start'} style={{ fill: strokeCol, fontSize: note.fontSize ?? 13, fontWeight: 700, stroke: 'none' }}>{withChemicalSubscripts(note.text)}</text>;
                  })()}
                  {note.topText && (() => {
                    const normAng = ((ang % 360) + 360) % 360;
                    const isDown = normAng === 90;
                    const isUp = normAng === 270;
                    const arrowLabelSize = Math.max(12, Math.round(documentStyle.labelSize * 0.85));
                    const gapY = Math.max(10, Math.round(arrowLabelSize * 0.65));
                    return <text x={isDown ? 14 : isUp ? -14 : 0} y={(isDown || isUp) ? Math.round(arrowLabelSize * 0.32) : -gapY} textAnchor={isDown ? 'start' : isUp ? 'end' : 'middle'} style={{ fill: strokeCol, fontFamily: documentStyle.font, fontSize: arrowLabelSize, fontWeight: 600, stroke: 'none' }}>{withChemicalSubscripts(note.topText)}</text>;
                  })()}
                  {note.bottomText && (() => {
                    const arrowLabelSize = Math.max(12, Math.round(documentStyle.labelSize * 0.85));
                    const gapY = Math.max(16, Math.round(arrowLabelSize * 1.15));
                    return <text x="0" y={gapY} textAnchor="middle" style={{ fill: strokeCol, fontFamily: documentStyle.font, fontSize: arrowLabelSize, fontWeight: 500, stroke: 'none' }}>{withChemicalSubscripts(note.bottomText)}</text>;
                  })()}
                  {note.kind === 'text' && (() => {
                    const fs = note.fontSize ?? 16;
                    const lines = (note.text ?? '').split('\n');
                    return (
                      <text x="0" y="0" textAnchor={note.textAlign ?? 'start'} style={{ fill: strokeCol, fontFamily: note.fontFamily ?? documentStyle.font, fontSize: fs, fontWeight: note.bold ? 700 : 500, fontStyle: note.italic ? 'italic' : 'normal', textDecoration: note.underline ? 'underline' : 'none', stroke: 'none' }}>
                        {lines.map((line, idx) => (
                          <tspan key={idx} x="0" dy={idx === 0 ? 0 : fs * 1.35}>
                            {renderRichTextSpans(line)}
                          </tspan>
                        ))}
                      </text>
                    );
                  })()}
                  {note.kind === 'latex' && (() => {
                    const res = getCachedLatexSvg(note.text ?? '');
                    if (!res || !res.innerSvg) {
                      return <text x="0" y="0" textAnchor="middle" style={{ fill: strokeCol, fontSize: 12, stroke: 'none' }}>{note.text ?? 'LaTeX…'}</text>;
                    }
                    const exPx = (note.fontSize ?? 18) * 0.52;
                    const w = Math.max(20, res.widthEx * exPx);
                    const h = Math.max(14, res.heightEx * exPx);
                    return (
                      <g stroke="none">
                        <rect className="selection-box" x={-w / 2 - 4} y={-h / 2 - 4} width={w + 8} height={h + 8} rx="4" fill="transparent" stroke={sel ? accentColor : 'none'} strokeWidth="1.1" strokeDasharray="4 3"/>
                        <svg x={-w / 2} y={-h / 2} width={w} height={h} viewBox={res.viewBox} style={{ color: strokeCol, overflow: 'visible' }} dangerouslySetInnerHTML={{ __html: res.innerSvg }}/>
                      </g>
                    );
                  })()}
                </g>
              );
            })}
            {drawing.atoms.map((atom) => {
              const invalid = fallbackProperties.invalid.includes(atom.id);
              const disp = atomDisplayMap.get(atom.id);
              const isSelAtom = selected.includes(atom.id);
              const defaultAtomInk = documentStyle.darkCanvas ? '#e8edf5' : (cpkMode ? '#273142' : '#000000');
              const defaultAtomFill = (isSelAtom && ctxHoverColor !== null) ? (ctxHoverColor || defaultAtomInk) : (atom.color ?? defaultAtomInk);
              const dec = (atom.charge || atom.excited || atom.partialCharge || atom.radical || atom.lonePair)
                ? getDecoratorOffset(atom, drawing.bonds, atomMap, disp?.hidden ? '' : (disp?.text ?? ''))
                : { x: 10, y: -10 };
              const isMultiChar = Boolean(disp && !disp.hidden && disp.text.length > 1);
              const labelAnchor = atom.sphere ? 'middle' : !isMultiChar ? 'middle' : disp?.hOnLeft ? 'end' : 'start';
              const labelShiftX = atom.sphere ? 0 : !isMultiChar ? 0 : (disp?.hOnLeft ? 1 : -1) * (documentStyle.labelSize * 0.35);
              const sphereR = atom.sphere ? (atom.sphereRadius ?? DEFAULT_SPHERE_RADIUS) : 0;
              const sphereCols = atom.sphere ? getSphereColors(atom.sphereColor ?? atom.color, documentStyle.darkCanvas) : null;
              const showSphereLabel = Boolean(atom.sphere && atom.showLabel && disp && !disp.hidden);
              return <g key={atom.id} data-export-id={atom.id} className={`atom ${selected.includes(atom.id) ? 'selected' : ''}`} transform={`translate(${atom.x} ${atom.y})`} onPointerDown={(e) => handlePointerDown(e, atom)} onDoubleClick={(e) => { e.stopPropagation(); setInlineLabel({ atomId: atom.id, value: atom.element === 'C' ? '' : atom.element }); }} onMouseEnter={() => setHovered(atom.id)} onMouseLeave={() => setHovered(null)}>
              {atom.highlight && <circle r={atom.sphere ? sphereR + 5 : 17} fill={atom.highlight} fillOpacity="0.26" pointerEvents="none"/>}
              {invalid && !atom.sphere && <rect x="-11" y="-11" width="22" height="22" rx="4" fill="none" stroke="#dc5a5a" strokeWidth="1.3"/>}
              {atom.sphere && sphereCols && <circle className="substituent-sphere" r={sphereR} fill={sphereCols.fill} stroke={sphereCols.stroke} strokeWidth={Math.max(1.2, documentStyle.bondWidth * 0.95)}/>}
              <circle className="atom-hit" r={atom.sphere ? Math.max(13, sphereR + 2) : 13} fill="transparent"/><circle className="atom-focus" r={atom.sphere ? sphereR + 3 : 14} fill="none" stroke={selected.includes(atom.id) ? accentColor : hovered === atom.id ? `${accentColor}77` : 'transparent'} strokeWidth="1.5"/>
              {((!atom.sphere && disp && !disp.hidden) || showSphereLabel) && disp && <text x={labelShiftX} className="element-label" style={{ fill: atom.sphere && sphereCols ? sphereCols.text : defaultAtomFill, fontFamily: documentStyle.font, fontSize: atom.sphere ? Math.min(documentStyle.labelSize, sphereR * 0.92) : documentStyle.labelSize, fontWeight: styleMetrics.fontWeight }} textAnchor={labelAnchor} dominantBaseline="central">{renderColoredChemicalLabel(atom.sphere ? atom.element : disp.text, !atom.sphere && cpkMode && !atom.color, atom.sphere && sphereCols ? sphereCols.text : defaultAtomFill)}</text>}
              {cipEnabled && atom.cip && <text x="12" y="12" className="cip-label">({atom.cip})</text>}
              {atom.charge && (() => {
                const isCircled = atom.chargeCircled !== undefined ? atom.chargeCircled : Boolean(documentStyle.circledCharges);
                const absCh = Math.abs(atom.charge);
                const chTxt = `${absCh > 1 ? absCh : ''}${atom.charge > 0 ? '+' : '−'}`;
                const chFill = atom.color ?? defaultAtomFill;
                if (isCircled) {
                  const bgCol = documentStyle.canvasBg ?? (documentStyle.darkCanvas ? '#20222c' : '#ffffff');
                  if (absCh === 1) {
                    const cr = getDefaultSymbolSize('charge_plus_circle') * 0.85;
                    const arm = cr * 0.55;
                    const lineW = Math.max(1, cr * 0.19);
                    return (
                      <g>
                        <circle cx={dec.x} cy={dec.y} r={cr} fill={bgCol} stroke={chFill} strokeWidth={lineW}/>
                        <line x1={dec.x - arm} y1={dec.y} x2={dec.x + arm} y2={dec.y} stroke={chFill} strokeWidth={lineW} strokeLinecap="round"/>
                        {atom.charge > 0 && <line x1={dec.x} y1={dec.y - arm} x2={dec.x} y2={dec.y + arm} stroke={chFill} strokeWidth={lineW} strokeLinecap="round"/>}
                      </g>
                    );
                  }
                  const cr = 10.5;
                  return (
                    <g>
                      <circle cx={dec.x} cy={dec.y} r={cr} fill={bgCol} stroke={chFill} strokeWidth="1.6"/>
                      <text x={dec.x} y={dec.y} textAnchor="middle" dominantBaseline="central" style={{ fill: chFill, fontFamily: documentStyle.font, fontSize: 12, fontWeight: 700, stroke: 'none' }}>{chTxt}</text>
                    </g>
                  );
                }
                const plainSize = absCh > 1 ? Math.max(14, getDefaultSymbolSize('charge_plus') - 3) : getDefaultSymbolSize('charge_plus');
                return <text x={dec.x} y={dec.y} textAnchor="middle" dominantBaseline="central" className="charge-label" style={{ fill: chFill, fontSize: plainSize, fontWeight: 700 }}>{chTxt}</text>;
              })()}
              {atom.excited && <text x={dec.x} y={dec.y} textAnchor="middle" dominantBaseline="central" className="excited-star" style={{ fill: atom.color ?? defaultAtomFill, fontSize: getDefaultSymbolSize('excited_star'), fontWeight: 800 }}>*</text>}
              {atom.partialCharge && <text x={dec.x} y={dec.y} textAnchor="middle" dominantBaseline="central" className={`partial-charge ${atom.partialCharge === 'δ+' ? 'pos' : 'neg'}`} style={{ fontSize: getDefaultSymbolSize('partial_plus'), fontWeight: 700 }}>{atom.partialCharge}</text>}
              {atom.radical && <circle cx={dec.x} cy={dec.y} r={Math.max(2.5, getDefaultSymbolSize('radical'))} fill={defaultAtomFill}/>}{atom.lonePair && (() => { const lpSz = getDefaultSymbolSize('lone_pair'); const sp = Math.max(3, lpSz * 0.5); const dr = Math.max(1.8, lpSz * 0.27); return <><circle cx={dec.x - sp} cy={dec.y} r={dr} fill={defaultAtomFill}/><circle cx={dec.x + sp} cy={dec.y} r={dr} fill={defaultAtomFill}/></>; })()}
              {inlineLabel?.atomId === atom.id && <foreignObject x="-48" y="-14" width="96" height="28"><input className="inline-atom-label" value={inlineLabel.value} autoFocus onChange={(e) => setInlineLabel({ atomId: atom.id, value: e.target.value })} onBlur={() => { const value = inlineLabel.value.trim(); if (value) commit({ ...drawing, atoms: drawing.atoms.map((a) => a.id === atom.id ? { ...a, element: value, showLabel: (value === 'C' || a.sphere) ? true : undefined } : a) }); else if (atom.element === 'C' && atom.showLabel) commit({ ...drawing, atoms: drawing.atoms.map((a) => a.id === atom.id ? { ...a, showLabel: false } : a) }); else if (atom.sphere && atom.showLabel) commit({ ...drawing, atoms: drawing.atoms.map((a) => a.id === atom.id ? { ...a, showLabel: false } : a) }); setInlineLabel(null); }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur(); }}/></foreignObject>}
            </g>;
            })}
            {selectionBounds && (tool === 'select' || tool === 'lasso') && (
              <g className="selection-rot-handle">
                <rect
                  x={selectionBounds.minX - 16}
                  y={selectionBounds.minY - 16}
                  width={selectionBounds.maxX - selectionBounds.minX + 32}
                  height={selectionBounds.maxY - selectionBounds.minY + 32}
                  rx="6"
                  fill={accentColor}
                  fillOpacity="0.06"
                  stroke={accentColor}
                  strokeWidth="1.2"
                  strokeDasharray="4 3"
                  style={{ cursor: 'move' }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (drag?.sticky) { finishStickyDrag(e.button === 2); return; }
                    const p = point(e);
                    dragSnapshot.current = drawing;
                    movedPointer.current = false;
                    setDrag({ id: selected[0] ?? 'sel-box', x: p.x, y: p.y, startX: p.x, startY: p.y });
                    (e.currentTarget as SVGElement).setPointerCapture?.(e.pointerId);
                  }}
                  onDoubleClick={(e) => {
                    if (selected.length !== 1) return;
                    const hitN = drawing.notes.find((n) => n.id === selected[0]);
                    if (!hitN || hitN.kind === 'newman_circle') return;
                    e.stopPropagation();
                    if (hitN.kind === 'latex') setLatexModal({ noteId: hitN.id, x: hitN.x, y: hitN.y, tex: hitN.text ?? '', fontSize: hitN.fontSize ?? 18, color: hitN.color ?? '' });
                    else if (hitN.kind === 'text') setTextModal({ noteId: hitN.id, x: hitN.x, y: hitN.y, text: hitN.text ?? '', fontFamily: hitN.fontFamily ?? documentStyle.font, fontSize: hitN.fontSize ?? 16, bold: Boolean(hitN.bold), italic: Boolean(hitN.italic), underline: Boolean(hitN.underline), textAlign: hitN.textAlign ?? 'start', color: hitN.color ?? '' });
                    else setEditingNote(hitN);
                  }}
                />
                <g
                  style={{ cursor: 'pointer' }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (drag?.sticky) finishStickyDrag(false);
                    else startStickyDrag(point(e));
                  }}
                >
                  <title>{drag?.sticky ? L('Soltar selección (clic o Enter · Esc cancelar)', 'Drop selection (click or Enter · Esc cancel)') : L('Mover sin mantener clic (con guías magnéticas)', 'Move without holding click (with smart guides)')}</title>
                  <rect x={selectionBounds.minX - 16} y={selectionBounds.minY - 48} width="26" height="20" rx="6" fill={drag?.sticky ? '#16a34a' : accentColor} stroke="#fff" strokeWidth="1.2"/>
                  <text x={selectionBounds.minX - 3} y={selectionBounds.minY - 34} textAnchor="middle" fill="#fff" fontSize="12" fontWeight="700" stroke="none">✥</text>
                </g>
                {selected.length === 1 && (() => {
                  const hitN = drawing.notes.find((n) => n.id === selected[0]);
                  if (!hitN || hitN.kind === 'newman_circle') return null;
                  const ex = selectionBounds.maxX + 16;
                  const ey = selectionBounds.minY - 38;
                  return (
                    <g
                      style={{ cursor: 'pointer' }}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (hitN.kind === 'latex') setLatexModal({ noteId: hitN.id, x: hitN.x, y: hitN.y, tex: hitN.text ?? '', fontSize: hitN.fontSize ?? 18, color: hitN.color ?? '' });
                        else if (hitN.kind === 'text') setTextModal({ noteId: hitN.id, x: hitN.x, y: hitN.y, text: hitN.text ?? '', fontFamily: hitN.fontFamily ?? documentStyle.font, fontSize: hitN.fontSize ?? 16, bold: Boolean(hitN.bold), italic: Boolean(hitN.italic), underline: Boolean(hitN.underline), textAlign: hitN.textAlign ?? 'start', color: hitN.color ?? '' });
                        else setEditingNote(hitN);
                      }}
                    >
                      <title>{L('Editar propiedades', 'Edit properties')}</title>
                      <rect x={ex - 26} y={ey - 10} width="26" height="20" rx="6" fill={accentColor} stroke="#fff" strokeWidth="1.2"/>
                      <text x={ex - 13} y={ey + 4} textAnchor="middle" fill="#fff" fontSize="11" fontWeight="700" stroke="none">✎</text>
                    </g>
                  );
                })()}
                <line x1={selectionBounds.cx} y1={selectionBounds.minY - 16} x2={selectionBounds.cx} y2={selectionBounds.minY - 36} stroke={accentColor} strokeWidth="1.2" pointerEvents="none"/>
                <circle cx={selectionBounds.cx} cy={selectionBounds.minY - 40} r="6.5" fill="#fff" stroke={accentColor} strokeWidth="1.8" style={{ cursor: 'grab' }} onPointerDown={(e) => {
                  e.stopPropagation();
                  const p = point(e);
                  dragSnapshot.current = drawing;
                  movedPointer.current = false;
                  const origAtoms = new Map(drawing.atoms.filter((a) => selected.includes(a.id)).map((a) => [a.id, { x: a.x, y: a.y }]));
                  const origNotes = new Map(drawing.notes.filter((n) => selected.includes(n.id)).map((n) => [n.id, { x: n.x, y: n.y, angle: n.angle ?? 0 }]));
                  rotDragRef.current = { cx: selectionBounds.cx, cy: selectionBounds.cy, startAngle: Math.atan2(p.y - selectionBounds.cy, p.x - selectionBounds.cx), origAtoms, origNotes };
                  (e.currentTarget as SVGElement).setPointerCapture?.(e.pointerId);
                }}/>
                {[
                  { x: selectionBounds.minX - 16, y: selectionBounds.minY - 16, cur: 'nwse-resize' },
                  { x: selectionBounds.maxX + 16, y: selectionBounds.minY - 16, cur: 'nesw-resize' },
                  { x: selectionBounds.minX - 16, y: selectionBounds.maxY + 16, cur: 'nesw-resize' },
                  { x: selectionBounds.maxX + 16, y: selectionBounds.maxY + 16, cur: 'nwse-resize' },
                ].map((corner, idx) => (
                  <rect key={idx} x={corner.x - 4.5} y={corner.y - 4.5} width="9" height="9" rx="2" fill="#fff" stroke={accentColor} strokeWidth="1.6" style={{ cursor: corner.cur }} onPointerDown={(e) => {
                    e.stopPropagation();
                    const p = point(e);
                    dragSnapshot.current = drawing;
                    movedPointer.current = false;
                    const origAtoms = new Map(drawing.atoms.filter((a) => selected.includes(a.id)).map((a) => [a.id, { x: a.x, y: a.y }]));
                    const origNotes = new Map(drawing.notes.filter((n) => selected.includes(n.id)).map((n) => [
                      n.id,
                      {
                        x: n.x,
                        y: n.y,
                        size: n.size ?? (n.kind === 'plus' ? 9 : n.kind === 'newman_circle' ? 24 : ORBITAL_KIND_SET.has(n.kind) ? getDefaultSymbolSize(n.kind, 28) : undefined),
                        length: n.length ?? (ARROW_TOOL_SET.has(n.kind) || n.kind === 'energy_level' ? 92 : undefined),
                        strokeWidth: n.strokeWidth ?? (ARROW_TOOL_SET.has(n.kind) ? 1.8 : n.kind === 'energy_level' ? 2.8 : undefined),
                        radius: n.radius,
                        width: n.width ?? (isBoxLikeKind(n.kind) ? getNoteDefaultBox(n.kind).w : undefined),
                        height: n.height ?? (isBoxLikeKind(n.kind) ? getNoteDefaultBox(n.kind).h : undefined),
                        fontSize: n.fontSize ?? (n.kind === 'text' ? 16 : n.kind === 'energy_level' ? 13 : n.kind === 'latex' ? 18 : n.kind === 'polymer' ? 13 : SHAPE_TOOL_SET.has(n.kind) ? 12.5 : undefined),
                      },
                    ]));
                    scaleDragRef.current = { cx: selectionBounds.cx, cy: selectionBounds.cy, startDist: Math.max(8, Math.hypot(p.x - selectionBounds.cx, p.y - selectionBounds.cy)), origAtoms, origNotes };
                    (e.currentTarget as SVGElement).setPointerCapture?.(e.pointerId);
                  }}>
                    <title>{L('Arrastrar para escalar proporcionalmente (Shift: pasos de 5%)', 'Drag to scale proportionally (Shift: 5% steps)')}</title>
                  </rect>
                ))}
              </g>
            )}
            {tool === 'mirror' && mirrorCursor && (() => {
              const srcAtoms = selected.some((sid) => atomMap.has(sid))
                ? drawing.atoms.filter((a) => selected.includes(a.id))
                : drawing.atoms;
              const srcIds = new Set(srcAtoms.map((a) => a.id));
              const reflMap = new Map(srcAtoms.map((a) => [a.id, reflectPointAcrossAngle(a, mirrorCursor, mirrorAngle)]));
              const rad = (mirrorAngle * Math.PI) / 180;
              const ux = Math.cos(rad) * 900, uy = Math.sin(rad) * 900;
              return (
                <g pointerEvents="none">
                  <line x1={mirrorCursor.x - ux} y1={mirrorCursor.y - uy} x2={mirrorCursor.x + ux} y2={mirrorCursor.y + uy} stroke={accentColor} strokeWidth="1.9" strokeDasharray="8 5" opacity="0.9"/>
                  <circle cx={mirrorCursor.x} cy={mirrorCursor.y} r="4.5" fill="#fff" stroke={accentColor} strokeWidth="2"/>
                  <rect x={mirrorCursor.x + 10} y={mirrorCursor.y - 26} width={66} height={20} rx="6" fill={accentColor} opacity="0.92"/>
                  <text x={mirrorCursor.x + 43} y={mirrorCursor.y - 12.5} textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#fff">🪞 {mirrorAngle}°</text>
                  {drawing.bonds.filter((b) => srcIds.has(b.a) && srcIds.has(b.b)).map((b) => {
                    const ra = reflMap.get(b.a), rb = reflMap.get(b.b);
                    return ra && rb ? <line key={b.id} x1={ra.x} y1={ra.y} x2={rb.x} y2={rb.y} stroke={accentColor} strokeWidth={b.kind === 'wedge' ? 4 : 2} strokeDasharray={b.kind === 'hash' ? '3 3' : '5 3'} opacity="0.58"/> : null;
                  })}
                  {srcAtoms.filter((a) => a.element !== 'C').map((a) => {
                    const rp = reflMap.get(a.id);
                    return rp ? <text key={a.id} x={rp.x} y={rp.y} textAnchor="middle" dominantBaseline="central" fontSize="14" fontWeight="700" fill={accentColor} opacity="0.72">{a.element}</text> : null;
                  })}
                </g>
              );
            })()}
            {ORBITAL_KIND_SET.has(tool) && orbitalCursor && (() => {
              const snapped = computeOrbitalSnap(tool as NoteKind, orbitalCursor, orbitalAngle, Boolean(orbitalCursor.alt));
              return (
                <g pointerEvents="none">
                  {snapped.snapTarget && (
                    <circle cx={snapped.snapTarget.x} cy={snapped.snapTarget.y} r="8" fill="none" stroke="#10b981" strokeWidth="1.6" strokeDasharray="3 2" opacity="0.85" />
                  )}
                  <g transform={`translate(${snapped.x} ${snapped.y}) rotate(${snapped.angle})`} opacity="0.62">
                    {renderOrbitalSvg(
                      tool as NoteKind,
                      snapped.snapRing ? '#10b981' : previewColor,
                      tool === 'aromatic_ring'
                        ? (snapped.snapRing?.circleRadius ?? Math.max(6, Math.round(activeBondLen * 0.54)))
                        : getArmedSymbolSize(tool),
                      orbitalShowSigns,
                      documentStyle.bondWidth,
                    )}
                  </g>
                </g>
              );
            })()}
            {tool === 'photochem_chip' && chipCursor && (
              <g pointerEvents="none" opacity="0.72">
                <text x={chipCursor.x} y={chipCursor.y} textAnchor="middle" style={{ fill: previewColor, fontFamily: documentStyle.font, fontSize: chipFontSize, fontWeight: 700, stroke: 'none' }}>
                  {renderRichTextSpans(activePhotochemChip)}
                </text>
              </g>
            )}
            {tool === 'level_jump' && levelJumpCursor && (() => {
              const { lower, upper, gap, width, arrowType, arrowLabel } = levelJumpConfig;
              const hw = width / 2;
              const hg = gap / 2;
              const aLen = Math.max(28, gap - 10);
              const aHalf = aLen / 2;
              const aAng = arrowType === 'hv_up' ? -90 : 90;
              let wavyD = `M${-aHalf} 0`;
              if (arrowType === 'nonrad_down') {
                const segs = Math.max(4, Math.round(aLen / 10));
                const step = (aLen - 8) / segs;
                for (let i = 0; i < segs; i++) {
                  const x1 = -aHalf + (i + 0.5) * step;
                  const x2 = -aHalf + (i + 1) * step;
                  wavyD += ` Q${x1.toFixed(1)} ${i % 2 === 0 ? -5.5 : 5.5} ${x2.toFixed(1)} 0`;
                }
              }
              return (
                <g pointerEvents="none" opacity="0.68" stroke={previewColor} fill="none">
                  <line x1={levelJumpCursor.x - hw} y1={levelJumpCursor.y + hg} x2={levelJumpCursor.x + hw} y2={levelJumpCursor.y + hg} strokeWidth="2.8" strokeLinecap="round"/>
                  <line x1={levelJumpCursor.x - hw} y1={levelJumpCursor.y - hg} x2={levelJumpCursor.x + hw} y2={levelJumpCursor.y - hg} strokeWidth="2.8" strokeLinecap="round"/>
                  {lower && <text x={levelJumpCursor.x + hw + 8} y={levelJumpCursor.y + hg + 4} style={{ fill: previewColor, fontSize: 13, fontWeight: 700, stroke: 'none' }}>{withChemicalSubscripts(lower)}</text>}
                  {upper && <text x={levelJumpCursor.x + hw + 8} y={levelJumpCursor.y - hg + 4} style={{ fill: previewColor, fontSize: 13, fontWeight: 700, stroke: 'none' }}>{withChemicalSubscripts(upper)}</text>}
                  <g transform={`translate(${levelJumpCursor.x} ${levelJumpCursor.y}) rotate(${aAng})`} strokeWidth={arrowWidth} strokeLinecap="round" strokeLinejoin="round">
                    {arrowType === 'nonrad_down' ? <path d={wavyD}/> : <line x1={-aHalf} y1="0" x2={aHalf} y2="0" strokeDasharray={arrowType === 'dashed_down' ? '5 4' : undefined}/>}
                    <path d={`M${aHalf - 8} -5 L${aHalf} 0 L${aHalf - 8} 5`}/>
                  </g>
                  {arrowLabel && <text x={levelJumpCursor.x + (aAng === 90 ? 14 : -14)} y={levelJumpCursor.y + 4} textAnchor={aAng === 90 ? 'start' : 'end'} style={{ fill: previewColor, fontSize: 12, fontWeight: 600, stroke: 'none' }}>{withChemicalSubscripts(arrowLabel)}</text>}
                </g>
              );
            })()}
            {tool === 'energy_level' && energyLevelCursor && (() => {
              const hw = energyLevelConfig.length / 2;
              const col = energyLevelConfig.color || previewColor;
              const onLeft = energyLevelConfig.labelPos === 'left';
              return (
                <g pointerEvents="none" opacity="0.68" stroke={col} fill="none">
                  <line x1={energyLevelCursor.x - hw} y1={energyLevelCursor.y} x2={energyLevelCursor.x + hw} y2={energyLevelCursor.y} strokeWidth={energyLevelConfig.strokeWidth} strokeDasharray={energyLevelConfig.borderStyle === 'dashed' ? '5 4' : undefined} strokeLinecap="round"/>
                  {energyLevelConfig.text && (
                    <text x={onLeft ? energyLevelCursor.x - hw - 8 : energyLevelCursor.x + hw + 8} y={energyLevelCursor.y + 4} textAnchor={onLeft ? 'end' : 'start'} style={{ fill: col, fontSize: energyLevelConfig.fontSize, fontWeight: 700, stroke: 'none' }}>
                      {withChemicalSubscripts(energyLevelConfig.text)}
                    </text>
                  )}
                </g>
              );
            })()}
            {tool === 'highlight_box' && highlightBoxCursor && (() => {
              const w = highlightBoxConfig.width, h = highlightBoxConfig.height;
              const col = highlightBoxConfig.color || activeDrawColor || '#3b82f6';
              const lp = highlightBoxConfig.labelPos;
              const ly = lp === 'bottom' ? highlightBoxCursor.y + h / 2 + 14 : lp === 'inside' ? highlightBoxCursor.y - h / 2 + 16 : highlightBoxCursor.y - h / 2 - 6;
              return (
                <g pointerEvents="none" opacity="0.78">
                  <rect x={highlightBoxCursor.x - w / 2} y={highlightBoxCursor.y - h / 2} width={w} height={h} rx={highlightBoxConfig.cornerRadius} fill={col} fillOpacity={highlightBoxConfig.fillOpacity} stroke={col} strokeWidth="1.4" strokeDasharray={highlightBoxConfig.borderStyle === 'dashed' ? '5 3' : undefined}/>
                  {highlightBoxConfig.text && (
                    <text x={highlightBoxCursor.x} y={ly} textAnchor="middle" style={{ fill: col, fontSize: highlightBoxConfig.fontSize, fontWeight: 700, stroke: 'none' }}>
                      {withChemicalSubscripts(highlightBoxConfig.text)}
                    </text>
                  )}
                </g>
              );
            })()}
            {tool === 'bracket' && bracketCursor && (() => {
              const s = activeBondLen / BOND_LENGTH;
              const bw = Math.round(bracketSize.w * s);
              const bh = Math.round(bracketSize.h * s);
              const hw = bw / 2, hh = bh / 2;
              const lip = Math.max(6, Math.min(18, bw * 0.18));
              const sw = Math.max(1.2, Math.round(documentStyle.bondWidth * 0.85 * 10) / 10);
              return (
                <g pointerEvents="none" opacity="0.65" transform={`translate(${bracketCursor.x} ${bracketCursor.y})`} style={{ stroke: previewColor, fill: 'none' }}>
                  <path strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" d={`M${(-hw + lip).toFixed(1)} ${(-hh).toFixed(1)} H${(-hw).toFixed(1)} V${hh.toFixed(1)} H${(-hw + lip).toFixed(1)} M${(hw - lip).toFixed(1)} ${(-hh).toFixed(1)} H${hw.toFixed(1)} V${hh.toFixed(1)} H${(hw - lip).toFixed(1)}`}/>
                </g>
              );
            })()}
            {SHAPE_TOOL_SET.has(tool) && shapeCursor && (() => {
              const w = shapeConfig.width, h = shapeConfig.height;
              const hw = w / 2, hh = h / 2;
              const col = shapeConfig.color || activeDrawColor || (documentStyle.darkCanvas ? '#e8edf5' : '#252d3b');
              const dash = shapeConfig.borderStyle === 'dashed' ? '5 3' : undefined;
              const cr = tool === 'shape_rounded' ? hh : shapeConfig.cornerRadius;
              const lines = shapeConfig.text ? shapeConfig.text.split('\n') : [];
              const lineH = shapeConfig.fontSize * 1.28;
              const yOff = tool === 'shape_triangle' ? hh * 0.25 : tool === 'shape_callout' ? -Math.min(18, h * 0.28) / 2 : 0;
              const startY = yOff - ((lines.length - 1) * lineH) / 2 + shapeConfig.fontSize * 0.34;
              return (
                <g pointerEvents="none" opacity="0.72" transform={`translate(${shapeCursor.x} ${shapeCursor.y})`}>
                  {tool === 'shape_ellipse' ? (
                    <ellipse cx="0" cy="0" rx={hw} ry={hh} fill={col} fillOpacity={shapeConfig.fillOpacity} stroke={col} strokeWidth={shapeConfig.strokeWidth} strokeDasharray={dash}/>
                  ) : tool === 'shape_diamond' ? (
                    <polygon points={`0,${-hh} ${hw},0 0,${hh} ${-hw},0`} fill={col} fillOpacity={shapeConfig.fillOpacity} stroke={col} strokeWidth={shapeConfig.strokeWidth} strokeDasharray={dash} strokeLinejoin="round"/>
                  ) : tool === 'shape_triangle' ? (
                    <polygon points={`0,${-hh} ${hw},${hh} ${-hw},${hh}`} fill={col} fillOpacity={shapeConfig.fillOpacity} stroke={col} strokeWidth={shapeConfig.strokeWidth} strokeDasharray={dash} strokeLinejoin="round"/>
                  ) : tool === 'shape_callout' ? (
                    <path d={buildCalloutPathD(w, h, cr, shapeConfig.flip)} fill={col} fillOpacity={shapeConfig.fillOpacity} stroke={col} strokeWidth={shapeConfig.strokeWidth} strokeDasharray={dash} strokeLinejoin="round"/>
                  ) : (
                    <rect x={-hw} y={-hh} width={w} height={h} rx={Math.min(hw, hh, cr)} fill={col} fillOpacity={shapeConfig.fillOpacity} stroke={col} strokeWidth={shapeConfig.strokeWidth} strokeDasharray={dash}/>
                  )}
                  {lines.length > 0 && (
                    <text x="0" y={startY} textAnchor="middle" style={{ fill: col, fontSize: shapeConfig.fontSize, fontWeight: 600, stroke: 'none' }}>
                      {lines.map((ln, idx) => <tspan key={idx} x="0" dy={idx === 0 ? 0 : lineH}>{withChemicalSubscripts(ln)}</tspan>)}
                    </text>
                  )}
                </g>
              );
            })()}
            {tool === 'stereo_proj' && projCursor && (() => {
              const preview = buildStereoProjection(projCursor.x, projCursor.y, stereoProjKind);
              const pm = new Map(preview.atoms.map((a) => [a.id, a]));
              return (
                <g pointerEvents="none" opacity="0.55" stroke={previewColor}>
                  {preview.notes.map((n) => n.kind === 'newman_circle' ? <circle key={n.id} cx={n.x} cy={n.y} r={n.size ?? 24} fill="none" strokeWidth="1.8" strokeDasharray="4 3"/> : null)}
                  {preview.bonds.map((b) => {
                    const a = pm.get(b.a), bb = pm.get(b.b);
                    return a && bb ? <line key={b.id} x1={a.x} y1={a.y} x2={bb.x} y2={bb.y} strokeWidth="1.8" strokeDasharray="4 3"/> : null;
                  })}
                </g>
              );
            })()}
            {tool === 'catalytic_cycle' && cycleCursor && (() => {
              const sc = activeBondLen / 34;
              const R = Math.round(cycleConfig.radius * sc);
              const steps = cycleConfig.steps;
              const gapDeg = steps <= 3 ? 34 : steps === 4 ? 28 : 22;
              const S = Math.max(24, 360 / steps - gapDeg);
              const h = ((S / 2) * Math.PI) / 180;
              const x1 = -R * Math.sin(h), y1 = R * (1 - Math.cos(h));
              const x2 = R * Math.sin(h), y2 = y1;
              const tx = Math.cos(h), ty = Math.sin(h);
              const nx = -ty, ny = tx;
              const arcD = `M${x1.toFixed(1)} ${y1.toFixed(1)} A${R} ${R} 0 ${S > 180 ? 1 : 0} 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`;
              const headD = `M${(x2 - tx * 9 - nx * 5).toFixed(1)} ${(y2 - ty * 9 - ny * 5).toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)} L${(x2 - tx * 9 + nx * 5).toFixed(1)} ${(y2 - ty * 9 + ny * 5).toFixed(1)}`;
              return (
                <g pointerEvents="none" opacity="0.62">
                  <circle cx={cycleCursor.x} cy={cycleCursor.y} r={R} fill="none" stroke={previewColor} strokeWidth="1" strokeDasharray="4 4" opacity="0.35"/>
                  {Array.from({ length: steps }, (_, i) => {
                    const aMidDeg = -90 + cycleConfig.angle + (360 / steps) * (i + 0.5);
                    const aMid = (aMidDeg * Math.PI) / 180;
                    const ax = cycleCursor.x + Math.cos(aMid) * R;
                    const ay = cycleCursor.y + Math.sin(aMid) * R;
                    return (
                      <g key={i} transform={`translate(${ax} ${ay}) rotate(${aMidDeg + 90})`} stroke={previewColor} strokeWidth={arrowWidth} strokeLinecap="round" strokeLinejoin="round" fill="none">
                        <path d={arcD}/>
                        <path d={headD}/>
                      </g>
                    );
                  })}
                  <text x={cycleCursor.x} y={cycleCursor.y} textAnchor="middle" dominantBaseline="central" fontSize="12" fontWeight="700" fill={previewColor}>{cycleConfig.preset === 'suzuki' ? 'Suzuki–Miyaura' : cycleConfig.preset === 'heck' ? 'Mizoroki–Heck' : L(`Ciclo (${steps} arcos)`, `Cycle (${steps} arcs)`)}</text>
                </g>
              );
            })()}
            {selected.length === 1 && (tool === 'select' || tool === 'lasso') && !curvedDrag && (() => {
              const handleKinds = new Set(['curved', 'fishhook', 'arc_arrow', 'arc_inout', 'arc_converge']);
              const selNote = drawing.notes.find((n) => n.id === selected[0] && handleKinds.has(n.kind));
              if (!selNote) return null;
              const rad = ((selNote.angle ?? 0) * Math.PI) / 180;
              const c = Math.cos(rad);
              const s = Math.sin(rad);
              const toWorld = (lx: number, ly: number) => ({
                x: selNote.x + lx * c - ly * s,
                y: selNote.y + lx * s + ly * c,
              });
              let startPt: { x: number; y: number };
              let endPt: { x: number; y: number };
              let apexPt: { x: number; y: number };
              let guideFrom: { x: number; y: number };
              const len = selNote.length ?? 84;
              if (selNote.kind === 'curved' || selNote.kind === 'fishhook') {
                const g = getElectronArrowGeometry(len, Boolean(selNote.flip), selNote.cy && selNote.cy >= 8 && selNote.cy <= 220 ? selNote.cy : undefined, selNote.kind === 'fishhook');
                startPt = toWorld(-g.half, 0);
                endPt = toWorld(g.half, 0);
                apexPt = toWorld(0, -g.h * 0.5 * g.fl);
                guideFrom = { x: selNote.x, y: selNote.y };
              } else if (selNote.kind === 'arc_arrow') {
                const R = selNote.radius ?? 115;
                const S = Math.max(12, Math.min(320, selNote.sweepDeg ?? 75));
                const h = ((S / 2) * Math.PI) / 180;
                const fl = selNote.flip ? -1 : 1;
                const yEnd = R * (1 - Math.cos(h)) * fl;
                startPt = toWorld(-R * Math.sin(h), yEnd);
                endPt = toWorld(R * Math.sin(h), yEnd);
                apexPt = toWorld(0, 0);
                guideFrom = toWorld(0, yEnd);
              } else if (selNote.kind === 'arc_inout') {
                const g = getArcInOutGeometry(len, Boolean(selNote.flip));
                const fl = selNote.flip ? -1 : 1;
                const r = Math.max(20, len * 0.52);
                const h = (62 * Math.PI) / 180;
                const yEnd = -r * (1 - Math.cos(h)) * fl;
                startPt = toWorld(-r * Math.sin(h), yEnd);
                endPt = toWorld(r * Math.sin(h), yEnd);
                apexPt = toWorld(0, 0);
                guideFrom = toWorld(0, yEnd);
                void g;
              } else {
                // arc_converge
                const fl = selNote.flip ? -1 : 1;
                startPt = toWorld(-len * 0.82, -len * 0.56 * fl);
                endPt = toWorld(len * 0.34, 0);
                apexPt = toWorld(-len * 0.36, -len * 0.14 * fl);
                guideFrom = toWorld(-len * 0.24, 0);
              }
              const startHandleDrag = (handle: 'start' | 'end' | 'apex', anchorX: number, anchorY: number) => (e: ReactPointerEvent<SVGCircleElement>) => {
                e.stopPropagation();
                if (e.button !== 0) return;
                pushHistory(drawing);
                dragSnapshot.current = drawing;
                setCurveEditDrag({ noteId: selNote.id, handle, anchorX, anchorY });
                svgRef.current?.setPointerCapture?.(e.pointerId);
              };
              return (
                <g className="curve-handles-overlay" data-export-ignore="1">
                  <line
                    x1={guideFrom.x}
                    y1={guideFrom.y}
                    x2={apexPt.x}
                    y2={apexPt.y}
                    stroke="#f59e0b"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                    strokeOpacity="0.65"
                    pointerEvents="none"
                  />
                  <circle
                    cx={startPt.x}
                    cy={startPt.y}
                    r="5.5"
                    fill="#ffffff"
                    stroke="#5d6ee5"
                    strokeWidth="2"
                    style={{ cursor: 'crosshair' }}
                    onPointerDown={startHandleDrag('start', endPt.x, endPt.y)}
                  >
                    <title>{L('Arrastra para mover la cola (Alt = libre)', 'Drag to move tail (Alt = free)')}</title>
                  </circle>
                  <circle
                    cx={endPt.x}
                    cy={endPt.y}
                    r="5.5"
                    fill="#5d6ee5"
                    stroke="#ffffff"
                    strokeWidth="1.8"
                    style={{ cursor: 'crosshair' }}
                    onPointerDown={startHandleDrag('end', startPt.x, startPt.y)}
                  >
                    <title>{L('Arrastra para mover la punta (Alt = libre)', 'Drag to move head (Alt = free)')}</title>
                  </circle>
                  <circle
                    cx={apexPt.x}
                    cy={apexPt.y}
                    r="6"
                    fill="#f59e0b"
                    stroke="#ffffff"
                    strokeWidth="1.8"
                    style={{ cursor: 'ns-resize' }}
                    onPointerDown={startHandleDrag('apex', selNote.x, selNote.y)}
                  >
                    <title>{L('Arrastra para ajustar curvatura o cruzar al otro lado', 'Drag to bend curvature or flip side')}</title>
                  </circle>
                </g>
              );
            })()}
            {curvedDrag && (() => {
              const dist = Math.hypot(curvedDrag.x2 - curvedDrag.x1, curvedDrag.y2 - curvedDrag.y1);
              const mx = (curvedDrag.x1 + curvedDrag.x2) / 2;
              const my = (curvedDrag.y1 + curvedDrag.y2) / 2;
              const ang = (Math.atan2(curvedDrag.y2 - curvedDrag.y1, curvedDrag.x2 - curvedDrag.x1) * 180) / Math.PI;
              const g = dist >= 10 ? getElectronArrowGeometry(dist, arrowFlip, Math.max(18, dist * 0.48), curvedDrag.kind === 'fishhook') : null;
              return (
                <g pointerEvents="none">
                  {curvedDrag.s1 && <circle cx={curvedDrag.x1} cy={curvedDrag.y1} r="5" fill="#10b981" fillOpacity="0.85" stroke="#fff" strokeWidth="1.5"/>}
                  {curvedDrag.s2 && dist >= 10 && <circle cx={curvedDrag.x2} cy={curvedDrag.y2} r="5" fill="#10b981" fillOpacity="0.85" stroke="#fff" strokeWidth="1.5"/>}
                  {g && (
                    <g transform={`translate(${mx} ${my}) rotate(${ang})`} stroke={(curvedDrag.s1 || curvedDrag.s2) ? '#10b981' : previewColor} strokeWidth={arrowWidth} strokeLinecap="round" strokeLinejoin="round" fill="none" opacity="0.85">
                      <path d={g.pathD}/>
                      <path d={g.headD}/>
                    </g>
                  )}
                </g>
              );
            })()}
            {ARROW_TOOL_SET.has(tool) && arrowCursor && !curvedDrag && (() => {
              const half = arrowLength / 2;
              const isCurved = tool === 'curved' || tool === 'fishhook';
              const isArc = tool === 'arc_arrow';
              const isConverge = tool === 'arc_converge';
              const isInOut = tool === 'arc_inout';
              const catSnap = (isArc || isConverge || isInOut)
                ? computeCatalyticSnap(tool as NoteKind, arrowCursor, arrowAngle, undefined, Boolean(arrowCursor.alt))
                : null;
              const px = catSnap?.snapped ? catSnap.x : arrowCursor.x;
              const py = catSnap?.snapped ? catSnap.y : arrowCursor.y;
              const ang = catSnap?.snapped ? catSnap.angle : arrowAngle;
              const arcR = catSnap?.radius ?? Math.max(40, arrowLength);
              const arcH = (36 * Math.PI) / 180;
              const arcFl = (catSnap?.snapped && isArc ? Boolean(catSnap.flip) : arrowFlip) ? -1 : 1;
              const ax1 = -arcR * Math.sin(arcH), ay1 = arcR * (1 - Math.cos(arcH)) * arcFl;
              const ax2 = arcR * Math.sin(arcH), ay2 = ay1;
              const atx = Math.cos(arcH), aty = Math.sin(arcH) * arcFl;
              const anx = -aty, any = atx;
              const arcSweepFlag = arcFl > 0 ? 1 : 0;
              const fl = arrowFlip ? -1 : 1;
              const cx0 = -arrowLength * 0.82, cy0 = -arrowLength * 0.56 * fl;
              const cx2 = arrowLength * 0.34;
              const inOutGeo = isInOut ? getArcInOutGeometry(arrowLength, arrowFlip) : null;
              const snapDotX = catSnap?.snapPoint?.x ?? px;
              const snapDotY = catSnap?.snapPoint?.y ?? py;
              return (
                <g pointerEvents="none">
                  {catSnap?.snapped && catSnap.circleCenter && (
                    <>
                      <circle cx={catSnap.circleCenter.x} cy={catSnap.circleCenter.y} r={catSnap.circleCenter.r} fill="none" stroke="#10b981" strokeWidth="1.1" strokeDasharray="4 4" opacity="0.45"/>
                      <circle cx={snapDotX} cy={snapDotY} r={catSnap.snapKind === 'center' ? 5.5 : 4} fill="#10b981" fillOpacity="0.85" stroke="#ffffff" strokeWidth="1.5"/>
                    </>
                  )}
                  <g transform={`translate(${px} ${py}) rotate(${ang})`} stroke={catSnap?.snapped ? '#10b981' : previewColor} strokeWidth={arrowWidth} strokeLinecap="round" strokeLinejoin="round" fill="none" opacity="0.72">
                    {isArc ? (
                      <>
                        <path d={`M${ax1.toFixed(1)} ${ay1.toFixed(1)} A${arcR} ${arcR} 0 0 ${arcSweepFlag} ${ax2.toFixed(1)} ${ay2.toFixed(1)}`}/>
                        <path d={`M${(ax2 - atx * 9 - anx * 5).toFixed(1)} ${(ay2 - aty * 9 - any * 5).toFixed(1)} L${ax2.toFixed(1)} ${ay2.toFixed(1)} L${(ax2 - atx * 9 + anx * 5).toFixed(1)} ${(ay2 - aty * 9 + any * 5).toFixed(1)}`}/>
                      </>
                    ) : isConverge ? (
                      <>
                        <path d={`M${cx0.toFixed(1)} ${cy0.toFixed(1)} C${(-arrowLength * 0.58).toFixed(1)} ${(-arrowLength * 0.08 * fl).toFixed(1)} ${(-arrowLength * 0.22).toFixed(1)} 0 ${cx2.toFixed(1)} 0`}/>
                        <path d={`M${(cx2 - 8).toFixed(1)} -5 L${cx2.toFixed(1)} 0 L${(cx2 - 8).toFixed(1)} 5`}/>
                      </>
                    ) : isInOut && inOutGeo ? (
                      <>
                        <path d={inOutGeo.arcD}/>
                        <path d={inOutGeo.headD}/>
                      </>
                    ) : isCurved ? (() => {
                      const g = getElectronArrowGeometry(arrowLength, arrowFlip, Math.max(18, arrowLength * 0.48), tool === 'fishhook');
                      return <><path d={g.pathD}/><path d={g.headD}/></>;
                    })() : tool === 'equilibrium' ? (
                      <path d={`M${-half} -4 H${half} l-8 -5 M${half} 4 H${-half} l8 5`}/>
                    ) : tool === 'equilibrium_fwd' ? (
                      arrowFlip
                        ? <path d={`M${-half * 0.55} -4 H${half * 0.55} l-7 -4.5 M${half} 4 H${-half} l8 5`}/>
                        : <path d={`M${-half} -4 H${half} l-8 -5 M${half * 0.55} 4 H${-half * 0.55} l7 4.5`}/>
                    ) : tool === 'resonance' ? (
                      <><line x1={-half} y1="0" x2={half} y2="0"/><path d={`M${half - 8} -5 L${half} 0 L${half - 8} 5 M${-half + 8} -5 L${-half} 0 L${-half + 8} 5`}/></>
                    ) : tool === 'no_reaction' ? (
                      <><line x1={-half} y1="0" x2={half} y2="0"/><path d={`M${half - 8} -5 L${half} 0 L${half - 8} 5 M-5 -6 L5 6 M5 -6 L-5 6`}/></>
                    ) : tool === 'dipole_arrow' ? (
                      <><line x1={-half} y1="0" x2={half} y2="0"/><path d={`M${half - 8} -5 L${half} 0 L${half - 8} 5 M${-half + 10} -6 V6`}/></>
                    ) : tool === 'retro' ? (
                      <><line x1={half} y1="-3" x2={-half + 6} y2="-3"/><line x1={half} y1="3" x2={-half + 6} y2="3"/><path d={`M${-half + 10} -7 L${-half} 0 L${-half + 10} 7`}/></>
                    ) : tool === 'nonrad_arrow' ? (() => {
                      const segs = Math.max(4, Math.round(arrowLength / 10));
                      const step = (arrowLength - 8) / segs;
                      let d = `M${-half} 0`;
                      for (let i = 0; i < segs; i++) {
                        d += ` Q${(-half + (i + 0.5) * step).toFixed(1)} ${i % 2 === 0 ? -5.5 : 5.5} ${(-half + (i + 1) * step).toFixed(1)} 0`;
                      }
                      return <><path d={d}/><path d={`M${half - 8} -5 L${half} 0 L${half - 8} 5`}/></>;
                    })() : (
                      <>
                        <line x1={-half} y1="0" x2={half} y2="0" strokeDasharray={tool === 'dashed_arrow' ? '5 4' : undefined}/>
                        <path d={`M${half - 8} -5 L${half} 0 L${half - 8} 5`}/>
                      </>
                    )}
                  </g>
                </g>
              );
            })()}
            {ringPreviewGeometry && <g className="ring-ghost" pointerEvents="none" opacity=".48">{ringPreviewGeometry.bonds.map((bond) => { const a = ringPreviewGeometry.atoms.find((atom) => atom.id === bond.a), b = ringPreviewGeometry.atoms.find((atom) => atom.id === bond.b); return a && b ? <line key={bond.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={previewColor} strokeWidth="2" strokeDasharray="5 3"/> : null; })}{ringPreviewGeometry.atoms.filter((atom) => atom.element !== 'C').map((atom) => <text key={atom.id} x={atom.x} y={atom.y} textAnchor="middle" dominantBaseline="central" fill={previewColor} fontSize="14" fontWeight="600">{atom.element === 'NH' ? 'N' : atom.element}</text>)}</g>}
            {bondPreview && <g className="bond-preview"><line x1={bondPreview.x1} y1={bondPreview.y1} x2={bondPreview.x2} y2={bondPreview.y2} stroke={previewColor} strokeWidth="2.2" strokeLinecap="round"/><circle cx={bondPreview.x2} cy={bondPreview.y2} r="6" fill="#fff" fillOpacity=".9" stroke={previewColor} strokeWidth="1.5"/></g>}
            {chainStart && chainEnd && (() => {
              const pts = buildZigzagChainPoints(chainStart, chainEnd, chainCisIndices, chainFlip, chainLockedBaseAngle);
              const last = pts[pts.length - 1];
              const lastBondIsCis = chainCisIndices.includes(pts.length - 2);
              const nextBondIsCis = chainCisIndices.includes(pts.length - 1);
              const badgeText = `${pts.length} C${lastBondIsCis ? ' · cis' : ''}${nextBondIsCis ? L(' · sig: cis', ' · next: cis') : ''}`;
              const badgeW = nextBondIsCis ? 96 : lastBondIsCis ? 68 : 48;
              return <g className="chain-preview" pointerEvents="none"><polyline points={pts.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke={previewColor} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/><circle cx={chainStart.x} cy={chainStart.y} r="4.5" fill="#fff" stroke={previewColor} strokeWidth="1.6"/><rect x={last.x - badgeW / 2} y={last.y - 32} width={badgeW} height="19" rx="9" fill={(lastBondIsCis || nextBondIsCis) ? '#f43f5e' : previewColor}/><text x={last.x} y={last.y - 19} textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#fff">{badgeText}</text></g>;
            })()}
            {activeGuides.x !== undefined && <line className="align-guide" x1={activeGuides.x} y1={-4000} x2={activeGuides.x} y2={4000} stroke="#f43f5e" strokeWidth="1" strokeDasharray="5 4" pointerEvents="none"/>}
            {activeGuides.y !== undefined && <line className="align-guide" x1={-4000} y1={activeGuides.y} x2={4000} y2={activeGuides.y} stroke="#f43f5e" strokeWidth="1" strokeDasharray="5 4" pointerEvents="none"/>}
            {marquee && <rect x={Math.min(marquee.x, marquee.ex)} y={Math.min(marquee.y, marquee.ey)} width={Math.abs(marquee.ex - marquee.x)} height={Math.abs(marquee.ey - marquee.y)} fill={accentColor} fillOpacity=".09" stroke={accentColor} strokeDasharray="4 3"/>}
            {lassoPoints && lassoPoints.length > 1 && <polygon className="lasso-preview" points={lassoPoints.map((pt) => `${pt.x},${pt.y}`).join(' ')} fill={accentColor} fillOpacity=".11" stroke={accentColor} strokeWidth="1.5" strokeDasharray="4 3" pointerEvents="none"/>}
            {tool === 'erase' && eraseCursor && <circle className="erase-preview" cx={eraseCursor.x} cy={eraseCursor.y} r="13" fill="#ef4444" fillOpacity={erasingRef.current ? '.18' : '.07'} stroke="#ef4444" strokeWidth="1.3" strokeDasharray="3 2" pointerEvents="none"/>}
          </g>
        </svg>
        {!hideCanvasHints && (() => {
          const flippableKinds = new Set(['arc_converge', 'arc_inout', 'arc_arrow', 'curved', 'fishhook', 'equilibrium_fwd']);
          const rotatableKinds = new Set(['arrow', 'dashed_arrow', 'hv_arrow', 'retro', 'no_reaction', 'nonrad_arrow', 'dipole_arrow']);
          const curvedHandleKinds = new Set(['curved', 'fishhook', 'arc_arrow', 'arc_inout', 'arc_converge']);
          const dirBondKinds = new Set(['dative', 'dative_dashed', 'hollow_wedge']);
          const selNotes = drawing.notes.filter((n) => selected.includes(n.id));
          const selAtomCount = selected.filter((sid) => atomMap.has(sid)).length;
          const hasSelCurved = selNotes.some((n) => curvedHandleKinds.has(n.kind));
          const hasSelFlip = selNotes.some((n) => flippableKinds.has(n.kind) || rotatableKinds.has(n.kind));
          const isCurvedTool = curvedHandleKinds.has(tool);
          const isArrowTool = ARROW_TOOL_SET.has(tool);
          const isOrbitalTool = ORBITAL_KIND_SET.has(tool);
          const isShapeOrLevelTool = SHAPE_TOOL_SET.has(tool) || tool === 'highlight_box' || tool === 'energy_level' || tool === 'level_jump';
          const isMultiAtomSel = (tool === 'select' || tool === 'lasso') && selAtomCount >= 2;
          const isPolymerSel = selNotes.length === 1 && selNotes[0].kind === 'polymer';
          const isBracketSel = selNotes.length === 1 && selNotes[0].kind === 'bracket';

          const handleFlipClick = () => {
            if (hasSelFlip) {
              commit({
                ...drawing,
                notes: drawing.notes.map((n) => {
                  if (!selected.includes(n.id)) return n;
                  if (flippableKinds.has(n.kind)) return { ...n, flip: !n.flip };
                  if (rotatableKinds.has(n.kind)) return { ...n, angle: ((n.angle ?? 0) + 180) % 360 };
                  return n;
                }),
              });
            } else if (flippableKinds.has(tool)) {
              setArrowFlip((f) => !f);
            } else if (rotatableKinds.has(tool)) {
              setArrowAngle((a) => (a + 180) % 360);
            }
          };

          const toggleChainNextCis = () => {
            if (!chainStart || !chainEnd) return;
            const snapHex = gridMode === 'hex' && gridSnap;
            const segLen = snapHex ? activeBondLen * (gridScale / 100) : activeBondLen;
            const stepForward = segLen * Math.cos(Math.PI / 6);
            const curCount = Math.max(1, Math.min(24, Math.round(Math.hypot(chainEnd.x - chainStart.x, chainEnd.y - chainStart.y) / stepForward)));
            const nextBondIdx = Math.min(23, curCount);
            setChainCisIndices((prev) => {
              const exists = prev.includes(nextBondIdx);
              const next = exists
                ? prev.filter((idx) => idx !== nextBondIdx)
                : [...prev.filter((idx) => idx < curCount), nextBondIdx];
              if (next.length > 0 && chainLockedBaseAngle === null) {
                setChainLockedBaseAngle(computeChainBaseAngle(chainStart, chainEnd));
              } else if (next.length === 0) {
                setChainLockedBaseAngle(null);
              }
              return next;
            });
          };

          let items: React.ReactNode = null;
          if (tool === 'chain') {
            items = chainStart && chainEnd ? (
              <>
                <button type="button" className="canvas-hint-btn" onClick={toggleChainNextCis}>
                  {L('sig. cis/trans', 'next cis/trans')} <kbd>R</kbd>/<kbd>F</kbd>
                </button>
                <button type="button" className="canvas-hint-btn" onClick={() => setChainFlip((v) => (v === 1 ? -1 : 1))}>
                  ⇄ {L('Invertir zigzag', 'Flip zigzag')} <kbd>Tab</kbd>
                </button>
                <span><kbd>Esc</kbd>: {L('cancelar', 'cancel')}</span>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="canvas-hint-btn"
                  onClick={() => {
                    const rect = svgRef.current?.getBoundingClientRect();
                    const scale = zoom / 100 || 1;
                    const cx = rect ? (rect.width * 0.38 - pan.x) / scale : 360;
                    const cy = rect ? (rect.height * 0.5 - pan.y) / scale : 280;
                    setChainLengthDialog({ start: snapToHexPoint({ x: cx, y: cy }, 'vertex', 24), angle: 0 });
                  }}
                >
                  # {L('Longitud', 'Length')}
                </button>
                <span>{L('Arrastrar o 2 clics', 'Drag or 2 clicks')}</span>
                <span><kbd>Shift</kbd>+{L('clic', 'click')}: # C</span>
                <span><kbd>R</kbd>/<kbd>F</kbd>: {L('sig. cis/trans', 'next cis/trans')}</span>
                <span><kbd>Tab</kbd>: {L('invertir', 'flip')}</span>
                <span><kbd>Esc</kbd>: {L('cancelar', 'cancel')}</span>
              </>
            );
          } else if (tool === 'polymer' || isPolymerSel) {
            items = (
              <>
                {!isPolymerSel && <span>{L('Clic: colocar', 'Click: place')}</span>}
                <span>{L('Doble clic: editar n y tamaño', 'Double-click: edit n & size')}</span>
                <span><kbd>Shift</kbd>+{L('rueda', 'wheel')} / ↘: {L('escalar', 'scale')}</span>
                <span><kbd>Alt</kbd>+{L('rueda', 'wheel')}: {L('ancho', 'width')}</span>
              </>
            );
          } else if (tool === 'bracket' || isBracketSel) {
            items = (
              <>
                {!isBracketSel && <span>{L('Clic: colocar', 'Click: place')}</span>}
                <span>{L('Doble clic: editar', 'Double-click: edit')}</span>
                <span><kbd>Shift</kbd>+{L('rueda', 'wheel')} / ↘: {L('escalar', 'scale')}</span>
                <span><kbd>Alt</kbd>+{L('rueda', 'wheel')}: {L('ancho', 'width')}</span>
              </>
            );
          } else if (tool === 'ring' || isOrbitalTool) {
            items = (
              <>
                <span><kbd>R</kbd> / <kbd>[</kbd><kbd>]</kbd>: {L('rotar (Shift: 15°)', 'rotate (Shift: 15°)')}</span>
                <span><kbd>Tab</kbd>: {L('ángulo', 'angle')}</span>
                {isOrbitalTool && <span><kbd>Shift</kbd>+{L('rueda', 'wheel')} / ↘: {L('escalar', 'scale')}</span>}
              </>
            );
          } else if (tool === 'mirror') {
            items = (
              <>
                <span><kbd>R</kbd> / <kbd>[</kbd><kbd>]</kbd>: {L('rotar 15°', 'rotate 15°')}</span>
                <span><kbd>Tab</kbd>: {L('ángulo exacto', 'exact angle')}</span>
              </>
            );
          } else if (tool === 'catalytic_cycle') {
            items = (
              <>
                <span>{L('Clic para colocar', 'Click to place')}</span>
                <span><kbd>R</kbd> / <kbd>[</kbd><kbd>]</kbd>: {L('rotar (Shift: 15°)', 'rotate (Shift: 15°)')}</span>
              </>
            );
          } else if (tool === 'bond') {
            items = <span>{L('Clic en enlace: cicla simple → doble → triple', 'Click existing bond: cycles single → double → triple')}</span>;
          } else if (tool === 'wedge' || tool === 'hash') {
            items = <span>{L('Clic en enlace igual: alterna cuña sólida / discontinua', 'Click same bond: toggles solid / hashed wedge')}</span>;
          } else if (dirBondKinds.has(tool)) {
            items = <span>{L('Clic en enlace igual: invierte dirección', 'Click same bond: flips direction')}</span>;
          } else if (isShapeOrLevelTool) {
            items = (
              <>
                <span>{L('Clic: colocar', 'Click: place')}</span>
                <span>{L('Doble clic: editar', 'Double-click: edit')}</span>
                <span><kbd>Shift</kbd>+{L('rueda', 'wheel')} / ↘: {L('escalar', 'scale')}</span>
                <span><kbd>Alt</kbd>+{L('rueda', 'wheel')}: {L('ancho', 'width')}</span>
              </>
            );
          } else if (isCurvedTool || isArrowTool || selNotes.length > 0) {
            const showFlipBtn = hasSelFlip || flippableKinds.has(tool) || rotatableKinds.has(tool);
            items = (
              <>
                {showFlipBtn && (
                  <button type="button" className="canvas-hint-btn" onClick={handleFlipClick}>
                    ⇄ {L('Invertir', 'Flip')} <kbd>F</kbd>
                  </button>
                )}
                {(hasSelCurved || isCurvedTool) ? (
                  <>
                    <span>{L('Tiradores ámbar: cola, punta y curva', 'Amber handles: tail, head & curve')}</span>
                    <span><kbd>Shift</kbd>+{L('rueda', 'wheel')} / ↘: {L('escalar', 'scale')}</span>
                    <span><kbd>Alt</kbd>+{L('rueda', 'wheel')}: {L('largo', 'length')}</span>
                  </>
                ) : (
                  <>
                    <span><kbd>R</kbd> / <kbd>[</kbd><kbd>]</kbd>: {L('rotar', 'rotate')}</span>
                    <span><kbd>Shift</kbd>+{L('rueda', 'wheel')} / ↘: {L('escalar', 'scale')}</span>
                    <span><kbd>Alt</kbd>+{L('rueda', 'wheel')}: {L('ancho/largo', 'width/length')}</span>
                    {selNotes.length > 0 && <span>{L('Doble clic: editar', 'Double-click: edit')}</span>}
                  </>
                )}
              </>
            );
          } else if (isMultiAtomSel) {
            items = (
              <>
                <span><kbd>R</kbd> / <kbd>[</kbd><kbd>]</kbd>: {L('rotar (Shift: 15°)', 'rotate (Shift: 15°)')}</span>
                <span><kbd>Tab</kbd>: {L('ángulo', 'angle')}</span>
                <span>↘: {L('escalar', 'scale')}</span>
                <span><kbd>Ctrl</kbd>+<kbd>D</kbd>: {L('duplicar', 'duplicate')}</span>
              </>
            );
          }

          if (!items) return null;
          return (
            <div
              ref={hintPillRef}
              className={`canvas-hint-pill${hintDockPos !== null ? ' docked' : ''}`}
              style={hintDockPos !== null ? { left: `${hintDockPos}px` } : undefined}
              role="status"
              aria-live="polite"
            >
              <div className="canvas-hint-items">{items}</div>
              <button
                type="button"
                className="canvas-hint-dismiss"
                title={L('Ocultar esta barra de sugerencias', 'Hide this hint bar')}
                onClick={() => {
                  setHideCanvasHints(true);
                  try { localStorage.setItem('radicraft-hide-canvas-hints', '1'); } catch { /* ignore */ }
                }}
              >
                {L('No mostrar más', "Don't show again")}
              </button>
            </div>
          );
        })()}
        {contextMenu && (() => {
          const selAtomIds = new Set(selected.filter((sid) => atomMap.has(sid)));
          const selAtomCount = selAtomIds.size;
          const selNoteCount = selected.filter((sid) => drawing.notes.some((n) => n.id === sid)).length;
          const hasSelAtoms = selAtomCount > 0;
          const isStructureCtx = Boolean(contextMenu.atomId || contextMenu.bondId || (contextMenu.isSelection && hasSelAtoms));
          const isNoteCtx = !isStructureCtx && Boolean(contextMenu.noteId || contextMenu.isSelection);
          const hitAt = contextMenu.atomId ? atomMap.get(contextMenu.atomId) : undefined;
          const gKey = hitAt ? normalizeGroupKey(hitAt.element) : '';
          const grp = gKey ? GROUP_DEFINITIONS[gKey] : undefined;
          const hitBond = contextMenu.bondId ? drawing.bonds.find((b) => b.id === contextMenu.bondId) : undefined;
          const singleSelNote = selected.length === 1 ? drawing.notes.find((n) => n.id === selected[0]) : undefined;
          const hitN = (contextMenu.noteId ? drawing.notes.find((n) => n.id === contextMenu.noteId) : undefined) ?? singleSelNote;
          const hasExternalBond = drawing.bonds.some((b) => (selAtomIds.has(b.a) && !selAtomIds.has(b.b)) || (!selAtomIds.has(b.a) && selAtomIds.has(b.b)));
          const isSingleAtom = selAtomCount === 1 && selNoteCount === 0;
          const isPartialFragment = selAtomCount > 1 && hasExternalBond;
          const isWholeMolecule = selAtomCount >= 2 && !hasExternalBond;
          const anchorAtomId = hitAt?.id ?? (hitBond ? hitBond.a : Array.from(selAtomIds)[0]);
          const canSelectWhole = Boolean(anchorAtomId && (isSingleAtom || isPartialFragment) && getConnectedAtomIds(anchorAtomId).length > selAtomCount);
          const hasMultipleSeparateItems = (() => {
            if (selNoteCount > 0 && selAtomCount > 0) return true;
            if (selNoteCount > 1) return true;
            if (selAtomCount <= 1) return false;
            const visited = new Set<string>();
            const start = Array.from(selAtomIds)[0];
            const stack = [start];
            while (stack.length) {
              const cur = stack.pop()!;
              if (visited.has(cur)) continue;
              visited.add(cur);
              drawing.bonds.forEach((b) => {
                if (b.a === cur && selAtomIds.has(b.b) && !visited.has(b.b)) stack.push(b.b);
                if (b.b === cur && selAtomIds.has(b.a) && !visited.has(b.a)) stack.push(b.a);
              });
            }
            return visited.size < selAtomCount;
          })();
          return (
          <div className="canvas-context-menu" style={{ left: contextMenu.x, top: contextMenu.y }} onClick={(e) => e.stopPropagation()} onContextMenu={(e) => e.preventDefault()}>
            {(isStructureCtx || isNoteCtx) && selected.length > 0 && (
              <>
                <div className="ctx-color-bar" onMouseLeave={() => setCtxHoverColor(null)}>
                  <button
                    type="button"
                    className="ctx-color-dot ctx-color-reset"
                    title={L('Color automático (restablecer)', 'Auto color (reset)')}
                    onMouseEnter={() => setCtxHoverColor('')}
                    onClick={() => { applySelectionColor(''); setCtxHoverColor(null); setContextMenu(null); }}
                  >
                    ∅
                  </button>
                  {locColorSwatches.filter((s) => s.value).map((sw) => (
                    <button
                      key={sw.value}
                      type="button"
                      className={`ctx-color-dot ${selectedColorValue.toLowerCase() === sw.value.toLowerCase() ? 'active' : ''}`}
                      style={{ background: sw.value }}
                      title={sw.label}
                      onMouseEnter={() => setCtxHoverColor(sw.value)}
                      onClick={() => { applySelectionColor(sw.value); setCtxHoverColor(null); setContextMenu(null); }}
                    />
                  ))}
                  <label className="ctx-color-dot ctx-color-custom" title={L('Color personalizado…', 'Custom color…')}>
                    +
                    <input
                      type="color"
                      value={/^#[0-9a-fA-F]{6}$/.test(selectedColorValue) ? selectedColorValue : '#4f46e5'}
                      onInput={(e) => setCtxHoverColor((e.target as HTMLInputElement).value)}
                      onChange={(e) => { applySelectionColor(e.target.value); setCtxHoverColor(null); setContextMenu(null); }}
                    />
                  </label>
                </div>
                <div className="ctx-sep"/>
              </>
            )}
            {isStructureCtx && (
              <>
                {hitAt && grp && (
                  <button type="button" onClick={() => { setSelected([hitAt.id]); setTimeout(() => expandSelectedGroup(), 0); setContextMenu(null); }}>
                    ✦ {L(`Expandir grupo ${grp.label}`, `Expand group ${grp.label}`)}
                  </button>
                )}
                {hitAt && (
                  <button type="button" onClick={() => { setInlineLabel({ atomId: hitAt.id, value: hitAt.element === 'C' ? '' : hitAt.element }); setContextMenu(null); }}>
                    ✎ {L('Editar etiqueta / grupo…', 'Edit atom / group label…')}
                  </button>
                )}
                {hitAt && (
                  <>
                    <button
                      type="button"
                      className={hitAt.sphere ? 'active' : undefined}
                      onClick={() => {
                        commit({
                          ...drawing,
                          atoms: drawing.atoms.map((a) => a.id === hitAt.id
                            ? (a.sphere
                              ? { ...a, sphere: undefined, sphereColor: undefined, sphereRadius: undefined }
                              : { ...a, sphere: true, sphereColor: a.sphereColor ?? SPHERE_COLOR_PRESETS[0].value, sphereRadius: a.sphereRadius ?? DEFAULT_SPHERE_RADIUS, showLabel: false })
                            : a),
                        });
                      }}
                    >
                      {hitAt.sphere ? '◉' : '◯'} {L(hitAt.sphere ? 'Quitar esfera de sustituyente' : 'Mostrar como esfera R', hitAt.sphere ? 'Remove substituent sphere' : 'Show as R-sphere')}
                    </button>
                    {hitAt.sphere && (
                      <div className="ctx-sphere-panel">
                        <div className="ctx-sphere-colors">
                          {SPHERE_COLOR_PRESETS.map((p) => {
                            const sc = getSphereColors(p.value, documentStyle.darkCanvas);
                            const isAct = (hitAt.sphereColor ?? SPHERE_COLOR_PRESETS[0].value).toLowerCase() === p.value.toLowerCase();
                            return (
                              <button
                                key={p.value}
                                type="button"
                                className={`ctx-sphere-dot ${isAct ? 'active' : ''}`}
                                style={{ background: sc.fill, borderColor: sc.stroke }}
                                title={L(p.es, p.en)}
                                onClick={() => commit({
                                  ...drawing,
                                  atoms: drawing.atoms.map((a) => a.id === hitAt.id ? { ...a, sphereColor: p.value } : a),
                                })}
                              />
                            );
                          })}
                          <label className="ctx-color-dot ctx-color-custom" title={L('Color de esfera personalizado…', 'Custom sphere color…')}>
                            +
                            <input
                              type="color"
                              value={/^#[0-9a-fA-F]{6}$/.test(hitAt.sphereColor ?? '') ? (hitAt.sphereColor as string) : SPHERE_COLOR_PRESETS[0].value}
                              onChange={(e) => commit({
                                ...drawing,
                                atoms: drawing.atoms.map((a) => a.id === hitAt.id ? { ...a, sphereColor: e.target.value } : a),
                              })}
                            />
                          </label>
                        </div>
                        <div className="ctx-sphere-size">
                          <span className="ctx-sphere-lbl">{L('Radio', 'Size')}</span>
                          <button type="button" onClick={() => commit({ ...drawing, atoms: drawing.atoms.map((a) => a.id === hitAt.id ? { ...a, sphereRadius: Math.max(8, (a.sphereRadius ?? DEFAULT_SPHERE_RADIUS) - 2) } : a) })}>−</button>
                          <span className="ctx-sphere-val">{hitAt.sphereRadius ?? DEFAULT_SPHERE_RADIUS}</span>
                          <button type="button" onClick={() => commit({ ...drawing, atoms: drawing.atoms.map((a) => a.id === hitAt.id ? { ...a, sphereRadius: Math.min(28, (a.sphereRadius ?? DEFAULT_SPHERE_RADIUS) + 2) } : a) })}>+</button>
                          <button
                            type="button"
                            className={`ctx-sphere-txt ${hitAt.showLabel ? 'active' : ''}`}
                            title={L('Mostrar/ocultar texto dentro de la esfera', 'Toggle text inside sphere')}
                            onClick={() => commit({ ...drawing, atoms: drawing.atoms.map((a) => a.id === hitAt.id ? { ...a, showLabel: !a.showLabel } : a) })}
                          >
                            R
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}
                {hitBond && (
                  <div className="ctx-bond-row">
                    {[
                      { k: 'single', sym: '─', lbl: L('Simple', 'Single') },
                      { k: 'double', sym: '═', lbl: L('Doble', 'Double') },
                      { k: 'triple', sym: '≡', lbl: L('Triple', 'Triple') },
                      { k: 'wedge', sym: '▸', lbl: L('Cuña', 'Wedge') },
                      { k: 'hash', sym: '┄', lbl: L('Discontinuo', 'Hash') },
                    ].map((opt) => (
                      <button
                        key={opt.k}
                        type="button"
                        title={opt.lbl}
                        className={hitBond.kind === opt.k ? 'active' : ''}
                        onClick={() => {
                          const updatedBond = { ...hitBond, kind: opt.k };
                          const nextBonds = drawing.bonds.map((b) => b.id === hitBond.id ? updatedBond : b);
                          const nextNotes = stripConflictingAromaticRings(drawing.notes, updatedBond, drawing.atoms, nextBonds);
                          commit({ ...drawing, bonds: nextBonds, notes: nextNotes });
                          setContextMenu(null);
                        }}
                      >
                        {opt.sym}
                      </button>
                    ))}
                  </div>
                )}
                {canSelectWhole && anchorAtomId && (
                  <button type="button" onClick={() => { setSelected(getConnectedAtomIds(anchorAtomId)); setContextMenu(null); }}>
                    ⬡ {L('Seleccionar molécula completa', 'Select whole molecule')}
                  </button>
                )}
                {(hitAt || hitBond || canSelectWhole) && <div className="ctx-sep"/>}
                {isWholeMolecule && (
                  <>
                    <button type="button" onClick={() => { clean(); setContextMenu(null); }}>✧ {L('Optimizar estructura 2D', 'Clean 2D structure')}</button>
                    <button type="button" onClick={() => { rotate(); setContextMenu(null); }}>↻ {L('Girar 90°', 'Rotate 90°')}</button>
                    <button type="button" onClick={() => { rotateSelection(true, false); setContextMenu(null); }}>⇄ {L('Voltear horizontalmente', 'Flip horizontally')}</button>
                    <button type="button" onClick={() => { setScaleInput('125'); setScaleDialogOpen(true); setContextMenu(null); }}>⤢ {L('Escalar selección…', 'Scale selection…')}</button>
                  </>
                )}
                {hasMultipleSeparateItems && (
                  <>
                    <button type="button" onClick={() => { alignSelection('h'); setContextMenu(null); }}>⬌ {L('Alinear horizontalmente', 'Align horizontally')}</button>
                    <button type="button" onClick={() => { alignSelection('v'); setContextMenu(null); }}>⬍ {L('Alinear verticalmente', 'Align vertically')}</button>
                  </>
                )}
                {isWholeMolecule && (
                  <>
                    <div className="ctx-sep"/>
                    <button type="button" onClick={() => { void openCompChemBuilder(); setContextMenu(null); }}>⚛ {L('Generar input Gaussian / ORCA…', 'Build Gaussian / ORCA input…')}</button>
                    <button type="button" onClick={() => { openNmrSimulator('1H'); setContextMenu(null); }}>∿ {L('Simular espectro RMN (¹H / ¹³C)…', 'Simulate NMR spectrum (¹H / ¹³C)…')}</button>
                    <button type="button" onClick={() => { void exportXyz(); setContextMenu(null); }}>◈ {L('Ver en 3D / Z-Matrix…', 'View in 3D / Z-Matrix…')}</button>
                    <div className="ctx-sep"/>
                    {activeCanonicalSmiles && (
                      <button type="button" onClick={() => { navigator.clipboard?.writeText(activeCanonicalSmiles); setNotice(L('SMILES copiado', 'SMILES copied')); setContextMenu(null); }}>
                        ⎘ {L('Copiar SMILES', 'Copy SMILES')}
                      </button>
                    )}
                    <button type="button" onClick={() => { void copyPngToClipboard(); setContextMenu(null); }}>▢ {L('Copiar PNG 600 DPI (Word/PPT)', 'Copy 600 DPI PNG (Word/PPT)')}</button>
                  </>
                )}
                <button type="button" onClick={() => { duplicateSelection(); setContextMenu(null); }}>❏ {L(isSingleAtom ? 'Duplicar átomo' : isPartialFragment ? 'Duplicar fragmento' : 'Duplicar selección', isSingleAtom ? 'Duplicate atom' : isPartialFragment ? 'Duplicate fragment' : 'Duplicate selection')}</button>
                <button type="button" className="ctx-danger" onClick={() => { removeSelection(); setContextMenu(null); }}>⌫ {L('Eliminar', 'Delete')}</button>
              </>
            )}
            {isNoteCtx && (
              <>
                {hitN && hitN.kind !== 'newman_circle' && (
                  <button type="button" onClick={() => {
                    if (hitN.kind === 'latex') setLatexModal({ noteId: hitN.id, x: hitN.x, y: hitN.y, tex: hitN.text ?? '', fontSize: hitN.fontSize ?? 18, color: hitN.color ?? '' });
                    else if (hitN.kind === 'text') setTextModal({ noteId: hitN.id, x: hitN.x, y: hitN.y, text: hitN.text ?? '', fontFamily: hitN.fontFamily ?? documentStyle.font, fontSize: hitN.fontSize ?? 16, bold: Boolean(hitN.bold), italic: Boolean(hitN.italic), underline: Boolean(hitN.underline), textAlign: hitN.textAlign ?? 'start', color: hitN.color ?? '' });
                    else setEditingNote(hitN);
                    setContextMenu(null);
                  }}>
                    ✎ {L('Editar propiedades…', 'Edit properties…')}
                  </button>
                )}
                {hitN && (hitN.kind === 'arrow' || hitN.kind === 'dashed_arrow' || hitN.kind === 'hv_arrow' || hitN.kind === 'equilibrium' || hitN.kind === 'equilibrium_fwd' || hitN.kind === 'retro' || hitN.kind === 'no_reaction') && (
                  <button type="button" onClick={() => { openStoichiometryForArrow(hitN); setContextMenu(null); }}>
                    ⚖ {L('Calcular estequiometría…', 'Calculate stoichiometry…')}
                  </button>
                )}
                {selected.length > 1 && (
                  <>
                    <button type="button" onClick={() => { alignSelection('h'); setContextMenu(null); }}>⬌ {L('Alinear horizontalmente', 'Align horizontally')}</button>
                    <button type="button" onClick={() => { alignSelection('v'); setContextMenu(null); }}>⬍ {L('Alinear verticalmente', 'Align vertically')}</button>
                  </>
                )}
                <button type="button" onClick={() => { rotate(); setContextMenu(null); }}>↻ {L('Girar 90°', 'Rotate 90°')}</button>
                <button type="button" onClick={() => { setScaleInput('125'); setScaleDialogOpen(true); setContextMenu(null); }}>⤢ {L('Escalar selección…', 'Scale selection…')}</button>
                <div className="ctx-sep"/>
                <button type="button" onClick={() => { duplicateSelection(); setContextMenu(null); }}>❏ {L('Duplicar', 'Duplicate')}</button>
                <button type="button" className="ctx-danger" onClick={() => { removeSelection(); setContextMenu(null); }}>⌫ {L('Eliminar', 'Delete')}</button>
              </>
            )}
            {!isStructureCtx && !isNoteCtx && (
              <>
                <button type="button" onClick={() => { setQuickImportOpen(true); setContextMenu(null); }}>⌕ {L('Importar estructura…', 'Import structure…')}</button>
                <button type="button" onClick={() => { setTextModal({ x: contextMenu.canvasPt.x, y: contextMenu.canvasPt.y, text: '', fontFamily: documentStyle.font, fontSize: 16, bold: false, italic: false, underline: false, textAlign: 'start', color: activeDrawColor }); setContextMenu(null); }}>T₂ {L('Añadir texto enriquecido…', 'Add rich text…')}</button>
                <button type="button" onClick={() => { setLatexModal({ x: contextMenu.canvasPt.x, y: contextMenu.canvasPt.y, tex: '', fontSize: 18, color: activeDrawColor }); setContextMenu(null); }}>Σ {L('Añadir ecuación LaTeX…', 'Add LaTeX equation…')}</button>
                {(drawing.atoms.length > 0 || drawing.notes.length > 0) && (
                  <>
                    <div className="ctx-sep"/>
                    <button type="button" onClick={() => { setSelected([...drawing.atoms.map((a) => a.id), ...drawing.notes.map((n) => n.id)]); setContextMenu(null); }}>{L('Seleccionar todo', 'Select all')}</button>
                    <button type="button" onClick={() => { fitToContent(); setContextMenu(null); }}>⊞ {L('Encuadrar en pantalla', 'Fit to view')}</button>
                    <button type="button" onClick={() => { void copyPngToClipboard(); setContextMenu(null); }}>▢ {L('Copiar PNG 600 DPI', 'Copy 600 DPI PNG')}</button>
                  </>
                )}
              </>
            )}
          </div>
          );
        })()}
        <div className="canvas-quickbar"><button onClick={undo} disabled={!history.length} title={`${L('Paso anterior / Deshacer (Ctrl+Z)', 'Undo (Ctrl+Z)')}${history.length ? ` · ${history.length}` : ''}`}><Icon name="undo" size={18}/></button><button onClick={redo} disabled={!future.length} title={`${L('Paso siguiente / Rehacer (Ctrl+Y)', 'Redo (Ctrl+Y)')}${future.length ? ` · ${future.length}` : ''}`}><Icon name="redo" size={18}/></button><span className="qb-sep"/><button onClick={() => rotateSelection(false, true)} disabled={!selected.length} title={L('Voltear verticalmente la selección', 'Flip selection vertically')}>⇅</button><button onClick={() => { if (drag?.sticky) finishStickyDrag(false); else if (selectionBounds) startStickyDrag({ x: selectionBounds.cx, y: selectionBounds.cy }); }} disabled={!selected.length} className={drag?.sticky ? 'active' : ''} title={L('Mover selección sin mantener clic (clic en el lienzo para soltar · Esc cancelar)', 'Move selection without holding click (click canvas to drop · Esc cancel)')}>✥</button><button onClick={() => setGridMode((m) => m === 'dots' ? 'hex' : m === 'hex' ? 'none' : 'dots')} className={gridMode !== 'none' ? 'active' : ''} title={`${L('Cuadrícula', 'Grid')}: ${gridMode === 'dots' ? L('Puntos (clic para Hexagonal)', 'Dots (click for Hexagonal)') : gridMode === 'hex' ? L(`Hexagonal ${gridScale}% · ${gridAngle}° (clic para ocultar)`, `Hexagonal ${gridScale}% · ${gridAngle}° (click to hide)`) : L('Oculta (clic para Puntos)', 'Hidden (click for Dots)')}`}>{gridMode === 'hex' ? '⬡' : '▦'}</button><button onClick={() => setGridPopoverOpen((o) => !o)} className={gridPopoverOpen ? 'active' : ''} title={L('Configurar escala y ángulo de la cuadrícula', 'Configure grid scale & angle')} style={{ width: 24, fontSize: 12 }}>▴</button><button onClick={() => setSmartGuidesEnabled((g) => !g)} className={smartGuidesEnabled ? 'active' : ''} title={smartGuidesEnabled ? L('Guías magnéticas de alineación: ACTIVADAS (centra moléculas, flechas y ecuaciones al arrastrar)', 'Smart alignment guides: ON (centers molecules, arrows & equations while dragging)') : L('Guías magnéticas de alineación: DESACTIVADAS', 'Smart alignment guides: OFF')}>⫯</button><button onClick={() => setStickyGraphicTool((v) => !v)} className={stickyGraphicTool ? 'active' : ''} title={stickyGraphicTool ? L(`Colocación continua: ACTIVADA (${formatShortcutCombo(resolvedShortcuts.action_toggle_continuous || 'alt+c')})`, `Continuous placement: ON (${formatShortcutCombo(resolvedShortcuts.action_toggle_continuous || 'alt+c')})`) : L(`Colocación única: ACTIVADA (${formatShortcutCombo(resolvedShortcuts.action_toggle_continuous || 'alt+c')} para modo continuo)`, `Single placement: ON (${formatShortcutCombo(resolvedShortcuts.action_toggle_continuous || 'alt+c')} for continuous mode)`)}>∞</button>
        {gridPopoverOpen && <div className="grid-popover" onClick={(e) => e.stopPropagation()}>
          <div className="gp-head"><span>{L('CUADRÍCULA', 'GRID')}</span><button onClick={() => setGridPopoverOpen(false)}>×</button></div>
          <div className="gp-modes">
            <button className={gridMode === 'dots' ? 'active' : ''} onClick={() => setGridMode('dots')}>{L('Puntos', 'Dots')}</button>
            <button className={gridMode === 'hex' ? 'active' : ''} onClick={() => setGridMode('hex')}>Hexagonal</button>
            <button className={gridMode === 'none' ? 'active' : ''} onClick={() => setGridMode('none')}>{L('Oculta', 'Hidden')}</button>
          </div>
          {gridMode === 'hex' && (
            <div className="gp-snap-row">
              <span>{L('Ajustar al grid', 'Snap to grid')}</span>
              <button type="button" className={`gp-switch ${gridSnap ? 'on' : ''}`} onClick={() => setGridSnap((s) => !s)}>{gridSnap ? 'ON' : 'OFF'}</button>
            </div>
          )}
          <label className="gp-field">
            <span>{L('Escala:', 'Scale:')} <EditableNumber lang={lang} value={gridScale} min={25} max={400} suffix="%" onChange={setGridScale} /></span>
            <input type="range" min={50} max={250} step={5} value={Math.min(250, Math.max(50, gridScale))} onChange={(e) => setGridScale(Number(e.target.value))}/>
            <div className="gp-chips">{[75, 100, 125, 150, 200].map((s) => <button key={s} className={gridScale === s ? 'active' : ''} onClick={() => setGridScale(s)}>{s}%</button>)}</div>
          </label>
          <label className="gp-field">
            <span>{L('Contraste:', 'Contrast:')} <EditableNumber lang={lang} value={gridContrast} min={10} max={100} suffix="%" onChange={setGridContrast} /></span>
            <input type="range" min={10} max={100} step={5} value={Math.min(100, Math.max(10, gridContrast))} onChange={(e) => setGridContrast(Number(e.target.value))}/>
            <div className="gp-chips">{[20, 35, 55, 80, 100].map((c) => <button key={c} className={gridContrast === c ? 'active' : ''} onClick={() => setGridContrast(c)}>{c}%</button>)}</div>
          </label>
          <label className="gp-field">
            <span>{L('Ángulo:', 'Angle:')} <EditableNumber lang={lang} value={gridAngle} min={-180} max={180} suffix="°" onChange={(v) => setGridAngle(((v % 180) + 180) % 180)} /></span>
            <input type="range" min={0} max={180} step={1} value={gridAngle} onChange={(e) => setGridAngle(Number(e.target.value))}/>
            <div className="gp-chips">{[{ l: '0°', v: 0 }, { l: L('30° Base', '30° Flat'), v: 30 }, { l: '45°', v: 45 }, { l: '60°', v: 60 }, { l: L('90° Base', '90° Flat'), v: 90 }].map((a) => <button key={a.v} className={gridAngle === a.v ? 'active' : ''} onClick={() => setGridAngle(a.v)}>{a.l}</button>)}</div>
          </label>
        </div>}{tool === 'ring' && <button onClick={() => { setRotationInput(String(ringAngle)); setRotationDialog('ring'); }} className={ringAngle !== 0 ? 'active' : ''} title={L(`Ángulo de anillo: ${ringAngle}°`, `Ring angle: ${ringAngle}°`)} style={{ width: 'auto', padding: '0 8px', fontSize: 12, fontWeight: 700 }}>↻ {ringAngle}°</button>}{tool === 'mirror' && <button onClick={() => { setRotationInput(String(mirrorAngle)); setRotationDialog('mirror'); }} className="active" title={L(`Ángulo del plano espejo: ${mirrorAngle}°`, `Mirror plane angle: ${mirrorAngle}°`)} style={{ width: 'auto', padding: '0 8px', fontSize: 12, fontWeight: 700 }}>↻ {mirrorAngle}°</button>}{ORBITAL_KIND_SET.has(tool) && <button onClick={() => { setRotationInput(String(orbitalAngle)); setRotationDialog('orbital'); }} className={orbitalAngle !== 0 ? 'active' : ''} title={L(`Ángulo del orbital: ${orbitalAngle}°`, `Orbital angle: ${orbitalAngle}°`)} style={{ width: 'auto', padding: '0 8px', fontSize: 12, fontWeight: 700 }}>↻ {orbitalAngle}°</button>}{ARROW_TOOL_SET.has(tool) && <button onClick={() => { setRotationInput(String(arrowAngle)); setRotationDialog('arrow'); }} className={arrowAngle !== 0 ? 'active' : ''} title={L(`Ángulo de flecha: ${arrowAngle}°`, `Arrow angle: ${arrowAngle}°`)} style={{ width: 'auto', padding: '0 8px', fontSize: 12, fontWeight: 700 }}>↻ {arrowAngle}°</button>}<button onClick={fitToContent} title={L('Encuadrar molécula en pantalla', 'Fit molecule to view')}>⊞</button><span className="qb-sep"/><button onClick={newProject} disabled={!drawing.atoms.length && !drawing.notes.length} title={L('Vaciar lienzo', 'Clear canvas')}>⌫</button></div><div className="zoom-controls"><button onClick={() => setZoom((z) => Math.max(25, z - 10))}><Icon name="zoomOut" size={16}/></button><span><EditableNumber lang={lang} value={zoom} min={25} max={300} suffix="%" onChange={setZoom} /></span><button onClick={() => setZoom((z) => Math.min(300, z + 10))}><Icon name="zoomIn" size={16}/></button><button className="fit-btn" title={L('Encuadrar molécula en pantalla', 'Fit molecule to view')} onClick={fitToContent}>↗</button></div></div>
        <div className="bottom-strip"><div className="bottom-status"><span className="status-dot"/> {t('allChangesSaved')} <span className="status-sep">·</span> {drawing.atoms.length} {t('atomsWord')} <span className="status-sep">·</span> {drawing.bonds.length} {t('bondsWord')}</div></div>
      </section>
      <aside className={`rightbar ${panelOpen ? '' : 'panel-collapsed'}`}><div className="panel-heading"><div><span className="eyebrow">{t('molecularAnalysis')}</span><h2>{t('properties')}</h2></div><button className="dots-btn" aria-label={panelOpen ? L('Contraer propiedades', 'Collapse properties') : L('Expandir propiedades', 'Expand properties')} title={panelOpen ? L('Contraer panel (E)', 'Collapse panel (E)') : L('Expandir panel (E)', 'Expand panel (E)')} onClick={() => setPanelOpen((open) => !open)}>{panelOpen ? '›' : '‹'}</button></div>
        {isomerRelation && (
          <div className="isomer-card" style={{ borderColor: isomerRelation.badgeColor }}>
            <span className="eyebrow">{t('stereoRelation')}</span>
            <strong style={{ color: isomerRelation.badgeColor }}>{isomerRelation.label}</strong>
            <p>{isomerRelation.detail}</p>
          </div>
        )}
        {structureWarnings.length > 0 && (
          <div className="struct-warn-box" title={L('Advertencias no intrusivas de validación química', 'Non-intrusive chemical validation warnings')}>
            <strong>{t('reviewStructure')}</strong>
            <span>{structureWarnings.join(' · ')}</span>
          </div>
        )}
        {showMolecularAnalysis ? <>
          <div className="right-section">
            <button type="button" className="group-toggle" onClick={() => toggleSection('rightProps')}><span>{L('Resumen y masa', 'Summary & mass')}</span><span className="chev">{openSections.rightProps ? '▾' : '▸'}</span></button>
            {openSections.rightProps && <>
              <div className="molecule-card"><div className="molecule-card-top"><div className="molecule-glyph"><svg viewBox="0 0 40 40" fill="none"><path d="M21.9 20.5 L23.5 20.7 M21.9 17.4 L24.5 17.8 M21.9 14.3 L25.5 14.9 M21.9 11.3 L26.5 12.1" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" opacity=".45"/><path d="M22 25 L30.42 13.51 L34.05 17.4 Z" fill="currentColor"/><path d="M31.03 12.69 L32.05 11.29 L36.38 15.93 L34.91 16.85 Z" fill="currentColor" opacity=".6"/><path d="M32.59 10.55 L33.79 8.91 C36.04 8.24 39.7 12.16 38.87 14.36 L37.15 15.44 Z" fill="#f43f5e"/><path d="M4.5 33 L11 25 L22 25 L28.5 33" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round"/><path d="M8 34.4 L13.1 28.1" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/><circle cx="9.6" cy="20.4" r="2.0" fill="#f43f5e"/></svg></div><div><strong>{activeTab.name}</strong><span>{selectionAtoms.length ? t('activeSelection') : t('singleCompound')}</span></div><button className="card-menu" title={L('Insertar análisis en el lienzo', 'Insert analysis on canvas')} onClick={insertAnalysisBox}>+T</button></div><div className="formula">{activeFormula}</div><div className="formula-caption">{propertyScope.toUpperCase()} · {t('molecularFormula')}</div></div>
              <div className="stats-grid"><div className="stat-card"><span>{t('exactMass')}</span><strong>{activeExactMass.toFixed(4)} <small>Da</small></strong></div><div className="stat-card"><span>{t('molWeight')}</span><strong>{activeMolecularWeight.toFixed(2)} <small>g/mol</small></strong></div></div>
              <button type="button" className="summary-copy-btn" onClick={copyFullSummary}>{L('Copiar ficha completa', 'Copy full summary')}</button>
              {msAdducts && (
                <div className="identifier" style={{ marginTop: 8 }}>
                  <div className="field-label">{t('msAdducts')}</div>
                  <div className="ms-adducts-row" title={L('Iones frecuentes en espectrometría de masas ESI (m/z)', 'Common ESI mass spectrometry ions (m/z)')}>
                    <span><b>[M+H]⁺</b> {msAdducts.mhPlus.toFixed(4)}</span>
                    <span><b>[M+Na]⁺</b> {msAdducts.mNaPlus.toFixed(4)}</span>
                    <span><b>[M−H]⁻</b> {msAdducts.mhMinus.toFixed(4)}</span>
                  </div>
                  <button
                    type="button"
                    className="summary-copy-btn"
                    style={{ marginTop: 6 }}
                    onClick={() => setIsotopeOpen(true)}
                  >
                    {L('Patrón isotópico MS…', 'MS isotopic pattern…')}
                  </button>
                </div>
              )}
              <div className="nmr-quick-row">
                <button type="button" onClick={() => openNmrSimulator('1H')} title={L('Abrir simulador RMN en protón (¹H)', 'Open proton (¹H) NMR simulator')}>
                  <Icon name="nmr" size={13}/> <span>{t('nmr1H')}</span>
                </button>
                <button type="button" onClick={() => openNmrSimulator('13C')} title={L('Abrir simulador RMN en carbono (¹³C)', 'Open carbon (¹³C) NMR simulator')}>
                  <Icon name="nmr" size={13}/> <span>{t('nmr13C')}</span>
                </button>
              </div>
              {(() => {
                const arrowKinds = new Set(['arrow', 'dashed_arrow', 'hv_arrow', 'equilibrium', 'equilibrium_fwd', 'retro', 'no_reaction']);
                const targetArrow =
                  drawing.notes.find((n) => arrowKinds.has(n.kind) && selected.includes(n.id))
                  ?? drawing.notes.find((n) => arrowKinds.has(n.kind));
                if (!targetArrow) return null;
                return (
                  <button
                    type="button"
                    className="summary-copy-btn"
                    style={{ marginTop: 6, width: '100%' }}
                    onClick={() => openStoichiometryForArrow(targetArrow)}
                    title={L('Calcular tabla de estequiometría alrededor de la flecha de reacción', 'Calculate stoichiometry table around the reaction arrow')}
                  >
                    ⚖ {L('Tabla de estequiometría…', 'Stoichiometry table…')}
                  </button>
                );
              })()}
            </>}
          </div>
          <div className="right-section">
            <button type="button" className="group-toggle" onClick={() => toggleSection('rightIds')}><span>{L('Identificadores', 'Identifiers')}</span><span className="chev">{openSections.rightIds ? '▾' : '▸'}</span></button>
            {openSections.rightIds && <>
              <div className="identifier" style={{ marginTop: 0 }}><div className="field-label">{t('iupacName')} <span className="iupac-actions">{!autoLookupIupac && !offlineMode && !iupacName.value && !iupacName.loading && activeCanonicalSmiles && <span className="copy" onClick={() => setIupacManualSmiles(activeCanonicalSmiles.trim())}>{L('Consultar PubChem', 'Lookup PubChem')}</span>}{iupacName.value && <span className="copy" onClick={() => { const maxY = Math.max(...drawing.atoms.map((a) => a.y)); const cx = drawing.atoms.reduce((s, a) => s + a.x, 0) / (drawing.atoms.length || 1); commit({ ...drawing, notes: [...drawing.notes, { id: id(), x: cx - 70, y: maxY + 38, kind: 'text', text: iupacName.value }] }); setNotice(L('Nombre IUPAC insertado en el lienzo', 'IUPAC name inserted on canvas')); }}>{t('toCanvas')}</span>}{iupacName.value && <span className="copy" onClick={() => { navigator.clipboard?.writeText(iupacName.value); setNotice(L('Nombre IUPAC copiado', 'IUPAC name copied')); }}>{t('copy')}</span>}</span></div><div className={`code-box ${!iupacName.value ? 'muted' : ''}`}>{iupacName.loading ? t('calculatingIupac') : (iupacName.value || (offlineMode ? L('Modo avión activo (sin red)', 'Airplane mode active (offline)') : !autoLookupIupac ? L('Búsqueda automática desactivada (privacidad)', 'Auto-lookup off (privacy)') : t('notAvailable')))}</div></div>
              {iupacName.inchiKey && <div className="identifier"><div className="field-label">INCHIKEY <span className="copy" onClick={() => { navigator.clipboard?.writeText(iupacName.inchiKey); setNotice(L('InChIKey copiado', 'InChIKey copied')); }}>{t('copy')}</span></div><div className="code-box">{iupacName.inchiKey}</div></div>}
              <div className="identifier"><div className="field-label">{t('canonicalSmiles')} <span className="copy" onClick={() => { if (activeCanonicalSmiles) { navigator.clipboard?.writeText(activeCanonicalSmiles); setNotice(L('SMILES copiado', 'SMILES copied')); } }}>{t('copy')}</span></div><div className="code-box">{activeCanonicalSmiles || t('notAvailable')}</div></div>
              <div className="identifier"><div className="field-label">{t('elementalAnalysis')} <span className="copy" onClick={insertAnalysisBox}>{t('insertOnCanvas')}</span></div><div className="code-box">{elementalAnalysis.text}</div></div>
              {(physChem.cLogP !== undefined || physChem.tpsa !== undefined) && <div className="physchem-grid"><div className="physchem-pill"><span>cLogP</span><strong>{physChem.cLogP?.toFixed(2) ?? '—'}</strong></div><div className="physchem-pill"><span>TPSA (Å²)</span><strong>{physChem.tpsa?.toFixed(1) ?? '—'}</strong></div><div className="physchem-pill"><span>HBD / HBA</span><strong>{physChem.hbd ?? 0} / {physChem.hba ?? 0}</strong></div></div>}
            </>}
          </div>
        </> : (
          <div className="right-section">
            <button type="button" className="group-toggle" onClick={() => toggleSection('rightProps')}><span>{L('Resumen y masa', 'Summary & mass')}</span><span className="chev">{openSections.rightProps ? '▾' : '▸'}</span></button>
            {openSections.rightProps && (
              <div className="analysis-empty">
                <strong>{moleculeComponentCount > 1 ? `${moleculeComponentCount} ${t('molsOnCanvas')}` : t('noActiveMol')}</strong>
                <p>{moleculeComponentCount > 1 ? t('selectToAnalyze') : t('drawToAnalyze')}</p>
              </div>
            )}
          </div>
        )}
        <div className="right-section right-section-export">
          <button type="button" className="group-toggle" onClick={() => toggleSection('rightExport')}><span>{t('quickExport')}</span><span className="chev">{openSections.rightExport ? '▾' : '▸'}</span></button>
          {openSections.rightExport && <>
            {selected.length > 0 && (
              <div className="export-scope-row">
                <button type="button" className={exportScope === 'all' ? 'active' : ''} onClick={() => setExportScope('all')}>{L('Todo el lienzo', 'Full canvas')}</button>
                <button type="button" className={exportScope === 'selection' ? 'active' : ''} onClick={() => setExportScope('selection')}>{L('Solo selección', 'Selection only')}</button>
              </div>
            )}
            <button type="button" className="summary-copy-btn" style={{ marginBottom: 7 }} onClick={() => setExportPreviewOpen(true)}>
              {L('Vista previa de exportación…', 'Export preview…')}
            </button>
            <div className="export-grid"><button onClick={exportSvg}>SVG</button><button onClick={exportPdf}>PDF</button><button onClick={exportPng}>PNG</button><button onClick={exportCdxmlFile}>CDXML</button><button onClick={() => exportMol()}>MOL</button><button onClick={() => exportMol(true)}>SDF</button><button onClick={exportSmiles}>SMILES</button><button onClick={exportXyz} title={L('Abrir visor 3D interactivo y exportar .xyz / Z-Matrix', 'Open interactive 3D viewer and export .xyz / Z-Matrix')}>3D / XYZ / Z-Mat</button><button onClick={() => void copyPngToClipboard()} title={L('Copiar PNG transparente al portapapeles (Ctrl+Shift+C)', 'Copy transparent PNG to clipboard (Ctrl+Shift+C)')}>{t('copyPng')}</button></div>
          </>}
        </div>
        <div className="engine-note"><span className="engine-dot"/> {t('engineFoot')}</div>
      </aside>
    </div>
    {notice && <div className="toast"><span>✓</span> {notice}</div>}
    {textModal && <TextModal lang={lang} initial={textModal} swatches={locColorSwatches} isEdit={Boolean(textModal.noteId)} onClose={() => setTextModal(null)} onSave={(val) => {
      if (textModal.noteId) {
        commit({ ...drawing, notes: drawing.notes.map((n) => n.id === textModal.noteId ? { ...n, text: val.text, fontFamily: val.fontFamily, fontSize: val.fontSize, bold: val.bold, italic: val.italic, underline: val.underline, textAlign: val.textAlign, color: val.color || undefined } : n) });
        setNotice(L('Texto actualizado', 'Text updated'));
      } else {
        const created: Note = { id: id(), x: textModal.x, y: textModal.y, kind: 'text', text: val.text, fontFamily: val.fontFamily, fontSize: val.fontSize, bold: val.bold, italic: val.italic, underline: val.underline, textAlign: val.textAlign, color: val.color || undefined };
        commit({ ...drawing, notes: [...drawing.notes, created] });
        setSelected([created.id]);
        setTool('select');
      }
      setTextModal(null);
    }} />}
    {latexModal && <LatexModal lang={lang} initialTex={latexModal.tex} initialSize={latexModal.fontSize} initialColor={latexModal.color} swatches={locColorSwatches} isEdit={Boolean(latexModal.noteId)} onClose={() => setLatexModal(null)} onSave={(tex, fontSize, color) => {
      if (latexModal.noteId) {
        commit({ ...drawing, notes: drawing.notes.map((n) => n.id === latexModal.noteId ? { ...n, text: tex, fontSize, color: color || undefined } : n) });
        setNotice(L('Ecuación LaTeX actualizada', 'LaTeX equation updated'));
      } else {
        const created: Note = { id: id(), x: latexModal.x, y: latexModal.y, kind: 'latex', text: tex, fontSize, color: color || undefined };
        commit({ ...drawing, notes: [...drawing.notes, created] });
        setSelected([created.id]);
        setTool('select');
        setNotice(L('Ecuación LaTeX insertada (doble clic para editar)', 'LaTeX equation inserted (double-click to edit)'));
      }
      setLatexModal(null);
    }} />}
    {scaleDialogOpen && <div className="modal-backdrop" onClick={() => setScaleDialogOpen(false)}><div className="dialog" style={{ width: 'min(360px, 94vw)' }} onClick={(e) => e.stopPropagation()}><div className="dialog-head"><div><span className="eyebrow">{L('ESCALAR SELECCIÓN', 'SCALE SELECTION')}</span><h2>{L('Escala personalizada (%)', 'Custom scale (%)')}</h2></div><button onClick={() => setScaleDialogOpen(false)}>×</button></div>
      <label className="dialog-label">{L('Porcentaje de escala (ej. 50, 75, 125, 150, 200)', 'Scale percentage (e.g. 50, 75, 125, 150, 200)')}</label>
      <input className="text-input" type="number" min={10} max={500} step={5} value={scaleInput} onChange={(e) => setScaleInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { scaleSelectionByPercent(Number(scaleInput)); setScaleDialogOpen(false); } }} autoFocus/>
      <div className="custom-labels" style={{ marginTop: 10 }}>{[50, 75, 85, 115, 125, 150, 200].map((pct) => <button key={pct} onClick={() => { scaleSelectionByPercent(pct); setScaleDialogOpen(false); }}>{pct}%</button>)}</div>
      <div className="dialog-actions"><button className="outline-btn" onClick={() => setScaleDialogOpen(false)}>{L('Cancelar', 'Cancel')}</button><button className="primary-btn" onClick={() => { scaleSelectionByPercent(Number(scaleInput)); setScaleDialogOpen(false); }}>{L('Aplicar', 'Apply')}</button></div>
    </div></div>}
    {chainLengthDialog && (() => {
      const applyChainCount = (rawCount: number, angleDeg: number) => {
        const atomCount = Math.max(2, Math.min(40, Math.round(rawCount)));
        const snapHex = gridMode === 'hex' && gridSnap;
        const segLen = snapHex ? activeBondLen * (gridScale / 100) : activeBondLen;
        const stepForward = segLen * Math.cos(Math.PI / 6);
        const rad = (angleDeg * Math.PI) / 180;
        const dist = (atomCount - 1) * stepForward;
        const end = {
          x: chainLengthDialog.start.x + Math.cos(rad) * dist,
          y: chainLengthDialog.start.y + Math.sin(rad) * dist,
        };
        commitChainBetween(chainLengthDialog.start, end, { cisIndices: [], lockedBaseAngle: rad });
        setChainLengthDialog(null);
      };
      return (
        <div className="modal-backdrop" onClick={() => setChainLengthDialog(null)}>
          <div className="dialog" style={{ width: 'min(370px, 94vw)' }} onClick={(e) => e.stopPropagation()}>
            <div className="dialog-head">
              <div>
                <span className="eyebrow">{L('CADENA ALIFÁTICA · SHIFT+CLIC', 'ALIPHATIC CHAIN · SHIFT+CLICK')}</span>
                <h2>{L('Número de carbonos', 'Carbon count')}</h2>
              </div>
              <button onClick={() => setChainLengthDialog(null)}>×</button>
            </div>
            <input
              className="text-input"
              type="number"
              min={2}
              max={40}
              step={1}
              value={chainLengthInput}
              onChange={(e) => setChainLengthInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const n = Number(chainLengthInput);
                  if (Number.isFinite(n)) applyChainCount(n, chainLengthDialog.angle);
                } else if (e.key === 'Escape') {
                  setChainLengthDialog(null);
                }
              }}
              autoFocus
            />
            <div className="custom-labels" style={{ marginTop: 10 }}>
              {[4, 6, 8, 10, 12, 16, 18, 20].map((n) => (
                <button key={n} type="button" onClick={() => applyChainCount(n, chainLengthDialog.angle)}>{n} C</button>
              ))}
            </div>
            <div className="custom-labels" style={{ marginTop: 6 }}>
              {[
                { l: '→ 0°', v: 0 },
                { l: '↗ -30°', v: -30 },
                { l: '↘ 30°', v: 30 },
                { l: '↓ 90°', v: 90 },
              ].map((a) => (
                <button
                  key={a.v}
                  type="button"
                  className={chainLengthDialog.angle === a.v ? 'active' : ''}
                  onClick={() => setChainLengthDialog((prev) => (prev ? { ...prev, angle: a.v } : null))}
                >
                  {a.l}
                </button>
              ))}
            </div>
            <div className="dialog-actions">
              <button className="outline-btn" onClick={() => setChainLengthDialog(null)}>{L('Cancelar', 'Cancel')}</button>
              <button className="primary-btn" onClick={() => {
                const n = Number(chainLengthInput);
                if (Number.isFinite(n)) applyChainCount(n, chainLengthDialog.angle);
              }}>{L('Insertar cadena', 'Insert chain')}</button>
            </div>
          </div>
        </div>
      );
    })()}
    {rotationDialog && <div className="modal-backdrop" onClick={() => setRotationDialog(null)}><div className="dialog" style={{ width: 'min(370px, 94vw)' }} onClick={(e) => e.stopPropagation()}><div className="dialog-head"><div><span className="eyebrow">{L('ÁNGULO PERSONALIZADO · TAB', 'CUSTOM ANGLE · TAB')}</span><h2>{rotationDialog === 'ring' ? L(`Ángulo de ${ringTemplate.name}`, `${trRingName(lang, ringTemplate.name)} angle`) : rotationDialog === 'mirror' ? L('Ángulo del plano espejo', 'Mirror plane angle') : rotationDialog === 'orbital' ? L('Ángulo del orbital', 'Orbital angle') : rotationDialog === 'arrow' ? L('Ángulo de la flecha', 'Arrow angle') : L('Rotar selección', 'Rotate selection')}</h2></div><button onClick={() => setRotationDialog(null)}>×</button></div>
      <label className="dialog-label">{rotationDialog === 'mirror' ? L('Ángulo en grados (90° = vertical, 0° = horizontal)', 'Angle in degrees (90° = vertical, 0° = horizontal)') : L('Ángulo en grados (ej. 15, 30, 45, −30, 90, 180)', 'Angle in degrees (e.g. 15, 30, 45, −30, 90, 180)')}</label>
      <input className="text-input" type="number" step="1" value={rotationInput} onChange={(e) => setRotationInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { const val = Number(rotationInput); if (Number.isFinite(val)) { if (rotationDialog === 'ring') setRingAngle(((val % 360) + 360) % 360); else if (rotationDialog === 'mirror') setMirrorAngle(((val % 180) + 180) % 180); else if (rotationDialog === 'orbital') setOrbitalAngle(((val % 360) + 360) % 360); else if (rotationDialog === 'arrow') setArrowAngle(((val % 360) + 360) % 360); else rotateSelectionByDegrees(val); } setRotationDialog(null); } }} autoFocus/>
      <div className="custom-labels" style={{ marginTop: 10 }}>{[0, 15, 30, 45, 60, 90, 120, 135, 180].map((deg) => <button key={deg} onClick={() => { if (rotationDialog === 'ring') setRingAngle(deg); else if (rotationDialog === 'mirror') setMirrorAngle(deg % 180); else if (rotationDialog === 'orbital') setOrbitalAngle(deg); else if (rotationDialog === 'arrow') setArrowAngle(deg); else rotateSelectionByDegrees(deg); setRotationDialog(null); }}>{rotationDialog === 'mirror' && deg === 90 ? '90° (Vertical)' : rotationDialog === 'mirror' && deg === 0 ? '0° (Horiz.)' : `${deg}°`}</button>)}</div>
      <div className="dialog-actions"><button className="outline-btn" onClick={() => setRotationDialog(null)}>{L('Cancelar', 'Cancel')}</button><button className="primary-btn" onClick={() => { const val = Number(rotationInput); if (Number.isFinite(val)) { if (rotationDialog === 'ring') setRingAngle(((val % 360) + 360) % 360); else if (rotationDialog === 'mirror') setMirrorAngle(((val % 180) + 180) % 180); else if (rotationDialog === 'orbital') setOrbitalAngle(((val % 360) + 360) % 360); else if (rotationDialog === 'arrow') setArrowAngle(((val % 360) + 360) % 360); else rotateSelectionByDegrees(val); } setRotationDialog(null); }}>{L('Aplicar', 'Apply')}</button></div>
    </div></div>}
    {closingAppOpen && (
      <div className="modal-backdrop" onClick={() => setClosingAppOpen(false)}>
        <div className="dialog" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
          <div className="dialog-head">
            <div>
              <span className="eyebrow">{L('SALIR DE RADICRAFT', 'QUIT RADICRAFT')}</span>
              <h2>{L('¿Guardar tu trabajo antes de cerrar?', 'Save your work before closing?')}</h2>
            </div>
            <button onClick={() => setClosingAppOpen(false)}>×</button>
          </div>
          <p style={{ margin: '0 0 14px', fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.5 }}>
            {L(
              'La restauración automática de sesión está desactivada. Si cierras Radicraft sin guardar, se perderá el progreso de las pestañas abiertas.',
              'Automatic session restore is turned off. Closing Radicraft without saving will discard the progress in your open tabs.',
            )}
          </p>
          <div className="dialog-actions" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <button
              className="outline-btn"
              style={{ color: '#e11d48', borderColor: 'rgba(225,29,72,0.35)' }}
              onClick={() => {
                setClosingAppOpen(false);
                (window.radicraftDesktop ?? window.chemrawDesktop)?.confirmClose?.();
              }}
            >
              {L('Cerrar sin guardar', 'Close without saving')}
            </button>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="outline-btn" onClick={() => setClosingAppOpen(false)}>{L('Cancelar', 'Cancel')}</button>
              <button
                className="primary-btn"
                onClick={() => {
                  const nonEmpty = tabs.filter((t) => t.drawing.atoms.length > 0 || t.drawing.bonds.length > 0 || t.drawing.notes.length > 0);
                  if (nonEmpty.length === 1) {
                    const t = nonEmpty[0];
                    const safeName = t.name.replace(/[^a-z0-9_\-]+/gi, '_').toLowerCase() || 'radicraft';
                    download(`${safeName}.radicraft.json`, JSON.stringify({ name: t.name, drawing: t.drawing }, null, 2), 'application/json');
                  } else {
                    download('radicraft-session.json', JSON.stringify({ tabs: nonEmpty }, null, 2), 'application/json');
                  }
                  setClosingAppOpen(false);
                  window.setTimeout(() => {
                    (window.radicraftDesktop ?? window.chemrawDesktop)?.confirmClose?.();
                  }, 350);
                }}
              >
                {L('Guardar JSON y salir', 'Save JSON & quit')}
              </button>
            </div>
          </div>
        </div>
      </div>
    )}
    {closingTabId && (() => {
      const targetTab = tabs.find((t) => t.id === closingTabId);
      if (!targetTab) return null;
      const aCount = targetTab.drawing.atoms.length;
      const bCount = targetTab.drawing.bonds.length;
      const nCount = targetTab.drawing.notes.length;
      return (
        <div className="modal-backdrop" onClick={() => setClosingTabId(null)}>
          <div className="dialog" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <div className="dialog-head">
              <div>
                <span className="eyebrow">{L('CERRAR PESTAÑA', 'CLOSE TAB')}</span>
                <h2>{L(`¿Guardar «${targetTab.name}» antes de cerrar?`, `Save "${targetTab.name}" before closing?`)}</h2>
              </div>
              <button onClick={() => setClosingTabId(null)}>×</button>
            </div>
            <p style={{ margin: '0 0 14px', fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.5 }}>
              {L(
                `Esta pestaña contiene trabajo (${aCount} átomos, ${bCount} enlaces, ${nCount} anotaciones). Si la cierras sin guardar, se perderá su contenido.`,
                `This tab contains unsaved work (${aCount} atoms, ${bCount} bonds, ${nCount} annotations). Closing it without saving will discard its contents.`,
              )}
            </p>
            <div className="dialog-actions" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <button className="outline-btn" style={{ color: '#e11d48', borderColor: 'rgba(225,29,72,0.35)' }} onClick={() => forceCloseTab(targetTab.id)}>{L('Cerrar sin guardar', 'Close without saving')}</button>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="outline-btn" onClick={() => setClosingTabId(null)}>{L('Cancelar', 'Cancel')}</button>
                <button className="primary-btn" onClick={() => saveTabAndClose(targetTab.id)}>{L('Guardar JSON y cerrar', 'Save JSON & close')}</button>
              </div>
            </div>
          </div>
        </div>
      );
    })()}
    {quickImportOpen && <QuickImportModal lang={lang} offlineMode={offlineMode} hasExistingContent={drawing.atoms.length > 0 || drawing.notes.length > 0} onClose={() => setQuickImportOpen(false)} onDisableOffline={() => { setOfflineMode(false); setNotice(L('Modo avión desactivado: búsquedas online disponibles', 'Airplane mode disabled: online lookups available')); }} onImportQuery={handleSmartImportQuery} onImportFile={(f, mode) => openMolFile(f, mode)} />}
    <Suspense fallback={null}>
    {isotopeOpen && (
      <IsotopePatternModal
        lang={lang}
        formula={activeFormula}
        onClose={() => setIsotopeOpen(false)}
        onCopy={(text, label) => {
          void navigator.clipboard?.writeText(text);
          setNotice(label);
        }}
      />
    )}
    {stoichEntries && (
      <StoichiometryModal
        lang={lang}
        initialEntries={stoichEntries}
        onClose={() => setStoichEntries(null)}
        onCopy={(text, label) => {
          void navigator.clipboard?.writeText(text);
          setNotice(label);
        }}
        onDownloadCsv={(csv) => {
          download(`${safeTabSlug()}_stoichiometry.csv`, csv, 'text/csv');
          setNotice(L('Tabla de estequiometría descargada (.csv)', 'Stoichiometry table downloaded (.csv)'));
        }}
      />
    )}
    {cheatsheetOpen && <CheatsheetModal lang={lang} onClose={() => setCheatsheetOpen(false)} />}
    {compChemData && <CompChemModal lang={lang} atoms={compChemData.atoms} defaultCharge={compChemData.totalCharge} title={activeTab.name} onClose={() => setCompChemData(null)} onDownload={(filename, content) => { download(filename, content, 'text/plain'); setNotice(L(`Archivo ${filename} descargado`, `Downloaded ${filename}`)); }} onCopy={(content) => { navigator.clipboard?.writeText(content); setNotice(L('Input copiado al portapapeles', 'Input copied to clipboard')); }} />}
    {editingNote && (
      <EditNoteModal
        lang={lang}
        note={editingNote}
        swatches={locColorSwatches}
        onChange={setEditingNote}
        onSave={(saved) => {
          commit({ ...drawing, notes: drawing.notes.map((n) => n.id === saved.id ? saved : n) });
          setEditingNote(null);
        }}
        onClose={() => setEditingNote(null)}
      />
    )}
    {dialog && <div className="modal-backdrop" onClick={() => setDialog(null)}><div className="dialog" onClick={(e) => e.stopPropagation()}><div className="dialog-head"><div><span className="eyebrow">{dialog === 'name' ? 'PUBCHEM' : dialog === 'smiles' ? L('IMPORTAR ESTRUCTURA', 'IMPORT STRUCTURE') : L('ANOTACIÓN', 'ANNOTATION')}</span><h2>{dialog === 'name' ? L('Estructura desde nombre', 'Structure from name') : dialog === 'smiles' ? L('Añadir una molécula', 'Add a molecule') : L('Añadir texto', 'Add text')}</h2></div><button onClick={() => setDialog(null)}>×</button></div>{dialog === 'name' ? <><label className="dialog-label">{L('Nombre químico, IUPAC, español o común', 'Chemical, IUPAC, or common name')}</label><input className="text-input" value={dialogText} onChange={(e) => setDialogText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void importFromName(); }} placeholder="e.g. nifedipine, caffeine, aspirin, DMF, 2-methylphenol" autoFocus/></> : dialog === 'smiles' ? <><label className="dialog-label">{L('Pega una cadena SMILES o elige un archivo (.mol, .sdf, .cdxml, .xyz, .cif)', 'Paste a SMILES string or choose a file (.mol, .sdf, .cdxml, .xyz, .cif)')}</label><textarea rows={4} value={dialogText} onChange={(e) => setDialogText(e.target.value)} placeholder="c1ccccc1" autoFocus/><label className="file-drop"><Icon name="import"/> {L('Seleccionar archivo MOL / SDF / CDXML / XYZ / CIF', 'Select MOL / SDF / CDXML / XYZ / CIF file')}<input type="file" accept=".mol,.sdf,.cdxml,.xyz,.cif,.json" onChange={(e) => openMolFile(e.target.files?.[0])}/></label></> : <><label className="dialog-label">{L('Texto que aparecerá en el lienzo', 'Text to display on canvas')}</label><input className="text-input" value={dialogText} onChange={(e) => setDialogText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addTextNote(); }} placeholder={L('p. ej. disolvente, temperatura, hν, S₁…', 'e.g. solvent, temperature, hν, S₁…')} autoFocus/></>}<div className="dialog-actions"><button className="outline-btn" onClick={() => setDialog(null)}>{L('Cancelar', 'Cancel')}</button><button className="primary-btn" onClick={dialog === 'name' ? importFromName : dialog === 'smiles' ? parseSmiles : addTextNote}>{dialog === 'name' ? L('Buscar en PubChem', 'Search PubChem') : dialog === 'smiles' ? L('Importar estructura', 'Import structure') : L('Añadir texto', 'Add text')}</button></div></div></div>}
    {settingsOpen && (
      <SettingsModal
        lang={lang}
        onChangeLang={setLang}
        themeMode={themeMode}
        isDarkActive={dark}
        onChangeThemeMode={setThemeMode}
        customThemes={customThemes}
        onChangeCustomThemes={setCustomThemes}
        uiScale={uiScale}
        onChangeUiScale={setUiScale}
        panelOpen={panelOpen}
        onChangePanelOpen={setPanelOpen}
        documentStyle={documentStyle}
        documentPresets={documentPresets}
        canvasBgSwatches={locCanvasBgSwatches}
        isHexDark={isHexDark}
        onChangeDocumentStyle={(s) => applyDocumentStyle(s)}
        gridMode={gridMode}
        onChangeGridMode={setGridMode}
        gridSnap={gridSnap}
        onChangeGridSnap={setGridSnap}
        gridScale={gridScale}
        onChangeGridScale={setGridScale}
        gridAngle={gridAngle}
        onChangeGridAngle={setGridAngle}
        smartGuidesEnabled={smartGuidesEnabled}
        onChangeSmartGuides={setSmartGuidesEnabled}
        showCanvasHints={!hideCanvasHints}
        onChangeShowCanvasHints={(enabled) => {
          setHideCanvasHints(!enabled);
          try {
            if (enabled) localStorage.removeItem('radicraft-hide-canvas-hints');
            else localStorage.setItem('radicraft-hide-canvas-hints', '1');
          } catch { /* ignore */ }
        }}
        cipEnabled={cipEnabled}
        onChangeCipEnabled={setCipEnabled}
        restoreSession={restoreSession}
        onChangeRestoreSession={setRestoreSession}
        autoLookupIupac={autoLookupIupac}
        onChangeAutoLookupIupac={setAutoLookupIupac}
        offlineMode={offlineMode}
        onChangeOfflineMode={setOfflineMode}
        stickyGraphicTool={stickyGraphicTool}
        onChangeStickyGraphicTool={setStickyGraphicTool}
        customShortcuts={customShortcuts}
        onChangeCustomShortcuts={setCustomShortcuts}
        onExportSettings={() => {
          const payload = localStorage.getItem(USER_PREFS_KEY) ?? '{}';
          download('radicraft-opciones.json', payload, 'application/json');
          setNotice('Opciones exportadas a radicraft-opciones.json');
        }}
        onImportSettings={async (file) => {
          try {
            const p = JSON.parse(await file.text()) as Partial<StoredUserPrefs>;
            if (p.lang === 'es' || p.lang === 'en') setLang(p.lang);
            if (p.themeMode) setThemeMode(p.themeMode);
            if (p.customThemes) setCustomThemes({ dark: { ...(p.customThemes.dark ?? {}) }, light: { ...(p.customThemes.light ?? {}) } });
            if (typeof p.uiScale === 'number') setUiScale(p.uiScale);
            if (typeof p.panelOpen === 'boolean') setPanelOpen(p.panelOpen);
            if (typeof p.cipEnabled === 'boolean') setCipEnabled(p.cipEnabled);
            if (p.documentStyle) setDocumentStyle({ ...documentPresets[0], ...p.documentStyle });
            if (p.openSections) setOpenSections({ ...DEFAULT_OPEN_SECTIONS, ...p.openSections });
            if (p.gridMode) setGridMode(p.gridMode);
            if (typeof p.gridSnap === 'boolean') setGridSnap(p.gridSnap);
            if (typeof p.gridScale === 'number') setGridScale(p.gridScale);
            if (typeof p.gridAngle === 'number') setGridAngle(p.gridAngle);
            if (typeof p.smartGuidesEnabled === 'boolean') setSmartGuidesEnabled(p.smartGuidesEnabled);
            if (typeof p.restoreSession === 'boolean') setRestoreSession(p.restoreSession);
            if (typeof p.autoLookupIupac === 'boolean') setAutoLookupIupac(p.autoLookupIupac);
            if (typeof p.offlineMode === 'boolean') setOfflineMode(p.offlineMode);
            if (p.customShortcuts && typeof p.customShortcuts === 'object') setCustomShortcuts({ ...p.customShortcuts });
            setNotice('Preferencias importadas correctamente');
          } catch {
            setNotice('Archivo de opciones no válido');
          }
        }}
        onResetDefaults={() => {
          setLang('es');
          setThemeMode('system');
          setCustomThemes({ dark: {}, light: {} });
          setUiScale(100);
          setPanelOpen(true);
          setCipEnabled(false);
          setDocumentStyle(documentPresets[0]);
          setOpenSections(DEFAULT_OPEN_SECTIONS);
          setGridMode('dots');
          setGridSnap(true);
          setGridScale(100);
          setGridAngle(0);
          setSmartGuidesEnabled(true);
          setRestoreSession(true);
          setAutoLookupIupac(false);
          setOfflineMode(false);
          setHideCanvasHints(false);
          try { localStorage.removeItem('radicraft-hide-canvas-hints'); } catch { /* ignore */ }
          setCustomShortcuts({});
          setNotice('Opciones restablecidas a valores de fábrica');
        }}
        onClose={() => setSettingsOpen(false)}
      />
    )}
    {calcBusy && (
      <div className="calc-busy-bar" role="status">
        <span className="calc-spinner" />
        <span>{calcBusy.label}</span>
        <button type="button" onClick={cancelConformerCalc} title={L('Cancelar cálculo (Esc o Ctrl+Z)', 'Cancel calculation (Esc or Ctrl+Z)')}>{L('Cancelar (Esc)', 'Cancel (Esc)')}</button>
      </div>
    )}
    {energyProfileOpen && (
      <EnergyProfileModal
        lang={lang}
        swatches={locColorSwatches}
        onInsert={insertEnergyProfile}
        onClose={() => setEnergyProfileOpen(false)}
      />
    )}
    {viewer3D && (
      <Viewer3DModal
        lang={lang}
        atoms={viewer3D.atoms}
        totalCharge={viewer3D.totalCharge}
        title={activeTab.name}
        onClose={() => setViewer3D(null)}
        onOpenCompChem={() => { setCompChemData({ atoms: viewer3D.atoms, totalCharge: viewer3D.totalCharge }); setViewer3D(null); }}
        xyzText={viewer3D.xyzText}
        mol3dText={viewer3D.mol3dText}
        onDownloadXyz={viewer3D.xyzText ? () => { download(`${safeTabSlug()}.xyz`, viewer3D.xyzText, 'chemical/x-xyz'); setNotice(L('Archivo .xyz descargado', 'Downloaded .xyz file')); } : undefined}
        onDownloadZmat={(zmatText) => { download(`${safeTabSlug()}.zmat`, zmatText, 'text/plain'); setNotice(L('Archivo .zmat descargado', 'Downloaded .zmat file')); }}
        onCopyCoords={(text, format) => {
          void navigator.clipboard?.writeText(text);
          setNotice(format === 'xyz'
            ? L('Coordenadas .xyz copiadas al portapapeles', '.xyz coordinates copied to clipboard')
            : L('Z-Matrix copiada al portapapeles', 'Z-Matrix copied to clipboard'));
        }}
        onDownloadGaussian={(comText) => { download(`${safeTabSlug()}.com`, comText, 'text/plain'); setNotice(L('Archivo Gaussian .com descargado', 'Downloaded Gaussian .com file')); }}
      />
    )}
    {nmrData && (
      <NmrModal
        lang={lang}
        drawing={nmrData.drawing}
        molfile={nmrData.molfile}
        title={activeTab.name}
        scopeLabel={nmrData.scopeLabel}
        initialNucleus={nmrData.nucleus}
        offlineMode={offlineMode}
        onClose={() => setNmrData(null)}
        onCopyAcs={(text) => {
          void navigator.clipboard?.writeText(text);
          setNotice(L('Texto RMN (ACS) copiado al portapapeles', 'NMR text (ACS) copied to clipboard'));
        }}
        onCopyText={(text, label) => {
          void navigator.clipboard?.writeText(text);
          setNotice(label);
        }}
        onDownloadSvg={(filename, svgText) => {
          download(filename, svgText, 'image/svg+xml');
          setNotice(L(`Espectro ${filename} exportado`, `Exported ${filename}`));
        }}
        onDownloadFile={(filename, content, mime) => {
          download(filename, content, mime);
          setNotice(L(`Tabla ${filename} exportada`, `Exported ${filename}`));
        }}
      />
    )}
    </Suspense>
    {exportPreviewOpen && (
      <div className="modal-backdrop" onClick={() => setExportPreviewOpen(false)}>
        <div className="dialog export-preview-dialog" onClick={(e) => e.stopPropagation()}>
          <div className="dialog-head">
            <div>
              <span className="eyebrow">{L('VISTA PREVIA DE EXPORTACIÓN', 'EXPORT PREVIEW')}</span>
              <h2>{L('Vista previa de figura', 'Figure preview')}</h2>
            </div>
            <button type="button" onClick={() => setExportPreviewOpen(false)}>×</button>
          </div>
          <div className="export-preview-controls">
            {selected.length > 0 && (
              <div className="export-scope-row export-preview-scope">
                <button type="button" className={exportScope === 'all' ? 'active' : ''} onClick={() => setExportScope('all')}>{L('Todo el lienzo', 'Full canvas')}</button>
                <button type="button" className={exportScope === 'selection' ? 'active' : ''} onClick={() => setExportScope('selection')}>{L('Solo selección', 'Selection only')}</button>
              </div>
            )}
            <label className="export-preview-check">
              <input
                type="checkbox"
                checked={documentStyle.transparent}
                onChange={() => setDocumentStyle((s) => ({ ...s, transparent: !s.transparent }))}
              />
              <span>{L('Fondo transparente', 'Transparent background')}</span>
            </label>
            <label
              className="export-preview-check"
              title={L('Incrusta el dibujo editable en PNG (iTXt) y SVG (<metadata>) para reabrirlo en Radicraft. Desactívalo para reducir tamaño o por privacidad.', 'Embeds the editable drawing in PNG (iTXt) and SVG (<metadata>) so you can reopen it in Radicraft. Turn off for privacy or smaller files.')}
            >
              <input
                type="checkbox"
                checked={embedMetadata}
                onChange={(e) => setEmbedMetadata(e.target.checked)}
              />
              <span>{L('Dibujo editable (PNG/SVG)', 'Editable metadata (PNG/SVG)')}</span>
            </label>
            {exportPreview && (() => {
              const expScale = documentStyle.exportScale ?? 1;
              const wCm = ((exportPreview.width / PX_PER_PT) * expScale * 2.54) / 72;
              const hCm = ((exportPreview.height / PX_PER_PT) * expScale * 2.54) / 72;
              const { dpi, pxWidth, pxHeight } = getPngExportMetrics(exportPreview.width, exportPreview.height);
              return (
                <span className="export-preview-dims">
                  {wCm.toFixed(2)} × {hCm.toFixed(2)} cm · PNG {pxWidth} × {pxHeight} px ({dpi} DPI ×{expScale})
                </span>
              );
            })()}
          </div>
          <div className={`export-preview-stage${documentStyle.transparent ? ' checker' : ''}`}>
            {exportPreview?.empty ? (
              <div className="export-preview-empty">{L('No hay elementos para exportar en este alcance.', 'No elements to export in this scope.')}</div>
            ) : exportPreview?.url ? (
              <img src={exportPreview.url} alt={L('Vista previa de la figura exportada', 'Exported figure preview')} />
            ) : (
              <div className="export-preview-empty">{L('Generando vista previa…', 'Generating preview…')}</div>
            )}
          </div>
          <div className="export-preview-actions">
            <button type="button" className="primary-btn" onClick={() => void exportPng()}>{L('PNG', 'PNG')}</button>
            <button type="button" className="outline-btn" onClick={exportSvg}>SVG</button>
            <button type="button" className="outline-btn" onClick={exportPdf}>PDF</button>
            <button type="button" className="outline-btn" onClick={() => void copyPngToClipboard()}>{L('Copiar PNG', 'Copy PNG')}</button>
            <button type="button" className="outline-btn" onClick={() => void copySvgToClipboard()}>{L('Copiar SVG', 'Copy SVG')}</button>
            <button type="button" className="outline-btn export-preview-close" onClick={() => setExportPreviewOpen(false)}>{L('Cerrar', 'Close')}</button>
          </div>
        </div>
      </div>
    )}
  </main>;
}
