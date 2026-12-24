import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent as ReactDragEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import * as OCL from 'openchemlib';
import {
  type Atom, type Atom3D, type Bond, type DocumentStyle, type Drawing, type Note,
  GROUP_DEFINITIONS, calcElementalAnalysis, calcPhysChemProperties,
  exportCdxml, generateVectorPdf, normalizeGroupKey, parseCdxml, parseCifToMolfile, parseXyzToMolfile,
} from './chemUtils';
import { Viewer3DModal } from './Viewer3DModal';

type Tool = 'select' | 'bond' | 'double' | 'triple' | 'wedge' | 'hash' | 'wavy' | 'aromatic' | 'ring' | 'atom' | 'chain' | 'text' | 'arrow' | 'equilibrium' | 'retro' | 'curved' | 'fishhook' | 'plus' | 'bracket' | 'polymer' | 'erase' | 'cip';
type RingTemplate = { name: string; n: number; el: string; aromatic?: boolean; fused?: boolean; special?: 'chair' | 'indole' | 'biphenyl' };
type DocTab = { id: string; name: string; drawing: Drawing };

const initialDrawing: Drawing = {
  atoms: [
    { id: 'a1', x: 368, y: 240, element: 'C' }, { id: 'a2', x: 410, y: 216, element: 'C' },
    { id: 'a3', x: 452, y: 240, element: 'C' }, { id: 'a4', x: 452, y: 288, element: 'C' },
    { id: 'a5', x: 410, y: 312, element: 'C' }, { id: 'a6', x: 368, y: 288, element: 'C' },
    { id: 'a7', x: 494, y: 216, element: 'O' }, { id: 'a8', x: 536, y: 240, element: 'C' },
  ],
  bonds: [
    { id: 'b1', a: 'a1', b: 'a2', kind: 'double' }, { id: 'b2', a: 'a2', b: 'a3', kind: 'single' },
    { id: 'b3', a: 'a3', b: 'a4', kind: 'double' }, { id: 'b4', a: 'a4', b: 'a5', kind: 'single' },
    { id: 'b5', a: 'a5', b: 'a6', kind: 'double' }, { id: 'b6', a: 'a6', b: 'a1', kind: 'single' },
    { id: 'b7', a: 'a3', b: 'a7', kind: 'single' }, { id: 'b8', a: 'a7', b: 'a8', kind: 'single' },
  ], notes: [],
};

const elements = ['C', 'H', 'N', 'O', 'F', 'Cl', 'Br', 'I', 'S', 'P', 'B', 'Si'];
const customLabels = ['OH', 'NH₂', 'NO₂', 'COOH', 'COOMe', 'CF₃', 'OMe', 'CN', 'Ph', 'Ac', 'Boc', 'tBu'];
const ringTemplates: RingTemplate[] = [
  { name: 'Benceno', n: 6, el: '', aromatic: true },
  { name: 'Ciclohexano', n: 6, el: 'cyclo', aromatic: false },
  { name: 'Ciclohexano (silla)', n: 6, el: 'cyclo', aromatic: false, special: 'chair' },
  { name: 'Ciclopentano', n: 5, el: 'cyclo', aromatic: false },
  { name: 'Ciclobutano', n: 4, el: 'cyclo', aromatic: false },
  { name: 'Ciclopropano', n: 3, el: 'cyclo', aromatic: false },
  { name: 'Cicloheptano', n: 7, el: 'cyclo', aromatic: false },
  { name: 'Ciclooctano', n: 8, el: 'cyclo', aromatic: false },
  { name: 'Naftaleno', n: 6, el: '', aromatic: true, fused: true },
  { name: 'Bifenilo', n: 6, el: '', aromatic: true, special: 'biphenyl' },
  { name: 'Piridina', n: 6, el: 'N', aromatic: true },
  { name: 'Pirrol', n: 5, el: 'NH', aromatic: true },
  { name: 'Furano', n: 5, el: 'O', aromatic: true },
  { name: 'Tiofeno', n: 5, el: 'S', aromatic: true },
  { name: 'Imidazol', n: 5, el: 'imid', aromatic: true },
  { name: 'Indol', n: 6, el: 'N', aromatic: true, special: 'indole' },
];
const toolGroups: { title: string; tools: { id: Tool; label: string; icon: string }[] }[] = [
  { title: 'SELECCIÓN', tools: [{ id: 'select', label: 'Seleccionar', icon: 'cursor' }, { id: 'erase', label: 'Borrar', icon: 'eraser' }] },
  { title: 'ENLACES', tools: [{ id: 'bond', label: 'Enlace sencillo', icon: 'bond' }, { id: 'double', label: 'Enlace doble', icon: 'double' }, { id: 'triple', label: 'Enlace triple', icon: 'triple' }, { id: 'wedge', label: 'Cuña sólida', icon: 'wedge' }, { id: 'hash', label: 'Cuña discontinua', icon: 'hash' }, { id: 'wavy', label: 'Enlace ondulado', icon: 'wavy' }, { id: 'aromatic', label: 'Aromático', icon: 'aromatic' }] },
];
const atomicMass: Record<string, number> = { C: 12, H: 1.007825, N: 14.003074, O: 15.994915, F: 18.998403, Cl: 34.968853, Br: 78.918338, I: 126.904468, S: 31.972071, P: 30.973762, B: 11.009305, Si: 27.976927 };
const valence: Record<string, number> = { C: 4, N: 3, O: 2, F: 1, Cl: 1, Br: 1, I: 1, S: 2, P: 3, B: 3, Si: 4, H: 1 };
const documentPresets: DocumentStyle[] = [
  { id: 'acs', name: 'ACS Document 1996', font: 'Arial, Helvetica, sans-serif', labelSize: 16, bondWidth: 1.2, doubleGap: 18, cpk: false, darkCanvas: false, transparent: true, pngResolution: 600, showMethyl: false },
  { id: 'rsc', name: 'RSC / CrystEngComm', font: 'Arial, Helvetica, sans-serif', labelSize: 14, bondWidth: 1.0, doubleGap: 16, cpk: false, darkCanvas: false, transparent: true, pngResolution: 600, showMethyl: false },
  { id: 'wiley', name: 'Wiley / Angewandte', font: 'Helvetica, Arial, sans-serif', labelSize: 17, bondWidth: 1.5, doubleGap: 20, cpk: false, darkCanvas: false, transparent: true, pngResolution: 600, showMethyl: false },
  { id: 'presentation', name: 'Presentación / Diapositivas', font: 'Arial, Helvetica, sans-serif', labelSize: 21, bondWidth: 2.4, doubleGap: 20, cpk: true, darkCanvas: false, transparent: true, pngResolution: 600, showMethyl: true },
  { id: 'dark', name: 'Presentación Oscura', font: 'Arial, Helvetica, sans-serif', labelSize: 20, bondWidth: 2.2, doubleGap: 20, cpk: true, darkCanvas: true, transparent: false, pngResolution: 600, showMethyl: true },
  { id: 'textbook', name: 'Libro de texto clásico', font: 'Times New Roman, Georgia, serif', labelSize: 18, bondWidth: 1.3, doubleGap: 18, cpk: false, darkCanvas: false, transparent: true, pngResolution: 600, showMethyl: true },
];
const id = () => `n${Math.random().toString(36).slice(2, 9)}`;
const snapAngle = (angle: number) => Math.round(angle / (Math.PI / 6)) * (Math.PI / 6);
const BOND_LENGTH = 40;

function polygon(cx: number, cy: number, count: number, r: number, offset = -Math.PI / 2) {
  return Array.from({ length: count }, (_, i) => ({ x: cx + Math.cos(offset + i * Math.PI * 2 / count) * r, y: cy + Math.sin(offset + i * Math.PI * 2 / count) * r }));
}
const subscriptDigits: Record<string, string> = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉' };
function withChemicalSubscripts(text: string) {
  return text.replace(/(\d+)/g, (digits) => [...digits].map((digit) => subscriptDigits[digit] ?? digit).join(''));
}
function formulaWithSubscripts(formula: string) {
  return formula.replace(/([A-Z][a-z]?)(\d+)/g, (_, element: string, count: string) => `${element}${[...count].map((digit) => subscriptDigits[digit] ?? digit).join('')}`);
}
function renderColoredChemicalLabel(raw: string, useCpk: boolean, defaultFill: string): ReactNode {
  const formatted = withChemicalSubscripts(raw);
  if (!useCpk) return formatted;
  const cpkMap: Record<string, string> = {
    O: '#d94f4f', N: '#4167d8', S: '#c6a63e', Cl: '#2d9b63', F: '#4fb85e',
    P: '#c58a38', Br: '#9e4c32', I: '#7653a8', B: '#d97878', Si: '#b58d67',
  };
  const tokenRegex = /(Boc|tBu|iPr|Me|Et|Ph|Ac|Cl|Br|Si|[A-Z][a-z]?)([₀-₉]*)/g;
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;
  while ((match = tokenRegex.exec(formatted)) !== null) {
    if (match[0].length === 0) { tokenRegex.lastIndex += 1; continue; }
    if (match.index > lastIndex) {
      nodes.push(<tspan key={keyIdx++} fill={defaultFill}>{formatted.slice(lastIndex, match.index)}</tspan>);
    }
    const sym = match[1];
    const sub = match[2] ?? '';
    const fill = cpkMap[sym] ?? defaultFill;
    nodes.push(<tspan key={keyIdx++} fill={fill}>{sym}{sub}</tspan>);
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < formatted.length) {
    nodes.push(<tspan key={keyIdx++} fill={defaultFill}>{formatted.slice(lastIndex)}</tspan>);
  }
  return nodes.length ? nodes : formatted;
}
function Icon({ name, size = 18 }: { name: string; size?: number }) {
  const paths: Record<string, ReactNode> = {
    cursor: <><path d="m5 3 13 10-6 1-3 6z"/><path d="m12 14 4 5"/></>,
    eraser: <><path d="m7 4 12 12-5 5H6l-4-4z"/><path d="m11 8 6 6M8 20h13"/></>,
    bond: <path d="m5 17 14-10"/>, double: <><path d="m4 14 14-9M6 19l14-9"/></>, triple: <><path d="m4 12 14-9M5 17l15-9M7 21l14-9"/></>,
    wedge: <path d="m5 17 14-10" strokeWidth="6"/>, hash: <><path d="m5 17 14-10"/>{[0, 1, 2, 3].map((n) => <path key={n} d={`M${8 + n * 2} ${15 - n * 1.43}l1.2 1.5`}/>)}</>,
    wavy: <path d="M4 16c3-8 5 8 8 0s5 8 8-1"/>, aromatic: <><path d="m5 17 14-10"/><circle cx="12" cy="12" r="7" strokeDasharray="2 2"/></>,
    ring: <><path d="m12 3 8 5v8l-8 5-8-5V8z"/><path d="m12 3v18" opacity=".35"/></>, atom: <><circle cx="12" cy="12" r="8"/><path d="M12 8v8m-4-4h8"/></>, text: <><path d="M4 6V4h16v2M12 4v16m-4 0h8"/></>,
    arrow: <><path d="M3 12h18M16 7l5 5-5 5"/></>,
    equilibrium: <><path d="M3 8h18l-5-4M21 16H3l5 4"/><path d="m16 12 5 4-5 4M8 12 3 8l5-4"/></>,
    retro: <><path d="M21 12H3m6-6-6 6 6 6"/><path d="M13 7h7M13 17h7"/></>,
    resonance: <><path d="M3 12h18M16 7l5 5-5 5M8 17l-5-5 5-5"/></>,
    curved: <><path d="M3 18C8 5 16 5 21 12"/><path d="m16 10 5 2-3 4"/></>,
    fishhook: <><path d="M3 18C8 5 16 5 21 12"/><path d="m16 10 5 2-3 4"/><circle cx="21" cy="12" r="1.4" fill="currentColor"/></>,
    plus: <><path d="M12 5v14M5 12h14"/></>, bracket: <><path d="M9 4H5v16h4m6-16h4v16h-4"/></>,
    undo: <><path d="M9 14 4 9l5-5"/><path d="M4 9h9a6 6 0 0 1 0 12h-2"/></>, redo: <><path d="m15 14 5-5-5-5"/><path d="M20 9h-9a6 6 0 0 0 0 12h2"/></>,
    download: <><path d="M12 3v12m-5-5 5 5 5-5M4 19v2h16v-2"/></>, moon: <path d="M20 15.5A8 8 0 0 1 8.5 4 8.5 8.5 0 1 0 20 15.5z"/>,
    save: <><path d="M5 3h12l4 4v14H3V3z"/><path d="M7 3v6h10V3M7 21v-8h10v8"/></>,
    zoomIn: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5M10.5 7v7m-3.5-3.5h7"/></>,
    zoomOut: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5M7 10.5h7"/></>,
    rotate: <><path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.5 9A7 7 0 0 1 18 6l2 6M4 12l2 6a7 7 0 0 0 12-3"/></>,
    flip: <><path d="M12 3v18M5 7l4 5-4 5M19 7l-4 5 4 5"/></>,
    clean: <><path d="m12 3 1.5 5.5L19 10l-5.5 1.5L12 17l-1.5-5.5L5 10l5.5-1.5z"/><path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></>,
    import: <><path d="M12 16V4m-5 5 5-5 5 5M4 17v4h16v-4"/></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] ?? paths.atom}</svg>;
}

function calcFormula(atoms: Atom[], bonds: Bond[]) {
  const counts: Record<string, number> = {};
  atoms.forEach((atom) => {
    if (atom.element in atomicMass) {
      counts[atom.element] = (counts[atom.element] ?? 0) + 1;
    } else {
      const gKey = normalizeGroupKey(atom.element);
      const grp = GROUP_DEFINITIONS[gKey];
      if (grp) {
        Object.entries(grp.formulaDelta).forEach(([el, n]) => {
          counts[el] = (counts[el] ?? 0) + n;
        });
      }
    }
  });
  atoms.filter((a) => a.element !== 'H' && a.element in atomicMass).forEach((atom) => {
    const order = bonds.filter((b) => b.a === atom.id || b.b === atom.id).reduce((sum, b) => sum + (b.kind === 'double' ? 2 : b.kind === 'aromatic' ? 1.5 : b.kind === 'triple' ? 3 : 1), 0);
    const h = Math.max(0, (valence[atom.element] ?? 0) - order + (atom.charge ? atom.charge : 0));
    if (Number.isFinite(h)) counts.H = (counts.H ?? 0) + Math.floor(h);
  });
  const order = ['C', 'H', ...Object.keys(counts).filter((e) => e !== 'C' && e !== 'H').sort()];
  const formula = formulaWithSubscripts(order.filter((e) => counts[e]).map((e) => `${e}${counts[e] > 1 ? counts[e] : ''}`).join('') || '—');
  const mass = Object.entries(counts).reduce((sum, [el, n]) => sum + (atomicMass[el] ?? 0) * n, 0);
  const invalid = atoms.filter((atom) => {
    if (!(atom.element in valence)) return false;
    const order = bonds.filter((b) => b.a === atom.id || b.b === atom.id).reduce((sum, b) => sum + (b.kind === 'double' ? 2 : b.kind === 'aromatic' ? 1.5 : b.kind === 'triple' ? 3 : 1), 0);
    return order > (valence[atom.element] ?? 0) + (atom.charge ?? 0);
  }).map((atom) => atom.id);
  return { formula, mass, counts, invalid };
}
function readMember(target: unknown, key: string): unknown {
  if ((typeof target !== 'object' && typeof target !== 'function') || target === null) return undefined;
  return Reflect.get(target, key);
}
function readCall(target: unknown, name: string, args: unknown[] = []): unknown {
  const method = readMember(target, name);
  return typeof method === 'function' ? Reflect.apply(method, target, args) : undefined;
}
function isGeneratorConstructor(value: unknown): value is new (...args: unknown[]) => object {
  return typeof value === 'function';
}
function readText(target: unknown, key: string, method: string): string | undefined {
  const value = readMember(target, key) ?? readCall(target, method);
  return typeof value === 'string' && value.length ? value : undefined;
}
function readNumber(target: unknown, key: string, method: string): number | undefined {
  const value = readMember(target, key) ?? readCall(target, method);
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}
function engineMetrics(molecule: object) {
  const formula = readCall(molecule, 'getMolecularFormula');
  return {
    formula: readText(formula, 'formula', 'getFormula'),
    exactMass: readNumber(formula, 'absoluteWeight', 'getAbsoluteWeight'),
    molecularWeight: readNumber(formula, 'relativeWeight', 'getRelativeWeight'),
  };
}
function drawingFromMolecule(molecule: object): Drawing {
  const count = readCall(molecule, 'getAllAtoms');
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 1) throw new Error('La molécula no contiene átomos.');
  const raw = Array.from({ length: count }, (_, i) => ({
    element: readCall(molecule, 'getAtomLabel', [i]),
    x: readCall(molecule, 'getAtomX', [i]),
    y: readCall(molecule, 'getAtomY', [i]),
    charge: readCall(molecule, 'getAtomCharge', [i]),
  }));
  const hasCoordinates = raw.some((atom) => typeof atom.x === 'number' && typeof atom.y === 'number' && (atom.x !== 0 || atom.y !== 0));
  const generated = polygon(450, 270, count, Math.min(110, Math.max(42, count * 13)));
  const atomScale = 42;
  const usableX = raw.map((atom) => typeof atom.x === 'number' ? atom.x : 0);
  const usableY = raw.map((atom) => typeof atom.y === 'number' ? atom.y : 0);
  const centerX = (Math.min(...usableX) + Math.max(...usableX)) / 2;
  const centerY = (Math.min(...usableY) + Math.max(...usableY)) / 2;
  const atoms: Atom[] = raw.map((atom, i) => ({
    id: id(),
    x: hasCoordinates ? 450 + (usableX[i] - centerX) * atomScale : generated[i].x,
    y: hasCoordinates ? 270 - (usableY[i] - centerY) * atomScale : generated[i].y,
    element: typeof atom.element === 'string' && atom.element ? atom.element : 'C',
    ...(typeof atom.charge === 'number' && atom.charge !== 0 ? { charge: atom.charge } : {}),
  }));
  const bondCount = readCall(molecule, 'getAllBonds');
  if (typeof bondCount !== 'number' || !Number.isInteger(bondCount) || bondCount < 0) throw new Error('No se pudieron leer los enlaces.');
  const kinds: Record<number, string> = { 1: 'single', 2: 'double', 3: 'triple', 4: 'aromatic' };
  const bonds: Bond[] = Array.from({ length: bondCount }, (_, i) => {
    const a = readCall(molecule, 'getBondAtom', [0, i]), b = readCall(molecule, 'getBondAtom', [1, i]);
    if (typeof a !== 'number' || typeof b !== 'number' || !atoms[a] || !atoms[b]) throw new Error('Enlace inválido en la molécula.');
    const order = readCall(molecule, 'getBondOrder', [i]);
    return { id: id(), a: atoms[a].id, b: atoms[b].id, kind: typeof order === 'number' ? kinds[order] ?? 'single' : 'single' };
  });
  const aromaticEdges = bonds.filter((bond) => bond.kind === 'aromatic');
  const used = new Set<string>();
  aromaticEdges.forEach((bond) => {
    const a = atoms.find((atom) => atom.id === bond.a), b = atoms.find((atom) => atom.id === bond.b);
    if (!a || !b) return;
    if (!used.has(a.id) && !used.has(b.id)) {
      bond.kind = 'double';
      used.add(a.id); used.add(b.id);
    } else if (!used.has(a.id) || !used.has(b.id)) {
      bond.kind = 'double';
      used.add(a.id); used.add(b.id);
    }
  });
  bonds.filter((bond) => bond.kind === 'aromatic').forEach((bond) => { bond.kind = 'single'; });
  return { atoms, bonds, notes: [] };
}
function applyCipLabels(molecule: object, atoms: Atom[]) {
  return atoms.map((atom, i) => {
    const descriptor = readCall(molecule, 'getCIPDescriptor', [i]);
    if (typeof descriptor === 'string' && /^(R|S|E|Z)$/i.test(descriptor)) return { ...atom, cip: descriptor.toUpperCase() };
    const symmetry = readCall(molecule, 'getSymmetry', [i]);
    return typeof symmetry === 'string' && /^(R|S|E|Z)$/i.test(symmetry) ? { ...atom, cip: symmetry.toUpperCase() } : atom;
  });
}
function kekulizeAromatic(drawing: Drawing): Drawing {
  const aromaticEdges = drawing.bonds.filter((bond) => bond.kind === 'aromatic');
  if (!aromaticEdges.length) return drawing;
  const used = new Set<string>();
  const bonds = drawing.bonds.map((bond) => {
    if (bond.kind !== 'aromatic') return bond;
    if (!used.has(bond.a) && !used.has(bond.b)) {
      used.add(bond.a); used.add(bond.b);
      return { ...bond, kind: 'double' };
    }
    return { ...bond, kind: 'single' };
  });
  return { ...drawing, bonds };
}
function molfileOf(drawing: Drawing) {
  const atomIndex = new Map(drawing.atoms.map((atom, i) => [atom.id, i + 1]));
  const lines = ['Molécula', '  Molécula Studio', '', `${drawing.atoms.length.toString().padStart(3)}${drawing.bonds.length.toString().padStart(3)}  0  0  0  0            999 V2000`];
  drawing.atoms.forEach((a) => lines.push(`${(a.x / 40).toFixed(4).padStart(10)}${(-a.y / 40).toFixed(4).padStart(10)}${'0.0000'.padStart(10)} ${a.element.padEnd(3)} 0  0  0  0  0  0  0  0  0  0  0  0`));
  const orders: Record<string, number> = { single: 1, double: 2, triple: 3, aromatic: 4, wedge: 1, hash: 1, wavy: 1 };
  drawing.bonds.forEach((b) => lines.push(`${String(atomIndex.get(b.a) ?? 1).padStart(3)}${String(atomIndex.get(b.b) ?? 1).padStart(3)}${String(orders[b.kind] ?? 1).padStart(3)}  0  0  0  0`));
  return `${lines.join('\n')}\nM  END\n`;
}
function download(name: string, data: BlobPart, type: string) {
  const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([data], { type })); link.download = name; link.click(); window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

const STORAGE_KEY = 'molecula-studio-tabs-v1';
function loadInitialTabs(): DocTab[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DocTab[];
      if (Array.isArray(parsed) && parsed.length > 0 && parsed[0].drawing?.atoms) return parsed;
    }
  } catch { /* ignore */ }
  return [{ id: 'tab-1', name: 'Molécula 1', drawing: initialDrawing }];
}

export default function App() {
  const [tabs, setTabs] = useState<DocTab[]>(loadInitialTabs);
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
  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(tabs)); } catch { /* ignore */ }
  }, [tabs]);
  const [tool, setTool] = useState<Tool>('select');
  const [selected, setSelected] = useState<string[]>([]);
  const [hovered, setHovered] = useState<string | null>(null);
  const [element, setElement] = useState('C');
  const [zoom, setZoom] = useState(100);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dark, setDark] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [ringMenuOpen, setRingMenuOpen] = useState(false);
  const [ringTemplate, setRingTemplate] = useState<RingTemplate>(ringTemplates[0]);
  const [ringCursor, setRingCursor] = useState<{ x: number; y: number } | null>(null);
  const [cipEnabled, setCipEnabled] = useState(false);
  const [documentStyle, setDocumentStyle] = useState<DocumentStyle>(documentPresets[0]);
  const cpkMode = documentStyle.cpk;
  const setCpkMode = useCallback((updater: boolean | ((prev: boolean) => boolean)) => {
    setDocumentStyle((prev) => ({ ...prev, cpk: typeof updater === 'function' ? updater(prev.cpk) : updater }));
  }, []);
  const [styleMenuOpen, setStyleMenuOpen] = useState(false);
  const [stylePanelOpen, setStylePanelOpen] = useState(false);
  const [inlineLabel, setInlineLabel] = useState<{ atomId: string; value: string } | null>(null);
  const [chainStart, setChainStart] = useState<{ x: number; y: number } | null>(null);
  const [chainEnd, setChainEnd] = useState<{ x: number; y: number } | null>(null);
  const [dialog, setDialog] = useState<'smiles' | 'text' | 'name' | null>(null);
  const [dialogText, setDialogText] = useState('');
  const [textPosition, setTextPosition] = useState({ x: 460, y: 330 });
  const [notice, setNotice] = useState('');
  const [viewer3D, setViewer3D] = useState<{ atoms: Atom3D[]; xyzText: string; totalCharge: number } | null>(null);
  const [draggingFile, setDraggingFile] = useState(false);
  const [, setHistory] = useState<Drawing[]>([]);
  const [, setFuture] = useState<Drawing[]>([]);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null);
  const [marquee, setMarquee] = useState<{ x: number; y: number; ex: number; ey: number } | null>(null);
  const [bondStart, setBondStart] = useState<string | null>(null);
  const [bondPreview, setBondPreview] = useState<{ x1: number; y1: number; x2: number; y2: number; targetId?: string } | null>(null);
  const bondDrag = useRef<{ startId: string | null; start: { x: number; y: number }; intent: 'bond' | 'atom'; endpointElement: string; shiftKey: boolean } | null>(null);
  const dragSnapshot = useRef<Drawing | null>(null);
  const movedPointer = useRef(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const atomMap = useMemo(() => new Map(drawing.atoms.map((a) => [a.id, a])), [drawing.atoms]);
  const fallbackProperties = useMemo(() => calcFormula(drawing.atoms, drawing.bonds), [drawing.atoms, drawing.bonds]);
  const engineMolecule = useMemo(() => {
    if (!drawing.atoms.length) return null;
    try { return OCL.Molecule.fromMolfile(molfileOf(drawing)); } catch { return null; }
  }, [drawing]);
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
    selected.forEach((id) => {
      if (drawing.atoms.some((atom) => atom.id === id)) ids.add(id);
    });
    drawing.bonds.forEach((bond) => {
      if (selected.includes(bond.id)) { ids.add(bond.a); ids.add(bond.b); }
    });
    return drawing.atoms.filter((atom) => ids.has(atom.id));
  }, [drawing, selected]);
  const selectionDrawing = useMemo<Drawing>(() => {
    const ids = new Set(selectionAtoms.map((atom) => atom.id));
    return { atoms: selectionAtoms, bonds: drawing.bonds.filter((bond) => ids.has(bond.a) && ids.has(bond.b)), notes: [] };
  }, [drawing.bonds, selectionAtoms]);
  const selectionEngine = useMemo(() => {
    if (!selectionAtoms.length) return null;
    try { return OCL.Molecule.fromMolfile(molfileOf(selectionDrawing)); } catch { return null; }
  }, [selectionAtoms.length, selectionDrawing]);
  const selectionMetrics = useMemo(() => selectionEngine ? engineMetrics(selectionEngine) : null, [selectionEngine]);
  const selectionCanonical = useMemo(() => selectionEngine ? readCall(selectionEngine, 'toSmiles') : undefined, [selectionEngine]);
  const activeFormula = selectionAtoms.length ? (selectionMetrics?.formula ? formulaWithSubscripts(selectionMetrics.formula) : calcFormula(selectionDrawing.atoms, selectionDrawing.bonds).formula) : formula;
  const activeExactMass = selectionAtoms.length ? (selectionMetrics?.exactMass ?? calcFormula(selectionDrawing.atoms, selectionDrawing.bonds).mass) : exactMass;
  const activeMolecularWeight = selectionAtoms.length ? (selectionMetrics?.molecularWeight ?? calcFormula(selectionDrawing.atoms, selectionDrawing.bonds).mass) : molecularWeight;
  const activeCanonicalSmiles = selectionAtoms.length ? (typeof selectionCanonical === 'string' ? selectionCanonical : '') : canonicalSmiles;
  const propertyScope = selectionAtoms.length ? 'Selección' : 'Documento completo';
  const activeCalc = useMemo(() => selectionAtoms.length ? calcFormula(selectionDrawing.atoms, selectionDrawing.bonds) : fallbackProperties, [selectionAtoms.length, selectionDrawing, fallbackProperties]);
  const elementalAnalysis = useMemo(() => calcElementalAnalysis(activeCalc.counts), [activeCalc.counts]);
  const physChem = useMemo(() => calcPhysChemProperties(selectionAtoms.length ? selectionEngine : engineMolecule), [selectionAtoms.length, selectionEngine, engineMolecule]);
  const selectedExpandableAtom = useMemo(() => {
    if (selected.length !== 1) return null;
    const atom = atomMap.get(selected[0]);
    if (!atom) return null;
    const gKey = normalizeGroupKey(atom.element);
    return GROUP_DEFINITIONS[gKey] ? { atom, group: GROUP_DEFINITIONS[gKey] } : null;
  }, [selected, atomMap]);

  const commit = useCallback((next: Drawing) => {
    setHistory((h) => [...h.slice(-49), drawing]); setFuture([]); setDrawing(next);
  }, [drawing]);
  const undo = useCallback(() => { setHistory((h) => { const previous = h[h.length - 1]; if (previous) { setFuture((f) => [drawing, ...f]); setDrawing(previous); return h.slice(0, -1); } return h; }); }, [drawing]);
  const redo = useCallback(() => { setFuture((f) => { const next = f[0]; if (next) { setHistory((h) => [...h, drawing]); setDrawing(next); return f.slice(1); } return f; }); }, [drawing]);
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
        const p = { x: atom.x + Math.cos(angle) * BOND_LENGTH, y: atom.y + Math.sin(angle) * BOND_LENGTH };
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
      const clockwise = { x: atom.x + Math.cos(angle) * BOND_LENGTH, y: atom.y + Math.sin(angle) * BOND_LENGTH };
      const reverse = { x: atom.x + Math.cos(angle + Math.PI) * BOND_LENGTH, y: atom.y + Math.sin(angle + Math.PI) * BOND_LENGTH };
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
  const bondOrder = (kind: string) => kind === 'double' ? 2 : kind === 'triple' ? 3 : kind === 'aromatic' ? 1.5 : 1;
  const canAddBond = (atom: Atom, kind: string) => {
    const usedValence = drawing.bonds.filter((bond) => bond.a === atom.id || bond.b === atom.id).reduce((sum, bond) => sum + bondOrder(bond.kind), 0);
    return usedValence + bondOrder(kind) <= (valence[atom.element] ?? 4) + (atom.charge ?? 0);
  };
  const sproutFromAtom = (atom: Atom, kind: string, endpointElement = 'C') => {
    if (!canAddBond(atom, kind)) return;
    const angle = smartSproutAngle(atom);
    let endpoint = { x: atom.x + Math.cos(angle) * BOND_LENGTH, y: atom.y + Math.sin(angle) * BOND_LENGTH };
    const target = nearestAtom(endpoint);
    if (target && target.id !== atom.id) endpoint = { x: target.x, y: target.y };
    const targetId = target?.id;
    const newId = id();
    const endpointId = targetId ?? newId;
    if (targetId && drawing.bonds.some((bond) => (bond.a === atom.id && bond.b === targetId) || (bond.b === atom.id && bond.a === targetId))) return;
    commit({ ...drawing, atoms: targetId ? drawing.atoms : [...drawing.atoms, { id: newId, ...endpoint, element: endpointElement }], bonds: [...drawing.bonds, { id: id(), a: atom.id, b: endpointId, kind }] });
  };
  const regularRingOnEdge = (a: Atom, b: Atom, size: number, toward: { x: number; y: number }) => {
    const dx = b.x - a.x, dy = b.y - a.y;
    const cross = dx * (toward.y - (a.y + b.y) / 2) - dy * (toward.x - (a.x + b.x) / 2);
    const turn = (cross >= 0 ? 1 : -1) * Math.PI * 2 / size;
    const points = [{ x: a.x, y: a.y }];
    let x = a.x, y = a.y, angle = Math.atan2(dy, dx);
    for (let i = 1; i < size; i += 1) {
      x += BOND_LENGTH * Math.cos(angle); y += BOND_LENGTH * Math.sin(angle);
      points.push({ x, y }); angle += turn;
    }
    return points;
  };
  const makeRingGeometry = (template: RingTemplate, p: { x: number; y: number }) => {
    if (template.special === 'chair') {
      const pts = [
        { x: p.x - 42, y: p.y + 8 },
        { x: p.x - 14, y: p.y - 12 },
        { x: p.x + 26, y: p.y - 4 },
        { x: p.x + 42, y: p.y - 22 },
        { x: p.x + 14, y: p.y + 18 },
        { x: p.x - 26, y: p.y + 10 },
      ];
      // Classic textbook chair cyclohexane vertices in order
      const chairPts = [
        { x: p.x - 44, y: p.y + 6 },
        { x: p.x - 14, y: p.y - 12 },
        { x: p.x + 24, y: p.y - 2 },
        { x: p.x + 44, y: p.y - 18 },
        { x: p.x + 14, y: p.y + 14 },
        { x: p.x - 24, y: p.y + 4 },
      ];
      void pts;
      const atoms = chairPts.map((pt) => ({ id: id(), ...pt, element: 'C' }));
      const bonds = atoms.map((a, i) => ({ id: id(), a: a.id, b: atoms[(i + 1) % 6].id, kind: 'single' }));
      return { atoms, bonds };
    }
    if (template.special === 'biphenyl') {
      const r = BOND_LENGTH / (2 * Math.sin(Math.PI / 6));
      const leftPts = polygon(p.x - r - BOND_LENGTH * 0.5, p.y, 6, r, 0);
      const rightPts = polygon(p.x + r + BOND_LENGTH * 0.5, p.y, 6, r, 0);
      const leftAtoms = leftPts.map((pt) => ({ id: id(), ...pt, element: 'C' }));
      const rightAtoms = rightPts.map((pt) => ({ id: id(), ...pt, element: 'C' }));
      const bonds: Bond[] = [
        ...leftAtoms.map((a, i) => ({ id: id(), a: a.id, b: leftAtoms[(i + 1) % 6].id, kind: i % 2 === 0 ? 'double' : 'single' })),
        ...rightAtoms.map((a, i) => ({ id: id(), a: a.id, b: rightAtoms[(i + 1) % 6].id, kind: i % 2 === 0 ? 'double' : 'single' })),
        { id: id(), a: leftAtoms[0].id, b: rightAtoms[3].id, kind: 'single' },
      ];
      return { atoms: [...leftAtoms, ...rightAtoms], bonds };
    }
    const anchor = nearestAtom(p);
    const edge = anchor ? null : nearestBond(p);
    const edgeAtoms = edge ? [atomMap.get(edge.a), atomMap.get(edge.b)] : [];
    const edgeA = edgeAtoms[0], edgeB = edgeAtoms[1];
    const radius = BOND_LENGTH / (2 * Math.sin(Math.PI / template.n));
    let points: { x: number; y: number }[];
    if (edgeA && edgeB) points = regularRingOnEdge(edgeA, edgeB, template.n, p);
    else if (anchor) {
      const direction = smartSproutAngle(anchor);
      const center = { x: anchor.x + Math.cos(direction) * radius, y: anchor.y + Math.sin(direction) * radius };
      points = polygon(center.x, center.y, template.n, radius, direction + Math.PI);
    } else points = polygon(p.x, p.y, template.n, radius);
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
    return { atoms, bonds };
  };
  const placeRing = (p: { x: number; y: number }) => {
    const geometry = makeRingGeometry(ringTemplate, p);
    const atomIds = new Map<string, string>();
    const addedAtoms: Atom[] = [];
    geometry.atoms.forEach((atom) => {
      const existing = drawing.atoms.find((candidate) => Math.hypot(candidate.x - atom.x, candidate.y - atom.y) <= 9);
      if (existing) atomIds.set(atom.id, existing.id);
      else { const created = { ...atom, id: id() }; atomIds.set(atom.id, created.id); addedAtoms.push(created); }
    });
    const existingEdges = new Set(drawing.bonds.map((bond) => [bond.a, bond.b].sort().join(':')));
    const addedBonds: Bond[] = [];
    geometry.bonds.forEach((bond) => {
      const a = atomIds.get(bond.a), b = atomIds.get(bond.b);
      if (!a || !b || a === b) return;
      const key = [a, b].sort().join(':');
      if (!existingEdges.has(key)) { existingEdges.add(key); addedBonds.push({ ...bond, id: id(), a, b }); }
    });
    if (addedAtoms.length || addedBonds.length) commit({ ...drawing, atoms: [...drawing.atoms, ...addedAtoms], bonds: [...drawing.bonds, ...addedBonds] });
    setSelected([]);
  };
  const addBond = (a: Atom, p: { x: number; y: number }, kind: string, endpoint?: Atom) => {
    const theta = snapAngle(Math.atan2(p.y - a.y, p.x - a.x));
    const snapped = { x: a.x + Math.cos(theta) * 42, y: a.y + Math.sin(theta) * 42 };
    const target = endpoint ?? nearestAtom(snapped);
    const atom = target ?? { id: id(), ...snapped, element };
    if (atom.id === a.id || drawing.bonds.some((b) => (b.a === atom.id && b.b === a.id) || (b.b === atom.id && b.a === a.id))) { setBondStart(null); return; }
    commit({ ...drawing, atoms: target ? drawing.atoms : [...drawing.atoms, atom], bonds: [...drawing.bonds, { id: id(), a: a.id, b: atom.id, kind }] });
    setSelected([atom.id]); setBondStart(null);
  };
  const onCanvasClick = (event: ReactMouseEvent<SVGSVGElement>) => {
    if (movedPointer.current) { movedPointer.current = false; return; }
    if (drag || marquee) return;
    const p = point(event); const hit = nearestAtom(p);
    if (tool === 'select') { if (!hit) setSelected([]); return; }
    if (tool === 'chain') return;
    if (tool === 'erase') { if (hit) commit({ ...drawing, atoms: drawing.atoms.filter((a) => a.id !== hit.id), bonds: drawing.bonds.filter((b) => b.a !== hit.id && b.b !== hit.id) }); return; }
    if (tool === 'ring') return;
    if (tool === 'atom') { if (hit) commit({ ...drawing, atoms: drawing.atoms.map((a) => a.id === hit.id ? { ...a, element } : a) }); else commit({ ...drawing, atoms: [...drawing.atoms, { id: id(), ...p, element }] }); return; }
    if (tool === 'text') { setTextPosition(p); setDialogText(''); setDialog('text'); return; }
    if (['arrow', 'equilibrium', 'retro', 'curved', 'fishhook', 'plus', 'bracket', 'polymer'].includes(tool)) {
      const kind = tool === 'arrow' ? 'arrow' : tool;
      commit({ ...drawing, notes: [...drawing.notes, { id: id(), x: p.x, y: p.y, kind: kind as Note['kind'], cx: p.x + 8, cy: p.y - 40, subscript: tool === 'polymer' ? 'n' : undefined }] });
    }
  };
  const handlePointerDown = (event: ReactPointerEvent<SVGElement>, atom?: Atom) => {
    const bondTools = ['bond', 'double', 'triple', 'wedge', 'hash', 'wavy', 'aromatic'];
    if (tool === 'atom' && atom) {
      event.stopPropagation();
      bondDrag.current = { startId: atom.id, start: { x: atom.x, y: atom.y }, intent: 'atom', endpointElement: element, shiftKey: event.shiftKey };
      movedPointer.current = false;
      setBondPreview({ x1: atom.x, y1: atom.y, x2: atom.x, y2: atom.y });
      (event.currentTarget as SVGElement).setPointerCapture?.(event.pointerId);
      return;
    }
    if (bondTools.includes(tool)) {
      event.stopPropagation();
      const p = point(event);
      const start = atom ?? { id: '', x: p.x, y: p.y, element: 'C' };
      bondDrag.current = { startId: atom?.id ?? null, start: { x: start.x, y: start.y }, intent: 'bond', endpointElement: 'C', shiftKey: false };
      movedPointer.current = false;
      setBondPreview({ x1: start.x, y1: start.y, x2: start.x, y2: start.y });
      (event.currentTarget as SVGElement).setPointerCapture?.(event.pointerId);
      return;
    }
    if (tool === 'chain') {
      event.stopPropagation();
      const p = point(event); setChainStart(p); setChainEnd(p); (event.currentTarget as SVGElement).setPointerCapture?.(event.pointerId); return;
    }
    if (tool !== 'select') return;
    event.stopPropagation();
    const p = point(event);
    dragSnapshot.current = drawing;
    movedPointer.current = false;
    if (atom) { setSelected((s) => s.includes(atom.id) ? s : [atom.id]); setDrag({ id: atom.id, x: p.x, y: p.y }); }
    else setMarquee({ x: p.x, y: p.y, ex: p.x, ey: p.y });
    (event.currentTarget as SVGElement).setPointerCapture?.(event.pointerId);
  };
  const handlePointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const p = point(event);
    if (tool === 'ring') setRingCursor(p);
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
        setBondPreview({ x1: dragInfo.start.x, y1: dragInfo.start.y, x2: dragInfo.start.x + Math.cos(angle) * BOND_LENGTH, y2: dragInfo.start.y + Math.sin(angle) * BOND_LENGTH });
      }
      movedPointer.current = Math.hypot(p.x - dragInfo.start.x, p.y - dragInfo.start.y) >= 4;
    }
    if (tool === 'chain' && chainStart) setChainEnd(p);
    if (drag) {
      const dx = p.x - drag.x, dy = p.y - drag.y;
      if (Math.hypot(dx, dy) > 2) movedPointer.current = true;
      setDrawing((d) => ({ ...d, atoms: d.atoms.map((a) => selected.includes(a.id) ? { ...a, x: a.x + dx, y: a.y + dy } : a), notes: d.notes.map((n) => selected.includes(n.id) ? { ...n, x: n.x + dx, y: n.y + dy } : n) })); setDrag({ ...drag, x: p.x, y: p.y });
    } else if (marquee) { if (Math.hypot(p.x - marquee.x, p.y - marquee.y) > 2) movedPointer.current = true; setMarquee({ ...marquee, ex: p.x, ey: p.y }); }
  };
  const handlePointerUp = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (tool === 'ring') {
      const p = point(event);
      setRingCursor(p);
      placeRing(p);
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
        commit({ ...drawing, atoms: drawing.atoms.map((atom) => atom.id === start.id ? { ...atom, element: endpointElement } : atom) });
        setSelected([start.id]);
        movedPointer.current = true;
      } else if (!didDrag) {
        const startAtom = start;
        if (startAtom) {
          sproutFromAtom(startAtom, bondKind, endpointElement);
          movedPointer.current = dragInfo.intent === 'atom';
        } else {
          const angle = -Math.PI / 6;
          const startPoint = { id: id(), x: dragInfo.start.x, y: dragInfo.start.y, element: 'C' };
          const endPoint = { id: id(), x: dragInfo.start.x + Math.cos(angle) * BOND_LENGTH, y: dragInfo.start.y + Math.sin(angle) * BOND_LENGTH, element: 'C' };
          commit({ ...drawing, atoms: [...drawing.atoms, startPoint, endPoint], bonds: [...drawing.bonds, { id: id(), a: startPoint.id, b: endPoint.id, kind: bondKind }] });
          movedPointer.current = false;
        }
      } else {
        movedPointer.current = true;
        const cursorTarget = nearestAtom(pointer);
        const targetUnderCursor = cursorTarget && cursorTarget.id !== dragInfo.startId ? cursorTarget : undefined;
        const rawAngle = Math.atan2(pointer.y - dragInfo.start.y, pointer.x - dragInfo.start.x);
        const angle = snapAngle(rawAngle);
        const endpoint = targetUnderCursor
          ? { x: targetUnderCursor.x, y: targetUnderCursor.y }
          : event.altKey
            ? pointer
            : { x: dragInfo.start.x + Math.cos(angle) * BOND_LENGTH, y: dragInfo.start.y + Math.sin(angle) * BOND_LENGTH };
        const nearbyTarget = targetUnderCursor ?? nearestAtom(endpoint);
        const target = nearbyTarget && nearbyTarget.id !== (start?.id ?? '') ? nearbyTarget : undefined;
        const startAtom = start ?? { id: id(), ...dragInfo.start, element: 'C' };
        const endAtom = target ?? { id: id(), ...endpoint, element: endpointElement };
        const alreadyConnected = drawing.bonds.some((bond) => (bond.a === startAtom.id && bond.b === endAtom.id) || (bond.b === startAtom.id && bond.a === endAtom.id));
        const valenceAllowed = canAddBond(startAtom, bondKind) && (!target || canAddBond(target, bondKind));
        if (endAtom.id !== startAtom.id && !alreadyConnected && valenceAllowed) {
          commit({
            ...drawing,
            atoms: [...drawing.atoms, ...(start ? [] : [startAtom]), ...(target ? [] : [endAtom])],
            bonds: [...drawing.bonds, { id: id(), a: startAtom.id, b: endAtom.id, kind: bondKind }],
          });
        }
      }
      bondDrag.current = null; setBondPreview(null);
      setBondStart(null); if (dragInfo.intent === 'bond') setSelected([]);
    }
    if (tool === 'chain' && chainStart && chainEnd) {
      const dx = chainEnd.x - chainStart.x, dy = chainEnd.y - chainStart.y, distance = Math.hypot(dx, dy);
      if (distance > 20) {
        const count = Math.max(2, Math.min(12, Math.round(distance / 42)));
        const atoms: Atom[] = Array.from({ length: count + 1 }, (_, i) => ({ id: id(), x: chainStart.x + dx * i / count, y: chainStart.y + dy * i / count, element: 'C' }));
        atoms.forEach((a, i) => { if (i % 2 === 1) a.y += i % 4 === 1 ? -18 : 18; });
        const bonds: Bond[] = atoms.slice(1).map((atom, i) => ({ id: id(), a: atoms[i].id, b: atom.id, kind: 'single' }));
        commit({ ...drawing, atoms: [...drawing.atoms, ...atoms], bonds: [...drawing.bonds, ...bonds] });
      }
      setChainStart(null); setChainEnd(null); setTool('select');
    }
    const snapshot = dragSnapshot.current;
    if (drag && movedPointer.current && snapshot) { setHistory((h) => [...h.slice(-49), snapshot]); setFuture([]); }
    if (marquee) { const box = { x1: Math.min(marquee.x, marquee.ex), x2: Math.max(marquee.x, marquee.ex), y1: Math.min(marquee.y, marquee.ey), y2: Math.max(marquee.y, marquee.ey) }; setSelected(drawing.atoms.filter((a) => a.x >= box.x1 && a.x <= box.x2 && a.y >= box.y1 && a.y <= box.y2).map((a) => a.id)); }
    if (drag) {
      setDrawing((d) => {
        const moved = d.atoms.find((a) => a.id === drag.id); if (!moved) return d;
        const target = d.atoms.find((a) => a.id !== moved.id && Math.hypot(a.x - moved.x, a.y - moved.y) < 16);
        if (!target) return d;
        return { atoms: d.atoms.filter((a) => a.id !== moved.id).map((a) => a.id === target.id ? { ...a, element: target.element === 'C' && moved.element !== 'C' ? moved.element : target.element } : a), bonds: d.bonds.filter((b) => b.a !== moved.id && b.b !== moved.id).map((b) => ({ ...b, a: b.a === moved.id ? target.id : b.a, b: b.b === moved.id ? target.id : b.b })), notes: d.notes };
      });
    }
    setDrag(null); setMarquee(null); dragSnapshot.current = null;
  };
  const rotateSelection = (flipX = false, flipY = false) => {
    const chosen = drawing.atoms.filter((a) => selected.includes(a.id)); if (!chosen.length) return;
    const cx = chosen.reduce((s, a) => s + a.x, 0) / chosen.length, cy = chosen.reduce((s, a) => s + a.y, 0) / chosen.length;
    commit({ ...drawing, atoms: drawing.atoms.map((a) => selected.includes(a.id) ? { ...a, x: cx + (flipX ? -1 : 1) * (a.x - cx), y: cy + (flipY ? -1 : 1) * (a.y - cy) } : a) });
  };
  const rotate = () => {
    const chosen = drawing.atoms.filter((a) => selected.includes(a.id)); if (!chosen.length) return;
    const cx = chosen.reduce((s, a) => s + a.x, 0) / chosen.length, cy = chosen.reduce((s, a) => s + a.y, 0) / chosen.length;
    commit({ ...drawing, atoms: drawing.atoms.map((a) => { if (!selected.includes(a.id)) return a; const dx = a.x - cx, dy = a.y - cy; return { ...a, x: cx - dy, y: cy + dx }; }) });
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
      components.forEach(({ atoms: component, originals }) => {
        const componentIds = new Set(component.map((atom) => atom.id));
        const componentBonds = workBonds.filter((bond) => componentIds.has(bond.a) && componentIds.has(bond.b));
        const molecule = OCL.Molecule.fromMolfile(molfileOf({ atoms: component, bonds: componentBonds, notes: [] }));
        readCall(molecule, 'inventCoordinates', [{ keepHydrogens: false, seed: 1 }]);
        const count = readCall(molecule, 'getAllAtoms');
        if (typeof count !== 'number' || count !== component.length) throw new Error('OpenChemLib no pudo recalcular los átomos.');
        const points = component.map((atom, i) => {
          const x = readCall(molecule, 'getAtomX', [i]), y = readCall(molecule, 'getAtomY', [i]);
          if (typeof x !== 'number' || typeof y !== 'number') throw new Error('Coordenadas 2D no disponibles.');
          return { id: atom.id, x, y };
        });
        const cleanById = new Map(points.map((point) => [point.id, point]));
        const originalCenter = component.reduce((center, atom) => {
          const original = originals.get(atom.id)!;
          return { x: center.x + original.x / component.length, y: center.y + original.y / component.length };
        }, { x: 0, y: 0 });
        const cleanCenter = points.reduce((center, point) => ({ x: center.x + point.x / points.length, y: center.y + point.y / points.length }), { x: 0, y: 0 });
        const lengths = componentBonds.map((bond) => {
          const a = cleanById.get(bond.a)!, b = cleanById.get(bond.b)!;
          return Math.hypot(b.x - a.x, b.y - a.y);
        }).filter((length) => length > 0.001);
        const meanLength = lengths.length ? lengths.reduce((sum, length) => sum + length, 0) / lengths.length : BOND_LENGTH;
        const scale = BOND_LENGTH / meanLength;
        let cross = 0, dot = 0;
        component.forEach((atom, i) => {
          const original = originals.get(atom.id)!;
          const pX = original.x - originalCenter.x, pY = original.y - originalCenter.y;
          const qX = (points[i].x - cleanCenter.x) * scale;
          const qY = -(points[i].y - cleanCenter.y) * scale;
          cross += qX * pY - qY * pX;
          dot += qX * pX + qY * pY;
        });
        const rotation = Math.hypot(cross, dot) > 1e-8 ? Math.atan2(cross, dot) : 0;
        const cos = Math.cos(rotation), sin = Math.sin(rotation);
        component.forEach((atom, i) => {
          const qX = (points[i].x - cleanCenter.x) * scale;
          const qY = -(points[i].y - cleanCenter.y) * scale;
          remapped.set(atom.id, {
            x: qX * cos - qY * sin + originalCenter.x,
            y: qX * sin + qY * cos + originalCenter.y,
          });
        });
      });

      const nextAtoms = drawing.atoms.map((atom) => remapped.has(atom.id) ? { ...atom, ...remapped.get(atom.id)! } : atom);
      commit(kekulizeAromatic({ ...drawing, atoms: nextAtoms }));
      setNotice(selectedSet.size ? 'Fragmento optimizado con OpenChemLib' : 'Estructura optimizada con OpenChemLib');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'OpenChemLib no pudo limpiar la estructura.');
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
      setHistory((h) => [...h.slice(-49), drawing]); setFuture([]); setDrawing(imported); setSelected([]); setDialog(null);
      setNotice(`Importada desde ${source}: ${raw}`);
    } catch (error) { setNotice(error instanceof Error ? error.message : 'No se pudo importar el compuesto.'); }
  };
  const parseSmiles = () => {
    try {
      const imported = drawingFromMolecule(OCL.Molecule.fromSmiles(dialogText.trim()));
      setHistory((h) => [...h, drawing]); setFuture([]); setDrawing(imported); setSelected([]); setDialog(null); setNotice(`Se importaron ${imported.atoms.length} átomos.`);
    } catch (error) { setNotice(error instanceof Error ? `SMILES no válido: ${error.message}` : 'No se pudo leer la estructura SMILES.'); }
  };
  const exportSmiles = () => {
    try {
      const molecule = engineMolecule ?? OCL.Molecule.fromMolfile(molfileOf(drawing));
      const smiles = readCall(molecule, 'toSmiles');
      if (typeof smiles !== 'string') throw new Error('SMILES no disponible');
      download('molecula.smi', `${smiles}\n`, 'chemical/x-daylight-smiles');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'No se pudo generar SMILES para esta estructura.'); }
  };
  const exportMol = (sdf = false) => {
    try {
      const molecule = engineMolecule ?? OCL.Molecule.fromMolfile(molfileOf(drawing));
      const molfile = readCall(molecule, 'toMolfile');
      if (typeof molfile !== 'string') throw new Error('MOL no disponible');
      download(sdf ? 'molecula.sdf' : 'molecula.mol', molfile + (sdf ? '$$$$\n' : ''), 'chemical/x-mdl-molfile');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'No se pudo exportar la molécula.'); }
  };
  const exportXyz = () => {
    try {
      if (!engineMolecule) throw new Error('Dibuja o importa una estructura primero.');
      const withHydrogens = readCall(engineMolecule, 'getCompactCopy') ?? engineMolecule;
      readCall(withHydrogens, 'addImplicitHydrogens');
      const generator = readMember(OCL, 'ConformerGenerator');
      if (!isGeneratorConstructor(generator)) throw new Error('ConformerGenerator no está disponible en esta versión de OpenChemLib.');
      const instance = new generator(1);
      readCall(instance, 'initializeConformers', [withHydrogens, { strategy: 4, maxTorsionSets: 100000, use60degreeSteps: false }]);
      let molecule = readCall(instance, 'getNextConformerAsMolecule', [withHydrogens]) ?? readCall(instance, 'getOneConformerAsMolecule', [withHydrogens]) ?? withHydrogens;
      molecule = readCall(molecule, 'toMolecule') ?? readCall(molecule, 'getMolecule') ?? molecule;
      const ForceField = readMember(OCL, 'ForceFieldMMFF94');
      if (isGeneratorConstructor(ForceField)) {
        const forceField = new ForceField(molecule, 'MMFF94');
        readCall(forceField, 'minimise');
      }
      const count = readCall(molecule, 'getAllAtoms');
      if (typeof count !== 'number' || count < 1) throw new Error('No se pudo generar un conformero 3D.');
      const atoms3D: Atom3D[] = [];
      const rows = Array.from({ length: count }, (_, i) => {
        const el = readCall(molecule, 'getAtomLabel', [i]);
        const x = readCall(molecule, 'getAtomX', [i]), y = readCall(molecule, 'getAtomY', [i]), z = readCall(molecule, 'getAtomZ', [i]);
        if (typeof el !== 'string' || typeof x !== 'number' || typeof y !== 'number' || typeof z !== 'number' || ![x, y, z].every(Number.isFinite)) throw new Error('El conformero no contiene coordenadas 3D completas.');
        atoms3D.push({ element: el, x, y, z });
        return `${el} ${x.toFixed(6)} ${y.toFixed(6)} ${z.toFixed(6)}`;
      });
      const totalCharge = drawing.atoms.reduce((sum, a) => sum + (a.charge ?? 0), 0);
      const xyzText = `${count}\nConformerGenerator + MMFF94 · OpenChemLib\n${rows.join('\n')}\n`;
      setViewer3D({ atoms: atoms3D, xyzText, totalCharge });
    } catch (error) { setNotice(error instanceof Error ? error.message : 'No se pudo generar el conformero 3D.'); }
  };
  const exportPdf = () => {
    try {
      const pdfBytes = generateVectorPdf(drawing, documentStyle, cpkMode);
      download(`${activeTab.name.toLowerCase().replace(/\s+/g, '_')}.pdf`, pdfBytes, 'application/pdf');
      setNotice('PDF vectorial exportado');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'No se pudo exportar PDF.'); }
  };
  const exportCdxmlFile = () => {
    try {
      download(`${activeTab.name.toLowerCase().replace(/\s+/g, '_')}.cdxml`, exportCdxml(drawing), 'chemical/x-cdxml');
      setNotice('Archivo CDXML exportado');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'No se pudo exportar CDXML.'); }
  };
  const makeExportSvg = () => {
    const source = svgRef.current;
    if (!source) throw new Error('El lienzo no está disponible para exportar.');
    const xs = [...drawing.atoms.map((a) => a.x), ...drawing.notes.map((n) => n.x - 45), ...drawing.notes.map((n) => n.x + 45)];
    const ys = [...drawing.atoms.map((a) => a.y), ...drawing.notes.map((n) => n.y - 24), ...drawing.notes.map((n) => n.y + 24)];
    const pad = 28;
    const minX = xs.length ? Math.min(...xs) - pad : 0;
    const maxX = xs.length ? Math.max(...xs) + pad : 300;
    const minY = ys.length ? Math.min(...ys) - pad : 0;
    const maxY = ys.length ? Math.max(...ys) + pad : 200;
    const width = Math.max(60, Math.ceil(maxX - minX));
    const height = Math.max(60, Math.ceil(maxY - minY));
    const clone = source.cloneNode(true) as SVGSVGElement;
    clone.removeAttribute('class');
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', String(width));
    clone.setAttribute('height', String(height));
    clone.setAttribute('viewBox', `${minX.toFixed(1)} ${minY.toFixed(1)} ${width} ${height}`);
    clone.style.width = `${width}px`;
    clone.style.height = `${height}px`;

    const styleProperties = [
      'color', 'fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray',
      'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'font-family', 'font-size',
      'font-weight', 'text-anchor', 'dominant-baseline', 'visibility', 'display', 'paint-order',
      'shape-rendering',
    ];
    const sourceElements = Array.from(source.querySelectorAll('*'));
    const cloneElements = Array.from(clone.querySelectorAll('*'));
    sourceElements.forEach((el, index) => {
      const computed = window.getComputedStyle(el);
      styleProperties.forEach((property) => {
        const value = computed.getPropertyValue(property);
        if (value) (cloneElements[index] as SVGElement).style.setProperty(property, value);
      });
    });

    // Reset pan/zoom group transform so export uses exact molecule coordinates
    const mainGroup = clone.querySelector('g[transform]');
    if (mainGroup) mainGroup.removeAttribute('transform');

    clone.querySelectorAll('.atom-hit, .atom-focus, .ring-ghost, .bond-preview, .chain-preview').forEach((el) => el.remove());
    clone.querySelectorAll('foreignObject').forEach((el) => el.remove());
    clone.querySelectorAll('defs, rect').forEach((el) => {
      if (el.tagName === 'defs' || el.getAttribute('fill')?.includes('dots') || el.getAttribute('width') === '100%') el.remove();
    });
    if (!documentStyle.transparent) {
      const background = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      background.setAttribute('x', minX.toFixed(1));
      background.setAttribute('y', minY.toFixed(1));
      background.setAttribute('width', String(width));
      background.setAttribute('height', String(height));
      background.setAttribute('fill', documentStyle.darkCanvas ? '#20222c' : '#ffffff');
      clone.insertBefore(background, clone.firstChild);
    }
    return { svg: clone, width, height };
  };
  const rasterizeCanvas = async () => {
    const { svg, width, height } = makeExportSvg();
    const imageUrl = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml;charset=utf-8' }));
    try {
      const image = new Image();
      image.src = imageUrl;
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error('No se pudo rasterizar el lienzo SVG.'));
      });
      const scale = documentStyle.pngResolution === 1 ? 1 : documentStyle.pngResolution === 600 ? 4 : 2;
      const canvas = document.createElement('canvas');
      canvas.width = width * scale;
      canvas.height = height * scale;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('No se pudo crear el lienzo PNG.');
      if (!documentStyle.transparent) {
        context.fillStyle = documentStyle.darkCanvas ? '#20222c' : '#ffffff';
        context.fillRect(0, 0, canvas.width, canvas.height);
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return canvas;
    } finally {
      URL.revokeObjectURL(imageUrl);
    }
  };
  const canvasToPngBlob = (canvas: HTMLCanvasElement) => new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('No se pudo crear el archivo PNG.')), 'image/png');
  });
  const exportSvg = () => {
    try {
      const { svg } = makeExportSvg();
      download('molecula.svg', new XMLSerializer().serializeToString(svg), 'image/svg+xml');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'No se pudo exportar SVG.');
    }
  };
  const exportPng = async () => {
    try {
      const canvas = await rasterizeCanvas();
      download('molecula.png', await canvasToPngBlob(canvas), 'image/png');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'No se pudo exportar PNG.');
    }
  };
  const copySvgToClipboard = async () => {
    try {
      const { svg } = makeExportSvg();
      await navigator.clipboard.writeText(new XMLSerializer().serializeToString(svg));
      setNotice('SVG copiado al portapapeles');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'No se pudo copiar el SVG.'); }
  };
  const copyPngToClipboard = async () => {
    try {
      const canvas = await rasterizeCanvas();
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': await canvasToPngBlob(canvas) })]);
      setNotice('PNG copiado al portapapeles');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'No se pudo copiar el PNG.'); }
  };
  const newProject = () => {
    setHistory((h) => [...h.slice(-49), drawing]); setFuture([]); setDrawing({ atoms: [], bonds: [], notes: [] }); setSelected([]); setTool('select');
  };
  const saveProject = () => download('proyecto-molecula.json', JSON.stringify({ version: 1, drawing, documentStyle }, null, 2), 'application/json');
  const openProject = async (file?: File) => {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text()) as { drawing?: Drawing; documentStyle?: DocumentStyle };
      if (!data.drawing || !Array.isArray(data.drawing.atoms) || !Array.isArray(data.drawing.bonds)) throw new Error('Formato no reconocido');
      setHistory((h) => [...h.slice(-49), drawing]); setFuture([]); setDrawing({ atoms: data.drawing.atoms, bonds: data.drawing.bonds, notes: data.drawing.notes ?? [] });
      if (data.documentStyle) { setDocumentStyle(data.documentStyle); setCpkMode(data.documentStyle.cpk); }
      setSelected([]); setNotice('Proyecto abierto correctamente');
    } catch (error) { setNotice(error instanceof Error ? `No se pudo abrir: ${error.message}` : 'No se pudo abrir el proyecto'); }
  };
  const openMolFile = async (file?: File) => {
    if (!file) return;
    try {
      const name = file.name.toLowerCase();
      const text = await file.text();
      if (name.endsWith('.json')) { await openProject(file); setDialog(null); return; }
      let imported: Drawing;
      if (name.endsWith('.cdxml')) {
        imported = kekulizeAromatic(parseCdxml(text));
      } else if (name.endsWith('.xyz')) {
        const mol = OCL.Molecule.fromMolfile(parseXyzToMolfile(text));
        readCall(mol, 'inventCoordinates', [{ keepHydrogens: false, seed: 1 }]);
        imported = kekulizeAromatic(drawingFromMolecule(mol));
      } else if (name.endsWith('.cif')) {
        const mol = OCL.Molecule.fromMolfile(parseCifToMolfile(text));
        readCall(mol, 'inventCoordinates', [{ keepHydrogens: false, seed: 1 }]);
        imported = kekulizeAromatic(drawingFromMolecule(mol));
      } else {
        imported = kekulizeAromatic(drawingFromMolecule(OCL.Molecule.fromMolfile(text)));
      }
      setHistory((h) => [...h.slice(-49), drawing]); setFuture([]); setDrawing(imported); setSelected([]); setDialog(null);
      setNotice(`Importados ${imported.atoms.length} átomos desde ${file.name}`);
    } catch (error) { setNotice(error instanceof Error ? `No se pudo importar: ${error.message}` : 'No se pudo leer el archivo.'); }
  };
  const handleDropFile = (event: ReactDragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDraggingFile(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void openMolFile(file);
  };
  const expandSelectedGroup = () => {
    if (!selectedExpandableAtom) return;
    const { atom, group } = selectedExpandableAtom;
    try {
      const mol = OCL.Molecule.fromSmiles(group.smiles);
      readCall(mol, 'inventCoordinates', [{ keepHydrogens: false, seed: 1 }]);
      const sub = kekulizeAromatic(drawingFromMolecule(mol));
      if (!sub.atoms.length) return;
      const root = sub.atoms[0];
      const dx = atom.x - root.x, dy = atom.y - root.y;
      const shifted = sub.atoms.map((a) => ({ ...a, x: a.x + dx, y: a.y + dy }));
      const rootId = shifted[0].id;
      const rewiredBonds = drawing.bonds.map((b) => ({
        ...b,
        a: b.a === atom.id ? rootId : b.a,
        b: b.b === atom.id ? rootId : b.b,
      }));
      commit({
        ...drawing,
        atoms: [...drawing.atoms.filter((a) => a.id !== atom.id), ...shifted],
        bonds: [...rewiredBonds, ...sub.bonds],
      });
      setSelected([rootId]);
      setNotice(`Grupo ${group.label} expandido`);
    } catch { setNotice('No se pudo expandir el grupo'); }
  };
  const insertAnalysisBox = () => {
    if (!drawing.atoms.length) return;
    const maxY = Math.max(...drawing.atoms.map((a) => a.y));
    const cx = drawing.atoms.reduce((s, a) => s + a.x, 0) / drawing.atoms.length;
    const summary = `${activeFormula} · Masa exacta: ${activeExactMass.toFixed(4)} · MW: ${activeMolecularWeight.toFixed(2)} · ${elementalAnalysis.text}`;
    commit({ ...drawing, notes: [...drawing.notes, { id: id(), x: cx - 120, y: maxY + 46, kind: 'text', text: summary }] });
    setNotice('Análisis elemental insertado en el lienzo');
  };
  const addTab = () => {
    const nextNum = tabs.length + 1;
    const nextTab: DocTab = { id: id(), name: `Molécula ${nextNum}`, drawing: { atoms: [], bonds: [], notes: [] } };
    setTabs((prev) => [...prev, nextTab]);
    setActiveTabId(nextTab.id);
    setSelected([]);
  };
  const closeTab = (tabId: string) => {
    if (tabs.length <= 1) return;
    const remaining = tabs.filter((t) => t.id !== tabId);
    setTabs(remaining);
    if (activeTabId === tabId) setActiveTabId(remaining[0].id);
    setSelected([]);
  };
  const addTextNote = () => { if (dialogText.trim()) commit({ ...drawing, notes: [...drawing.notes, { id: id(), ...textPosition, kind: 'text', text: dialogText.trim() }] }); setDialog(null); };
  const addCharge = (delta: number) => { const target = selected[0]; if (!target) return; commit({ ...drawing, atoms: drawing.atoms.map((a) => a.id === target ? { ...a, charge: (a.charge ?? 0) + delta } : a) }); };
  const handleKey = useCallback((event: KeyboardEvent) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); event.shiftKey ? redo() : undo(); return; }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') { event.preventDefault(); redo(); return; }
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'k') { event.preventDefault(); clean(); return; }
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'c') { event.preventDefault(); void copyPngToClipboard(); return; }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'v') {
      event.preventDefault();
      navigator.clipboard.readText().then((text) => {
        const value = text.trim(); if (!value) return;
        try {
          const imported = value.includes('V2000') || value.includes('M  END') ? drawingFromMolecule(OCL.Molecule.fromMolfile(value)) : drawingFromMolecule(OCL.Molecule.fromSmiles(value));
          commit(kekulizeAromatic(imported)); setSelected([]); setNotice('Contenido pegado como estructura química');
        } catch { setNotice('El portapapeles no contiene un SMILES o MOL válido'); }
      }).catch(() => setNotice('No se pudo leer el portapapeles'));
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
    if (event.key === 'Escape') { setSelected([]); setTool('select'); setRingMenuOpen(false); setInlineLabel(null); return; }
    if (event.key === 'Enter' && hovered) {
      const atom = atomMap.get(hovered);
      if (atom) { setInlineLabel({ atomId: atom.id, value: atom.element === 'C' ? '' : atom.element }); return; }
    }
    const key = event.key.toLowerCase(); const atom = hovered ? atomMap.get(hovered) : undefined;
    const shortcutElement: Record<string, string> = { c: 'C', h: 'H', n: 'N', o: 'O', f: 'F', s: 'S', p: 'P', b: 'B', i: 'I', l: 'Cl', r: 'Br' };
    const chosenElement = shortcutElement[key];
    if (hovered && ['1', '2', '3'].includes(event.key)) {
      const kind = event.key === '1' ? 'single' : event.key === '2' ? 'double' : 'triple';
      setDrawing((d) => ({ ...d, bonds: d.bonds.map((b) => b.id === hovered ? { ...b, kind } : b) }));
    }
    if (atom && chosenElement) commit({ ...drawing, atoms: drawing.atoms.map((a) => a.id === atom.id ? { ...a, element: chosenElement } : a) });
    if (chosenElement) { setElement(chosenElement); setTool('atom'); }
  }, [atomMap, commit, drawing, hovered, redo, removeSelection, undo]);
  useEffect(() => { window.addEventListener('keydown', handleKey); return () => window.removeEventListener('keydown', handleKey); }, [handleKey]);
  useEffect(() => { if (!notice) return; const timer = window.setTimeout(() => setNotice(''), 3500); return () => window.clearTimeout(timer); }, [notice]);


  const renderBond = (bond: Bond) => {
    const a = atomMap.get(bond.a), b = atomMap.get(bond.b); if (!a || !b) return null;
    const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy) || 1;
    const gapOffset = Math.max(2.5, length * documentStyle.doubleGap * 0.004);
    const ox = -dy / length * gapOffset, oy = dx / length * gapOffset;
    const active = hovered === bond.id || selected.includes(a.id) && selected.includes(b.id);
    const color = cpkMode ? (active ? '#576ee9' : documentStyle.darkCanvas ? '#e8edf5' : '#273142') : (active ? '#576ee9' : documentStyle.darkCanvas ? '#e8edf5' : '#000000');
    const labelPad = (atom: Atom) => {
      if (atom.element === 'C' && !atom.charge && !atom.radical && !atom.lonePair) return 0;
      return Math.max(10, Math.min(24, atom.element.length * 7 + 4));
    };
    const tux = dx / length, tuy = dy / length;
    const ax = a.x + tux * labelPad(a), ay = a.y + tuy * labelPad(a);
    const bx = b.x - tux * labelPad(b), by = b.y - tuy * labelPad(b);
    const clickBond = (event: ReactMouseEvent<SVGGElement>) => {
      event.stopPropagation();
      if (tool === 'erase') { commit({ ...drawing, bonds: drawing.bonds.filter((b) => b.id !== bond.id) }); return; }
      if (tool === 'bond' || tool === 'double' || tool === 'triple') {
        const next = tool === 'triple' ? 'triple' : tool === 'double' ? 'double' : bond.kind === 'single' ? 'double' : bond.kind === 'double' ? 'triple' : 'single';
        commit({ ...drawing, bonds: drawing.bonds.map((b) => b.id === bond.id ? { ...b, kind: next } : b) }); setSelected([bond.id]); return;
      }
      if (['wedge', 'hash', 'wavy', 'aromatic'].includes(tool)) {
        const kind = bond.kind === tool && (tool === 'wedge' || tool === 'hash') ? (tool === 'wedge' ? 'hash' : 'wedge') : tool;
        commit({ ...drawing, bonds: drawing.bonds.map((b) => b.id === bond.id ? { ...b, kind } : b) }); setSelected([bond.id]); return;
      }
      setSelected([bond.id]);
    };
    if (bond.kind === 'wedge' || bond.kind === 'hash') return <g key={bond.id} onClick={clickBond} onMouseEnter={() => setHovered(bond.id)} onMouseLeave={() => setHovered(null)}><path d={`M${a.x} ${a.y} L${b.x + ox * 2} ${b.y + oy * 2} L${b.x - ox * 2} ${b.y - oy * 2} Z`} fill={bond.kind === 'wedge' ? color : 'none'} stroke={color} strokeWidth="1" strokeDasharray={bond.kind === 'hash' ? '2 2' : undefined}/></g>;
    const ringNeighbors = (atomId: string) => drawing.bonds.filter((item) => item.a === atomId || item.b === atomId).map((item) => item.a === atomId ? item.b : item.a);
    const findRingCentroid = () => {
      const aId = bond.a, bId = bond.b;
      const visited = new Set<string>([aId]);
      const queue: Array<{ node: string; path: string[] }> = [{ node: aId, path: [aId] }];
      while (queue.length) {
        const current = queue.shift()!;
        if (current.node === bId && current.path.length > 2) {
          const ringAtoms = drawing.atoms.filter((atom) => current.path.includes(atom.id));
          if (ringAtoms.length >= 3) return ringAtoms.reduce((c, atom) => ({ x: c.x + atom.x / ringAtoms.length, y: c.y + atom.y / ringAtoms.length }), { x: 0, y: 0 });
        }
        for (const neighbor of ringNeighbors(current.node)) {
          if (neighbor === aId && current.path.length > 2) continue;
          if (!current.path.includes(neighbor)) queue.push({ node: neighbor, path: [...current.path, neighbor] });
        }
      }
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    };
    const ringCenter = findRingCentroid();
    const midpoint = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const towardRing = ringCenter.x !== midpoint.x || ringCenter.y !== midpoint.y;
    const n1x = -dy / length, n1y = dx / length;
    const inwardDot = (ringCenter.x - midpoint.x) * n1x + (ringCenter.y - midpoint.y) * n1y;
    const nx = towardRing && inwardDot >= 0 ? n1x : towardRing ? -n1x : n1x;
    const ny = towardRing && inwardDot >= 0 ? n1y : towardRing ? -n1y : n1y;
    const ux = dx / length, uy = dy / length;
    const inset = length * 0.15;
    const p1 = { x: ax + nx * 3.5 + ux * inset, y: ay + ny * 3.5 + uy * inset };
    const p2 = { x: bx + nx * 3.5 - ux * inset, y: by + ny * 3.5 - uy * inset };
    return (
      <g key={bond.id} onClick={clickBond} onMouseEnter={() => setHovered(bond.id)} onMouseLeave={() => setHovered(null)} stroke={color} strokeWidth={active ? documentStyle.bondWidth + 0.6 : documentStyle.bondWidth} strokeLinecap="round">
        <line x1={ax} y1={ay} x2={bx} y2={by}/>
        {bond.kind === 'double' && <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y}/>} 
        {bond.kind === 'triple' && <><line x1={a.x + ox} y1={a.y + oy} x2={b.x + ox} y2={b.y + oy}/><line x1={a.x - ox} y1={a.y - oy} x2={b.x - ox} y2={b.y - oy}/></>}
        {bond.kind === 'aromatic' && <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} strokeDasharray="2 3"/>}
        {bond.kind === 'wavy' && <path d={`M${a.x} ${a.y} Q${a.x + dx * .25 + ox * 2} ${a.y + dy * .25 + oy * 2} ${a.x + dx * .5} ${a.y + dy * .5} T${b.x} ${b.y}`} fill="none"/>}
      </g>
    );
  };
  const templates = ringTemplates;
  const ringPreviewGeometry = tool === 'ring' && ringCursor ? makeRingGeometry(ringTemplate, ringCursor) : null;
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

  return <main className={`${dark ? 'app dark' : 'app'} ${documentStyle.darkCanvas ? 'dark-document-style' : ''}`}>
    <header className="topbar">
      <div className="brand"><div className="brand-mark"><svg viewBox="0 0 36 36"><path d="m18 4 11 6.5v13L18 30l-11-6.5v-13z" fill="none" stroke="currentColor" strokeWidth="2"/><path d="m7 10.5 11 6.7 11-6.7M18 17v13" fill="none" stroke="currentColor" strokeWidth="1.6"/><circle cx="18" cy="17" r="3" fill="currentColor"/></svg></div><div><strong>molécula</strong><small>ESTUDIO DE ESTRUCTURAS</small></div></div>
      <div className="doc-title"><span className="live-dot"/> <span>Sin título</span><span className="saved">Guardado localmente</span></div>
      <div className="top-actions"><button className="top-command" onClick={newProject}>Nuevo</button><label className="top-command file-command">Abrir<input type="file" accept=".json,.mol,.sdf,.cdxml,.xyz,.cif" onChange={(e) => openMolFile(e.target.files?.[0])}/></label><button className="top-command" onClick={() => { setDialogText(''); setDialog('smiles'); }}>Importar</button><button className="top-command" onClick={() => { setDialogText(''); setDialog('name'); }}>Desde nombre</button><button className="top-command" onClick={clean}>Limpiar 2D</button><div className="export-wrap"><button className="top-command export-trigger" onClick={() => setExportMenuOpen((open) => !open)}>Exportar <span>⌄</span></button>{exportMenuOpen && <div className="export-menu"><button onClick={() => { exportSvg(); setExportMenuOpen(false); }}>SVG (vectorial)</button><button onClick={() => { exportPdf(); setExportMenuOpen(false); }}>PDF (vectorial)</button><button onClick={() => { exportPng(); setExportMenuOpen(false); }}>PNG ({documentStyle.pngResolution} DPI)</button><button onClick={() => { exportCdxmlFile(); setExportMenuOpen(false); }}>CDXML (ChemDraw)</button><button onClick={() => { exportMol(); setExportMenuOpen(false); }}>MOL / SDF</button><button onClick={() => { exportXyz(); setExportMenuOpen(false); }}>Vista 3D / XYZ / .com</button><button onClick={() => { copyPngToClipboard(); setExportMenuOpen(false); }}>Copiar PNG (Ctrl+⇧+C)</button><button onClick={() => { copySvgToClipboard(); setExportMenuOpen(false); }}>Copiar SVG</button></div>}</div><span className="separator"/><button className="icon-btn" title="Deshacer (Ctrl+Z)" onClick={undo}><Icon name="undo"/></button><button className="icon-btn" title="Rehacer (Ctrl+Y)" onClick={redo}><Icon name="redo"/></button><button className="outline-btn" onClick={saveProject}><Icon name="save"/> Guardar JSON</button><button className="icon-btn" title="Tema claro / oscuro" onClick={() => setDark(!dark)}><Icon name="moon"/></button></div>
    </header>
    <div className="workspace">
      <aside className="leftbar">
        <div className="tool-scroll"><div className="tool-group"><div className="group-title">SELECCIÓN</div><div className="tool-grid"><button className={`tool-button ${tool === 'select' ? 'active' : ''}`} title="Seleccionar" onClick={() => setTool('select')}><Icon name="cursor"/></button><button className={`tool-button ${tool === 'erase' ? 'active' : ''}`} title="Borrar" onClick={() => setTool('erase')}><Icon name="eraser"/></button></div></div>
          <div className="tool-group"><div className="group-title">ENLACES</div><div className="tool-grid">{toolGroups[1].tools.map((t) => <button key={t.id} title={t.label} className={`tool-button ${tool === t.id ? 'active' : ''}`} onClick={() => setTool(t.id)}><Icon name={t.icon}/></button>)}</div></div>
          <div className="tool-group ring-group"><div className="group-title">ANILLOS</div><div className="ring-grid"><button className={`ring-tool ${tool === 'ring' && ringTemplate.name === 'Benceno' ? 'active' : ''}`} title="Benceno y plantillas (clic para desplegar)" onClick={() => { setRingTemplate(ringTemplates[0]); setTool('ring'); setRingMenuOpen((open) => !open); }}><Icon name="ring"/><span>⌄</span></button><button className={`ring-tool ${tool === 'ring' && ringTemplate.name === 'Ciclohexano' ? 'active' : ''}`} title="Ciclohexano (saturado)" onClick={() => { setRingTemplate(ringTemplates[1]); setTool('ring'); setRingMenuOpen(false); }}><svg viewBox="0 0 30 30">{polygon(15, 15, 6, 11).map((p, i, arr) => <line key={i} x1={p.x} y1={p.y} x2={arr[(i + 1) % arr.length].x} y2={arr[(i + 1) % arr.length].y} stroke="currentColor" strokeWidth="1.5"/>)}</svg><span>6</span></button>{[5, 4, 3].map((n) => <button className={`ring-tool ${tool === 'ring' && ringTemplate.n === n && !ringTemplate.aromatic && !ringTemplate.fused ? 'active' : ''}`} key={n} title={`Cicloalcano de ${n} miembros`} onClick={() => { setRingTemplate({ name: `Ciclo ${n}`, n, el: 'cyclo', aromatic: false }); setTool('ring'); setRingMenuOpen(false); }}><svg viewBox="0 0 30 30">{polygon(15, 15, n, 11).map((p, i, arr) => <line key={i} x1={p.x} y1={p.y} x2={arr[(i + 1) % arr.length].x} y2={arr[(i + 1) % arr.length].y} stroke="currentColor" strokeWidth="1.5"/>)}</svg><span>{n}</span></button>)}</div>{ringMenuOpen && <div className="ring-popover">{templates.map((item) => <button className={tool === 'ring' && ringTemplate.name === item.name ? 'active' : ''} key={item.name} onClick={() => { setRingTemplate(item); setTool('ring'); setRingMenuOpen(false); }}>{item.name}</button>)}</div>}</div>
          <div className="tool-group"><div className="group-title">HERRAMIENTAS</div><div className="tool-grid"><button className={`tool-button ${tool === 'chain' ? 'active' : ''}`} title="Cadena acíclica" onClick={() => setTool('chain')}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M3 17 8 7l5 10 8-10"/><circle cx="3" cy="17" r="1"/><circle cx="8" cy="7" r="1"/><circle cx="13" cy="17" r="1"/><circle cx="21" cy="7" r="1"/></svg></button><button className={`tool-button ${tool === 'text' ? 'active' : ''}`} title="Texto químico" onClick={() => { setTextPosition({ x: 460, y: 330 }); setDialog('text'); setTool('text'); }}>T₂</button><button className={`tool-button ${tool === 'polymer' ? 'active' : ''}`} title="Corchete de polímero" onClick={() => setTool('polymer')}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M8 4H5v16h3m8-16h3v16h-3"/><text x="12" y="15" textAnchor="middle" fontSize="9" fill="currentColor" stroke="none">n</text></svg></button></div></div>
          <div className="tool-group"><div className="group-title">ÁTOMOS</div><div className="element-grid">{elements.map((e) => <button key={e} className={`element-button ${element === e ? 'chosen' : ''}`} onClick={() => { setElement(e); setTool('atom'); }} title={`Átomo ${e}`}>{e}</button>)}</div><div className="custom-labels">{customLabels.map((s) => <button key={s} onClick={() => { setElement(s); setTool('atom'); }}>{s}</button>)}</div><button className="text-tool" onClick={() => { setTextPosition({ x: 460, y: 330 }); setDialog('text'); }}><Icon name="text"/> Etiqueta personalizada</button></div>
          <div className="tool-group"><div className="group-title">REACCIÓN</div><div className="tool-grid">{(['arrow', 'curved', 'fishhook', 'equilibrium', 'retro', 'plus', 'bracket', 'polymer'] as Tool[]).map((t) => <button key={t} title={({ arrow: 'Flecha', equilibrium: 'Equilibrio', retro: 'Retrosíntesis', plus: 'Signo más', bracket: 'Corchetes', atom: 'Átomo', bond: 'Enlace sencillo', double: 'Enlace doble', triple: 'Enlace triple', wedge: 'Cuña sólida', hash: 'Cuña discontinua', wavy: 'Ondulado', aromatic: 'Aromático', ring: 'Anillo', select: 'Seleccionar', erase: 'Borrar', text: 'Texto' } as Record<Tool, string>)[t]} className={`tool-button ${tool === t ? 'active' : ''}`} onClick={() => setTool(t)}><Icon name={t}/></button>)}</div></div>
        </div><div className="toolbar-foot"><span className="kbd-tip"><kbd>Ctrl</kbd> <kbd>Z</kbd> Deshacer</span><div className="online"><span/> Sin conexión · privado</div></div>
      </aside>
      <section className="center-column">
        <div className="canvas-toolbar"><div className="doc-tabs">{tabs.map((tab) => <button key={tab.id} className={`doc-tab ${tab.id === activeTab.id ? 'active' : ''}`} onClick={() => { setActiveTabId(tab.id); setSelected([]); }}><span>{tab.name}</span>{tabs.length > 1 && <span className="tab-x" onClick={(e) => { e.stopPropagation(); closeTab(tab.id); }}>×</span>}</button>)}<button className="doc-tab-add" title="Nueva pestaña de molécula" onClick={addTab}>+</button></div><div className="canvas-actions"><button className="subtle-btn cpk-toggle" onClick={() => setCpkMode((mode) => !mode)} title="Alternar color CPK / blanco y negro"><span>{cpkMode ? 'Color CPK' : 'B/N ACS 1996'}</span></button><button className="subtle-btn" onClick={clean} title="Limpiar estructura 2D (Ctrl+Shift+K)"><Icon name="clean"/> Limpiar 2D</button><span className="vsep"/><button className="subtle-btn" onClick={rotate}><Icon name="rotate"/> Girar</button><button className="subtle-btn" title="Voltear horizontalmente" onClick={() => rotateSelection(true, false)}><Icon name="flip"/></button><button className="subtle-btn" title="Voltear verticalmente" onClick={() => rotateSelection(false, true)}><Icon name="flip"/></button><button className="subtle-btn" title="Duplicar selección" onClick={() => { const originals = drawing.atoms.filter((a) => selected.includes(a.id)); if (originals.length) { const copies = originals.map((a) => ({ ...a, id: id(), x: a.x + 24, y: a.y + 24 })); const map = new Map(originals.map((a, i) => [a.id, copies[i].id])); const bonds = drawing.bonds.filter((b) => selected.includes(b.a) && selected.includes(b.b)).map((b) => ({ ...b, id: id(), a: map.get(b.a)!, b: map.get(b.b)! })); commit({ ...drawing, atoms: [...drawing.atoms, ...copies], bonds: [...drawing.bonds, ...bonds] }); setSelected(copies.map((a) => a.id)); } }}><span className="duplicate-icon">▢</span></button></div></div>
        <div className="canvas-stage" onDragOver={(e) => { e.preventDefault(); setDraggingFile(true); }} onDragLeave={() => setDraggingFile(false)} onDrop={handleDropFile}>{draggingFile && <div className="drop-overlay">Suelta aquí un archivo .mol, .sdf, .cdxml, .xyz, .cif o .json</div>}<div className="paper-label"><span className="paper-icon">◈</span> Lienzo químico <span className="paper-dot"/><div className="style-selector"><button onClick={() => setStyleMenuOpen((open) => !open)}>{documentStyle.name} <span>⌄</span></button>{styleMenuOpen && <div className="style-menu">{documentPresets.map((preset) => <button key={preset.id} className={documentStyle.id === preset.id ? 'active' : ''} onClick={() => { setDocumentStyle(preset); setCpkMode(preset.cpk); setStyleMenuOpen(false); setStylePanelOpen(true); }}><strong>{preset.name}</strong><small>{preset.bondWidth.toFixed(1)} px · doble {preset.doubleGap}%</small></button>)}</div>}<button className="style-customize" onClick={() => setStylePanelOpen((open) => !open)}>Personalizar estilo</button>{stylePanelOpen && <div className="style-panel"><label>Grosor de enlace <input type="range" min="0.7" max="3.2" step="0.1" value={documentStyle.bondWidth} onChange={(e) => setDocumentStyle({ ...documentStyle, bondWidth: Number(e.target.value) })}/></label><label>Separación doble/triple <input type="range" min="10" max="24" step="1" value={documentStyle.doubleGap} onChange={(e) => setDocumentStyle({ ...documentStyle, doubleGap: Number(e.target.value) })}/></label><label>Tipografía <select value={documentStyle.font} onChange={(e) => setDocumentStyle({ ...documentStyle, font: e.target.value })}><option value="Arial, Helvetica, sans-serif">Arial / Helvetica</option><option value="Inter, Arial, sans-serif">Inter</option><option value="Times New Roman, Georgia, serif">Times / Serif</option></select></label><label>Tamaño de etiqueta <input type="range" min="12" max="24" step="1" value={documentStyle.labelSize} onChange={(e) => setDocumentStyle({ ...documentStyle, labelSize: Number(e.target.value) })}/></label><label><span>Heteroátomos</span><select value={documentStyle.cpk ? 'cpk' : 'bw'} onChange={(e) => { const cpk = e.target.value === 'cpk'; setDocumentStyle({ ...documentStyle, cpk }); setCpkMode(cpk); }}><option value="bw">Blanco y negro</option><option value="cpk">Colores CPK</option></select></label><label className="check-row"><input type="checkbox" checked={documentStyle.showMethyl} onChange={(e) => setDocumentStyle({ ...documentStyle, showMethyl: e.target.checked })}/> Mostrar CH₃ explícitos</label><label className="check-row"><input type="checkbox" checked={documentStyle.transparent} onChange={(e) => setDocumentStyle({ ...documentStyle, transparent: e.target.checked })}/> Fondo transparente al exportar</label><label>Resolución PNG <select value={documentStyle.pngResolution} onChange={(e) => setDocumentStyle({ ...documentStyle, pngResolution: Number(e.target.value) as 1 | 300 | 600 })}><option value="1">1× / pantalla</option><option value="300">300 DPI</option><option value="600">600 DPI</option></select></label></div>}</div></div><svg ref={svgRef} className={`canvas ${tool !== 'select' ? 'drawing' : ''}`} onClick={onCanvasClick} onPointerDown={(e) => { if (e.target === e.currentTarget) handlePointerDown(e); }} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} onPointerLeave={() => setRingCursor(null)} onWheel={(e) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom((z) => Math.max(40, Math.min(200, z + (e.deltaY < 0 ? 10 : -10)))); } else setPan((p) => ({ x: p.x - e.deltaX, y: p.y - e.deltaY })); }} onContextMenu={(e) => e.preventDefault()}>
          <defs><pattern id="dots" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".65" fill="#dfe3e8"/></pattern></defs><rect width="100%" height="100%" fill="url(#dots)"/>
          <g transform={`translate(${pan.x} ${pan.y}) scale(${zoom / 100})`}>{drawing.bonds.map(renderBond)}
            {drawing.notes.map((note) => <g key={note.id} transform={`translate(${note.x} ${note.y})`} className="note-mark" onClick={(e) => { e.stopPropagation(); if (tool === 'erase') commit({ ...drawing, notes: drawing.notes.filter((n) => n.id !== note.id) }); else setSelected([note.id]); }}>
              {note.kind === 'arrow' && <><line x1="-42" y1="0" x2="42" y2="0"/><path d="m34-6 8 6-8 6"/></>}{note.kind === 'equilibrium' && <><path d="M-42-5h82l-7-6m7 6-7 6M42 8h-82l7-6m-7 6 7 6"/></>}{note.kind === 'retro' && <><line x1="42" y1="0" x2="-42" y2="0"/><path d="m-34-6-8 6 8 6"/></>}{note.kind === 'plus' && <><path d="M-9 0h18M0-9V9"/></>}{note.kind === 'bracket' && <><path d="M-12-24h-8v48h8m32-48h8v48h-8"/></>}{note.kind === 'polymer' && <><path d="M-18-28h-9v56h9m36-56h9v56h-9"/><text x="0" y="6" textAnchor="middle" className="polymer-subscript">{note.subscript ?? 'n'}</text></>}{note.kind === 'curved' && <><path d={`M-42 18 Q${note.cx ?? 8} ${note.cy ?? -22} 42 -18`}/><path d="m34-24 8 6-10 4"/></>}{note.kind === 'fishhook' && <><path d={`M-42 18 Q${note.cx ?? 8} ${note.cy ?? -22} 42 -18`}/><path d="m34-24 8 6-10 4"/><circle cx="42" cy="-18" r="1.7" fill="currentColor"/></>}{note.kind === 'text' && <text x="0" y="0">{withChemicalSubscripts(note.text ?? '')}</text>}
            </g>)}
            {drawing.atoms.map((atom) => {
              const invalid = fallbackProperties.invalid.includes(atom.id);
              const terminalMethyl = documentStyle.showMethyl && atom.element === 'C' && drawing.bonds.filter((bond) => bond.a === atom.id || bond.b === atom.id).length === 1;
              const defaultAtomFill = documentStyle.darkCanvas ? '#e8edf5' : (cpkMode ? '#273142' : '#000000');
              return <g key={atom.id} className={`atom ${selected.includes(atom.id) ? 'selected' : ''}`} transform={`translate(${atom.x} ${atom.y})`} onPointerDown={(e) => handlePointerDown(e, atom)} onMouseEnter={() => setHovered(atom.id)} onMouseLeave={() => setHovered(null)}>
              {invalid && <rect x="-11" y="-11" width="22" height="22" rx="4" fill="none" stroke="#dc5a5a" strokeWidth="1.3"/>}
              <circle className="atom-hit" r="13" fill="transparent"/><circle className="atom-focus" r="14" fill="none" stroke={selected.includes(atom.id) ? '#6879e8' : hovered === atom.id ? '#aab4f5' : 'transparent'} strokeWidth="1.5"/>
              {(atom.element !== 'C' || terminalMethyl || atom.charge || atom.radical || atom.lonePair) && <text className="element-label" style={{ fill: defaultAtomFill, fontFamily: documentStyle.font, fontSize: documentStyle.labelSize, fontWeight: documentStyle.id === 'presentation' ? 700 : documentStyle.id === 'dark' ? 700 : 600 }} textAnchor="middle" dominantBaseline="central">{renderColoredChemicalLabel(terminalMethyl ? 'CH3' : atom.element, cpkMode, defaultAtomFill)}</text>}
              {cipEnabled && atom.cip && <text x="12" y="12" className="cip-label">({atom.cip})</text>}
              {atom.charge && <text x="9" y="-9" className="charge-label">{atom.charge > 0 ? '+' : '−'}{Math.abs(atom.charge) > 1 ? Math.abs(atom.charge) : ''}</text>}{atom.radical && <circle cx="9" cy="-7" r="2" fill="#293344"/>}{atom.lonePair && <><circle cx="9" cy="-7" r="1.5" fill="#293344"/><circle cx="13" cy="-7" r="1.5" fill="#293344"/></>}
              {inlineLabel?.atomId === atom.id && <foreignObject x="-48" y="-14" width="96" height="28"><input className="inline-atom-label" value={inlineLabel.value} autoFocus onChange={(e) => setInlineLabel({ atomId: atom.id, value: e.target.value })} onBlur={() => { const value = inlineLabel.value.trim(); if (value) commit({ ...drawing, atoms: drawing.atoms.map((a) => a.id === atom.id ? { ...a, element: value } : a) }); setInlineLabel(null); }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur(); }}/></foreignObject>}
            </g>;
            })}
            {ringPreviewGeometry && <g className="ring-ghost" pointerEvents="none" opacity=".48">{ringPreviewGeometry.bonds.map((bond) => { const a = ringPreviewGeometry.atoms.find((atom) => atom.id === bond.a), b = ringPreviewGeometry.atoms.find((atom) => atom.id === bond.b); return a && b ? <line key={bond.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#5d72e8" strokeWidth="2" strokeDasharray="5 3"/> : null; })}{ringPreviewGeometry.atoms.filter((atom) => atom.element !== 'C').map((atom) => <text key={atom.id} x={atom.x} y={atom.y} textAnchor="middle" dominantBaseline="central" fill="#5368d8" fontSize="14" fontWeight="600">{atom.element === 'NH' ? 'N' : atom.element}</text>)}</g>}
            {bondPreview && <g className="bond-preview"><line x1={bondPreview.x1} y1={bondPreview.y1} x2={bondPreview.x2} y2={bondPreview.y2} stroke="#6678e8" strokeWidth="2.2" strokeLinecap="round"/><circle cx={bondPreview.x2} cy={bondPreview.y2} r="6" fill="#fff" fillOpacity=".9" stroke="#6678e8" strokeWidth="1.5"/></g>}
            {chainStart && chainEnd && <g className="chain-preview"><line x1={chainStart.x} y1={chainStart.y} x2={chainEnd.x} y2={chainEnd.y} stroke="#6d7ae8" strokeWidth="2" strokeDasharray="5 4"/><circle cx={chainStart.x} cy={chainStart.y} r="4" fill="#fff" stroke="#6d7ae8"/><rect x={chainEnd.x - 16} y={chainEnd.y - 30} width="32" height="18" rx="9" fill="#5f70df"/><text x={chainEnd.x} y={chainEnd.y - 17} textAnchor="middle" fontSize="9" fill="#fff">{Math.max(2, Math.round(Math.hypot(chainEnd.x - chainStart.x, chainEnd.y - chainStart.y) / 42))} C</text></g>}
            {marquee && <rect x={Math.min(marquee.x, marquee.ex)} y={Math.min(marquee.y, marquee.ey)} width={Math.abs(marquee.ex - marquee.x)} height={Math.abs(marquee.ey - marquee.y)} fill="#6678e8" fillOpacity=".08" stroke="#6678e8" strokeDasharray="4 3"/>}
          </g>
        </svg><div className="canvas-hint">{tool === 'select' ? 'Arrastra para seleccionar · Ctrl + rueda para zoom' : tool === 'ring' ? 'Selecciona una plantilla y haz clic en el lienzo, un enlace o un átomo' : 'Haz clic en el lienzo para dibujar'}</div><div className="zoom-controls"><button onClick={() => setZoom((z) => Math.max(40, z - 10))}><Icon name="zoomOut" size={16}/></button><span>{zoom}%</span><button onClick={() => setZoom((z) => Math.min(200, z + 10))}><Icon name="zoomIn" size={16}/></button><button className="fit-btn" title="Centrar lienzo" onClick={() => { setPan({ x: 0, y: 0 }); setZoom(100); }}>↗</button></div></div>
        <div className="bottom-strip"><div className="bottom-status"><span className="status-dot"/> Todos los cambios están guardados <span className="status-sep">·</span> {drawing.atoms.length} átomos <span className="status-sep">·</span> {drawing.bonds.length} enlaces</div><div className="bottom-keys"><kbd>V</kbd> Selección <kbd>⌘</kbd><kbd>Z</kbd> Deshacer</div></div>
      </section>
      <aside className={`rightbar ${panelOpen ? '' : 'panel-collapsed'}`}><div className="panel-heading"><div><span className="eyebrow">ANÁLISIS MOLECULAR</span><h2>Propiedades</h2></div><button className="dots-btn" aria-label={panelOpen ? 'Contraer propiedades' : 'Expandir propiedades'} title={panelOpen ? 'Contraer panel' : 'Expandir panel'} onClick={() => setPanelOpen((open) => !open)}>{panelOpen ? '›' : '‹'}</button></div>
        <div className="molecule-card"><div className="molecule-card-top"><div className="molecule-glyph"><svg viewBox="0 0 50 50"><path d="m25 5 17 10v20L25 45 8 35V15z" fill="none" stroke="currentColor" strokeWidth="2"/><path d="m8 15 17 10 17-10M25 25v20" fill="none" stroke="currentColor" strokeWidth="1.5"/><circle cx="25" cy="25" r="4" fill="currentColor"/></svg></div><div><strong>{activeTab.name}</strong><span>Compuesto orgánico</span></div><button className="card-menu" title="Insertar análisis en el lienzo" onClick={insertAnalysisBox}>+T</button></div><div className="formula">{activeFormula}</div><div className="formula-caption">{propertyScope.toUpperCase()} · FÓRMULA MOLECULAR{fallbackProperties.invalid.length > 0 && <span className="valence-warning"> · {fallbackProperties.invalid.length} valencia(s) por revisar</span>}</div></div>
        <div className="stats-grid"><div className="stat-card"><span>Masa exacta</span><strong>{activeExactMass.toFixed(4)} <small>Da</small></strong></div><div className="stat-card"><span>Peso molecular</span><strong>{activeMolecularWeight.toFixed(2)} <small>g/mol</small></strong></div></div>
        <div className="identifier"><div className="field-label">SMILES CANÓNICO <span className="copy" onClick={() => { if (activeCanonicalSmiles) { navigator.clipboard?.writeText(activeCanonicalSmiles); setNotice('SMILES copiado'); } }}>Copiar</span></div><div className="code-box">{activeCanonicalSmiles || 'No disponible para esta estructura'}</div></div>
        <div className="identifier"><div className="field-label">ANÁLISIS ELEMENTAL <span className="copy" onClick={insertAnalysisBox}>Insertar en lienzo</span></div><div className="code-box">{elementalAnalysis.text}</div></div>
        {(physChem.cLogP !== undefined || physChem.tpsa !== undefined) && <div className="physchem-grid"><div className="physchem-pill"><span>cLogP</span><strong>{physChem.cLogP?.toFixed(2) ?? '—'}</strong></div><div className="physchem-pill"><span>TPSA (Å²)</span><strong>{physChem.tpsa?.toFixed(1) ?? '—'}</strong></div><div className="physchem-pill"><span>HBD / HBA</span><strong>{physChem.hbd ?? 0} / {physChem.hba ?? 0}</strong></div></div>}
        <div className="panel-divider"/><div className="panel-actions"><button className="clean-button" onClick={clean}><Icon name="clean"/> Limpiar estructura 2D <span>✦</span></button><button className="import-button" onClick={() => { setDialogText(''); setDialog('smiles'); }}><Icon name="import"/> Importar SMILES / MOL / XYZ / CIF</button><button className="import-button" onClick={() => void copyPngToClipboard()}><Icon name="download"/> Copiar PNG {documentStyle.pngResolution} DPI {documentStyle.transparent ? '(sin fondo)' : ''}</button></div>
        <div className="export-section"><div className="field-label">EXPORTAR COMO</div><div className="export-grid"><button onClick={exportSvg}>SVG</button><button onClick={exportPdf}>PDF</button><button onClick={exportPng}>PNG</button><button onClick={exportCdxmlFile}>CDXML</button><button onClick={() => exportMol()}>MOL</button><button onClick={() => exportMol(true)}>SDF</button><button onClick={exportSmiles}>SMILES</button><button onClick={exportXyz} title="Abrir visor 3D interactivo y exportar .xyz / Gaussian .com">3D / XYZ</button><button onClick={() => void copySvgToClipboard()}>Copiar SVG</button></div></div>
        <div className="panel-divider"/><div className="selected-tools"><div className="field-label">EDICIÓN RÁPIDA</div><div className="quick-buttons"><button onClick={() => addCharge(1)} title="Añadir carga positiva">+ Carga</button><button onClick={() => addCharge(-1)} title="Añadir carga negativa">− Carga</button><button onClick={() => { const atom = selected[0]; if (atom) commit({ ...drawing, atoms: drawing.atoms.map((a) => a.id === atom ? { ...a, radical: !a.radical } : a) }); }}>Radical</button><button onClick={() => { const atom = selected[0]; if (atom) commit({ ...drawing, atoms: drawing.atoms.map((a) => a.id === atom ? { ...a, lonePair: !a.lonePair } : a) }); }}>Par libre</button><button className={cipEnabled ? 'chosen' : ''} onClick={() => { const next = !cipEnabled; setCipEnabled(next); if (next && engineMolecule) setDrawing((d) => ({ ...d, atoms: applyCipLabels(engineMolecule, d.atoms) })); else if (!next) setDrawing((d) => ({ ...d, atoms: d.atoms.map((a) => ({ ...a, cip: undefined })) })); }}>CIP R/S</button></div>{selectedExpandableAtom && <button className="expand-btn" onClick={expandSelectedGroup}>Expandir grupo {selectedExpandableAtom.group.label}</button>}<button className="delete-selected" onClick={removeSelection} disabled={!selected.length}>Eliminar selección</button></div>
        <div className="engine-note"><span className="engine-dot"/> Motor OpenChemLib <span className="engine-version">·</span> Local y privado</div>
      </aside>
    </div>
    {notice && <div className="toast"><span>✓</span> {notice}</div>}
    {dialog && <div className="modal-backdrop" onClick={() => setDialog(null)}><div className="dialog" onClick={(e) => e.stopPropagation()}><div className="dialog-head"><div><span className="eyebrow">{dialog === 'name' ? 'PUBCHEM' : dialog === 'smiles' ? 'IMPORTAR ESTRUCTURA' : 'ANOTACIÓN'}</span><h2>{dialog === 'name' ? 'Estructura desde nombre' : dialog === 'smiles' ? 'Añadir una molécula' : 'Añadir texto'}</h2></div><button onClick={() => setDialog(null)}>×</button></div>{dialog === 'name' ? <><label className="dialog-label">Nombre químico, IUPAC, español o común</label><input className="text-input" value={dialogText} onChange={(e) => setDialogText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void importFromName(); }} placeholder="Ej. nifedipina, caffeine, aspirin, DMF, 2-methylphenol" autoFocus/></> : dialog === 'smiles' ? <><label className="dialog-label">Pega una cadena SMILES o elige un archivo (.mol, .sdf, .cdxml, .xyz, .cif)</label><textarea rows={4} value={dialogText} onChange={(e) => setDialogText(e.target.value)} placeholder="Ej. c1ccccc1" autoFocus/><label className="file-drop"><Icon name="import"/> Seleccionar archivo MOL / SDF / CDXML / XYZ / CIF<input type="file" accept=".mol,.sdf,.cdxml,.xyz,.cif,.json" onChange={(e) => openMolFile(e.target.files?.[0])}/></label></> : <><label className="dialog-label">Texto que aparecerá en el lienzo</label><input className="text-input" value={dialogText} onChange={(e) => setDialogText(e.target.value)} placeholder="p. ej. disolvente, temperatura…" autoFocus/></>}<div className="dialog-actions"><button className="outline-btn" onClick={() => setDialog(null)}>Cancelar</button><button className="primary-btn" onClick={dialog === 'name' ? importFromName : dialog === 'smiles' ? parseSmiles : addTextNote}>{dialog === 'name' ? 'Buscar en PubChem' : dialog === 'smiles' ? 'Importar estructura' : 'Añadir texto'}</button></div></div></div>}
    {viewer3D && <Viewer3DModal atoms={viewer3D.atoms} totalCharge={viewer3D.totalCharge} title={activeTab.name} onClose={() => setViewer3D(null)} onDownloadXyz={() => { download(`${activeTab.name.toLowerCase().replace(/\s+/g, '_')}.xyz`, viewer3D.xyzText, 'chemical/x-xyz'); setNotice('Archivo .xyz descargado'); }} onDownloadGaussian={(comText) => { download(`${activeTab.name.toLowerCase().replace(/\s+/g, '_')}.com`, comText, 'text/plain'); setNotice('Archivo Gaussian .com descargado'); }} />}
  </main>;
}
