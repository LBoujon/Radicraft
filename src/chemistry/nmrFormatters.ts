import type { NmrNucleus, NmrSignal } from './nmrPredictor.ts';
import type { C13DeptMode } from './nmrSimulator.ts';

/**
 * Formats NMR signals into ACS publication style:
 * - ¹H: `¹H NMR (400 MHz) δ 4.10 (q, J = 7.1 Hz, 2H), 2.04 (s, 3H), 1.16 (t, J = 7.1 Hz, 3H).`
 * - ¹³C: `¹³C NMR (100 MHz) δ 170.7, 60.4, 20.9, 14.4.`
 */
export function formatAcsNmrText(
  signals: NmrSignal[],
  nucleus: NmrNucleus,
  frequencyMHz: number,
  solventLabel?: string,
  deptMode?: C13DeptMode,
  deptSigns?: Record<string, -1 | 0 | 1>,
): string {
  const activeDept = nucleus === '13C' && deptMode && deptMode !== 'off' ? deptMode : 'off';
  const sorted = [...signals]
    .filter((s) => activeDept === 'off' || (deptSigns?.[s.id] ?? 0) !== 0)
    .sort((a, b) => b.delta - a.delta);
  const paren = solventLabel
    ? `${Math.round(frequencyMHz)} MHz, ${solventLabel}`
    : `${Math.round(frequencyMHz)} MHz`;
  const header = nucleus === '1H'
    ? `¹H NMR (${paren}) δ `
    : nucleus === '19F'
      ? `¹⁹F NMR (${paren}) δ `
      : nucleus === '31P'
        ? `³¹P{¹H} NMR (${paren}) δ `
        : activeDept === 'dept135'
          ? `DEPT-135 (${paren}) δ `
          : activeDept === 'dept90'
            ? `DEPT-90 (${paren}) δ `
            : `¹³C NMR (${paren}) δ `;

  if (sorted.length === 0) {
    return `${header}—.`;
  }

  if (nucleus === '13C' || nucleus === '19F' || nucleus === '31P') {
    const unit = nucleus === '19F' ? 'F' : nucleus === '31P' ? 'P' : '';
    const list = sorted.map((s) => {
      const ppm = s.delta.toFixed(1);
      const jValues = (s.js ?? [])
        .map((j) => j.coupling)
        .filter((v) => Number.isFinite(v) && v > 0)
        .sort((a, b) => b - a);
      const parts: string[] = [];
      if (activeDept === 'dept135') {
        const sign = deptSigns?.[s.id] ?? 1;
        parts.push(sign < 0 ? '−' : '+');
      }
      if (jValues.length > 0) {
        parts.push(s.multiplicity && s.multiplicity !== 's' ? s.multiplicity : 'd');
        parts.push(`J = ${jValues.map((v) => v.toFixed(1)).join(', ')} Hz`);
      } else if (unit) {
        parts.push(s.multiplicity || 's');
      }
      if (unit) {
        const count = Math.round(s.nbAtoms);
        parts.push(`${count > 0 ? count : 1}${unit}`);
      }
      return parts.length > 0 ? `${ppm} (${parts.join(', ')})` : ppm;
    }).join(', ');
    return `${header}${list}.`;
  }

  const entries = sorted.map((s) => {
    const ppm = s.delta.toFixed(2);
    const parts: string[] = [s.multiplicity || 's'];
    const jValues = (s.js ?? [])
      .map((j) => j.coupling)
      .filter((v) => Number.isFinite(v) && v > 0)
      .sort((a, b) => b - a);
    if (jValues.length > 0) {
      parts.push(`J = ${jValues.map((v) => v.toFixed(1)).join(', ')} Hz`);
    }
    const count = Math.round(s.nbAtoms);
    parts.push(`${count > 0 ? count : 1}H`);
    return `${ppm} (${parts.join(', ')})`;
  });

  return `${header}${entries.join(', ')}.`;
}

function formatSignalAtomsList(signal: NmrSignal, elements?: string[]): string {
  if (!signal.heavyAtomIndices.length) return signal.label ?? '';
  return signal.heavyAtomIndices
    .map((idx) => `${elements?.[idx] ?? 'C'}${idx + 1}`)
    .join(', ');
}

function csvEscape(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Exports NMR signals as RFC-4180 CSV sorted from high to low ppm.
 */
export function formatNmrCsv(
  signals: NmrSignal[],
  nucleus: NmrNucleus,
  elements?: string[],
): string {
  const sorted = [...signals].sort((a, b) => b.delta - a.delta);
  if (nucleus === '13C' || nucleus === '19F' || nucleus === '31P') {
    const hasJs = sorted.some((s) => (s.js ?? []).some((j) => Number.isFinite(j.coupling) && j.coupling > 0));
    const rows = [hasJs ? 'delta_ppm,multiplicity,J_Hz,atoms,label' : 'delta_ppm,multiplicity,atoms,label'];
    for (const s of sorted) {
      const mult = s.multiplicity || 's';
      if (hasJs) {
        const jStr = (s.js ?? [])
          .filter((j) => Number.isFinite(j.coupling) && j.coupling > 0)
          .map((j) => j.coupling.toFixed(1))
          .join('; ');
        rows.push([
          s.delta.toFixed(1),
          csvEscape(mult),
          csvEscape(jStr),
          csvEscape(formatSignalAtomsList(s, elements)),
          csvEscape(s.label ?? ''),
        ].join(','));
      } else {
        rows.push([
          s.delta.toFixed(1),
          csvEscape(mult),
          csvEscape(formatSignalAtomsList(s, elements)),
          csvEscape(s.label ?? ''),
        ].join(','));
      }
    }
    return rows.join('\n');
  }

  const rows = ['delta_ppm,multiplicity,J_Hz,integral_H,atoms,label'];
  for (const s of sorted) {
    const jStr = (s.js ?? [])
      .map((j) => j.coupling.toFixed(1))
      .join('; ');
    rows.push([
      s.delta.toFixed(2),
      csvEscape(`${s.multiplicity || 's'}${s.exchangeable ? '*' : ''}`),
      csvEscape(jStr),
      String(Math.round(s.nbAtoms)),
      csvEscape(formatSignalAtomsList(s, elements)),
      csvEscape(s.label ?? ''),
    ].join(','));
  }
  return rows.join('\n');
}

function latexEscape(text: string): string {
  return text
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/([&%$#_{}])/g, '\\$1')
    .replace(/₂/g, '$_2$')
    .replace(/₃/g, '$_3$')
    .replace(/≡/g, '$\\equiv$');
}

/**
 * Exports NMR signals as a clean booktabs LaTeX table sorted high-to-low ppm.
 */
export function formatNmrLatexTable(
  signals: NmrSignal[],
  nucleus: NmrNucleus,
  frequencyMHz: number,
  title?: string,
  elements?: string[],
): string {
  const sorted = [...signals].sort((a, b) => b.delta - a.delta);
  const nucLabel = nucleus === '1H'
    ? '$^{1}$H'
    : nucleus === '19F'
      ? '$^{19}$F'
      : nucleus === '31P'
        ? '$^{31}$P\\{$^{1}$H\\}'
        : '$^{13}$C';
  const totalUnit = nucleus === '1H' ? 'H' : nucleus === '19F' ? 'F' : nucleus === '31P' ? 'P' : 'C';
  const total = sorted.reduce((sum, s) => sum + Math.round(s.nbAtoms), 0);
  const captionTitle = title ? ` for ${latexEscape(title)}` : '';

  if (nucleus === '13C' || nucleus === '19F' || nucleus === '31P') {
    const body = sorted.map((s) => {
      const atoms = latexEscape(formatSignalAtomsList(s, elements) || '---');
      const label = s.label ? ` (${latexEscape(s.label)})` : '';
      const validJs = (s.js ?? []).filter((j) => Number.isFinite(j.coupling) && j.coupling > 0);
      const multCell = validJs.length > 0
        ? `${latexEscape(s.multiplicity || 'd')} ($J = ${validJs.map((j) => j.coupling.toFixed(1)).join(', ')}$ Hz)`
        : latexEscape(s.multiplicity || 's');
      return `    ${s.delta.toFixed(1)} & ${multCell} & ${atoms}${label} \\\\`;
    });
    return [
      '\\begin{table}[htbp]',
      '  \\centering',
      `  \\caption{${nucLabel} NMR (${Math.round(frequencyMHz)} MHz)${captionTitle}.}`,
      '  \\begin{tabular}{rcl}',
      '    \\toprule',
      '    $\\delta$ (ppm) & Mult. & Atoms \\\\',
      '    \\midrule',
      ...body,
      '    \\midrule',
      `    \\textbf{Total} & & ${total}${totalUnit} \\\\`,
      '    \\bottomrule',
      '  \\end{tabular}',
      '\\end{table}',
    ].join('\n');
  }

  const body = sorted.map((s) => {
    const mult = latexEscape(`${s.multiplicity || 's'}${s.exchangeable ? '*' : ''}`);
    const jStr = s.js && s.js.length > 0
      ? s.js.map((j) => j.coupling.toFixed(1)).join(', ')
      : '---';
    const intStr = `${Math.round(s.nbAtoms)}H`;
    const atoms = latexEscape(formatSignalAtomsList(s, elements) || '---');
    const label = s.label ? ` (${latexEscape(s.label)})` : '';
    return `    ${s.delta.toFixed(2)} & ${mult} & ${jStr} & ${intStr} & ${atoms}${label} \\\\`;
  });

  return [
    '\\begin{table}[htbp]',
    '  \\centering',
    `  \\caption{${nucLabel} NMR (${Math.round(frequencyMHz)} MHz)${captionTitle}.}`,
    '  \\begin{tabular}{rccrl}',
    '    \\toprule',
    '    $\\delta$ (ppm) & Mult. & $J$ (Hz) & Int. & Atoms \\\\',
    '    \\midrule',
    ...body,
    '    \\midrule',
    `    \\textbf{Total} & & & ${total}H & \\\\`,
    '    \\bottomrule',
    '  \\end{tabular}',
    '\\end{table}',
  ].join('\n');
}
