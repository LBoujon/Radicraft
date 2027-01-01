import { NMR_SOLVENTS, type NmrSolvent } from './nmrHoseDb.ts';
import { predictHeteroNucleusOffline } from './nmrHeteroNuclei.ts';
import type { Conformer3dNmrData } from './nmrKarplus3d.ts';
import {
  REAL_ELEMENTS,
  ZAKODIUM_ENDPOINTS,
  type NmrAtom,
  type NmrBond,
  type NmrConfidence,
  type NmrCoupling,
  type NmrDrawing,
  type NmrEngine,
  type NmrNucleus,
  type NmrPhMode,
  type NmrPrediction,
  type NmrSignal,
  type NmrSourceRule,
  type PredictNmrOptions,
  type ProtonSignalDraft,
  type ZakodiumJoinedSignal,
  type ZakodiumPredictionResponse,
  type ZakodiumResponseData,
} from './nmrTypes.ts';
import {
  mapResponseAtomsToHeavyIndices,
  parseMolfileGraph,
  parseZakodiumResponse,
} from './nmrZakodiumParser.ts';
import {
  buildMolGraph,
  computeSymmetryClasses,
  isDiastereotopicCH2,
  totalHOnAtom,
} from './nmrMolGraph.ts';
import {
  buildDiastereotopicPair,
  predictProtonDeltaAndJs,
} from './nmrProtonPredictor.ts';
import {
  computeC13IntensityFactor,
  predictCarbonDelta,
} from './nmrCarbonPredictor.ts';

export type {
  NmrSolvent,
  NmrNucleus,
  NmrEngine,
  NmrPhMode,
  NmrAtom,
  NmrBond,
  NmrDrawing,
  NmrConfidence,
  NmrSourceRule,
  NmrCoupling,
  NmrSignal,
  NmrPrediction,
  ZakodiumJoinedSignal,
  ZakodiumResponseData,
  ZakodiumPredictionResponse,
  PredictNmrOptions,
};
export { NMR_SOLVENTS, NMR_SOLVENT_LIST } from './nmrHoseDb.ts';
export { ZAKODIUM_ENDPOINTS };
export {
  parseMolfileGraph,
  mapResponseAtomsToHeavyIndices,
  parseZakodiumResponse,
};

const onlineCache = new Map<string, NmrPrediction>();

export function clearNmrPredictionCache(): void {
  onlineCache.clear();
}

export function getCachedNmrPrediction(nucleus: NmrNucleus, molfile: string): NmrPrediction | undefined {
  return onlineCache.get(`${nucleus}::${molfile}`);
}


export function buildC13IntensityFactors(
  drawing: NmrDrawing,
  signals: NmrSignal[],
): Record<string, number> {
  const out: Record<string, number> = {};
  if (!drawing.atoms.length || !signals.length) return out;
  const g = buildMolGraph(drawing);
  for (const s of signals) {
    if (s.intensityFactor !== undefined) {
      out[s.id] = s.intensityFactor;
      continue;
    }
    const idxs = s.heavyAtomIndices.filter((i) => i >= 0 && i < g.atoms.length && g.atoms[i].element === 'C');
    if (idxs.length === 0) continue;
    const avg = idxs.reduce((sum, i) => sum + computeC13IntensityFactor(g, i), 0) / idxs.length;
    out[s.id] = Number(avg.toFixed(3));
  }
  return out;
}

/**
 * Returns the attached proton count (0=C, 1=CH, 2=CH2, 3=CH3) for each 13C signal
 * using the 2D drawing graph, enabling DEPT-135 and DEPT-90 for both offline and
 * online (nmrdb.org) predictions.
 */
export function buildC13HCounts(
  drawing: NmrDrawing,
  signals: NmrSignal[],
): Record<string, number> {
  const out: Record<string, number> = {};
  if (!drawing.atoms.length || !signals.length) return out;
  const g = buildMolGraph(drawing);
  for (const s of signals) {
    const idxs = s.heavyAtomIndices.filter((i) => i >= 0 && i < g.atoms.length && g.atoms[i].element === 'C');
    if (idxs.length === 0) continue;
    out[s.id] = totalHOnAtom(g, idxs[0]);
  }
  return out;
}

/**
 * Pure-TypeScript offline NMR predictor (MIT-compatible).
 * Combines hierarchical HOSE-code reference matching, real heterocycle/fused-ring
 * tables, Grant–Paul/Pretsch 13C rules, multi-J 1H splitting, heteronuclear 19F/31P
 * couplings, diastereotopic CH2 detection, transparent shift breakdowns, and
 * deuterated solvent offsets.
 */
export function predictNmrOffline(
  drawing: NmrDrawing,
  nucleus: NmrNucleus,
  molfile: string,
  meta?: {
    usedFallback?: boolean;
    fallbackReason?: string;
    includeExchangeable?: boolean;
    firstOrderOnly?: boolean;
    solvent?: NmrSolvent;
    conformer3d?: Conformer3dNmrData | null;
    phMode?: NmrPhMode;
  },
): NmrPrediction {
  const includeExchangeable = Boolean(meta?.includeExchangeable);
  const firstOrderOnly = Boolean(meta?.firstOrderOnly);
  const solvent: NmrSolvent = meta?.solvent ?? 'CDCl3';
  const conformer3d = meta?.conformer3d ?? null;
  const phMode: NmrPhMode = meta?.phMode ?? 'neutral';
  if (nucleus === '19F' || nucleus === '31P') {
    const res = predictHeteroNucleusOffline(drawing, nucleus, molfile, solvent);
    return {
      ...res,
      usedFallback: Boolean(meta?.usedFallback),
      fallbackReason: meta?.fallbackReason,
    };
  }
  const warnings: string[] = [];
  const genericEls = Array.from(
    new Set(drawing.atoms.map((a) => a.element).filter((el) => !REAL_ELEMENTS.has(el))),
  );
  if (genericEls.length > 0) {
    warnings.push(`Generic groups skipped: ${genericEls.join(', ')}`);
  }

  const g = buildMolGraph(drawing);
  const symClasses = computeSymmetryClasses(g);
  let hoseHits = 0;
  if (nucleus === '1H' && includeExchangeable && (solvent === 'D2O' || solvent === 'MeOD')) {
    const hasLabile = g.atoms.some((a) => a.element === 'O' || a.element === 'N' || a.element === 'S');
    if (hasLabile) {
      warnings.push(
        `Protic solvent (${NMR_SOLVENTS[solvent].label}): exchangeable OH/NH/COOH/SH protons suppressed due to H/D exchange.`,
      );
    }
  }

  type Bucket = {
    deltaSum: number;
    nbAtoms: number;
    heavyAtomIndices: number[];
    js: NmrCoupling[];
    multiplicity: string;
    label: string;
    exchangeable?: boolean;
    diastereotopic?: boolean;
    hoseSphere?: number;
    confidence: NmrConfidence;
    sourceRule: NmrSourceRule;
    breakdown: string[];
    intensitySum: number;
  };
  const buckets = new Map<string, Bucket>();

  for (let i = 0; i < g.atoms.length; i += 1) {
    if (!REAL_ELEMENTS.has(g.atoms[i].element)) continue;

    if (nucleus === '1H') {
      const res = predictProtonDeltaAndJs(g, i, symClasses, includeExchangeable, solvent, firstOrderOnly, conformer3d, phMode);
      if (!res) continue;
      if (res.hoseSphere) hoseHits += 1;
      const hCount = totalHOnAtom(g, i);
      const entries: Array<{ draft: ProtonSignalDraft; count: number; roleTag: string }> =
        res.pair && hCount === 2
          ? res.pair.map((draft) => ({
              draft,
              count: 1,
              roleTag: draft.subRole ?? 'x',
            }))
          : res.diastereotopic && hCount === 2
            ? buildDiastereotopicPair(g, i, symClasses, res).map((draft) => ({
                draft,
                count: 1,
                roleTag: draft.subRole ?? 'x',
              }))
            : [{ draft: res, count: hCount, roleTag: '' }];

      for (const { draft, count, roleTag } of entries) {
        const key = `${symClasses[i]}|${roleTag}|${draft.delta.toFixed(1)}`;
        const existing = buckets.get(key);
        if (existing) {
          existing.deltaSum += draft.delta * count;
          existing.nbAtoms += count;
          existing.intensitySum += count;
          if (!existing.heavyAtomIndices.includes(i)) existing.heavyAtomIndices.push(i);
        } else {
          buckets.set(key, {
            deltaSum: draft.delta * count,
            nbAtoms: count,
            heavyAtomIndices: [i],
            js: draft.js,
            multiplicity: draft.multiplicity,
            label: draft.label,
            exchangeable: draft.exchangeable,
            diastereotopic: draft.diastereotopic,
            hoseSphere: draft.hoseSphere,
            confidence: draft.confidence,
            sourceRule: draft.sourceRule,
            breakdown: draft.breakdown,
            intensitySum: count,
          });
        }
      }
    } else {
      const res = predictCarbonDelta(g, i, symClasses, solvent, conformer3d, phMode);
      if (!res) continue;
      if (res.hoseSphere) hoseHits += 1;
      const iFactor = computeC13IntensityFactor(g, i);
      const key = `${symClasses[i]}|${res.delta.toFixed(1)}`;
      const existing = buckets.get(key);
      if (existing) {
        existing.deltaSum += res.delta;
        existing.nbAtoms += 1;
        existing.intensitySum += iFactor;
        if (!existing.heavyAtomIndices.includes(i)) existing.heavyAtomIndices.push(i);
      } else {
        buckets.set(key, {
          deltaSum: res.delta,
          nbAtoms: 1,
          heavyAtomIndices: [i],
          js: res.js,
          multiplicity: res.multiplicity,
          label: res.label,
          hoseSphere: res.hoseSphere,
          confidence: res.confidence,
          sourceRule: res.sourceRule,
          breakdown: res.breakdown,
          intensitySum: iFactor,
        });
      }
    }
  }

  const signals: NmrSignal[] = Array.from(buckets.entries())
    .map(([_, b], idx) => ({
      id: `local-${nucleus}-${idx}`,
      nucleus,
      delta: Number((b.deltaSum / b.nbAtoms).toFixed(nucleus === '1H' ? 2 : 1)),
      nbAtoms: b.nbAtoms,
      multiplicity: b.multiplicity || 's',
      js: b.js,
      heavyAtomIndices: b.heavyAtomIndices.sort((a, b2) => a - b2),
      label: b.label,
      exchangeable: b.exchangeable,
      diastereotopic: b.diastereotopic,
      hoseSphere: b.hoseSphere,
      confidence: b.confidence,
      sourceRule: b.sourceRule,
      breakdown: b.breakdown,
      intensityFactor: nucleus === '13C' ? Number((b.intensitySum / b.nbAtoms).toFixed(3)) : undefined,
    }))
    .sort((a, b) => b.delta - a.delta);

  return {
    nucleus,
    source: 'offline',
    signals,
    usedFallback: Boolean(meta?.usedFallback),
    fallbackReason: meta?.fallbackReason,
    warnings,
    molfile,
    solvent,
    hoseHits,
  };
}

// ---------------------------------------------------------------------------
// Hybrid orchestrator (Online Zakodium/nmrdb.org with auto-fallback)
// ---------------------------------------------------------------------------

export async function predictNmr(options: PredictNmrOptions): Promise<NmrPrediction> {
  const {
    nucleus,
    molfile,
    drawing,
    preferredEngine,
    offlineMode,
    includeExchangeable = false,
    firstOrderOnly = false,
    solvent = 'CDCl3',
    conformer3d = null,
    phMode = 'neutral',
    timeoutMs = 9000,
    fetchImpl = globalThis.fetch,
    signal: externalSignal,
  } = options;

  // Strictly block all network activity when airplane / private mode is active, or for 19F/31P (local-only)
  const endpoint = ZAKODIUM_ENDPOINTS[nucleus];
  if (offlineMode || preferredEngine === 'offline' || !endpoint) {
    return predictNmrOffline(drawing, nucleus, molfile, { includeExchangeable, firstOrderOnly, solvent, conformer3d, phMode });
  }

  const cacheKey = `${nucleus}::${molfile}`;
  const cached = onlineCache.get(cacheKey);
  if (cached) return cached;

  if (typeof fetchImpl !== 'function') {
    return predictNmrOffline(drawing, nucleus, molfile, {
      usedFallback: true,
      fallbackReason: 'fetch-unavailable',
      includeExchangeable,
      firstOrderOnly,
      solvent,
      conformer3d,
      phMode,
    });
  }

  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ molfile }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const json = await res.json();
    const parsed = parseZakodiumResponse(json, nucleus, drawing.atoms.length);
    const prediction: NmrPrediction = {
      nucleus,
      source: 'online',
      signals: parsed.signals,
      usedFallback: false,
      warnings: parsed.warnings,
      molfile,
      solvent,
    };
    onlineCache.set(cacheKey, prediction);
    return prediction;
  } catch (err) {
    if (externalSignal?.aborted) {
      throw err;
    }
    const reason = err instanceof Error
      ? (err.name === 'AbortError' ? 'timeout' : err.message)
      : 'network-error';
    return predictNmrOffline(drawing, nucleus, molfile, {
      usedFallback: true,
      fallbackReason: reason,
      includeExchangeable,
      firstOrderOnly,
      solvent,
      conformer3d,
      phMode,
    });
  } finally {
    globalThis.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}
