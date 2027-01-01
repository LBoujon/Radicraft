import * as OCL from 'openchemlib';
import type { Atom3D, Drawing } from '../types.ts';
import { ATOMIC_NUMBERS, STANDARD_ATOMIC_WEIGHT } from './elements.ts';

export function calcElementalAnalysis(counts: Record<string, number>): {
  text: string;
  entries: Array<{ element: string; percent: number }>;
} {
  let total = 0;
  for (const [el, n] of Object.entries(counts)) {
    if (n > 0) total += (STANDARD_ATOMIC_WEIGHT[el] ?? 0) * n;
  }
  if (total <= 0) return { text: '—', entries: [] };
  const order = ['C', 'H', ...Object.keys(counts).filter((e) => e !== 'C' && e !== 'H').sort()];
  const entries = order
    .filter((el) => (counts[el] ?? 0) > 0 && STANDARD_ATOMIC_WEIGHT[el])
    .map((el) => ({
      element: el,
      percent: ((STANDARD_ATOMIC_WEIGHT[el] * counts[el]) / total) * 100,
    }));
  const text = entries.map((e) => `${e.element}, ${e.percent.toFixed(2)}%`).join('; ');
  return { text, entries };
}

export function calcPhysChemProperties(molecule: object | null): {
  cLogP?: number;
  tpsa?: number;
  hbd?: number;
  hba?: number;
  rotatableBonds?: number;
} {
  if (!molecule) return {};
  try {
    const MP = Reflect.get(OCL, 'MoleculeProperties');
    if (typeof MP !== 'function') return {};
    const props = new (MP as new (m: object) => Record<string, unknown>)(molecule);
    const num = (key: string) => {
      const v = Reflect.get(props, key);
      return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
    };
    return {
      cLogP: num('logP'),
      tpsa: num('polarSurfaceArea'),
      hbd: num('donorCount'),
      hba: num('acceptorCount'),
      rotatableBonds: num('rotatableBondCount'),
    };
  } catch {
    return {};
  }
}

export function calcDefaultMultiplicity(atoms3D: Atom3D[], totalCharge = 0): number {
  const totalElectrons = atoms3D.reduce((sum, a) => sum + (ATOMIC_NUMBERS[a.element] ?? 6), 0) - totalCharge;
  return totalElectrons % 2 === 0 ? 1 : 2;
}

export function calcMsAdducts(exactMass: number) {
  if (!Number.isFinite(exactMass) || exactMass <= 0) return null;
  const PROTON = 1.007276;
  const NA = 22.989218;
  return {
    mhPlus: exactMass + PROTON,
    mNaPlus: exactMass + NA,
    mhMinus: Math.max(0, exactMass - PROTON),
  };
}

export function validateDrawingStructure(drawing: Drawing, invalidValenceIds: string[], lang: 'es' | 'en' = 'es'): string[] {
  const warnings: string[] = [];
  if (invalidValenceIds.length > 0) {
    warnings.push(
      lang === 'en'
        ? `${invalidValenceIds.length} atom(s) with unusual valence`
        : `${invalidValenceIds.length} átomo(s) con valencia inusual`,
    );
  }
  let overlaps = 0;
  for (let i = 0; i < drawing.atoms.length; i += 1) {
    for (let j = i + 1; j < drawing.atoms.length; j += 1) {
      if (Math.hypot(drawing.atoms[i].x - drawing.atoms[j].x, drawing.atoms[i].y - drawing.atoms[j].y) < 11) {
        overlaps += 1;
      }
    }
  }
  if (overlaps > 0) {
    warnings.push(
      lang === 'en'
        ? `${overlaps} overlapping atom pair(s)`
        : `${overlaps} par(es) de átomos superpuestos`,
    );
  }
  const seenEdges = new Set<string>();
  let dupBonds = 0;
  for (const b of drawing.bonds) {
    const key = [b.a, b.b].sort().join(':');
    if (seenEdges.has(key)) dupBonds += 1;
    else seenEdges.add(key);
  }
  if (dupBonds > 0) {
    warnings.push(
      lang === 'en'
        ? `${dupBonds} duplicate bond(s)`
        : `${dupBonds} enlace(s) duplicado(s)`,
    );
  }
  return warnings;
}
