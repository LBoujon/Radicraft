/**
 * Multi-component / Reaction-Crude NMR Mixture Simulator.
 * Splits a multi-fragment 2D drawing into its connected molecular components,
 * predicts each component independently, scales intensities/integrals by user-defined
 * molar fractions (e.g. 75% product + 25% starting material), and remaps heavyAtomIndices
 * back to the original canvas so bidirectional structure hovering still works seamlessly.
 * Zero external dependencies, 100% offline.
 */
import {
  predictNmrOffline,
  type NmrDrawing,
  type NmrNucleus,
  type NmrPhMode,
  type NmrPrediction,
  type NmrSignal,
  type NmrSolvent,
} from './nmrPredictor.ts';

export const MIXTURE_COMPONENT_COLORS = [
  '#4f46e5', // indigo
  '#0284c7', // sky
  '#d97706', // amber
  '#db2777', // pink
  '#059669', // emerald
  '#7c3aed', // violet
];

export interface MixtureComponent {
  index: number;
  label: string;
  formula: string;
  color: string;
  /** Original 0-based atom indices in the parent drawing. */
  parentAtomIndices: number[];
  /** Sub-drawing containing only this component's atoms and internal bonds. */
  drawing: NmrDrawing;
}

const SUBSCRIPT_DIGITS = '₀₁₂₃₄₅₆₇₈₉';
function toSubscript(n: number): string {
  return String(n).replace(/\d/g, (d) => SUBSCRIPT_DIGITS[Number(d)] ?? d);
}

const DEFAULT_VALENCE_SIMPLE: Record<string, number> = {
  H: 1, B: 3, C: 4, N: 3, O: 2, F: 1, Si: 4, P: 3, S: 2, Cl: 1, Br: 1, I: 1,
};

function quickFormula(d: NmrDrawing): string {
  const counts: Record<string, number> = {};
  const bo = new Map<string, number>();
  for (const b of d.bonds) {
    if (b.kind === 'hbond') continue;
    const ord = b.kind === 'double' || b.kind === 'crossed_double'
      ? 2
      : b.kind === 'triple'
        ? 3
        : b.kind === 'aromatic'
          ? 1.5
          : 1;
    bo.set(b.a, (bo.get(b.a) ?? 0) + ord);
    bo.set(b.b, (bo.get(b.b) ?? 0) + ord);
  }
  for (const a of d.atoms) {
    counts[a.element] = (counts[a.element] ?? 0) + 1;
    if (a.element !== 'H' && a.element in DEFAULT_VALENCE_SIMPLE) {
      const used = bo.get(a.id) ?? 0;
      const baseV = a.element === 'P' && used > 3 ? 5 : a.element === 'S' && used > 2 ? (used > 4 ? 6 : 4) : DEFAULT_VALENCE_SIMPLE[a.element];
      const h = Math.max(0, Math.floor(baseV + (a.charge ?? 0) - used));
      if (h > 0) counts.H = (counts.H ?? 0) + h;
    }
  }
  const keys = ['C', 'H', ...Object.keys(counts).filter((k) => k !== 'C' && k !== 'H').sort()];
  return keys
    .filter((k) => (counts[k] ?? 0) > 0)
    .map((k) => `${k}${counts[k] > 1 ? toSubscript(counts[k]) : ''}`)
    .join('') || '—';
}

/**
 * Extracts disconnected molecular components from a drawing, ordered left-to-right
 * (natural reaction scheme order: reactant → product).
 */
export function extractConnectedComponents(drawing: NmrDrawing): MixtureComponent[] {
  const n = drawing.atoms.length;
  if (n === 0) return [];
  const idToIdx = new Map<string, number>();
  drawing.atoms.forEach((a, i) => idToIdx.set(a.id, i));

  const adj: number[][] = Array.from({ length: n }, () => []);
  for (const b of drawing.bonds) {
    if (b.kind === 'hbond') continue;
    const u = idToIdx.get(b.a);
    const v = idToIdx.get(b.b);
    if (u !== undefined && v !== undefined && u !== v) {
      adj[u].push(v);
      adj[v].push(u);
    }
  }

  const visited = new Uint8Array(n);
  const rawGroups: Array<{ indices: number[]; avgX: number }> = [];
  for (let i = 0; i < n; i += 1) {
    if (visited[i]) continue;
    visited[i] = 1;
    const q = [i];
    for (let qi = 0; qi < q.length; qi += 1) {
      const u = q[qi];
      for (const v of adj[u]) {
        if (!visited[v]) {
          visited[v] = 1;
          q.push(v);
        }
      }
    }
    q.sort((a, b) => a - b);
    const avgX = q.reduce((s, idx) => s + drawing.atoms[idx].x, 0) / q.length;
    rawGroups.push({ indices: q, avgX });
  }

  rawGroups.sort((a, b) => a.avgX - b.avgX);

  return rawGroups.map((grp, compIdx) => {
    const atomIds = new Set(grp.indices.map((idx) => drawing.atoms[idx].id));
    const subDrawing: NmrDrawing = {
      atoms: grp.indices.map((idx) => drawing.atoms[idx]),
      bonds: drawing.bonds.filter((b) => atomIds.has(b.a) && atomIds.has(b.b)),
    };
    const formula = quickFormula(subDrawing);
    return {
      index: compIdx,
      label: `Comp. ${compIdx + 1}`,
      formula,
      color: MIXTURE_COMPONENT_COLORS[compIdx % MIXTURE_COMPONENT_COLORS.length],
      parentAtomIndices: grp.indices,
      drawing: subDrawing,
    };
  });
}

export interface MixturePredictionResult {
  prediction: NmrPrediction;
  /** Normalized molar fractions (sum to 1.0) matching `components`. */
  normalizedFractions: number[];
  /** Per-signal component index (for color coding in table & spectrum). */
  signalComponentMap: Record<string, { componentIndex: number; color: string; formula: string; molarPct: number }>;
}

/**
 * Predicts and combines NMR spectra for a multi-component mixture with arbitrary
 * molar weights (e.g. [75, 25] for 75% product + 25% starting material).
 * Preserves parent atom indices for hover highlighting and scales both `nbAtoms`
 * (for 1H/19F/31P relative integrals) and `intensityFactor` (for 13C) by molar fraction.
 */
export function predictMixtureNmrOffline(options: {
  components: MixtureComponent[];
  /** Unnormalized molar ratios (non-negative numbers, one per component). */
  ratios: number[];
  nucleus: NmrNucleus;
  solvent: NmrSolvent;
  includeExchangeable?: boolean;
  firstOrderOnly?: boolean;
  phMode?: NmrPhMode;
}): MixturePredictionResult {
  const {
    components,
    ratios,
    nucleus,
    solvent,
    includeExchangeable = false,
    firstOrderOnly = false,
    phMode = 'neutral',
  } = options;

  const cleanWeights = components.map((_, idx) => Math.max(0, Number(ratios[idx] ?? 1)));
  const totalW = cleanWeights.reduce((s, w) => s + w, 0);
  const normalizedFractions = totalW > 1e-9
    ? cleanWeights.map((w) => w / totalW)
    : components.map(() => (components.length > 0 ? 1 / components.length : 0));

  const combinedSignals: NmrSignal[] = [];
  const signalComponentMap: MixturePredictionResult['signalComponentMap'] = {};
  const warnings: string[] = [];
  let hoseHits = 0;

  // Normalize visual scale so the largest molar fraction displays at full 1.0 scale
  const maxFrac = Math.max(1e-6, ...normalizedFractions);

  components.forEach((comp, idx) => {
    const frac = normalizedFractions[idx] ?? 0;
    if (frac <= 1e-4) return;
    const pred = predictNmrOffline(comp.drawing, nucleus, '', {
      solvent,
      includeExchangeable,
      firstOrderOnly,
      phMode,
    });
    hoseHits += pred.hoseHits ?? 0;
    for (const w of pred.warnings) {
      if (!warnings.includes(w)) warnings.push(w);
    }

    const molarPct = Math.round(frac * 100);
    const relScale = frac / maxFrac;

    for (const sig of pred.signals) {
      const remappedId = `mix-c${idx}-${sig.id}`;
      const parentIndices = sig.heavyAtomIndices
        .map((localIdx) => comp.parentAtomIndices[localIdx])
        .filter((pIdx): pIdx is number => pIdx !== undefined);

      // Scale effective integral/weight proportionally to molar fraction
      const scaledNbAtoms = Number((sig.nbAtoms * relScale).toFixed(2));
      const baseIntFactor = sig.intensityFactor ?? 1;
      const scaledIntFactor = nucleus === '13C'
        ? Number((baseIntFactor * relScale).toFixed(3))
        : undefined;

      const mixBreakdown = [
        `Mezcla: ${comp.label} (${comp.formula}) · ${molarPct}% mol`,
        ...(sig.breakdown ?? []),
      ];

      combinedSignals.push({
        ...sig,
        id: remappedId,
        nbAtoms: Math.max(0.05, scaledNbAtoms),
        heavyAtomIndices: parentIndices,
        label: `${sig.label ?? nucleus} [${comp.formula} ${molarPct}%]`,
        intensityFactor: scaledIntFactor,
        breakdown: mixBreakdown,
      });

      signalComponentMap[remappedId] = {
        componentIndex: idx,
        color: comp.color,
        formula: comp.formula,
        molarPct,
      };
    }
  });

  combinedSignals.sort((a, b) => b.delta - a.delta);

  return {
    prediction: {
      nucleus,
      source: 'offline',
      signals: combinedSignals,
      usedFallback: false,
      warnings,
      molfile: '',
      solvent,
      hoseHits,
    },
    normalizedFractions,
    signalComponentMap,
  };
}
