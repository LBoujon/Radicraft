import type { NmrDrawing, NmrNucleus, NmrSignal } from './nmrPredictor.ts';
import type { SimulatedSpectrum } from './nmrSimulator.ts';
import {
  NMR_FONT_STACKS,
  computeNiceTicks,
  computeSignalAssignments,
  escapeXml,
  fmtTick,
  formatPeakLabelMap,
  getActiveInsets,
  getFigureLayout,
  isDarkHex,
  layoutHorizontalPeakLabels,
  resolveSingleInsetBox,
  resolveStructureBox,
  spreadLabelsSymmetrically,
  type BoxRect,
  type HorizontalPeakLabelInput,
  type NmrFigureConfig,
  type NmrOverlaySpectrum,
  type NmrStackPanel,
} from './nmrFigureLayout.ts';
import { renderMiniStructureSvg } from './nmrFigureStructure.ts';

export * from './nmrFigureLayout.ts';
export * from './nmrFigureStructure.ts';

export interface BuildPublicationSvgInput {
  lang?: 'es' | 'en';
  config: NmrFigureConfig;
  nucleus: NmrNucleus;
  frequency: number;
  solventLabel: string;
  residualPpm: number;
  sourceLabel: string;
  signals: NmrSignal[];
  spectrum: SimulatedSpectrum;
  drawing: NmrDrawing;
  viewMin: number;
  viewMax: number;
  insetRange: { min: number; max: number } | null;
  acsText: string;
  stackPanels?: NmrStackPanel[];
  overlaySpectrum?: NmrOverlaySpectrum | null;
}

/**
 * Generates a crisp publication-grade SVG NMR figure faithfully matching
 * ACS (JACS/JOC B/W), MestReNova, Bruker TopSpin, Nature/RSC, Editorial,
 * and Slide Dark conventions, with strict XML 1.1 compliance.
 */
export function buildNmrPublicationSvg(input: BuildPublicationSvgInput): string {
  const {
    lang = 'es',
    config,
    nucleus,
    frequency,
    solventLabel,
    residualPpm,
    sourceLabel,
    signals,
    spectrum,
    drawing,
    viewMin,
    viewMax,
    insetRange,
    acsText,
    stackPanels,
    overlaySpectrum,
  } = input;

  const isStack = Boolean(stackPanels && stackPanels.length >= 2 && nucleus === '13C');
  const stackCount = isStack ? stackPanels!.length : 1;

  const dark = isDarkHex(config.backgroundColor);
  const bwOnly = config.preset === 'acs' && config.curveColor.toLowerCase() === '#000000';
  const classicTicks = config.preset === 'acs' || config.preset === 'mnova' || config.preset === 'topspin';
  const gridHex = dark ? '#94a3b8' : '#64748b';
  const gridOp = dark ? '0.18' : '0.22';
  const frameHex = dark ? '#cbd5e1' : (config.preset === 'acs' ? '#000000' : '#334155');
  const frameOp = config.preset === 'acs' ? '0.95' : '0.45';
  const axisColor = dark ? '#cbd5e1' : config.textColor;
  const fontStack = NMR_FONT_STACKS[config.font];

  const layout = getFigureLayout(config, acsText, stackCount);
  const { W, H, padL, padR, padT, plotW, plotH, acsLines } = layout;

  const viewSpan = Math.max(0.05, viewMax - viewMin);
  const xOfPpm = (ppm: number) => padL + ((viewMax - ppm) / viewSpan) * plotW;

  const deptMode = nucleus === '13C' ? (spectrum.c13DeptMode ?? 'off') : 'off';
  const isDept135 = !isStack && deptMode === 'dept135';
  const isIntVisible = !isStack && nucleus === '1H' && config.showIntegrals;
  const verticalLabels = config.peakLabelStyle === 'vertical';
  const assignColor = bwOnly ? config.textColor : (dark ? '#fb7185' : '#4f46e5');
  const assignments = config.showAssignments
    ? computeSignalAssignments(signals, isStack ? 'off' : deptMode, spectrum.deptSigns)
    : null;
  const topReserve = verticalLabels
    ? (isIntVisible ? 0.30 : 0.22)
    : (isIntVisible ? 0.26 : 0.16);
  const deptBaseY = padT + plotH * 0.50;
  const deptAmp = plotH * (verticalLabels ? 0.30 : 0.34);
  const yOf = (y: number) => (isDept135
    ? deptBaseY - y * deptAmp
    : padT + plotH * (1 - y * (1 - topReserve)));

  // Normalize visible points when zoomed
  const pad = viewSpan * 0.04;
  const rawVis = spectrum.points.filter((p) => p.x >= viewMin - pad && p.x <= viewMax + pad);
  const isZoomed = viewMin > spectrum.minPpm + 0.05 || viewMax < spectrum.maxPpm - 0.05;
  const localMax = isZoomed ? Math.max(0.02, ...rawVis.map((p) => Math.abs(p.y))) : 1;
  const visPts = rawVis.map((p) => ({ x: p.x, y: p.y / localMax }));
  const curvePath = visPts.length >= 2
    ? visPts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOfPpm(p.x).toFixed(2)},${yOf(p.y).toFixed(2)}`).join(' ')
    : '';
  const deptBaselineEl = isDept135
    ? `<line x1="${padL}" y1="${deptBaseY.toFixed(1)}" x2="${padL + plotW}" y2="${deptBaseY.toFixed(1)}" stroke="${axisColor}" stroke-opacity="0.28" stroke-width="0.75"/>`
    : '';

  const ticks = computeNiceTicks(viewMin, viewMax, nucleus);

  // Subtle dashed grid lines
  const gridEls = config.showGrid
    ? ticks.major.map((t) => {
        const x = xOfPpm(t).toFixed(1);
        return `<line x1="${x}" y1="${padT}" x2="${x}" y2="${padT + plotH}" stroke="${gridHex}" stroke-opacity="${gridOp}" stroke-width="0.65" stroke-dasharray="2.5 3"/>`;
      }).join('')
      + [0.25, 0.5, 0.75].map((f) => {
        const y = (padT + plotH * (1 - f * (1 - topReserve))).toFixed(1);
        return `<line x1="${padL}" y1="${y}" x2="${padL + plotW}" y2="${y}" stroke="${gridHex}" stroke-opacity="${gridOp}" stroke-width="0.6" stroke-dasharray="2.5 3"/>`;
      }).join('')
    : '';

  // Frame / axes
  const frameEl = config.showFrame
    ? `<rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="none" stroke="${frameHex}" stroke-opacity="${frameOp}" stroke-width="${config.preset === 'acs' ? '0.95' : '0.9'}"/>`
      + `<line x1="${padL}" y1="${padT + plotH}" x2="${padL + plotW}" y2="${padT + plotH}" stroke="${axisColor}" stroke-width="1.05"/>`
    : `<line x1="${padL}" y1="${padT + plotH}" x2="${padL + plotW}" y2="${padT + plotH}" stroke="${axisColor}" stroke-width="1.05"/>`;

  // Clean header: no duplicate nucleus/frequency/solvent on right; optional source tag off by default
  const headerEl = config.showHeader ? (() => {
    const titleStr = config.title.trim() || 'Radicraft';
    const subStr = config.subtitle.trim()
      || (deptMode === 'dept135'
        ? `DEPT-135 (${frequency} MHz, ${solventLabel})`
        : deptMode === 'dept90'
          ? `DEPT-90 (${frequency} MHz, ${solventLabel})`
          : `${nucleus === '1H' ? '¹H' : nucleus === '19F' ? '¹⁹F' : nucleus === '31P' ? '³¹P{¹H}' : '¹³C'} NMR (${frequency} MHz, ${solventLabel})`);
    const sourceRight = config.showSourceTag && sourceLabel
      ? `<text x="${W - padR}" y="22" text-anchor="end" font-size="8.8" fill="${config.mutedColor}">${escapeXml(sourceLabel)}</text>`
      : '';
    const deptLegend = !config.showDeptLegend
      ? ''
      : deptMode === 'dept135'
        ? `<text x="${W - padR}" y="36" text-anchor="end" font-size="8.6" font-weight="600" fill="${config.mutedColor}">CH, CH₃ ↑ · CH₂ ↓</text>`
        : deptMode === 'dept90'
          ? `<text x="${W - padR}" y="36" text-anchor="end" font-size="8.6" font-weight="600" fill="${config.mutedColor}">${lang === 'en' ? 'CH only' : 'Solo CH'}</text>`
          : '';
    return `<text x="${padL}" y="21" font-size="13.5" font-weight="700" fill="${config.textColor}">${escapeXml(titleStr)}</text>`
      + `<text x="${padL}" y="36" font-size="10" fill="${config.mutedColor}">${escapeXml(subStr)}</text>`
      + sourceRight
      + deptLegend;
  })() : '';

  // Residual solvent marker (always 2 decimals, e.g., CDCl₃ 77.16)
  const showSolvent = config.showSolvent && residualPpm > 0 && residualPpm >= viewMin && residualPpm <= viewMax;
  const solventEl = showSolvent ? (() => {
    const sx = xOfPpm(residualPpm).toFixed(1);
    const lbl = `${solventLabel} ${residualPpm.toFixed(2)}`;
    return `<line x1="${sx}" y1="${padT + 12}" x2="${sx}" y2="${padT + plotH}" stroke="${config.mutedColor}" stroke-width="0.8" stroke-dasharray="3 3" stroke-opacity="0.45"/>`
      + `<text x="${sx}" y="${padT + 9}" text-anchor="middle" font-size="7.8" font-weight="600" fill="${config.mutedColor}" fill-opacity="0.8">${escapeXml(lbl)}</text>`;
  })() : '';

  // Integral curve + grouped regional brackets OR individual labels with leader lines
  let intCurveEl = '';
  let intLabelsEl = '';
  if (isIntVisible && spectrum.integralCurve.length >= 2) {
    const intPts = spectrum.integralCurve.filter((p) => p.x >= viewMin - pad && p.x <= viewMax + pad);
    if (intPts.length >= 2) {
      const base = padT + plotH * (verticalLabels ? 0.28 : 0.22);
      const height = plotH * 0.14;
      const intPath = intPts
        .map((p, i) => `${i === 0 ? 'M' : 'L'}${xOfPpm(p.x).toFixed(2)},${(base - p.y * height).toFixed(2)}`)
        .join(' ');
      intCurveEl = `<path d="${intPath}" fill="none" stroke="${config.integralColor}" stroke-width="${Math.max(0.85, config.lineWidth * 0.85).toFixed(2)}" stroke-opacity="0.9"/>`;
    }

    const ordered = signals
      .filter((s) => s.delta >= viewMin && s.delta <= viewMax)
      .sort((a, b) => b.delta - a.delta);

    const axisY = padT + plotH;
    const bracketY = axisY + 28;
    const labelY = axisY + 46;

    if (config.integralStyle === 'grouped' && ordered.length > 0) {
      const mergeGap = Math.max(0.28, viewSpan * 0.032);
      const groups: NmrSignal[][] = [[ordered[0]]];
      for (let i = 1; i < ordered.length; i += 1) {
        const prev = groups[groups.length - 1];
        const prevMin = prev[prev.length - 1].delta;
        if (prevMin - ordered[i].delta <= mergeGap) {
          prev.push(ordered[i]);
        } else {
          groups.push([ordered[i]]);
        }
      }
      const centers = groups.map((g) => (xOfPpm(g[0].delta) + xOfPpm(g[g.length - 1].delta)) / 2);
      const drawXs = spreadLabelsSymmetrically(centers, 28, padL + 12, padL + plotW - 12);

      intLabelsEl = groups.map((g, idx) => {
        const total = g.reduce((sum, s) => sum + s.nbAtoms, 0);
        const rawL = xOfPpm(g[0].delta);
        const rawR = xOfPpm(g[g.length - 1].delta);
        const midX = centers[idx];
        const drawX = drawXs[idx];
        const halfMin = 6.5;
        const bxL = Math.max(padL, rawR - rawL < halfMin * 2 ? midX - halfMin : rawL - 3);
        const bxR = Math.min(padL + plotW, rawR - rawL < halfMin * 2 ? midX + halfMin : rawR + 3);
        const txt = classicTicks ? total.toFixed(2) : `${Math.round(total)}H`;
        const leader = Math.abs(drawX - midX) > 2.0
          ? `<path d="M${midX.toFixed(1)},${bracketY.toFixed(1)} L${midX.toFixed(1)},${(bracketY + 4).toFixed(1)} L${drawX.toFixed(1)},${(labelY - 10).toFixed(1)}" fill="none" stroke="${config.integralColor}" stroke-width="0.65" stroke-opacity="0.78"/>`
          : `<line x1="${midX.toFixed(1)}" y1="${bracketY.toFixed(1)}" x2="${midX.toFixed(1)}" y2="${(labelY - 9.5).toFixed(1)}" stroke="${config.integralColor}" stroke-width="0.65" stroke-opacity="0.78"/>`;
        return `<path d="M${bxL.toFixed(1)},${(bracketY - 3).toFixed(1)} L${bxL.toFixed(1)},${bracketY.toFixed(1)} L${bxR.toFixed(1)},${bracketY.toFixed(1)} L${bxR.toFixed(1)},${(bracketY - 3).toFixed(1)}" fill="none" stroke="${config.integralColor}" stroke-width="0.8" stroke-opacity="0.85"/>`
          + leader
          + `<text x="${drawX.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" font-size="${classicTicks ? '8.0' : '8.5'}" font-weight="700" fill="${config.integralColor}">${txt}</text>`;
      }).join('');
    } else if (ordered.length > 0) {
      const anchors = ordered.map((s) => xOfPpm(s.delta));
      const drawXs = spreadLabelsSymmetrically(anchors, 25, padL + 12, padL + plotW - 12);
      intLabelsEl = ordered.map((s, idx) => {
        const px = anchors[idx];
        const drawX = drawXs[idx];
        const txt = classicTicks ? s.nbAtoms.toFixed(2) : `${Math.round(s.nbAtoms)}H`;
        const tickTop = bracketY - 3.5;
        const leader = Math.abs(drawX - px) > 1.5
          ? `<path d="M${px.toFixed(1)},${tickTop.toFixed(1)} L${px.toFixed(1)},${(bracketY + 2).toFixed(1)} L${drawX.toFixed(1)},${(labelY - 10).toFixed(1)}" fill="none" stroke="${config.integralColor}" stroke-width="0.65" stroke-opacity="0.78"/>`
          : `<line x1="${px.toFixed(1)}" y1="${tickTop.toFixed(1)}" x2="${px.toFixed(1)}" y2="${(labelY - 9.5).toFixed(1)}" stroke="${config.integralColor}" stroke-width="0.65" stroke-opacity="0.78"/>`;
        return leader
          + `<line x1="${(drawX - 8).toFixed(1)}" y1="${(labelY - 9).toFixed(1)}" x2="${(drawX + 8).toFixed(1)}" y2="${(labelY - 9).toFixed(1)}" stroke="${config.integralColor}" stroke-width="0.65" stroke-opacity="0.65"/>`
          + `<text x="${drawX.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" font-size="${classicTicks ? '7.8' : '8.4'}" font-weight="700" fill="${config.integralColor}">${txt}</text>`;
      }).join('');
    }
  }

  // Optional stacked plot tracks for ¹³C{¹H} + DEPT-135 (+ DEPT-90)
  let stackBodyEl = '';
  const stackClipDefs: string[] = [];
  if (isStack) {
    const gapH = 10;
    const trackH = (plotH - gapH * (stackCount - 1)) / stackCount;
    stackBodyEl = stackPanels!.map((panel, pIdx) => {
      const ty0 = padT + pIdx * (trackH + gapH);
      const isP135 = panel.deptMode === 'dept135';
      const pBaseY = isP135 ? ty0 + trackH * 0.52 : ty0 + trackH - 4;
      const pAmp = isP135 ? trackH * 0.40 : trackH * 0.78;
      const pPts = panel.spectrum.points.filter((p) => p.x >= viewMin - pad && p.x <= viewMax + pad);
      const pMax = isZoomed ? Math.max(0.02, ...pPts.map((p) => Math.abs(p.y))) : 1;
      const pPath = pPts.length >= 2
        ? pPts.map((p, k) => `${k === 0 ? 'M' : 'L'}${xOfPpm(p.x).toFixed(2)},${(pBaseY - (p.y / pMax) * pAmp).toFixed(2)}`).join(' ')
        : '';
      const clipId = `nmr-stack-clip-${pIdx}`;
      stackClipDefs.push(`<clipPath id="${clipId}"><rect x="${padL}" y="${ty0.toFixed(1)}" width="${plotW}" height="${trackH.toFixed(1)}"/></clipPath>`);
      const divider = pIdx > 0
        ? `<line x1="${padL}" y1="${(ty0 - gapH / 2).toFixed(1)}" x2="${padL + plotW}" y2="${(ty0 - gapH / 2).toFixed(1)}" stroke="${gridHex}" stroke-opacity="0.22" stroke-width="0.7" stroke-dasharray="3 3"/>`
        : '';
      const baseLine = `<line x1="${padL}" y1="${pBaseY.toFixed(1)}" x2="${padL + plotW}" y2="${pBaseY.toFixed(1)}" stroke="${axisColor}" stroke-opacity="${isP135 ? '0.32' : '0.22'}" stroke-width="0.7"/>`;
      const trackBadge = `<text x="${padL + 8}" y="${(ty0 + 13).toFixed(1)}" font-size="8.8" font-weight="700" fill="${config.mutedColor}">${escapeXml(panel.label)}</text>`;
      return divider
        + baseLine
        + `<g clip-path="url(#${clipId})">${pPath ? `<path d="${pPath}" fill="none" stroke="${config.curveColor}" stroke-width="${Math.max(0.85, config.lineWidth * 0.94).toFixed(2)}" stroke-linejoin="round"/>` : ''}</g>`
        + trackBadge;
    }).join('');
  }

  // Experimental JCAMP-DX overlay curve (clipped inside plot area)
  let overlayEl = '';
  let overlayLegendEl = '';
  if (!isStack && overlaySpectrum && overlaySpectrum.points.length >= 2) {
    const oPts = overlaySpectrum.points.filter((p) => p.x >= viewMin - pad && p.x <= viewMax + pad);
    if (oPts.length >= 2) {
      const oMax = isZoomed ? Math.max(0.02, ...oPts.map((p) => Math.abs(p.y))) : Math.max(0.02, ...overlaySpectrum.points.map((p) => Math.abs(p.y)));
      const oColor = overlaySpectrum.color || (dark ? '#38bdf8' : '#0284c7');
      const oOffset = Math.max(0, Math.min(0.55, overlaySpectrum.offset ?? 0));
      const oPath = oPts.map((p, k) => {
        const yNorm = p.y / oMax;
        const py = isDept135
          ? deptBaseY - yNorm * deptAmp - oOffset * (plotH * 0.45)
          : padT + plotH * (1 - (yNorm * (1 - topReserve) * 0.92 + oOffset * 0.72));
        return `${k === 0 ? 'M' : 'L'}${xOfPpm(p.x).toFixed(2)},${py.toFixed(2)}`;
      }).join(' ');
      overlayEl = `<path d="${oPath}" fill="none" stroke="${oColor}" stroke-opacity="0.78" stroke-width="${Math.max(0.85, config.lineWidth * 0.9).toFixed(2)}" stroke-linejoin="round"/>`;
      const lgX = padL + 10;
      const lgY = padT + 14;
      overlayLegendEl = `<g>`
        + `<line x1="${lgX}" y1="${lgY - 3}" x2="${lgX + 14}" y2="${lgY - 3}" stroke="${config.curveColor}" stroke-width="1.4"/>`
        + `<text x="${lgX + 18}" y="${lgY}" font-size="8.0" font-weight="600" fill="${config.mutedColor}">Pred.</text>`
        + `<line x1="${lgX + 46}" y1="${lgY - 3}" x2="${lgX + 60}" y2="${lgY - 3}" stroke="${oColor}" stroke-opacity="0.85" stroke-width="1.4"/>`
        + `<text x="${lgX + 64}" y="${lgY}" font-size="8.0" font-weight="600" fill="${oColor}">${escapeXml(`Exp: ${overlaySpectrum.label.slice(0, 28)}`)}</text>`
        + `</g>`;
    }
  }

  // Peak picking labels: vertical rotated with leader ticks OR clean horizontal (DEPT-aware + 2-decimal disambiguation + optional assignment letters)
  let peakLabelsEl = '';
  if (!isStack && config.showPeakLabels) {
    const ordered = signals
      .filter((s) => s.delta >= viewMin && s.delta <= viewMax)
      .filter((s) => (deptMode === 'off' ? true : (spectrum.deptSigns?.[s.id] ?? 0) !== 0))
      .sort((a, b) => b.delta - a.delta);
    const labelMap = formatPeakLabelMap(ordered, nucleus);
    const lblColor = config.peakLabelColor || config.textColor;
    const peakWindow = nucleus === '1H' ? Math.max(0.08, viewSpan * 0.012) : Math.max(0.25, viewSpan * 0.003);
    if (verticalLabels) {
      const posOrdered = ordered.filter((s) => !(isDept135 && (spectrum.deptSigns?.[s.id] ?? 1) < 0));
      const negOrdered = ordered.filter((s) => isDept135 && (spectrum.deptSigns?.[s.id] ?? 1) < 0);
      const posXs = spreadLabelsSymmetrically(posOrdered.map((s) => xOfPpm(s.delta)), 11, padL + 6, padL + plotW - 4);
      const negXs = spreadLabelsSymmetrically(negOrdered.map((s) => xOfPpm(s.delta)), 11, padL + 6, padL + plotW - 4);
      const posEls = posOrdered.map((s, idx) => {
        const px = xOfPpm(s.delta);
        const drawX = posXs[idx];
        const peakY = visPts.reduce((m, p) => (
          Math.abs(p.x - s.delta) <= peakWindow && p.y > m ? p.y : m
        ), 0);
        const topY = yOf(peakY);
        const tickBottom = Math.min(isDept135 ? deptBaseY - 6 : padT + plotH - 18, topY - 4);
        const tickTop = Math.max(padT + 34, tickBottom - 13);
        const textY = tickTop - 3;
        const letter = assignments?.bySignalId.get(s.id);
        const leader = Math.abs(drawX - px) > 1.2
          ? `<path d="M${px.toFixed(1)},${tickBottom.toFixed(1)} L${px.toFixed(1)},${(tickBottom - 5).toFixed(1)} L${drawX.toFixed(1)},${tickTop.toFixed(1)}" fill="none" stroke="${lblColor}" stroke-width="0.6" stroke-opacity="0.78"/>`
          : `<line x1="${px.toFixed(1)}" y1="${tickBottom.toFixed(1)}" x2="${px.toFixed(1)}" y2="${tickTop.toFixed(1)}" stroke="${lblColor}" stroke-width="0.6" stroke-opacity="0.78"/>`;
        const lblText = labelMap.get(s.id) ?? s.delta.toFixed(1);
        const assignTag = letter
          ? `<text x="${(drawX + 0.4).toFixed(1)}" y="${(textY - lblText.length * 4.9 - 5).toFixed(1)}" text-anchor="middle" font-size="7.8" font-weight="700" font-style="italic" fill="${assignColor}">${escapeXml(letter)}</text>`
          : '';
        return leader
          + `<text x="${(drawX + 2.8).toFixed(1)}" y="${textY.toFixed(1)}" font-size="8.4" font-weight="600" fill="${lblColor}" transform="rotate(-90 ${(drawX + 2.8).toFixed(1)} ${textY.toFixed(1)})">${lblText}</text>`
          + assignTag;
      });
      const negEls = negOrdered.map((s, idx) => {
        const px = xOfPpm(s.delta);
        const drawX = negXs[idx];
        const peakNeg = visPts.reduce((m, p) => (
          Math.abs(p.x - s.delta) <= peakWindow && p.y < m ? p.y : m
        ), 0);
        const tipY = yOf(peakNeg);
        const tickTop = Math.max(deptBaseY + 6, tipY + 4);
        const tickBot = Math.min(padT + plotH - 36, tickTop + 12);
        const textY = tickBot + 3;
        const letter = assignments?.bySignalId.get(s.id);
        const leader = Math.abs(drawX - px) > 1.2
          ? `<path d="M${px.toFixed(1)},${tickTop.toFixed(1)} L${px.toFixed(1)},${(tickTop + 5).toFixed(1)} L${drawX.toFixed(1)},${tickBot.toFixed(1)}" fill="none" stroke="${lblColor}" stroke-width="0.6" stroke-opacity="0.78"/>`
          : `<line x1="${px.toFixed(1)}" y1="${tickTop.toFixed(1)}" x2="${px.toFixed(1)}" y2="${tickBot.toFixed(1)}" stroke="${lblColor}" stroke-width="0.6" stroke-opacity="0.78"/>`;
        const lblText = labelMap.get(s.id) ?? s.delta.toFixed(1);
        const assignTag = letter
          ? `<text x="${(drawX + 0.4).toFixed(1)}" y="${(textY + lblText.length * 4.9 + 9).toFixed(1)}" text-anchor="middle" font-size="7.8" font-weight="700" font-style="italic" fill="${assignColor}">${escapeXml(letter)}</text>`
          : '';
        return leader
          + `<text x="${(drawX + 2.8).toFixed(1)}" y="${textY.toFixed(1)}" text-anchor="end" font-size="8.4" font-weight="600" fill="${lblColor}" transform="rotate(-90 ${(drawX + 2.8).toFixed(1)} ${textY.toFixed(1)})">${lblText}</text>`
          + assignTag;
      });
      peakLabelsEl = [...posEls, ...negEls].join('');
    } else {
      const hFont = 9.0;
      const posInputs: HorizontalPeakLabelInput[] = [];
      const negInputs: HorizontalPeakLabelInput[] = [];
      for (const s of ordered) {
        const anchorX = xOfPpm(s.delta);
        const isNeg = isDept135 && (spectrum.deptSigns?.[s.id] ?? 1) < 0;
        const baseTxt = labelMap.get(s.id) ?? s.delta.toFixed(nucleus === '1H' ? 2 : 1);
        const letter = assignments?.bySignalId.get(s.id);
        const displayTxt = letter ? `${letter} ${baseTxt}` : baseTxt;
        if (isNeg) {
          const peakNeg = visPts.reduce((m, p) => (
            Math.abs(p.x - s.delta) <= peakWindow && p.y < m ? p.y : m
          ), 0);
          negInputs.push({
            id: s.id,
            anchorX,
            tipY: yOf(peakNeg),
            text: displayTxt,
          });
        } else {
          const peakY = visPts.reduce((m, p) => (
            Math.abs(p.x - s.delta) <= peakWindow && p.y > m ? p.y : m
          ), 0);
          posInputs.push({
            id: s.id,
            anchorX,
            tipY: yOf(peakY),
            text: displayTxt,
          });
        }
      }
      const posPlaced = layoutHorizontalPeakLabels({
        items: posInputs,
        direction: 'up',
        fontSize: hFont,
        leftBound: padL + 4,
        rightBound: padL + plotW - 4,
        minY: padT + 11,
        maxY: isDept135 ? deptBaseY - 7 : padT + plotH - 14,
      });
      const negPlaced = layoutHorizontalPeakLabels({
        items: negInputs,
        direction: 'down',
        fontSize: hFont,
        leftBound: padL + 4,
        rightBound: padL + plotW - 4,
        minY: deptBaseY + 13,
        maxY: padT + plotH - 6,
      });
      const fmtTextContent = (id: string, raw: string) => {
        const letter = assignments?.bySignalId.get(id);
        if (!letter) return escapeXml(raw);
        const rest = raw.slice(letter.length + 1);
        return `<tspan font-style="italic" font-weight="700" fill="${assignColor}">${escapeXml(letter)}</tspan> ${escapeXml(rest)}`;
      };
      const renderPos = posPlaced.map((pl) => {
        const leader = pl.needsLeader
          ? `<path d="M${pl.anchorX.toFixed(1)},${Math.max(pl.y + 2.5, pl.tipY - 3).toFixed(1)} L${pl.x.toFixed(1)},${(pl.y + 2.2).toFixed(1)}" fill="none" stroke="${lblColor}" stroke-width="0.58" stroke-opacity="0.62"/>`
          : '';
        return leader
          + `<text x="${pl.x.toFixed(1)}" y="${pl.y.toFixed(1)}" text-anchor="middle" font-size="${hFont.toFixed(1)}" font-weight="600" fill="${lblColor}">${fmtTextContent(pl.id, pl.text)}</text>`;
      });
      const renderNeg = negPlaced.map((pl) => {
        const textTop = pl.y - hFont * 0.82;
        const leader = pl.needsLeader
          ? `<path d="M${pl.anchorX.toFixed(1)},${Math.min(textTop - 1.5, pl.tipY + 3).toFixed(1)} L${pl.x.toFixed(1)},${(textTop - 1.2).toFixed(1)}" fill="none" stroke="${lblColor}" stroke-width="0.58" stroke-opacity="0.62"/>`
          : '';
        return leader
          + `<text x="${pl.x.toFixed(1)}" y="${pl.y.toFixed(1)}" text-anchor="middle" font-size="${hFont.toFixed(1)}" font-weight="600" fill="${lblColor}">${fmtTextContent(pl.id, pl.text)}</text>`;
      });
      peakLabelsEl = [...renderPos, ...renderNeg].join('');
    }
  }

  // Draggable zoomed expansion insets (supports multiple simultaneously!)
  const activeInsets = getActiveInsets(config, insetRange, isZoomed);
  const insetRects: BoxRect[] = [];
  const insetClipDefs: string[] = [];
  const insetEl = activeInsets.map((inset, idx) => {
    const iMin = Math.min(inset.min, inset.max);
    const iMax = Math.max(inset.min, inset.max);
    const iSpan = Math.max(0.05, iMax - iMin);
    const iPts = spectrum.points.filter((p) => p.x >= iMin && p.x <= iMax);
    if (iPts.length < 2) return '';
    const box = resolveSingleInsetBox(inset, layout, idx);
    insetRects.push(box);
    const iMaxY = Math.max(0.02, ...iPts.map((p) => Math.abs(p.y)));
    const il = box.x + 12;
    const ir = box.x + box.w - 12;
    const it = box.y + 20;
    const ib = box.y + box.h - 21;
    const iw = ir - il;
    const ih = ib - it;
    const iMidY = it + ih / 2;
    const iBaseY = isDept135 ? iMidY : ib;
    const clipId = `nmr-inset-clip-${idx}`;
    insetClipDefs.push(`<clipPath id="${clipId}"><rect x="${il}" y="${it}" width="${iw}" height="${ih}"/></clipPath>`);
    const mx = (ppm: number) => il + ((iMax - ppm) / iSpan) * iw;
    const my = (y: number) => (isDept135
      ? iMidY - (y / iMaxY) * (ih * 0.44)
      : ib - (y / iMaxY) * ih * 0.92);
    const iPath = iPts.map((p, k) => `${k === 0 ? 'M' : 'L'}${mx(p.x).toFixed(2)},${my(p.y).toFixed(2)}`).join(' ');
    const iTicks = computeNiceTicks(iMin, iMax, nucleus).major.filter((_, k, arr) => arr.length <= 5 || k % 2 === 0);
    const sx1 = Math.max(padL, Math.min(padL + plotW, xOfPpm(iMax)));
    const sx2 = Math.max(padL, Math.min(padL + plotW, xOfPpm(iMin)));
    const bandHex = dark ? '#93c5fd' : config.curveColor;
    const connX1 = box.x + box.w * 0.25;
    const connX2 = box.x + box.w * 0.75;
    const connY = box.y + box.h;
    const bandTop = padT + plotH - 22;
    return `<rect x="${sx1.toFixed(1)}" y="${bandTop.toFixed(1)}" width="${Math.max(4, sx2 - sx1).toFixed(1)}" height="22" fill="${bandHex}" fill-opacity="0.08" stroke="${config.mutedColor}" stroke-width="0.7" stroke-dasharray="2 2"/>`
      + (connY < bandTop - 10
        ? `<line x1="${sx1.toFixed(1)}" y1="${bandTop.toFixed(1)}" x2="${connX1.toFixed(1)}" y2="${connY.toFixed(1)}" stroke="${config.mutedColor}" stroke-opacity="0.28" stroke-width="0.65" stroke-dasharray="3 3"/>`
          + `<line x1="${sx2.toFixed(1)}" y1="${bandTop.toFixed(1)}" x2="${connX2.toFixed(1)}" y2="${connY.toFixed(1)}" stroke="${config.mutedColor}" stroke-opacity="0.28" stroke-width="0.65" stroke-dasharray="3 3"/>`
        : '')
      + `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="3" fill="${config.backgroundColor}" fill-opacity="0.96" stroke="${frameHex}" stroke-opacity="${dark ? '0.45' : '0.6'}" stroke-width="0.85"/>`
      + `<text x="${box.x + 10}" y="${box.y + 13}" font-size="8.2" font-weight="700" fill="${config.mutedColor}">${escapeXml(`${iMax.toFixed(nucleus === '1H' ? 2 : 1)}–${iMin.toFixed(nucleus === '1H' ? 2 : 1)} ppm`)}</text>`
      + `<line x1="${il}" y1="${iBaseY.toFixed(1)}" x2="${ir}" y2="${iBaseY.toFixed(1)}" stroke="${axisColor}" stroke-opacity="${isDept135 ? '0.45' : '1'}" stroke-width="0.8"/>`
      + `<g clip-path="url(#${clipId})"><path d="${iPath}" fill="none" stroke="${config.curveColor}" stroke-width="${Math.max(0.88, config.lineWidth * 0.92).toFixed(2)}" stroke-linejoin="round"/></g>`
      + iTicks.map((t) => (
        `<line x1="${mx(t).toFixed(1)}" y1="${ib}" x2="${mx(t).toFixed(1)}" y2="${ib + 3.5}" stroke="${axisColor}" stroke-width="0.75"/>`
        + `<text x="${mx(t).toFixed(1)}" y="${ib + 12}" text-anchor="middle" font-size="7.8" fill="${config.mutedColor}">${escapeXml(fmtTick(t, iSpan))}</text>`
      )).join('');
  }).join('');

  // Draggable 2D chemical structure box (auto-avoids peaks and all active zoom insets)
  const structEl = config.showStructure && drawing.atoms.length > 0
    ? renderMiniStructureSvg(
        drawing,
        resolveStructureBox(config, spectrum, viewMin, viewMax, layout, insetRects),
        config.textColor,
        config.backgroundColor,
        dark,
        bwOnly,
        assignments?.byAtomIndex,
        assignColor,
      )
    : '';

  // Axis ticks
  const minorTickEls = ticks.minor.map((t) => (
    `<line x1="${xOfPpm(t).toFixed(1)}" y1="${padT + plotH}" x2="${xOfPpm(t).toFixed(1)}" y2="${padT + plotH + 3.5}" stroke="${config.mutedColor}" stroke-width="0.7"/>`
  )).join('');
  const majorTickEls = ticks.major.map((t) => {
    const x = xOfPpm(t).toFixed(1);
    return `<line x1="${x}" y1="${padT + plotH}" x2="${x}" y2="${padT + plotH + 6.5}" stroke="${axisColor}" stroke-width="0.95"/>`
      + `<text x="${x}" y="${padT + plotH + 19}" text-anchor="middle" font-size="9.8" fill="${config.textColor}">${escapeXml(fmtTick(t, viewSpan))}</text>`;
  }).join('');

  const axisTitleY = padT + plotH + (isIntVisible ? 63 : 37);
  const footerLineY = padT + plotH + layout.axisH + 2;
  const footerEl = config.showAcsFooter && acsLines.length > 0
    ? `<line x1="${padL}" y1="${footerLineY}" x2="${padL + plotW}" y2="${footerLineY}" stroke="${gridHex}" stroke-opacity="0.3" stroke-width="0.8"/>`
      + acsLines.map((ln, i) => (
        `<text x="${padL}" y="${(footerLineY + 15 + i * 13).toFixed(1)}" font-size="8.4" font-family="${escapeXml(NMR_FONT_STACKS.mono)}" fill="${config.mutedColor}">${escapeXml(ln)}</text>`
      )).join('')
    : '';

  const defsEl = `<defs><clipPath id="nmr-plot-clip"><rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}"/></clipPath>${insetClipDefs.join('')}${stackClipDefs.join('')}</defs>`;

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${escapeXml(fontStack)}">`,
    defsEl,
    `<rect width="${W}" height="${H}" fill="${config.backgroundColor}"/>`,
    gridEls,
    solventEl,
    isStack
      ? stackBodyEl
      : `${deptBaselineEl}<g clip-path="url(#nmr-plot-clip)">${intCurveEl}${overlayEl}${curvePath ? `<path d="${curvePath}" fill="none" stroke="${config.curveColor}" stroke-width="${config.lineWidth.toFixed(2)}" stroke-linejoin="round"/>` : ''}</g>${overlayLegendEl}`,
    peakLabelsEl,
    isStack ? '' : insetEl,
    structEl,
    frameEl,
    minorTickEls,
    majorTickEls,
    intLabelsEl,
    headerEl,
    `<text x="${padL + plotW / 2}" y="${axisTitleY}" text-anchor="middle" font-size="10.5" font-weight="700" fill="${config.textColor}">δ (ppm)</text>`,
    footerEl,
    `</svg>`,
  ].join('\n');
}
