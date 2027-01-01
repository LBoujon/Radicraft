import type {
  NmrConfidence,
  NmrCoupling,
  NmrDrawing,
  NmrNucleus,
  NmrSignal,
  NmrSourceRule,
} from '../../chemistry/nmrPredictor';

export type NmrModalLang = 'es' | 'en';

export const ENABLE_HETERONUCLEI_UI = false;

export const FREQ_OPTIONS: Record<NmrNucleus, number[]> = {
  '1H': [300, 400, 500, 600],
  '13C': [75, 100, 125, 150],
  '19F': [282, 376, 470, 565],
  '31P': [121, 162, 202, 243],
};

export function defaultFreqForNucleus(n: NmrNucleus): number {
  if (n === '1H') return 400;
  if (n === '19F') return 376;
  if (n === '31P') return 162;
  return 100;
}

export const SVG_W = 860;
export const SVG_H = 290;
export const PAD_L = 44;
export const PAD_R = 26;
export const PAD_T = 38;
export const PAD_B = 42;
export const PLOT_W = SVG_W - PAD_L - PAD_R;
export const PLOT_H = SVG_H - PAD_T - PAD_B;

export const CPK_COLORS: Record<string, string> = {
  O: '#e14d43',
  N: '#3b66f5',
  S: '#c9a21b',
  P: '#e07a24',
  F: '#26a67a',
  Cl: '#249c56',
  Br: '#a53d2a',
  I: '#7c3aed',
  Si: '#8b7355',
  B: '#c27b66',
};

export function bi(lang: NmrModalLang, es: string, en: string): string {
  return lang === 'en' ? en : es;
}

export function confidenceLabel(conf: NmrConfidence, lang: NmrModalLang): string {
  if (conf === 'high') return bi(lang, 'Alta', 'High');
  if (conf === 'medium') return bi(lang, 'Media', 'Med');
  return bi(lang, 'Baja', 'Low');
}

export function sourceRuleLabel(rule: NmrSourceRule | undefined, lang: NmrModalLang): string {
  switch (rule) {
    case 'hose':
      return bi(lang, 'HOSE empírico', 'Empirical HOSE');
    case 'heterocycle':
      return bi(lang, 'Heterociclo', 'Heterocycle');
    case 'additive':
      return bi(lang, 'Reglas aditivas', 'Additive rules');
    case 'online':
      return 'nmrdb.org / Zakodium';
    case 'giao':
      return 'GIAO DFT (Gaussian / ORCA)';
    case 'manual':
      return bi(lang, 'Editado manualmente', 'Manually edited');
    default:
      return bi(lang, 'Estimación local', 'Local estimate');
  }
}

export function formatCouplingDisplay(j: NmrCoupling): string {
  const val = j.coupling.toFixed(1);
  if (j.partnerNucleus === '19F') return `${val} (¹⁹F)`;
  if (j.partnerNucleus === '31P') return `${val} (³¹P)`;
  return val;
}

export function computeTicks(minPpm: number, maxPpm: number, nucleus: NmrNucleus): { major: number[]; minor: number[] } {
  const span = Math.max(0.05, maxPpm - minPpm);
  const targetTicks = 9;
  const rawStep = span / targetTicks;
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / mag;
  const nice = norm < 1.5 ? 1 : norm < 3.5 ? 2 : norm < 7.5 ? 5 : 10;
  const step = nice * mag;
  const minorStep = step / (nice === 2 ? 4 : 5);

  const major: number[] = [];
  const start = Math.ceil(minPpm / step) * step;
  for (let v = start; v <= maxPpm + step * 0.001; v += step) {
    major.push(Number(v.toFixed(6)));
  }

  const minor: number[] = [];
  const mStart = Math.ceil(minPpm / minorStep) * minorStep;
  for (let v = mStart; v <= maxPpm + minorStep * 0.001; v += minorStep) {
    if (major.every((maj) => Math.abs(maj - v) > minorStep * 0.25)) {
      minor.push(Number(v.toFixed(6)));
    }
  }
  if (nucleus === '13C' && step < 1) {
    return { major: major.map((v) => Number(v.toFixed(1))), minor: [] };
  }
  return { major, minor };
}

export function formatTickLabel(val: number, span: number): string {
  if (Math.abs(val) < 1e-6) return '0';
  if (span < 2) return val.toFixed(2);
  if (span < 10) return val.toFixed(1);
  return String(Math.round(val));
}

export function formatAtomSummary(signal: NmrSignal, drawing: NmrDrawing): string {
  if (!signal.heavyAtomIndices.length) return signal.label ?? '—';
  const tags = signal.heavyAtomIndices.map((idx) => {
    const el = drawing.atoms[idx]?.element ?? 'C';
    return `${el}${idx + 1}`;
  });
  return tags.length > 4 ? `${tags.slice(0, 3).join(', ')} +${tags.length - 3}` : tags.join(', ');
}
