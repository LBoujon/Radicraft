import { NMR_SOLVENTS, type NmrSolvent } from './nmrHoseDb.ts';
import type { MolGraph, NmrCoupling, NmrNucleus, NmrPhMode } from './nmrTypes.ts';
import {
  classifyCarbonyl,
  describeSubstituent,
  detectQuinoneKind,
  fmtSigned,
  isAmideNitrogen,
  isBoronateB,
  isCarbonylCarbon,
  isConjugatedToCarbonyl,
  isEsterOxygen,
  isHeteroSp3Carbon,
  isNitrileCarbon,
  isNitroNitrogen,
  isPhosphonateP,
  isPhosphonylP,
  isPhosphorylOxygen,
  isSulfoxideS,
  isSulfonylS,
  ringGraphDistance,
  totalHOnAtom,
} from './nmrMolGraph.ts';

export function aromaticSubIncrements(g: MolGraph, ringAtomIdx: number, subIdx: number): {
  hOrtho: number; hMeta: number; hPara: number;
  cIpso: number; cOrtho: number; cMeta: number; cPara: number;
} {
  const el = g.atoms[subIdx].element;
  const subEdges = g.adj[subIdx].filter((e) => e.to !== ringAtomIdx && g.atoms[e.to].element !== 'H');
  const hOnSub = totalHOnAtom(g, subIdx);

  if (el === 'C') {
    if (isCarbonylCarbon(g, subIdx)) {
      const cType = classifyCarbonyl(g, subIdx);
      if (cType === 'aldehyde') {
        return { hOrtho: 0.56, hMeta: 0.22, hPara: 0.29, cIpso: 8.6, cOrtho: 1.3, cMeta: 0.6, cPara: 5.5 };
      }
      if (cType === 'acid' || cType === 'ester') {
        return { hOrtho: 0.71, hMeta: 0.11, hPara: 0.21, cIpso: 2.1, cOrtho: 1.5, cMeta: 0.0, cPara: 5.1 };
      }
      if (cType === 'amide') {
        return { hOrtho: 0.61, hMeta: 0.10, hPara: 0.17, cIpso: 5.0, cOrtho: -1.2, cMeta: 0.0, cPara: 3.4 };
      }
      // ketone
      return { hOrtho: 0.62, hMeta: 0.14, hPara: 0.21, cIpso: 9.1, cOrtho: 0.1, cMeta: 0.0, cPara: 4.2 };
    }
    if (isNitrileCarbon(g, subIdx)) {
      return { hOrtho: 0.36, hMeta: 0.18, hPara: 0.28, cIpso: -15.4, cOrtho: 3.6, cMeta: 0.6, cPara: 3.9 };
    }
    if (subEdges.filter((e) => g.atoms[e.to].element === 'F').length >= 3) {
      return { hOrtho: 0.32, hMeta: 0.14, hPara: 0.20, cIpso: 2.6, cOrtho: -3.3, cMeta: 0.5, cPara: 3.2 };
    }
    if (g.hybridization[subIdx] === 'sp2' && g.aromaticAtom[subIdx]) {
      // biphenyl / aryl
      return { hOrtho: 0.37, hMeta: 0.20, hPara: 0.10, cIpso: 13.1, cOrtho: -1.1, cMeta: 0.4, cPara: -1.2 };
    }
    if (g.hybridization[subIdx] === 'sp2') {
      // vinyl
      return { hOrtho: 0.06, hMeta: -0.03, hPara: -0.09, cIpso: 9.5, cOrtho: -2.0, cMeta: 0.2, cPara: -0.5 };
    }
    if (g.hybridization[subIdx] === 'sp') {
      // ethynyl
      return { hOrtho: 0.15, hMeta: -0.02, hPara: -0.01, cIpso: -6.1, cOrtho: 3.8, cMeta: 0.4, cPara: -0.2 };
    }
    // alkyl (CH3 vs longer)
    if (hOnSub >= 3) {
      return { hOrtho: -0.20, hMeta: -0.12, hPara: -0.22, cIpso: 8.9, cOrtho: 0.7, cMeta: -0.1, cPara: -2.9 };
    }
    return { hOrtho: -0.14, hMeta: -0.06, hPara: -0.17, cIpso: 15.6, cOrtho: -0.4, cMeta: 0.0, cPara: -2.6 };
  }
  if (el === 'O') {
    if (subEdges.length === 0) {
      // -OH
      return { hOrtho: -0.56, hMeta: -0.12, hPara: -0.45, cIpso: 26.9, cOrtho: -12.7, cMeta: 1.4, cPara: -7.3 };
    }
    if (subEdges.some((e) => isCarbonylCarbon(g, e.to))) {
      // -OCOR
      return { hOrtho: -0.25, hMeta: 0.03, hPara: -0.13, cIpso: 23.0, cOrtho: -6.4, cMeta: 1.3, cPara: -2.3 };
    }
    // -OR
    return { hOrtho: -0.37, hMeta: -0.09, hPara: -0.44, cIpso: 31.4, cOrtho: -14.4, cMeta: 1.0, cPara: -7.7 };
  }
  if (el === 'N') {
    if (isNitroNitrogen(g, subIdx)) {
      return { hOrtho: 0.95, hMeta: 0.26, hPara: 0.38, cIpso: 20.0, cOrtho: -4.8, cMeta: 0.9, cPara: 5.8 };
    }
    if (subEdges.some((e) => isCarbonylCarbon(g, e.to))) {
      // -NHCOR
      return { hOrtho: 0.12, hMeta: -0.07, hPara: -0.28, cIpso: 11.1, cOrtho: -9.9, cMeta: 0.2, cPara: -5.6 };
    }
    if (subEdges.length === 0) {
      // -NH2
      return { hOrtho: -0.75, hMeta: -0.25, hPara: -0.65, cIpso: 18.0, cOrtho: -13.3, cMeta: 0.9, cPara: -9.8 };
    }
    // -NR2 / -NHR
    return { hOrtho: -0.66, hMeta: -0.18, hPara: -0.67, cIpso: 22.6, cOrtho: -15.6, cMeta: 1.0, cPara: -11.5 };
  }
  if (el === 'F') return { hOrtho: -0.29, hMeta: -0.02, hPara: -0.23, cIpso: 34.8, cOrtho: -12.9, cMeta: 1.4, cPara: -4.5 };
  if (el === 'Cl') return { hOrtho: 0.03, hMeta: -0.02, hPara: -0.09, cIpso: 6.2, cOrtho: 0.4, cMeta: 1.3, cPara: -1.9 };
  if (el === 'Br') return { hOrtho: 0.18, hMeta: -0.08, hPara: -0.04, cIpso: -5.5, cOrtho: 3.4, cMeta: 1.7, cPara: -1.6 };
  if (el === 'I') return { hOrtho: 0.39, hMeta: -0.21, hPara: 0.00, cIpso: -32.2, cOrtho: 9.9, cMeta: 2.6, cPara: -1.4 };
  if (el === 'S') {
    if (isSulfonylS(g, subIdx)) {
      // -SO2R / -SO2NR2 (sulfone / sulfonamide: strong meta-directing EWG)
      return { hOrtho: 0.62, hMeta: 0.24, hPara: 0.28, cIpso: 12.5, cOrtho: -0.8, cMeta: 1.0, cPara: 4.8 };
    }
    if (isSulfoxideS(g, subIdx)) {
      return { hOrtho: 0.38, hMeta: 0.16, hPara: 0.18, cIpso: 17.2, cOrtho: -4.2, cMeta: 0.9, cPara: 2.5 };
    }
    return { hOrtho: -0.08, hMeta: -0.16, hPara: -0.22, cIpso: 10.2, cOrtho: -1.8, cMeta: 0.4, cPara: -3.6 };
  }
  if (el === 'B') {
    if (isBoronateB(g, subIdx)) {
      return { hOrtho: 0.55, hMeta: 0.08, hPara: 0.16, cIpso: 4.8, cOrtho: 6.5, cMeta: -0.5, cPara: 2.8 };
    }
    return { hOrtho: 0.42, hMeta: 0.05, hPara: 0.12, cIpso: 6.0, cOrtho: 5.5, cMeta: -0.4, cPara: 2.2 };
  }
  if (el === 'P') {
    const isOx = isPhosphonylP(g, subIdx);
    return isOx
      ? { hOrtho: 0.52, hMeta: 0.14, hPara: 0.22, cIpso: -0.2, cOrtho: 3.3, cMeta: 0.0, cPara: 3.8 }
      : { hOrtho: 0.06, hMeta: -0.02, hPara: -0.04, cIpso: 8.8, cOrtho: 5.2, cMeta: 0.1, cPara: 0.2 };
  }
  return { hOrtho: 0, hMeta: 0, hPara: 0, cIpso: 0, cOrtho: 0, cMeta: 0, cPara: 0 };
}


export function computeHeteronuclearCouplings(
  g: MolGraph,
  idx: number,
  symClasses: string[],
  nucleus: NmrNucleus,
): NmrCoupling[] {
  const maxHeavyDist = 3;
  const dist = new Map<number, number>([[idx, 0]]);
  const parent = new Map<number, number>();
  const queue: number[] = [idx];

  while (queue.length > 0) {
    const u = queue.shift()!;
    const d = dist.get(u)!;
    if (d >= maxHeavyDist) continue;
    for (const e of g.adj[u]) {
      const v = e.to;
      if (g.atoms[v].element === 'H' || dist.has(v)) continue;
      dist.set(v, d + 1);
      parent.set(v, u);
      queue.push(v);
    }
  }

  // Group heteronuclear partners by (partnerNucleus, symmetryClass, pathLength)
  type HeteroGroup = {
    partnerNucleus: '19F' | '31P';
    pathLength: number;
    couplingSum: number;
    count: number;
  };
  const groups = new Map<string, HeteroGroup>();

  for (const [xIdx, d] of dist.entries()) {
    if (d === 0) continue;
    const xEl = g.atoms[xIdx].element;
    if (xEl !== 'F' && xEl !== 'P') continue;

    let jHz = 0;
    let pathLength = d;
    const partnerNucleus: '19F' | '31P' = xEl === 'F' ? '19F' : '31P';

    if (nucleus === '13C') {
      pathLength = d;
      if (xEl === 'F') {
        if (d === 1) {
          const fOnC = g.adj[idx].filter((e) => g.atoms[e.to].element === 'F').length;
          if (fOnC >= 3) jHz = 272.0; // -CF3
          else if (g.aromaticAtom[idx]) jHz = 245.0; // Ar-F
          else if (g.hybridization[idx] === 'sp2') jHz = 290.0; // =CF-
          else if (fOnC === 2) jHz = 240.0; // -CF2-
          else jHz = 170.0; // C(sp3)-F
        } else if (d === 2) {
          const mid = parent.get(xIdx)!;
          const fOnMid = g.adj[mid].filter((e) => g.atoms[e.to].element === 'F').length;
          if (fOnMid >= 3) jHz = 32.0; // C-CF3
          else if (g.aromaticAtom[idx] && g.aromaticAtom[mid]) jHz = 21.0; // Ar ortho-F
          else jHz = 20.0; // aliphatic 2J(C,F)
        } else if (d === 3) {
          const mid2 = parent.get(xIdx)!;
          const mid1 = parent.get(mid2);
          const fOnMid2 = g.adj[mid2].filter((e) => g.atoms[e.to].element === 'F').length;
          if (fOnMid2 >= 3) jHz = 3.8; // Ar ortho to CF3 / beta to CF3
          else if (g.aromaticAtom[idx] && mid1 !== undefined && g.aromaticAtom[mid1] && g.aromaticAtom[mid2]) jHz = 7.8; // Ar meta-F
          else jHz = 5.0; // aliphatic 3J(C,F)
        }
      } else {
        // 31P on 13C{1H}
        const isPhosOx = isPhosphonylP(g, xIdx);
        const isPhosEst = isPhosphonateP(g, xIdx);
        if (d === 1) {
          if (isPhosEst || isPhosOx) {
            jHz = g.aromaticAtom[idx] || g.hybridization[idx] === 'sp2' ? 178.0 : 144.0;
          } else {
            jHz = g.aromaticAtom[idx] || g.hybridization[idx] === 'sp2' ? 20.0 : 14.0;
          }
        } else if (d === 2) {
          const mid = parent.get(xIdx)!;
          if (g.atoms[mid].element === 'O') jHz = 6.5; // C-O-P(=O)
          else if (g.aromaticAtom[idx] && g.aromaticAtom[mid]) jHz = isPhosOx ? 10.2 : 12.0;
          else jHz = isPhosOx ? 8.5 : 10.0;
        } else if (d === 3) {
          const mid2 = parent.get(xIdx)!;
          const mid1 = parent.get(mid2);
          if (mid1 !== undefined && g.atoms[mid2].element === 'O') jHz = 6.0; // C-C-O-P(=O)
          else if (g.aromaticAtom[idx] && mid1 !== undefined && g.aromaticAtom[mid1] && g.aromaticAtom[mid2]) jHz = isPhosOx ? 14.5 : 7.0;
          else jHz = isPhosOx ? 11.0 : 7.5;
        }
      }
    } else {
      // 1H (attached to heavy atom idx -> nJ = (d + 1) bonds)
      pathLength = d + 1;
      if (xEl === 'F') {
        if (d === 1) {
          // 2J(H,F) geminal (~47 Hz)
          jHz = g.hybridization[idx] === 'sp2' ? 84.0 : 47.0;
        } else if (d === 2) {
          const mid = parent.get(xIdx)!;
          const fOnMid = g.adj[mid].filter((e) => g.atoms[e.to].element === 'F').length;
          if (g.aromaticAtom[idx] && g.aromaticAtom[mid]) jHz = 8.5; // Ar ortho-F 3J(H,F)
          else if (g.hybridization[idx] === 'sp2' && g.hybridization[mid] === 'sp2') jHz = 20.0;
          else if (fOnMid >= 3) jHz = 10.5; // H-C-CF3
          else jHz = 18.0; // aliphatic 3J(H,F)
        } else if (d === 3) {
          const mid2 = parent.get(xIdx)!;
          const mid1 = parent.get(mid2);
          if (g.aromaticAtom[idx] && mid1 !== undefined && g.aromaticAtom[mid1] && g.aromaticAtom[mid2]) {
            jHz = 5.5; // Ar meta-F 4J(H,F)
          }
          // Aliphatic 4J(H,F) is typically < 1 Hz and omitted
        }
      } else {
        // 31P on 1H
        const isPhosOx = isPhosphonylP(g, xIdx);
        if (d === 1) {
          // 2J(H,P): ~10-18 Hz
          jHz = isPhosOx ? 17.0 : 12.0;
        } else if (d === 2) {
          // 3J(H,P): ~8-15 Hz
          const mid = parent.get(xIdx)!;
          if (g.atoms[mid].element === 'O') jHz = 10.8; // P(=O)-O-CHn
          else if (g.aromaticAtom[idx] && g.aromaticAtom[mid]) jHz = isPhosOx ? 13.0 : 8.5;
          else jHz = isPhosOx ? 14.0 : 11.0;
        }
      }
    }

    if (jHz <= 0) continue;
    const key = `${partnerNucleus}|${symClasses[xIdx]}|${pathLength}`;
    const existing = groups.get(key);
    if (existing) {
      existing.couplingSum += jHz;
      existing.count += 1;
    } else {
      groups.set(key, { partnerNucleus, pathLength, couplingSum: jHz, count: 1 });
    }
  }

  return Array.from(groups.values())
    .map((grp): NmrCoupling => ({
      coupling: Number((grp.couplingSum / grp.count).toFixed(1)),
      multiplicity: multLetterForCount(grp.count),
      pathLength: grp.pathLength,
      partnerNucleus: grp.partnerNucleus,
    }))
    .filter((j) => Boolean(j.multiplicity))
    .sort((a, b) => b.coupling - a.coupling);
}

/**
 * Computes topological equivalence classes (simplified Weisfeiler-Lehman refinement)
 * so symmetry-equivalent carbons or protons merge cleanly.
 */

export function shooleryIncrementH(g: MolGraph, parentIdx: number, nbIdx: number): number {
  const el = g.atoms[nbIdx].element;
  const nbHeavy = g.adj[nbIdx].filter((e) => e.to !== parentIdx && g.atoms[e.to].element !== 'H');

  if (el === 'O') {
    if (nbHeavy.length === 0) return 2.32; // -OH
    if (isEsterOxygen(g, nbIdx)) return 2.95; // -OCOR
    if (isPhosphorylOxygen(g, nbIdx)) return 2.82; // -OP(=O)(OR)n (phosphonate/phosphate ester)
    if (nbHeavy.some((e) => g.aromaticAtom[e.to])) return 2.50; // -OAr (anisole ~3.79, phenetole ~4.03)
    return 2.25; // -OR
  }
  if (el === 'N') {
    if (isNitroNitrogen(g, nbIdx)) return 3.30; // -NO2
    if (g.aromaticAtom[nbIdx]) return 2.85; // heteroaryl N-R (N-Me-pyrrole 3.66, N-Me-imidazole 3.70, N-Me-indole 3.76, caffeine N7 4.00)
    if (isAmideNitrogen(g, nbIdx)) {
      const coCount = nbHeavy.filter((e) => g.atoms[e.to].element === 'C' && isCarbonylCarbon(g, e.to)).length;
      const hasAromaticN = nbHeavy.some((e) => g.aromaticAtom[e.to]);
      if (coCount >= 2 || hasAromaticN) return 2.50; // imide / cyclic acylurea / N-aryl amide (caffeine N1/N3 3.41/3.59, N-Me-acetanilide 3.27)
      return 2.25; // -NCOR
    }
    if (nbHeavy.some((e) => g.aromaticAtom[e.to])) return 2.05; // -NArR (N,N-dimethylaniline 2.94, N-methylaniline 2.83)
    if (nbHeavy.length === 0) return 1.55; // -NH2
    return 1.48; // -NR2
  }
  if (el === 'F') return 3.30;
  if (el === 'Cl') return 2.35;
  if (el === 'Br') return 2.15;
  if (el === 'I') return 1.95;
  if (el === 'S') {
    if (isSulfonylS(g, nbIdx)) return 2.16; // -SO2R / -SO2NR2 (methyl sulfone ~3.02 ppm)
    if (isSulfoxideS(g, nbIdx)) return 1.74; // -S(=O)R (DMSO ~2.60 ppm)
    return 1.45;
  }
  if (el === 'B') return -0.15;
  if (el === 'P') return isPhosphonylP(g, nbIdx) ? 0.58 : 0.25;
  if (el === 'Si') return -0.60;
  if (el === 'C') {
    if (isCarbonylCarbon(g, nbIdx)) {
      const cType = classifyCarbonyl(g, nbIdx);
      if (cType === 'aldehyde') return 1.15;
      if (cType === 'acid' || cType === 'ester' || cType === 'carbamate') return 1.20;
      if (cType === 'amide' || cType === 'urea') return 1.18;
      return 1.28; // ketone (matches butan-2-one CH3CO ~2.14 ppm)
    }
    if (isNitrileCarbon(g, nbIdx)) return 1.25;
    if (g.aromaticAtom[nbIdx]) return 1.42; // benzylic
    if (g.hybridization[nbIdx] === 'sp2') return 0.90; // allylic
    if (g.hybridization[nbIdx] === 'sp') return 1.05; // propargylic
    // Plain alkyl carbon: small β effect if electronegative group sits on it.
    // Attenuate β-heteroatom deshielding when parent is an α-hetero CH2 next to a branched β-carbon
    // (e.g. X-CH2-CH(OH)-R) to avoid double-counting inductive shift and colliding with CH(OH).
    const parentHasAlphaHetero = g.adj[parentIdx].some((e) => (
      e.to !== nbIdx && ['O', 'N', 'F', 'Cl', 'Br', 'I'].includes(g.atoms[e.to].element)
    ));
    const betaIsBranched = nbHeavy.filter((e) => g.atoms[e.to].element === 'C').length >= 1;
    const damp = parentHasAlphaHetero && betaIsBranched && totalHOnAtom(g, parentIdx) === 2 ? 0.22 : 1.0;
    let beta = 0.08;
    for (const bEdge of nbHeavy) {
      const bEl = g.atoms[bEdge.to].element;
      if (bEl === 'O') beta += (isEsterOxygen(g, bEdge.to) ? 0.42 : 0.28) * damp;
      else if (bEl === 'N') beta += (isNitroNitrogen(g, bEdge.to) ? 0.65 : 0.18) * damp;
      else if (bEl === 'Cl' || bEl === 'Br' || bEl === 'F') beta += 0.36 * damp;
      else if (bEl === 'C' && isCarbonylCarbon(g, bEdge.to)) beta += 0.25;
      else if (bEl === 'C' && g.aromaticAtom[bEdge.to]) beta += 0.22;
    }
    return beta;
  }
  return 0.0;
}

export function alkeneSubIncrementsH(g: MolGraph, selfIdx: number, subIdx: number): {
  gem: number; cis: number; trans: number;
} {
  const el = g.atoms[subIdx].element;
  if (el === 'C') {
    if (isCarbonylCarbon(g, subIdx)) {
      const cType = classifyCarbonyl(g, subIdx);
      if (cType === 'aldehyde') return { gem: 1.02, cis: 0.95, trans: 1.17 };
      if (cType === 'acid') return { gem: 0.80, cis: 0.98, trans: 0.32 };
      if (cType === 'ester') return { gem: 0.78, cis: 1.01, trans: 0.46 };
      if (cType === 'amide') return { gem: 1.37, cis: 0.98, trans: 0.46 };
      return { gem: 1.10, cis: 1.12, trans: 0.87 };
    }
    if (isNitrileCarbon(g, subIdx)) return { gem: 0.27, cis: 0.75, trans: 0.55 };
    if (g.aromaticAtom[subIdx]) return { gem: 1.38, cis: 0.36, trans: -0.07 };
    if (g.hybridization[subIdx] === 'sp2') return { gem: 1.00, cis: -0.08, trans: -0.07 };
    if (g.hybridization[subIdx] === 'sp') return { gem: 0.47, cis: 0.38, trans: 0.12 };
    // Check if alkyl bears O/Cl/Br
    const hasEwg = g.adj[subIdx].some((e) => e.to !== selfIdx && ['O', 'N', 'Cl', 'Br', 'F'].includes(g.atoms[e.to].element));
    return hasEwg
      ? { gem: 0.64, cis: 0.02, trans: -0.05 }
      : { gem: 0.45, cis: -0.22, trans: -0.28 };
  }
  if (el === 'O') {
    return isEsterOxygen(g, subIdx)
      ? { gem: 2.09, cis: -0.40, trans: -0.67 }
      : { gem: 1.22, cis: -1.07, trans: -1.21 };
  }
  if (el === 'N') {
    return isNitroNitrogen(g, subIdx)
      ? { gem: 1.87, cis: 1.30, trans: 0.62 }
      : { gem: 0.80, cis: -1.26, trans: -1.21 };
  }
  if (el === 'Cl') return { gem: 1.08, cis: 0.18, trans: 0.13 };
  if (el === 'Br') return { gem: 1.07, cis: 0.45, trans: 0.55 };
  if (el === 'I') return { gem: 1.14, cis: 0.81, trans: 0.88 };
  if (el === 'F') return { gem: 1.54, cis: -0.40, trans: -1.02 };
  if (el === 'S') return { gem: 1.11, cis: -0.29, trans: -0.13 };
  return { gem: 0, cis: 0, trans: 0 };
}


export function lookupHeteroOrFusedBase(
  g: MolGraph,
  idx: number,
  nucleus: NmrNucleus,
): { delta: number; label: string; js?: NmrCoupling[]; ringNodes: number[] } | null {
  const aromRings = g.rings.filter((r) => r.every((v) => g.aromaticAtom[v]));
  const containing = aromRings.filter((r) => r.includes(idx));
  if (containing.length === 0) return null;

  const rings6 = aromRings.filter((r) => r.length === 6);
  const rings5 = aromRings.filter((r) => r.length === 5);

  // Check fused 6+6 systems (naphthalene, quinoline)
  for (const rA of rings6) {
    if (!rA.includes(idx)) continue;
    for (const rB of rings6) {
      if (rA === rB) continue;
      const shared = rA.filter((v) => rB.includes(v));
      if (shared.length !== 2) continue;
      const fusedSet = new Set([...rA, ...rB]);
      const fusedNodes = Array.from(fusedSet);
      const nAtoms = fusedNodes.filter((v) => g.atoms[v].element === 'N');
      const isBridge = shared.includes(idx);

      if (nAtoms.length === 0) {
        // Naphthalene
        if (isBridge) return nucleus === '13C' ? { delta: 133.5, label: 'C(Naph)', ringNodes: fusedNodes } : null;
        const dBridge = Math.min(ringGraphDistance(g, fusedSet, idx, shared[0]), ringGraphDistance(g, fusedSet, idx, shared[1]));
        if (dBridge === 1) {
          return nucleus === '1H'
            ? { delta: 7.84, label: 'Naph-α', js: [{ coupling: 8.2, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes }
            : { delta: 127.9, label: 'C-α(Naph)', ringNodes: fusedNodes };
        }
        return nucleus === '1H'
          ? { delta: 7.48, label: 'Naph-β', js: [{ coupling: 7.6, multiplicity: 't', pathLength: 3 }], ringNodes: fusedNodes }
          : { delta: 125.8, label: 'C-β(Naph)', ringNodes: fusedNodes };
      }

      if (nAtoms.length === 1) {
        // Quinoline
        const nIdx = nAtoms[0];
        const dN = ringGraphDistance(g, fusedSet, idx, nIdx);
        const inPyridineRing = rA.includes(nIdx);
        if (inPyridineRing && !isBridge) {
          if (dN === 1) {
            return nucleus === '1H'
              ? { delta: 8.91, label: 'Quin-2', js: [{ coupling: 4.2, multiplicity: 'd', pathLength: 3 }, { coupling: 1.7, multiplicity: 'd', pathLength: 4 }], ringNodes: fusedNodes }
              : { delta: 150.3, label: 'C2(Quin)', ringNodes: fusedNodes };
          }
          if (dN === 2) {
            return nucleus === '1H'
              ? { delta: 7.39, label: 'Quin-3', js: [{ coupling: 8.3, multiplicity: 'd', pathLength: 3 }, { coupling: 4.2, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes }
              : { delta: 121.0, label: 'C3(Quin)', ringNodes: fusedNodes };
          }
          return nucleus === '1H'
            ? { delta: 8.15, label: 'Quin-4', js: [{ coupling: 8.3, multiplicity: 'd', pathLength: 3 }, { coupling: 1.5, multiplicity: 'd', pathLength: 4 }], ringNodes: fusedNodes }
            : { delta: 136.0, label: 'C4(Quin)', ringNodes: fusedNodes };
        }
        if (isBridge) {
          const nextToN = g.adj[idx].some((e) => e.to === nIdx);
          return nucleus === '13C'
            ? { delta: nextToN ? 148.3 : 128.3, label: 'C(Quin)', ringNodes: fusedNodes }
            : null;
        }
        // Benzene ring side of quinoline
        const dBridge = Math.min(ringGraphDistance(g, fusedSet, idx, shared[0]), ringGraphDistance(g, fusedSet, idx, shared[1]));
        if (dN === 2) return nucleus === '1H' ? { delta: 8.11, label: 'Quin-8', js: [{ coupling: 8.4, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes } : { delta: 129.4, label: 'C8(Quin)', ringNodes: fusedNodes };
        if (dBridge === 1) return nucleus === '1H' ? { delta: 7.81, label: 'Quin-5', js: [{ coupling: 8.1, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes } : { delta: 127.7, label: 'C5(Quin)', ringNodes: fusedNodes };
        return nucleus === '1H'
          ? { delta: 7.62, label: 'Quin-Ar', js: [{ coupling: 7.5, multiplicity: 't', pathLength: 3 }], ringNodes: fusedNodes }
          : { delta: 127.9, label: 'C(Quin)', ringNodes: fusedNodes };
      }
      if (nAtoms.length === 2) {
        // Quinoxaline (1,4-diazanaphthalene) & Quinazoline (1,3-diazanaphthalene)
        const nInSameRing = nAtoms.every((nv) => rA.includes(nv)) || nAtoms.every((nv) => rB.includes(nv));
        if (nInSameRing) {
          const dNN = ringGraphDistance(g, fusedSet, nAtoms[0], nAtoms[1]);
          const inHetRing = rA.includes(nAtoms[0]) && rA.includes(nAtoms[1]);
          if (isBridge) {
            const adjN = g.adj[idx].some((e) => nAtoms.includes(e.to));
            return nucleus === '13C'
              ? { delta: dNN === 3 ? 143.0 : (adjN ? 150.0 : 124.9), label: dNN === 3 ? 'C(Qnx)' : 'C(Qnz)', ringNodes: fusedNodes }
              : null;
          }
          if (inHetRing) {
            if (dNN === 3) {
              // Quinoxaline C2/C3
              return nucleus === '1H'
                ? { delta: 8.85, label: 'Qnx-2/3', js: [], ringNodes: fusedNodes }
                : { delta: 145.0, label: 'C2/3(Qnx)', ringNodes: fusedNodes };
            }
            // Quinazoline C2 (between 2 N) vs C4 (next to 1 N)
            const adjNCount = g.adj[idx].filter((e) => nAtoms.includes(e.to)).length;
            if (adjNCount === 2) {
              return nucleus === '1H'
                ? { delta: 9.29, label: 'Qnz-2', js: [], ringNodes: fusedNodes }
                : { delta: 155.4, label: 'C2(Qnz)', ringNodes: fusedNodes };
            }
            return nucleus === '1H'
              ? { delta: 9.38, label: 'Qnz-4', js: [], ringNodes: fusedNodes }
              : { delta: 160.2, label: 'C4(Qnz)', ringNodes: fusedNodes };
          }
          const dBridge = Math.min(ringGraphDistance(g, fusedSet, idx, shared[0]), ringGraphDistance(g, fusedSet, idx, shared[1]));
          return dBridge === 1
            ? (nucleus === '1H' ? { delta: 8.08, label: 'Biaz-α', js: [{ coupling: 8.2, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes } : { delta: 129.5, label: 'C-α(Biaz)', ringNodes: fusedNodes })
            : (nucleus === '1H' ? { delta: 7.76, label: 'Biaz-β', js: [{ coupling: 7.6, multiplicity: 't', pathLength: 3 }], ringNodes: fusedNodes } : { delta: 129.8, label: 'C-β(Biaz)', ringNodes: fusedNodes });
        }
      }
    }
  }

  // Check fused 6+5 system (indole / benzofuran / benzothiophene / benzimidazole / benzoxazole / benzothiazole)
  for (const r6 of rings6) {
    for (const r5 of rings5) {
      const shared = r6.filter((v) => r5.includes(v));
      if (shared.length !== 2) continue;
      if (!r6.includes(idx) && !r5.includes(idx)) continue;
      const heteros5 = r5.filter((v) => g.atoms[v].element !== 'C');
      if (heteros5.length === 0) continue;
      const fusedSet = new Set([...r6, ...r5]);
      const fusedNodes = Array.from(fusedSet);
      const isBridge = shared.includes(idx);

      // Fused 6+5 with 2 heteroatoms in the 5-ring (benzimidazole, benzoxazole, benzothiazole)
      if (heteros5.length === 2) {
        const els5 = heteros5.map((v) => g.atoms[v].element).sort().join('');
        const nextToS = g.adj[idx].some((e) => heteros5.includes(e.to) && g.atoms[e.to].element === 'S');
        const nextToO = g.adj[idx].some((e) => heteros5.includes(e.to) && g.atoms[e.to].element === 'O');
        if (r5.includes(idx) && !isBridge) {
          if (els5 === 'NN') {
            return nucleus === '1H'
              ? { delta: 8.12, label: 'BIm-2', js: [], ringNodes: fusedNodes }
              : { delta: 141.5, label: 'C2(BIm)', ringNodes: fusedNodes };
          }
          if (els5 === 'NO') {
            return nucleus === '1H'
              ? { delta: 8.10, label: 'BOx-2', js: [], ringNodes: fusedNodes }
              : { delta: 152.6, label: 'C2(BOx)', ringNodes: fusedNodes };
          }
          if (els5 === 'NS') {
            return nucleus === '1H'
              ? { delta: 8.98, label: 'BThz-2', js: [], ringNodes: fusedNodes }
              : { delta: 153.9, label: 'C2(BThz)', ringNodes: fusedNodes };
          }
        }
        if (isBridge) {
          if (nucleus !== '13C') return null;
          if (els5 === 'NN') return { delta: 138.6, label: 'C(BIm)', ringNodes: fusedNodes };
          if (els5 === 'NO') return { delta: nextToO ? 150.0 : 140.2, label: 'C(BOx)', ringNodes: fusedNodes };
          if (els5 === 'NS') return { delta: nextToS ? 133.7 : 153.2, label: 'C(BThz)', ringNodes: fusedNodes };
        }
        const dBridge = Math.min(ringGraphDistance(g, fusedSet, idx, shared[0]), ringGraphDistance(g, fusedSet, idx, shared[1]));
        if (els5 === 'NN') {
          return dBridge === 1
            ? (nucleus === '1H' ? { delta: 7.64, label: 'BIm-4/7', js: [{ coupling: 7.8, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes } : { delta: 115.4, label: 'C4/7(BIm)', ringNodes: fusedNodes })
            : (nucleus === '1H' ? { delta: 7.26, label: 'BIm-5/6', js: [{ coupling: 7.5, multiplicity: 't', pathLength: 3 }], ringNodes: fusedNodes } : { delta: 122.9, label: 'C5/6(BIm)', ringNodes: fusedNodes });
        }
        if (els5 === 'NO') {
          return dBridge === 1
            ? (nucleus === '1H' ? { delta: 7.66, label: 'BOx-4/7', js: [{ coupling: 7.9, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes } : { delta: 115.6, label: 'C4/7(BOx)', ringNodes: fusedNodes })
            : (nucleus === '1H' ? { delta: 7.37, label: 'BOx-5/6', js: [{ coupling: 7.5, multiplicity: 't', pathLength: 3 }], ringNodes: fusedNodes } : { delta: 125.1, label: 'C5/6(BOx)', ringNodes: fusedNodes });
        }
        if (els5 === 'NS') {
          return dBridge === 1
            ? (nucleus === '1H' ? { delta: 8.03, label: 'BThz-4/7', js: [{ coupling: 8.0, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes } : { delta: 122.6, label: 'C4/7(BThz)', ringNodes: fusedNodes })
            : (nucleus === '1H' ? { delta: 7.46, label: 'BThz-5/6', js: [{ coupling: 7.6, multiplicity: 't', pathLength: 3 }], ringNodes: fusedNodes } : { delta: 125.7, label: 'C5/6(BThz)', ringNodes: fusedNodes });
        }
      }

      const hetero5 = heteros5[0];
      const hEl = g.atoms[hetero5].element;
      const nextToH = g.adj[idx].some((e) => e.to === hetero5);

      if (hEl === 'N') {
        if (r5.includes(idx) && !isBridge) {
          if (nextToH) {
            return nucleus === '1H'
              ? { delta: 7.22, label: 'Ind-2', js: [{ coupling: 3.1, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes }
              : { delta: 124.5, label: 'C2(Ind)', ringNodes: fusedNodes };
          }
          return nucleus === '1H'
            ? { delta: 6.55, label: 'Ind-3', js: [{ coupling: 3.1, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes }
            : { delta: 102.6, label: 'C3(Ind)', ringNodes: fusedNodes };
        }
        if (isBridge) {
          return nucleus === '13C'
            ? { delta: nextToH ? 135.8 : 127.9, label: 'C(Ind)', ringNodes: fusedNodes }
            : null;
        }
        const dH = ringGraphDistance(g, fusedSet, idx, hetero5);
        if (dH === 2) return nucleus === '1H' ? { delta: 7.40, label: 'Ind-7', js: [{ coupling: 8.0, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes } : { delta: 111.1, label: 'C7(Ind)', ringNodes: fusedNodes };
        if (g.adj[idx].some((e) => shared.includes(e.to))) return nucleus === '1H' ? { delta: 7.64, label: 'Ind-4', js: [{ coupling: 7.9, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes } : { delta: 120.8, label: 'C4(Ind)', ringNodes: fusedNodes };
        return nucleus === '1H'
          ? { delta: 7.15, label: 'Ind-Ar', js: [{ coupling: 7.5, multiplicity: 't', pathLength: 3 }], ringNodes: fusedNodes }
          : { delta: 120.9, label: 'C(Ind)', ringNodes: fusedNodes };
      }

      if (hEl === 'O') {
        // Benzofuran
        if (r5.includes(idx) && !isBridge) {
          if (nextToH) {
            return nucleus === '1H'
              ? { delta: 7.63, label: 'BFu-2', js: [{ coupling: 2.2, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes }
              : { delta: 145.0, label: 'C2(BFu)', ringNodes: fusedNodes };
          }
          return nucleus === '1H'
            ? { delta: 6.76, label: 'BFu-3', js: [{ coupling: 2.2, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes }
            : { delta: 106.6, label: 'C3(BFu)', ringNodes: fusedNodes };
        }
        if (isBridge) {
          return nucleus === '13C'
            ? { delta: nextToH ? 155.1 : 127.5, label: 'C(BFu)', ringNodes: fusedNodes }
            : null;
        }
        const dH = ringGraphDistance(g, fusedSet, idx, hetero5);
        if (dH === 2) return nucleus === '1H' ? { delta: 7.52, label: 'BFu-7', js: [{ coupling: 8.1, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes } : { delta: 111.4, label: 'C7(BFu)', ringNodes: fusedNodes };
        if (g.adj[idx].some((e) => shared.includes(e.to))) return nucleus === '1H' ? { delta: 7.60, label: 'BFu-4', js: [{ coupling: 7.7, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes } : { delta: 121.2, label: 'C4(BFu)', ringNodes: fusedNodes };
        return nucleus === '1H'
          ? { delta: 7.26, label: 'BFu-Ar', js: [{ coupling: 7.5, multiplicity: 't', pathLength: 3 }], ringNodes: fusedNodes }
          : { delta: 123.5, label: 'C(BFu)', ringNodes: fusedNodes };
      }

      if (hEl === 'S') {
        // Benzothiophene
        if (r5.includes(idx) && !isBridge) {
          if (nextToH) {
            return nucleus === '1H'
              ? { delta: 7.42, label: 'BTh-2', js: [{ coupling: 5.5, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes }
              : { delta: 126.3, label: 'C2(BTh)', ringNodes: fusedNodes };
          }
          return nucleus === '1H'
            ? { delta: 7.34, label: 'BTh-3', js: [{ coupling: 5.5, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes }
            : { delta: 123.9, label: 'C3(BTh)', ringNodes: fusedNodes };
        }
        if (isBridge) {
          return nucleus === '13C'
            ? { delta: nextToH ? 139.8 : 139.6, label: 'C(BTh)', ringNodes: fusedNodes }
            : null;
        }
        const dH = ringGraphDistance(g, fusedSet, idx, hetero5);
        if (dH === 2) return nucleus === '1H' ? { delta: 7.87, label: 'BTh-7', js: [{ coupling: 7.9, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes } : { delta: 122.5, label: 'C7(BTh)', ringNodes: fusedNodes };
        if (g.adj[idx].some((e) => shared.includes(e.to))) return nucleus === '1H' ? { delta: 7.81, label: 'BTh-4', js: [{ coupling: 7.8, multiplicity: 'd', pathLength: 3 }], ringNodes: fusedNodes } : { delta: 123.7, label: 'C4(BTh)', ringNodes: fusedNodes };
        return nucleus === '1H'
          ? { delta: 7.35, label: 'BTh-Ar', js: [{ coupling: 7.4, multiplicity: 't', pathLength: 3 }], ringNodes: fusedNodes }
          : { delta: 124.2, label: 'C(BTh)', ringNodes: fusedNodes };
      }
    }
  }

  // Monocyclic 6-membered heteroaromatics (pyridine, pyrimidine, pyrazine, pyridazine)
  const ring6 = containing.find((r) => r.length === 6);
  if (ring6) {
    const rSet = new Set(ring6);
    const nPositions = ring6.filter((v) => g.atoms[v].element === 'N');
    if (nPositions.length === 1) {
      const d = ringGraphDistance(g, rSet, idx, nPositions[0]);
      if (d === 1) {
        return nucleus === '1H'
          ? { delta: 8.62, label: 'Py-α', js: [{ coupling: 4.9, multiplicity: 'd', pathLength: 3 }, { coupling: 1.7, multiplicity: 'd', pathLength: 4 }], ringNodes: ring6 }
          : { delta: 149.9, label: 'C-α(Py)', ringNodes: ring6 };
      }
      if (d === 2) {
        return nucleus === '1H'
          ? { delta: 7.28, label: 'Py-β', js: [{ coupling: 7.7, multiplicity: 'd', pathLength: 3 }, { coupling: 4.9, multiplicity: 'd', pathLength: 3 }], ringNodes: ring6 }
          : { delta: 123.8, label: 'C-β(Py)', ringNodes: ring6 };
      }
      return nucleus === '1H'
        ? { delta: 7.68, label: 'Py-γ', js: [{ coupling: 7.7, multiplicity: 't', pathLength: 3 }, { coupling: 1.8, multiplicity: 't', pathLength: 4 }], ringNodes: ring6 }
        : { delta: 135.9, label: 'C-γ(Py)', ringNodes: ring6 };
    }
    if (nPositions.length === 2) {
      const dNN = ringGraphDistance(g, rSet, nPositions[0], nPositions[1]);
      if (dNN === 3) {
        // Pyrazine (1,4-diazine)
        return nucleus === '1H'
          ? { delta: 8.60, label: 'Pyz', js: [], ringNodes: ring6 }
          : { delta: 145.1, label: 'C(Pyz)', ringNodes: ring6 };
      }
      if (dNN === 1) {
        // Pyridazine (1,2-diazine)
        const dMin = Math.min(...nPositions.map((np) => ringGraphDistance(g, rSet, idx, np)));
        if (dMin === 1) {
          return nucleus === '1H'
            ? { delta: 9.20, label: 'Pyd-3/6', js: [{ coupling: 4.9, multiplicity: 'd', pathLength: 3 }], ringNodes: ring6 }
            : { delta: 152.3, label: 'C3/6(Pyd)', ringNodes: ring6 };
        }
        return nucleus === '1H'
          ? { delta: 7.54, label: 'Pyd-4/5', js: [{ coupling: 4.9, multiplicity: 'd', pathLength: 3 }], ringNodes: ring6 }
          : { delta: 127.0, label: 'C4/5(Pyd)', ringNodes: ring6 };
      }
      // Pyrimidine (1,3-diazine)
      const dMin = Math.min(...nPositions.map((np) => ringGraphDistance(g, rSet, idx, np)));
      const dMax = Math.max(...nPositions.map((np) => ringGraphDistance(g, rSet, idx, np)));
      if (dMin === 1 && dMax === 1) {
        return nucleus === '1H'
          ? { delta: 9.26, label: 'Pym-2', js: [], ringNodes: ring6 }
          : { delta: 158.8, label: 'C2(Pym)', ringNodes: ring6 };
      }
      if (dMin === 1) {
        return nucleus === '1H'
          ? { delta: 8.78, label: 'Pym-4/6', js: [{ coupling: 5.0, multiplicity: 'd', pathLength: 3 }], ringNodes: ring6 }
          : { delta: 156.9, label: 'C4/6(Pym)', ringNodes: ring6 };
      }
      return nucleus === '1H'
        ? { delta: 7.36, label: 'Pym-5', js: [{ coupling: 5.0, multiplicity: 't', pathLength: 3 }], ringNodes: ring6 }
        : { delta: 121.9, label: 'C5(Pym)', ringNodes: ring6 };
    }
  }

  // Monocyclic 5-membered heteroaromatics (furan, thiophene, pyrrole, imidazole, pyrazole, oxazole, isoxazole, thiazole, triazoles)
  const ring5 = containing.find((r) => r.length === 5);
  if (ring5) {
    const rSet = new Set(ring5);
    const heteros = ring5.filter((v) => g.atoms[v].element !== 'C');
    if (heteros.length === 1) {
      const hEl = g.atoms[heteros[0]].element;
      const isAlpha = ringGraphDistance(g, rSet, idx, heteros[0]) === 1;
      if (hEl === 'O') {
        return isAlpha
          ? (nucleus === '1H' ? { delta: 7.42, label: 'Fur-α', js: [{ coupling: 1.8, multiplicity: 'd', pathLength: 3 }], ringNodes: ring5 } : { delta: 142.8, label: 'C-α(Fur)', ringNodes: ring5 })
          : (nucleus === '1H' ? { delta: 6.37, label: 'Fur-β', js: [{ coupling: 3.3, multiplicity: 'd', pathLength: 3 }, { coupling: 1.8, multiplicity: 'd', pathLength: 3 }], ringNodes: ring5 } : { delta: 109.6, label: 'C-β(Fur)', ringNodes: ring5 });
      }
      if (hEl === 'S') {
        return isAlpha
          ? (nucleus === '1H' ? { delta: 7.31, label: 'Thi-α', js: [{ coupling: 4.9, multiplicity: 'd', pathLength: 3 }], ringNodes: ring5 } : { delta: 125.2, label: 'C-α(Thi)', ringNodes: ring5 })
          : (nucleus === '1H' ? { delta: 7.10, label: 'Thi-β', js: [{ coupling: 4.9, multiplicity: 'd', pathLength: 3 }, { coupling: 3.5, multiplicity: 'd', pathLength: 3 }], ringNodes: ring5 } : { delta: 127.0, label: 'C-β(Thi)', ringNodes: ring5 });
      }
      if (hEl === 'N') {
        return isAlpha
          ? (nucleus === '1H' ? { delta: 6.72, label: 'Pyr-α', js: [{ coupling: 2.6, multiplicity: 'd', pathLength: 3 }], ringNodes: ring5 } : { delta: 118.4, label: 'C-α(Pyr)', ringNodes: ring5 })
          : (nucleus === '1H' ? { delta: 6.23, label: 'Pyr-β', js: [{ coupling: 3.4, multiplicity: 'd', pathLength: 3 }], ringNodes: ring5 } : { delta: 107.7, label: 'C-β(Pyr)', ringNodes: ring5 });
      }
    }
    if (heteros.length === 2) {
      const els = heteros.map((v) => g.atoms[v].element).sort().join('');
      const dHH = ringGraphDistance(g, rSet, heteros[0], heteros[1]);
      if (els === 'NN') {
        if (dHH === 1) {
          // Pyrazole (1,2-diazole)
          const adjN = heteros.some((nv) => ringGraphDistance(g, rSet, idx, nv) === 1);
          return adjN
            ? (nucleus === '1H' ? { delta: 7.61, label: 'Pz-3/5', js: [{ coupling: 2.1, multiplicity: 'd', pathLength: 3 }], ringNodes: ring5 } : { delta: 134.6, label: 'C3/5(Pz)', ringNodes: ring5 })
            : (nucleus === '1H' ? { delta: 6.33, label: 'Pz-4', js: [{ coupling: 2.1, multiplicity: 't', pathLength: 3 }], ringNodes: ring5 } : { delta: 105.0, label: 'C4(Pz)', ringNodes: ring5 });
        }
        // Imidazole (1,3-diazole)
        const betweenN = heteros.every((nv) => ringGraphDistance(g, rSet, idx, nv) === 1);
        return betweenN
          ? (nucleus === '1H' ? { delta: 7.72, label: 'Im-2', js: [], ringNodes: ring5 } : { delta: 135.4, label: 'C2(Im)', ringNodes: ring5 })
          : (nucleus === '1H' ? { delta: 7.12, label: 'Im-4/5', js: [], ringNodes: ring5 } : { delta: 122.0, label: 'C4/5(Im)', ringNodes: ring5 });
      }
      if (els === 'NO') {
        const oIdx = heteros.find((v) => g.atoms[v].element === 'O')!;
        const nIdx = heteros.find((v) => g.atoms[v].element === 'N')!;
        const dO = ringGraphDistance(g, rSet, idx, oIdx);
        const dN = ringGraphDistance(g, rSet, idx, nIdx);
        if (dHH === 2) {
          // Oxazole (1,3-O,N)
          if (dO === 1 && dN === 1) return nucleus === '1H' ? { delta: 7.90, label: 'Ox-2', js: [], ringNodes: ring5 } : { delta: 150.6, label: 'C2(Ox)', ringNodes: ring5 };
          if (dO === 1) return nucleus === '1H' ? { delta: 7.70, label: 'Ox-5', js: [{ coupling: 0.9, multiplicity: 'd', pathLength: 3 }], ringNodes: ring5 } : { delta: 138.1, label: 'C5(Ox)', ringNodes: ring5 };
          return nucleus === '1H' ? { delta: 7.12, label: 'Ox-4', js: [{ coupling: 0.9, multiplicity: 'd', pathLength: 3 }], ringNodes: ring5 } : { delta: 125.4, label: 'C4(Ox)', ringNodes: ring5 };
        }
        // Isoxazole (1,2-O,N)
        if (dO === 1) return nucleus === '1H' ? { delta: 8.44, label: 'Isox-5', js: [{ coupling: 1.8, multiplicity: 'd', pathLength: 3 }], ringNodes: ring5 } : { delta: 158.9, label: 'C5(Isox)', ringNodes: ring5 };
        if (dN === 1) return nucleus === '1H' ? { delta: 8.15, label: 'Isox-3', js: [{ coupling: 1.8, multiplicity: 'd', pathLength: 3 }], ringNodes: ring5 } : { delta: 150.0, label: 'C3(Isox)', ringNodes: ring5 };
        return nucleus === '1H' ? { delta: 6.32, label: 'Isox-4', js: [{ coupling: 1.8, multiplicity: 't', pathLength: 3 }], ringNodes: ring5 } : { delta: 104.5, label: 'C4(Isox)', ringNodes: ring5 };
      }
      if (els === 'NS') {
        const sIdx = heteros.find((v) => g.atoms[v].element === 'S')!;
        const nIdx = heteros.find((v) => g.atoms[v].element === 'N')!;
        const dS = ringGraphDistance(g, rSet, idx, sIdx);
        const dN = ringGraphDistance(g, rSet, idx, nIdx);
        if (dHH === 2) {
          // Thiazole (1,3-S,N)
          if (dS === 1 && dN === 1) return nucleus === '1H' ? { delta: 8.88, label: 'Thz-2', js: [], ringNodes: ring5 } : { delta: 153.4, label: 'C2(Thz)', ringNodes: ring5 };
          if (dN === 1) return nucleus === '1H' ? { delta: 7.98, label: 'Thz-4', js: [{ coupling: 3.2, multiplicity: 'd', pathLength: 3 }], ringNodes: ring5 } : { delta: 143.7, label: 'C4(Thz)', ringNodes: ring5 };
          return nucleus === '1H' ? { delta: 7.41, label: 'Thz-5', js: [{ coupling: 3.2, multiplicity: 'd', pathLength: 3 }], ringNodes: ring5 } : { delta: 119.7, label: 'C5(Thz)', ringNodes: ring5 };
        }
        // Isothiazole (1,2-S,N)
        if (dS === 1) return nucleus === '1H' ? { delta: 8.72, label: 'Isthz-5', js: [{ coupling: 4.7, multiplicity: 'd', pathLength: 3 }], ringNodes: ring5 } : { delta: 147.8, label: 'C5(Isthz)', ringNodes: ring5 };
        if (dN === 1) return nucleus === '1H' ? { delta: 8.54, label: 'Isthz-3', js: [{ coupling: 1.7, multiplicity: 'd', pathLength: 3 }], ringNodes: ring5 } : { delta: 157.0, label: 'C3(Isthz)', ringNodes: ring5 };
        return nucleus === '1H' ? { delta: 7.26, label: 'Isthz-4', js: [{ coupling: 4.7, multiplicity: 'd', pathLength: 3 }], ringNodes: ring5 } : { delta: 123.4, label: 'C4(Isthz)', ringNodes: ring5 };
      }
    }
    if (heteros.length === 3 && heteros.every((v) => g.atoms[v].element === 'N')) {
      // 1,2,3-Triazole vs 1,2,4-Triazole
      const adjNCount = g.adj[idx].filter((e) => heteros.includes(e.to)).length;
      if (adjNCount === 2) {
        // 1,2,4-triazole C3/C5 (between 2 N)
        return nucleus === '1H'
          ? { delta: 8.20, label: '1,2,4-Trz', js: [], ringNodes: ring5 }
          : { delta: 147.4, label: 'C(1,2,4-Trz)', ringNodes: ring5 };
      }
      // 1,2,3-triazole C4/C5
      return nucleus === '1H'
        ? { delta: 7.78, label: '1,2,3-Trz', js: [], ringNodes: ring5 }
        : { delta: 130.4, label: 'C(1,2,3-Trz)', ringNodes: ring5 };
    }
  }

  return null;
}

export function multLetterForCount(n: number): string {
  if (n <= 0) return '';
  if (n === 1) return 'd';
  if (n === 2) return 't';
  if (n === 3) return 'q';
  if (n === 4) return 'p';
  if (n === 5) return 'sext';
  if (n === 6) return 'sept';
  return 'm';
}


export function diastereotopicParams(hasHetero: boolean): { gemJ: number; deltaSplit: number; jA: number; jB: number } {
  return hasHetero
    ? { gemJ: 9.2, deltaSplit: 0.08, jA: 3.2, jB: 7.5 }
    : { gemJ: 13.5, deltaSplit: 0.11, jA: 5.0, jB: 8.4 };
}

/** Reciprocal 3J coupling constant between two bonded sp3 carbons (symmetric in a, b). */
export function vicinalJBetweenSp3(g: MolGraph, a: number, b: number): number {
  const aHet = isHeteroSp3Carbon(g, a);
  const bHet = isHeteroSp3Carbon(g, b);
  if (aHet && bHet) return 6.4;
  if (g.ringSizes[a].length > 0 || g.ringSizes[b].length > 0) return 7.6;
  const aH = totalHOnAtom(g, a);
  const bH = totalHOnAtom(g, b);
  if ((aH === 3 && bH === 1 && bHet) || (bH === 3 && aH === 1 && aHet)) return 6.3;
  return 7.1;
}


export function appendSolventLine(
  breakdown: string[],
  solvent: NmrSolvent,
  offset: number,
  digits: number,
): void {
  if (solvent !== 'CDCl3' && Math.abs(offset) >= 0.005) {
    breakdown.push(`Disolvente ${NMR_SOLVENTS[solvent].label}: ${fmtSigned(offset, digits)} ppm`);
  }
}

export function mergeHeteroJs(baseJs: NmrCoupling[], heteroJs: NmrCoupling[]): NmrCoupling[] {
  if (heteroJs.length === 0) return baseJs;
  return [...baseJs, ...heteroJs].sort((a, b) => b.coupling - a.coupling);
}

