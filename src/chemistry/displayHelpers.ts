import type { Atom, Bond } from '../types';
import { IMPLICIT_H_VALENCE } from './elements';
import { GROUP_DEFINITIONS, normalizeGroupKey } from './templates';

const SUB_DIGITS = ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉'];
export function toSubscriptNum(n: number): string {
  return String(n).split('').map((c) => SUB_DIGITS[Number(c)] ?? c).join('');
}

export function bondNumericOrder(kind: string): number {
  if (kind === 'hbond') return 0;
  return kind === 'double' ? 2 : kind === 'triple' ? 3 : kind === 'aromatic' ? 1.5 : 1;
}

/**
 * Computes the clearest (x, y) offset around an atom for charges (+/−),
 * partial charges (δ+/δ−), excited star (*), radicals, or lone pairs,
 * automatically avoiding all attached bonds so symbols never sit on a bond.
 */
export function getDecoratorOffset(
  atom: Atom,
  bonds: Bond[],
  atomMap: Map<string, Atom>,
  labelText = '',
): { x: number; y: number } {
  const bondAngles: number[] = [];
  for (const b of bonds) {
    if (b.a !== atom.id && b.b !== atom.id) continue;
    const other = atomMap.get(b.a === atom.id ? b.b : b.a);
    if (!other) continue;
    bondAngles.push(Math.atan2(other.y - atom.y, other.x - atom.x));
  }

  // Candidate directions in order of chemical convention preference (radians, SVG y-down)
  const candidates = [
    -Math.PI / 4,        // top-right (classic superscript)
    -Math.PI / 2,        // top
    (-3 * Math.PI) / 4,  // top-left
    Math.PI / 4,         // bottom-right
    Math.PI / 2,         // bottom
    (3 * Math.PI) / 4,   // bottom-left
    0,                   // right
    Math.PI,             // left
  ];

  const angleDist = (a: number, b: number) => {
    let d = Math.abs(a - b) % (2 * Math.PI);
    if (d > Math.PI) d = 2 * Math.PI - d;
    return d;
  };

  let bestAngle = candidates[0];
  let bestScore = -1;
  candidates.forEach((cand, idx) => {
    const minClearance = bondAngles.length
      ? Math.min(...bondAngles.map((ba) => angleDist(cand, ba)))
      : Math.PI;
    // Slight preference bonus for classic top-right / top when clearance is already ample (>= 55 deg)
    const prefBonus = minClearance >= 0.96 ? (candidates.length - idx) * 0.04 : 0;
    const score = minClearance + prefBonus;
    if (score > bestScore) {
      bestScore = score;
      bestAngle = cand;
    }
  });

  const extraX = Math.max(0, (labelText.length - 1) * 4.0);
  const rx = 15 + extraX;
  const ry = 15;
  return {
    x: Math.cos(bestAngle) * rx,
    y: Math.sin(bestAngle) * ry,
  };
}

/**
 * Computes publication-standard display text for an atom, including automatic
 * implicit hydrogens on heteroatoms oriented away from incoming bonds
 * (e.g. "HO" when bonded on the right, "OH" when bonded on the left).
 */
export function getAtomDisplayInfo(
  atom: Atom,
  bonds: Bond[],
  atomMap: Map<string, Atom>,
  showMethyl: boolean,
): { text: string; hidden: boolean; implicitH: number; hOnLeft: boolean } {
  const connected = bonds.filter((b) => b.a === atom.id || b.b === atom.id);
  const degree = connected.length;
  const orderSum = connected.reduce((sum, b) => sum + bondNumericOrder(b.kind), 0);

  // Average vector from this atom toward its neighbors
  let avgDx = 0;
  let avgDy = 0;
  for (const b of connected) {
    const other = atomMap.get(b.a === atom.id ? b.b : b.a);
    if (!other) continue;
    const dx = other.x - atom.x;
    const dy = other.y - atom.y;
    const len = Math.hypot(dx, dy) || 1;
    avgDx += dx / len;
    avgDy += dy / len;
  }
  const hOnLeft = degree > 0 && avgDx > 0.25 && Math.abs(avgDx) >= Math.abs(avgDy) * 0.45;

  // Custom group label (e.g. NO2, COOH, Boc, Ph...) with directional left/right formula
  if (!(atom.element in IMPLICIT_H_VALENCE) && atom.element !== 'H') {
    const gKey = normalizeGroupKey(atom.element);
    const grp = GROUP_DEFINITIONS[gKey];
    if (grp) {
      return { text: hOnLeft && grp.leftLabel ? grp.leftLabel : grp.label, hidden: false, implicitH: 0, hOnLeft };
    }
    return { text: atom.element, hidden: false, implicitH: 0, hOnLeft };
  }

  // Standard valence calculation
  let baseVal = IMPLICIT_H_VALENCE[atom.element] ?? 0;
  // Handle hypervalent S (4, 6), P (5), and anionic B/Al (BH4-, AlH4-)
  if (atom.element === 'S' && orderSum > 2) baseVal = orderSum <= 4 ? 4 : 6;
  if (atom.element === 'P' && orderSum > 3) baseVal = 5;
  let effVal = Math.max(0, baseVal + (atom.charge ?? 0) - (atom.radical ? 1 : 0));
  if (atom.element === 'B' && (atom.charge ?? 0) < 0) effVal = 4;
  const implicitH = atom.element === 'H' ? 0 : Math.max(0, Math.floor(effVal - orderSum));

  // Carbon visibility rules (ACS 1996)
  if (atom.element === 'C') {
    const isTerminalMethyl = showMethyl && degree === 1 && implicitH === 3;
    const isIsolated = degree === 0;
    const hasDecor = Boolean(atom.charge || atom.radical || atom.lonePair || atom.partialCharge || atom.excited);
    if (!isTerminalMethyl && !isIsolated && !hasDecor) {
      return { text: '', hidden: true, implicitH, hOnLeft };
    }
    if (implicitH === 0) return { text: 'C', hidden: false, implicitH: 0, hOnLeft };
    const hPart = implicitH === 1 ? 'H' : `H${toSubscriptNum(implicitH)}`;
    return { text: hOnLeft ? `${hPart}C` : `C${hPart}`, hidden: false, implicitH, hOnLeft };
  }

  // Heteroatoms: always show element + automatic implicit H
  if (implicitH <= 0) {
    return { text: atom.element, hidden: false, implicitH: 0, hOnLeft };
  }
  const hPart = implicitH === 1 ? 'H' : `H${toSubscriptNum(implicitH)}`;
  // Standalone molecules like H2O, HCl, HBr, HI, HF, H2S put H first by convention
  if (degree === 0 && ['O', 'S', 'F', 'Cl', 'Br', 'I', 'Se'].includes(atom.element)) {
    return { text: `${hPart}${atom.element}`, hidden: false, implicitH, hOnLeft: true };
  }
  return {
    text: hOnLeft ? `${hPart}${atom.element}` : `${atom.element}${hPart}`,
    hidden: false,
    implicitH,
    hOnLeft,
  };
}

// Helper to detect whether a bond is part of a ring and return its centroid
export function findBondRingCentroid(
  bond: Bond,
  atoms: Atom[],
  bonds: Bond[],
): { x: number; y: number } | null {
  const adj = new Map<string, string[]>();
  for (const b of bonds) {
    if (b.id === bond.id) continue;
    if (!adj.has(b.a)) adj.set(b.a, []);
    if (!adj.has(b.b)) adj.set(b.b, []);
    adj.get(b.a)!.push(b.b);
    adj.get(b.b)!.push(b.a);
  }
  const visited = new Set<string>([bond.a]);
  const queue: Array<{ node: string; path: string[] }> = [{ node: bond.a, path: [bond.a] }];
  while (queue.length) {
    const cur = queue.shift()!;
    if (cur.path.length > 8) continue;
    if (cur.node === bond.b && cur.path.length >= 3) {
      const ringAtoms = atoms.filter((at) => cur.path.includes(at.id));
      if (ringAtoms.length >= 3) {
        return ringAtoms.reduce(
          (c, at) => ({ x: c.x + at.x / ringAtoms.length, y: c.y + at.y / ringAtoms.length }),
          { x: 0, y: 0 },
        );
      }
    }
    for (const next of adj.get(cur.node) ?? []) {
      if (!visited.has(next) || (next === bond.b && cur.path.length >= 2)) {
        if (next !== bond.b) visited.add(next);
        queue.push({ node: next, path: [...cur.path, next] });
      }
    }
  }
  return null;
}
