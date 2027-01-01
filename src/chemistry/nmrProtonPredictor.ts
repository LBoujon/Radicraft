import { NMR_SOLVENTS, lookupHoseShift, type NmrSolvent } from './nmrHoseDb.ts';
import type { Conformer3dNmrData } from './nmrKarplus3d.ts';
import type {
  MolGraph,
  NmrConfidence,
  NmrCoupling,
  NmrPhMode,
  NmrSourceRule,
  ProtonSignalDraft,
} from './nmrTypes.ts';
import {
  classifyCarbonyl,
  describeSubstituent,
  detectAlkeneTrans,
  detectQuinoneKind,
  fmtSigned,
  getExplicitHNeighbors,
  getHoseCodesForAtom,
  isAlleneCenter,
  isAmideNitrogen,
  isBasicAliphaticAmineN,
  isCarbonylCarbon,
  isConjugatedToCarbonyl,
  isDiastereotopicCH2,
  isEsterOxygen,
  isHeteroSp3Carbon,
  isKnownSubstituentElement,
  isNitrileCarbon,
  isNitroNitrogen,
  isPhosphonateP,
  isPhosphonylP,
  isStereogenicCenter,
  isSulfoxideS,
  isSulfonylS,
  ringGraphDistance,
  totalHOnAtom,
} from './nmrMolGraph.ts';
import { inferMultiplicityFromJs } from './nmrZakodiumParser.ts';
import {
  alkeneSubIncrementsH,
  appendSolventLine,
  aromaticSubIncrements,
  computeHeteronuclearCouplings,
  diastereotopicParams,
  lookupHeteroOrFusedBase,
  mergeHeteroJs,
  multLetterForCount,
  shooleryIncrementH,
  vicinalJBetweenSp3,
} from './nmrEmpiricalRules.ts';

export function predictProtonDeltaAndJs(
  g: MolGraph,
  idx: number,
  symClasses: string[],
  includeExchangeable: boolean,
  solvent: NmrSolvent,
  firstOrderOnly = false,
  conformer3d?: Conformer3dNmrData | null,
  phMode: NmrPhMode = 'neutral',
): ProtonSignalDraft | null {
  const el = g.atoms[idx].element;
  const hCount = totalHOnAtom(g, idx);
  if (hCount <= 0) return null;

  const solOff = NMR_SOLVENTS[solvent].deltaOffset1H;
  const heavyNb = g.adj[idx].filter((e) => g.atoms[e.to].element !== 'H');

  // Exchangeable protons (OH, NH, SH) — omitted by default to match nmrdb.org (C-H only),
  // and suppressed in protic deuterated solvents (D₂O, CD₃OD) due to rapid H/D exchange.
  if (el === 'O' || el === 'N' || el === 'S') {
    if (!includeExchangeable) return null;
    if (solvent === 'D2O' || solvent === 'MeOD') return null;
  }
  const makeExch = (base: number, off: number, label: string): ProtonSignalDraft => {
    const breakdown = [
      `Base protón intercambiable (${label}): ${base.toFixed(2)} ppm`,
      'Sensible a concentración, temperatura y puentes de H',
    ];
    appendSolventLine(breakdown, solvent, off, 2);
    return {
      delta: base + off,
      js: [],
      multiplicity: 'br s',
      label,
      exchangeable: true,
      confidence: 'low',
      sourceRule: 'additive',
      breakdown,
    };
  };
  if (el === 'O') {
    if (heavyNb.length === 1) {
      const nb = heavyNb[0].to;
      if (isCarbonylCarbon(g, nb)) return makeExch(11.4, solOff.cooh, 'COOH');
      if (g.aromaticAtom[nb]) return makeExch(5.5, solOff.arOh, 'Ar-OH');
      return makeExch(2.6, solOff.oh, 'OH');
    }
    return makeExch(4.7, 0, 'H₂O');
  }
  if (el === 'N') {
    if (heavyNb.some((e) => isCarbonylCarbon(g, e.to))) return makeExch(7.4, solOff.conh, 'CONH');
    if (heavyNb.some((e) => g.aromaticAtom[e.to])) return makeExch(4.0, solOff.nh, 'Ar-NH');
    return makeExch(1.8, solOff.nh, 'NH');
  }
  if (el === 'S') {
    const isAr = heavyNb.some((e) => g.aromaticAtom[e.to]);
    return makeExch(isAr ? 3.5 : 1.5, 0, 'SH');
  }
  if (el !== 'C') return null;

  // Heteronuclear 19F / 31P couplings on 1H (spin-1/2, 100% natural abundance)
  const heteroJs = computeHeteronuclearCouplings(g, idx, symClasses, '1H');

  // Attempt high-specificity hierarchical HOSE lookup (sphere >= 2, or full-molecule sphere 1)
  const hoseCodes = getHoseCodesForAtom(g, idx, 4);
  const hoseHit = lookupHoseShift(hoseCodes, '1H', 2);
  const hoseConfidence = (hit: NonNullable<typeof hoseHit>): NmrConfidence =>
    hit.sphere >= 3 || hit.sphere === hoseCodes.length ? 'high' : 'medium';
  const hoseBreakdown = (hit: NonNullable<typeof hoseHit>, solOffset: number): string[] => {
    const fullTag = hit.sphere === hoseCodes.length ? ' (molécula completa)' : '';
    const lines = [`HOSE esfera ${hit.sphere}${fullTag} (referencia CDCl₃): ${hit.delta.toFixed(2)} ppm`];
    appendSolventLine(lines, solvent, solOffset, 2);
    return lines;
  };

  // Aldehyde H
  if (isCarbonylCarbon(g, idx) && hCount >= 1) {
    const vicSp3 = heavyNb.find((e) => g.atoms[e.to].element === 'C' && g.hybridization[e.to] === 'sp3');
    const vicSp2 = heavyNb.find((e) => (
      g.atoms[e.to].element === 'C' &&
      g.hybridization[e.to] === 'sp2' &&
      !g.aromaticAtom[e.to] &&
      !isCarbonylCarbon(g, e.to)
    ));
    const baseJs: NmrCoupling[] = [];
    if (vicSp3) {
      const vicH = totalHOnAtom(g, vicSp3.to);
      if (vicH > 0) baseJs.push({ coupling: 2.2, multiplicity: multLetterForCount(vicH), pathLength: 3 });
    } else if (vicSp2) {
      const vicH = totalHOnAtom(g, vicSp2.to);
      if (vicH > 0) baseJs.push({ coupling: 7.7, multiplicity: multLetterForCount(vicH), pathLength: 3 });
    }
    const js = mergeHeteroJs(baseJs, heteroJs);
    const isArAld = heavyNb.some((e) => g.aromaticAtom[e.to]);
    const baseDelta = hoseHit ? hoseHit.delta : (isArAld ? 10.02 : 9.78);
    const breakdown = hoseHit
      ? hoseBreakdown(hoseHit, solOff.aldehyde)
      : [
          `Base aldehído ${isArAld ? 'aromático (ArCHO)' : 'alifático (RCHO)'}: ${baseDelta.toFixed(2)} ppm`,
        ];
    if (!hoseHit) appendSolventLine(breakdown, solvent, solOff.aldehyde, 2);
    return {
      delta: baseDelta + solOff.aldehyde,
      js,
      multiplicity: inferMultiplicityFromJs(js, '1H'),
      label: hoseHit?.label ?? 'CHO',
      hoseSphere: hoseHit?.sphere,
      confidence: hoseHit ? hoseConfidence(hoseHit) : 'medium',
      sourceRule: hoseHit ? 'hose' : 'additive',
      breakdown,
    };
  }

  // Aromatic ring proton (check heterocycles / fused rings first, then substituted benzene)
  if (g.aromaticAtom[idx]) {
    const hetFused = lookupHeteroOrFusedBase(g, idx, '1H');
    if (hetFused) {
      let delta = hetFused.delta;
      const rSet = new Set(hetFused.ringNodes);
      const breakdown = [`Base heterociclo/fusionado ${hetFused.label} (CDCl₃): ${hetFused.delta.toFixed(2)} ppm`];
      let exoSubs = 0;
      let hasExoticSub = false;
      // Add substituent increments if ring carries exocyclic substituents
      for (const node of hetFused.ringNodes) {
        const subs = g.adj[node].filter((e) => !rSet.has(e.to) && g.atoms[e.to].element !== 'H');
        if (!subs.length) continue;
        const dist = ringGraphDistance(g, rSet, idx, node);
        if (dist < 1 || dist > 3) continue;
        for (const s of subs) {
          exoSubs += 1;
          if (!isKnownSubstituentElement(g.atoms[s.to].element)) hasExoticSub = true;
          const inc = aromaticSubIncrements(g, node, s.to);
          const posName = dist === 1 ? 'orto' : dist === 2 ? 'meta' : 'para';
          const val = dist === 1 ? inc.hOrtho : dist === 2 ? inc.hMeta : inc.hPara;
          delta += val;
          if (Math.abs(val) >= 0.005) {
            breakdown.push(`${posName} ${describeSubstituent(g, node, s.to)}: ${fmtSigned(val, 2)} ppm`);
          }
        }
      }
      // D2O acidic protonation of basic aromatic N heterocycles (pyridinium/imidazolium downfield shift)
      if (solvent === 'D2O' && phMode === 'acidic') {
        const hasBasicRingN = hetFused.ringNodes.some((v) => g.atoms[v].element === 'N' && totalHOnAtom(g, v) === 0);
        if (hasBasicRingN) {
          const dN = Math.min(
            ...hetFused.ringNodes
              .filter((v) => g.atoms[v].element === 'N' && totalHOnAtom(g, v) === 0)
              .map((nv) => ringGraphDistance(g, rSet, idx, nv)),
          );
          const pShift = dN === 1 ? 0.45 : dN === 3 ? 0.82 : 0.65;
          delta += pShift;
          breakdown.push(`Protonación en D₂O ácida (N⁺H): ${fmtSigned(pShift, 2)} ppm`);
        }
      }
      appendSolventLine(breakdown, solvent, solOff.aromatic, 2);
      const js = mergeHeteroJs(hetFused.js ?? [], heteroJs);
      const confidence: NmrConfidence = exoSubs === 0 ? 'high' : (exoSubs <= 2 && !hasExoticSub ? 'medium' : 'low');
      return {
        delta: Math.max(5.5, Math.min(10.5, delta + solOff.aromatic)),
        js,
        multiplicity: inferMultiplicityFromJs(js, '1H'),
        label: hetFused.label,
        confidence,
        sourceRule: 'heterocycle',
        breakdown,
      };
    }

    const ring6 = g.rings.find((r) => r.length === 6 && r.includes(idx));
    if (ring6) {
      let delta = hoseHit ? hoseHit.delta : 7.26;
      const pos = ring6.indexOf(idx);
      const breakdown: string[] = [];
      let totalSubs = 0;
      let hasExoticSub = false;
      if (hoseHit) {
        breakdown.push(...hoseBreakdown(hoseHit, solOff.aromatic));
      } else {
        breakdown.push('Base benceno: 7.26 ppm');
        for (let d = 1; d <= 5; d += 1) {
          const other = ring6[(pos + d) % 6];
          const dist = Math.min(d, 6 - d);
          const subs = g.adj[other].filter((e) => !ring6.includes(e.to) && g.atoms[e.to].element !== 'H');
          for (const s of subs) {
            totalSubs += 1;
            if (!isKnownSubstituentElement(g.atoms[s.to].element)) hasExoticSub = true;
            const inc = aromaticSubIncrements(g, other, s.to);
            const posName = dist === 1 ? 'orto' : dist === 2 ? 'meta' : 'para';
            const val = dist === 1 ? inc.hOrtho : dist === 2 ? inc.hMeta : inc.hPara;
            delta += val;
            if (Math.abs(val) >= 0.005) {
              breakdown.push(`${posName} ${describeSubstituent(g, other, s.to)}: ${fmtSigned(val, 2)} ppm`);
            }
          }
        }
        appendSolventLine(breakdown, solvent, solOff.aromatic, 2);
      }
      const symSelf = symClasses[idx];
      const isDiffH = (v: number) => g.atoms[v].element === 'C' && totalHOnAtom(g, v) > 0 && symClasses[v] !== symSelf;
      const orthoHCount = [ring6[(pos + 1) % 6], ring6[(pos + 5) % 6]].filter(isDiffH).length;
      const metaHCount = [ring6[(pos + 2) % 6], ring6[(pos + 4) % 6]].filter(isDiffH).length;
      const paraHCount = isDiffH(ring6[(pos + 3) % 6]) ? 1 : 0;
      const baseJs: NmrCoupling[] = [];
      // Symmetric long-range aromatic couplings (3J ortho ~8.0 Hz, 4J meta ~1.4 Hz, 5J para ~0.5 Hz)
      // skipping magnetically equivalent ring positions (fixes benzene s, 6H and p-xylene s, 4H)
      if (orthoHCount === 1) baseJs.push({ coupling: 8.0, multiplicity: 'd', pathLength: 3 });
      else if (orthoHCount === 2) baseJs.push({ coupling: 7.7, multiplicity: 't', pathLength: 3 });
      if (metaHCount === 1) baseJs.push({ coupling: 1.4, multiplicity: 'd', pathLength: 4 });
      else if (metaHCount === 2) baseJs.push({ coupling: 1.4, multiplicity: 't', pathLength: 4 });
      if (paraHCount === 1 && orthoHCount >= 1) baseJs.push({ coupling: 0.5, multiplicity: 'd', pathLength: 5 });
      const js = mergeHeteroJs(baseJs, heteroJs);
      // D2O basic phenolate deprotonation (Ar-OH -> Ar-O⁻ upfield shift on ortho/para H)
      if (solvent === 'D2O' && phMode === 'basic') {
        for (let d = 1; d <= 5; d += 1) {
          const other = ring6[(pos + d) % 6];
          const dist = Math.min(d, 6 - d);
          const hasPhenolOH = g.adj[other].some((e) => (
            !ring6.includes(e.to) && g.atoms[e.to].element === 'O' && totalHOnAtom(g, e.to) >= 1
          ));
          if (hasPhenolOH) {
            const pShift = dist === 1 ? -0.35 : dist === 3 ? -0.55 : -0.10;
            delta += pShift;
            breakdown.push(`Desprotonación fenolato en D₂O básica (Ar-O⁻): ${fmtSigned(pShift, 2)} ppm`);
          }
        }
      }
      const confidence: NmrConfidence = hoseHit
        ? hoseConfidence(hoseHit)
        : (totalSubs <= 2 && !hasExoticSub ? 'medium' : 'low');
      return {
        delta: Math.max(5.5, Math.min(9.8, delta + solOff.aromatic)),
        js,
        multiplicity: inferMultiplicityFromJs(js, '1H'),
        label: hoseHit?.label ?? 'Ar-H',
        hoseSphere: hoseHit?.sphere,
        confidence,
        sourceRule: hoseHit ? 'hose' : 'additive',
        breakdown,
      };
    }
  }

  // Alkene proton (Pascual-Meier-Simon), plus allenes (=C=) and quinones
  if (g.hybridization[idx] === 'sp2') {
    const doubleEdge = heavyNb.find((e) => e.order === 2 && g.atoms[e.to].element === 'C');
    if (doubleEdge) {
      const partnerIdx = doubleEdge.to;
      // Allenic terminal proton (H-C=C=C)
      if (isAlleneCenter(g, partnerIdx)) {
        const selfAlkyl = heavyNb.filter((e) => e.to !== partnerIdx && g.atoms[e.to].element === 'C').length;
        const alleneH = 4.67 + 0.38 * selfAlkyl;
        const breakdown = [`Base aleno (=CH): 4.67 ppm`];
        if (selfAlkyl > 0) breakdown.push(`Sustituyente alquilo geminal (${selfAlkyl}): ${fmtSigned(0.38 * selfAlkyl, 2)} ppm`);
        appendSolventLine(breakdown, solvent, solOff.alkene, 2);
        return {
          delta: alleneH + solOff.alkene,
          js: heteroJs,
          multiplicity: inferMultiplicityFromJs(heteroJs, '1H'),
          label: '=CH (allene)',
          confidence: 'medium',
          sourceRule: 'additive',
          breakdown,
        };
      }
      // Quinone ring proton (1,4- or 1,2-quinone)
      const qKind = detectQuinoneKind(g, idx);
      if (qKind) {
        const baseQ = qKind === 'para' ? 6.78 : 6.60;
        const breakdown = [`Base quinona (${qKind === 'para' ? '1,4' : '1,2'}): ${baseQ.toFixed(2)} ppm`];
        appendSolventLine(breakdown, solvent, solOff.aromatic, 2);
        return {
          delta: baseQ + solOff.aromatic,
          js: heteroJs,
          multiplicity: inferMultiplicityFromJs(heteroJs, '1H'),
          label: '=CH (quinone)',
          confidence: 'medium',
          sourceRule: 'additive',
          breakdown,
        };
      }
      let delta = 5.25;
      const breakdown = ['Base alqueno (Pascual–Meier–Simon): 5.25 ppm'];
      const selfSubs = heavyNb.filter((e) => e.to !== partnerIdx);
      let hasExoticSub = false;
      for (const s of selfSubs) {
        if (!isKnownSubstituentElement(g.atoms[s.to].element)) hasExoticSub = true;
        const v = alkeneSubIncrementsH(g, idx, s.to).gem;
        delta += v;
        if (Math.abs(v) >= 0.005) breakdown.push(`gem ${describeSubstituent(g, idx, s.to)}: ${fmtSigned(v, 2)} ppm`);
      }
      const partnerSubs = g.adj[partnerIdx].filter((e) => e.to !== idx && g.atoms[e.to].element !== 'H');
      for (const s of partnerSubs) {
        if (!isKnownSubstituentElement(g.atoms[s.to].element)) hasExoticSub = true;
      }
      const baseJs: NmrCoupling[] = [];
      const partnerH = totalHOnAtom(g, partnerIdx);
      let ambiguousGeom = false;
      if (partnerSubs.length === 2) {
        const inc0 = alkeneSubIncrementsH(g, partnerIdx, partnerSubs[0].to);
        const inc1 = alkeneSubIncrementsH(g, partnerIdx, partnerSubs[1].to);
        const avg = (inc0.cis + inc1.trans + inc0.trans + inc1.cis) / 2;
        delta += avg;
        breakdown.push(`cis/trans promedio (${describeSubstituent(g, partnerIdx, partnerSubs[0].to)}, ${describeSubstituent(g, partnerIdx, partnerSubs[1].to)}): ${fmtSigned(avg, 2)} ppm`);
      } else if (partnerSubs.length === 1) {
        const inc = alkeneSubIncrementsH(g, partnerIdx, partnerSubs[0].to);
        const subName = describeSubstituent(g, partnerIdx, partnerSubs[0].to);
        // Terminal monosubstituted =CH2 (e.g. styrene, methyl acrylate): emit distinct H_trans and H_cis 1H dd signals
        if (hCount === 2 && selfSubs.length === 0 && partnerH === 1) {
          const dTrans = Math.max(4.0, Math.min(9.0, 5.25 + inc.cis + solOff.alkene));
          const dCis = Math.max(4.0, Math.min(9.0, 5.25 + inc.trans + solOff.alkene));
          const hiD = Math.max(dTrans, dCis);
          const loD = Math.min(dTrans, dCis);
          const hiIsTrans = dTrans >= dCis;
          const makeTerm = (dVal: number, isTransH: boolean, role: 'a' | 'b'): ProtonSignalDraft => {
            const termJs = mergeHeteroJs([
              { coupling: isTransH ? 17.3 : 10.5, multiplicity: 'd', pathLength: 3 },
              { coupling: 1.5, multiplicity: 'd', pathLength: 2 },
            ], heteroJs);
            const tBreak = [
              'Base alqueno (Pascual–Meier–Simon): 5.25 ppm',
              `${isTransH ? 'cis' : 'trans'} ${subName}: ${fmtSigned(isTransH ? inc.cis : inc.trans, 2)} ppm`,
            ];
            appendSolventLine(tBreak, solvent, solOff.alkene, 2);
            return {
              delta: dVal,
              js: termJs,
              multiplicity: inferMultiplicityFromJs(termJs, '1H'),
              label: isTransH ? '=CH₂ (trans)' : '=CH₂ (cis)',
              subRole: role,
              confidence: hasExoticSub ? 'low' : 'medium',
              sourceRule: 'additive',
              breakdown: tBreak,
            };
          };
          const draftA = makeTerm(hiD, hiIsTrans, 'a');
          const draftB = makeTerm(loD, !hiIsTrans, 'b');
          return { ...draftA, delta: (hiD + loD) / 2, pair: [draftA, draftB] };
        }
        const isTrans = detectAlkeneTrans(g.atoms, idx, partnerIdx, selfSubs[0]?.to, partnerSubs[0].to);
        if (isTrans === true) {
          delta += inc.cis;
          breakdown.push(`cis ${subName} (E/trans): ${fmtSigned(inc.cis, 2)} ppm`);
          if (partnerH === 1) baseJs.push({ coupling: 15.2, multiplicity: 'd', pathLength: 3 });
        } else if (isTrans === false) {
          delta += inc.trans;
          breakdown.push(`trans ${subName} (Z/cis): ${fmtSigned(inc.trans, 2)} ppm`);
          if (partnerH === 1) baseJs.push({ coupling: 10.2, multiplicity: 'd', pathLength: 3 });
        } else {
          ambiguousGeom = true;
          const avg = (inc.cis + inc.trans) / 2;
          delta += avg;
          breakdown.push(`cis/trans promedio ${subName}: ${fmtSigned(avg, 2)} ppm`);
          if (partnerH === 1) baseJs.push({ coupling: 12.8, multiplicity: 'd', pathLength: 3 });
        }
      } else if (partnerH === 2) {
        baseJs.push({ coupling: 17.3, multiplicity: 'd', pathLength: 3 });
        baseJs.push({ coupling: 10.5, multiplicity: 'd', pathLength: 3 });
      }
      // Also capture allylic 3J with an adjacent sp3 CHn or conjugated aldehyde -CHO substituent on the same alkene carbon
      for (const s of selfSubs) {
        if (g.atoms[s.to].element === 'C' && g.hybridization[s.to] === 'sp3') {
          const vh = totalHOnAtom(g, s.to);
          if (vh > 0) baseJs.push({ coupling: 6.4, multiplicity: multLetterForCount(vh), pathLength: 3 });
        } else if (g.atoms[s.to].element === 'C' && isCarbonylCarbon(g, s.to) && totalHOnAtom(g, s.to) >= 1) {
          baseJs.push({ coupling: 7.7, multiplicity: 'd', pathLength: 3 });
        }
      }
      appendSolventLine(breakdown, solvent, solOff.alkene, 2);
      const js = mergeHeteroJs(baseJs, heteroJs);
      const totalAlkeneSubs = selfSubs.length + partnerSubs.length;
      const strainedRing = g.ringSizes[idx].some((r) => r <= 4);
      const confidence: NmrConfidence = (totalAlkeneSubs <= 2 && !hasExoticSub && !strainedRing && !ambiguousGeom) ? 'medium' : 'low';
      return {
        delta: Math.max(4.0, Math.min(9.0, delta + solOff.alkene)),
        js,
        multiplicity: inferMultiplicityFromJs(js, '1H'),
        label: '=CH',
        confidence,
        sourceRule: 'additive',
        breakdown,
      };
    }
  }

  // Terminal alkyne proton (higher shift when conjugated with an aryl ring, e.g. phenylacetylene ~3.08 ppm)
  if (g.hybridization[idx] === 'sp') {
    const tripleEdge = heavyNb.find((e) => e.order >= 3);
    const conjAr = tripleEdge
      ? g.adj[tripleEdge.to].some((e) => e.to !== idx && g.aromaticAtom[e.to])
      : false;
    const useHose = !conjAr && Boolean(hoseHit);
    const baseDelta = conjAr ? 3.08 : (hoseHit ? hoseHit.delta : 2.35);
    const breakdown = useHose && hoseHit
      ? hoseBreakdown(hoseHit, solOff.aliphatic)
      : [`Base alquino terminal ≡CH${conjAr ? ' (conjugado Ar)' : ''}: ${baseDelta.toFixed(2)} ppm`];
    if (!useHose) appendSolventLine(breakdown, solvent, solOff.aliphatic, 2);
    const js = mergeHeteroJs([], heteroJs);
    return {
      delta: baseDelta + solOff.aliphatic,
      js,
      multiplicity: inferMultiplicityFromJs(js, '1H'),
      label: '≡CH',
      hoseSphere: useHose ? hoseHit?.sphere : undefined,
      confidence: useHose && hoseHit ? hoseConfidence(hoseHit) : 'medium',
      sourceRule: useHose ? 'hose' : 'additive',
      breakdown,
    };
  }

  // Aliphatic sp3 C-H (HOSE hit preferred, else refined Shoolery-like additive rules)
  const hasAlphaHetero = heavyNb.some((e) => ['O', 'N', 'F', 'Cl', 'Br', 'I', 'S', 'P'].includes(g.atoms[e.to].element));
  const solDelta = hasAlphaHetero ? solOff.alphaHetero : solOff.aliphatic;
  let delta: number;
  const breakdown: string[] = [];
  let confidence: NmrConfidence = 'medium';
  let sourceRule: NmrSourceRule = 'additive';

  if (hoseHit) {
    delta = hoseHit.delta;
    sourceRule = 'hose';
    confidence = hoseConfidence(hoseHit);
    breakdown.push(...hoseBreakdown(hoseHit, solDelta));
  } else {
    let base = hCount >= 3 ? 0.86 : hCount === 2 ? 1.25 : 1.50;
    const groupLbl = hCount >= 3 ? 'CH₃' : hCount === 2 ? 'CH₂' : 'CH';
    breakdown.push(`Base alifático ${groupLbl} (Shoolery): ${base.toFixed(2)} ppm`);
    let strainedOrUnusualRing = false;
    if (g.ringSizes[idx].includes(3)) {
      const isEpoxideRing = g.rings.some((r) => r.length === 3 && r.includes(idx) && r.some((v) => g.atoms[v].element !== 'C'));
      if (isEpoxideRing) {
        base += 0.0; // heterocyclic 3-ring (epoxide/aziridine) handled without strong cyclopropyl shielding
        breakdown.push('Anillo heterocíclico de 3 miembros');
      } else {
        base -= 1.03; // cyclopropane diamagnetic ring-current anisotropy (~0.22 ppm)
        breakdown.push('Anisotropía ciclopropano (anillo 3): -1.03 ppm');
      }
      strainedOrUnusualRing = true;
    } else if (g.ringSizes[idx].includes(4)) {
      base += 0.25;
      strainedOrUnusualRing = true;
      breakdown.push('Tensión anillo 4 miembros: +0.25 ppm');
    } else if (g.ringSizes[idx].includes(5)) {
      base += 0.14;
      breakdown.push('Anillo 5 miembros: +0.14 ppm');
    } else if (g.ringSizes[idx].includes(6)) {
      base += 0.08;
      breakdown.push('Anillo 6 miembros: +0.08 ppm');
    } else if (g.ringSizes[idx].some((r) => r >= 7)) {
      strainedOrUnusualRing = true;
    }

    const inEpoxide3 = g.rings.some((r) => r.length === 3 && r.includes(idx) && r.some((v) => g.atoms[v].element === 'O'));
    const incPairs = heavyNb
      .map((e) => {
        let val = shooleryIncrementH(g, idx, e.to);
        if (inEpoxide3 && g.atoms[e.to].element === 'O' && g.ringSizes[e.to].includes(3)) {
          val = 1.48; // strained oxirane ring O deshielding (~2.73 ppm for CH2, ~2.98 for CH)
        }
        return {
          nb: e.to,
          val,
          desc: describeSubstituent(g, idx, e.to),
          el: g.atoms[e.to].element,
        };
      })
      .sort((a, b) => b.val - a.val);

    delta = base;
    let strongSubCount = 0;
    let alphaHeteroCount = 0;
    let alphaOCount = 0;
    let hasExoticSub = false;
    incPairs.forEach((item, k) => {
      if (!isKnownSubstituentElement(item.el)) hasExoticSub = true;
      if (item.el !== 'C') alphaHeteroCount += 1;
      if (item.el === 'O') alphaOCount += 1;
      if (Math.abs(item.val) >= 0.8) strongSubCount += 1;
      const eff = k === 0 ? item.val : item.val * (item.val > 0.8 ? 0.78 : 0.9);
      delta += eff;
      if (Math.abs(eff) >= 0.01) {
        breakdown.push(`α ${item.desc}: ${fmtSigned(eff, 2)} ppm`);
      }
    });
    if (alphaOCount >= 2) {
      // Non-additive gem-dioxygen (acetal/hemiacetal/anomeric) attenuation on 1H
      const anomericAdj = g.ringSizes[idx].includes(6) ? -0.45 : -0.72;
      delta += anomericAdj;
      breakdown.push(`Atenuación gem-dioxygen (acetal/hemiacetal): ${fmtSigned(anomericAdj, 2)} ppm`);
    }
    delta = Math.max(0.0, Math.min(8.5, delta));
    appendSolventLine(breakdown, solvent, solDelta, 2);

    const isPolycyclicBridge = g.ringSizes[idx].length >= 2;
    if (strainedOrUnusualRing || isPolycyclicBridge || strongSubCount >= 3 || alphaHeteroCount >= 2 || hasExoticSub) {
      confidence = 'low';
    } else {
      confidence = 'medium';
    }
  }
  delta += solDelta;

  // 3D conformational axial vs. equatorial shielding on 6-membered sp3 ring CH protons
  if (conformer3d && hCount === 1 && g.ringSizes[idx].includes(6)) {
    const orient = conformer3d.ringHOrientation[idx];
    if (orient === 'axial') {
      delta -= 0.25;
      breakdown.push('Conformación 3D (anillo 6): H axial (-0.25 ppm)');
    } else if (orient === 'equatorial') {
      delta += 0.25;
      breakdown.push('Conformación 3D (anillo 6): H ecuatorial (+0.25 ppm)');
    }
  }

  // D2O pH / protonation state shifts for aliphatic amines (acidic) and carboxylic acids (basic)
  if (solvent === 'D2O' && phMode === 'acidic') {
    const hasAlphaBasicN = heavyNb.some((e) => isBasicAliphaticAmineN(g, e.to));
    const hasBetaBasicN = !hasAlphaBasicN && heavyNb.some((e) => (
      g.atoms[e.to].element === 'C' && g.adj[e.to].some((e2) => e2.to !== idx && isBasicAliphaticAmineN(g, e2.to))
    ));
    if (hasAlphaBasicN) {
      delta += 0.55;
      breakdown.push('Protonación amina en D₂O ácida (α-N⁺H): +0.55 ppm');
    } else if (hasBetaBasicN) {
      delta += 0.18;
      breakdown.push('Protonación amina en D₂O ácida (β-N⁺H): +0.18 ppm');
    }
  } else if (solvent === 'D2O' && phMode === 'basic') {
    const hasAlphaAcid = heavyNb.some((e) => isCarbonylCarbon(g, e.to) && classifyCarbonyl(g, e.to) === 'acid');
    if (hasAlphaAcid) {
      delta -= 0.20;
      breakdown.push('Desprotonación carboxilato en D₂O básica (α-COO⁻): -0.20 ppm');
    }
  }

  // Estimate reciprocal vicinal 3J couplings (preserving distinct J classes; merge tighter in ABX mode, looser in 1st-order mode)
  const jMergeTol = firstOrderOnly ? 0.35 : 0.15;
  const mergeAndSortJs = (raw: Array<{ coupling: number; hTotal: number; pathLength: number }>): NmrCoupling[] => {
    const groups: Array<{ couplingSum: number; count: number; hTotal: number; pathLength: number }> = [];
    for (const r of raw) {
      // Never merge a geminal 2J coupling with vicinal 3J couplings
      const match = groups.find((grp) => grp.pathLength === r.pathLength && Math.abs((grp.couplingSum / grp.count) - r.coupling) <= jMergeTol);
      if (match) {
        match.couplingSum += r.coupling * r.hTotal;
        match.count += r.hTotal;
        match.hTotal += r.hTotal;
      } else {
        groups.push({ couplingSum: r.coupling * r.hTotal, count: r.hTotal, hTotal: r.hTotal, pathLength: r.pathLength });
      }
    }
    return groups
      .map((grp) => ({
        coupling: Number((grp.couplingSum / grp.count).toFixed(1)),
        multiplicity: multLetterForCount(grp.hTotal),
        pathLength: grp.pathLength,
      }))
      .filter((j) => Boolean(j.multiplicity))
      .sort((a, b) => b.coupling - a.coupling);
  };

  const selfIsDiast = !firstOrderOnly && isDiastereotopicCH2(g, idx, symClasses);
  const selfIsStereo = !firstOrderOnly && isStereogenicCenter(g, idx, symClasses);
  const rawJs: Array<{ coupling: number; hTotal: number; pathLength: number }> = [];

  for (const e of heavyNb) {
    const nb = e.to;
    if (g.atoms[nb].element === 'C' && g.hybridization[nb] === 'sp3' && !isCarbonylCarbon(g, nb)) {
      // Magnetically equivalent sp3 neighbors do not split each other (e.g. cyclohexane s, 12H; 1,2-dichloroethane s, 4H)
      if (symClasses[nb] === symClasses[idx]) continue;
      const vh = totalHOnAtom(g, nb);
      if (vh <= 0) continue;

      // 3D Haasnoot–Altona Karplus 3J for rigid cyclic C-C bonds when conformer3d is active
      const pairKey = idx < nb ? `${idx}-${nb}` : `${nb}-${idx}`;
      const karplusHit = !firstOrderOnly ? conformer3d?.karplusPairs[pairKey] : undefined;
      if (karplusHit && karplusHit.jList.length > 0) {
        if (hCount === 1 && vh === 1) {
          rawJs.push({ coupling: karplusHit.jList[0], hTotal: 1, pathLength: 3 });
          breakdown.push(karplusHit.summary);
        } else if (hCount === 1 && vh === 2 && karplusHit.jList.length === 2) {
          // CH coupled to rigid ring CH2 -> two distinct Karplus doublets (e.g. ax-ax ~11.5 Hz + ax-eq ~3.5 Hz)
          rawJs.push({ coupling: karplusHit.jList[0], hTotal: 1, pathLength: 3 });
          rawJs.push({ coupling: karplusHit.jList[1], hTotal: 1, pathLength: 3 });
          breakdown.push(karplusHit.summary);
        } else {
          rawJs.push({ coupling: karplusHit.avgJ, hTotal: vh, pathLength: 3 });
          breakdown.push(`Karplus 3D promedio: ${karplusHit.avgJ.toFixed(1)} Hz`);
        }
      } else if (selfIsStereo && isDiastereotopicCH2(g, nb, symClasses)) {
        // When a stereogenic CH couples to an adjacent diastereotopic CH2, split into two reciprocal d couplings (jA and jB)
        const dp = diastereotopicParams(isHeteroSp3Carbon(g, nb));
        rawJs.push({ coupling: dp.jB, hTotal: 1, pathLength: 3 });
        rawJs.push({ coupling: dp.jA, hTotal: 1, pathLength: 3 });
      } else {
        rawJs.push({ coupling: vicinalJBetweenSp3(g, idx, nb), hTotal: vh, pathLength: 3 });
      }
    } else if (g.atoms[nb].element === 'C' && isCarbonylCarbon(g, nb) && totalHOnAtom(g, nb) >= 1) {
      rawJs.push({ coupling: 2.2, hTotal: 1, pathLength: 3 });
    }
  }

  const js = mergeHeteroJs(mergeAndSortJs(rawJs), heteroJs);
  const label = hoseHit?.label ?? (hCount >= 3 ? 'CH₃' : hCount === 2 ? 'CH₂' : 'CH');
  return {
    delta: Math.max(0.0, Math.min(9.5, delta)),
    js,
    multiplicity: inferMultiplicityFromJs(js, '1H'),
    label: selfIsDiast ? `${label} (diast.)` : label,
    diastereotopic: selfIsDiast,
    hoseSphere: hoseHit?.sphere,
    confidence,
    sourceRule,
    breakdown,
  };
}

/**
 * Splits a diastereotopic CH2 carbon into its two magnetically inequivalent 1H
 * signals (H_a downfield, H_b upfield) with geminal 2J and reciprocal Karplus 3J
 * couplings to any adjacent stereogenic center.
 */
export function buildDiastereotopicPair(
  g: MolGraph,
  idx: number,
  symClasses: string[],
  base: ProtonSignalDraft,
): [ProtonSignalDraft, ProtonSignalDraft] {
  const dp = diastereotopicParams(isHeteroSp3Carbon(g, idx));
  const heavyNb = g.adj[idx].filter((e) => g.atoms[e.to].element !== 'H');
  const heteroJs = computeHeteronuclearCouplings(g, idx, symClasses, '1H');

  const buildOne = (role: 'a' | 'b'): ProtonSignalDraft => {
    const raw: Array<{ coupling: number; hTotal: number; pathLength: number }> = [
      { coupling: dp.gemJ, hTotal: 1, pathLength: 2 },
    ];
    for (const e of heavyNb) {
      const nb = e.to;
      if (g.atoms[nb].element === 'C' && g.hybridization[nb] === 'sp3' && !isCarbonylCarbon(g, nb)) {
        const vh = totalHOnAtom(g, nb);
        if (vh <= 0) continue;
        if (isStereogenicCenter(g, nb, symClasses) && vh === 1) {
          raw.push({ coupling: role === 'a' ? dp.jA : dp.jB, hTotal: 1, pathLength: 3 });
        } else {
          raw.push({ coupling: vicinalJBetweenSp3(g, idx, nb), hTotal: vh, pathLength: 3 });
        }
      } else if (g.atoms[nb].element === 'C' && isCarbonylCarbon(g, nb) && totalHOnAtom(g, nb) >= 1) {
        raw.push({ coupling: 2.2, hTotal: 1, pathLength: 3 });
      }
    }

    // Merge identical couplings within the same pathLength and sort largest J first
    const groups: Array<{ couplingSum: number; count: number; hTotal: number; pathLength: number }> = [];
    for (const r of raw) {
      const match = groups.find((grp) => grp.pathLength === r.pathLength && Math.abs((grp.couplingSum / grp.count) - r.coupling) <= 0.15);
      if (match) {
        match.couplingSum += r.coupling * r.hTotal;
        match.count += r.hTotal;
        match.hTotal += r.hTotal;
      } else {
        groups.push({ couplingSum: r.coupling * r.hTotal, count: r.hTotal, hTotal: r.hTotal, pathLength: r.pathLength });
      }
    }
    const homonuclearJs = groups
      .map((grp) => ({
        coupling: Number((grp.couplingSum / grp.count).toFixed(1)),
        multiplicity: multLetterForCount(grp.hTotal),
        pathLength: grp.pathLength,
      }))
      .filter((j) => Boolean(j.multiplicity))
      .sort((a, b) => b.coupling - a.coupling);
    const js = mergeHeteroJs(homonuclearJs, heteroJs);

    const deltaShift = role === 'a' ? dp.deltaSplit : -dp.deltaSplit;
    const baseLabel = base.label.replace(/\s*\(diast\.\)\s*$/, '');
    return {
      delta: Math.max(0.0, Math.min(8.5, base.delta + deltaShift)),
      js,
      multiplicity: inferMultiplicityFromJs(js, '1H'),
      label: `${baseLabel} (H${role === 'a' ? 'ₐ' : 'b'}, diast.)`,
      diastereotopic: true,
      hoseSphere: base.hoseSphere,
      confidence: base.confidence,
      sourceRule: base.sourceRule,
      breakdown: [
        ...base.breakdown,
        `Desdoblamiento diastereotópico H${role === 'a' ? 'ₐ' : 'b'}: ${fmtSigned(deltaShift, 2)} ppm`,
      ],
      subRole: role,
    };
  };

  return [buildOne('a'), buildOne('b')];
}

