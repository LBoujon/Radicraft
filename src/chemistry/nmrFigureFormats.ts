import type { NmrNucleus } from './nmrPredictor.ts';
import type { SimulatedSpectrum } from './nmrSimulator.ts';

/**
 * Wraps raw JPEG bytes inside a minimal valid PDF 1.4 document with physical
 * print dimensions (default width 6.5 in / 468 pt, ideal for journal SI pages).
 */
export function buildPdfFromJpegBytes(
  jpegBytes: Uint8Array,
  pxW: number,
  pxH: number,
  pageWidthPt = 468,
): Uint8Array {
  const aspect = pxH / Math.max(1, pxW);
  const wPt = Number(pageWidthPt.toFixed(2));
  const hPt = Number((pageWidthPt * aspect).toFixed(2));

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let byteLen = 0;

  const pushStr = (s: string) => {
    const b = encoder.encode(s);
    chunks.push(b);
    byteLen += b.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    byteLen += b.length;
  };
  const startObj = (id: number) => {
    offsets[id] = byteLen;
    pushStr(`${id} 0 obj\n`);
  };

  pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

  startObj(1);
  pushStr('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  startObj(2);
  pushStr('<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  startObj(3);
  pushStr(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wPt} ${hPt}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`);

  startObj(4);
  pushStr(`<< /Type /XObject /Subtype /Image /Width ${pxW} /Height ${pxH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`);
  pushBytes(jpegBytes);
  pushStr('\nendstream\nendobj\n');

  const content = `q\n${wPt} 0 0 ${hPt} 0 0 cm\n/Im0 Do\nQ\n`;
  startObj(5);
  pushStr(`<< /Length ${content.length} >>\nstream\n${content}endstream\nendobj\n`);

  const xrefOffset = byteLen;
  pushStr(`xref\n0 6\n0000000000 65535 f \n`);
  for (let id = 1; id <= 5; id += 1) {
    pushStr(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  const out = new Uint8Array(byteLen);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

/**
 * Encodes an RGBA pixel buffer as an uncompressed baseline RGB TIFF (little-endian)
 * with physical DPI resolution tags for ACS, Wiley, RSC, and Nature portals.
 */
export function buildTiffFromRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  dpi = 300,
): Uint8Array {
  const pixelBytes = width * height * 3;
  const ifdOffset = 8;
  const numTags = 11;
  const ifdSize = 2 + numTags * 12 + 4;
  const extraOffset = ifdOffset + ifdSize;
  const bpsOffset = extraOffset; // 6 bytes (3 * SHORT)
  const xResOffset = bpsOffset + 6; // 8 bytes (RATIONAL)
  const yResOffset = xResOffset + 8; // 8 bytes (RATIONAL)
  const stripOffset = yResOffset + 8;

  const totalSize = stripOffset + pixelBytes;
  const buf = new ArrayBuffer(totalSize);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);

  // Header: 'II' (little endian), magic 42, IFD offset
  bytes[0] = 0x49;
  bytes[1] = 0x49;
  view.setUint16(2, 42, true);
  view.setUint32(4, ifdOffset, true);

  let p = ifdOffset;
  view.setUint16(p, numTags, true);
  p += 2;

  const writeTag = (tag: number, type: number, count: number, value: number) => {
    view.setUint16(p, tag, true);
    view.setUint16(p + 2, type, true);
    view.setUint32(p + 4, count, true);
    if (type === 3 && count === 1) {
      view.setUint16(p + 8, value, true);
      view.setUint16(p + 10, 0, true);
    } else {
      view.setUint32(p + 8, value, true);
    }
    p += 12;
  };

  // Tags MUST be sorted ascending by tag ID
  writeTag(256, 4, 1, width); // ImageWidth
  writeTag(257, 4, 1, height); // ImageLength
  writeTag(258, 3, 3, bpsOffset); // BitsPerSample (8, 8, 8)
  writeTag(259, 3, 1, 1); // Compression = None
  writeTag(262, 3, 1, 2); // PhotometricInterpretation = RGB
  writeTag(273, 4, 1, stripOffset); // StripOffsets
  writeTag(277, 3, 1, 3); // SamplesPerPixel
  writeTag(278, 4, 1, height); // RowsPerStrip
  writeTag(279, 4, 1, pixelBytes); // StripByteCounts
  writeTag(282, 5, 1, xResOffset); // XResolution
  writeTag(283, 5, 1, yResOffset); // YResolution
  // Note: ResolutionUnit defaults to 2 (inch) in TIFF spec; X/Y tags in inches

  view.setUint32(p, 0, true); // Next IFD = 0

  // BitsPerSample = 8, 8, 8
  view.setUint16(bpsOffset, 8, true);
  view.setUint16(bpsOffset + 2, 8, true);
  view.setUint16(bpsOffset + 4, 8, true);

  // XResolution & YResolution rationals
  const safeDpi = Math.max(72, Math.round(dpi));
  view.setUint32(xResOffset, safeDpi, true);
  view.setUint32(xResOffset + 4, 1, true);
  view.setUint32(yResOffset, safeDpi, true);
  view.setUint32(yResOffset + 4, 1, true);

  // Copy RGB pixels (stripping alpha)
  let dst = stripOffset;
  for (let i = 0; i < rgba.length; i += 4) {
    bytes[dst] = rgba[i];
    bytes[dst + 1] = rgba[i + 1];
    bytes[dst + 2] = rgba[i + 2];
    dst += 3;
  }

  return bytes;
}

export interface BuildJcampInput {
  title: string;
  nucleus: NmrNucleus;
  frequencyMHz: number;
  solventLabel: string;
  spectrum: SimulatedSpectrum;
  nPoints?: number;
}

/**
 * Exports a simulated NMR spectrum in IUPAC JCAMP-DX 5.00 format (.jdx),
 * directly readable by MestReNova, Bruker TopSpin, NMRium, and ACD/Spectrus.
 */
export function buildNmrJcampDx(input: BuildJcampInput): string {
  const { title, nucleus, frequencyMHz, solventLabel, spectrum } = input;
  const ptsAsc = [...spectrum.points].sort((a, b) => a.x - b.x);
  const firstX = spectrum.maxPpm;
  const lastX = spectrum.minPpm;
  const nPoints = input.nPoints ?? (nucleus === '1H' ? 4096 : 8192);
  const deltaX = (lastX - firstX) / Math.max(1, nPoints - 1);

  const sampleAt = (x: number): number => {
    if (!ptsAsc.length) return 0;
    if (x <= ptsAsc[0].x) return ptsAsc[0].y;
    if (x >= ptsAsc[ptsAsc.length - 1].x) return ptsAsc[ptsAsc.length - 1].y;
    let lo = 0;
    let hi = ptsAsc.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (ptsAsc[mid].x <= x) lo = mid;
      else hi = mid;
    }
    const p0 = ptsAsc[lo];
    const p1 = ptsAsc[hi];
    const t = (x - p0.x) / Math.max(1e-9, p1.x - p0.x);
    return p0.y + t * (p1.y - p0.y);
  };

  const scaleY = 1_000_000;
  const lines: string[] = [
    `##TITLE=${(title || 'Radicraft NMR').replace(/[\r\n]+/g, ' ')}`,
    `##JCAMP-DX=5.00`,
    `##DATA TYPE=NMR SPECTRUM`,
    `##DATA CLASS=XYDATA`,
    `##ORIGIN=Radicraft NMR Simulator`,
    `##OWNER=Generated locally`,
    `##.OBSERVE NUCLEUS=${nucleus === '1H' ? '^1H' : nucleus === '19F' ? '^19F' : nucleus === '31P' ? '^31P' : '^13C'}`,
    `##.OBSERVE FREQUENCY=${frequencyMHz.toFixed(2)}`,
    `##.SOLVENT NAME=${solventLabel.replace(/₃/g, '3').replace(/₆/g, '6').replace(/₄/g, '4').replace(/₂/g, '2')}`,
    `##XUNITS=PPM`,
    `##YUNITS=ARBITRARY UNITS`,
    `##XFACTOR=1.0`,
    `##YFACTOR=${(1 / scaleY).toExponential(6)}`,
    `##FIRSTX=${firstX.toFixed(6)}`,
    `##LASTX=${lastX.toFixed(6)}`,
    `##DELTAX=${deltaX.toFixed(6)}`,
    `##NPOINTS=${nPoints}`,
    `##XYDATA=(X++(Y..Y))`,
  ];

  const perRow = 8;
  for (let i = 0; i < nPoints; i += perRow) {
    const xStart = firstX + i * deltaX;
    let row = xStart.toFixed(5);
    const end = Math.min(nPoints, i + perRow);
    for (let j = i; j < end; j += 1) {
      const yInt = Math.round(sampleAt(firstX + j * deltaX) * scaleY);
      row += ` ${yInt}`;
    }
    lines.push(row);
  }
  lines.push('##END=');
  return `${lines.join('\n')}\n`;
}

/**
 * Decodes a data:image/jpeg;base64,... URL into raw Uint8Array bytes.
 */
export function dataUrlToBytes(dataUrl: string): Uint8Array {
  const comma = dataUrl.indexOf(',');
  const b64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

export interface ParsedJcampSpectrum {
  title: string;
  nucleus?: NmrNucleus;
  frequencyMHz?: number;
  xUnits: string;
  minPpm: number;
  maxPpm: number;
  points: Array<{ x: number; y: number }>;
}

/**
 * Parses an experimental or simulated IUPAC JCAMP-DX (.jdx / .dx) NMR file.
 * Supports `(X++(Y..Y))` and `(XY..XY)` data blocks, Hz→ppm conversion when
 * `##.OBSERVE FREQUENCY=` is present, and normalizes `y` by max(|y|).
 */
export function parseJcampDx(text: string): ParsedJcampSpectrum | null {
  const lines = text.split(/\r?\n/);
  const headers = new Map<string, string>();
  let mode: 'none' | 'xpp' | 'xy' = 'none';
  const rawPts: Array<{ x: number; y: number }> = [];
  let firstX = NaN;
  let lastX = NaN;
  let deltaX = NaN;
  let nPoints = 0;
  let xFactor = 1;
  let yFactor = 1;
  let xUnits = 'PPM';
  let observeFreq = NaN;
  let title = '';
  let nucleus: NmrNucleus | undefined;

  const parseNum = (s: string): number => Number(s.trim().replace(/D/gi, 'E'));
  const flushHeaders = (key: string, val: string) => {
    headers.set(key, val);
    if (key === 'TITLE' && !title) title = val.trim();
    else if (key === 'XUNITS') xUnits = val.trim().toUpperCase();
    else if (key === 'FIRSTX') firstX = parseNum(val);
    else if (key === 'LASTX') lastX = parseNum(val);
    else if (key === 'DELTAX') deltaX = parseNum(val);
    else if (key === 'NPOINTS') nPoints = Math.round(parseNum(val));
    else if (key === 'XFACTOR') xFactor = parseNum(val) || 1;
    else if (key === 'YFACTOR') yFactor = parseNum(val) || 1;
    else if (key === '.OBSERVE FREQUENCY' || key === 'OBSERVE FREQUENCY') observeFreq = parseNum(val);
    else if (key === '.OBSERVE NUCLEUS' || key === 'OBSERVE NUCLEUS') {
      const up = val.toUpperCase();
      if (up.includes('13C')) nucleus = '13C';
      else if (up.includes('1H')) nucleus = '1H';
    }
  };

  const yValuesOnly: number[] = [];
  let xppStartX = NaN;
  let sawXppRowX = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('$$')) continue;
    if (line.startsWith('##')) {
      const eq = line.indexOf('=');
      if (eq < 0) continue;
      const key = line.slice(2, eq).trim().toUpperCase();
      const val = line.slice(eq + 1).trim();
      if (key === 'END') break;
      if (key === 'XYDATA') {
        const up = val.toUpperCase();
        if (up.includes('XY..XY') || up.includes('(X,Y)')) mode = 'xy';
        else mode = 'xpp';
        continue;
      }
      if (key === 'PEAK TABLE' && rawPts.length === 0 && yValuesOnly.length === 0) {
        mode = 'xy';
        continue;
      }
      if (mode !== 'none' && key !== 'XYDATA') mode = 'none';
      flushHeaders(key, val);
      continue;
    }

    if (mode === 'none') continue;
    const nums = line
      .split(/[\s,;]+/)
      .filter(Boolean)
      .map(parseNum)
      .filter((v) => Number.isFinite(v));
    if (nums.length === 0) continue;

    if (mode === 'xy') {
      for (let i = 0; i + 1 < nums.length; i += 2) {
        rawPts.push({ x: nums[i] * xFactor, y: nums[i + 1] * yFactor });
      }
    } else {
      // (X++(Y..Y)): first token on each row is X coordinate, rest are Y values
      if (nums.length >= 2) {
        const rowX = nums[0] * xFactor;
        if (!sawXppRowX) {
          xppStartX = rowX;
          sawXppRowX = true;
        }
        for (let i = 1; i < nums.length; i += 1) {
          rawPts.push({ x: rowX + (i - 1) * (Number.isFinite(deltaX) ? deltaX : 0), y: nums[i] * yFactor });
        }
        // Track fallback uniform Y stream if deltaX wasn't given
        for (let i = 1; i < nums.length; i += 1) yValuesOnly.push(nums[i] * yFactor);
      } else {
        yValuesOnly.push(nums[0] * yFactor);
      }
    }
  }

  let pts: Array<{ x: number; y: number }> = rawPts;
  if (mode === 'xpp' && !Number.isFinite(deltaX) && yValuesOnly.length >= 2) {
    const start = Number.isFinite(firstX) ? firstX : xppStartX;
    const end = Number.isFinite(lastX) ? lastX : start + (yValuesOnly.length - 1);
    const step = (end - start) / Math.max(1, yValuesOnly.length - 1);
    pts = yValuesOnly.map((y, idx) => ({ x: start + idx * step, y }));
  } else if (pts.length === 0 && yValuesOnly.length >= 2 && Number.isFinite(firstX) && Number.isFinite(lastX)) {
    const step = (lastX - firstX) / Math.max(1, yValuesOnly.length - 1);
    pts = yValuesOnly.map((y, idx) => ({ x: firstX + idx * step, y }));
  } else if (pts.length > 1 && Number.isFinite(firstX) && Number.isFinite(lastX) && !Number.isFinite(deltaX)) {
    // Recompute uniform x coordinates when file had rows without DELTAX
    const step = (lastX - firstX) / Math.max(1, (nPoints || pts.length) - 1);
    pts = pts.map((p, idx) => ({ x: firstX + idx * step, y: p.y }));
  }

  if (pts.length < 2) return null;

  // Convert Hz to ppm if needed and observe frequency is known
  const convertHz = xUnits === 'HZ' && Number.isFinite(observeFreq) && observeFreq > 0;
  const converted = convertHz
    ? pts.map((p) => ({ x: p.x / observeFreq, y: p.y }))
    : pts;

  // Downsample gently if massive experimental FID/spectrum (> 4000 pts) to keep SVG fast
  const maxOut = 3200;
  let sampled = converted;
  if (converted.length > maxOut) {
    const stride = Math.ceil(converted.length / maxOut);
    sampled = [];
    for (let i = 0; i < converted.length; i += stride) {
      let best = converted[i];
      const end = Math.min(converted.length, i + stride);
      for (let j = i + 1; j < end; j += 1) {
        if (Math.abs(converted[j].y) > Math.abs(best.y)) best = converted[j];
      }
      sampled.push(best);
    }
  }

  const maxAbsY = Math.max(1e-12, ...sampled.map((p) => Math.abs(p.y)));
  const normPts = sampled
    .map((p) => ({ x: p.x, y: p.y / maxAbsY }))
    .sort((a, b) => a.x - b.x);

  return {
    title: title || 'Experimental',
    nucleus,
    frequencyMHz: Number.isFinite(observeFreq) ? observeFreq : undefined,
    xUnits: convertHz ? 'PPM' : xUnits,
    minPpm: normPts[0].x,
    maxPpm: normPts[normPts.length - 1].x,
    points: normPts,
  };
}
