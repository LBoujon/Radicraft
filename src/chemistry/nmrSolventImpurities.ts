import type { NmrNucleus, NmrSolvent } from './nmrPredictor.ts';
import type { SpectrumPoint } from './nmrSimulator.ts';

/**
 * Deuterated solvent residual peak multiplets & Gottlieb common lab impurities
 * (Gottlieb, Kotlyar & Nudelman, J. Org. Chem. 1997, 62, 7512–7515).
 */

export interface ResidualPeakLine {
  ppm: number;
  relHeight: number; // normalized [0..1] within the multiplet
}

export interface ResidualMultipletSpec {
  label: string;
  centerPpm: number;
  /** Number of deuterium atoms splitting the signal (CDCl3 13C -> 1D triplet; DMSO-d6 13C -> 3D septet). */
  deuteriumCount: number;
  /** Coupling constant J(X,D) in Hz. */
  jHz: number;
  /** Relative peak visual amplitude compared to molecule main peak. */
  visualScale: number;
}

/**
 * Returns relative intensities for coupling to n equivalent spin-1 (²H) nuclei:
 * - n = 1 (CD): 1 : 1 : 1 (triplet)
 * - n = 2 (CD₂): 1 : 2 : 3 : 2 : 1 (quintet)
 * - n = 3 (CD₃): 1 : 3 : 6 : 7 : 6 : 3 : 1 (septet)
 */
export function spin1Weights(numDeuteriums: number): number[] {
  const n = Math.max(0, Math.min(4, Math.round(numDeuteriums)));
  let row = [1];
  for (let i = 0; i < n; i += 1) {
    const next = new Array<number>(row.length + 2).fill(0);
    for (let j = 0; j < row.length; j += 1) {
      next[j] += row[j];
      next[j + 1] += row[j];
      next[j + 2] += row[j];
    }
    row = next;
  }
  const max = Math.max(...row);
  return row.map((v) => v / max);
}

export const SOLVENT_RESIDUAL_MULTIPLETS: Record<NmrSolvent, { h1?: ResidualMultipletSpec[]; c13?: ResidualMultipletSpec[] }> = {
  CDCl3: {
    h1: [{ label: 'CHCl₃', centerPpm: 7.26, deuteriumCount: 0, jHz: 0, visualScale: 0.28 }],
    c13: [{ label: 'CDCl₃', centerPpm: 77.16, deuteriumCount: 1, jHz: 32.0, visualScale: 0.42 }],
  },
  'DMSO-d6': {
    h1: [{ label: 'DMSO-d₅', centerPpm: 2.50, deuteriumCount: 2, jHz: 1.9, visualScale: 0.30 }],
    c13: [{ label: 'DMSO-d₆', centerPpm: 39.52, deuteriumCount: 3, jHz: 21.0, visualScale: 0.42 }],
  },
  MeOD: {
    h1: [{ label: 'CD₂HOD', centerPpm: 3.31, deuteriumCount: 2, jHz: 1.7, visualScale: 0.28 }],
    c13: [{ label: 'CD₃OD', centerPpm: 49.00, deuteriumCount: 3, jHz: 21.4, visualScale: 0.40 }],
  },
  D2O: {
    h1: [{ label: 'HOD', centerPpm: 4.79, deuteriumCount: 0, jHz: 0, visualScale: 0.35 }],
    c13: [],
  },
  'acetone-d6': {
    h1: [{ label: 'Acetone-d₅', centerPpm: 2.05, deuteriumCount: 2, jHz: 2.2, visualScale: 0.28 }],
    c13: [
      { label: 'Acetone-d₆ (CD₃)', centerPpm: 29.84, deuteriumCount: 3, jHz: 19.5, visualScale: 0.40 },
      { label: 'Acetone-d₆ (CO)', centerPpm: 206.26, deuteriumCount: 0, jHz: 0, visualScale: 0.16 },
    ],
  },
};

export type LabImpurityId = 'H2O' | 'DCM' | 'EtOAc' | 'Acetone' | 'THF' | 'Et2O' | 'Hexane' | 'Toluene' | 'DMF' | 'Grease';

export interface LabImpurityPeak {
  ppm: number;
  mult: 's' | 'd' | 't' | 'q' | 'm';
  jHz?: number;
  relAmp: number;
  label: string;
}

export interface LabImpurityDef {
  id: LabImpurityId;
  nameEs: string;
  nameEn: string;
  /** Shifts in CDCl3 (default) with optional solvent-specific overrides for H2O etc. */
  h1: Partial<Record<NmrSolvent | 'default', LabImpurityPeak[]>>;
  c13: Partial<Record<NmrSolvent | 'default', LabImpurityPeak[]>>;
}

export const LAB_IMPURITIES: LabImpurityDef[] = [
  {
    id: 'H2O',
    nameEs: 'Agua (H₂O)',
    nameEn: 'Water (H₂O)',
    h1: {
      default: [{ ppm: 1.56, mult: 's', relAmp: 0.26, label: 'H₂O' }],
      'DMSO-d6': [{ ppm: 3.33, mult: 's', relAmp: 0.30, label: 'H₂O' }],
      MeOD: [{ ppm: 4.87, mult: 's', relAmp: 0.30, label: 'H₂O' }],
      'acetone-d6': [{ ppm: 2.84, mult: 's', relAmp: 0.26, label: 'H₂O' }],
      D2O: [{ ppm: 4.79, mult: 's', relAmp: 0.35, label: 'HOD' }],
    },
    c13: { default: [] },
  },
  {
    id: 'DCM',
    nameEs: 'CH₂Cl₂ (DCM)',
    nameEn: 'CH₂Cl₂ (DCM)',
    h1: {
      default: [{ ppm: 5.30, mult: 's', relAmp: 0.26, label: 'DCM' }],
      'DMSO-d6': [{ ppm: 5.76, mult: 's', relAmp: 0.26, label: 'DCM' }],
      MeOD: [{ ppm: 5.49, mult: 's', relAmp: 0.26, label: 'DCM' }],
      'acetone-d6': [{ ppm: 5.63, mult: 's', relAmp: 0.26, label: 'DCM' }],
    },
    c13: {
      default: [{ ppm: 53.52, mult: 's', relAmp: 0.26, label: 'DCM' }],
      'DMSO-d6': [{ ppm: 54.84, mult: 's', relAmp: 0.26, label: 'DCM' }],
    },
  },
  {
    id: 'EtOAc',
    nameEs: 'Acetato de etilo',
    nameEn: 'Ethyl acetate',
    h1: {
      default: [
        { ppm: 4.12, mult: 'q', jHz: 7.1, relAmp: 0.20, label: 'EtOAc' },
        { ppm: 2.05, mult: 's', relAmp: 0.26, label: 'EtOAc' },
        { ppm: 1.26, mult: 't', jHz: 7.1, relAmp: 0.22, label: 'EtOAc' },
      ],
      'DMSO-d6': [
        { ppm: 4.03, mult: 'q', jHz: 7.1, relAmp: 0.20, label: 'EtOAc' },
        { ppm: 1.99, mult: 's', relAmp: 0.26, label: 'EtOAc' },
        { ppm: 1.17, mult: 't', jHz: 7.1, relAmp: 0.22, label: 'EtOAc' },
      ],
    },
    c13: {
      default: [
        { ppm: 171.36, mult: 's', relAmp: 0.14, label: 'EtOAc' },
        { ppm: 60.49, mult: 's', relAmp: 0.24, label: 'EtOAc' },
        { ppm: 21.04, mult: 's', relAmp: 0.24, label: 'EtOAc' },
        { ppm: 14.19, mult: 's', relAmp: 0.24, label: 'EtOAc' },
      ],
    },
  },
  {
    id: 'Acetone',
    nameEs: 'Acetona',
    nameEn: 'Acetone',
    h1: {
      default: [{ ppm: 2.17, mult: 's', relAmp: 0.28, label: 'Acetone' }],
      'DMSO-d6': [{ ppm: 2.09, mult: 's', relAmp: 0.28, label: 'Acetone' }],
      MeOD: [{ ppm: 2.15, mult: 's', relAmp: 0.28, label: 'Acetone' }],
    },
    c13: {
      default: [
        { ppm: 207.07, mult: 's', relAmp: 0.14, label: 'Acetone' },
        { ppm: 30.92, mult: 's', relAmp: 0.26, label: 'Acetone' },
      ],
    },
  },
  {
    id: 'THF',
    nameEs: 'THF',
    nameEn: 'THF',
    h1: {
      default: [
        { ppm: 3.76, mult: 'm', jHz: 6.5, relAmp: 0.22, label: 'THF' },
        { ppm: 1.85, mult: 'm', jHz: 6.5, relAmp: 0.22, label: 'THF' },
      ],
      'DMSO-d6': [
        { ppm: 3.60, mult: 'm', jHz: 6.5, relAmp: 0.22, label: 'THF' },
        { ppm: 1.76, mult: 'm', jHz: 6.5, relAmp: 0.22, label: 'THF' },
      ],
    },
    c13: {
      default: [
        { ppm: 67.97, mult: 's', relAmp: 0.25, label: 'THF' },
        { ppm: 25.62, mult: 's', relAmp: 0.25, label: 'THF' },
      ],
    },
  },
  {
    id: 'Et2O',
    nameEs: 'Éter dietílico (Et₂O)',
    nameEn: 'Diethyl ether (Et₂O)',
    h1: {
      default: [
        { ppm: 3.48, mult: 'q', jHz: 7.0, relAmp: 0.22, label: 'Et₂O' },
        { ppm: 1.21, mult: 't', jHz: 7.0, relAmp: 0.24, label: 'Et₂O' },
      ],
    },
    c13: {
      default: [
        { ppm: 65.91, mult: 's', relAmp: 0.25, label: 'Et₂O' },
        { ppm: 15.20, mult: 's', relAmp: 0.25, label: 'Et₂O' },
      ],
    },
  },
  {
    id: 'Hexane',
    nameEs: 'n-Hexano',
    nameEn: 'n-Hexane',
    h1: {
      default: [
        { ppm: 1.26, mult: 'm', jHz: 6.5, relAmp: 0.22, label: 'Hexane' },
        { ppm: 0.88, mult: 't', jHz: 6.9, relAmp: 0.22, label: 'Hexane' },
      ],
    },
    c13: {
      default: [
        { ppm: 31.64, mult: 's', relAmp: 0.24, label: 'Hexane' },
        { ppm: 22.70, mult: 's', relAmp: 0.24, label: 'Hexane' },
        { ppm: 14.14, mult: 's', relAmp: 0.24, label: 'Hexane' },
      ],
    },
  },
  {
    id: 'Toluene',
    nameEs: 'Tolueno',
    nameEn: 'Toluene',
    h1: {
      default: [
        { ppm: 7.25, mult: 'm', jHz: 7.2, relAmp: 0.20, label: 'Toluene' },
        { ppm: 7.17, mult: 'm', jHz: 7.2, relAmp: 0.20, label: 'Toluene' },
        { ppm: 2.36, mult: 's', relAmp: 0.26, label: 'Toluene' },
      ],
    },
    c13: {
      default: [
        { ppm: 137.89, mult: 's', relAmp: 0.14, label: 'Toluene' },
        { ppm: 129.07, mult: 's', relAmp: 0.24, label: 'Toluene' },
        { ppm: 128.26, mult: 's', relAmp: 0.24, label: 'Toluene' },
        { ppm: 125.33, mult: 's', relAmp: 0.22, label: 'Toluene' },
        { ppm: 21.46, mult: 's', relAmp: 0.24, label: 'Toluene' },
      ],
    },
  },
  {
    id: 'DMF',
    nameEs: 'DMF',
    nameEn: 'DMF',
    h1: {
      default: [
        { ppm: 8.02, mult: 's', relAmp: 0.22, label: 'DMF' },
        { ppm: 2.96, mult: 's', relAmp: 0.26, label: 'DMF' },
        { ppm: 2.88, mult: 's', relAmp: 0.26, label: 'DMF' },
      ],
    },
    c13: {
      default: [
        { ppm: 162.62, mult: 's', relAmp: 0.20, label: 'DMF' },
        { ppm: 36.50, mult: 's', relAmp: 0.24, label: 'DMF' },
        { ppm: 31.45, mult: 's', relAmp: 0.24, label: 'DMF' },
      ],
    },
  },
  {
    id: 'Grease',
    nameEs: 'Grasa silicona (H-grease)',
    nameEn: 'Silicone / H-grease',
    h1: {
      default: [
        { ppm: 1.26, mult: 's', relAmp: 0.22, label: 'H-grease' },
        { ppm: 0.07, mult: 's', relAmp: 0.24, label: 'Silicone' },
      ],
    },
    c13: {
      default: [
        { ppm: 29.76, mult: 's', relAmp: 0.24, label: 'H-grease' },
        { ppm: 1.04, mult: 's', relAmp: 0.22, label: 'Silicone' },
      ],
    },
  },
];

export interface OverlayLine {
  ppm: number;
  amp: number;
  gammaPpm: number;
  label: string;
  kind: 'solvent' | 'impurity';
}

export interface SolventImpurityOverlay {
  points: SpectrumPoint[];
  markers: Array<{ ppm: number; label: string; kind: 'solvent' | 'impurity' }>;
}

function expandImpurityPeak(peak: LabImpurityPeak, freqMHz: number, gammaPpm: number): OverlayLine[] {
  const jPpm = (peak.jHz ?? 7.0) / Math.max(1, freqMHz);
  if (peak.mult === 's') {
    return [{ ppm: peak.ppm, amp: peak.relAmp, gammaPpm, label: peak.label, kind: 'impurity' }];
  }
  if (peak.mult === 'd') {
    return [-0.5, 0.5].map((o) => ({
      ppm: peak.ppm + o * jPpm, amp: peak.relAmp * 0.7, gammaPpm, label: peak.label, kind: 'impurity',
    }));
  }
  if (peak.mult === 't') {
    return [
      { ppm: peak.ppm - jPpm, amp: peak.relAmp * 0.5, gammaPpm, label: peak.label, kind: 'impurity' },
      { ppm: peak.ppm, amp: peak.relAmp, gammaPpm, label: peak.label, kind: 'impurity' },
      { ppm: peak.ppm + jPpm, amp: peak.relAmp * 0.5, gammaPpm, label: peak.label, kind: 'impurity' },
    ];
  }
  if (peak.mult === 'q') {
    return [
      { ppm: peak.ppm - 1.5 * jPpm, amp: peak.relAmp * 0.34, gammaPpm, label: peak.label, kind: 'impurity' },
      { ppm: peak.ppm - 0.5 * jPpm, amp: peak.relAmp, gammaPpm, label: peak.label, kind: 'impurity' },
      { ppm: peak.ppm + 0.5 * jPpm, amp: peak.relAmp, gammaPpm, label: peak.label, kind: 'impurity' },
      { ppm: peak.ppm + 1.5 * jPpm, amp: peak.relAmp * 0.34, gammaPpm, label: peak.label, kind: 'impurity' },
    ];
  }
  // 'm' envelope
  const offs = [-1.5, -0.75, 0, 0.75, 1.5];
  const wts = [0.35, 0.75, 1.0, 0.75, 0.35];
  return offs.map((o, i) => ({
    ppm: peak.ppm + o * jPpm,
    amp: peak.relAmp * wts[i],
    gammaPpm: gammaPpm * 1.2,
    label: peak.label,
    kind: 'impurity',
  }));
}

/**
 * Generates an overlay Lorentzian curve and marker list for deuterated solvent
 * residual multiplets (e.g. CDCl3 1:1:1 triplet at 77.16 ppm) and selected
 * Gottlieb lab impurities on the active ppm window.
 */
export function buildSolventImpurityOverlay(options: {
  nucleus: NmrNucleus;
  solvent: NmrSolvent;
  includeResidualMultiplet: boolean;
  impurityIds: LabImpurityId[];
  frequencyMHz: number;
  lineWidthHz: number;
  minPpm: number;
  maxPpm: number;
}): SolventImpurityOverlay {
  const {
    nucleus,
    solvent,
    includeResidualMultiplet,
    impurityIds,
    frequencyMHz,
    lineWidthHz,
    minPpm,
    maxPpm,
  } = options;

  if (nucleus !== '1H' && nucleus !== '13C') {
    return { points: [], markers: [] };
  }

  const freq = Math.max(1, frequencyMHz);
  const gammaPpm = (Math.max(0.2, lineWidthHz) / freq) / 2;
  const lines: OverlayLine[] = [];
  const markers: Array<{ ppm: number; label: string; kind: 'solvent' | 'impurity' }> = [];

  if (includeResidualMultiplet) {
    const specs = nucleus === '1H'
      ? (SOLVENT_RESIDUAL_MULTIPLETS[solvent]?.h1 ?? [])
      : (SOLVENT_RESIDUAL_MULTIPLETS[solvent]?.c13 ?? []);
    for (const sp of specs) {
      markers.push({ ppm: sp.centerPpm, label: sp.label, kind: 'solvent' });
      const weights = spin1Weights(sp.deuteriumCount);
      const center = (weights.length - 1) / 2;
      const jPpm = sp.jHz / freq;
      for (let k = 0; k < weights.length; k += 1) {
        lines.push({
          ppm: sp.centerPpm + (k - center) * jPpm,
          amp: sp.visualScale * weights[k],
          gammaPpm,
          label: sp.label,
          kind: 'solvent',
        });
      }
    }
  }

  if (impurityIds.length > 0) {
    const impSet = new Set(impurityIds);
    for (const def of LAB_IMPURITIES) {
      if (!impSet.has(def.id)) continue;
      const table = nucleus === '1H' ? def.h1 : def.c13;
      const peaks = table[solvent] ?? table.default ?? [];
      for (const pk of peaks) {
        markers.push({ ppm: pk.ppm, label: pk.label, kind: 'impurity' });
        lines.push(...expandImpurityPeak(pk, freq, gammaPpm));
      }
    }
  }

  if (lines.length === 0) return { points: [], markers: [] };

  // Build adaptive x-grid around overlay lines
  const xs: number[] = [minPpm, maxPpm];
  const offs = [-18, -10, -6, -3.5, -2, -1.1, -0.55, -0.2, 0, 0.2, 0.55, 1.1, 2, 3.5, 6, 10, 18];
  for (const ln of lines) {
    for (const m of offs) {
      const x = ln.ppm + m * ln.gammaPpm;
      if (x >= minPpm && x <= maxPpm) xs.push(x);
    }
  }
  xs.sort((a, b) => a - b);
  const eps = Math.max(1e-6, gammaPpm * 0.04);
  const grid: number[] = [];
  for (const x of xs) {
    if (grid.length === 0 || x - grid[grid.length - 1] >= eps) grid.push(x);
  }

  const points: SpectrumPoint[] = grid.map((x) => {
    let y = 0;
    for (const ln of lines) {
      const dx = x - ln.ppm;
      const g = ln.gammaPpm;
      if (Math.abs(dx) > g * 50) continue;
      // Height-normalized Lorentzian so visualScale controls peak height directly
      y += ln.amp * ((g * g) / (dx * dx + g * g));
    }
    return { x, y: Math.min(0.95, y) };
  });

  return { points, markers };
}
