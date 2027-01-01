import type { Atom, Bond, Note } from '../types';
import { id } from './oclHelpers';

export type StereoProjectionKind = 'chair_ax_eq' | 'newman_stag' | 'newman_eclip';

export function buildStereoProjection(
  cx: number,
  cy: number,
  kind: StereoProjectionKind,
): { atoms: Atom[]; bonds: Bond[]; notes: Note[] } {
  if (kind === 'chair_ax_eq') {
    // Classic textbook chair (leftmost C4 DOWN, rightmost C1 UP) with parallel opposite bonds:
    const ringOffsets: Array<{ dx: number; dy: number; axSign: -1 | 1; eqFrom: number; eqTo: number }> = [
      { dx: -76, dy: 16, axSign: 1, eqFrom: 1, eqTo: 2 },   // C4 (down): eq parallel to C5-C6
      { dx: -34, dy: -20, axSign: -1, eqFrom: 2, eqTo: 3 }, // C5 (up):   eq parallel to C6-C1
      { dx: 24, dy: -6, axSign: 1, eqFrom: 0, eqTo: 1 },    // C6 (down): eq parallel to C4-C5
      { dx: 76, dy: -16, axSign: -1, eqFrom: 4, eqTo: 5 },  // C1 (up):   eq parallel to C2-C3
      { dx: 34, dy: 20, axSign: 1, eqFrom: 5, eqTo: 0 },    // C2 (down): eq parallel to C3-C4
      { dx: -24, dy: 6, axSign: -1, eqFrom: 3, eqTo: 4 },   // C3 (up):   eq parallel to C1-C2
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
      const pA = ringOffsets[o.eqFrom];
      const pB = ringOffsets[o.eqTo];
      let vx = pB.dx - pA.dx;
      let vy = pB.dy - pA.dy;
      const vLen = Math.hypot(vx, vy) || 1;
      vx /= vLen;
      vy /= vLen;
      if (vx * o.dx + vy * o.dy < 0) {
        vx = -vx;
        vy = -vy;
      }
      const eqAtom: Atom = { id: id(), x: Math.round(cAtom.x + vx * eqLen), y: Math.round(cAtom.y + vy * eqLen), element: 'H' };
      subAtoms.push(eqAtom);
      bonds.push({ id: id(), a: cAtom.id, b: eqAtom.id, kind: 'single' });
    });
    return { atoms: [...ringAtoms, ...subAtoms], bonds, notes: [] };
  }

  // Newman projection (staggered 60° or eclipsed 20° offset)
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
    const anchor: Atom = { id: id(), x: Math.round(cx + Math.cos(rad) * R), y: Math.round(cy + Math.sin(rad) * R), element: 'C' };
    const sub: Atom = { id: id(), x: Math.round(cx + Math.cos(rad) * rearLen), y: Math.round(cy + Math.sin(rad) * rearLen), element: 'H' };
    atoms.push(anchor, sub);
    bonds.push({ id: id(), a: anchor.id, b: sub.id, kind: 'single' });
  }
  const notes: Note[] = [{ id: id(), x: cx, y: cy, kind: 'newman_circle', size: R }];
  return { atoms, bonds, notes };
}
