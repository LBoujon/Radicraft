import {
  buildNmrJcampDx,
  buildPdfFromJpegBytes,
  buildTiffFromRgba,
  dataUrlToBytes,
} from '../../chemistry/nmrFigureFormats';
import type { NmrNucleus } from '../../chemistry/nmrPredictor';
import type { SimulatedSpectrum } from '../../chemistry/nmrSimulator';

export interface NmrCanvasRenderOptions {
  svgText: string;
  figW: number;
  figH: number;
  scale: number;
  backgroundColor: string;
}

export function renderSvgToCanvas({
  svgText,
  figW,
  figH,
  scale,
  backgroundColor,
}: NmrCanvasRenderOptions): Promise<HTMLCanvasElement | null> {
  const pxW = figW * scale;
  const pxH = figH * scale;
  return new Promise((resolve) => {
    const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = pxW;
      canvas.height = pxH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        resolve(null);
        return;
      }
      ctx.fillStyle = backgroundColor;
      ctx.fillRect(0, 0, pxW, pxH);
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0, figW, figH);
      URL.revokeObjectURL(url);
      resolve(canvas);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

export async function renderSvgToPngBlob(opts: NmrCanvasRenderOptions): Promise<Blob | null> {
  const canvas = await renderSvgToCanvas(opts);
  if (!canvas) return null;
  return new Promise((resolve) => canvas.toBlob((out) => resolve(out), 'image/png'));
}

export function downloadBlob(blob: Blob, filename: string): void {
  const outUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = outUrl;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(outUrl), 1000);
}

export async function downloadNmrPng(
  opts: NmrCanvasRenderOptions,
  filename: string,
): Promise<void> {
  const blob = await renderSvgToPngBlob(opts);
  if (!blob) return;
  downloadBlob(blob, filename);
}

export async function downloadNmrPdf(
  opts: NmrCanvasRenderOptions,
  filename: string,
): Promise<void> {
  const canvas = await renderSvgToCanvas(opts);
  if (!canvas) return;
  const jpegBytes = dataUrlToBytes(canvas.toDataURL('image/jpeg', 0.96));
  const pdfBytes = buildPdfFromJpegBytes(jpegBytes, canvas.width, canvas.height, 468);
  const pdfBlob = new Blob([pdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  downloadBlob(pdfBlob, filename);
}

export async function downloadNmrTiff(
  opts: NmrCanvasRenderOptions,
  dpi: number,
  filename: string,
): Promise<void> {
  const canvas = await renderSvgToCanvas(opts);
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const tiffBytes = buildTiffFromRgba(imgData.data, canvas.width, canvas.height, dpi);
  const tiffBlob = new Blob([tiffBytes.buffer as ArrayBuffer], { type: 'image/tiff' });
  downloadBlob(tiffBlob, filename);
}

export function downloadNmrJcamp(
  opts: {
    title: string;
    nucleus: NmrNucleus;
    frequencyMHz: number;
    solventLabel: string;
    spectrum: SimulatedSpectrum;
  },
  filename: string,
): void {
  const jdx = buildNmrJcampDx(opts);
  const jdxBlob = new Blob([jdx], { type: 'chemical/x-jcamp-dx;charset=utf-8' });
  downloadBlob(jdxBlob, filename);
}
