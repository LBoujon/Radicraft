import type { NmrNucleus, NmrSignal } from './nmrPredictor.ts';

export type GiaoSoftware = 'gaussian' | 'orca' | 'unknown';

export interface GiaoShieldingEntry {
  /** 1-based atom index from the quantum chemistry output (converted to 0-based heavyAtomIndices when applicable). */
  atomNumber: number;
  element: string;
  isotropic: number; // ppm
  anisotropy?: number; // ppm
}

export interface ParsedGiaoOutput {
  software: GiaoSoftware;
  entries: GiaoShieldingEntry[];
  elementsPresent: string[];
}

export interface GiaoReferenceSpec {
  nucleus: NmrNucleus;
  element: string;
  refName: string;
  /** Default isotropic shielding σ_ref (ppm) at B3LYP/6-311+G(2d,p) level. */
  defaultSigmaRef: number;
  /** Grouping tolerance (ppm) when merging chemically equivalent GIAO nuclei. */
  mergeTolPpm: number;
}

export const GIAO_REFERENCE_DEFAULTS: Record<NmrNucleus, GiaoReferenceSpec> = {
  '1H': {
    nucleus: '1H',
    element: 'H',
    refName: 'TMS',
    defaultSigmaRef: 31.88,
    mergeTolPpm: 0.04,
  },
  '13C': {
    nucleus: '13C',
    element: 'C',
    refName: 'TMS',
    defaultSigmaRef: 182.47,
    mergeTolPpm: 0.15,
  },
  '19F': {
    nucleus: '19F',
    element: 'F',
    refName: 'CFCl₃',
    defaultSigmaRef: 188.70,
    mergeTolPpm: 0.25,
  },
  '31P': {
    nucleus: '31P',
    element: 'P',
    refName: '85% H₃PO₄',
    defaultSigmaRef: 328.35,
    mergeTolPpm: 0.25,
  },
};

/**
 * Parses GIAO / NMR magnetic shielding tensors from Gaussian (.log/.out)
 * or ORCA (.out) quantum-chemistry output files.
 * When multiple shielding blocks exist (e.g. multi-step job), uses the last complete block.
 */
export function parseGiaoNmrOutput(rawText: string): ParsedGiaoOutput {
  const text = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = text.split('\n');

  // 1. Try Gaussian: `SCF GIAO Magnetic shielding tensor (ppm):`
  //    followed by lines like: `   1  C    Isotropic =   128.4512   Anisotropy =    45.2103`
  const gaussianBlocks: GiaoShieldingEntry[][] = [];
  let inGaussianBlock = false;
  let currentBlock: GiaoShieldingEntry[] = [];
  const gaussianLineRe = /^\s*(\d+)\s+([A-Z][a-z]?)\s+Isotropic\s*=\s*([-+]?\d+(?:\.\d+)?)\s+Anisotropy\s*=\s*([-+]?\d+(?:\.\d+)?)/;

  for (const line of lines) {
    if (/Magnetic shielding tensor\s*\(ppm\)/i.test(line)) {
      if (currentBlock.length > 0) gaussianBlocks.push(currentBlock);
      currentBlock = [];
      inGaussianBlock = true;
      continue;
    }
    if (!inGaussianBlock) continue;
    const m = gaussianLineRe.exec(line);
    if (m) {
      currentBlock.push({
        atomNumber: parseInt(m[1], 10),
        element: m[2],
        isotropic: parseFloat(m[3]),
        anisotropy: parseFloat(m[4]),
      });
    } else if (/^\s*(End of Minimization|Population analysis|Normal termination|Leave Link|-----\s*$)/i.test(line) && currentBlock.length > 0) {
      gaussianBlocks.push(currentBlock);
      currentBlock = [];
      inGaussianBlock = false;
    }
  }
  if (currentBlock.length > 0) gaussianBlocks.push(currentBlock);

  if (gaussianBlocks.length > 0) {
    const entries = gaussianBlocks[gaussianBlocks.length - 1];
    const elementsPresent = Array.from(new Set(entries.map((e) => e.element)));
    return { software: 'gaussian', entries, elementsPresent };
  }

  // 2. Try ORCA: `CHEMICAL SHIELDING SUMMARY (ppm)`
  //    Header: `Nucleus  Element    Isotropic     Anisotropy`
  //    Rows:   `   0       C         128.451        45.210`
  const orcaBlocks: GiaoShieldingEntry[][] = [];
  let inOrcaSummary = false;
  let orcaBlock: GiaoShieldingEntry[] = [];
  const orcaRowRe = /^\s*(\d+)\s+([A-Z][a-z]?)\s+([-+]?\d+(?:\.\d+)?)\s+([-+]?\d+(?:\.\d+)?)/;

  for (const line of lines) {
    if (/CHEMICAL SHIELDING SUMMARY\s*\(ppm\)/i.test(line)) {
      if (orcaBlock.length > 0) orcaBlocks.push(orcaBlock);
      orcaBlock = [];
      inOrcaSummary = true;
      continue;
    }
    if (!inOrcaSummary) continue;
    const m = orcaRowRe.exec(line);
    if (m) {
      orcaBlock.push({
        atomNumber: parseInt(m[1], 10) + 1, // ORCA is 0-indexed -> store 1-based for display consistency
        element: m[2],
        isotropic: parseFloat(m[3]),
        anisotropy: parseFloat(m[4]),
      });
    } else if (orcaBlock.length > 0 && /^\s*$/.test(line)) {
      orcaBlocks.push(orcaBlock);
      orcaBlock = [];
      inOrcaSummary = false;
    }
  }
  if (orcaBlock.length > 0) orcaBlocks.push(orcaBlock);

  if (orcaBlocks.length > 0) {
    const entries = orcaBlocks[orcaBlocks.length - 1];
    const elementsPresent = Array.from(new Set(entries.map((e) => e.element)));
    return { software: 'orca', entries, elementsPresent };
  }

  // 3. Fallback: ORCA per-nucleus blocks `Nucleus   0C :` + `Total shielding tensor ... Isotropic = ...`
  const fallbackEntries: GiaoShieldingEntry[] = [];
  let pendingAtom: { num: number; el: string } | null = null;
  for (const line of lines) {
    const head = /^\s*Nucleus\s+(\d+)\s*([A-Z][a-z]?)\s*:/i.exec(line);
    if (head) {
      pendingAtom = { num: parseInt(head[1], 10) + 1, el: head[2] };
      continue;
    }
    if (pendingAtom) {
      const iso = /Isotropic\s*[:=]\s*([-+]?\d+(?:\.\d+)?)/i.exec(line);
      if (iso) {
        const aniso = /Anisotropy\s*[:=]\s*([-+]?\d+(?:\.\d+)?)/i.exec(line);
        fallbackEntries.push({
          atomNumber: pendingAtom.num,
          element: pendingAtom.el,
          isotropic: parseFloat(iso[1]),
          anisotropy: aniso ? parseFloat(aniso[1]) : undefined,
        });
        pendingAtom = null;
      }
    }
  }
  if (fallbackEntries.length > 0) {
    return {
      software: 'orca',
      entries: fallbackEntries,
      elementsPresent: Array.from(new Set(fallbackEntries.map((e) => e.element))),
    };
  }

  return { software: 'unknown', entries: [], elementsPresent: [] };
}

export interface GiaoConversionOptions {
  /** Isotropic shielding σ_ref of the reference compound (e.g. TMS = 31.88 ppm for 1H). */
  sigmaRef?: number;
  /** Optional empirical linear scaling slope (δ = (intercept - σ_iso) / (-slope)). Default -1 (standard δ = σ_ref - σ_iso). */
  slope?: number;
  /** Group entries within mergeTolPpm into chemically equivalent signals (default true). */
  mergeEquivalent?: boolean;
  /** Override merge tolerance in ppm. */
  mergeTolPpm?: number;
}

/**
 * Converts parsed GIAO isotropic shieldings for a target nucleus into NmrSignal[]
 * ready for plotting, overlay comparison, or ACS export.
 */
export function giaoEntriesToSignals(
  parsed: ParsedGiaoOutput,
  nucleus: NmrNucleus,
  options: GiaoConversionOptions = {},
): NmrSignal[] {
  const spec = GIAO_REFERENCE_DEFAULTS[nucleus];
  const sigmaRef = Number.isFinite(options.sigmaRef) ? options.sigmaRef! : spec.defaultSigmaRef;
  const slope = Number.isFinite(options.slope) && Math.abs(options.slope!) > 1e-6 ? options.slope! : -1;
  const mergeEquivalent = options.mergeEquivalent ?? true;
  const mergeTol = options.mergeTolPpm ?? spec.mergeTolPpm;

  const filtered = parsed.entries
    .filter((e) => e.element.toUpperCase() === spec.element.toUpperCase())
    .map((e) => {
      // Standard formula when slope = -1: δ = σ_ref - σ_iso
      // Linear empirical scaling (Tantillo / CHESHIRE): δ = (intercept - σ_iso) / (-slope)
      const delta = (sigmaRef - e.isotropic) / (-slope);
      return { ...e, delta };
    })
    .sort((a, b) => b.delta - a.delta);

  if (filtered.length === 0) return [];

  const swLabel = parsed.software === 'gaussian'
    ? 'Gaussian GIAO'
    : parsed.software === 'orca'
      ? 'ORCA GIAO'
      : 'GIAO DFT';

  const groups: Array<typeof filtered> = [];
  if (mergeEquivalent) {
    for (const item of filtered) {
      const last = groups[groups.length - 1];
      if (last) {
        const avg = last.reduce((s, x) => s + x.delta, 0) / last.length;
        if (Math.abs(item.delta - avg) <= mergeTol) {
          last.push(item);
          continue;
        }
      }
      groups.push([item]);
    }
  } else {
    for (const item of filtered) groups.push([item]);
  }

  return groups.map((grp, idx) => {
    const avgDelta = grp.reduce((s, x) => s + x.delta, 0) / grp.length;
    const avgIso = grp.reduce((s, x) => s + x.isotropic, 0) / grp.length;
    const atomTags = grp.map((x) => `${x.element}${x.atomNumber}`).join(', ');
    const breakdown: string[] = [
      `${swLabel}: σ_iso = ${avgIso.toFixed(2)} ppm (${atomTags})`,
      slope === -1
        ? `Referencia ${spec.refName}: σ_ref = ${sigmaRef.toFixed(2)} ppm → δ = ${avgDelta.toFixed(2)} ppm`
        : `Escalado lineal (${spec.refName}): intercepto ${sigmaRef.toFixed(2)}, pendiente ${slope.toFixed(3)} → δ = ${avgDelta.toFixed(2)} ppm`,
    ];
    if (grp.length > 1) {
      breakdown.push(`Media de ${grp.length} núcleos equivalentes (±${mergeTol} ppm)`);
    }

    return {
      id: `giao-${nucleus}-${idx + 1}`,
      nucleus,
      delta: Number(avgDelta.toFixed(nucleus === '1H' ? 2 : 1)),
      nbAtoms: grp.length,
      multiplicity: 's',
      js: [],
      heavyAtomIndices: [],
      label: `GIAO ${atomTags}`,
      confidence: 'high',
      sourceRule: 'giao',
      breakdown,
    };
  });
}
