import type { Atom, DocumentStyle, Drawing } from '../types';
import { PX_PER_PT, getStyleMetrics } from '../appConfig';
import { CPK_COLORS } from '../chemistry/elements';
import { DEFAULT_SPHERE_RADIUS, findBondRingCentroid, getAtomDisplayInfo, getDecoratorOffset, getDoubleBondLines, getSphereColors } from '../chemistry/displayHelpers';

function hexToRgbPdf(hex: string): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return `${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)}`;
}

// Pure-TypeScript Publication-Grade Vector PDF 1.4 generator
export function generateVectorPdf(drawing: Drawing, style: DocumentStyle, cpkMode: boolean): Uint8Array {
  const atomMap = new Map(drawing.atoms.map((a) => [a.id, a]));
  const xs = [
    ...drawing.atoms.map((a) => a.x),
    ...drawing.notes.map((n) => n.x - Math.max(50, (n.radius ?? n.length ?? n.width ?? 70) * 0.85)),
    ...drawing.notes.map((n) => n.x + Math.max(50, (n.radius ?? n.length ?? n.width ?? 70) * 0.85)),
  ];
  const ys = [
    ...drawing.atoms.map((a) => a.y),
    ...drawing.notes.map((n) => n.y - Math.max(40, (n.radius ?? n.length ?? n.height ?? 60) * 0.65)),
    ...drawing.notes.map((n) => n.y + Math.max(40, (n.radius ?? n.length ?? n.height ?? 60) * 0.65)),
  ];
  const pad = 38;
  const minX = (xs.length ? Math.min(...xs) : 0) - pad;
  const maxX = (xs.length ? Math.max(...xs) : 200) + pad;
  const minY = (ys.length ? Math.min(...ys) : 0) - pad;
  const maxY = (ys.length ? Math.max(...ys) : 120) + pad;
  // Exact physical pt scale: 1 pt = 3.75 canvas px (ACS 1996: 54 px = 14.4 pt)
  const metrics = getStyleMetrics(style);
  const scale = (1 / PX_PER_PT) * (style.exportScale ?? 1);
  const W = Math.max(60, (maxX - minX) * scale);
  const H = Math.max(60, (maxY - minY) * scale);
  const tx = (x: number) => ((x - minX) * scale).toFixed(2);
  const ty = (y: number) => (H - (y - minY) * scale).toFixed(2);

  const ops: string[] = [];
  const alphaStates: Array<{ name: string; ca: number }> = [];
  const getFillAlphaGs = (alpha: number) => {
    const clamped = Math.max(0.01, Math.min(1, Number(alpha.toFixed(2))));
    const existing = alphaStates.find((s) => s.ca === clamped);
    if (existing) return existing.name;
    const name = `GS${alphaStates.length + 1}`;
    alphaStates.push({ name, ca: clamped });
    return name;
  };
  if (!style.transparent && (style.canvasBg || style.darkCanvas)) {
    const bgHex = style.canvasBg || '#20222c';
    ops.push(`${hexToRgbPdf(bgHex)} rg 0 0 ${W.toFixed(2)} ${H.toFixed(2)} re f`);
  }
  const strokeHex = style.darkCanvas ? '#e8edf5' : '#000000';
  const defaultWidth = (style.bondWidth * scale).toFixed(2);
  const boldWidthPt = (metrics.boldWidth * scale).toFixed(2);
  ops.push(`1 J 1 j ${defaultWidth} w ${hexToRgbPdf(strokeHex)} RG ${hexToRgbPdf(strokeHex)} rg`);

  const displayCache = new Map(
    drawing.atoms.map((a) => [a.id, getAtomDisplayInfo(a, drawing.bonds, atomMap, style.showMethyl)]),
  );
  const labelPad = (atom: Atom, bondLen: number) => {
    if (atom.sphere) return Math.min(bondLen * 0.48, atom.sphereRadius ?? DEFAULT_SPHERE_RADIUS);
    const info = displayCache.get(atom.id);
    if (!info || info.hidden) return 0;
    return Math.min(bondLen * 0.37, Math.max(8, style.labelSize * 0.36 + metrics.marginWidth));
  };

  // 1. Highlight halos behind atoms
  for (const atom of drawing.atoms) {
    if (!atom.highlight) continue;
    const cx = (atom.x - minX) * scale;
    const cy = H - (atom.y - minY) * scale;
    const r = 16 * scale;
    const k = r * 0.5523;
    ops.push(
      `q ${hexToRgbPdf(atom.highlight)} rg ` +
      `${(cx + r).toFixed(2)} ${cy.toFixed(2)} m ` +
      `${(cx + r).toFixed(2)} ${(cy + k).toFixed(2)} ${(cx + k).toFixed(2)} ${(cy + r).toFixed(2)} ${cx.toFixed(2)} ${(cy + r).toFixed(2)} c ` +
      `${(cx - k).toFixed(2)} ${(cy + r).toFixed(2)} ${(cx - r).toFixed(2)} ${(cy + k).toFixed(2)} ${(cx - r).toFixed(2)} ${cy.toFixed(2)} c ` +
      `${(cx - r).toFixed(2)} ${(cy - k).toFixed(2)} ${(cx - k).toFixed(2)} ${(cy - r).toFixed(2)} ${cx.toFixed(2)} ${(cy - r).toFixed(2)} c ` +
      `${(cx + k).toFixed(2)} ${(cy - r).toFixed(2)} ${(cx + r).toFixed(2)} ${(cy - k).toFixed(2)} ${(cx + r).toFixed(2)} ${cy.toFixed(2)} c f Q`,
    );
  }

  // 2. Bonds
  for (const bond of drawing.bonds) {
    const a = atomMap.get(bond.a), b = atomMap.get(bond.b);
    if (!a || !b) continue;
    const bHex = bond.color ?? strokeHex;
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    const nx = -uy, ny = ux;
    const ax = a.x + ux * labelPad(a, len), ay = a.y + uy * labelPad(a, len);
    const bx = b.x - ux * labelPad(b, len), by = b.y - uy * labelPad(b, len);
    const gap = Math.max(2.6, len * (style.doubleGap / 100));
    const ox = nx * gap, oy = ny * gap;
    const halfBold = metrics.boldWidth / 2;
    const wnx = nx * halfBold, wny = ny * halfBold;
    ops.push(`${hexToRgbPdf(bHex)} RG ${hexToRgbPdf(bHex)} rg ${defaultWidth} w`);

    if (bond.kind === 'wedge') {
      ops.push(`${tx(ax)} ${ty(ay)} m ${tx(bx + wnx)} ${ty(by + wny)} l ${tx(bx - wnx)} ${ty(by - wny)} l h f`);
    } else if (bond.kind === 'hollow_wedge') {
      ops.push(`${tx(ax)} ${ty(ay)} m ${tx(bx + wnx)} ${ty(by + wny)} l ${tx(bx - wnx)} ${ty(by - wny)} l h S`);
    } else if (bond.kind === 'hash') {
      const visLen = Math.hypot(bx - ax, by - ay);
      const steps = Math.max(3, Math.round(visLen / Math.max(2, metrics.hashSpacing)));
      for (let k = 1; k <= steps; k += 1) {
        const f = k / steps;
        const mx = ax + (bx - ax) * f, my = ay + (by - ay) * f;
        ops.push(`${tx(mx + wnx * f)} ${ty(my + wny * f)} m ${tx(mx - wnx * f)} ${ty(my - wny * f)} l S`);
      }
    } else if (bond.kind === 'bold') {
      ops.push(`q ${boldWidthPt} w ${tx(ax)} ${ty(ay)} m ${tx(bx)} ${ty(by)} l S Q`);
    } else if (bond.kind === 'crossed_double') {
      ops.push(`${tx(ax + ox * 0.5)} ${ty(ay + oy * 0.5)} m ${tx(bx - ox * 0.5)} ${ty(by - oy * 0.5)} l S`);
      ops.push(`${tx(ax - ox * 0.5)} ${ty(ay - oy * 0.5)} m ${tx(bx + ox * 0.5)} ${ty(by + oy * 0.5)} l S`);
    } else if (bond.kind === 'double' || bond.kind === 'partial_1_5') {
      const isPartial = bond.kind === 'partial_1_5';
      const ringCenter = findBondRingCentroid(bond, drawing.atoms, drawing.bonds);
      const aInfo = displayCache.get(a.id);
      const bInfo = displayCache.get(b.id);
      const dbl = getDoubleBondLines(
        bond, a, b, ax, ay, bx, by, gap, drawing.bonds, atomMap, ringCenter,
        Boolean(aInfo && !aInfo.hidden),
        Boolean(bInfo && !bInfo.hidden),
      );
      ops.push(`${tx(dbl.primary.x1)} ${ty(dbl.primary.y1)} m ${tx(dbl.primary.x2)} ${ty(dbl.primary.y2)} l S`);
      if (isPartial) ops.push(`q [3.5 2.5] 0 d ${tx(dbl.secondary.x1)} ${ty(dbl.secondary.y1)} m ${tx(dbl.secondary.x2)} ${ty(dbl.secondary.y2)} l S Q`);
      else ops.push(`${tx(dbl.secondary.x1)} ${ty(dbl.secondary.y1)} m ${tx(dbl.secondary.x2)} ${ty(dbl.secondary.y2)} l S`);
    } else if (bond.kind === 'triple') {
      ops.push(`${tx(ax)} ${ty(ay)} m ${tx(bx)} ${ty(by)} l S`);
      ops.push(`${tx(ax + ox)} ${ty(ay + oy)} m ${tx(bx + ox)} ${ty(by + oy)} l S`);
      ops.push(`${tx(ax - ox)} ${ty(ay - oy)} m ${tx(bx - ox)} ${ty(by - oy)} l S`);
    } else if (bond.kind === 'partial_2_5') {
      ops.push(`${tx(ax)} ${ty(ay)} m ${tx(bx)} ${ty(by)} l S`);
      ops.push(`${tx(ax - ox)} ${ty(ay - oy)} m ${tx(bx - ox)} ${ty(by - oy)} l S`);
      ops.push(`q [3.5 2.5] 0 d ${tx(ax + ox)} ${ty(ay + oy)} m ${tx(bx + ox)} ${ty(by + oy)} l S Q`);
    } else if (bond.kind === 'quadruple') {
      const qx = ox * 0.62, qy = oy * 0.62;
      for (const m of [-1.5, -0.5, 0.5, 1.5]) {
        ops.push(`${tx(ax + qx * m)} ${ty(ay + qy * m)} m ${tx(bx + qx * m)} ${ty(by + qy * m)} l S`);
      }
    } else if (bond.kind === 'dative' || bond.kind === 'dative_dashed') {
      if (bond.kind === 'dative_dashed') ops.push(`q [3.5 2.5] 0 d ${tx(ax)} ${ty(ay)} m ${tx(bx)} ${ty(by)} l S Q`);
      else ops.push(`${tx(ax)} ${ty(ay)} m ${tx(bx)} ${ty(by)} l S`);
      const hLen = 8, hW = 4.2;
      const hx = bx - ux * hLen, hy = by - uy * hLen;
      ops.push(`${tx(bx)} ${ty(by)} m ${tx(hx - uy * hW)} ${ty(hy + ux * hW)} l ${tx(hx + uy * hW)} ${ty(hy - ux * hW)} l h f`);
    } else if (bond.kind === 'hbond') {
      ops.push(`q [2.0 3.2] 0 d ${tx(ax)} ${ty(ay)} m ${tx(bx)} ${ty(by)} l S Q`);
    } else if (bond.kind === 'partial_0_5') {
      ops.push(`q [4.5 3.0] 0 d ${tx(ax)} ${ty(ay)} m ${tx(bx)} ${ty(by)} l S Q`);
    } else {
      ops.push(`${tx(ax)} ${ty(ay)} m ${tx(bx)} ${ty(by)} l S`);
    }
  }

  // Helper to render text with real subscripts in PDF
  const fontSize = Math.max(5, style.labelSize * scale);
  const subFontSize = fontSize * 0.72;
  const pdfEscape = (s: string) => s
    .replace(/[–—−]/g, '-')
    .replace(/δ/g, 'd')
    .replace(/ν/g, 'v')
    .replace(/°/g, ' deg ')
    .replace(/[()\\]/g, (c) => `\\${c}`)
    .replace(/[^\x20-\x7E]/g, '');

  const pushFormattedText = (raw: string, cxPx: number, cyPx: number, sizePt: number, fillHex: string, align: 'center' | 'left' | 'right' = 'center') => {
    const subMap: Record<string, string> = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9' };
    const segments: Array<{ txt: string; sub: boolean }> = [];
    let cur = '';
    let curSub = false;
    for (const ch of raw) {
      const isSub = ch in subMap;
      const mapped = isSub ? subMap[ch] : ch;
      if (isSub !== curSub && cur) {
        segments.push({ txt: cur, sub: curSub });
        cur = '';
      }
      curSub = isSub;
      cur += mapped;
    }
    if (cur) segments.push({ txt: cur, sub: curSub });

    const totalW = segments.reduce((sum, s) => sum + pdfEscape(s.txt).length * (s.sub ? sizePt * 0.42 : sizePt * 0.56), 0);
    const anchorShift = sizePt * 0.32;
    let xPt = (cxPx - minX) * scale - (align === 'center' ? totalW / 2 : align === 'right' ? totalW - anchorShift : anchorShift);
    const baseY = H - (cyPx - minY) * scale - sizePt * 0.34;

    for (const seg of segments) {
      const safe = pdfEscape(seg.txt);
      if (!safe) continue;
      const fs = seg.sub ? sizePt * 0.72 : sizePt;
      const yPt = seg.sub ? baseY - sizePt * 0.22 : baseY;
      ops.push(`BT /F1 ${fs.toFixed(1)} Tf ${hexToRgbPdf(fillHex)} rg ${xPt.toFixed(2)} ${yPt.toFixed(2)} Td (${safe}) Tj ET`);
      xPt += safe.length * (seg.sub ? sizePt * 0.42 : sizePt * 0.56);
    }
  };

  // 3. Atoms & decorators
  for (const atom of drawing.atoms) {
    const info = displayCache.get(atom.id);
    if (atom.sphere) {
      const sc = getSphereColors(atom.sphereColor ?? atom.color, Boolean(style.darkCanvas));
      const r = (atom.sphereRadius ?? DEFAULT_SPHERE_RADIUS) * scale;
      const cx = (atom.x - minX) * scale;
      const cy = H - (atom.y - minY) * scale;
      const k = r * 0.5523;
      const sw = (Math.max(1.2, style.bondWidth * 0.95) * scale).toFixed(2);
      ops.push(
        `q ${sw} w ${hexToRgbPdf(sc.fill)} rg ${hexToRgbPdf(sc.stroke)} RG ` +
        `${(cx + r).toFixed(2)} ${cy.toFixed(2)} m ` +
        `${(cx + r).toFixed(2)} ${(cy + k).toFixed(2)} ${(cx + k).toFixed(2)} ${(cy + r).toFixed(2)} ${cx.toFixed(2)} ${(cy + r).toFixed(2)} c ` +
        `${(cx - k).toFixed(2)} ${(cy + r).toFixed(2)} ${(cx - r).toFixed(2)} ${(cy + k).toFixed(2)} ${(cx - r).toFixed(2)} ${cy.toFixed(2)} c ` +
        `${(cx - r).toFixed(2)} ${(cy - k).toFixed(2)} ${(cx - k).toFixed(2)} ${(cy - r).toFixed(2)} ${cx.toFixed(2)} ${(cy - r).toFixed(2)} c ` +
        `${(cx + k).toFixed(2)} ${(cy - r).toFixed(2)} ${(cx + r).toFixed(2)} ${(cy - k).toFixed(2)} ${(cx + r).toFixed(2)} ${cy.toFixed(2)} c B Q`,
      );
      if (atom.showLabel && info && !info.hidden) {
        const sFont = Math.min(fontSize, r * 0.92);
        pushFormattedText(atom.element, atom.x, atom.y, sFont, sc.text, 'center');
      }
    } else if (info && !info.hidden) {
      const fillHex = atom.color ?? ((style.cpk || cpkMode) ? (CPK_COLORS[atom.element] ?? strokeHex) : strokeHex);
      const atomAlign = info.text.length <= 1 ? 'center' : info.hOnLeft ? 'right' : 'left';
      pushFormattedText(info.text, atom.x, atom.y, fontSize, fillHex, atomAlign);
    }
    const dec = getDecoratorOffset(atom, drawing.bonds, atomMap, info?.text ?? '');
    if (atom.charge) {
      const chTxt = `${Math.abs(atom.charge) > 1 ? Math.abs(atom.charge) : ''}${atom.charge > 0 ? '+' : '-'}`;
      const isCircled = atom.chargeCircled !== undefined ? atom.chargeCircled : Boolean(style.circledCharges);
      const chHex = atom.color ?? strokeHex;
      if (isCircled) {
        const cr = (Math.abs(atom.charge) > 1 ? 8.5 : 6.8) * scale;
        const cxPt = (atom.x + dec.x - minX) * scale;
        const cyPt = H - (atom.y + dec.y - minY) * scale;
        const k = 0.5523 * cr;
        ops.push(`q ${hexToRgbPdf(chHex)} RG 0.8 w ${(cxPt + cr).toFixed(2)} ${cyPt.toFixed(2)} m ${(cxPt + cr).toFixed(2)} ${(cyPt + k).toFixed(2)} ${(cxPt + k).toFixed(2)} ${(cyPt + cr).toFixed(2)} ${cxPt.toFixed(2)} ${(cyPt + cr).toFixed(2)} c ${(cxPt - k).toFixed(2)} ${(cyPt + cr).toFixed(2)} ${(cxPt - cr).toFixed(2)} ${(cyPt + k).toFixed(2)} ${(cxPt - cr).toFixed(2)} ${cyPt.toFixed(2)} c ${(cxPt - cr).toFixed(2)} ${(cyPt - k).toFixed(2)} ${(cxPt - k).toFixed(2)} ${(cyPt - cr).toFixed(2)} ${cxPt.toFixed(2)} ${(cyPt - cr).toFixed(2)} c ${(cxPt + k).toFixed(2)} ${(cyPt - cr).toFixed(2)} ${(cxPt + cr).toFixed(2)} ${(cyPt - k).toFixed(2)} ${(cxPt + cr).toFixed(2)} ${cyPt.toFixed(2)} c S Q`);
      }
      pushFormattedText(chTxt, atom.x + dec.x, atom.y + dec.y, subFontSize, chHex, 'center');
    }
    if (atom.excited) {
      pushFormattedText('*', atom.x + dec.x, atom.y + dec.y, fontSize * 0.9, '#e04f5f', 'center');
    }
    if (atom.partialCharge) {
      pushFormattedText(atom.partialCharge, atom.x + dec.x, atom.y + dec.y, subFontSize, atom.partialCharge === 'δ+' ? '#2563eb' : '#dc2626', 'center');
    }
  }

  // 4. Notes (arrows, conditions, energy levels, text, brackets)
  for (const note of drawing.notes) {
    const nHex = note.color ?? strokeHex;
    const len = note.length ?? 84;
    const half = len / 2;
    const rad = ((note.angle ?? 0) * Math.PI) / 180;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    const rx = (lx: number, ly: number) => note.x + lx * cos - ly * sin;
    const ry = (lx: number, ly: number) => note.y + lx * sin + ly * cos;

    ops.push(`${hexToRgbPdf(nHex)} RG ${hexToRgbPdf(nHex)} rg ${defaultWidth} w`);
    if (note.kind === 'arrow' || note.kind === 'hv_arrow' || note.kind === 'dashed_arrow') {
      if (note.kind === 'dashed_arrow') ops.push('[4 3] 0 d');
      ops.push(`${tx(rx(-half, 0))} ${ty(ry(-half, 0))} m ${tx(rx(half, 0))} ${ty(ry(half, 0))} l S`);
      ops.push('[] 0 d');
      ops.push(`${tx(rx(half - 8, -5))} ${ty(ry(half - 8, -5))} m ${tx(rx(half, 0))} ${ty(ry(half, 0))} l ${tx(rx(half - 8, 5))} ${ty(ry(half - 8, 5))} l S`);
      const top = note.topText ?? (note.kind === 'hv_arrow' ? 'hv' : '');
      if (top) pushFormattedText(top, rx(0, -14), ry(0, -14), fontSize * 0.85, nHex, 'center');
      if (note.bottomText) pushFormattedText(note.bottomText, rx(0, 16), ry(0, 16), fontSize * 0.85, nHex, 'center');
    } else if (note.kind === 'nonrad_arrow') {
      const segs = 8;
      let pathOp = `${tx(rx(-half, 0))} ${ty(ry(-half, 0))} m`;
      for (let i = 1; i <= segs; i += 1) {
        const lx = -half + (len * i) / segs;
        const ly = i === segs ? 0 : (i % 2 === 0 ? -4 : 4);
        pathOp += ` ${tx(rx(lx, ly))} ${ty(ry(lx, ly))} l`;
      }
      ops.push(`${pathOp} S`);
      ops.push(`${tx(rx(half - 7, -5))} ${ty(ry(half - 7, -5))} m ${tx(rx(half, 0))} ${ty(ry(half, 0))} l ${tx(rx(half - 7, 5))} ${ty(ry(half - 7, 5))} l S`);
      if (note.topText) pushFormattedText(note.topText, rx(0, -14), ry(0, -14), fontSize * 0.82, nHex, 'center');
    } else if (note.kind === 'equilibrium') {
      ops.push(`${tx(rx(-half, -4))} ${ty(ry(-half, -4))} m ${tx(rx(half, -4))} ${ty(ry(half, -4))} l ${tx(rx(half - 8, -9))} ${ty(ry(half - 8, -9))} l S`);
      ops.push(`${tx(rx(half, 4))} ${ty(ry(half, 4))} m ${tx(rx(-half, 4))} ${ty(ry(-half, 4))} l ${tx(rx(-half + 8, 9))} ${ty(ry(-half + 8, 9))} l S`);
      if (note.topText) pushFormattedText(note.topText, rx(0, -16), ry(0, -16), fontSize * 0.82, nHex, 'center');
      if (note.bottomText) pushFormattedText(note.bottomText, rx(0, 18), ry(0, 18), fontSize * 0.82, nHex, 'center');
    } else if (note.kind === 'equilibrium_fwd') {
      const sh = half * 0.55;
      if (note.flip) {
        ops.push(`${tx(rx(-sh, -4))} ${ty(ry(-sh, -4))} m ${tx(rx(sh, -4))} ${ty(ry(sh, -4))} l ${tx(rx(sh - 7, -8.5))} ${ty(ry(sh - 7, -8.5))} l S`);
        ops.push(`${tx(rx(half, 4))} ${ty(ry(half, 4))} m ${tx(rx(-half, 4))} ${ty(ry(-half, 4))} l ${tx(rx(-half + 8, 9))} ${ty(ry(-half + 8, 9))} l S`);
      } else {
        ops.push(`${tx(rx(-half, -4))} ${ty(ry(-half, -4))} m ${tx(rx(half, -4))} ${ty(ry(half, -4))} l ${tx(rx(half - 8, -9))} ${ty(ry(half - 8, -9))} l S`);
        ops.push(`${tx(rx(sh, 4))} ${ty(ry(sh, 4))} m ${tx(rx(-sh, 4))} ${ty(ry(-sh, 4))} l ${tx(rx(-sh + 7, 8.5))} ${ty(ry(-sh + 7, 8.5))} l S`);
      }
      if (note.topText) pushFormattedText(note.topText, rx(0, -16), ry(0, -16), fontSize * 0.82, nHex, 'center');
      if (note.bottomText) pushFormattedText(note.bottomText, rx(0, 18), ry(0, 18), fontSize * 0.82, nHex, 'center');
    } else if (note.kind === 'resonance') {
      ops.push(`${tx(rx(-half, 0))} ${ty(ry(-half, 0))} m ${tx(rx(half, 0))} ${ty(ry(half, 0))} l S`);
      ops.push(`${tx(rx(half - 8, -5))} ${ty(ry(half - 8, -5))} m ${tx(rx(half, 0))} ${ty(ry(half, 0))} l ${tx(rx(half - 8, 5))} ${ty(ry(half - 8, 5))} l S`);
      ops.push(`${tx(rx(-half + 8, -5))} ${ty(ry(-half + 8, -5))} m ${tx(rx(-half, 0))} ${ty(ry(-half, 0))} l ${tx(rx(-half + 8, 5))} ${ty(ry(-half + 8, 5))} l S`);
    } else if (note.kind === 'no_reaction') {
      ops.push(`${tx(rx(-half, 0))} ${ty(ry(-half, 0))} m ${tx(rx(half, 0))} ${ty(ry(half, 0))} l S`);
      ops.push(`${tx(rx(half - 8, -5))} ${ty(ry(half - 8, -5))} m ${tx(rx(half, 0))} ${ty(ry(half, 0))} l ${tx(rx(half - 8, 5))} ${ty(ry(half - 8, 5))} l S`);
      ops.push(`${tx(rx(-5, -6))} ${ty(ry(-5, -6))} m ${tx(rx(5, 6))} ${ty(ry(5, 6))} l S`);
      ops.push(`${tx(rx(5, -6))} ${ty(ry(5, -6))} m ${tx(rx(-5, 6))} ${ty(ry(-5, 6))} l S`);
    } else if (note.kind === 'dipole_arrow') {
      ops.push(`${tx(rx(-half, 0))} ${ty(ry(-half, 0))} m ${tx(rx(half, 0))} ${ty(ry(half, 0))} l S`);
      ops.push(`${tx(rx(half - 8, -5))} ${ty(ry(half - 8, -5))} m ${tx(rx(half, 0))} ${ty(ry(half, 0))} l ${tx(rx(half - 8, 5))} ${ty(ry(half - 8, 5))} l S`);
      ops.push(`${tx(rx(-half + 10, -6))} ${ty(ry(-half + 10, -6))} m ${tx(rx(-half + 10, 6))} ${ty(ry(-half + 10, 6))} l S`);
    } else if (note.kind === 'lone_pair_bar') {
      const hw = Math.max(5, (note.size ?? 10) * 0.85);
      ops.push(`q ${(Number(defaultWidth) * 1.4).toFixed(2)} w ${tx(rx(-hw, 0))} ${ty(ry(-hw, 0))} m ${tx(rx(hw, 0))} ${ty(ry(hw, 0))} l S Q`);
    } else if (note.kind === 'aromatic_ring') {
      const ar = Math.max(10, note.size ?? 26) * scale;
      const cxPt = (note.x - minX) * scale;
      const cyPt = H - (note.y - minY) * scale;
      const k = 0.5523 * ar;
      ops.push(`${(cxPt + ar).toFixed(2)} ${cyPt.toFixed(2)} m ${(cxPt + ar).toFixed(2)} ${(cyPt + k).toFixed(2)} ${(cxPt + k).toFixed(2)} ${(cyPt + ar).toFixed(2)} ${cxPt.toFixed(2)} ${(cyPt + ar).toFixed(2)} c ${(cxPt - k).toFixed(2)} ${(cyPt + ar).toFixed(2)} ${(cxPt - ar).toFixed(2)} ${(cyPt + k).toFixed(2)} ${(cxPt - ar).toFixed(2)} ${cyPt.toFixed(2)} c ${(cxPt - ar).toFixed(2)} ${(cyPt - k).toFixed(2)} ${(cxPt - k).toFixed(2)} ${(cyPt - ar).toFixed(2)} ${cxPt.toFixed(2)} ${(cyPt - ar).toFixed(2)} c ${(cxPt + k).toFixed(2)} ${(cyPt - ar).toFixed(2)} ${(cxPt + ar).toFixed(2)} ${(cyPt - k).toFixed(2)} ${(cxPt + ar).toFixed(2)} ${cyPt.toFixed(2)} c S`);
    } else if (note.kind === 'charge_plus_circle' || note.kind === 'charge_minus_circle' || note.kind === 'radical_cation' || note.kind === 'radical_anion') {
      const cr = Math.max(5.5, (note.size ?? 8) * 0.85) * scale;
      const cxPt = (note.x - minX) * scale;
      const cyPt = H - (note.y - minY) * scale;
      const k = 0.5523 * cr;
      ops.push(`q 0.85 w ${(cxPt + cr).toFixed(2)} ${cyPt.toFixed(2)} m ${(cxPt + cr).toFixed(2)} ${(cyPt + k).toFixed(2)} ${(cxPt + k).toFixed(2)} ${(cyPt + cr).toFixed(2)} ${cxPt.toFixed(2)} ${(cyPt + cr).toFixed(2)} c ${(cxPt - k).toFixed(2)} ${(cyPt + cr).toFixed(2)} ${(cxPt - cr).toFixed(2)} ${(cyPt + k).toFixed(2)} ${(cxPt - cr).toFixed(2)} ${cyPt.toFixed(2)} c ${(cxPt - cr).toFixed(2)} ${(cyPt - k).toFixed(2)} ${(cxPt - k).toFixed(2)} ${(cyPt - cr).toFixed(2)} ${cxPt.toFixed(2)} ${(cyPt - cr).toFixed(2)} c ${(cxPt + k).toFixed(2)} ${(cyPt - cr).toFixed(2)} ${(cxPt + cr).toFixed(2)} ${(cyPt - k).toFixed(2)} ${(cxPt + cr).toFixed(2)} ${cyPt.toFixed(2)} c S Q`);
      const sym = (note.kind === 'charge_plus_circle' || note.kind === 'radical_cation') ? '+' : '-';
      pushFormattedText(sym, note.x, note.y, subFontSize, nHex, 'center');
    } else if (note.kind === 'charge_plus' || note.kind === 'charge_minus' || note.kind === 'partial_plus' || note.kind === 'partial_minus' || note.kind === 'excited_star' || note.kind === 'ts_dagger') {
      const symMap: Record<string, string> = {
        charge_plus: '+', charge_minus: '-', partial_plus: 'd+', partial_minus: 'd-', excited_star: '*', ts_dagger: '+',
      };
      pushFormattedText(symMap[note.kind] ?? '', note.x, note.y, Math.max(8, (note.size ?? 14) * scale), nHex, 'center');
    } else if (note.kind === 'retro') {
      ops.push(`${tx(rx(half, -3))} ${ty(ry(half, -3))} m ${tx(rx(-half + 6, -3))} ${ty(ry(-half + 6, -3))} l S`);
      ops.push(`${tx(rx(half, 3))} ${ty(ry(half, 3))} m ${tx(rx(-half + 6, 3))} ${ty(ry(-half + 6, 3))} l S`);
      ops.push(`${tx(rx(-half + 10, -7))} ${ty(ry(-half + 10, -7))} m ${tx(rx(-half, 0))} ${ty(ry(-half, 0))} l ${tx(rx(-half + 10, 7))} ${ty(ry(-half + 10, 7))} l S`);
    } else if (note.kind === 'arc_arrow' || note.kind === 'arc_inout') {
      const isInOut = note.kind === 'arc_inout';
      const R = isInOut ? Math.max(20, len * 0.52) : (note.radius ?? 115);
      const S = isInOut ? 124 : Math.max(12, Math.min(320, note.sweepDeg ?? 75));
      const fl = isInOut ? (note.flip ? 1 : -1) : (note.flip ? -1 : 1); // +1 = inward (+Y), -1 = outward (-Y)
      const h = ((S / 2) * Math.PI) / 180;
      const steps = 20;
      let pathOp = '';
      for (let i = 0; i <= steps; i += 1) {
        const a = -h + (2 * h * i) / steps;
        const lx = R * Math.sin(a);
        const ly = R * (1 - Math.cos(a)) * fl;
        pathOp += `${i === 0 ? '' : ' '}${tx(rx(lx, ly))} ${ty(ry(lx, ly))} ${i === 0 ? 'm' : 'l'}`;
      }
      ops.push(`${pathOp} S`);
      const x2 = R * Math.sin(h), y2 = R * (1 - Math.cos(h)) * fl;
      const tvx = Math.cos(h), tvy = Math.sin(h) * fl;
      const nvx = -tvy, nvy = tvx;
      ops.push(`${tx(rx(x2 - tvx * 9 - nvx * 5, y2 - tvy * 9 - nvy * 5))} ${ty(ry(x2 - tvx * 9 - nvx * 5, y2 - tvy * 9 - nvy * 5))} m ${tx(rx(x2, y2))} ${ty(ry(x2, y2))} l ${tx(rx(x2 - tvx * 9 + nvx * 5, y2 - tvy * 9 + nvy * 5))} ${ty(ry(x2 - tvx * 9 + nvx * 5, y2 - tvy * 9 + nvy * 5))} l S`);
    } else if (note.kind === 'arc_converge') {
      const fl = note.flip ? -1 : 1;
      const x0 = -len * 0.82, y0 = -len * 0.56 * fl;
      const c1x = -len * 0.58, c1y = -len * 0.08 * fl;
      const c2x = -len * 0.22, c2y = 0;
      const x2 = len * 0.34, y2 = 0;
      ops.push(`${tx(rx(x0, y0))} ${ty(ry(x0, y0))} m ${tx(rx(c1x, c1y))} ${ty(ry(c1x, c1y))} ${tx(rx(c2x, c2y))} ${ty(ry(c2x, c2y))} ${tx(rx(x2, y2))} ${ty(ry(x2, y2))} c S`);
      ops.push(`${tx(rx(x2 - 8, -5))} ${ty(ry(x2 - 8, -5))} m ${tx(rx(x2, 0))} ${ty(ry(x2, 0))} l ${tx(rx(x2 - 8, 5))} ${ty(ry(x2 - 8, 5))} l S`);
    } else if (note.kind === 'curved' || note.kind === 'fishhook') {
      const fl = note.flip ? -1 : 1;
      const ch = Math.max(12, note.cy && note.cy >= 8 && note.cy <= 220 ? note.cy : Math.max(20, len * 0.48));
      // Convert quadratic Q(0, -ch*fl) to cubic Bezier
      const c1x = -half / 3, c1y = (-2 * ch * fl) / 3;
      const c2x = half / 3, c2y = (-2 * ch * fl) / 3;
      ops.push(`${tx(rx(-half, 0))} ${ty(ry(-half, 0))} m ${tx(rx(c1x, c1y))} ${ty(ry(c1x, c1y))} ${tx(rx(c2x, c2y))} ${ty(ry(c2x, c2y))} ${tx(rx(half, 0))} ${ty(ry(half, 0))} c S`);
      const mag = Math.hypot(half, ch) || 1;
      const tvx = half / mag, tvy = (ch * fl) / mag;
      const nvx = tvy * fl, nvy = -tvx * fl;
      if (note.kind === 'fishhook') {
        ops.push(`${tx(rx(half, 0))} ${ty(ry(half, 0))} m ${tx(rx(half - tvx * 9.5 + nvx * 5.5, -tvy * 9.5 + nvy * 5.5))} ${ty(ry(half - tvx * 9.5 + nvx * 5.5, -tvy * 9.5 + nvy * 5.5))} l S`);
      } else {
        ops.push(`${tx(rx(half - tvx * 8.5 - nvx * 4.5, -tvy * 8.5 - nvy * 4.5))} ${ty(ry(half - tvx * 8.5 - nvx * 4.5, -tvy * 8.5 - nvy * 4.5))} m ${tx(rx(half, 0))} ${ty(ry(half, 0))} l ${tx(rx(half - tvx * 8.5 + nvx * 4.5, -tvy * 8.5 + nvy * 4.5))} ${ty(ry(half - tvx * 8.5 + nvx * 4.5, -tvy * 8.5 + nvy * 4.5))} l S`);
      }
    } else if (note.kind === 'bracket' || note.kind === 'polymer') {
      const fullW = note.width ?? (note.kind === 'polymer' ? 64 : 52);
      const fullH = note.height ?? (note.kind === 'polymer' ? 60 : 52);
      const bw = fullW / 2, bh = fullH / 2, arm = Math.max(6, Math.min(18, fullW * 0.18));
      ops.push(`${((note.strokeWidth ?? 1.8) * scale).toFixed(2)} w`);
      ops.push(`${tx(rx(-bw + arm, -bh))} ${ty(ry(-bw + arm, -bh))} m ${tx(rx(-bw, -bh))} ${ty(ry(-bw, -bh))} l ${tx(rx(-bw, bh))} ${ty(ry(-bw, bh))} l ${tx(rx(-bw + arm, bh))} ${ty(ry(-bw + arm, bh))} l S`);
      ops.push(`${tx(rx(bw - arm, -bh))} ${ty(ry(bw - arm, -bh))} m ${tx(rx(bw, -bh))} ${ty(ry(bw, -bh))} l ${tx(rx(bw, bh))} ${ty(ry(bw, bh))} l ${tx(rx(bw - arm, bh))} ${ty(ry(bw - arm, bh))} l S`);
      if (note.kind === 'polymer') {
        const sub = note.subscript ?? 'n';
        const fs = note.fontSize ?? 13;
        const subY = bh + Math.max(8, Math.round(fs * 0.72));
        if (sub !== '') pushFormattedText(sub, rx(bw + 5, subY), ry(bw + 5, subY), fs * scale, nHex, 'left');
      } else if (note.text) {
        pushFormattedText(note.text, rx(bw + 5, -bh + 4), ry(bw + 5, -bh + 4), (note.fontSize ?? 13) * scale, nHex, 'left');
      }
    } else if (note.kind === 'lone_pair' || note.kind === 'radical') {
      const dotR = 2.4 * scale;
      const drawDot = (lx: number, ly: number) => {
        const cx = (rx(lx, ly) - minX) * scale, cy = H - (ry(lx, ly) - minY) * scale, k = dotR * 0.5523;
        ops.push(`${(cx + dotR).toFixed(2)} ${cy.toFixed(2)} m ${(cx + dotR).toFixed(2)} ${(cy + k).toFixed(2)} ${(cx + k).toFixed(2)} ${(cy + dotR).toFixed(2)} ${cx.toFixed(2)} ${(cy + dotR).toFixed(2)} c ${(cx - k).toFixed(2)} ${(cy + dotR).toFixed(2)} ${(cx - dotR).toFixed(2)} ${(cy + k).toFixed(2)} ${(cx - dotR).toFixed(2)} ${cy.toFixed(2)} c ${(cx - dotR).toFixed(2)} ${(cy - k).toFixed(2)} ${(cx - k).toFixed(2)} ${(cy - dotR).toFixed(2)} ${cx.toFixed(2)} ${(cy - dotR).toFixed(2)} c ${(cx + k).toFixed(2)} ${(cy - dotR).toFixed(2)} ${(cx + dotR).toFixed(2)} ${(cy - k).toFixed(2)} ${(cx + dotR).toFixed(2)} ${cy.toFixed(2)} c f`);
      };
      if (note.kind === 'radical') drawDot(0, 0);
      else { const sp = Math.max(3, (note.size ?? 10) * 0.5); drawDot(-sp, 0); drawDot(sp, 0); }
    } else if (note.kind.startsWith('orbital_')) {
      const os = note.size ?? 28;
      const drawPdfLobe = (degOff: number, lr: number) => {
        const a = rad + (degOff * Math.PI) / 180;
        const ca = Math.cos(a), sa = Math.sin(a);
        const lrx = (lx: number, ly: number) => note.x + lx * ca - ly * sa;
        const lry = (lx: number, ly: number) => note.y + lx * sa + ly * ca;
        const w = lr * 0.56;
        ops.push(`${tx(lrx(0, 0))} ${ty(lry(0, 0))} m ${tx(lrx(-w, -lr * 0.44))} ${ty(lry(-w, -lr * 0.44))} ${tx(lrx(-w, -lr))} ${ty(lry(-w, -lr))} ${tx(lrx(0, -lr))} ${ty(lry(0, -lr))} c ${tx(lrx(w, -lr))} ${ty(lry(w, -lr))} ${tx(lrx(w, -lr * 0.44))} ${ty(lry(w, -lr * 0.44))} ${tx(lrx(0, 0))} ${ty(lry(0, 0))} c S`);
      };
      if (note.kind === 'orbital_s' || note.kind === 'orbital_s_empty') {
        const sr = os * 0.65 * scale, cx = (note.x - minX) * scale, cy = H - (note.y - minY) * scale, k = sr * 0.5523;
        ops.push(`${(cx + sr).toFixed(2)} ${cy.toFixed(2)} m ${(cx + sr).toFixed(2)} ${(cy + k).toFixed(2)} ${(cx + k).toFixed(2)} ${(cy + sr).toFixed(2)} ${cx.toFixed(2)} ${(cy + sr).toFixed(2)} c ${(cx - k).toFixed(2)} ${(cy + sr).toFixed(2)} ${(cx - sr).toFixed(2)} ${(cy + k).toFixed(2)} ${(cx - sr).toFixed(2)} ${cy.toFixed(2)} c ${(cx - sr).toFixed(2)} ${(cy - k).toFixed(2)} ${(cx - k).toFixed(2)} ${(cy - sr).toFixed(2)} ${cx.toFixed(2)} ${(cy - sr).toFixed(2)} c ${(cx + k).toFixed(2)} ${(cy - sr).toFixed(2)} ${(cx + sr).toFixed(2)} ${(cy - k).toFixed(2)} ${(cx + sr).toFixed(2)} ${cy.toFixed(2)} c S`);
      } else if (note.kind === 'orbital_p' || note.kind === 'orbital_p_shaded' || note.kind === 'orbital_p_empty' || note.kind === 'orbital_p_pair') {
        drawPdfLobe(0, os); drawPdfLobe(180, os);
      } else if (note.kind === 'orbital_sp3' || note.kind === 'orbital_sp3_inv' || note.kind === 'orbital_sp3_pair') {
        drawPdfLobe(0, os * 1.05); drawPdfLobe(180, os * 0.38);
      } else if (note.kind === 'orbital_dx2y2') {
        [0, 90, 180, 270].forEach((d) => drawPdfLobe(d, os));
      } else if (note.kind === 'orbital_dxy') {
        [45, 135, 225, 315].forEach((d) => drawPdfLobe(d, os));
      } else if (note.kind === 'orbital_fxyz') {
        [0, 60, 120, 180, 240, 300].forEach((d) => drawPdfLobe(d, os * 0.96));
      } else {
        drawPdfLobe(0, os);
      }
    } else if (note.kind === 'newman_circle') {
      const nr = (note.size ?? 24) * scale, cx = (note.x - minX) * scale, cy = H - (note.y - minY) * scale, k = nr * 0.5523;
      ops.push(`${(cx + nr).toFixed(2)} ${cy.toFixed(2)} m ${(cx + nr).toFixed(2)} ${(cy + k).toFixed(2)} ${(cx + k).toFixed(2)} ${(cy + nr).toFixed(2)} ${cx.toFixed(2)} ${(cy + nr).toFixed(2)} c ${(cx - k).toFixed(2)} ${(cy + nr).toFixed(2)} ${(cx - nr).toFixed(2)} ${(cy + k).toFixed(2)} ${(cx - nr).toFixed(2)} ${cy.toFixed(2)} c ${(cx - nr).toFixed(2)} ${(cy - k).toFixed(2)} ${(cx - k).toFixed(2)} ${(cy - nr).toFixed(2)} ${cx.toFixed(2)} ${(cy - nr).toFixed(2)} c ${(cx + k).toFixed(2)} ${(cy - nr).toFixed(2)} ${(cx + nr).toFixed(2)} ${(cy - k).toFixed(2)} ${(cx + nr).toFixed(2)} ${cy.toFixed(2)} c S`);
    } else if (note.kind === 'energy_level') {
      const half = (note.length ?? 76) / 2;
      const lw = (note.strokeWidth ?? 2.8) * scale;
      const isDash = note.borderStyle === 'dashed';
      ops.push(`${isDash ? '[5 4] 0 d ' : '[] 0 d '}${lw.toFixed(2)} w ${tx(note.x - half)} ${ty(note.y)} m ${tx(note.x + half)} ${ty(note.y)} l S [] 0 d`);
      if (note.text) {
        const onLeft = note.labelPos === 'left';
        pushFormattedText(note.text, onLeft ? note.x - half - 8 : note.x + half + 8, note.y, (note.fontSize ?? 13) * scale, nHex, onLeft ? 'right' : 'left');
      }
    } else if (note.kind === 'highlight_box' || note.kind === 'shape_rect' || note.kind === 'shape_rounded' || note.kind === 'shape_diamond' || note.kind === 'shape_ellipse' || note.kind === 'shape_triangle' || note.kind === 'shape_callout') {
      const isHighlight = note.kind === 'highlight_box';
      const defaultW = note.kind === 'shape_diamond' ? 96 : note.kind === 'shape_triangle' ? 96 : note.kind === 'shape_callout' ? 140 : isHighlight ? 110 : 124;
      const defaultH = note.kind === 'shape_diamond' ? 76 : note.kind === 'shape_triangle' ? 84 : note.kind === 'shape_rounded' ? 52 : isHighlight ? 76 : 64;
      const bw = note.width ?? defaultW;
      const bh = note.height ?? defaultH;
      const hw = bw / 2, hh = bh / 2;
      const isDash = (note.borderStyle ?? (isHighlight ? 'dashed' : 'solid')) === 'dashed';
      const lw = (note.strokeWidth ?? (isHighlight ? 1.4 : 1.7)) * scale;
      const fillOp = note.fillOpacity ?? (isHighlight ? 0.14 : 0.1);
      const cr = Math.min(hw, hh, note.cornerRadius ?? (note.kind === 'shape_rounded' ? hh : note.kind === 'shape_rect' ? 6 : 10));
      const pPt = (lx: number, ly: number) => `${tx(rx(lx, ly))} ${ty(ry(lx, ly))}`;
      const k = 0.5523;
      const buildShapePath = () => {
        if (note.kind === 'shape_ellipse') {
          return `${pPt(hw, 0)} m ${pPt(hw, -hh * k)} ${pPt(hw * k, -hh)} ${pPt(0, -hh)} c ${pPt(-hw * k, -hh)} ${pPt(-hw, -hh * k)} ${pPt(-hw, 0)} c ${pPt(-hw, hh * k)} ${pPt(-hw * k, hh)} ${pPt(0, hh)} c ${pPt(hw * k, hh)} ${pPt(hw, hh * k)} ${pPt(hw, 0)} c h`;
        }
        if (note.kind === 'shape_diamond') {
          return `${pPt(0, -hh)} m ${pPt(hw, 0)} l ${pPt(0, hh)} l ${pPt(-hw, 0)} l h`;
        }
        if (note.kind === 'shape_triangle') {
          return `${pPt(0, -hh)} m ${pPt(hw, hh)} l ${pPt(-hw, hh)} l h`;
        }
        if (note.kind === 'shape_callout') {
          const tailH = Math.min(18, bh * 0.28);
          const bodyB = hh - tailH;
          const r = Math.min(cr, hw, (bh - tailH) / 2);
          const fl = note.flip ? -1 : 1;
          const tx1 = fl * Math.min(hw - r - 6, Math.max(8, bw * 0.2));
          const tx2 = fl * Math.min(hw - r - 2, Math.max(20, bw * 0.34));
          const tipX = fl * Math.min(hw - r, Math.max(24, bw * 0.38));
          const minTx = Math.min(tx1, tx2), maxTx = Math.max(tx1, tx2);
          return `${pPt(-hw + r, -hh)} m ${pPt(hw - r, -hh)} l ${pPt(hw - r + r * k, -hh)} ${pPt(hw, -hh + r - r * k)} ${pPt(hw, -hh + r)} c ${pPt(hw, bodyB - r)} l ${pPt(hw, bodyB - r + r * k)} ${pPt(hw - r + r * k, bodyB)} ${pPt(hw - r, bodyB)} c ${pPt(maxTx, bodyB)} l ${pPt(tipX, hh)} l ${pPt(minTx, bodyB)} l ${pPt(-hw + r, bodyB)} l ${pPt(-hw + r - r * k, bodyB)} ${pPt(-hw, bodyB - r + r * k)} ${pPt(-hw, bodyB - r)} c ${pPt(-hw, -hh + r)} l ${pPt(-hw, -hh + r - r * k)} ${pPt(-hw + r - r * k, -hh)} ${pPt(-hw + r, -hh)} c h`;
        }
        if (cr <= 0.5) {
          return `${pPt(-hw, -hh)} m ${pPt(hw, -hh)} l ${pPt(hw, hh)} l ${pPt(-hw, hh)} l h`;
        }
        return `${pPt(-hw + cr, -hh)} m ${pPt(hw - cr, -hh)} l ${pPt(hw - cr + cr * k, -hh)} ${pPt(hw, -hh + cr - cr * k)} ${pPt(hw, -hh + cr)} c ${pPt(hw, hh - cr)} l ${pPt(hw, hh - cr + cr * k)} ${pPt(hw - cr + cr * k, hh)} ${pPt(hw - cr, hh)} c ${pPt(-hw + cr, hh)} l ${pPt(-hw + cr - cr * k, hh)} ${pPt(-hw, hh - cr + cr * k)} ${pPt(-hw, hh - cr)} c ${pPt(-hw, -hh + cr)} l ${pPt(-hw, -hh + cr - cr * k)} ${pPt(-hw + cr - cr * k, -hh)} ${pPt(-hw + cr, -hh)} c h`;
      };
      const pathStr = buildShapePath();
      if (fillOp > 0) {
        const gs = getFillAlphaGs(fillOp);
        ops.push(`q /${gs} gs ${hexToRgbPdf(nHex)} rg ${pathStr} f Q`);
      }
      ops.push(`${isDash ? '[5 3] 0 d ' : '[] 0 d '}${lw.toFixed(2)} w ${hexToRgbPdf(nHex)} RG ${pathStr} S [] 0 d`);
      if (note.text) {
        const lines = note.text.split('\n');
        const fs = (note.fontSize ?? (isHighlight ? 11 : 12.5)) * scale;
        const lineH = (note.fontSize ?? (isHighlight ? 11 : 12.5)) * 1.28;
        if (isHighlight) {
          const lp = note.labelPos ?? 'top';
          const baseLy = lp === 'bottom' ? hh + 13 : lp === 'inside' ? -hh + 16 : -hh - 6;
          lines.forEach((ln, idx) => {
            pushFormattedText(ln, rx(0, baseLy + idx * lineH), ry(0, baseLy + idx * lineH), fs, nHex, 'center');
          });
        } else {
          const yOff = note.kind === 'shape_triangle' ? hh * 0.25 : note.kind === 'shape_callout' ? -Math.min(18, bh * 0.28) / 2 : 0;
          const startY = yOff - ((lines.length - 1) * lineH) / 2;
          lines.forEach((ln, idx) => {
            pushFormattedText(ln, rx(0, startY + idx * lineH), ry(0, startY + idx * lineH), fs, nHex, 'center');
          });
        }
      }
    } else if (note.kind === 'plus') {
      ops.push(`${tx(note.x - 8)} ${ty(note.y)} m ${tx(note.x + 8)} ${ty(note.y)} l S`);
      ops.push(`${tx(note.x)} ${ty(note.y - 8)} m ${tx(note.x)} ${ty(note.y + 8)} l S`);
    } else if ((note.kind === 'text' || note.kind === 'latex') && note.text) {
      const pdfAlign = note.textAlign === 'middle' ? 'center' : note.textAlign === 'end' ? 'right' : 'left';
      pushFormattedText(note.text, note.x, note.y, (note.fontSize ?? style.labelSize * 0.92) * scale, nHex, pdfAlign);
    }
  }

  const stream = ops.join('\n');
  const isBoldFont = metrics.fontWeight >= 600;
  const fontName = style.font.includes('Times')
    ? (isBoldFont ? 'Times-Bold' : 'Times-Roman')
    : (isBoldFont ? 'Helvetica-Bold' : 'Helvetica');
  const gsObjects = alphaStates.map((st, idx) => `${6 + idx} 0 obj\n<< /Type /ExtGState /ca ${st.ca.toFixed(2)} >>\nendobj\n`);
  const gsResDict = alphaStates.length > 0
    ? ` /ExtGState << ${alphaStates.map((st, idx) => `/${st.name} ${6 + idx} 0 R`).join(' ')} >>`
    : '';
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W.toFixed(2)} ${H.toFixed(2)}] /Resources << /Font << /F1 4 0 R >>${gsResDict} >> /Contents 5 0 R >>\nendobj\n`,
    `4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /${fontName} >>\nendobj\n`,
    `5 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`,
    ...gsObjects,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) {
    pdf += `${String(off).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}
