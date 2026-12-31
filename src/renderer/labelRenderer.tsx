import type { ReactNode } from 'react';

const subscriptDigits: Record<string, string> = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉' };

export function withChemicalSubscripts(text: string) {
  return text.replace(/(?<=[A-Za-z)\]])(\d+)/g, (digits) => [...digits].map((digit) => subscriptDigits[digit] ?? digit).join(''));
}

export function formulaWithSubscripts(formula: string) {
  return formula.replace(/([A-Z][a-z]?)(\d+)/g, (_, element: string, count: string) => `${element}${[...count].map((digit) => subscriptDigits[digit] ?? digit).join('')}`);
}

export function renderColoredChemicalLabel(raw: string, useCpk: boolean, defaultFill: string): ReactNode {
  const formatted = withChemicalSubscripts(raw);
  if (!useCpk) return formatted;
  const cpkMap: Record<string, string> = {
    O: '#d94f4f', N: '#4167d8', S: '#c6a63e', Cl: '#2d9b63', F: '#4fb85e',
    P: '#c58a38', Br: '#9e4c32', I: '#7653a8', B: '#d97878', Si: '#b58d67',
  };
  const tokenRegex = /(Boc|tBu|iPr|Me|Et|Ph|Ac|Cl|Br|Si|[A-Z][a-z]?)([₀-₉]*)/g;
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;
  while ((match = tokenRegex.exec(formatted)) !== null) {
    if (match[0].length === 0) { tokenRegex.lastIndex += 1; continue; }
    if (match.index > lastIndex) {
      nodes.push(<tspan key={keyIdx++} fill={defaultFill}>{formatted.slice(lastIndex, match.index)}</tspan>);
    }
    const sym = match[1];
    const sub = match[2] ?? '';
    const fill = cpkMap[sym] ?? defaultFill;
    nodes.push(<tspan key={keyIdx++} fill={fill}>{sym}{sub}</tspan>);
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < formatted.length) {
    nodes.push(<tspan key={keyIdx++} fill={defaultFill}>{formatted.slice(lastIndex)}</tspan>);
  }
  return nodes.length ? nodes : formatted;
}
