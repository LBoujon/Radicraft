import { computeHoseCodes } from './nmrHoseDb.ts';
import {
  DEFAULT_VALENCE,
  REAL_ELEMENTS,
  type BondEdge,
  type CarbonylType,
  type MolGraph,
  type NmrAtom,
  type NmrDrawing,
} from './nmrTypes.ts';

export function bondOrderOf(kind: string): { order: number; aromatic: boolean } {
  switch (kind) {
    case 'double': return { order: 2, aromatic: false };
    case 'triple': return { order: 3, aromatic: false };
    case 'aromatic': return { order: 1.5, aromatic: true };
    default: return { order: 1, aromatic: false };
  }
}

export function buildMolGraph(drawing: NmrDrawing): MolGraph {
  const atoms = drawing.atoms;
  const n = atoms.length;
  const idToIdx = new Map<string, number>();
  atoms.forEach((a, i) => idToIdx.set(a.id, i));

  const adj: BondEdge[][] = Array.from({ length: n }, () => []);
  for (const bond of drawing.bonds) {
    if (bond.kind === 'hbond') continue;
    const u = idToIdx.get(bond.a);
    const v = idToIdx.get(bond.b);
    if (u === undefined || v === undefined || u === v) continue;
    const { order, aromatic } = bondOrderOf(bond.kind);
    adj[u].push({ to: v, order, aromatic, kind: bond.kind });
    adj[v].push({ to: u, order, aromatic, kind: bond.kind });
  }

  // Detect small rings (3..7) via bounded DFS from each vertex
  const ringKeys = new Set<string>();
  const rings: number[][] = [];
  for (let start = 0; start < n; start += 1) {
    const stack: number[][] = [[start]];
    while (stack.length) {
      const path = stack.pop()!;
      const cur = path[path.length - 1];
      if (path.length >= 7) continue;
      for (const edge of adj[cur]) {
        const nxt = edge.to;
        if (nxt === start && path.length >= 3) {
          const minIdx = Math.min(...path);
          if (minIdx !== start) continue;
          const rev = [path[0], ...path.slice(1).reverse()];
          const keyA = path.join(',');
          const keyB = rev.join(',');
          const key = keyA < keyB ? keyA : keyB;
          if (!ringKeys.has(key)) {
            ringKeys.add(key);
            rings.push([...path]);
          }
        } else if (nxt > start && !path.includes(nxt)) {
          stack.push([...path, nxt]);
        }
      }
    }
  }

  const ringSizes: number[][] = Array.from({ length: n }, () => []);
  const aromaticAtom = new Array<boolean>(n).fill(false);

  // Mark explicit aromatic bonds
  for (let i = 0; i < n; i += 1) {
    if (adj[i].some((e) => e.aromatic)) aromaticAtom[i] = true;
  }

  for (const ring of rings) {
    const size = ring.length;
    for (const v of ring) ringSizes[v].push(size);
  }

  // Detect Kekulé 6-membered aromatic rings and 5-membered heteroaromatics using a fixpoint loop
  // so fused bicyclic/polycyclic systems (naphthalene, quinoline, indole, benzofuran, carbazole, etc.)
  // are perceived identically regardless of which Kekulé resonance structure is drawn.
  const hasExoDouble = (v: number, ring: number[]): boolean => (
    adj[v].some((e) => (
      e.order >= 2
      && !ring.includes(e.to)
      && (atoms[e.to].element === 'O' || atoms[e.to].element === 'S' || ringSizes[e.to].length === 0)
    ))
  );
  let changed = true;
  let guard = 0;
  while (changed && guard < 6) {
    changed = false;
    guard += 1;
    for (const ring of rings) {
      const size = ring.length;
      if (ring.every((v) => aromaticAtom[v])) continue;

      if (size === 6) {
        if (ring.some((v) => hasExoDouble(v, ring))) continue;
        const allSp2ish = ring.every((v) => {
          const el = atoms[v].element;
          if (el !== 'C' && el !== 'N') return false;
          return aromaticAtom[v] || adj[v].some((e) => e.order >= 1.5 && ring.includes(e.to));
        });
        if (!allSp2ish) continue;
        let doubleCount = 0;
        let aromCount = 0;
        let effDoubleCount = 0;
        for (let i = 0; i < size; i += 1) {
          const v = ring[i];
          const nxt = ring[(i + 1) % size];
          const edge = adj[v].find((e) => e.to === nxt);
          if (!edge) continue;
          if (edge.order === 2) doubleCount += 1;
          if (edge.aromatic) aromCount += 1;
          if (edge.order === 2 || edge.aromatic || (aromaticAtom[v] && aromaticAtom[nxt])) {
            effDoubleCount += 1;
          }
        }
        if (doubleCount === 3 || aromCount >= 4 || (doubleCount >= 2 && effDoubleCount >= 3)) {
          for (const v of ring) {
            if (!aromaticAtom[v]) {
              aromaticAtom[v] = true;
              changed = true;
            }
          }
        }
      } else if (size === 5) {
        if (ring.some((v) => hasExoDouble(v, ring))) continue;
        let doubleCount = 0;
        let effDoubleCount = 0;
        let heteroDonor = false;
        let allValid = true;
        for (let i = 0; i < size; i += 1) {
          const v = ring[i];
          const nxt = ring[(i + 1) % size];
          const edge = adj[v].find((e) => e.to === nxt);
          if (edge && edge.order === 2) doubleCount += 1;
          if (edge && (edge.order === 2 || edge.aromatic || (aromaticAtom[v] && aromaticAtom[nxt]))) {
            effDoubleCount += 1;
          }
          const el = atoms[v].element;
          if (!['C', 'N', 'O', 'S'].includes(el)) { allValid = false; break; }
          const inRingDouble = adj[v].some((e) => (e.order >= 2 || e.aromatic) && ring.includes(e.to));
          if (!inRingDouble && (el === 'O' || el === 'S' || el === 'N')) {
            heteroDonor = true;
          } else if (!inRingDouble && !aromaticAtom[v]) {
            allValid = false;
          }
        }
        if (allValid && heteroDonor && (doubleCount === 2 || (doubleCount >= 1 && effDoubleCount >= 2))) {
          for (const v of ring) {
            if (!aromaticAtom[v]) {
              aromaticAtom[v] = true;
              changed = true;
            }
          }
        }
      }
    }
  }

  // Implicit hydrogen counts
  const implicitH = atoms.map((a, i) => {
    const el = a.element;
    if (el === 'H' || !REAL_ELEMENTS.has(el)) return 0;
    const baseVal = DEFAULT_VALENCE[el];
    if (baseVal === undefined) return 0;
    const charge = a.charge ?? 0;
    let effectiveVal = baseVal;
    if (el === 'C') effectiveVal = charge === 0 ? 4 : Math.max(0, 4 - Math.abs(charge));
    else if (el === 'N') effectiveVal = Math.max(0, 3 + charge);
    else if (el === 'O') effectiveVal = Math.max(0, 2 + charge);
    else if (el === 'S') {
      const bondSumRaw = adj[i].reduce((s, e) => s + (e.aromatic ? 1.5 : e.order), 0);
      effectiveVal = bondSumRaw > 4 ? 6 : bondSumRaw > 2 ? 4 : Math.max(0, 2 + charge);
    } else if (el === 'P') {
      const bondSumRaw = adj[i].reduce((s, e) => s + (e.aromatic ? 1.5 : e.order), 0);
      effectiveVal = bondSumRaw > 3 ? 5 : Math.max(0, 3 + charge);
    } else {
      effectiveVal = Math.max(0, baseVal + charge);
    }

    let bondOrderSum = 0;
    const hasArom = adj[i].some((e) => e.aromatic);
    if (hasArom) {
      // In explicit aromatic representation, aromatic ring bonds sum to ~3 for C/pyridine N
      const aromEdges = adj[i].filter((e) => e.aromatic).length;
      const nonAromSum = adj[i].filter((e) => !e.aromatic).reduce((s, e) => s + e.order, 0);
      bondOrderSum = aromEdges + (aromEdges >= 2 ? 1 : 0) + nonAromSum;
      if (el === 'N' && aromEdges >= 2 && adj[i].length === 2) {
        // Pyridine-like N has 0 H, pyrrole-like 5-ring N has 1 H
        const in5 = ringSizes[i].includes(5) && !ringSizes[i].includes(6);
        return in5 ? 1 : 0;
      }
      if ((el === 'O' || el === 'S') && aromEdges >= 2) return 0;
    } else {
      bondOrderSum = adj[i].reduce((s, e) => s + e.order, 0);
    }
    const radPenalty = a.radical ? 1 : 0;
    return Math.max(0, Math.round(effectiveVal - bondOrderSum - radPenalty));
  });

  const hybridization = atoms.map((a, i): 'sp' | 'sp2' | 'sp3' | 'other' => {
    const el = a.element;
    if (el !== 'C' && el !== 'N' && el !== 'O') return 'other';
    const hasTriple = adj[i].some((e) => e.order >= 3);
    const doubleCount = adj[i].filter((e) => e.order === 2).length;
    if (hasTriple || doubleCount >= 2) return 'sp';
    if (aromaticAtom[i] || doubleCount === 1) return 'sp2';
    return 'sp3';
  });

  return { atoms, adj, aromaticAtom, ringSizes, rings, implicitH, hybridization };
}

export function getExplicitHNeighbors(g: MolGraph, idx: number): number[] {
  return g.adj[idx].filter((e) => g.atoms[e.to].element === 'H').map((e) => e.to);
}

export function totalHOnAtom(g: MolGraph, idx: number): number {
  return g.implicitH[idx] + getExplicitHNeighbors(g, idx).length;
}

export function isCarbonylCarbon(g: MolGraph, idx: number): boolean {
  if (g.atoms[idx].element !== 'C' || g.aromaticAtom[idx]) return false;
  return g.adj[idx].some((e) => e.order === 2 && g.atoms[e.to].element === 'O');
}

export function isNitrileCarbon(g: MolGraph, idx: number): boolean {
  if (g.atoms[idx].element !== 'C') return false;
  return g.adj[idx].some((e) => e.order === 3 && g.atoms[e.to].element === 'N');
}

/** Detects 1,4- (para) or 1,2- (ortho) quinone 6-membered rings containing two C=O carbons and two C=C bonds. */
export function detectQuinoneKind(g: MolGraph, idx: number): 'para' | 'ortho' | null {
  for (const ring of g.rings) {
    if (ring.length !== 6 || !ring.includes(idx)) continue;
    const coPositions: number[] = [];
    let valid = true;
    for (let i = 0; i < 6; i += 1) {
      const v = ring[i];
      if (g.atoms[v].element !== 'C') { valid = false; break; }
      if (isCarbonylCarbon(g, v)) {
        coPositions.push(i);
      } else if (g.hybridization[v] !== 'sp2' && !g.aromaticAtom[v]) {
        valid = false;
        break;
      }
    }
    if (!valid || coPositions.length !== 2) continue;
    const d = Math.abs(coPositions[1] - coPositions[0]);
    const dist = Math.min(d, 6 - d);
    if (dist === 3) return 'para';
    if (dist === 1) return 'ortho';
  }
  return null;
}

/** Detects central cumulated allenic sp carbon (C=C=C). */
export function isAlleneCenter(g: MolGraph, idx: number): boolean {
  if (g.atoms[idx].element !== 'C') return false;
  const dblC = g.adj[idx].filter((e) => e.order === 2 && g.atoms[e.to].element === 'C');
  return dblC.length === 2;
}


export function classifyCarbonyl(g: MolGraph, cIdx: number): CarbonylType {
  const hCount = totalHOnAtom(g, cIdx);
  const singleNeighbors = g.adj[cIdx].filter((e) => e.order === 1 && g.atoms[e.to].element !== 'H');
  const oNeighbors = singleNeighbors.filter((e) => g.atoms[e.to].element === 'O');
  const nNeighbors = singleNeighbors.filter((e) => g.atoms[e.to].element === 'N');
  if (oNeighbors.length >= 2) return 'carbonate';
  if (oNeighbors.length === 1 && nNeighbors.length >= 1) return 'carbamate';
  if (nNeighbors.length >= 2) return 'urea';
  if (oNeighbors.length === 1) {
    const oIdx = oNeighbors[0].to;
    const oCarbonNeighbors = g.adj[oIdx].filter((e) => e.to !== cIdx && g.atoms[e.to].element !== 'H');
    return oCarbonNeighbors.length === 0 ? 'acid' : 'ester';
  }
  if (nNeighbors.length >= 1) return 'amide';
  if (hCount >= 1) return 'aldehyde';
  return 'ketone';
}

export function isSulfonylS(g: MolGraph, sIdx: number): boolean {
  if (g.atoms[sIdx].element !== 'S') return false;
  const dblO = g.adj[sIdx].filter((e) => e.order === 2 && g.atoms[e.to].element === 'O').length;
  return dblO >= 2;
}

export function isSulfoxideS(g: MolGraph, sIdx: number): boolean {
  if (g.atoms[sIdx].element !== 'S') return false;
  const dblO = g.adj[sIdx].filter((e) => e.order === 2 && g.atoms[e.to].element === 'O').length;
  return dblO === 1;
}

export function isBoronateB(g: MolGraph, bIdx: number): boolean {
  if (g.atoms[bIdx].element !== 'B') return false;
  return g.adj[bIdx].some((e) => g.atoms[e.to].element === 'O');
}

export function isBasicAliphaticAmineN(g: MolGraph, nIdx: number): boolean {
  if (g.atoms[nIdx].element !== 'N' || g.aromaticAtom[nIdx]) return false;
  if (isNitroNitrogen(g, nIdx) || isAmideNitrogen(g, nIdx)) return false;
  if (g.adj[nIdx].some((e) => isSulfonylS(g, e.to) || g.aromaticAtom[e.to])) return false;
  if (g.adj[nIdx].some((e) => e.order >= 2)) return false;
  return true;
}

export function isEsterOxygen(g: MolGraph, oIdx: number): boolean {
  if (g.atoms[oIdx].element !== 'O') return false;
  return g.adj[oIdx].some((e) => e.order === 1 && isCarbonylCarbon(g, e.to));
}

export function isAmideNitrogen(g: MolGraph, nIdx: number): boolean {
  if (g.atoms[nIdx].element !== 'N') return false;
  return g.adj[nIdx].some((e) => e.order === 1 && isCarbonylCarbon(g, e.to));
}

export function isNitroNitrogen(g: MolGraph, nIdx: number): boolean {
  if (g.atoms[nIdx].element !== 'N') return false;
  const oCount = g.adj[nIdx].filter((e) => g.atoms[e.to].element === 'O').length;
  return oCount >= 2;
}

export function isConjugatedToCarbonyl(g: MolGraph, idx: number): boolean {
  return g.adj[idx].some((e) => isCarbonylCarbon(g, e.to));
}

/**
 * Classifies a heavy-atom substituent attached to an aromatic ring for
 * additive ortho/meta/para chemical shift increments (in ppm relative to benzene).
 */

export function isPhosphonylP(g: MolGraph, pIdx: number): boolean {
  if (g.atoms[pIdx].element !== 'P') return false;
  return g.adj[pIdx].some((e) => e.order === 2 && (g.atoms[e.to].element === 'O' || g.atoms[e.to].element === 'S'));
}

export function isPhosphonateP(g: MolGraph, pIdx: number): boolean {
  if (!isPhosphonylP(g, pIdx)) return false;
  return g.adj[pIdx].some((e) => e.order === 1 && g.atoms[e.to].element === 'O');
}

/** Oxygen bonded to a phosphoryl P(=O) group (phosphonate or phosphate ester O-P(=O)). */
export function isPhosphorylOxygen(g: MolGraph, oIdx: number): boolean {
  return g.adj[oIdx].some((e) => e.order === 1 && g.atoms[e.to].element === 'P' && isPhosphonylP(g, e.to));
}

export function fmtSigned(val: number, digits: number): string {
  const s = Math.abs(val).toFixed(digits);
  return val >= 0 ? `+${s}` : `-${s}`;
}

export function describeSubstituent(g: MolGraph, parentIdx: number, subIdx: number): string {
  const el = g.atoms[subIdx].element;
  const subEdges = g.adj[subIdx].filter((e) => e.to !== parentIdx && g.atoms[e.to].element !== 'H');
  const hOnSub = totalHOnAtom(g, subIdx);
  if (el === 'C') {
    if (isCarbonylCarbon(g, subIdx)) {
      const cType = classifyCarbonyl(g, subIdx);
      if (cType === 'aldehyde') return '-CHO';
      if (cType === 'acid') return '-COOH';
      if (cType === 'ester') return '-COOR';
      if (cType === 'amide') return '-CONR₂';
      return '-COR';
    }
    if (isNitrileCarbon(g, subIdx)) return '-CN';
    const fCount = subEdges.filter((e) => g.atoms[e.to].element === 'F').length;
    if (fCount >= 3) return '-CF₃';
    if (fCount === 2) return '-CF₂R';
    if (g.aromaticAtom[subIdx]) return '-Ar';
    if (g.hybridization[subIdx] === 'sp2') return '-C=C';
    if (g.hybridization[subIdx] === 'sp') return '-C≡C';
    if (hOnSub >= 3) return '-CH₃';
    if (hOnSub === 2) return '-CH₂R';
    if (hOnSub === 1) return '-CHR₂';
    return '-CR₃';
  }
  if (el === 'O') {
    if (subEdges.length === 0) return '-OH';
    if (subEdges.some((e) => isCarbonylCarbon(g, e.to))) return '-OCOR';
    if (subEdges.length === 1 && g.atoms[subEdges[0].to].element === 'C' && totalHOnAtom(g, subEdges[0].to) >= 3) return '-OCH₃';
    if (subEdges.some((e) => g.aromaticAtom[e.to])) return '-OAr';
    return '-OR';
  }
  if (el === 'N') {
    if (isNitroNitrogen(g, subIdx)) return '-NO₂';
    if (subEdges.some((e) => isCarbonylCarbon(g, e.to))) return '-NHCOR';
    if (subEdges.length === 0) return '-NH₂';
    return '-NR₂';
  }
  if (el === 'P') {
    if (isPhosphonateP(g, subIdx)) return '-P(=O)(OR)₂';
    if (isPhosphonylP(g, subIdx)) return '-P(=O)R₂';
    return '-PR₂';
  }
  if (el === 'F' || el === 'Cl' || el === 'Br' || el === 'I') return `-${el}`;
  if (el === 'S') {
    if (isSulfonylS(g, subIdx)) {
      const hasN = subEdges.some((e) => g.atoms[e.to].element === 'N');
      return hasN ? '-SO₂NR₂' : '-SO₂R';
    }
    if (isSulfoxideS(g, subIdx)) return '-S(=O)R';
    return subEdges.length === 0 ? '-SH' : '-SR';
  }
  if (el === 'B') return isBoronateB(g, subIdx) ? '-B(OR)₂' : '-BR₂';
  if (el === 'Si') return '-SiR₃';
  return `-${el}`;
}

export function isKnownSubstituentElement(el: string): boolean {
  return ['C', 'O', 'N', 'F', 'Cl', 'Br', 'I', 'S', 'P', 'Si', 'B'].includes(el);
}

/**
 * Computes heteronuclear 19F and 31P couplings (both spin-1/2, 100% natural abundance)
 * for a target 13C or 1H parent atom using BFS topological distances (1 to 3 heavy-atom bonds).
 * Equivalent F/P atoms (same symmetry class and path length) merge into d/t/q multiplets.
 */

export function computeSymmetryClasses(g: MolGraph): string[] {
  const n = g.atoms.length;
  let labels = g.atoms.map((a, i) => {
    const r = [...g.ringSizes[i]].sort((x, y) => x - y).join('.');
    const deg = g.adj[i].filter((e) => g.atoms[e.to].element !== 'H').length;
    return `${a.element}|${g.hybridization[i]}|${g.aromaticAtom[i] ? 1 : 0}|h${totalHOnAtom(g, i)}|d${deg}|r${r}|q${a.charge ?? 0}`;
  });

  for (let iter = 0; iter < 4; iter += 1) {
    const next = labels.map((lbl, i) => {
      const nb = g.adj[i]
        .filter((e) => g.atoms[e.to].element !== 'H')
        .map((e) => `${(e.aromatic || (g.aromaticAtom[i] && g.aromaticAtom[e.to])) ? 'a' : e.order}:${labels[e.to]}`)
        .sort()
        .join(',');
      return `${lbl}(${nb})`;
    });
    // Compress strings into short stable tokens
    const map = new Map<string, string>();
    let seq = 0;
    labels = next.map((s) => {
      let id = map.get(s);
      if (!id) {
        id = `c${seq++}`;
        map.set(s, id);
      }
      return id;
    });
  }
  return labels;
}


export function isStereogenicCenter(g: MolGraph, idx: number, symClasses: string[]): boolean {
  if (g.atoms[idx].element !== 'C' || g.hybridization[idx] !== 'sp3') return false;
  if (g.adj[idx].some((e) => e.kind === 'wedge' || e.kind === 'hash')) return true;
  const heavyNb = g.adj[idx].filter((e) => g.atoms[e.to].element !== 'H');
  const hCount = totalHOnAtom(g, idx);
  if (hCount > 1) return false;
  const tokens = heavyNb.map((e) => symClasses[e.to]);
  if (hCount === 1) tokens.push('__H__');
  if (tokens.length !== 4) return false;
  return new Set(tokens).size === 4;
}

export function getHoseCodesForAtom(g: MolGraph, idx: number, maxSpheres = 4): string[] {
  return computeHoseCodes({
    elements: g.atoms.map((a) => a.element),
    hybridization: g.hybridization,
    aromatic: g.aromaticAtom,
    hCounts: g.atoms.map((_, i) => totalHOnAtom(g, i)),
    adj: g.adj,
  }, idx, maxSpheres);
}

/** Shortest graph distance within a given set of aromatic ring atoms. */
export function ringGraphDistance(g: MolGraph, allowed: Set<number>, start: number, target: number): number {
  if (start === target) return 0;
  const visited = new Set<number>([start]);
  const queue: Array<{ v: number; d: number }> = [{ v: start, d: 0 }];
  while (queue.length) {
    const { v, d } = queue.shift()!;
    for (const e of g.adj[v]) {
      if (!allowed.has(e.to) || visited.has(e.to)) continue;
      if (e.to === target) return d + 1;
      visited.add(e.to);
      queue.push({ v: e.to, d: d + 1 });
    }
  }
  return 99;
}

/**
 * Exact experimental base shifts for common heterocycles and fused aromatics (CDCl3).
 */

export function isHeteroSp3Carbon(g: MolGraph, idx: number): boolean {
  return g.adj[idx].some((e) => ['O', 'N', 'F', 'Cl', 'Br', 'S'].includes(g.atoms[e.to].element));
}

export function isDiastereotopicCH2(g: MolGraph, idx: number, symClasses: string[]): boolean {
  if (g.atoms[idx].element !== 'C' || g.hybridization[idx] !== 'sp3') return false;
  if (totalHOnAtom(g, idx) !== 2) return false;
  return g.adj[idx].some((e) => isStereogenicCenter(g, e.to, symClasses));
}


export function detectAlkeneTrans(
  atoms: NmrAtom[],
  c1: number,
  c2: number,
  s1: number | undefined,
  s2: number | undefined,
): boolean | null {
  if (s1 === undefined || s2 === undefined) return null;
  const a1 = atoms[c1];
  const a2 = atoms[c2];
  const p1 = atoms[s1];
  const p2 = atoms[s2];
  const dx = a2.x - a1.x;
  const dy = a2.y - a1.y;
  if (Math.hypot(dx, dy) < 1e-4) return null;
  const cross1 = dx * (p1.y - a1.y) - dy * (p1.x - a1.x);
  const cross2 = dx * (p2.y - a1.y) - dy * (p2.x - a1.x);
  if (Math.abs(cross1) < 1e-3 || Math.abs(cross2) < 1e-3) return null;
  return cross1 * cross2 < 0;
}

