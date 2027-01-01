import type {
  NmrConfidence,
  NmrCoupling,
  NmrDrawing,
  NmrPrediction,
  NmrSignal,
  NmrSolvent,
} from './nmrPredictor.ts';

interface HeteroAdjEdge {
  to: number;
  order: number;
}

interface SimpleMolGraph {
  elements: string[];
  charges: number[];
  adj: HeteroAdjEdge[][];
  aromatic: boolean[];
  hCount: number[];
  symClass: number[];
}

const BASE_VALENCE: Record<string, number> = {
  H: 1, B: 3, C: 4, N: 3, O: 2, F: 1, Si: 4, P: 3, S: 2, Cl: 1, Br: 1, I: 1, Se: 2,
};

function parseOrder(kind: string): number {
  if (kind === 'double') return 2;
  if (kind === 'triple') return 3;
  if (kind === 'aromatic') return 1.5;
  return 1;
}

/**
 * Detects 6-membered (and 5-membered heteroatom) conjugated aromatic rings
 * independently so F/P prediction works on both Kekulé and aromatic drawings.
 */
function detectAromaticFlags(elements: string[], adj: HeteroAdjEdge[][]): boolean[] {
  const n = elements.length;
  const aromatic = new Array<boolean>(n).fill(false);

  // Explicit aromatic bonds
  for (let i = 0; i < n; i += 1) {
    if (adj[i].some((e) => e.order === 1.5)) aromatic[i] = true;
  }

  // Kekulé 6-membered rings with alternating double bonds
  const hasDouble = (idx: number) => adj[idx].some((e) => e.order === 2);
  const areBonded = (u: number, v: number) => adj[u].some((e) => e.to === v);

  for (let a = 0; a < n; a += 1) {
    if (!['C', 'N'].includes(elements[a])) continue;
    for (const eb of adj[a]) {
      const b = eb.to;
      if (b <= a || !['C', 'N'].includes(elements[b])) continue;
      for (const ec of adj[b]) {
        const c = ec.to;
        if (c === a || c <= a || !['C', 'N'].includes(elements[c])) continue;
        for (const ed of adj[c]) {
          const d = ed.to;
          if (d === b || d === a || !['C', 'N'].includes(elements[d])) continue;
          for (const ee of adj[d]) {
            const e = ee.to;
            if (e === c || e === b || e === a || !['C', 'N'].includes(elements[e])) continue;
            for (const ef of adj[e]) {
              const f = ef.to;
              if (f === d || f === c || f === b || f === a) continue;
              if (!['C', 'N'].includes(elements[f])) continue;
              if (!areBonded(f, a)) continue;
              const ring = [a, b, c, d, e, f];
              const dblCount = [
                adj[a].find((x) => x.to === b)?.order === 2,
                adj[b].find((x) => x.to === c)?.order === 2,
                adj[c].find((x) => x.to === d)?.order === 2,
                adj[d].find((x) => x.to === e)?.order === 2,
                adj[e].find((x) => x.to === f)?.order === 2,
                adj[f].find((x) => x.to === a)?.order === 2,
              ].filter(Boolean).length;
              if (dblCount === 3 || ring.every(hasDouble)) {
                for (const node of ring) aromatic[node] = true;
              }
            }
          }
        }
      }
    }
  }
  return aromatic;
}

function buildSimpleGraph(drawing: NmrDrawing): SimpleMolGraph {
  const n = drawing.atoms.length;
  const elements = drawing.atoms.map((a) => a.element);
  const charges = drawing.atoms.map((a) => a.charge ?? 0);
  const idToIdx = new Map<string, number>();
  drawing.atoms.forEach((a, i) => idToIdx.set(a.id, i));

  const adj: HeteroAdjEdge[][] = Array.from({ length: n }, () => []);
  for (const b of drawing.bonds) {
    if (b.kind === 'hbond') continue;
    const u = idToIdx.get(b.a);
    const v = idToIdx.get(b.b);
    if (u === undefined || v === undefined || u === v) continue;
    const order = parseOrder(b.kind);
    adj[u].push({ to: v, order });
    adj[v].push({ to: u, order });
  }

  const aromatic = detectAromaticFlags(elements, adj);
  const hCount = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i += 1) {
    const el = elements[i];
    if (el === 'H') continue;
    const explicitH = adj[i].filter((e) => elements[e.to] === 'H').length;
    let sumOrder = 0;
    for (const e of adj[i]) {
      sumOrder += e.order;
    }
    if (el === 'P') {
      const targetVal = sumOrder > 3 ? 5 : 3;
      hCount[i] = explicitH + Math.max(0, Math.round(targetVal + charges[i] - sumOrder));
    } else if (el === 'S') {
      const targetVal = sumOrder > 4 ? 6 : sumOrder > 2 ? 4 : 2;
      hCount[i] = explicitH + Math.max(0, Math.round(targetVal + charges[i] - sumOrder));
    } else {
      const base = BASE_VALENCE[el];
      if (base === undefined) {
        hCount[i] = explicitH;
      } else {
        const implied = Math.max(0, Math.round(base + charges[i] - sumOrder));
        hCount[i] = explicitH + implied;
      }
    }
  }

  // Morgan-like symmetry refinement (5 iterations)
  let labels = elements.map((el, i) => `${el}:${charges[i]}:${aromatic[i] ? 1 : 0}:${adj[i].length}:${hCount[i]}`);
  for (let iter = 0; iter < 5; iter += 1) {
    labels = labels.map((lbl, i) => {
      const nb = adj[i]
        .filter((e) => elements[e.to] !== 'H')
        .map((e) => `${e.order}:${labels[e.to]}`)
        .sort()
        .join(',');
      return `${lbl}|(${nb})`;
    });
  }
  const map = new Map<string, number>();
  const symClass = labels.map((l) => {
    if (!map.has(l)) map.set(l, map.size);
    return map.get(l)!;
  });

  return { elements, charges, adj, aromatic, hCount, symClass };
}

function bfsDistances(adj: HeteroAdjEdge[][], start: number, maxDist = 4): Int32Array {
  const n = adj.length;
  const dist = new Int32Array(n).fill(-1);
  dist[start] = 0;
  const queue = [start];
  for (let qi = 0; qi < queue.length; qi += 1) {
    const u = queue[qi];
    if (dist[u] >= maxDist) continue;
    for (const e of adj[u]) {
      if (dist[e.to] === -1) {
        dist[e.to] = dist[u] + 1;
        queue.push(e.to);
      }
    }
  }
  return dist;
}

function multiplicityFromCounts(counts: number[]): string {
  const symbols: Record<number, string> = {
    1: 'd', 2: 't', 3: 'q', 4: 'quint', 5: 'sext', 6: 'sept',
  };
  if (counts.length === 0) return 's';
  if (counts.length === 1) return symbols[counts[0]] ?? 'm';
  if (counts.length === 2 && counts[0] <= 3 && counts[1] <= 3) {
    return `${symbols[counts[0]]}${symbols[counts[1]]}`;
  }
  return 'm';
}

function singleMultSymbol(nNeighbors: number): string {
  if (nNeighbors <= 0) return 's';
  if (nNeighbors === 1) return 'd';
  if (nNeighbors === 2) return 't';
  if (nNeighbors === 3) return 'q';
  if (nNeighbors === 4) return 'quint';
  if (nNeighbors === 5) return 'sext';
  if (nNeighbors === 6) return 'sept';
  return 'm';
}

/**
 * Predicts 19F NMR chemical shift (ppm rel. to CFCl3 = 0) and couplings for a single F atom.
 */
function predictSingleF19(
  g: SimpleMolGraph,
  fIdx: number,
): { delta: number; label: string; js: NmrCoupling[]; confidence: NmrConfidence; breakdown: string[] } {
  const nbs = g.adj[fIdx].filter((e) => g.elements[e.to] !== 'H');
  const breakdown: string[] = [];
  const js: NmrCoupling[] = [];

  if (nbs.length === 0) {
    return {
      delta: -120.0,
      label: 'F⁻ / HF',
      js: [],
      confidence: 'low',
      breakdown: ['Flúor aislado / sin enlace covalente: -120.0 ppm'],
    };
  }

  const host = nbs[0].to;
  const hostEl = g.elements[host];
  const hostAdj = g.adj[host].filter((e) => g.elements[e.to] !== 'H');
  const fCountOnHost = hostAdj.filter((e) => g.elements[e.to] === 'F').length;

  let delta = -150.0;
  let label = 'R-F';
  let confidence: NmrConfidence = 'medium';

  if (hostEl === 'C') {
    const hasDoubleO = hostAdj.some((e) => g.elements[e.to] === 'O' && e.order === 2);
    const hasDoubleC = hostAdj.some((e) => g.elements[e.to] === 'C' && e.order === 2);
    const otherHeavy = hostAdj.filter((e) => e.to !== fIdx && g.elements[e.to] !== 'F');

    if (fCountOnHost === 3) {
      // -CF3 group
      const attach = otherHeavy[0]?.to;
      const attachEl = attach !== undefined ? g.elements[attach] : '';
      const attachIsAr = attach !== undefined && g.aromatic[attach];
      const attachIsCarbonyl = attach !== undefined && attachEl === 'C' && g.adj[attach].some((e) => g.elements[e.to] === 'O' && e.order === 2);

      if (attachIsAr) {
        delta = -62.8;
        label = 'Ar-CF₃';
        confidence = 'high';
        breakdown.push('Base Ar-CF₃ (trifluorotolueno, CFCl₃ = 0): -62.8 ppm');
      } else if (attachIsCarbonyl) {
        delta = -76.5;
        label = 'CF₃-C=O';
        confidence = 'high';
        breakdown.push('Base CF₃-C(=O)- (trifluoroacetilo): -76.5 ppm');
      } else if (attachEl === 'O') {
        delta = -58.0;
        label = '-OCF₃';
        confidence = 'high';
        breakdown.push('Base -OCF₃ (trifluorometoxi): -58.0 ppm');
      } else if (attachEl === 'S') {
        delta = -43.0;
        label = '-SCF₃ / -SO₂CF₃';
        confidence = 'medium';
        breakdown.push('Base -SCF₃: -43.0 ppm');
      } else {
        delta = -69.5;
        label = 'R-CF₃';
        confidence = 'medium';
        breakdown.push('Base alifático R-CF₃: -69.5 ppm');
      }
    } else if (fCountOnHost === 2) {
      const hasArNeighbor = otherHeavy.some((e) => g.aromatic[e.to]);
      if (g.hCount[host] === 1) {
        delta = hasArNeighbor ? -110.5 : -118.0;
        label = hasArNeighbor ? 'Ar-CHF₂' : '-CHF₂';
        confidence = 'medium';
        breakdown.push(`Base ${label}: ${delta.toFixed(1)} ppm`);
      } else {
        delta = hasArNeighbor ? -102.0 : -114.0;
        label = '-CF₂-';
        confidence = 'medium';
        breakdown.push(`Base difluorometileno (-CF₂-): ${delta.toFixed(1)} ppm`);
      }
    } else if (g.aromatic[host]) {
      // Aryl fluoride Ar-F (fluorobenzene base = -113.1 ppm)
      delta = -113.1;
      label = 'Ar-F';
      confidence = 'high';
      breakdown.push('Base fluorobenceno (Ar-F, CFCl₃ = 0): -113.1 ppm');

      // Aromatic substituent increments (ortho/meta/para on 19F are famously sensitive!)
      const dist = bfsDistances(g.adj, host, 4);
      let subCount = 0;
      for (let i = 0; i < g.elements.length; i += 1) {
        if (i === host || i === fIdx || !g.aromatic[i]) continue;
        const d = dist[i];
        if (d < 1 || d > 3) continue;
        // Look at exocyclic substituent attached to aromatic carbon i
        for (const e of g.adj[i]) {
          const s = e.to;
          if (g.aromatic[s] || g.elements[s] === 'H') continue;
          const sel = g.elements[s];
          let shift = 0;
          let desc = sel;
          const isCarbonyl = sel === 'C' && g.adj[s].some((x) => g.elements[x.to] === 'O' && x.order === 2);
          const isNitro = sel === 'N' && g.adj[s].filter((x) => g.elements[x.to] === 'O').length >= 2;
          const isCF3 = sel === 'C' && g.adj[s].filter((x) => g.elements[x.to] === 'F').length === 3;
          if (isNitro) {
            desc = '-NO₂';
            shift = d === 1 ? -5.6 : d === 2 ? 3.5 : 9.6;
          } else if (isCarbonyl) {
            desc = '-C=O';
            shift = d === 1 ? 3.2 : d === 2 ? 1.0 : 6.4;
          } else if (isCF3) {
            desc = '-CF₃';
            shift = d === 1 ? -1.8 : d === 2 ? 2.1 : 5.2;
          } else if (sel === 'O') {
            desc = '-OR/-OH';
            shift = d === 1 ? -22.5 : d === 2 ? 1.0 : -11.5;
          } else if (sel === 'N') {
            desc = '-NR₂';
            shift = d === 1 ? -23.0 : d === 2 ? -0.5 : -14.2;
          } else if (sel === 'F') {
            desc = '-F';
            shift = d === 1 ? -26.0 : d === 2 ? 3.1 : -6.4;
          } else if (sel === 'Cl' || sel === 'Br') {
            desc = `-${sel}`;
            shift = d === 1 ? -2.8 : d === 2 ? 2.1 : -2.5;
          } else if (sel === 'C') {
            desc = '-R';
            shift = d === 1 ? -5.0 : d === 2 ? -1.2 : -5.4;
          }
          if (shift !== 0) {
            const posName = d === 1 ? 'orto' : d === 2 ? 'meta' : 'para';
            delta += shift;
            subCount += 1;
            breakdown.push(`${posName} ${desc}: ${shift >= 0 ? '+' : ''}${shift.toFixed(1)} ppm`);
          }
        }
      }
      if (subCount >= 3) confidence = 'medium';
    } else if (hasDoubleO) {
      delta = 29.0;
      label = 'R-C(=O)F';
      confidence = 'medium';
      breakdown.push('Base fluoruro de acilo (-COF): +29.0 ppm');
    } else if (hasDoubleC) {
      delta = -124.0;
      label = '=C-F';
      confidence = 'medium';
      breakdown.push('Base fluoroalqueno (=CF-): -124.0 ppm');
    } else {
      // Monofluoroalkane C(sp3)-F
      const hOnC = g.hCount[host];
      if (hOnC >= 2) {
        delta = -218.0;
        label = '-CH₂F';
        confidence = 'high';
        breakdown.push('Base fluoruro primario (-CH₂F): -218.0 ppm');
      } else if (hOnC === 1) {
        delta = -175.0;
        label = '-CHF-';
        confidence = 'medium';
        breakdown.push('Base fluoruro secundario (-CHF-): -175.0 ppm');
      } else {
        delta = -142.0;
        label = 'R₃C-F';
        confidence = 'medium';
        breakdown.push('Base fluoruro terciario (R₃C-F): -142.0 ppm');
      }
    }
  } else if (hostEl === 'P') {
    delta = -68.0;
    label = 'P-F';
    confidence = 'medium';
    breakdown.push('Base fluoruro de fósforo (P-F): -68.0 ppm');
    js.push({ coupling: 950.0, multiplicity: 'd', pathLength: 1, partnerNucleus: '31P' });
  } else if (hostEl === 'S') {
    delta = 64.0;
    label = 'S-F';
    confidence = 'low';
    breakdown.push('Base fluoruro de azufre (S-F / -SO₂F): +64.0 ppm');
  } else if (hostEl === 'B') {
    delta = -152.0;
    label = 'B-F';
    confidence = 'medium';
    breakdown.push('Base fluoroborato (BF₄⁻ / ArBF₃⁻): -152.0 ppm');
  } else {
    delta = -140.0;
    label = `${hostEl}-F`;
    confidence = 'low';
    breakdown.push(`Regla genérica ${hostEl}-F: -140.0 ppm`);
  }

  // Add realistic 19F–1H and 19F–19F couplings for 19F (proton-coupled by default unless decoupled)
  if (hostEl === 'C') {
    // 2J(F,H) geminal on host carbon (~47–55 Hz)
    const gemH = g.hCount[host];
    if (gemH > 0 && !g.aromatic[host]) {
      const jGem = fCountOnHost >= 2 ? 55.0 : 47.0;
      js.push({
        coupling: jGem,
        multiplicity: singleMultSymbol(gemH),
        pathLength: 2,
        partnerNucleus: '1H',
      });
    }

    // 3J(F,H) vicinal protons on carbons bonded to host
    let vicHCount = 0;
    let orthoArH = 0;
    for (const e of hostAdj) {
      if (e.to === fIdx || g.elements[e.to] !== 'C') continue;
      if (g.aromatic[host] && g.aromatic[e.to]) {
        orthoArH += g.hCount[e.to];
      } else if (!g.aromatic[host]) {
        vicHCount += g.hCount[e.to];
      }
    }
    if (orthoArH > 0 && fCountOnHost === 1) {
      js.push({
        coupling: 8.5,
        multiplicity: singleMultSymbol(orthoArH),
        pathLength: 3,
        partnerNucleus: '1H',
      });
    } else if (vicHCount > 0) {
      const jVic = fCountOnHost === 3 ? 10.5 : 22.0;
      js.push({
        coupling: jVic,
        multiplicity: singleMultSymbol(vicHCount),
        pathLength: 3,
        partnerNucleus: '1H',
      });
    }

    // 3J(F,F) with non-equivalent vicinal F atoms
    const dist = bfsDistances(g.adj, fIdx, 3);
    let vicNonEqF = 0;
    for (let j = 0; j < g.elements.length; j += 1) {
      if (j === fIdx || g.elements[j] !== 'F') continue;
      if (dist[j] === 3 && g.symClass[j] !== g.symClass[fIdx]) {
        vicNonEqF += 1;
      }
    }
    if (vicNonEqF > 0) {
      js.push({
        coupling: 11.0,
        multiplicity: singleMultSymbol(vicNonEqF),
        pathLength: 3,
        partnerNucleus: '19F',
      });
    }
  }

  js.sort((a, b) => b.coupling - a.coupling);
  return { delta: Number(delta.toFixed(1)), label, js, confidence, breakdown };
}

/**
 * Predicts 31P{1H} NMR chemical shift (ppm rel. to 85% H3PO4 = 0) for a single P atom.
 */
function predictSingleP31(
  g: SimpleMolGraph,
  pIdx: number,
): { delta: number; label: string; js: NmrCoupling[]; confidence: NmrConfidence; breakdown: string[] } {
  const nbs = g.adj[pIdx].filter((e) => g.elements[e.to] !== 'H');
  const breakdown: string[] = [];
  const js: NmrCoupling[] = [];

  const oxoO = nbs.filter((e) => g.elements[e.to] === 'O' && e.order === 2).length;
  const thionoS = nbs.filter((e) => g.elements[e.to] === 'S' && e.order === 2).length;
  const singleO = nbs.filter((e) => g.elements[e.to] === 'O' && e.order === 1);
  const cNbs = nbs.filter((e) => g.elements[e.to] === 'C');
  const nNbs = nbs.filter((e) => g.elements[e.to] === 'N');
  const fNbs = nbs.filter((e) => g.elements[e.to] === 'F');
  const clNbs = nbs.filter((e) => g.elements[e.to] === 'Cl');

  const arylC = cNbs.filter((e) => g.aromatic[e.to]).length;
  const alkylC = cNbs.length - arylC;

  let delta = 0.0;
  let label = 'P';
  let confidence: NmrConfidence = 'medium';

  if (oxoO >= 1) {
    // Pentavalent P=O family
    if (singleO.length === 3 && cNbs.length === 0) {
      // Phosphate P(=O)(OR)3 / H3PO4
      const arylO = singleO.filter((e) => g.adj[e.to].some((x) => x.to !== pIdx && g.aromatic[x.to])).length;
      delta = arylO > 0 ? -1.0 - arylO * 5.3 : -1.0;
      label = arylO > 0 ? 'P(=O)(OAr)₃' : 'P(=O)(OR)₃';
      confidence = 'high';
      breakdown.push(`Base fosfato P(=O)(OR)₃ (H₃PO₄ = 0): -1.0 ppm`);
      if (arylO > 0) breakdown.push(`Efecto ariloxi (${arylO}× OAr): ${(arylO * -5.3).toFixed(1)} ppm`);
    } else if (singleO.length === 2 && cNbs.length === 1) {
      // Phosphonate R-P(=O)(OR')2
      delta = arylC === 1 ? 18.5 : 30.0;
      label = arylC === 1 ? 'Ar-P(=O)(OR)₂' : 'R-P(=O)(OR)₂';
      confidence = 'high';
      breakdown.push(`Base fosfonato ${label}: +${delta.toFixed(1)} ppm`);
    } else if (singleO.length === 1 && cNbs.length === 2) {
      // Phosphinate R2P(=O)(OR')
      delta = 48.0 - arylC * 8.0;
      label = 'R₂P(=O)(OR)';
      confidence = 'medium';
      breakdown.push(`Base fosfinato R₂P(=O)(OR): +${delta.toFixed(1)} ppm`);
    } else if (cNbs.length === 3) {
      // Phosphine oxide R3P=O
      delta = 44.0 - arylC * 5.0; // Ph3P=O ~ +29 ppm, Et3P=O ~ +48 ppm
      label = arylC === 3 ? 'Ph₃P=O' : 'R₃P=O';
      confidence = 'high';
      breakdown.push(`Base óxido de fosfina ${label}: +${delta.toFixed(1)} ppm`);
    } else if (nNbs.length >= 2) {
      // Phosphoramide (e.g. HMPA ~ +23 ppm)
      delta = 23.0;
      label = 'P(=O)(NR₂)₃';
      confidence = 'medium';
      breakdown.push('Base fosforamida (tipo HMPA): +23.0 ppm');
    } else {
      delta = 18.0;
      label = 'P=O';
      confidence = 'low';
      breakdown.push('Regla genérica P(=O): +18.0 ppm');
    }
  } else if (thionoS >= 1) {
    // Thiophosphoryl P=S (~40-65 ppm downfield vs P=O)
    delta = singleO.length === 3 ? 68.0 : singleO.length === 2 ? 92.0 : 45.0;
    label = 'P=S';
    confidence = 'medium';
    breakdown.push(`Base tiofosforilo (P=S): +${delta.toFixed(1)} ppm`);
  } else if (g.charges[pIdx] > 0 && cNbs.length === 4) {
    // Quaternary phosphonium R4P+
    delta = 23.0 + alkylC * 2.5;
    label = 'R₄P⁺';
    confidence = 'high';
    breakdown.push(`Base sal de fosfonio (R₄P⁺): +${delta.toFixed(1)} ppm`);
  } else if (singleO.length === 3 && cNbs.length === 0) {
    // Phosphite P(OR)3
    const arylO = singleO.filter((e) => g.adj[e.to].some((x) => x.to !== pIdx && g.aromatic[x.to])).length;
    delta = 139.0 - arylO * 4.0;
    label = 'P(OR)₃';
    confidence = 'high';
    breakdown.push(`Base fosfito P(OR)₃: +${delta.toFixed(1)} ppm`);
  } else if (cNbs.length === 3) {
    // Trivalent phosphine PR3 (PPh3 = -6.0, PEt3 = -20, PMe3 = -62, PCy3 = +10)
    const methyls = cNbs.filter((e) => !g.aromatic[e.to] && g.hCount[e.to] >= 3).length;
    const secondaryAlkyl = cNbs.filter((e) => !g.aromatic[e.to] && g.hCount[e.to] === 1).length;
    const tertAlkyl = cNbs.filter((e) => !g.aromatic[e.to] && g.hCount[e.to] === 0).length;
    delta = arylC * (-2.0) + methyls * (-20.5) + (alkylC - methyls - secondaryAlkyl - tertAlkyl) * (-6.5) + secondaryAlkyl * 3.5 + tertAlkyl * 20.5;
    label = arylC === 3 ? 'PPh₃' : 'PR₃';
    confidence = 'high';
    breakdown.push(`Base fosfina trivalente (${label}, suma de incrementos Grim–McFarlane): ${delta >= 0 ? '+' : ''}${delta.toFixed(1)} ppm`);
  } else if (clNbs.length === 3) {
    delta = 219.0;
    label = 'PCl₃';
    confidence = 'high';
    breakdown.push('Base PCl₃: +219.0 ppm');
  } else if (fNbs.length >= 6) {
    delta = -144.0;
    label = 'PF₆⁻';
    confidence = 'high';
    breakdown.push('Base hexafluorofosfato (PF₆⁻): -144.0 ppm');
  } else {
    delta = 0.0;
    label = 'P';
    confidence = 'low';
    breakdown.push('Regla genérica ³¹P (ref. H₃PO₄): 0.0 ppm');
  }

  // 1J(P,F) heteronuclear coupling (not decoupled in 31P{1H}!)
  if (fNbs.length > 0) {
    const jPF = fNbs.length >= 6 ? 710.0 : 950.0;
    js.push({
      coupling: jPF,
      multiplicity: singleMultSymbol(fNbs.length),
      pathLength: 1,
      partnerNucleus: '19F',
    });
  }

  // 2J(P,P) with another non-equivalent P atom (e.g. pyrophosphates, bisphosphines)
  const dist = bfsDistances(g.adj, pIdx, 3);
  let coupledP = 0;
  for (let j = 0; j < g.elements.length; j += 1) {
    if (j === pIdx || g.elements[j] !== 'P') continue;
    if ((dist[j] === 2 || dist[j] === 3) && g.symClass[j] !== g.symClass[pIdx]) {
      coupledP += 1;
    }
  }
  if (coupledP > 0) {
    js.push({
      coupling: 20.0,
      multiplicity: singleMultSymbol(coupledP),
      pathLength: 2,
      partnerNucleus: '31P',
    });
  }

  return { delta: Number(delta.toFixed(1)), label, js, confidence, breakdown };
}

/**
 * Predicts direct 19F or 31P{1H} NMR spectrum locally from a 2D/3D Radicraft drawing.
 */
export function predictHeteroNucleusOffline(
  drawing: NmrDrawing,
  nucleus: '19F' | '31P',
  molfile: string,
  solvent: NmrSolvent = 'CDCl3',
): NmrPrediction {
  const targetElement = nucleus === '19F' ? 'F' : 'P';
  const g = buildSimpleGraph(drawing);

  // Group target atoms by symmetry class
  const groups = new Map<number, number[]>();
  for (let i = 0; i < g.elements.length; i += 1) {
    if (g.elements[i] !== targetElement) continue;
    const sc = g.symClass[i];
    if (!groups.has(sc)) groups.set(sc, []);
    groups.get(sc)!.push(i);
  }

  const signals: NmrSignal[] = [];
  let seq = 0;
  for (const [, indices] of groups) {
    seq += 1;
    const rep = indices[0];
    const pred = nucleus === '19F' ? predictSingleF19(g, rep) : predictSingleP31(g, rep);
    const mult = pred.js.length === 0
      ? 's'
      : pred.js.length === 1
        ? (pred.js[0].multiplicity || 'd')
        : multiplicityFromCounts(
          pred.js.map((j) => {
            const m = j.multiplicity ?? 'd';
            return m === 'd' ? 1 : m === 't' ? 2 : m === 'q' ? 3 : m === 'quint' ? 4 : m === 'sext' ? 5 : m === 'sept' ? 6 : 1;
          }),
        );

    signals.push({
      id: `off-${nucleus}-${seq}`,
      nucleus,
      delta: pred.delta,
      nbAtoms: indices.length,
      multiplicity: mult,
      js: pred.js,
      heavyAtomIndices: indices,
      label: pred.label,
      confidence: pred.confidence,
      sourceRule: 'additive',
      breakdown: pred.breakdown,
    });
  }

  signals.sort((a, b) => b.delta - a.delta);

  return {
    nucleus,
    source: 'offline',
    signals,
    usedFallback: false,
    warnings: [],
    molfile,
    solvent,
    hoseHits: 0,
  };
}
