import * as OCL from 'openchemlib';
import type { Atom, Bond, Drawing } from '../types';
import { ATOMIC_NUMBERS, STANDARD_ATOMIC_WEIGHT } from './elements';
import { GROUP_DEFINITIONS, normalizeGroupKey } from './templates';
import { formulaWithSubscripts } from '../renderer/labelRenderer';

export const valence: Record<string, number> = { C: 4, N: 3, O: 2, F: 1, Cl: 1, Br: 1, I: 1, S: 2, P: 3, B: 3, Si: 4, H: 1 };

export const id = () => `n${Math.random().toString(36).slice(2, 9)}`;

export function polygon(cx: number, cy: number, count: number, r: number, offset = -Math.PI / 2) {
  return Array.from({ length: count }, (_, i) => ({ x: cx + Math.cos(offset + i * Math.PI * 2 / count) * r, y: cy + Math.sin(offset + i * Math.PI * 2 / count) * r }));
}

export function calcFormula(atoms: Atom[], bonds: Bond[]) {
  const counts: Record<string, number> = {};
  atoms.forEach((atom) => {
    if (atom.element in ATOMIC_NUMBERS) {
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
  const bondOrderByAtom = new Map<string, number>();
  bonds.forEach((b) => {
    const bo =
      b.kind === 'hbond' || b.kind === 'dative_dashed' ? 0
      : b.kind === 'partial_0_5' ? 0.5
      : b.kind === 'partial_1_5' || b.kind === 'aromatic' ? 1.5
      : b.kind === 'double' || b.kind === 'crossed_double' ? 2
      : b.kind === 'partial_2_5' ? 2.5
      : b.kind === 'triple' ? 3
      : b.kind === 'quadruple' ? 4
      : 1;
    bondOrderByAtom.set(b.a, (bondOrderByAtom.get(b.a) ?? 0) + bo);
    bondOrderByAtom.set(b.b, (bondOrderByAtom.get(b.b) ?? 0) + bo);
  });
  const allowedValence = (el: string, charge: number, used: number): { target: number; max: number } => {
    if (el === 'S') {
      if (charge === 0) {
        const target = used <= 2 ? 2 : used <= 4 ? 4 : 6;
        return { target, max: 6 };
      }
      return { target: Math.max(0, 2 + charge), max: 6 + Math.abs(charge) };
    }
    if (el === 'P') {
      if (charge === 0) {
        const target = used <= 3 ? 3 : 5;
        return { target, max: 5 };
      }
      return { target: Math.max(0, 3 + charge), max: 5 + Math.abs(charge) };
    }
    if (el === 'B') {
      const target = Math.max(0, 3 - charge);
      return { target, max: Math.max(3, 3 + Math.abs(charge)) };
    }
    if (el === 'C' || el === 'Si') {
      const target = Math.max(0, 4 - Math.abs(charge));
      return { target, max: 4 };
    }
    const base = valence[el] ?? 0;
    const target = Math.max(0, base + charge);
    return { target, max: target };
  };
  atoms.forEach((atom) => {
    if (atom.element === 'H' || !(atom.element in valence)) return;
    const bo = bondOrderByAtom.get(atom.id) ?? 0;
    const rad = atom.radical ? 1 : 0;
    const { target } = allowedValence(atom.element, atom.charge ?? 0, bo + rad);
    const h = Math.max(0, target - bo - rad);
    if (Number.isFinite(h)) counts.H = (counts.H ?? 0) + Math.floor(h);
  });
  const order = ['C', 'H', ...Object.keys(counts).filter((e) => e !== 'C' && e !== 'H').sort()];
  const formula = formulaWithSubscripts(order.filter((e) => counts[e]).map((e) => `${e}${counts[e] > 1 ? counts[e] : ''}`).join('') || '—');
  const mass = Object.entries(counts).reduce((sum, [el, n]) => sum + (STANDARD_ATOMIC_WEIGHT[el] ?? 0) * n, 0);
  const invalid = atoms.filter((atom) => {
    if (!(atom.element in valence)) return false;
    const bo = bondOrderByAtom.get(atom.id) ?? 0;
    const rad = atom.radical ? 1 : 0;
    const { max } = allowedValence(atom.element, atom.charge ?? 0, bo + rad);
    return bo + rad > max + 1e-6;
  }).map((atom) => atom.id);
  return { formula, mass, counts, invalid };
}

export function readMember(target: unknown, key: string): unknown {
  if ((typeof target !== 'object' && typeof target !== 'function') || target === null) return undefined;
  return Reflect.get(target, key);
}

export function readCall(target: unknown, name: string, args: unknown[] = []): unknown {
  const method = readMember(target, name);
  return typeof method === 'function' ? Reflect.apply(method, target, args) : undefined;
}

export function isGeneratorConstructor(value: unknown): value is new (...args: unknown[]) => object {
  return typeof value === 'function';
}

export function readText(target: unknown, key: string, method: string): string | undefined {
  const value = readMember(target, key) ?? readCall(target, method);
  return typeof value === 'string' && value.length ? value : undefined;
}

export function readNumber(target: unknown, key: string, method: string): number | undefined {
  const value = readMember(target, key) ?? readCall(target, method);
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export function engineMetrics(molecule: object) {
  const formula = readCall(molecule, 'getMolecularFormula');
  return {
    formula: readText(formula, 'formula', 'getFormula'),
    exactMass: readNumber(formula, 'absoluteWeight', 'getAbsoluteWeight'),
    molecularWeight: readNumber(formula, 'relativeWeight', 'getRelativeWeight'),
  };
}

export function drawingFromMolecule(molecule: object): Drawing {
  readCall(molecule, 'ensureHelperArrays', [7]);
  const count = readCall(molecule, 'getAllAtoms');
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 1) throw new Error('La molécula no contiene átomos.');
  const raw = Array.from({ length: count }, (_, i) => ({
    element: readCall(molecule, 'getAtomLabel', [i]),
    x: readCall(molecule, 'getAtomX', [i]),
    y: readCall(molecule, 'getAtomY', [i]),
    charge: readCall(molecule, 'getAtomCharge', [i]),
    radical: readCall(molecule, 'getAtomRadical', [i]),
  }));
  const hasCoordinates = raw.some((atom) => typeof atom.x === 'number' && typeof atom.y === 'number' && (atom.x !== 0 || atom.y !== 0));
  const generated = polygon(450, 270, count, Math.min(110, Math.max(42, count * 13)));
  const atomScale = 54;
  const usableX = raw.map((atom) => typeof atom.x === 'number' ? atom.x : 0);
  const usableY = raw.map((atom) => typeof atom.y === 'number' ? atom.y : 0);
  const centerX = (Math.min(...usableX) + Math.max(...usableX)) / 2;
  const centerY = (Math.min(...usableY) + Math.max(...usableY)) / 2;
  const atoms: Atom[] = raw.map((atom, i) => ({
    id: id(),
    x: hasCoordinates ? 450 + (usableX[i] - centerX) * atomScale : generated[i].x,
    y: hasCoordinates ? 270 + (usableY[i] - centerY) * atomScale : generated[i].y,
    element: typeof atom.element === 'string' && atom.element ? atom.element : 'C',
    ...(typeof atom.charge === 'number' && atom.charge !== 0 ? { charge: atom.charge } : {}),
    ...(typeof atom.radical === 'number' && atom.radical > 0 ? { radical: true } : {}),
  }));
  const bondCount = readCall(molecule, 'getAllBonds');
  if (typeof bondCount !== 'number' || !Number.isInteger(bondCount) || bondCount < 0) throw new Error('No se pudieron leer los enlaces.');
  const kinds: Record<number, string> = { 1: 'single', 2: 'double', 3: 'triple', 4: 'aromatic' };
  const cUp = readMember(OCL.Molecule, 'cBondTypeUp');
  const cDown = readMember(OCL.Molecule, 'cBondTypeDown');
  const cCross = readMember(OCL.Molecule, 'cBondTypeCross');
  const bonds: Bond[] = Array.from({ length: bondCount }, (_, i) => {
    const a = readCall(molecule, 'getBondAtom', [0, i]), b = readCall(molecule, 'getBondAtom', [1, i]);
    if (typeof a !== 'number' || typeof b !== 'number' || !atoms[a] || !atoms[b]) throw new Error('Enlace inválido en la molécula.');
    const order = readCall(molecule, 'getBondOrder', [i]);
    const bType = readCall(molecule, 'getBondType', [i]);
    const kind = bType === cUp
      ? 'wedge'
      : bType === cDown
        ? 'hash'
        : bType === cCross
          ? 'wavy'
          : (typeof order === 'number' ? kinds[order] ?? 'single' : 'single');
    return { id: id(), a: atoms[a].id, b: atoms[b].id, kind };
  });
  const aromaticEdges = bonds.filter((bond) => bond.kind === 'aromatic');
  const used = new Set<string>();
  aromaticEdges.forEach((bond) => {
    const a = atoms.find((atom) => atom.id === bond.a), b = atoms.find((atom) => atom.id === bond.b);
    if (!a || !b) return;
    if (!used.has(a.id) && !used.has(b.id)) {
      bond.kind = 'double';
      used.add(a.id); used.add(b.id);
    } else {
      bond.kind = 'single';
    }
  });
  return { atoms, bonds, notes: [] };
}

export function applyCipLabels(molecule: object, atoms: Atom[]) {
  return atoms.map((atom, i) => {
    const descriptor = readCall(molecule, 'getCIPDescriptor', [i]);
    if (typeof descriptor === 'string' && /^(R|S|E|Z)$/i.test(descriptor)) return { ...atom, cip: descriptor.toUpperCase() };
    const symmetry = readCall(molecule, 'getSymmetry', [i]);
    return typeof symmetry === 'string' && /^(R|S|E|Z)$/i.test(symmetry) ? { ...atom, cip: symmetry.toUpperCase() } : atom;
  });
}

export function kekulizeAromatic(drawing: Drawing): Drawing {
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

export function molfileOf(drawing: Drawing, includeAtomMap = false) {
  const atomIndex = new Map(drawing.atoms.map((atom, i) => [atom.id, i + 1]));
  const exportBonds = drawing.bonds.filter((b) => b.kind !== 'hbond');
  const hasStereo = exportBonds.some((b) => b.kind === 'wedge' || b.kind === 'hash');
  const lines = ['Radicraft', '  Radicraft Open-Source', '', `${drawing.atoms.length.toString().padStart(3)}${exportBonds.length.toString().padStart(3)}  0  0${hasStereo ? '  1' : '  0'}  0            999 V2000`];
  drawing.atoms.forEach((a, idx) => {
    const safeEl = includeAtomMap && !(a.element in ATOMIC_NUMBERS) ? 'C' : a.element.slice(0, 3);
    const mapCol = includeAtomMap ? String(idx + 1).padStart(3) : '  0';
    lines.push(`${(a.x / 40).toFixed(4).padStart(10)}${(-a.y / 40).toFixed(4).padStart(10)}${'0.0000'.padStart(10)} ${safeEl.padEnd(3)} 0  0  0  0  0  0  0  0  0${mapCol}  0  0`);
  });
  const orders: Record<string, number> = { single: 1, double: 2, triple: 3, aromatic: 4, wedge: 1, hash: 1, wavy: 1, dative: 1 };
  const stereoCodes: Record<string, number> = { wedge: 1, hash: 6, wavy: 4 };
  exportBonds.forEach((b) => lines.push(`${String(atomIndex.get(b.a) ?? 1).padStart(3)}${String(atomIndex.get(b.b) ?? 1).padStart(3)}${String(orders[b.kind] ?? 1).padStart(3)}${String(stereoCodes[b.kind] ?? 0).padStart(3)}  0  0  0`));
  const charged = drawing.atoms.filter((a) => a.charge && a.charge !== 0);
  for (let i = 0; i < charged.length; i += 8) {
    const chunk = charged.slice(i, i + 8);
    const pairs = chunk.map((a) => `${String(atomIndex.get(a.id) ?? 1).padStart(4)}${String(a.charge).padStart(4)}`).join('');
    lines.push(`M  CHG${String(chunk.length).padStart(3)}${pairs}`);
  }
  const radicals = drawing.atoms.filter((a) => a.radical);
  for (let i = 0; i < radicals.length; i += 8) {
    const chunk = radicals.slice(i, i + 8);
    const pairs = chunk.map((a) => `${String(atomIndex.get(a.id) ?? 1).padStart(4)}   2`).join('');
    lines.push(`M  RAD${String(chunk.length).padStart(3)}${pairs}`);
  }
  return `${lines.join('\n')}\nM  END\n`;
}

let oclResourcesPromise: Promise<void> | null = null;
export function ensureOclResources(): Promise<void> {
  if (!oclResourcesPromise) {
    const res = readMember(OCL, 'Resources');
    const regUrl = readMember(res, 'registerFromUrl');
    if (typeof regUrl === 'function') {
      oclResourcesPromise = Promise.resolve(Reflect.apply(regUrl, res, []) as Promise<void>).catch((err) => {
        oclResourcesPromise = null;
        throw err;
      });
    } else {
      oclResourcesPromise = Promise.resolve();
    }
  }
  return oclResourcesPromise;
}
