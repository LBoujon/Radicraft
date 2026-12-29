import type {
  NmrExportFont,
  NmrExportPresetId,
  NmrFigureConfig,
  NmrIntegralStyle,
  NmrPeakLabelStyle,
} from './nmrFigureExport.ts';

const PREFS_KEY = 'radicraft.nmr.exportPrefs.v1';
const CUSTOM_PRESETS_KEY = 'radicraft.nmr.customPresets.v1';

export interface NmrExportStyleSnapshot {
  preset: NmrExportPresetId;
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
  showStructure: boolean;
  showAcsFooter: boolean;
  showAssignments: boolean;
  pngScale: 2 | 3 | 4 | 6;
}

export interface NmrCustomPreset {
  id: string;
  name: string;
  style: NmrExportStyleSnapshot;
}

export function extractStyleSnapshot(config: NmrFigureConfig): NmrExportStyleSnapshot {
  return {
    preset: config.preset,
    font: config.font,
    curveColor: config.curveColor,
    integralColor: config.integralColor,
    peakLabelColor: config.peakLabelColor,
    backgroundColor: config.backgroundColor,
    textColor: config.textColor,
    mutedColor: config.mutedColor,
    lineWidth: config.lineWidth,
    peakLabelStyle: config.peakLabelStyle,
    integralStyle: config.integralStyle,
    showHeader: config.showHeader,
    showSourceTag: config.showSourceTag,
    showDeptLegend: config.showDeptLegend,
    showFrame: config.showFrame,
    showGrid: config.showGrid,
    showPeakLabels: config.showPeakLabels,
    showIntegrals: config.showIntegrals,
    showStructure: config.showStructure,
    showAcsFooter: config.showAcsFooter,
    showAssignments: config.showAssignments,
    pngScale: config.pngScale,
  };
}

function isValidScale(v: unknown): v is 2 | 3 | 4 | 6 {
  return v === 2 || v === 3 || v === 4 || v === 6;
}

function sanitizeSnapshot(raw: unknown): Partial<NmrExportStyleSnapshot> | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const out: Partial<NmrExportStyleSnapshot> = {};
  if (typeof r.preset === 'string') out.preset = r.preset as NmrExportPresetId;
  if (r.font === 'sans' || r.font === 'serif' || r.font === 'mono') out.font = r.font;
  for (const key of ['curveColor', 'integralColor', 'peakLabelColor', 'backgroundColor', 'textColor', 'mutedColor'] as const) {
    if (typeof r[key] === 'string' && /^#[0-9a-fA-F]{6}$/.test(r[key] as string)) {
      out[key] = r[key] as string;
    }
  }
  if (typeof r.lineWidth === 'number' && Number.isFinite(r.lineWidth)) {
    out.lineWidth = Math.max(0.5, Math.min(3.0, r.lineWidth));
  }
  if (r.peakLabelStyle === 'vertical' || r.peakLabelStyle === 'horizontal') {
    out.peakLabelStyle = r.peakLabelStyle;
  }
  if (r.integralStyle === 'grouped' || r.integralStyle === 'individual') {
    out.integralStyle = r.integralStyle;
  }
  for (const key of [
    'showHeader',
    'showSourceTag',
    'showDeptLegend',
    'showFrame',
    'showGrid',
    'showPeakLabels',
    'showIntegrals',
    'showStructure',
    'showAcsFooter',
    'showAssignments',
  ] as const) {
    if (typeof r[key] === 'boolean') out[key] = r[key] as boolean;
  }
  if (isValidScale(r.pngScale)) out.pngScale = r.pngScale;
  return out;
}

function getStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function loadNmrExportPrefs(): Partial<NmrExportStyleSnapshot> | null {
  const store = getStorage();
  if (!store) return null;
  try {
    const raw = store.getItem(PREFS_KEY);
    if (!raw) return null;
    return sanitizeSnapshot(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveNmrExportPrefs(config: NmrFigureConfig): void {
  const store = getStorage();
  if (!store) return;
  try {
    store.setItem(PREFS_KEY, JSON.stringify(extractStyleSnapshot(config)));
  } catch {
    // Ignore quota or storage restriction errors
  }
}

export function loadCustomNmrPresets(): NmrCustomPreset[] {
  const store = getStorage();
  if (!store) return [];
  try {
    const raw = store.getItem(CUSTOM_PRESETS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    const out: NmrCustomPreset[] = [];
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      if (typeof obj.id !== 'string' || typeof obj.name !== 'string' || !obj.name.trim()) continue;
      const snap = sanitizeSnapshot(obj.style);
      if (!snap || !snap.curveColor || !snap.backgroundColor) continue;
      out.push({
        id: obj.id,
        name: obj.name.trim().slice(0, 40),
        style: snap as NmrExportStyleSnapshot,
      });
    }
    return out;
  } catch {
    return [];
  }
}

export function saveCustomNmrPresets(presets: NmrCustomPreset[]): void {
  const store = getStorage();
  if (!store) return;
  try {
    store.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(presets));
  } catch {
    // Ignore quota or storage restriction errors
  }
}

export function applyStyleSnapshot(
  base: NmrFigureConfig,
  snap: Partial<NmrExportStyleSnapshot>,
  preserveSolvent = true,
): NmrFigureConfig {
  return {
    ...base,
    ...snap,
    showSolvent: preserveSolvent ? base.showSolvent : base.showSolvent,
  };
}
