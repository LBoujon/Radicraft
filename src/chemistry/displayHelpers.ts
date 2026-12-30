import type { Atom, Bond } from '../types';
import { IMPLICIT_H_VALENCE } from './elements';
import { GROUP_DEFINITIONS, normalizeGroupKey } from './templates';

const SUB_DIGITS = ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉'];
export function toSubscriptNum(n: number): string {
  return String(n).split('').map((c) => SUB_DIGITS[Number(c)] ?? c).join('');
}

export function bondNumericOrder(kind: string): number {
  if (kind === 'hbond' || kind === 'dative_dashed') return 0;
  if (kind === 'partial_0_5') return 0.5;
  if (kind === 'partial_1_5' || kind === 'aromatic') return 1.5;
  if (kind === 'double' || kind === 'crossed_double') return 2;
  if (kind === 'partial_2_5') return 2.5;
  if (kind === 'triple') return 3;
  if (kind === 'quadruple') return 4;
  return 1;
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

  const extraX = Math.max(0, (labelText.length - 1) * 4.5);
  const rx = 18 + extraX;
  const ry = 18;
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

  // Carbon visibility rules (ACS 1996): bonded carbons stay as skeletal vertices unless explicitly shown
  if (atom.element === 'C') {
    const isTerminalMethyl = showMethyl && degree === 1 && implicitH === 3;
    const isIsolated = degree === 0;
    if (!isTerminalMethyl && !isIsolated && !atom.showLabel) {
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

export type DetectedRing = {
  atomIds: string[];
  bondIds: Set<string>;
  cx: number;
  cy: number;
  inradius: number;
  circleRadius: number;
};

/**
 * Finds all smallest rings (3..8 atoms) in the drawing, deduplicated by atom set,
 * returning each ring's centroid, inradius, ideal inscribed aromatic circle radius,
 * and participating bond IDs.
 */
export function findAllRings(atoms: Atom[], bonds: Bond[]): DetectedRing[] {
  const atomMap = new Map(atoms.map((a) => [a.id, a]));
  const adj = new Map<string, Array<{ to: string; bondId: string }>>();
  for (const b of bonds) {
    if (!adj.has(b.a)) adj.set(b.a, []);
    if (!adj.has(b.b)) adj.set(b.b, []);
    adj.get(b.a)!.push({ to: b.b, bondId: b.id });
    adj.get(b.b)!.push({ to: b.a, bondId: b.id });
  }

  const seenKeys = new Set<string>();
  const rings: DetectedRing[] = [];

  for (const startBond of bonds) {
    const visited = new Set<string>([startBond.a]);
    const queue: Array<{ node: string; path: string[]; bPath: string[] }> = [
      { node: startBond.a, path: [startBond.a], bPath: [startBond.id] },
    ];
    let found: { path: string[]; bPath: string[] } | null = null;
    while (queue.length && !found) {
      const cur = queue.shift()!;
      if (cur.path.length > 8) continue;
      for (const edge of adj.get(cur.node) ?? []) {
        if (edge.bondId === startBond.id) continue;
        if (edge.to === startBond.b && cur.path.length >= 2) {
          found = { path: [...cur.path, edge.to], bPath: [...cur.bPath, edge.bondId] };
          break;
        }
        if (!visited.has(edge.to)) {
          visited.add(edge.to);
          queue.push({ node: edge.to, path: [...cur.path, edge.to], bPath: [...cur.bPath, edge.bondId] });
        }
      }
    }
    if (!found) continue;
    const key = [...found.path].sort().join(',');
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    const ringAtoms = found.path.map((aid) => atomMap.get(aid)).filter((a): a is Atom => Boolean(a));
    if (ringAtoms.length < 3) continue;
    const cx = ringAtoms.reduce((s, a) => s + a.x, 0) / ringAtoms.length;
    const cy = ringAtoms.reduce((s, a) => s + a.y, 0) / ringAtoms.length;
    let minMidDist = Infinity;
    const bondIdSet = new Set(found.bPath);
    for (const bid of found.bPath) {
      const b = bonds.find((x) => x.id === bid);
      if (!b) continue;
      const a1 = atomMap.get(b.a), a2 = atomMap.get(b.b);
      if (!a1 || !a2) continue;
      const mx = (a1.x + a2.x) / 2;
      const my = (a1.y + a2.y) / 2;
      const d = Math.hypot(mx - cx, my - cy);
      if (d < minMidDist) minMidDist = d;
    }
    const inradius = Number.isFinite(minMidDist) ? minMidDist : 24;
    rings.push({
      atomIds: found.path,
      bondIds: bondIdSet,
      cx,
      cy,
      inradius,
      circleRadius: Math.max(8, Math.round(inradius * 0.62 * 10) / 10),
    });
  }

  return rings;
}

export type DoubleBondLines = {
  primary: { x1: number; y1: number; x2: number; y2: number };
  secondary: { x1: number; y1: number; x2: number; y2: number };
};

/**
 * Computes the two line segments for a double (or partial 1.5) bond.
 * - Ring bonds: primary on the ring edge, secondary inset toward the ring centroid.
 * - Symmetric / isolated / terminal heteroatom bonds (e.g. C=O, H2C=CH2, R2C=CR2): centered.
 * - Acyclic alkenes (terminal, cis, trans, trisubstituted): primary on the skeleton axis so
 *   adjacent single bonds meet at exact vertices, secondary offset with clean neighbor inset.
 */
export function getDoubleBondLines(
  bond: Bond,
  a: Atom,
  b: Atom,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  gapOffset: number,
  bonds: Bond[],
  atomMap: Map<string, Atom>,
  ringCenter: { x: number; y: number } | null,
  aHasLabel: boolean,
  bHasLabel: boolean,
): DoubleBondLines {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const n1x = -uy;
  const n1y = ux;

  if (ringCenter) {
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;
    const dot = (ringCenter.x - midX) * n1x + (ringCenter.y - midY) * n1y;
    const sign = dot >= 0 ? 1 : -1;
    const nx = n1x * sign;
    const ny = n1y * sign;
    const inset = len * 0.14;
    return {
      primary: { x1: ax, y1: ay, x2: bx, y2: by },
      secondary: {
        x1: ax + nx * gapOffset + ux * inset,
        y1: ay + ny * gapOffset + uy * inset,
        x2: bx + nx * gapOffset - ux * inset,
        y2: by + ny * gapOffset - uy * inset,
      },
    };
  }

  let posA = false;
  let negA = false;
  let posB = false;
  let negB = false;
  let countA = 0;
  let countB = 0;
  for (const other of bonds) {
    if (other.id === bond.id) continue;
    if (other.a === a.id || other.b === a.id) {
      const nb = atomMap.get(other.a === a.id ? other.b : other.a);
      if (nb) {
        countA += 1;
        const d = Math.hypot(nb.x - a.x, nb.y - a.y) || 1;
        const s = ((nb.x - a.x) * n1x + (nb.y - a.y) * n1y) / d;
        if (s > 0.15) posA = true;
        else if (s < -0.15) negA = true;
      }
    } else if (other.a === b.id || other.b === b.id) {
      const nb = atomMap.get(other.a === b.id ? other.b : other.a);
      if (nb) {
        countB += 1;
        const d = Math.hypot(nb.x - b.x, nb.y - b.y) || 1;
        const s = ((nb.x - b.x) * n1x + (nb.y - b.y) * n1y) / d;
        if (s > 0.15) posB = true;
        else if (s < -0.15) negB = true;
      }
    }
  }

  const isIsolatedOrCollinear = !posA && !negA && !posB && !negB;
  const isBalancedBothSides =
    (posA && negA && posB && negB) ||
    (posA && negA && !posB && !negB) ||
    (!posA && !negA && posB && negB);
  const isTerminalHeteroatom =
    (countA === 0 && a.element !== 'C') ||
    (countB === 0 && b.element !== 'C');

  if (isIsolatedOrCollinear || isBalancedBothSides || isTerminalHeteroatom) {
    const ox = n1x * gapOffset * 0.5;
    const oy = n1y * gapOffset * 0.5;
    return {
      primary: { x1: ax + ox, y1: ay + oy, x2: bx + ox, y2: by + oy },
      secondary: { x1: ax - ox, y1: ay - oy, x2: bx - ox, y2: by - oy },
    };
  }

  const countPos = (posA ? 1 : 0) + (posB ? 1 : 0);
  const countNeg = (negA ? 1 : 0) + (negB ? 1 : 0);
  const side =
    countPos > countNeg ? 1
    : countNeg > countPos ? -1
    : (n1y >= 0 ? 1 : -1);
  const nx = n1x * side;
  const ny = n1y * side;
  const baseInset = Math.min(len * 0.24, Math.max(len * 0.14, gapOffset * 0.62));
  const sameSideA = side > 0 ? posA : negA;
  const sameSideB = side > 0 ? posB : negB;
  const insetA = sameSideA && !aHasLabel ? baseInset : 0;
  const insetB = sameSideB && !bHasLabel ? baseInset : 0;

  return {
    primary: { x1: ax, y1: ay, x2: bx, y2: by },
    secondary: {
      x1: ax + nx * gapOffset + ux * insetA,
      y1: ay + ny * gapOffset + uy * insetA,
      x2: bx + nx * gapOffset - ux * insetB,
      y2: by + ny * gapOffset - uy * insetB,
    },
  };
}

export const DEFAULT_SPHERE_RADIUS = 14;

export const SPHERE_COLOR_PRESETS: Array<{ value: string; es: string; en: string }> = [
  { value: '#5b73b5', es: 'Azul', en: 'Blue' },
  { value: '#c46464', es: 'Coral / Rojo', en: 'Coral / Red' },
  { value: '#9aa3b2', es: 'Gris', en: 'Gray' },
  { value: '#569c7e', es: 'Verde', en: 'Green' },
  { value: '#cf954c', es: 'Ámbar', en: 'Amber' },
  { value: '#8d72b8', es: 'Violeta', en: 'Violet' },
];

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, '0');
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return [
    Number.isFinite(r) ? r : 148,
    Number.isFinite(g) ? g : 163,
    Number.isFinite(b) ? b : 184,
  ];
}

function mixHexColor(a: string, b: string, weightB: number): string {
  const [r1, g1, b1] = parseHexRgb(a);
  const [r2, g2, b2] = parseHexRgb(b);
  const w = Math.max(0, Math.min(1, weightB));
  const toHex = (n: number) => Math.round(n).toString(16).padStart(2, '0');
  return `#${toHex(r1 + (r2 - r1) * w)}${toHex(g1 + (g2 - g1) * w)}${toHex(b1 + (b2 - b1) * w)}`;
}

/**
 * Returns solid publication-grade hex colors for a substituent sphere:
 * pastel fill + darker border (works identically in SVG, PNG, and vector PDF).
 */
export function getSphereColors(baseHex: string | undefined, darkCanvas: boolean): { fill: string; stroke: string; text: string } {
  const base = /^#[0-9a-fA-F]{3,6}$/.test(baseHex ?? '') ? (baseHex as string) : SPHERE_COLOR_PRESETS[0].value;
  if (darkCanvas) {
    return {
      fill: mixHexColor(base, '#1f2433', 0.56),
      stroke: mixHexColor(base, '#ffffff', 0.28),
      text: '#f1f5f9',
    };
  }
  return {
    fill: mixHexColor(base, '#ffffff', 0.72),
    stroke: mixHexColor(base, '#000000', 0.22),
    text: mixHexColor(base, '#000000', 0.48),
  };
}
