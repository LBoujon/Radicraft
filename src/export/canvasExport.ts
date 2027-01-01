import type { DocumentStyle, Drawing } from '../types';
import { PX_PER_PT, getNoteDefaultBox, isBoxLikeKind } from '../appConfig';
import { injectPngDpi } from './pngDpi';
import {
  RADICRAFT_META_WARN_BYTES,
  injectPngDrawing,
  serializeDrawingPayload,
} from './radicraftMeta';

const EXPORT_STYLE_PROPERTIES = [
  'color', 'fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray',
  'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'font-family', 'font-size',
  'font-weight', 'text-anchor', 'dominant-baseline', 'visibility', 'display', 'paint-order',
  'shape-rendering',
];

function normalizeColorToRgb(c: string): string {
  const probe = document.createElement('span');
  probe.style.color = c;
  document.body.appendChild(probe);
  const out = window.getComputedStyle(probe).color;
  document.body.removeChild(probe);
  return out;
}

export interface ExportSvgResult {
  svg: SVGSVGElement;
  width: number;
  height: number;
  widthPt: number;
  heightPt: number;
}

export function buildCleanExportSvg(opts: {
  source: SVGSVGElement;
  target: Drawing;
  isSelectionOnly: boolean;
  documentStyle: DocumentStyle;
  accentColor: string;
}): ExportSvgResult {
  const { source, target, isSelectionOnly, documentStyle, accentColor } = opts;
  const xs: number[] = [...target.atoms.map((a) => a.x)];
  const ys: number[] = [...target.atoms.map((a) => a.y)];

  for (const n of target.notes) {
    if (n.kind === 'arc_arrow') {
      const R = n.radius ?? 115;
      const h = ((Math.max(12, Math.min(320, n.sweepDeg ?? 75)) / 2) * Math.PI) / 180;
      const fl = n.flip ? -1 : 1;
      const rad = ((n.angle ?? 0) * Math.PI) / 180;
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      for (const [px, py] of [[0, 0], [-R * Math.sin(h), R * (1 - Math.cos(h)) * fl], [R * Math.sin(h), R * (1 - Math.cos(h)) * fl]]) {
        xs.push(n.x + px * c - py * s);
        ys.push(n.y + px * s + py * c);
      }
    } else if (n.kind === 'text' || n.kind === 'latex') {
      const approxW = Math.max(48, (n.text?.length ?? 4) * ((n.fontSize ?? 14) * 0.58));
      const approxH = Math.max(24, (n.text?.split('\n').length ?? 1) * ((n.fontSize ?? 14) * 1.4));
      if (n.textAlign === 'start') xs.push(n.x - 8, n.x + approxW);
      else if (n.textAlign === 'end') xs.push(n.x - approxW, n.x + 8);
      else xs.push(n.x - approxW / 2, n.x + approxW / 2);
      ys.push(n.y - approxH * 0.6, n.y + approxH * 0.6);
    } else if (isBoxLikeKind(n.kind)) {
      const def = getNoteDefaultBox(n.kind);
      const hw = (n.width ?? def.w) / 2 + 16;
      const hh = (n.height ?? def.h) / 2 + 22;
      const rad = ((n.angle ?? 0) * Math.PI) / 180;
      const c = Math.abs(Math.cos(rad));
      const s = Math.abs(Math.sin(rad));
      const rx = hw * c + hh * s;
      const ry = hw * s + hh * c;
      xs.push(n.x - rx, n.x + rx);
      ys.push(n.y - ry, n.y + ry);
    } else {
      const span = Math.max(48, (n.length ?? n.width ?? n.size ?? 72) * 0.72);
      xs.push(n.x - span, n.x + span);
      ys.push(n.y - span, n.y + span);
    }
  }

  const pad = 32;
  const minX = xs.length ? Math.min(...xs) - pad : 0;
  const maxX = xs.length ? Math.max(...xs) + pad : 300;
  const minY = ys.length ? Math.min(...ys) - pad : 0;
  const maxY = ys.length ? Math.max(...ys) + pad : 200;
  const width = Math.max(60, Math.ceil(maxX - minX));
  const height = Math.max(60, Math.ceil(maxY - minY));
  const expScale = documentStyle.exportScale ?? 1;
  const widthPt = (width / PX_PER_PT) * expScale;
  const heightPt = (height / PX_PER_PT) * expScale;

  const clone = source.cloneNode(true) as SVGSVGElement;
  clone.removeAttribute('class');
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', `${widthPt.toFixed(2)}pt`);
  clone.setAttribute('height', `${heightPt.toFixed(2)}pt`);
  clone.setAttribute('viewBox', `${minX.toFixed(1)} ${minY.toFixed(1)} ${width} ${height}`);
  clone.style.width = `${widthPt.toFixed(2)}pt`;
  clone.style.height = `${heightPt.toFixed(2)}pt`;

  const sourceElements = Array.from(source.querySelectorAll('*'));
  const cloneElements = Array.from(clone.querySelectorAll('*'));
  sourceElements.forEach((el, index) => {
    if (el.closest('svg') !== source) return;
    const computed = window.getComputedStyle(el);
    EXPORT_STYLE_PROPERTIES.forEach((property) => {
      const value = computed.getPropertyValue(property);
      if (value) (cloneElements[index] as SVGElement).style.setProperty(property, value);
    });
  });

  // Reset pan/zoom root group transform so export uses exact molecule coordinates
  const mainGroup = clone.querySelector(':scope > g[transform]');
  if (mainGroup) mainGroup.removeAttribute('transform');

  clone.querySelectorAll('.atom-hit, .atom-focus, .ring-ghost, .bond-preview, .chain-preview, .selection-rot-handle, .tracing-underlay, .lasso-preview, .erase-preview, .align-guide, .selection-box').forEach((el) => el.remove());

  const accentRgb = normalizeColorToRgb(accentColor);
  clone.querySelectorAll('[data-export-selected="1"]').forEach((el) => {
    const baseCol = el.getAttribute('data-export-color');
    const baseSw = el.getAttribute('data-export-sw');
    const svgEl = el as SVGElement;
    if (baseCol) {
      const nodes = [svgEl, ...Array.from(svgEl.querySelectorAll('*')) as SVGElement[]];
      nodes.forEach((node) => {
        (['stroke', 'fill', 'color'] as const).forEach((prop) => {
          const val = node.style.getPropertyValue(prop);
          if (val && val === accentRgb) node.style.setProperty(prop, baseCol);
        });
      });
    }
    if (baseSw) {
      const isShape = svgEl.classList.contains('note-mark');
      if (isShape) {
        svgEl.querySelectorAll('rect, ellipse, polygon, path').forEach((child) => {
          (child as SVGElement).style.setProperty('stroke-width', baseSw);
        });
      } else {
        svgEl.style.setProperty('stroke-width', baseSw);
        svgEl.querySelectorAll('*').forEach((child) => {
          const cEl = child as SVGElement;
          if (cEl.style.getPropertyValue('stroke-width') && cEl.getAttribute('stroke') !== 'transparent') {
            cEl.style.setProperty('stroke-width', baseSw);
          }
        });
      }
    }
  });

  if (isSelectionOnly) {
    const keepIds = new Set([
      ...target.atoms.map((a) => a.id),
      ...target.bonds.map((b) => b.id),
      ...target.notes.map((n) => n.id),
    ]);
    clone.querySelectorAll('[data-export-id]').forEach((el) => {
      const eid = el.getAttribute('data-export-id');
      if (eid && !keepIds.has(eid)) el.remove();
    });
  }

  clone.querySelectorAll('foreignObject').forEach((el) => el.remove());
  // Remove only top-level grid <defs> and background grid <rect>, preserving inner SVG <defs> (e.g. LaTeX)
  clone.querySelectorAll(':scope > defs, :scope > rect').forEach((el) => el.remove());
  if (!documentStyle.transparent) {
    const background = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    background.setAttribute('x', minX.toFixed(1));
    background.setAttribute('y', minY.toFixed(1));
    background.setAttribute('width', String(width));
    background.setAttribute('height', String(height));
    background.setAttribute('fill', documentStyle.canvasBg || (documentStyle.darkCanvas ? '#20222c' : '#ffffff'));
    clone.insertBefore(background, clone.firstChild);
  }
  return { svg: clone, width, height, widthPt, heightPt };
}

export function getPngExportMetrics(width: number, height: number, documentStyle: DocumentStyle) {
  const expScale = documentStyle.exportScale ?? 1;
  const dpi = documentStyle.pngResolution === 1 ? 96 : documentStyle.pngResolution;
  const scale = documentStyle.pngResolution === 1
    ? expScale
    : (dpi / (72 * PX_PER_PT)) * expScale;
  return {
    dpi,
    pxWidth: Math.max(1, Math.round(width * scale)),
    pxHeight: Math.max(1, Math.round(height * scale)),
  };
}

export async function rasterizeExportSvg(
  exportResult: ExportSvgResult,
  documentStyle: DocumentStyle,
): Promise<HTMLCanvasElement> {
  const { svg, width, height } = exportResult;
  const { pxWidth, pxHeight } = getPngExportMetrics(width, height, documentStyle);
  svg.setAttribute('width', String(pxWidth));
  svg.setAttribute('height', String(pxHeight));
  svg.style.width = `${pxWidth}px`;
  svg.style.height = `${pxHeight}px`;
  const imageUrl = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const image = new Image();
    image.src = imageUrl;
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('No se pudo rasterizar el lienzo SVG.'));
    });
    const canvas = document.createElement('canvas');
    canvas.width = pxWidth;
    canvas.height = pxHeight;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No se pudo crear el lienzo PNG.');
    if (!documentStyle.transparent) {
      context.fillStyle = documentStyle.canvasBg || (documentStyle.darkCanvas ? '#20222c' : '#ffffff');
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

export async function canvasToPngBlobWithMeta(opts: {
  canvas: HTMLCanvasElement;
  documentStyle: DocumentStyle;
  drawing: Drawing;
  includeMeta?: boolean;
  onLargeMetaWarn?: (byteLength: number) => void;
}): Promise<Blob> {
  const { canvas, documentStyle, drawing, includeMeta = false, onLargeMetaWarn } = opts;
  const raw = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No se pudo crear el archivo PNG.'))), 'image/png');
  });
  const dpi = documentStyle.pngResolution === 1 ? 96 : documentStyle.pngResolution;
  const withDpi = await injectPngDpi(raw, dpi);
  if (!includeMeta) return withDpi;
  const { byteLength } = serializeDrawingPayload(drawing);
  if (byteLength > RADICRAFT_META_WARN_BYTES) {
    onLargeMetaWarn?.(byteLength);
  }
  return injectPngDrawing(withDpi, drawing);
}

export async function writeTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below for non-HTTPS or browsers denying async clipboard write
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
