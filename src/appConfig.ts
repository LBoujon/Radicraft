import type { DocumentStyle, Drawing } from './types';
import type { CustomThemes, ThemeMode } from './components/SettingsModal';
import type { AppLang } from './i18n';

export type Tool =
  | 'select' | 'lasso' | 'pan' | 'bond' | 'double' | 'triple' | 'quadruple'
  | 'wedge' | 'hash' | 'hollow_wedge' | 'wavy' | 'bold' | 'crossed_double'
  | 'partial_0_5' | 'partial_1_5' | 'partial_2_5' | 'aromatic' | 'dative' | 'dative_dashed' | 'hbond'
  | 'charge_plus' | 'charge_minus' | 'charge_plus_circle' | 'charge_minus_circle'
  | 'partial_plus' | 'partial_minus' | 'excited_star'
  | 'ring' | 'atom' | 'chain' | 'text' | 'latex'
  | 'arrow' | 'equilibrium' | 'equilibrium_fwd' | 'resonance' | 'no_reaction' | 'dipole_arrow' | 'retro'
  | 'hv_arrow' | 'emission_arrow' | 'nonrad_arrow' | 'dashed_arrow' | 'energy_level' | 'level_jump' | 'highlight_box' | 'photochem_chip'
  | 'shape_rect' | 'shape_rounded' | 'shape_diamond' | 'shape_ellipse' | 'shape_triangle' | 'shape_callout'
  | 'curved' | 'fishhook' | 'arc_arrow' | 'arc_converge' | 'arc_inout' | 'catalytic_cycle' | 'stereo_proj' | 'plus' | 'bracket' | 'polymer' | 'erase' | 'cip'
  | 'mirror'
  | 'lone_pair' | 'lone_pair_bar' | 'radical' | 'radical_cation' | 'radical_anion' | 'ts_dagger' | 'aromatic_ring'
  | 'orbital_s' | 'orbital_s_empty'
  | 'orbital_p' | 'orbital_p_shaded' | 'orbital_p_empty' | 'orbital_p_pair'
  | 'orbital_sp3' | 'orbital_sp3_inv' | 'orbital_sp3_pair'
  | 'orbital_lobe' | 'orbital_lobe_empty' | 'orbital_pi'
  | 'orbital_dz2' | 'orbital_dx2y2' | 'orbital_dxy'
  | 'orbital_fz3' | 'orbital_fxyz';

export const BOND_TOOLS = [
  'bond', 'double', 'triple', 'quadruple',
  'wedge', 'hash', 'hollow_wedge', 'wavy', 'bold', 'crossed_double',
  'partial_0_5', 'partial_1_5', 'partial_2_5', 'aromatic', 'dative', 'dative_dashed', 'hbond',
] as const;
export const BOND_TOOL_SET = new Set<string>(BOND_TOOLS);

export const CHARGE_ATOM_TOOLS = [
  'charge_plus', 'charge_minus', 'charge_plus_circle', 'charge_minus_circle',
  'partial_plus', 'partial_minus', 'excited_star',
] as const;
export const CHARGE_ATOM_TOOL_SET = new Set<string>(CHARGE_ATOM_TOOLS);

export const SHAPE_TOOLS = ['shape_rect', 'shape_rounded', 'shape_diamond', 'shape_ellipse', 'shape_triangle', 'shape_callout'] as const;
export const SHAPE_TOOL_SET = new Set<string>(SHAPE_TOOLS);
export const ARROW_TOOL_SET = new Set<string>([
  'arrow', 'equilibrium', 'equilibrium_fwd', 'resonance', 'no_reaction', 'dipole_arrow', 'retro',
  'hv_arrow', 'emission_arrow', 'nonrad_arrow', 'dashed_arrow', 'curved', 'fishhook', 'arc_arrow', 'arc_converge', 'arc_inout',
]);

export const isBoxLikeKind = (k: string) => k === 'highlight_box' || k === 'polymer' || k === 'bracket' || SHAPE_TOOL_SET.has(k);

export const getNoteDefaultBox = (kind: string) => {
  if (kind === 'polymer') return { w: 64, h: 60 };
  if (kind === 'bracket') return { w: 52, h: 52 };
  if (kind === 'highlight_box') return { w: 110, h: 76 };
  if (kind === 'shape_diamond') return { w: 96, h: 76 };
  if (kind === 'shape_triangle') return { w: 96, h: 84 };
  if (kind === 'shape_rounded') return { w: 124, h: 52 };
  if (kind === 'shape_callout') return { w: 140, h: 64 };
  return { w: 124, h: 64 };
};

export function buildCalloutPathD(w: number, h: number, cr: number, flip = false) {
  const hw = w / 2, hh = h / 2;
  const tailH = Math.min(18, h * 0.28);
  const bodyB = hh - tailH;
  const r = Math.max(0, Math.min(cr, hw, (h - tailH) / 2));
  const fl = flip ? -1 : 1;
  const tx1 = fl * Math.min(hw - r - 6, Math.max(8, w * 0.2));
  const tx2 = fl * Math.min(hw - r - 2, Math.max(20, w * 0.34));
  const tipX = fl * Math.min(hw - r, Math.max(24, w * 0.38));
  const minTx = Math.min(tx1, tx2), maxTx = Math.max(tx1, tx2);
  return `M${(-hw + r).toFixed(1)} ${(-hh).toFixed(1)} H${(hw - r).toFixed(1)} Q${hw.toFixed(1)} ${(-hh).toFixed(1)} ${hw.toFixed(1)} ${(-hh + r).toFixed(1)} V${(bodyB - r).toFixed(1)} Q${hw.toFixed(1)} ${bodyB.toFixed(1)} ${(hw - r).toFixed(1)} ${bodyB.toFixed(1)} H${maxTx.toFixed(1)} L${tipX.toFixed(1)} ${hh.toFixed(1)} L${minTx.toFixed(1)} ${bodyB.toFixed(1)} H${(-hw + r).toFixed(1)} Q${(-hw).toFixed(1)} ${bodyB.toFixed(1)} ${(-hw).toFixed(1)} ${(bodyB - r).toFixed(1)} V${(-hh + r).toFixed(1)} Q${(-hw).toFixed(1)} ${(-hh).toFixed(1)} ${(-hw + r).toFixed(1)} ${(-hh).toFixed(1)} Z`;
}

export type CustomTemplateData = {
  id: string;
  name: string;
  atoms: Array<{ dx: number; dy: number; element: string; charge?: number }>;
  bonds: Array<[number, number, string]>;
};

export type RingTemplate = { name: string; n: number; el: string; aromatic?: boolean; fused?: boolean; special?: 'chair' | 'indole' | 'biphenyl' | 'anthracene' | 'quinoline' | 'coumarin'; smiles?: string; custom?: CustomTemplateData };
export type DocTab = { id: string; name: string; drawing: Drawing };

export const initialDrawing: Drawing = {
  atoms: [],
  bonds: [],
  notes: [],
};

export const elements = ['C', 'H', 'N', 'O', 'F', 'Cl', 'Br', 'I', 'S', 'P', 'B', 'Si'];
export const customLabels = ['OH', 'NH₂', 'NMe₂', 'NO₂', 'COOH', 'CO₂Et', 'CF₃', 'OMe', 'CN', 'Ph', 'Ac', 'Boc', 'tBu', 'Ts', 'TMS', 'Bpin'];
export const photochemChips = ['hν', 'S₀', 'S₁', 'T₁', 'M*', '¹(π,π*)', '³(n,π*)', 'ICT', 'ISC', 'IC', '↑↓', '↑↑', 'Δ'];
export const colorSwatches = [
  { label: 'Por defecto', value: '' },
  { label: 'Rojo', value: '#dc2626' },
  { label: 'Azul', value: '#2563eb' },
  { label: 'Verde', value: '#16a34a' },
  { label: 'Naranja', value: '#ea580c' },
  { label: 'Morado', value: '#7c3aed' },
];
export const ringTemplates: RingTemplate[] = [
  { name: 'Benceno', n: 6, el: '', aromatic: true },
  { name: 'Ciclohexano', n: 6, el: 'cyclo', aromatic: false },
  { name: 'Ciclohexano (silla)', n: 6, el: 'cyclo', aromatic: false, special: 'chair' },
  { name: 'Ciclopentano', n: 5, el: 'cyclo', aromatic: false },
  { name: 'Ciclobutano', n: 4, el: 'cyclo', aromatic: false },
  { name: 'Ciclopropano', n: 3, el: 'cyclo', aromatic: false },
  { name: 'Cicloheptano', n: 7, el: 'cyclo', aromatic: false },
  { name: 'Ciclooctano', n: 8, el: 'cyclo', aromatic: false },
  { name: 'Naftaleno', n: 6, el: '', aromatic: true, fused: true },
  { name: 'Antraceno', n: 6, el: '', aromatic: true, special: 'anthracene' },
  { name: 'Bifenilo', n: 6, el: '', aromatic: true, special: 'biphenyl' },
  { name: 'Piridina', n: 6, el: 'N', aromatic: true },
  { name: 'Quinolina', n: 6, el: 'N', aromatic: true, special: 'quinoline' },
  { name: 'Pirrol', n: 5, el: 'NH', aromatic: true },
  { name: 'Furano', n: 5, el: 'O', aromatic: true },
  { name: 'Tiofeno', n: 5, el: 'S', aromatic: true },
  { name: 'Imidazol', n: 5, el: 'imid', aromatic: true },
  { name: 'Indol', n: 6, el: 'N', aromatic: true, special: 'indole' },
];

export const toolGroups: { title: string; tools: { id: Tool; label: string; icon: string }[] }[] = [
  { title: 'SELECCIÓN', tools: [{ id: 'select', label: 'Seleccionar', icon: 'cursor' }, { id: 'erase', label: 'Borrar', icon: 'eraser' }] },
  { title: 'ENLACES', tools: [{ id: 'bond', label: 'Enlace sencillo', icon: 'bond' }, { id: 'double', label: 'Enlace doble', icon: 'double' }, { id: 'triple', label: 'Enlace triple', icon: 'triple' }, { id: 'wedge', label: 'Cuña sólida', icon: 'wedge' }, { id: 'hash', label: 'Cuña discontinua', icon: 'hash' }, { id: 'wavy', label: 'Enlace ondulado', icon: 'wavy' }, { id: 'aromatic', label: 'Aromático', icon: 'aromatic' }, { id: 'dative', label: 'Enlace coordinado / dativo (→)', icon: 'dative' }, { id: 'hbond', label: 'Puente de H / interacción no covalente (⋯)', icon: 'hbond' }] },
];

export const CANVAS_BG_SWATCHES = [
  { label: 'Blanco puro', value: '#ffffff' },
  { label: 'Papel suave', value: '#f6f6f2' },
  { label: 'Crema cálido', value: '#f7f3e8' },
  { label: 'Gris claro', value: '#e9ecf1' },
  { label: 'Pizarra', value: '#3b4252' },
  { label: 'Gris oscuro', value: '#20222c' },
  { label: 'Negro', value: '#0d0f14' },
];

export function isHexDark(hex: string): boolean {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  if (full.length !== 6) return false;
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.45;
}

export const getElectronArrowGeometry = (len: number, flip: boolean, curveHeight: number | undefined, isFishhook: boolean) => {
  const half = Math.max(12, len / 2);
  const fl = flip ? -1 : 1; // 1 = arch above (-Y), -1 = arch below (+Y)
  const h = Math.max(12, curveHeight ?? Math.max(20, len * 0.48));
  const pathD = `M${(-half).toFixed(1)} 0 Q0 ${(-h * fl).toFixed(1)} ${half.toFixed(1)} 0`;
  const mag = Math.hypot(half, h) || 1;
  const tx = half / mag;
  const ty = (h * fl) / mag;
  const nx = ty * fl;
  const ny = -tx * fl;
  const headD = isFishhook
    ? `M${half.toFixed(1)} 0 L${(half - tx * 9.5 + nx * 5.5).toFixed(1)} ${(0 - ty * 9.5 + ny * 5.5).toFixed(1)}`
    : `M${(half - tx * 8.5 - nx * 4.5).toFixed(1)} ${(0 - ty * 8.5 - ny * 4.5).toFixed(1)} L${half.toFixed(1)} 0 L${(half - tx * 8.5 + nx * 4.5).toFixed(1)} ${(0 - ty * 8.5 + ny * 4.5).toFixed(1)}`;
  return { half, h, fl, pathD, headD };
};

export const getArcInOutGeometry = (len: number, flip: boolean) => {
  const fl = flip ? -1 : 1; // 1 = curves outward away from cycle (-Y), -1 = curves inward (+Y)
  const r = Math.max(20, len * 0.52);
  const h = (62 * Math.PI) / 180; // 124° total sweep
  const x1 = -r * Math.sin(h);
  const y1 = -r * (1 - Math.cos(h)) * fl;
  const x2 = r * Math.sin(h);
  const y2 = y1;
  const tx = Math.cos(h);
  const ty = -Math.sin(h) * fl;
  const nx = -ty;
  const ny = tx;
  const sweepFlag = fl > 0 ? 0 : 1;
  const arcD = `M${x1.toFixed(1)} ${y1.toFixed(1)} A${r.toFixed(1)} ${r.toFixed(1)} 0 0 ${sweepFlag} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  const headD = `M${(x2 - tx * 9 - nx * 5).toFixed(1)} ${(y2 - ty * 9 - ny * 5).toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)} L${(x2 - tx * 9 + nx * 5).toFixed(1)} ${(y2 - ty * 9 + ny * 5).toFixed(1)}`;
  return { r, x1, y1, x2, y2, arcD, headD };
};

/** Exact canvas-pixels-per-point ratio: 14.4 pt ACS bond = 54 px => 3.75 px/pt. */
export const PX_PER_PT = 3.75;
export const BOND_LENGTH = 54;
export const STYLE_VERSION = 2;

export const pxToPt = (px: number) => px / PX_PER_PT;

export function getStyleMetrics(style: DocumentStyle) {
  const bondLength = style.bondLength ?? BOND_LENGTH;
  const bondWidth = style.bondWidth;
  const boldWidth = style.boldWidth ?? Math.max(bondWidth * 3.0, bondLength * (2.0 / 14.4));
  const hashSpacing = style.hashSpacing ?? bondLength * (2.5 / 14.4);
  const marginWidth = style.marginWidth ?? bondLength * (1.6 / 14.4);
  const fontWeight = style.fontWeight ?? (style.id === 'presentation' || style.id === 'dark' || style.id === 'compact' ? 700 : 400);
  return { bondLength, bondWidth, boldWidth, hashSpacing, marginWidth, fontWeight };
}

export const documentPresets: DocumentStyle[] = [
  // Official ChemDraw ACS Document 1996: 14.4 pt bond, 0.60 pt line, 2.00 pt bold/wedge, 18% spacing, 2.50 pt hash, 1.60 pt margin, Arial 10 pt regular, B/W
  { id: 'acs', name: 'ACS Document 1996', font: 'Arial, Helvetica, sans-serif', labelSize: 37.5, bondWidth: 2.25, bondLength: 54, boldWidth: 7.5, hashSpacing: 9.375, marginWidth: 6.0, fontWeight: 400, doubleGap: 18, cpk: false, darkCanvas: false, transparent: true, pngResolution: 600, showMethyl: false, styleVersion: STYLE_VERSION },
  // Official RSC stylesheet: 12.2 pt (0.43 cm) bond, 0.50 pt line, 1.60 pt bold/wedge, 20% spacing, 2.20 pt hash, 1.25 pt margin, Arial/Helvetica 7 pt regular, B/W
  { id: 'rsc', name: 'RSC / CrystEngComm', font: 'Arial, Helvetica, sans-serif', labelSize: 26.25, bondWidth: 1.875, bondLength: 45.75, boldWidth: 6.0, hashSpacing: 8.25, marginWidth: 4.69, fontWeight: 400, doubleGap: 20, cpk: false, darkCanvas: false, transparent: true, pngResolution: 600, showMethyl: false, styleVersion: STYLE_VERSION },
  // Official Wiley-VCH stylesheet (Adv. Mater. / Small / Angewandte): 17.0 pt bond, 0.75 pt line, 2.60 pt bold/wedge, 18% spacing, 2.60 pt hash, 2.00 pt margin, Arial 12 pt regular, B/W
  { id: 'wiley', name: 'Wiley / Angewandte', font: 'Arial, Helvetica, sans-serif', labelSize: 45, bondWidth: 2.8125, bondLength: 63.75, boldWidth: 9.75, hashSpacing: 9.75, marginWidth: 7.5, fontWeight: 400, doubleGap: 18, cpk: false, darkCanvas: false, transparent: true, pngResolution: 600, showMethyl: false, styleVersion: STYLE_VERSION },
  // Nature Portfolio: 12.0 pt bond, 0.50 pt line, 1.60 pt bold/wedge, 18% spacing, 2.00 pt hash, 1.20 pt margin, Helvetica/Arial 7 pt regular, B/W
  { id: 'nature', name: 'Nature Portfolio', font: 'Helvetica, Arial, sans-serif', labelSize: 26.25, bondWidth: 1.875, bondLength: 45, boldWidth: 6.0, hashSpacing: 7.5, marginWidth: 4.5, fontWeight: 400, doubleGap: 18, cpk: false, darkCanvas: false, transparent: true, pngResolution: 600, showMethyl: false, styleVersion: STYLE_VERSION },
  // Presentation & Slides (bold, CPK, high legibility)
  { id: 'presentation', name: 'Presentación / Diapositivas', font: 'Arial, Helvetica, sans-serif', labelSize: 41.25, bondWidth: 3.2, bondLength: 54, boldWidth: 9.4, hashSpacing: 9.375, marginWidth: 6.75, fontWeight: 700, doubleGap: 18, cpk: true, darkCanvas: false, transparent: true, pngResolution: 600, showMethyl: true, styleVersion: STYLE_VERSION },
  { id: 'dark', name: 'Presentación Oscura', font: 'Arial, Helvetica, sans-serif', labelSize: 41.25, bondWidth: 3.2, bondLength: 54, boldWidth: 9.4, hashSpacing: 9.375, marginWidth: 6.75, fontWeight: 700, doubleGap: 18, cpk: true, darkCanvas: true, transparent: false, pngResolution: 600, showMethyl: true, styleVersion: STYLE_VERSION },
  { id: 'compact', name: 'Compacto', font: '"Arial Rounded MT Bold", "DM Sans", Arial, sans-serif', labelSize: 30, bondWidth: 3.6, bondLength: 40, boldWidth: 8.2, hashSpacing: 8.2, marginWidth: 4.5, fontWeight: 700, doubleGap: 22, cpk: true, darkCanvas: false, transparent: true, pngResolution: 600, showMethyl: false, circledCharges: true, styleVersion: STYLE_VERSION },
  { id: 'textbook', name: 'Libro de texto clásico', font: 'Times New Roman, Georgia, serif', labelSize: 37.5, bondWidth: 2.4, bondLength: 54, boldWidth: 7.5, hashSpacing: 9.375, marginWidth: 6.0, fontWeight: 400, doubleGap: 18, cpk: false, darkCanvas: false, transparent: true, pngResolution: 600, showMethyl: true, styleVersion: STYLE_VERSION },
];

export const snapAngle = (angle: number) => Math.round(angle / (Math.PI / 6)) * (Math.PI / 6);

export function download(name: string, data: BlobPart, type: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([data], { type }));
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export const STORAGE_KEY = 'molecula-studio-tabs-v1';
export const USER_PREFS_KEY = 'radicraft-user-prefs-v1';
export const CUSTOM_TEMPLATES_KEY = 'radicraft-custom-templates-v1';

export const DEFAULT_OPEN_SECTIONS = {
  select: true,
  bonds: true,
  bondsMore: false,
  charges: false,
  rings: true,
  ringsMore: false,
  tools: true,
  atoms: true,
  groupsMore: false,
  reaction: false,
  excited: false,
  stereo: false,
  orbitals: false,
  shapes: false,
  rightProps: true,
  rightIds: true,
  rightExport: true,
};

export type StoredUserPrefs = {
  lang: AppLang;
  themeMode: ThemeMode;
  customThemes: CustomThemes;
  uiScale: number;
  panelOpen: boolean;
  leftPanelOpen: boolean;
  cipEnabled: boolean;
  documentStyle: DocumentStyle;
  openSections: typeof DEFAULT_OPEN_SECTIONS;
  gridMode: 'dots' | 'hex' | 'none';
  gridSnap: boolean;
  gridScale: number;
  gridAngle: number;
  gridContrast?: number;
  smartGuidesEnabled: boolean;
  restoreSession: boolean;
  autoLookupIupac: boolean;
  offlineMode?: boolean;
  stickyGraphicTool?: boolean;
  customShortcuts?: Record<string, string>;
};

export function loadUserPrefs(): StoredUserPrefs {
  const legacyScale = (() => {
    try {
      const v = Number(localStorage.getItem('chemraw-ui-scale-v2'));
      return Number.isFinite(v) && v >= 80 && v <= 150 ? v : 100;
    } catch {
      return 100;
    }
  })();
  const defaults: StoredUserPrefs = {
    lang: 'es',
    themeMode: 'system',
    customThemes: { dark: {}, light: {} },
    uiScale: legacyScale,
    panelOpen: true,
    leftPanelOpen: true,
    cipEnabled: false,
    documentStyle: documentPresets[0],
    openSections: DEFAULT_OPEN_SECTIONS,
    gridMode: 'dots',
    gridSnap: true,
    gridScale: 100,
    gridAngle: 0,
    gridContrast: 35,
    smartGuidesEnabled: true,
    restoreSession: true,
    autoLookupIupac: false,
    offlineMode: false,
    stickyGraphicTool: false,
    customShortcuts: {},
  };
  try {
    const raw = localStorage.getItem(USER_PREFS_KEY) ?? localStorage.getItem('chemraw-user-prefs-v1');
    if (!raw) return defaults;
    const p = JSON.parse(raw) as Partial<StoredUserPrefs>;
    return {
      lang: p.lang === 'en' || p.lang === 'es' ? p.lang : defaults.lang,
      themeMode: p.themeMode === 'dark' || p.themeMode === 'light' || p.themeMode === 'system' ? p.themeMode : defaults.themeMode,
      customThemes: p.customThemes && typeof p.customThemes === 'object'
        ? { dark: { ...(p.customThemes.dark ?? {}) }, light: { ...(p.customThemes.light ?? {}) } }
        : { dark: {}, light: {} },
      uiScale: typeof p.uiScale === 'number' && p.uiScale >= 80 && p.uiScale <= 150 ? p.uiScale : defaults.uiScale,
      panelOpen: typeof p.panelOpen === 'boolean' ? p.panelOpen : defaults.panelOpen,
      leftPanelOpen: typeof p.leftPanelOpen === 'boolean' ? p.leftPanelOpen : defaults.leftPanelOpen,
      cipEnabled: typeof p.cipEnabled === 'boolean' ? p.cipEnabled : defaults.cipEnabled,
      documentStyle: (() => {
        if (!p.documentStyle || typeof p.documentStyle !== 'object') return defaults.documentStyle;
        const saved = p.documentStyle as DocumentStyle;
        if ((saved.styleVersion ?? 0) < STYLE_VERSION) {
          const matched = documentPresets.find((pr) => pr.id === saved.id) ?? defaults.documentStyle;
          return {
            ...matched,
            transparent: saved.transparent ?? matched.transparent,
            pngResolution: saved.pngResolution ?? matched.pngResolution,
            exportScale: saved.exportScale ?? matched.exportScale,
            canvasBg: saved.canvasBg ?? matched.canvasBg,
            styleVersion: STYLE_VERSION,
          };
        }
        return { ...defaults.documentStyle, ...saved };
      })(),
      openSections: p.openSections && typeof p.openSections === 'object' ? { ...DEFAULT_OPEN_SECTIONS, ...p.openSections } : DEFAULT_OPEN_SECTIONS,
      gridMode: p.gridMode === 'dots' || p.gridMode === 'hex' || p.gridMode === 'none' ? p.gridMode : defaults.gridMode,
      gridSnap: typeof p.gridSnap === 'boolean' ? p.gridSnap : defaults.gridSnap,
      gridScale: typeof p.gridScale === 'number' && p.gridScale >= 25 && p.gridScale <= 400 ? p.gridScale : defaults.gridScale,
      gridAngle: typeof p.gridAngle === 'number' ? p.gridAngle : defaults.gridAngle,
      gridContrast: typeof p.gridContrast === 'number' && p.gridContrast >= 10 && p.gridContrast <= 100 ? p.gridContrast : defaults.gridContrast,
      smartGuidesEnabled: typeof p.smartGuidesEnabled === 'boolean' ? p.smartGuidesEnabled : defaults.smartGuidesEnabled,
      restoreSession: typeof p.restoreSession === 'boolean' ? p.restoreSession : defaults.restoreSession,
      autoLookupIupac: typeof p.autoLookupIupac === 'boolean' ? p.autoLookupIupac : defaults.autoLookupIupac,
      offlineMode: typeof p.offlineMode === 'boolean' ? p.offlineMode : false,
      stickyGraphicTool: typeof p.stickyGraphicTool === 'boolean' ? p.stickyGraphicTool : false,
      customShortcuts: p.customShortcuts && typeof p.customShortcuts === 'object' ? { ...p.customShortcuts } : {},
    };
  } catch {
    return defaults;
  }
}

export function loadInitialTabs(restore = true): DocTab[] {
  if (restore) {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as DocTab[];
        if (Array.isArray(parsed) && parsed.length > 0 && parsed[0].drawing?.atoms) return parsed;
      }
    } catch { /* ignore */ }
  }
  return [{ id: 'tab-1', name: 'Molécula 1', drawing: initialDrawing }];
}
