import type { NmrAtom, NmrDrawing } from './nmrPredictor.ts';
import { escapeXml, type BoxRect } from './nmrFigureLayout.ts';

const CPK_LIGHT: Record<string, string> = {
  O: '#b91c1c',
  N: '#1d4ed8',
  S: '#a16207',
  P: '#c2410c',
  F: '#0f766e',
  Cl: '#15803d',
  Br: '#7f1d1d',
  I: '#6d28d9',
  Si: '#57534e',
  B: '#9a3412',
};

const CPK_DARK: Record<string, string> = {
  O: '#f87171',
  N: '#60a5fa',
  S: '#facc15',
  P: '#fb923c',
  F: '#2dd4bf',
  Cl: '#4ade80',
  Br: '#f87171',
  I: '#c084fc',
  Si: '#d6d3d1',
  B: '#fdba74',
};

const SUB_DIGITS = ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉'];
const STANDARD_VALENCE: Record<string, number> = {
  O: 2,
  N: 3,
  S: 2,
  P: 3,
  Se: 2,
  B: 3,
  Si: 4,
  F: 1,
  Cl: 1,
  Br: 1,
  I: 1,
};

function toSubscript(n: number): string {
  return String(n).split('').map((ch) => SUB_DIGITS[Number(ch)] ?? ch).join('');
}

/**
 * Formats a heteroatom label with ChemDraw-style implicit hydrogens and formal charge
 * (e.g., OH, HO, NH₂, H₂N, O⁻, NH₃⁺). Returns null for implicit carbon atoms.
 */
export function getHeteroatomLabel(atom: NmrAtom, drawing: NmrDrawing): string | null {
  if (atom.element === 'C') return null;
  if (atom.element === 'H') return 'H';
  const baseVal = STANDARD_VALENCE[atom.element];
  if (baseVal === undefined) return atom.element;

  let bondOrderSum = 0;
  let neighborCount = 0;
  let rightNeighbors = 0;
  const idMap = new Map(drawing.atoms.map((a) => [a.id, a]));
  for (const b of drawing.bonds) {
    if (b.kind === 'hbond') continue;
    let other: NmrAtom | undefined;
    if (b.a === atom.id) other = idMap.get(b.b);
    else if (b.b === atom.id) other = idMap.get(b.a);
    else continue;
    neighborCount += 1;
    if (other && other.x > atom.x + 2) rightNeighbors += 1;
    if (b.kind === 'double') bondOrderSum += 2;
    else if (b.kind === 'triple') bondOrderSum += 3;
    else if (b.kind === 'aromatic') bondOrderSum += 1.5;
    else bondOrderSum += 1;
  }

  const charge = atom.charge ?? 0;
  const effectiveVal = baseVal + charge;
  const hCount = Math.max(0, Math.round(effectiveVal - bondOrderSum));
  const hPart = hCount === 0 ? '' : hCount === 1 ? 'H' : `H${toSubscript(hCount)}`;
  const chargePart = charge === 0
    ? ''
    : charge > 0
      ? (charge === 1 ? '⁺' : `${charge}⁺`)
      : (charge === -1 ? '⁻' : `${Math.abs(charge)}⁻`);

  // Put hydrogens on the left (HO, H₂N) when all bonds extend to the right
  const prefixH = hCount > 0 && neighborCount > 0 && rightNeighbors === neighborCount;
  return prefixH ? `${hPart}${atom.element}${chargePart}` : `${atom.element}${hPart}${chargePart}`;
}

export function computeMedianBondLength(drawing: NmrDrawing): number {
  const lens: number[] = [];
  const idMap = new Map(drawing.atoms.map((a) => [a.id, a]));
  for (const b of drawing.bonds) {
    if (b.kind === 'hbond') continue;
    const a1 = idMap.get(b.a);
    const a2 = idMap.get(b.b);
    if (!a1 || !a2) continue;
    const d = Math.hypot(a2.x - a1.x, a2.y - a1.y);
    if (d > 1e-3) lens.push(d);
  }
  if (!lens.length) return 40;
  lens.sort((a, b) => a - b);
  return lens[Math.floor(lens.length / 2)];
}

export function findBondRingCentroid2D(
  bond: NmrDrawing['bonds'][number],
  atoms: NmrDrawing['atoms'],
  bonds: NmrDrawing['bonds'],
): { x: number; y: number } | null {
  const adj = new Map<string, string[]>();
  for (const b of bonds) {
    if (b.id === bond.id || b.kind === 'hbond') continue;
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
      const ringSet = new Set(cur.path);
      const ringAtoms = atoms.filter((at) => ringSet.has(at.id));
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

export function renderMiniStructureSvg(
  drawing: NmrDrawing,
  box: BoxRect,
  strokeColor: string,
  bgColor: string,
  dark: boolean,
  bwOnly: boolean,
  atomAssignments?: Map<number, string[]>,
  assignColor?: string,
): string {
  if (!drawing.atoms.length) return '';
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const a of drawing.atoms) {
    if (a.x < minX) minX = a.x;
    if (a.x > maxX) maxX = a.x;
    if (a.y < minY) minY = a.y;
    if (a.y > maxY) maxY = a.y;
  }
  const w = Math.max(30, maxX - minX);
  const h = Math.max(30, maxY - minY);
  const pad = Math.max(14, Math.max(w, h) * 0.22);
  const innerW = box.w - 16;
  const innerH = box.h - 16;
  const scale = Math.min(innerW / (w + pad * 2), innerH / (h + pad * 2));
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const tx = (x: number) => box.x + box.w / 2 + (x - cx) * scale;
  const ty = (y: number) => box.y + box.h / 2 + (y - cy) * scale;
  const idMap = new Map(drawing.atoms.map((a) => [a.id, a]));
  const medianScaledLen = computeMedianBondLength(drawing) * scale;
  const sw = Math.max(0.85, Math.min(1.3, medianScaledLen * 0.052));
  const gap = Math.max(1.8, Math.min(3.4, medianScaledLen * 0.16));
  const cpk = dark ? CPK_DARK : CPK_LIGHT;

  const bondEls = drawing.bonds.map((b) => {
    if (b.kind === 'hbond') return '';
    const a1 = idMap.get(b.a);
    const a2 = idMap.get(b.b);
    if (!a1 || !a2) return '';
    const x1 = tx(a1.x);
    const y1 = ty(a1.y);
    const x2 = tx(a2.x);
    const y2 = ty(a2.y);
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.max(1e-3, Math.hypot(dx, dy));
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy * gap;
    const ny = ux * gap;
    if (b.kind === 'double') {
      const ringCenter = findBondRingCentroid2D(b, drawing.atoms, drawing.bonds);
      if (ringCenter) {
        const rx = tx(ringCenter.x);
        const ry = ty(ringCenter.y);
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;
        const sign = (rx - mx) * (-uy) + (ry - my) * ux >= 0 ? 1 : -1;
        const inset = len * 0.15;
        return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${strokeColor}" stroke-width="${sw.toFixed(2)}" stroke-linecap="round"/>`
          + `<line x1="${(x1 + nx * sign + ux * inset).toFixed(1)}" y1="${(y1 + ny * sign + uy * inset).toFixed(1)}" x2="${(x2 + nx * sign - ux * inset).toFixed(1)}" y2="${(y2 + ny * sign - uy * inset).toFixed(1)}" stroke="${strokeColor}" stroke-width="${(sw * 0.88).toFixed(2)}" stroke-linecap="round"/>`;
      }
      return `<line x1="${(x1 + nx * 0.5).toFixed(1)}" y1="${(y1 + ny * 0.5).toFixed(1)}" x2="${(x2 + nx * 0.5).toFixed(1)}" y2="${(y2 + ny * 0.5).toFixed(1)}" stroke="${strokeColor}" stroke-width="${(sw * 0.88).toFixed(2)}" stroke-linecap="round"/>`
        + `<line x1="${(x1 - nx * 0.5).toFixed(1)}" y1="${(y1 - ny * 0.5).toFixed(1)}" x2="${(x2 - nx * 0.5).toFixed(1)}" y2="${(y2 - ny * 0.5).toFixed(1)}" stroke="${strokeColor}" stroke-width="${(sw * 0.88).toFixed(2)}" stroke-linecap="round"/>`;
    }
    if (b.kind === 'triple') {
      const tnx = -uy * gap * 0.9;
      const tny = ux * gap * 0.9;
      return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${strokeColor}" stroke-width="${(sw * 0.85).toFixed(2)}" stroke-linecap="round"/>`
        + `<line x1="${(x1 + tnx).toFixed(1)}" y1="${(y1 + tny).toFixed(1)}" x2="${(x2 + tnx).toFixed(1)}" y2="${(y2 + tny).toFixed(1)}" stroke="${strokeColor}" stroke-width="${(sw * 0.8).toFixed(2)}" stroke-linecap="round"/>`
        + `<line x1="${(x1 - tnx).toFixed(1)}" y1="${(y1 - tny).toFixed(1)}" x2="${(x2 - tnx).toFixed(1)}" y2="${(y2 - tny).toFixed(1)}" stroke="${strokeColor}" stroke-width="${(sw * 0.8).toFixed(2)}" stroke-linecap="round"/>`;
    }
    if (b.kind === 'aromatic') {
      const ringCenter = findBondRingCentroid2D(b, drawing.atoms, drawing.bonds);
      if (ringCenter) {
        const rx = tx(ringCenter.x);
        const ry = ty(ringCenter.y);
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;
        const sign = (rx - mx) * (-uy) + (ry - my) * ux >= 0 ? 1 : -1;
        const inset = len * 0.16;
        return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${strokeColor}" stroke-width="${sw.toFixed(2)}" stroke-linecap="round"/>`
          + `<line x1="${(x1 + nx * sign + ux * inset).toFixed(1)}" y1="${(y1 + ny * sign + uy * inset).toFixed(1)}" x2="${(x2 + nx * sign - ux * inset).toFixed(1)}" y2="${(y2 + ny * sign - uy * inset).toFixed(1)}" stroke="${strokeColor}" stroke-width="${(sw * 0.8).toFixed(2)}" stroke-dasharray="2.4 2" stroke-linecap="round"/>`;
      }
      return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${strokeColor}" stroke-width="${sw.toFixed(2)}" stroke-dasharray="2.6 2" stroke-linecap="round"/>`;
    }
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${strokeColor}" stroke-width="${sw.toFixed(2)}" stroke-linecap="round"/>`;
  }).join('');

  const atomFs = Math.max(7.2, Math.min(9.5, medianScaledLen * 0.44));
  const atomEls = drawing.atoms.map((a) => {
    const label = getHeteroatomLabel(a, drawing);
    if (!label) return '';
    const x = tx(a.x);
    const y = ty(a.y);
    const fill = bwOnly ? strokeColor : (cpk[a.element] ?? strokeColor);
    const pillW = Math.max(atomFs * 1.15, label.length * atomFs * 0.56 + 3);
    const pillH = atomFs * 1.15;
    return `<rect x="${(x - pillW / 2).toFixed(1)}" y="${(y - pillH / 2).toFixed(1)}" width="${pillW.toFixed(1)}" height="${pillH.toFixed(1)}" rx="2.5" fill="${bgColor}"/>`
      + `<text x="${x.toFixed(1)}" y="${(y + atomFs * 0.34).toFixed(1)}" text-anchor="middle" font-size="${atomFs.toFixed(1)}" font-weight="700" fill="${fill}">${escapeXml(label)}</text>`;
  }).join('');

  // Optional signal assignment badges (a, b, c...) offset away from bonded neighbors
  let assignEls = '';
  if (atomAssignments && atomAssignments.size > 0) {
    const badgeColor = bwOnly ? strokeColor : (assignColor || (dark ? '#fb7185' : '#4f46e5'));
    const bondAdj = new Map<string, NmrAtom[]>();
    for (const b of drawing.bonds) {
      if (b.kind === 'hbond') continue;
      const a1 = idMap.get(b.a);
      const a2 = idMap.get(b.b);
      if (!a1 || !a2) continue;
      if (!bondAdj.has(a1.id)) bondAdj.set(a1.id, []);
      if (!bondAdj.has(a2.id)) bondAdj.set(a2.id, []);
      bondAdj.get(a1.id)!.push(a2);
      bondAdj.get(a2.id)!.push(a1);
    }
    const badgeFs = Math.max(6.4, Math.min(8.2, medianScaledLen * 0.36));
    const offsetDist = Math.max(7.5, Math.min(11.5, medianScaledLen * 0.42));
    assignEls = drawing.atoms.map((a, idx) => {
      const letters = atomAssignments.get(idx);
      if (!letters || letters.length === 0) return '';
      const text = letters.join(',');
      const ax = tx(a.x);
      const ay = ty(a.y);
      const neighbors = bondAdj.get(a.id) ?? [];
      let vx = 0;
      let vy = 0;
      for (const nb of neighbors) {
        const dx = tx(nb.x) - ax;
        const dy = ty(nb.y) - ay;
        const d = Math.hypot(dx, dy);
        if (d > 1e-3) {
          vx += dx / d;
          vy += dy / d;
        }
      }
      const vLen = Math.hypot(vx, vy);
      const ox = vLen > 0.1 ? (-vx / vLen) * offsetDist : 0;
      const oy = vLen > 0.1 ? (-vy / vLen) * offsetDist : -offsetDist;
      const bx = Math.max(box.x + 8, Math.min(box.x + box.w - 8, ax + ox));
      const by = Math.max(box.y + 8, Math.min(box.y + box.h - 6, ay + oy));
      const pw = Math.max(badgeFs * 1.15, text.length * badgeFs * 0.56 + 3.5);
      const ph = badgeFs * 1.18;
      return `<rect x="${(bx - pw / 2).toFixed(1)}" y="${(by - ph / 2).toFixed(1)}" width="${pw.toFixed(1)}" height="${ph.toFixed(1)}" rx="2.5" fill="${bgColor}" fill-opacity="0.92"/>`
        + `<text x="${bx.toFixed(1)}" y="${(by + badgeFs * 0.33).toFixed(1)}" text-anchor="middle" font-size="${badgeFs.toFixed(1)}" font-weight="700" font-style="italic" fill="${badgeColor}">${escapeXml(text)}</text>`;
    }).join('');
  }

  const borderHex = dark ? '#94a3b8' : '#0f172a';
  return `<g>`
    + `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="3" fill="${bgColor}" fill-opacity="0.94" stroke="${borderHex}" stroke-opacity="${dark ? '0.28' : '0.18'}" stroke-width="0.75"/>`
    + bondEls
    + atomEls
    + assignEls
    + `</g>`;
}
