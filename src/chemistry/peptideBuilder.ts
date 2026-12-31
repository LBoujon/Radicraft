/**
 * Lightweight pure-TypeScript peptide sequence -> SMILES builder.
 * Supports 1-letter sequences with explicit prefix (e.g. "pep:AGLV")
 * and hyphenated 3-letter sequences (e.g. "Ala-Gly-Val", "H-Tyr-Gly-Gly-Phe-Leu-OH").
 * Zero external dependencies, MIT-clean, 100% offline.
 */

const AA_1_TO_3: Record<string, string> = {
  A: 'Ala', R: 'Arg', N: 'Asn', D: 'Asp', C: 'Cys',
  E: 'Glu', Q: 'Gln', G: 'Gly', H: 'His', I: 'Ile',
  L: 'Leu', K: 'Lys', M: 'Met', F: 'Phe', P: 'Pro',
  S: 'Ser', T: 'Thr', W: 'Trp', Y: 'Tyr', V: 'Val',
};

/**
 * Residue backbone SMILES fragment from N-terminus attachment point to C-terminal carbonyl.
 * Joined with "N...C(=O)" + next residue, capped with "O" at C-terminus.
 */
const AA_RESIDUE_SMILES: Record<string, string> = {
  Ala: 'N[C@@H](C)C(=O)',
  Arg: 'N[C@@H](CCCNC(=N)N)C(=O)',
  Asn: 'N[C@@H](CC(=O)N)C(=O)',
  Asp: 'N[C@@H](CC(=O)O)C(=O)',
  Cys: 'N[C@@H](CS)C(=O)',
  Glu: 'N[C@@H](CCC(=O)O)C(=O)',
  Gln: 'N[C@@H](CCC(=O)N)C(=O)',
  Gly: 'NCC(=O)',
  His: 'N[C@@H](Cc1c[nH]cn1)C(=O)',
  Ile: 'N[C@@H]([C@H](C)CC)C(=O)',
  Leu: 'N[C@@H](CC(C)C)C(=O)',
  Lys: 'N[C@@H](CCCCN)C(=O)',
  Met: 'N[C@@H](CCSC)C(=O)',
  Phe: 'N[C@@H](Cc1ccccc1)C(=O)',
  Pro: 'N1CCC[C@H]1C(=O)',
  Ser: 'N[C@@H](CO)C(=O)',
  Thr: 'N[C@@H]([C@H](O)C)C(=O)',
  Trp: 'N[C@@H](Cc1c[nH]c2ccccc12)C(=O)',
  Tyr: 'N[C@@H](Cc1ccc(O)cc1)C(=O)',
  Val: 'N[C@@H](C(C)C)C(=O)',
};

const VALID_3 = new Set(Object.keys(AA_RESIDUE_SMILES));

function cap3(token: string): string {
  const clean = token.trim();
  if (clean.length !== 3) return '';
  return clean[0].toUpperCase() + clean.slice(1).toLowerCase();
}

export interface ParsedPeptide {
  codes3: string[];
  label: string;
  smiles: string;
}

/**
 * Parse a peptide string if it unambiguously represents a short peptide (2–20 residues).
 * Accepted formats:
 *   - "pep:AGLV" (explicit prefix, 1-letter codes)
 *   - "pep:Ala-Gly-Val" (explicit prefix, 3-letter codes)
 *   - "Ala-Gly-Val" or "H-Ala-Gly-Val-OH" (at least 2 hyphenated 3-letter amino acids)
 */
export function parsePeptideSequence(raw: string): ParsedPeptide | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const hasPrefix = /^pep:/i.test(trimmed);
  let body = hasPrefix ? trimmed.slice(4).trim() : trimmed;
  // Strip optional N-/C-terminal H- / -OH caps
  body = body.replace(/^H-/i, '').replace(/-OH$/i, '').trim();
  if (!body) return null;

  let codes3: string[] = [];
  if (body.includes('-')) {
    const parts = body.split('-').map(cap3);
    if (parts.length < 2 || parts.length > 20 || parts.some((p) => !VALID_3.has(p))) {
      return null;
    }
    codes3 = parts;
  } else if (hasPrefix) {
    const letters = body.toUpperCase().replace(/\s+/g, '').split('');
    if (letters.length < 2 || letters.length > 20 || letters.some((ch) => !AA_1_TO_3[ch])) {
      return null;
    }
    codes3 = letters.map((ch) => AA_1_TO_3[ch]);
  } else {
    return null;
  }

  const smiles = `${codes3.map((c) => AA_RESIDUE_SMILES[c]).join('')}O`;
  return {
    codes3,
    label: `H-${codes3.join('-')}-OH`,
    smiles,
  };
}

export interface PeptideLayoutResult {
  atoms: Array<{ id: string; x: number; y: number; element: string }>;
  bonds: Array<{ id: string; a: string; b: string; kind: string }>;
}

/**
 * Pure local 2D layout for linear L-peptides in a textbook horizontal trans-amide zigzag.
 * - N-terminus on the left, C-terminus (-COOH) on the right
 * - All C=O bonds strictly alternate down / up along the straight backbone
 * - Explicit amide N-H bonds placed at 120° outside the zigzag angle (above/below N)
 * - Exact L-stereochemistry (wedge on top Cα peaks, hash on bottom Cα valleys)
 */
export function buildPeptideDrawing(
  codes3: string[],
  bondLen = 34,
  idGen: () => string = (() => {
    let seq = 0;
    return () => `pep-${Date.now().toString(36)}-${seq++}`;
  })(),
): PeptideLayoutResult {
  const L = bondLen;
  const hx = L * Math.cos(Math.PI / 6); // sqrt(3)/2 * L
  const hy = L * 0.5;                   // 1/2 * L
  const atoms: Array<{ id: string; x: number; y: number; element: string }> = [];
  const bonds: Array<{ id: string; a: string; b: string; kind: string }> = [];

  const addAtom = (element: string, x: number, y: number): string => {
    const id = idGen();
    atoms.push({ id, x: Number(x.toFixed(2)), y: Number(y.toFixed(2)), element });
    return id;
  };
  const addBond = (a: string, b: string, kind = 'single') => {
    bonds.push({ id: idGen(), a, b, kind });
  };

  // Build an alternating vertical zigzag chain starting at (x0, y0) going in direction dir (-1 = up, +1 = down)
  // Angle alternates slightly left/right by ±30° around vertical (90° * dir) so bonds are exact length L & 120°
  const addZigzag = (
    parentId: string,
    x0: number,
    y0: number,
    dir: -1 | 1,
    elements: string[],
    firstBondKind = 'single',
  ): Array<{ id: string; x: number; y: number }> => {
    const pts: Array<{ id: string; x: number; y: number }> = [];
    let cx = x0;
    let cy = y0;
    let prevId = parentId;
    for (let k = 0; k < elements.length; k++) {
      if (k === 0) {
        cy += dir * L;
      } else {
        const sgn = k % 2 === 1 ? 1 : -1;
        cx += sgn * hx;
        cy += dir * hy;
      }
      const aid = addAtom(elements[k], cx, cy);
      addBond(prevId, aid, k === 0 ? firstBondKind : 'single');
      pts.push({ id: aid, x: cx, y: cy });
      prevId = aid;
    }
    return pts;
  };

  // Attach two sp2/sp3 branches at exact 120° around `atomId` given the parent coordinates (px, py)
  const addFork = (
    atomId: string,
    ax: number,
    ay: number,
    px: number,
    py: number,
    elem1: string,
    kind1: string,
    elem2: string,
    kind2: string,
  ) => {
    const backAng = Math.atan2(py - ay, px - ax);
    const a1 = backAng + (2 * Math.PI) / 3;
    const a2 = backAng - (2 * Math.PI) / 3;
    addBond(atomId, addAtom(elem1, ax + L * Math.cos(a1), ay + L * Math.sin(a1)), kind1);
    addBond(atomId, addAtom(elem2, ax + L * Math.cos(a2), ay + L * Math.sin(a2)), kind2);
  };

  // Attach a regular polygon ring (5- or 6-membered) extending along the direction vector (ux, uy) from (ax, ay)
  const addRingAlong = (
    anchorId: string,
    ax: number,
    ay: number,
    ux: number,
    uy: number,
    size: 5 | 6,
    labels: string[],
    doubleIndices: number[],
  ): Array<{ id: string; x: number; y: number }> => {
    const R = L / (2 * Math.sin(Math.PI / size));
    const centerX = ax + ux * R;
    const centerY = ay + uy * R;
    const baseAngle = Math.atan2(ay - centerY, ax - centerX);
    const verts: Array<{ id: string; x: number; y: number }> = [{ id: anchorId, x: ax, y: ay }];
    for (let k = 1; k < size; k++) {
      const ang = baseAngle + (2 * Math.PI * k) / size;
      const vx = centerX + R * Math.cos(ang);
      const vy = centerY + R * Math.sin(ang);
      verts.push({ id: addAtom(labels[k] ?? 'C', vx, vy), x: vx, y: vy });
    }
    const dblSet = new Set(doubleIndices);
    for (let k = 0; k < size; k++) {
      const next = (k + 1) % size;
      addBond(verts[k].id, verts[next].id, dblSet.has(k) ? 'double' : 'single');
    }
    return verts;
  };

  const attachSideChain = (
    code: string,
    caId: string,
    caX: number,
    caY: number,
    dir: -1 | 1,
    nId: string,
    nX: number,
    nY: number,
  ) => {
    if (code === 'Gly') return;
    const stereoKind = dir === -1 ? 'wedge' : 'hash';

    if (code === 'Pro') {
      // 5-membered pyrrolidine ring fused between N and Cα on the side of `dir`
      // Vector from N -> Cα has length L; build the other 3 carbons outward
      const mx = (nX + caX) / 2;
      const my = (nY + caY) / 2;
      const dx = caX - nX;
      const dy = caY - nY;
      // Perpendicular unit vector pointing toward `dir`
      let px = -dy / L;
      let py = dx / L;
      if (py * dir < 0) { px = -px; py = -py; }
      const R = L / (2 * Math.sin(Math.PI / 5));
      const h = R * Math.cos(Math.PI / 5);
      const cx = mx + px * h;
      const cy = my + py * h;
      const baseAng = Math.atan2(nY - cy, nX - cx);
      const caAng = Math.atan2(caY - cy, caX - cx);
      let step = caAng - baseAng;
      while (step > Math.PI) step -= 2 * Math.PI;
      while (step < -Math.PI) step += 2 * Math.PI;
      // Go around the long way (4 steps of 72°)
      const longStep = step > 0 ? -(2 * Math.PI) / 5 : (2 * Math.PI) / 5;
      const cDelta = addAtom('C', cx + R * Math.cos(baseAng + longStep), cy + R * Math.sin(baseAng + longStep));
      const cGamma = addAtom('C', cx + R * Math.cos(baseAng + 2 * longStep), cy + R * Math.sin(baseAng + 2 * longStep));
      const cBeta = addAtom('C', cx + R * Math.cos(baseAng + 3 * longStep), cy + R * Math.sin(baseAng + 3 * longStep));
      addBond(nId, cDelta, 'single');
      addBond(cDelta, cGamma, 'single');
      addBond(cGamma, cBeta, 'single');
      addBond(cBeta, caId, stereoKind);
      return;
    }

    if (code === 'Ala') {
      addZigzag(caId, caX, caY, dir, ['C'], stereoKind);
    } else if (code === 'Ser') {
      addZigzag(caId, caX, caY, dir, ['C', 'O'], stereoKind);
    } else if (code === 'Cys') {
      addZigzag(caId, caX, caY, dir, ['C', 'S'], stereoKind);
    } else if (code === 'Val') {
      const [cb] = addZigzag(caId, caX, caY, dir, ['C'], stereoKind);
      addFork(cb.id, cb.x, cb.y, caX, caY, 'C', 'single', 'C', 'single');
    } else if (code === 'Thr') {
      const [cb] = addZigzag(caId, caX, caY, dir, ['C'], stereoKind);
      addFork(cb.id, cb.x, cb.y, caX, caY, 'O', 'single', 'C', 'single');
    } else if (code === 'Leu') {
      const [cb, cg] = addZigzag(caId, caX, caY, dir, ['C', 'C'], stereoKind);
      addFork(cg.id, cg.x, cg.y, cb.x, cb.y, 'C', 'single', 'C', 'single');
    } else if (code === 'Ile') {
      const [cb] = addZigzag(caId, caX, caY, dir, ['C'], stereoKind);
      addBond(cb.id, addAtom('C', cb.x - hx, cb.y + dir * hy), 'single');
      const cg = addAtom('C', cb.x + hx, cb.y + dir * hy);
      addBond(cb.id, cg, 'single');
      addBond(cg, addAtom('C', cb.x + hx, cb.y + dir * (hy + L)), 'single');
    } else if (code === 'Met') {
      addZigzag(caId, caX, caY, dir, ['C', 'C', 'S', 'C'], stereoKind);
    } else if (code === 'Lys') {
      addZigzag(caId, caX, caY, dir, ['C', 'C', 'C', 'C', 'N'], stereoKind);
    } else if (code === 'Asp') {
      const [cb, cg] = addZigzag(caId, caX, caY, dir, ['C', 'C'], stereoKind);
      addFork(cg.id, cg.x, cg.y, cb.x, cb.y, 'O', 'double', 'O', 'single');
    } else if (code === 'Asn') {
      const [cb, cg] = addZigzag(caId, caX, caY, dir, ['C', 'C'], stereoKind);
      addFork(cg.id, cg.x, cg.y, cb.x, cb.y, 'O', 'double', 'N', 'single');
    } else if (code === 'Glu') {
      const [, cg, cd] = addZigzag(caId, caX, caY, dir, ['C', 'C', 'C'], stereoKind);
      addFork(cd.id, cd.x, cd.y, cg.x, cg.y, 'O', 'double', 'O', 'single');
    } else if (code === 'Gln') {
      const [, cg, cd] = addZigzag(caId, caX, caY, dir, ['C', 'C', 'C'], stereoKind);
      addFork(cd.id, cd.x, cd.y, cg.x, cg.y, 'O', 'double', 'N', 'single');
    } else if (code === 'Arg') {
      const [, , , ne, cz] = addZigzag(caId, caX, caY, dir, ['C', 'C', 'C', 'N', 'C'], stereoKind);
      addFork(cz.id, cz.x, cz.y, ne.x, ne.y, 'N', 'double', 'N', 'single');
    } else if (code === 'Phe' || code === 'Tyr' || code === 'His' || code === 'Trp') {
      // Adaptive Cα–Cβ–Cγ angle: keep exact 120° (60° from vertical) whenever collision-free,
      // and relax smoothly toward vertical only if a ring atom comes too close to existing atoms.
      const existingPts = atoms.map((a) => ({ x: a.x, y: a.y }));
      const [cb] = addZigzag(caId, caX, caY, dir, ['C'], stereoKind);
      const minClearance = L * 0.62;
      const candidateDegs = [60, 52, 46, 40, 36, 32, 26];

      const buildCandidate = (deg: number) => {
        const rad = (deg * Math.PI) / 180;
        const ux = -Math.sin(rad);
        const uy = dir * Math.cos(rad);
        const cgX = cb.x + ux * L;
        const cgY = cb.y + uy * L;
        const size: 5 | 6 = (code === 'Phe' || code === 'Tyr') ? 6 : 5;
        const R = L / (2 * Math.sin(Math.PI / size));
        const rCx = cgX + ux * R;
        const rCy = cgY + uy * R;
        const baseA = Math.atan2(cgY - rCy, cgX - rCx);
        const testPts: Array<{ x: number; y: number }> = [{ x: cgX, y: cgY }];
        for (let k = 1; k < size; k++) {
          const ang = baseA + (2 * Math.PI * k) / size;
          testPts.push({ x: rCx + R * Math.cos(ang), y: rCy + R * Math.sin(ang) });
        }
        if (code === 'Tyr') {
          testPts.push({ x: testPts[3].x + ux * L, y: testPts[3].y + uy * L });
        }
        let minDist = Infinity;
        for (const tp of testPts) {
          for (const ep of existingPts) {
            const d = Math.hypot(tp.x - ep.x, tp.y - ep.y);
            if (d < minDist) minDist = d;
          }
        }
        return { deg, ux, uy, cgX, cgY, minDist };
      };

      let chosen = buildCandidate(candidateDegs[0]);
      if (chosen.minDist < minClearance) {
        let best = chosen;
        for (let ci = 1; ci < candidateDegs.length; ci++) {
          const cand = buildCandidate(candidateDegs[ci]);
          if (cand.minDist >= minClearance) {
            chosen = cand;
            break;
          }
          if (cand.minDist > best.minDist) best = cand;
          chosen = best;
        }
      }

      const { ux, uy, cgX, cgY } = chosen;
      const cg = addAtom('C', cgX, cgY);
      addBond(cb.id, cg, 'single');
      if (code === 'Phe') {
        addRingAlong(cg, cgX, cgY, ux, uy, 6, ['C', 'C', 'C', 'C', 'C', 'C'], [0, 2, 4]);
      } else if (code === 'Tyr') {
        const verts = addRingAlong(cg, cgX, cgY, ux, uy, 6, ['C', 'C', 'C', 'C', 'C', 'C'], [0, 2, 4]);
        const para = verts[3];
        addBond(para.id, addAtom('O', para.x + ux * L, para.y + uy * L), 'single');
      } else if (code === 'His') {
        addRingAlong(cg, cgX, cgY, ux, uy, 5, ['C', 'N', 'C', 'N', 'C'], [1, 4]);
      } else {
        const pyr = addRingAlong(cg, cgX, cgY, ux, uy, 5, ['C', 'C', 'N', 'C', 'C'], [0, 3]);
        // Fuse benzene ring onto edge (pyr[3], pyr[4])
        const a3 = pyr[3];
        const a4 = pyr[4];
        const ex = a4.x - a3.x;
        const ey = a4.y - a3.y;
        const eLen = Math.hypot(ex, ey) || L;
        const mx = (a3.x + a4.x) / 2;
        const my = (a3.y + a4.y) / 2;
        // Outward normal away from pyr center
        const pcx = pyr.reduce((s, v) => s + v.x, 0) / 5;
        const pcy = pyr.reduce((s, v) => s + v.y, 0) / 5;
        let nx = -ey / eLen;
        let ny = ex / eLen;
        if (nx * (mx - pcx) + ny * (my - pcy) < 0) { nx = -nx; ny = -ny; }
        const bCx = mx + nx * (L * Math.cos(Math.PI / 6));
        const bCy = my + ny * (L * Math.cos(Math.PI / 6));
        const ang3 = Math.atan2(a3.y - bCy, a3.x - bCx);
        const ang4 = Math.atan2(a4.y - bCy, a4.x - bCx);
        let dAng = ang4 - ang3;
        while (dAng > Math.PI) dAng -= 2 * Math.PI;
        while (dAng < -Math.PI) dAng += 2 * Math.PI;
        const step = dAng > 0 ? -(Math.PI / 3) : Math.PI / 3;
        const b1 = addAtom('C', bCx + L * Math.cos(ang3 + step), bCy + L * Math.sin(ang3 + step));
        const b2 = addAtom('C', bCx + L * Math.cos(ang3 + 2 * step), bCy + L * Math.sin(ang3 + 2 * step));
        const b3 = addAtom('C', bCx + L * Math.cos(ang3 + 3 * step), bCy + L * Math.sin(ang3 + 3 * step));
        const b4 = addAtom('C', bCx + L * Math.cos(ang3 + 4 * step), bCy + L * Math.sin(ang3 + 4 * step));
        addBond(a3.id, b1, 'single');
        addBond(b1, b2, 'double');
        addBond(b2, b3, 'single');
        addBond(b3, b4, 'double');
        addBond(b4, a4.id, 'single');
      }
    }
  };

  let prevCarbId: string | null = null;
  for (let i = 0; i < codes3.length; i++) {
    const code = codes3[i];
    const isEven = i % 2 === 0;
    const baseX = i * 3 * hx;
    const nY = isEven ? 0 : -hy;
    const caY = isEven ? -hy : 0;
    const cY = isEven ? 0 : -hy;
    const caDir: -1 | 1 = isEven ? -1 : 1; // Cα side chain points up on even, down on odd
    const cDir: -1 | 1 = isEven ? 1 : -1;  // C=O points down on even, up on odd
    const nDir: -1 | 1 = isEven ? 1 : -1;  // N-H points down on even (valley), up on odd (peak)

    const nId = addAtom('N', baseX, nY);
    if (prevCarbId) addBond(prevCarbId, nId, 'single');

    // Explicit amide N-H bond at 120° outside the backbone angle (never between bonds)
    if (i > 0 && code !== 'Pro') {
      const hId = addAtom('H', baseX, nY + nDir * L);
      addBond(nId, hId, 'single');
    }

    const caX = baseX + hx;
    const caId = addAtom('C', caX, caY);
    addBond(nId, caId, 'single');

    attachSideChain(code, caId, caX, caY, caDir, nId, baseX, nY);

    const cX = baseX + 2 * hx;
    const cId = addAtom('C', cX, cY);
    addBond(caId, cId, 'single');

    const oId = addAtom('O', cX, cY + cDir * L);
    addBond(cId, oId, 'double');

    prevCarbId = cId;
  }

  // C-terminal -OH cap
  const lastEven = (codes3.length - 1) % 2 === 0;
  const ohX = (codes3.length - 1) * 3 * hx + 3 * hx;
  const ohY = lastEven ? -hy : 0;
  if (prevCarbId) {
    addBond(prevCarbId, addAtom('O', ohX, ohY), 'single');
  }

  return { atoms, bonds };
}
