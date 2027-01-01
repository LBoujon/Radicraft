import { NMR_SOLVENTS, lookupHoseShift, type NmrSolvent } from './nmrHoseDb.ts';
import type { Conformer3dNmrData } from './nmrKarplus3d.ts';
import type {
  CarbonSignalDraft,
  MolGraph,
  NmrConfidence,
  NmrPhMode,
  NmrSourceRule,
} from './nmrTypes.ts';
import {
  classifyCarbonyl,
  describeSubstituent,
  detectAlkeneTrans,
  detectQuinoneKind,
  fmtSigned,
  getHoseCodesForAtom,
  isAlleneCenter,
  isAmideNitrogen,
  isBasicAliphaticAmineN,
  isBoronateB,
  isCarbonylCarbon,
  isConjugatedToCarbonyl,
  isEsterOxygen,
  isHeteroSp3Carbon,
  isKnownSubstituentElement,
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
import { inferMultiplicityFromJs } from './nmrZakodiumParser.ts';
import {
  appendSolventLine,
  aromaticSubIncrements,
  computeHeteronuclearCouplings,
  lookupHeteroOrFusedBase,
} from './nmrEmpiricalRules.ts';

export function predictCarbonDelta(
  g: MolGraph,
  idx: number,
  symClasses: string[],
  solvent: NmrSolvent,
  conformer3d?: Conformer3dNmrData | null,
  phMode: NmrPhMode = 'neutral',
): CarbonSignalDraft | null {
  if (g.atoms[idx].element !== 'C') return null;
  const solOff = NMR_SOLVENTS[solvent].deltaOffset13C;
  const heavyNb = g.adj[idx].filter((e) => g.atoms[e.to].element !== 'H');
  const hCount = totalHOnAtom(g, idx);

  // Heteronuclear 19F / 31P couplings on 13C{1H} (not decoupled by 1H channel)
  const js = computeHeteronuclearCouplings(g, idx, symClasses, '13C');
  const multiplicity = inferMultiplicityFromJs(js, '13C');

  // High-specificity HOSE reference match (sphere >= 2, or full-molecule sphere 1)
  const hoseCodes = getHoseCodesForAtom(g, idx, 4);
  const hoseHit = lookupHoseShift(hoseCodes, '13C', 2);
  if (hoseHit) {
    const isCarbonyl = isCarbonylCarbon(g, idx);
    const isArom = g.aromaticAtom[idx];
    const off = isCarbonyl ? solOff.carbonyl : isArom ? solOff.aromatic : solOff.aliphatic;
    const fullTag = hoseHit.sphere === hoseCodes.length ? ' (molécula completa)' : '';
    const breakdown = [`HOSE esfera ${hoseHit.sphere}${fullTag} (referencia CDCl₃): ${hoseHit.delta.toFixed(1)} ppm`];
    let phDelta = 0;
    if (solvent === 'D2O' && phMode === 'basic') {
      if (isCarbonyl && classifyCarbonyl(g, idx) === 'acid') {
        phDelta += 4.5;
        breakdown.push('Desprotonación carboxilato en D₂O básica (-COO⁻): +4.5 ppm');
      } else if (isArom && heavyNb.some((e) => g.atoms[e.to].element === 'O' && g.adj[e.to].filter((x) => g.atoms[x.to].element !== 'H').length === 1)) {
        phDelta += 8.5;
        breakdown.push('Desprotonación fenolato en D₂O básica (Ar-O⁻): +8.5 ppm');
      }
    } else if (solvent === 'D2O' && phMode === 'acidic') {
      if (!isArom && !isCarbonyl) {
        if (heavyNb.some((e) => isBasicAliphaticAmineN(g, e.to))) {
          phDelta -= 2.0;
          breakdown.push('Protonación amina en D₂O ácida (α-N⁺H): -2.0 ppm');
        } else if (heavyNb.some((e) => g.atoms[e.to].element === 'C' && g.adj[e.to].some((x) => x.to !== idx && isBasicAliphaticAmineN(g, x.to)))) {
          phDelta -= 3.5;
          breakdown.push('Protonación amina en D₂O ácida (β-N⁺H): -3.5 ppm');
        }
      }
    }
    appendSolventLine(breakdown, solvent, off, 1);
    const confidence: NmrConfidence = (hoseHit.sphere >= 3 || hoseHit.sphere === hoseCodes.length) ? 'high' : 'medium';
    return {
      delta: hoseHit.delta + phDelta + off,
      label: hoseHit.label,
      js,
      multiplicity,
      hoseSphere: hoseHit.sphere,
      confidence,
      sourceRule: 'hose',
      breakdown,
    };
  }

  // Carbonyl carbons
  if (isCarbonylCarbon(g, idx)) {
    const cType = classifyCarbonyl(g, idx);
    const isConj = heavyNb.some((e) => e.order === 1 && (g.aromaticAtom[e.to] || g.hybridization[e.to] === 'sp2'));
    const isAnhydride = cType === 'ester' && heavyNb.some((e) => e.order === 1 && g.atoms[e.to].element === 'O' && g.adj[e.to].some((x) => x.to !== idx && isCarbonylCarbon(g, x.to)));
    const isEnolEster = cType === 'ester' && heavyNb.some((e) => e.order === 1 && g.atoms[e.to].element === 'O' && g.adj[e.to].some((x) => x.to !== idx && g.hybridization[x.to] === 'sp2' && !g.aromaticAtom[x.to] && !isCarbonylCarbon(g, x.to)));
    const isHigherAcid = cType === 'acid' && heavyNb.some((e) => g.atoms[e.to].element === 'C' && g.hybridization[e.to] === 'sp3' && totalHOnAtom(g, e.to) <= 2);
    let base: number;
    let desc: string;
    const inRing4CO = g.ringSizes[idx].includes(4);
    const inRing5CO = g.ringSizes[idx].includes(5);
    const inRing6CO = g.ringSizes[idx].includes(6);
    const qKindCO = detectQuinoneKind(g, idx);
    if (qKindCO) {
      base = qKindCO === 'para' ? 187.2 : 180.0;
      desc = qKindCO === 'para' ? '1,4-quinona' : '1,2-quinona';
    } else if (cType === 'aldehyde') {
      base = isConj ? 192.4 : 201.0;
      desc = isConj ? 'aldehído conjugado' : 'aldehído alifático';
    } else if (cType === 'acid') {
      base = isConj ? 172.3 : isHigherAcid ? 180.5 : 177.5;
      desc = isConj ? 'ácido conjugado' : 'ácido carboxílico';
    } else if (cType === 'ester') {
      if (isAnhydride) { base = 166.5; desc = 'anhídrido'; }
      else if (inRing4CO) { base = 168.4; desc = 'β-lactona (anillo 4)'; }
      else if (inRing5CO) { base = isConj ? 173.5 : 177.5; desc = isConj ? 'γ-lactona conjugada (butenólida)' : 'γ-lactona (anillo 5)'; }
      else if (inRing6CO) { base = isConj ? 161.2 : 171.5; desc = isConj ? 'δ-lactona conjugada (anillo 6)' : 'δ-lactona (anillo 6)'; }
      else if (isEnolEster) { base = 168.0; desc = 'éster de enol'; }
      else { base = isConj ? 166.8 : 171.0; desc = isConj ? 'éster conjugado' : 'éster alifático'; }
    } else if (cType === 'amide') {
      const isImideN = heavyNb.some((e) => (
        g.atoms[e.to].element === 'N'
        && g.adj[e.to].some((x) => x.to !== idx && isCarbonylCarbon(g, x.to))
      ));
      if (hCount >= 1) { base = 162.6; desc = 'formamida'; }
      else if (inRing4CO) { base = 168.0; desc = 'β-lactama (anillo 4)'; }
      else if (inRing5CO) { base = isConj ? 171.0 : 178.0; desc = isConj ? 'γ-lactama conjugada (anillo 5)' : 'γ-lactama (anillo 5)'; }
      else if (inRing6CO) {
        if (isConj) {
          base = isImideN ? 158.5 : 162.0;
          desc = isImideN ? 'δ-lactama conjugada / imida (anillo 6)' : 'δ-lactama conjugada (anillo 6)';
        } else {
          base = 172.0;
          desc = 'δ-lactama (anillo 6)';
        }
      }
      else { base = isConj ? 169.6 : 171.0; desc = isConj ? 'amida conjugada' : 'amida alifática'; }
    } else if (cType === 'carbamate') {
      base = 156.5;
      desc = 'carbamato (-OCONR₂)';
    } else if (cType === 'urea') {
      const isCyclicConjUrea = inRing6CO && heavyNb.some((e) => (
        g.atoms[e.to].element === 'N'
        && g.adj[e.to].some((x) => x.to !== idx && (isCarbonylCarbon(g, x.to) || g.aromaticAtom[x.to] || g.hybridization[x.to] === 'sp2'))
      ));
      base = isCyclicConjUrea ? 152.0 : 158.0;
      desc = isCyclicConjUrea ? 'urea cíclica conjugada (anillo 6)' : 'urea (-NHCONH-)';
    } else if (cType === 'carbonate') {
      base = 156.0;
      desc = 'carbonato';
    } else {
      // Ketone (with cyclic ring strain and conjugation)
      if (isConj) { base = 198.1; desc = 'cetona conjugada'; }
      else if (inRing5CO) { base = 220.5; desc = 'cetona cíclica (5 miembros)'; }
      else if (inRing6CO) { base = 212.0; desc = 'cetona cíclica (6 miembros)'; }
      else { base = 207.5; desc = 'cetona alifática'; }
    }
    const label = cType === 'aldehyde' ? 'CHO'
      : cType === 'acid' ? 'COOH'
      : cType === 'ester' ? (inRing5CO || inRing6CO ? 'C=O (lactone)' : 'C=O (ester)')
      : cType === 'amide' ? (inRing5CO || inRing6CO ? 'C=O (lactam)' : 'C=O (amide)')
      : cType === 'carbamate' ? 'C=O (carbamate)'
      : cType === 'urea' ? 'C=O (urea)'
      : 'C=O';
    const breakdown = [`Base carbonilo (${desc}): ${base.toFixed(1)} ppm`];
    // General Stothers/Pretsch α-alkyl branching deshielding on acyclic non-conjugated carbonyl 13C
    // (e.g. butan-2-one ~209.8, pinacolone ~214.5, diisopropyl ketone ~216.5, methyl pivalate ~178.5 ppm).
    if (!isConj && !inRing5CO && !inRing6CO && !isAnhydride && !isEnolEster
        && (cType === 'ketone' || cType === 'ester' || cType === 'acid' || cType === 'amide' || cType === 'aldehyde')) {
      let branchShift = 0;
      for (const e of heavyNb) {
        if (g.atoms[e.to].element !== 'C' || g.hybridization[e.to] !== 'sp3') continue;
        // Skip α-carbons bearing electronegative heteroatoms (α-amino/alkoxy acids/amides have distinct inductive balance)
        const alphaAdj = g.adj[e.to].filter((x) => x.to !== idx && g.atoms[x.to].element !== 'H');
        if (alphaAdj.some((x) => g.atoms[x.to].element !== 'C')) continue;
        const cDeg = alphaAdj.filter((x) => g.atoms[x.to].element === 'C').length;
        if (cDeg <= 0) continue;
        if (cType === 'ketone') {
          branchShift += cDeg === 1 ? 2.2 : cDeg === 2 ? 4.6 : 7.0;
        } else if (cType === 'acid' && isHigherAcid) {
          // Higher acid base (180.5) already includes one CH2 β-carbon shift (+3.0)
          branchShift += Math.max(0, cDeg - 1) * 2.4;
        } else {
          branchShift += cDeg === 1 ? 2.5 : cDeg === 2 ? 5.0 : 7.5;
        }
      }
      if (branchShift > 0) {
        const clamped = Math.min(11.5, branchShift);
        base += clamped;
        breakdown.push(`Ramificación α (Stothers/Pretsch): ${fmtSigned(clamped, 1)} ppm`);
      }
    }
    if (cType === 'acid' && solvent === 'D2O' && phMode === 'basic') {
      base += 4.5;
      breakdown.push('Desprotonación carboxilato en D₂O básica (-COO⁻): +4.5 ppm');
    }
    appendSolventLine(breakdown, solvent, solOff.carbonyl, 1);
    const strained = g.ringSizes[idx].some((r) => r <= 4);
    return {
      delta: base + solOff.carbonyl,
      label,
      js,
      multiplicity,
      confidence: strained ? 'low' : 'medium',
      sourceRule: 'additive',
      breakdown,
    };
  }

  // Nitrile
  if (isNitrileCarbon(g, idx)) {
    const off = solOff.carbonyl * 0.4;
    const breakdown = ['Base nitrilo C≡N: 118.2 ppm'];
    appendSolventLine(breakdown, solvent, off, 1);
    return {
      delta: 118.2 + off,
      label: 'C≡N',
      js,
      multiplicity,
      confidence: 'medium',
      sourceRule: 'additive',
      breakdown,
    };
  }

  // Aromatic ring carbon (heterocycles / fused aromatics first, then benzene increments)
  if (g.aromaticAtom[idx]) {
    const hetFused = lookupHeteroOrFusedBase(g, idx, '13C');
    if (hetFused) {
      let delta = hetFused.delta;
      const rSet = new Set(hetFused.ringNodes);
      const breakdown = [`Base heterociclo/fusionado ${hetFused.label} (CDCl₃): ${hetFused.delta.toFixed(1)} ppm`];
      let exoSubs = 0;
      let hasExoticSub = false;
      for (const node of hetFused.ringNodes) {
        const subs = g.adj[node].filter((e) => !rSet.has(e.to) && g.atoms[e.to].element !== 'H');
        if (!subs.length) continue;
        const dist = ringGraphDistance(g, rSet, idx, node);
        if (dist > 3) continue;
        for (const s of subs) {
          exoSubs += 1;
          if (!isKnownSubstituentElement(g.atoms[s.to].element)) hasExoticSub = true;
          const inc = aromaticSubIncrements(g, node, s.to);
          const posName = dist === 0 ? 'ipso' : dist === 1 ? 'orto' : dist === 2 ? 'meta' : 'para';
          const val = dist === 0 ? inc.cIpso : dist === 1 ? inc.cOrtho : dist === 2 ? inc.cMeta : inc.cPara;
          delta += val;
          if (Math.abs(val) >= 0.05) {
            breakdown.push(`${posName} ${describeSubstituent(g, node, s.to)}: ${fmtSigned(val, 1)} ppm`);
          }
        }
      }
      appendSolventLine(breakdown, solvent, solOff.aromatic, 1);
      const confidence: NmrConfidence = exoSubs === 0 ? 'high' : (exoSubs <= 2 && !hasExoticSub ? 'medium' : 'low');
      return {
        delta: Math.max(92, Math.min(180, delta + solOff.aromatic)),
        label: hetFused.label,
        js,
        multiplicity,
        confidence,
        sourceRule: 'heterocycle',
        breakdown,
      };
    }

    const ring6 = g.rings.find((r) => r.length === 6 && r.includes(idx));
    if (ring6) {
      let delta = 128.5;
      const breakdown = ['Base benceno: 128.5 ppm'];
      const pos = ring6.indexOf(idx);
      let totalSubs = 0;
      let hasExoticSub = false;
      for (let d = 0; d < 6; d += 1) {
        const other = ring6[(pos + d) % 6];
        const dist = Math.min(d, 6 - d);
        const subs = g.adj[other].filter((e) => !ring6.includes(e.to) && g.atoms[e.to].element !== 'H');
        for (const s of subs) {
          totalSubs += 1;
          if (!isKnownSubstituentElement(g.atoms[s.to].element)) hasExoticSub = true;
          const inc = aromaticSubIncrements(g, other, s.to);
          const posName = dist === 0 ? 'ipso' : dist === 1 ? 'orto' : dist === 2 ? 'meta' : 'para';
          const val = dist === 0 ? inc.cIpso : dist === 1 ? inc.cOrtho : dist === 2 ? inc.cMeta : inc.cPara;
          delta += val;
          if (Math.abs(val) >= 0.05) {
            breakdown.push(`${posName} ${describeSubstituent(g, other, s.to)}: ${fmtSigned(val, 1)} ppm`);
          }
        }
      }
      appendSolventLine(breakdown, solvent, solOff.aromatic, 1);
      const confidence: NmrConfidence = (totalSubs <= 2 && !hasExoticSub) ? 'medium' : 'low';
      return {
        delta: Math.max(95, Math.min(175, delta + solOff.aromatic)),
        label: 'C(Ar)',
        js,
        multiplicity,
        confidence,
        sourceRule: 'additive',
        breakdown,
      };
    }
  }

  // Alkene carbon (Pretsch / Silverstein 13C alkene increment table), plus allenes & quinones
  if (g.hybridization[idx] === 'sp2') {
    const doubleEdge = heavyNb.find((e) => e.order === 2 && g.atoms[e.to].element === 'C');
    // Terminal allene carbon (C=C=C)
    if (doubleEdge && isAlleneCenter(g, doubleEdge.to)) {
      const selfAlkyl = heavyNb.filter((e) => e.to !== doubleEdge.to && g.atoms[e.to].element === 'C').length;
      const baseAllene = 74.8 + selfAlkyl * 10.2;
      const breakdown = ['Base carbono terminal aleno (=C): 74.8 ppm'];
      if (selfAlkyl > 0) breakdown.push(`Sustituyente alquilo (${selfAlkyl}): ${fmtSigned(selfAlkyl * 10.2, 1)} ppm`);
      appendSolventLine(breakdown, solvent, solOff.aromatic, 1);
      return {
        delta: baseAllene + solOff.aromatic,
        label: 'C=C (allene)',
        js,
        multiplicity,
        confidence: 'medium',
        sourceRule: 'additive',
        breakdown,
      };
    }
    // Quinone ring C=C carbon (1,4- or 1,2-quinone)
    const qKindC = detectQuinoneKind(g, idx);
    if (qKindC) {
      const baseQ = qKindC === 'para' ? 136.5 : 136.0;
      const breakdown = [`Base quinona C=C (${qKindC === 'para' ? '1,4' : '1,2'}): ${baseQ.toFixed(1)} ppm`];
      appendSolventLine(breakdown, solvent, solOff.aromatic, 1);
      return {
        delta: baseQ + solOff.aromatic,
        label: 'C=C (quinone)',
        js,
        multiplicity,
        confidence: 'medium',
        sourceRule: 'additive',
        breakdown,
      };
    }
    let delta = 123.3;
    const breakdown = ['Base alqueno C=C (Pretsch): 123.3 ppm'];
    let totalSubs = 0;
    let hasExoticSub = false;
    if (doubleEdge) {
      const selfSubs = heavyNb.filter((e) => e.to !== doubleEdge.to);
      const partnerSubs = g.adj[doubleEdge.to].filter((e) => e.to !== idx && g.atoms[e.to].element !== 'H');
      totalSubs = selfSubs.length + partnerSubs.length;
      const isCyclicAlkene = g.ringSizes[idx].length > 0 && g.ringSizes[doubleEdge.to].length > 0;
      for (const s of selfSubs) {
        const el = g.atoms[s.to].element;
        if (!isKnownSubstituentElement(el)) hasExoticSub = true;
        let inc = 0;
        if (el === 'O') {
          const isEsterO = g.adj[s.to].some((x) => x.to !== idx && isCarbonylCarbon(g, x.to));
          inc = isEsterO ? 18.0 : 28.0;
        } else if (el === 'N') inc = 16.0;
        else if (el === 'F') inc = 32.0;
        else if (el === 'Cl') inc = 3.0;
        else if (el === 'Br') inc = -8.0;
        else if (el === 'C') {
          if (isNitrileCarbon(g, s.to)) inc = -15.4;
          else if (isCarbonylCarbon(g, s.to)) {
            const cType = classifyCarbonyl(g, s.to);
            inc = (cType === 'acid' || cType === 'ester') ? 5.1 : 14.6;
          } else if (g.aromaticAtom[s.to]) inc = 13.6;
          else {
            const sH = totalHOnAtom(g, s.to);
            inc = (!isCyclicAlkene && sH === 2) ? 15.9 : 10.6;
          }
        }
        delta += inc;
        if (Math.abs(inc) >= 0.05) breakdown.push(`α ${describeSubstituent(g, idx, s.to)}: ${fmtSigned(inc, 1)} ppm`);
      }
      for (const s of partnerSubs) {
        const el = g.atoms[s.to].element;
        if (!isKnownSubstituentElement(el)) hasExoticSub = true;
        let inc = 0;
        if (el === 'O') {
          const isEsterO = g.adj[s.to].some((x) => x.to !== doubleEdge.to && isCarbonylCarbon(g, x.to));
          inc = isEsterO ? -25.7 : -37.0;
        } else if (el === 'N') inc = -20.0;
        else if (el === 'F') inc = -15.0;
        else if (el === 'Cl') inc = -6.0;
        else if (el === 'Br') inc = -1.0;
        else if (el === 'C') {
          if (isNitrileCarbon(g, s.to)) inc = 14.1;
          else if (isCarbonylCarbon(g, s.to)) {
            const cType = classifyCarbonyl(g, s.to);
            inc = (cType === 'acid' || cType === 'ester') ? 7.5 : 12.5;
          } else if (g.aromaticAtom[s.to]) inc = -9.5;
          else inc = -7.9;
        }
        delta += inc;
        if (Math.abs(inc) >= 0.05) breakdown.push(`β ${describeSubstituent(g, doubleEdge.to, s.to)}: ${fmtSigned(inc, 1)} ppm`);
      }
      if (isCyclicAlkene && selfSubs.length === 1 && partnerSubs.length === 1) {
        delta += 1.2; // cyclohexene calibration (~127.2 ppm)
        breakdown.push('Alqueno cíclico: +1.2 ppm');
      } else if (!isCyclicAlkene && selfSubs.length === 1 && partnerSubs.length === 1) {
        const selfEwg = isCarbonylCarbon(g, selfSubs[0].to) || isNitrileCarbon(g, selfSubs[0].to);
        const partEwg = isCarbonylCarbon(g, partnerSubs[0].to) || isNitrileCarbon(g, partnerSubs[0].to);
        if (selfEwg && partEwg && detectAlkeneTrans(g.atoms, idx, doubleEdge.to, selfSubs[0].to, partnerSubs[0].to) === false) {
          delta -= 5.5; // cis-1,2-dicarbonyl/nitrile steric deconjugation (e.g. diethyl maleate 129.8 vs fumarate 133.6)
          breakdown.push('Deconjugación estérica Z (cis-1,2-aceptor): -5.5 ppm');
        }
      }
    }
    appendSolventLine(breakdown, solvent, solOff.aromatic, 1);
    const strained = g.ringSizes[idx].some((r) => r <= 4);
    const confidence: NmrConfidence = (totalSubs <= 2 && !hasExoticSub && !strained) ? 'medium' : 'low';
    return {
      delta: Math.max(85, Math.min(165, delta + solOff.aromatic)),
      label: 'C=C',
      js,
      multiplicity,
      confidence,
      sourceRule: 'additive',
      breakdown,
    };
  }

  // Cumulated sp carbon (allene =C= / ketene) and alkyne carbon (terminal vs internal)
  if (g.hybridization[idx] === 'sp') {
    const doubleEdges = heavyNb.filter((e) => e.order === 2);
    if (doubleEdges.length >= 2) {
      const hasO = doubleEdges.some((e) => g.atoms[e.to].element === 'O');
      if (hasO) {
        const breakdown = ['Base cetena (=C=O): 194.0 ppm'];
        appendSolventLine(breakdown, solvent, solOff.carbonyl, 1);
        return {
          delta: 194.0 + solOff.carbonyl,
          label: '=C=O',
          js,
          multiplicity,
          confidence: 'medium',
          sourceRule: 'additive',
          breakdown,
        };
      }
      // Allene central sp carbon (=C=): 212.6 ppm minus ~3.3 ppm per alkyl substituent on either terminus
      let termAlkyl = 0;
      for (const de of doubleEdges) {
        termAlkyl += g.adj[de.to].filter((x) => x.to !== idx && g.atoms[x.to].element === 'C').length;
      }
      const alleneShift = 212.6 - termAlkyl * 3.3;
      const breakdown = ['Base aleno central (=C=): 212.6 ppm'];
      if (termAlkyl > 0) breakdown.push(`Sustitución alquílica terminal (${termAlkyl}): ${fmtSigned(-termAlkyl * 3.3, 1)} ppm`);
      appendSolventLine(breakdown, solvent, solOff.aliphatic, 1);
      return {
        delta: alleneShift + solOff.aliphatic,
        label: '=C=',
        js,
        multiplicity,
        confidence: 'medium',
        sourceRule: 'additive',
        breakdown,
      };
    }
    const tripleEdge = heavyNb.find((e) => e.order >= 3);
    const partnerIdx = tripleEdge?.to;
    const selfAr = heavyNb.some((e) => g.aromaticAtom[e.to]);
    const partnerAr = partnerIdx !== undefined && g.adj[partnerIdx].some((e) => e.to !== idx && g.aromaticAtom[e.to]);
    const isTerminal = hCount > 0 || (partnerIdx !== undefined && totalHOnAtom(g, partnerIdx) > 0);
    let baseC: number;
    let desc: string;
    if (hCount > 0) {
      baseC = partnerAr ? 77.2 : 68.2;
      desc = partnerAr ? '≡CH conjugado Ar' : '≡CH terminal';
    } else if (isTerminal) {
      baseC = selfAr ? 83.6 : 84.9;
      desc = selfAr ? '≡C-Ar terminal' : '≡C-R terminal';
    } else {
      baseC = selfAr ? 89.3 : partnerAr ? 80.5 : 74.8;
      desc = selfAr || partnerAr ? 'C≡C interno conjugado Ar' : 'C≡C interno';
    }
    const breakdown = [`Base alquino (${desc}): ${baseC.toFixed(1)} ppm`];
    appendSolventLine(breakdown, solvent, solOff.aliphatic, 1);
    return {
      delta: baseC + solOff.aliphatic,
      label: 'C≡C',
      js,
      multiplicity,
      confidence: 'medium',
      sourceRule: 'additive',
      breakdown,
    };
  }

  // Trifluoromethyl carbon (-CF3): well-defined experimental range (~124.3 Ar-CF3, ~126.5 R-CF3, ~115.5 CF3-CO)
  const alphaFCount = heavyNb.filter((e) => g.atoms[e.to].element === 'F').length;
  if (alphaFCount >= 3) {
    const attachedAr = heavyNb.some((e) => g.aromaticAtom[e.to]);
    const attachedCO = heavyNb.some((e) => isCarbonylCarbon(g, e.to));
    const baseCf3 = attachedCO ? 115.5 : attachedAr ? 124.3 : 126.5;
    const ctx = attachedCO ? 'CF₃–C=O' : attachedAr ? 'Ar–CF₃' : 'R–CF₃';
    const breakdown = [`Base trifluorometilo (${ctx}): ${baseCf3.toFixed(1)} ppm`];
    appendSolventLine(breakdown, solvent, solOff.aliphatic, 1);
    return {
      delta: baseCf3 + solOff.aliphatic,
      label: 'CF₃',
      js,
      multiplicity,
      confidence: 'medium',
      sourceRule: 'additive',
      breakdown,
    };
  }

  // Aliphatic sp3 carbon using Grant–Paul / Pretsch α, β, γ-gauche, δ additive rules
  // Pre-populate BFS distance sets so ring edges never double-count α/β/γ atoms.
  let delta = -2.3;
  const breakdown = ['Base alcano (Grant–Paul): -2.3 ppm'];
  const alphaSet = new Set<number>();
  const betaSet = new Set<number>();
  const gammaSet = new Set<number>();
  const deltaSet = new Set<number>();

  for (const e1 of heavyNb) alphaSet.add(e1.to);
  for (const a1 of alphaSet) {
    if (g.atoms[a1].element === 'C' && (isCarbonylCarbon(g, a1) || isNitrileCarbon(g, a1) || g.aromaticAtom[a1])) continue;
    for (const e2 of g.adj[a1]) {
      const a2 = e2.to;
      if (a2 !== idx && g.atoms[a2].element !== 'H' && !alphaSet.has(a2)) betaSet.add(a2);
    }
  }
  for (const a2 of betaSet) {
    if (g.atoms[a2].element === 'C' && (isCarbonylCarbon(g, a2) || isNitrileCarbon(g, a2) || g.aromaticAtom[a2])) continue;
    const a2Parents = g.adj[a2].filter((e) => alphaSet.has(e.to));
    if (!a2Parents.some((e) => g.atoms[e.to].element === 'C' && !isCarbonylCarbon(g, e.to) && !isNitrileCarbon(g, e.to) && !g.aromaticAtom[e.to])) continue;
    for (const e3 of g.adj[a2]) {
      const a3 = e3.to;
      if (a3 !== idx && g.atoms[a3].element !== 'H' && !alphaSet.has(a3) && !betaSet.has(a3)) gammaSet.add(a3);
    }
  }

  let alphaC = 0;
  let betaC = 0;
  let gammaC = 0;
  let deltaC = 0;
  let alphaHeteroCount = 0;
  let strongFunctionalCount = 0;
  let hasExoticSub = false;
  const hasAlphaO = heavyNb.some((e) => g.atoms[e.to].element === 'O');
  const hasAlphaN = heavyNb.some((e) => g.atoms[e.to].element === 'N');
  const inRing5 = g.ringSizes[idx].includes(5);
  const inRing6 = g.ringSizes[idx].includes(6);

  const visitedBeta = new Set<number>();
  const visitedGamma = new Set<number>();
  const funcNotes: string[] = [];

  for (const e1 of heavyNb) {
    const a1 = e1.to;
    const el1 = g.atoms[a1].element;
    if (!isKnownSubstituentElement(el1)) hasExoticSub = true;
    if (el1 !== 'C') {
      alphaHeteroCount += 1;
      strongFunctionalCount += 1;
    }

    let alphaInc = 0;
    if (el1 === 'O') {
      if (isEsterOxygen(g, a1)) alphaInc = hCount >= 2 ? 54.0 : 48.0;
      else if (isPhosphorylOxygen(g, a1)) alphaInc = hCount >= 2 ? 54.5 : 50.0;
      else alphaInc = hCount >= 2 ? 49.0 : hCount === 1 ? 48.6 : 44.0;
    } else if (el1 === 'N') {
      if (isNitroNitrogen(g, a1)) alphaInc = 63.0;
      else if (isAmideNitrogen(g, a1)) {
        const isFormamide = g.adj[a1].some((x) => x.to !== idx && isCarbonylCarbon(g, x.to) && totalHOnAtom(g, x.to) >= 1);
        alphaInc = isFormamide ? 34.3 : 35.0;
      } else {
        alphaInc = hCount >= 2 ? 29.0 : hCount === 1 ? 26.0 : 24.0;
      }
    } else if (el1 === 'F') alphaInc = hCount >= 2 ? 68.0 : 62.0;
    else if (el1 === 'Cl') alphaInc = hCount >= 2 ? 31.0 : hCount === 1 ? 35.0 : 40.0;
    else if (el1 === 'Br') alphaInc = hCount >= 2 ? 20.0 : hCount === 1 ? 25.0 : 30.0;
    else if (el1 === 'I') alphaInc = -6.0;
    else if (el1 === 'S') {
      if (isSulfonylS(g, a1)) alphaInc = 43.0; // -SO2R / -SO2NR2
      else if (isSulfoxideS(g, a1)) alphaInc = 39.0; // -S(=O)R
      else alphaInc = 20.0;
    } else if (el1 === 'B') alphaInc = 12.0;
    else if (el1 === 'P') alphaInc = isPhosphonylP(g, a1) ? 12.2 : 11.5;
    else if (el1 === 'C') {
      if (isCarbonylCarbon(g, a1)) {
        strongFunctionalCount += 1;
        const coHeavy = g.adj[a1].filter((e) => e.to !== idx && g.atoms[e.to].element !== 'H');
        const hasO = coHeavy.some((e) => e.order === 1 && g.atoms[e.to].element === 'O');
        const hasN = coHeavy.some((e) => g.atoms[e.to].element === 'N');
        const isAld = totalHOnAtom(g, a1) >= 1;
        const isConjAr = coHeavy.some((e) => g.aromaticAtom[e.to]);
        // Pretsch/Grant-Paul alpha-carbonyl increments (attenuated for 2°/3°/4° substitution and Ar-CO)
        if (hasO) alphaInc = hCount >= 3 ? 22.8 : hCount === 2 ? 20.7 : hCount === 1 ? 18.0 : 14.5;
        else if (hasN) alphaInc = hCount === 0 ? 18.0 : 24.5;
        else if (isAld) alphaInc = hCount === 0 ? 22.0 : 31.8;
        else alphaInc = isConjAr ? (hCount === 0 ? 18.0 : 25.0) : (hCount >= 3 ? 31.2 : hCount === 2 ? 30.2 : hCount === 1 ? 26.5 : 20.0);
        delta += alphaInc;
        funcNotes.push(`α ${describeSubstituent(g, idx, a1)}: ${fmtSigned(alphaInc, 1)} ppm`);
        continue;
      }
      if (isNitrileCarbon(g, a1)) {
        strongFunctionalCount += 1;
        delta += 4.2;
        funcNotes.push('α -CN: +4.2 ppm');
        continue;
      }
      if (g.aromaticAtom[a1]) {
        strongFunctionalCount += 1;
        delta += 23.7;
        funcNotes.push('α -Ar: +23.7 ppm');
        continue;
      }
      if (g.hybridization[a1] === 'sp2') {
        strongFunctionalCount += 1;
        delta += 20.1;
        funcNotes.push('α -C=C: +20.1 ppm');
        continue;
      }
      if (g.hybridization[a1] === 'sp') {
        strongFunctionalCount += 1;
        delta += 4.5;
        funcNotes.push('α -C≡C: +4.5 ppm');
        continue;
      }
      alphaC += 1;
    }

    if (alphaInc !== 0) {
      delta += alphaInc;
      funcNotes.push(`α ${describeSubstituent(g, idx, a1)}: ${fmtSigned(alphaInc, 1)} ppm`);
    }

    for (const e2 of g.adj[a1]) {
      const a2 = e2.to;
      if (a2 === idx || g.atoms[a2].element === 'H' || !betaSet.has(a2)) continue;
      if (!visitedBeta.has(a2)) {
        visitedBeta.add(a2);
        const el2 = g.atoms[a2].element;
        if (el2 === 'C') {
          if (el1 === 'C') {
            if (isCarbonylCarbon(g, a2)) {
              delta += 1.0; // β-carbonyl (e.g. butan-2-one C4 ~7.9 ppm)
              funcNotes.push('β C=O: +1.0 ppm');
            } else if (isNitrileCarbon(g, a2)) {
              delta += 1.5;
              funcNotes.push('β -CN: +1.5 ppm');
            } else if (g.aromaticAtom[a2]) {
              delta += 8.8; // β-aryl (e.g. ethylbenzene CH3 ~15.6 ppm)
              funcNotes.push('β -Ar: +8.8 ppm');
            } else {
              betaC += 1;
            }
          } else {
            // Attenuated beta effect transmitted through a heteroatom:
            // ester O-C(=O) is already included in the 54.0 alpha increment
            if (el1 === 'O' && isCarbonylCarbon(g, a2)) continue;
            if (el1 === 'N' && isCarbonylCarbon(g, a2)) continue;
            const bInc = g.aromaticAtom[a2] ? 2.5 : (inRing6 && el1 === 'O' ? 7.5 : 4.5);
            delta += bInc;
            funcNotes.push(`β vía ${el1}: ${fmtSigned(bInc, 1)} ppm`);
          }
        } else if (el2 === 'O') {
          // β-OH/OR only applies across a carbon backbone (C-C-O); oxo oxygens on P(=O)(OR)2, -NO2, or -SO2- are already baked into the α increment
          if (el1 === 'C') {
            const inEpoxideBeta = g.rings.some((r) => r.length === 3 && r.includes(a1) && r.includes(a2));
            const parentHeavy = g.adj[a1].filter((x) => g.atoms[x.to].element !== 'H').length;
            const bInc = inEpoxideBeta ? 1.8 : hasAlphaO ? 5.5 : (hCount >= 3 && parentHeavy >= 4 ? 7.2 : 9.5);
            delta += bInc;
            funcNotes.push(`β -O-: ${fmtSigned(bInc, 1)} ppm`);
          }
        } else if (el2 === 'N') {
          if (el1 === 'C') {
            delta += 8.0;
            funcNotes.push('β -N-: +8.0 ppm');
          }
        } else if (el2 === 'F' || el2 === 'Cl') {
          if (el1 === 'C') {
            delta += 9.0;
            funcNotes.push(`β -${el2}: +9.0 ppm`);
          }
        } else if (el2 === 'Br') {
          if (el1 === 'C') {
            delta += 8.0;
            funcNotes.push('β -Br: +8.0 ppm');
          }
        } else if (el2 === 'I') {
          if (el1 === 'C') {
            delta += 5.0;
            funcNotes.push('β -I: +5.0 ppm');
          }
        }
      }

      if (el1 !== 'C') continue;
      for (const e3 of g.adj[a2]) {
        const a3 = e3.to;
        if (a3 === idx || g.atoms[a3].element === 'H' || !gammaSet.has(a3)) continue;
        if (!visitedGamma.has(a3)) {
          visitedGamma.add(a3);
          const el3 = g.atoms[a3].element;
          if (el3 === 'C') gammaC += 1;
          else if (el3 === 'O') {
            // γ-OH/OR shielding (-5.0 ppm) applies across a carbon chain (C-C-C-O),
            // not carbonyl =O or oxo/ester oxygens on P(=O), -NO2, or -SO2-
            const isCarbonChainO = g.atoms[a2].element === 'C' && !(e3.order === 2 && isCarbonylCarbon(g, a2));
            if (isCarbonChainO) {
              delta -= 5.0;
              funcNotes.push('γ -O-: -5.0 ppm');
            }
          } else if ((el3 === 'N' || el3 === 'Cl' || el3 === 'Br') && g.atoms[a2].element === 'C') {
            delta -= 3.2;
            funcNotes.push(`γ -${el3}: -3.2 ppm`);
          }
        }
        for (const e4 of g.adj[a3]) {
          const a4 = e4.to;
          if (a4 !== idx && g.atoms[a4].element === 'C' && !alphaSet.has(a4) && !betaSet.has(a4) && !gammaSet.has(a4) && !deltaSet.has(a4)) {
            deltaSet.add(a4);
            deltaC += 1;
          }
        }
      }
    }
  }

  const skelParts: string[] = [];
  if (alphaC > 0) skelParts.push(`${alphaC}α (${fmtSigned(alphaC * 9.1, 1)})`);
  if (betaC > 0) skelParts.push(`${betaC}β (${fmtSigned(betaC * 9.4, 1)})`);
  if (gammaC > 0) skelParts.push(`${gammaC}γ (${fmtSigned(gammaC * -2.5, 1)})`);
  if (deltaC > 0) skelParts.push(`${Math.min(deltaC, 4)}δ (${fmtSigned(Math.min(deltaC, 4) * 0.3, 1)})`);
  if (skelParts.length > 0) {
    breakdown.push(`Esqueleto C: ${skelParts.join(', ')} ppm`);
  }
  for (const note of funcNotes.slice(0, 4)) breakdown.push(note);

  delta += alphaC * 9.1 + betaC * 9.4 + gammaC * (-2.5) + Math.min(deltaC, 4) * 0.3;

  // Heavy-atom relativistic spin-orbit (HALA) pairwise shielding on geminal polyhalomethanes / haloalkanes (Cl, Br, I)
  const nCl = heavyNb.filter((e) => g.atoms[e.to].element === 'Cl').length;
  const nBr = heavyNb.filter((e) => g.atoms[e.to].element === 'Br').length;
  const nI = heavyNb.filter((e) => g.atoms[e.to].element === 'I').length;
  const nHeavyHal = nCl + nBr + nI;
  const threeBodyScale = nHeavyHal >= 4 ? 1.18 : 1.0;
  const halaShift = (
    (nCl * (nCl - 1) / 2) * (-9.0)
    + (nBr * (nBr - 1) / 2) * (-20.5)
    + (nI * (nI - 1) / 2) * (-41.0)
    + nBr * nI * (-29.0)
    + nCl * nBr * (-14.0)
    + nCl * nI * (-22.0)
  ) * threeBodyScale;
  if (halaShift !== 0) {
    delta += halaShift;
    breakdown.push(`Apantallamiento espín-órbita geminal (HALA): ${fmtSigned(halaShift, 1)} ppm`);
  }

  // Geminal dioxygen (acetal / hemiacetal / glycosidic anomeric O-C-O) non-additivity attenuation
  const alphaOCount = heavyNb.filter((e) => g.atoms[e.to].element === 'O').length;
  if (alphaOCount >= 2) {
    const anomericShift = inRing6 ? -18.5 : -7.5;
    delta += anomericShift;
    breakdown.push(`Atenuación gem-dioxygen (acetal/hemiacetal): ${fmtSigned(anomericShift, 1)} ppm`);
  }

  // Steric branching corrections (Grant–Paul, J. Am. Chem. Soc. 1964, 86, 2984; Lindeman–Adams 1971)
  // Measure bulky sp3 carbon neighbor degree separately so planar sp2 C=O/Ar doesn't spuriously trigger steric crowding,
  // while totalAlphaC includes C=O so quaternary carbons α-to-carbonyl adjacent to 3°/4° sp3 centers (e.g. camphor C1) are properly shielded.
  const totalAlphaC = heavyNb.filter((e) => g.atoms[e.to].element === 'C').length;
  const maxNbSp3Deg = heavyNb.reduce((max, e) => {
    if (g.atoms[e.to].element !== 'C' || g.hybridization[e.to] !== 'sp3') return max;
    const deg = g.adj[e.to].filter((x) => g.atoms[x.to].element === 'C').length;
    return Math.max(max, deg);
  }, 0);
  const maxNbDeg = heavyNb.reduce((max, e) => {
    if (g.atoms[e.to].element !== 'C') return max;
    const deg = g.adj[e.to].filter((x) => g.atoms[x.to].element === 'C').length;
    return Math.max(max, deg);
  }, 0);
  let stericCorr = 0;
  if (hCount === 3 && alphaC === 1) {
    if (maxNbSp3Deg === 3) stericCorr = -1.1;
    else if (maxNbSp3Deg >= 4) stericCorr = -3.4;
  } else if (hCount === 2 && alphaC >= 2) {
    if (maxNbSp3Deg === 3) stericCorr = -2.5;
    else if (maxNbSp3Deg >= 4) stericCorr = -7.2;
  } else if (hCount === 1 && alphaC >= 3) {
    if (maxNbSp3Deg === 2) stericCorr = -3.7;
    else if (maxNbSp3Deg === 3) stericCorr = -9.5;
    else if (maxNbSp3Deg >= 4) stericCorr = -15.0; // Grant–Paul / Lindeman–Adams 3°(4°)
  } else if (hCount === 0 && totalAlphaC >= 4) {
    if (alphaC >= 4 && maxNbSp3Deg === 2) stericCorr = -8.4;
    else if (maxNbSp3Deg >= 3) stericCorr = -15.0;
  }
  if (stericCorr !== 0) {
    delta += stericCorr;
    breakdown.push(`Corrección estérica: ${fmtSigned(stericCorr, 1)} ppm`);
  }

  // Ring-strain corrections for saturated cycles (calibrated with BFS distance layers)
  let strainedOrUnusualRing = false;
  let ringCorr = 0;
  if (g.ringSizes[idx].includes(3)) {
    ringCorr = -18.5;
    strainedOrUnusualRing = true;
  } else if (g.ringSizes[idx].includes(4)) {
    ringCorr = -2.9;
    strainedOrUnusualRing = true;
  } else if (inRing5) {
    const hasRing5Het = g.rings.some((r) => r.length === 5 && r.includes(idx) && r.some((v) => g.atoms[v].element !== 'C'));
    ringCorr = -(hasRing5Het ? ((hasAlphaO || hasAlphaN) ? 1.8 : 9.1) : 9.1);
  } else if (inRing6) {
    const hasRing6Carbonyl = g.rings.some((r) => r.length === 6 && r.includes(idx) && r.some((v) => isCarbonylCarbon(g, v)));
    const hasRing6Alkene = g.rings.some((r) => r.length === 6 && r.includes(idx) && r.some((v) => g.hybridization[v] === 'sp2' && !g.aromaticAtom[v] && !isCarbonylCarbon(g, v)));
    // Only apply +1.0 endocyclic heteroatom offset (THP, piperidine, dioxane, pyranoses) when the O/N is INSIDE the 6-ring;
    // exocyclic -OH/-NH2 on a carbocyclic cyclohexane (cyclohexanol, menthol, 4-tBu-cyclohexanol) keeps the -5.3 cyclohexane ring shift.
    const hasEndoRing6O = heavyNb.some((e) => g.atoms[e.to].element === 'O' && g.rings.some((r) => r.length === 6 && r.includes(idx) && r.includes(e.to)));
    const hasEndoRing6N = heavyNb.some((e) => g.atoms[e.to].element === 'N' && g.rings.some((r) => r.length === 6 && r.includes(idx) && r.includes(e.to)));
    if (hasRing6Carbonyl) {
      const nextToCO = heavyNb.some((e) => isCarbonylCarbon(g, e.to));
      const betaToCO = Array.from(betaSet).some((b) => isCarbonylCarbon(g, b));
      ringCorr = -(nextToCO ? 3.2 : betaToCO ? -3.0 : 6.0);
    } else if (hasRing6Alkene) {
      const allylic = heavyNb.some((e) => g.hybridization[e.to] === 'sp2' && !g.aromaticAtom[e.to]);
      ringCorr = -(allylic ? 8.6 : 9.5); // cyclohexene half-chair (C3 25.2, C4 22.7)
    } else if (hasEndoRing6O) ringCorr = 1.0;
    else if (hasEndoRing6N) ringCorr = 1.0;
    else ringCorr = -5.3;
  } else if (g.ringSizes[idx].some((r) => r >= 7)) {
    strainedOrUnusualRing = true;
  }
  if (ringCorr !== 0) {
    delta += ringCorr;
    breakdown.push(`Corrección de anillo: ${fmtSigned(ringCorr, 1)} ppm`);
  }

  // Secondary/tertiary alcohol β-C attenuation (2-butanol C2 69.3 vs 2-propanol 64.5)
  if (hasAlphaO && hCount === 1 && betaC >= 1) delta -= 4.6;
  // Benzylic CH2 branching attenuation (ibuprofen ArCH2 45.1 ppm)
  if (hCount === 2 && heavyNb.some((e) => g.aromaticAtom[e.to]) && maxNbDeg >= 3) delta -= 3.5;

  // α-Amino acid / α-aryl-propionic steric attenuation (tyrosine CH, ibuprofen CH)
  const hasAlphaCO = heavyNb.some((e) => g.atoms[e.to].element === 'C' && isCarbonylCarbon(g, e.to));
  if (hasAlphaCO && hasAlphaN && hCount === 1) delta -= 2.8;
  if (hasAlphaCO && heavyNb.some((e) => g.aromaticAtom[e.to]) && hCount === 1) delta -= 4.5;

  // 3D axial substituent 1,3-diaxial shielding on 6-membered rings (Eliel / Grant–Cheney):
  // when a monosubstituted cyclohexane CH-X has an equatorial H, its substituent X is axial and experiences 1,3-diaxial compression (~ -4.8 ppm).
  if (inRing6 && hCount === 1 && conformer3d?.ringHOrientation[idx] === 'equatorial') {
    const hasExocyclicSub = heavyNb.some((e) => !g.rings.some((r) => r.length === 6 && r.includes(idx) && r.includes(e.to)));
    if (hasExocyclicSub) {
      delta -= 4.8;
      breakdown.push('Sustituyente axial en silla (compresión 1,3-diaxial 3D): -4.8 ppm');
    }
  }

  // 3D γ-gauche steric shielding (Grant–Cheney / Beierbeck–Saunders) or 2D cis-wedge fallback on rings
  const gauche3d = conformer3d?.gammaGaucheCounts[idx] ?? 0;
  if (gauche3d > 0) {
    const gShift = Math.max(-6.5, -2.6 * gauche3d);
    delta += gShift;
    breakdown.push(`Efecto γ-gauche 3D (${gauche3d} interacción${gauche3d > 1 ? 'es' : ''}): ${fmtSigned(gShift, 1)} ppm`);
  } else if (inRing5 || inRing6) {
    // 2D wedge/hash fallback: detect cis-1,2 exocyclic substituents on the same ring face
    const selfStereo = heavyNb.find((e) => (e.kind === 'wedge' || e.kind === 'hash') && !g.rings.some((r) => r.includes(idx) && r.includes(e.to)));
    if (selfStereo) {
      const cisNeighbor = heavyNb.some((ringEdge) => (
        ringEdge.to !== selfStereo.to
        && g.rings.some((r) => r.includes(idx) && r.includes(ringEdge.to))
        && g.adj[ringEdge.to].some((nbE) => nbE.to !== idx && nbE.kind === selfStereo.kind)
      ));
      if (cisNeighbor) {
        delta -= 3.2;
        breakdown.push('Compresión cis-1,2 en anillo (cuñas 2D): -3.2 ppm');
      }
    }
  }

  // D2O acidic amine protonation on 13C (α -2.0 ppm, β -3.5 ppm)
  if (solvent === 'D2O' && phMode === 'acidic') {
    const hasAlphaBasicN = heavyNb.some((e) => isBasicAliphaticAmineN(g, e.to));
    const hasBetaBasicN = !hasAlphaBasicN && Array.from(betaSet).some((b) => isBasicAliphaticAmineN(g, b));
    if (hasAlphaBasicN) {
      delta -= 2.0;
      breakdown.push('Protonación amina en D₂O ácida (α-N⁺H): -2.0 ppm');
    } else if (hasBetaBasicN) {
      delta -= 3.5;
      breakdown.push('Protonación amina en D₂O ácida (β-N⁺H): -3.5 ppm');
    }
  }

  appendSolventLine(breakdown, solvent, solOff.aliphatic, 1);

  const isPolycyclicBridge = g.ringSizes[idx].length >= 2;
  const confidence: NmrConfidence = (
    strainedOrUnusualRing || isPolycyclicBridge || strongFunctionalCount >= 3 || alphaHeteroCount >= 2 || hasExoticSub
  ) ? 'low' : 'medium';

  const label = hCount >= 3 ? 'CH₃' : hCount === 2 ? 'CH₂' : hCount === 1 ? 'CH' : 'C';
  const minDelta = nI > 0 ? -310 : nBr > 0 ? -60 : -25;
  return {
    delta: Math.max(minDelta, Math.min(125, delta + solOff.aliphatic)),
    label,
    js,
    multiplicity,
    confidence,
    sourceRule: 'additive',
    breakdown,
  };
}

/**
 * Approximate relative peak intensity factor for 13C{1H} spectra based on
 * typical NOE enhancement and spin-lattice (T1) relaxation behavior.
 * Quaternary carbons (especially carbonyls/nitriles) relax slowly and lack NOE,
 * so they appear ~3–4x shorter than CH/CH2/CH3 peaks.
 */
export function computeC13IntensityFactor(g: MolGraph, idx: number): number {
  const h = totalHOnAtom(g, idx);
  if (h === 0) {
    return isCarbonylCarbon(g, idx) || isNitrileCarbon(g, idx) ? 0.24 : 0.32;
  }
  if (h === 1) return 0.90;
  if (h === 2) return 1.00;
  return 0.92;
}

/**
 * Computes approximate 13C{1H} NOE/T1 intensity factors for external/online signals
 * using the 2D drawing graph (so quaternary carbons also appear shorter in nmrdb.org spectra).
 */
