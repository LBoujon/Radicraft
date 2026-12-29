// Injects a standard PNG pHYs chunk with physical DPI metadata so Word, PowerPoint,
// LaTeX, and Illustrator place exported PNGs at their exact physical journal dimensions.

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export async function injectPngDpi(blob: Blob, dpi: number): Promise<Blob> {
  if (!Number.isFinite(dpi) || dpi <= 0) return blob;
  const src = new Uint8Array(await blob.arrayBuffer());
  // Verify PNG signature (8 bytes) + IHDR chunk (25 bytes = 4 len + 4 type + 13 data + 4 crc)
  if (src.length < 33 || src[0] !== 0x89 || src[1] !== 0x50 || src[2] !== 0x4e || src[3] !== 0x47) {
    return blob;
  }
  const ppm = Math.round(dpi / 0.0254); // pixels per meter
  const chunk = new Uint8Array(21); // 4 len + 4 type + 9 data + 4 crc
  const view = new DataView(chunk.buffer);
  view.setUint32(0, 9, false); // data length = 9
  chunk[4] = 0x70; // 'p'
  chunk[5] = 0x48; // 'H'
  chunk[6] = 0x59; // 'Y'
  chunk[7] = 0x73; // 's'
  view.setUint32(8, ppm, false);  // X pixels per unit
  view.setUint32(12, ppm, false); // Y pixels per unit
  chunk[16] = 1;                  // unit = meter
  view.setUint32(17, crc32(chunk.subarray(4, 17)), false);

  const insertAt = 33; // right after PNG signature (8) + IHDR (25)
  const out = new Uint8Array(src.length + chunk.length);
  out.set(src.subarray(0, insertAt), 0);
  out.set(chunk, insertAt);
  out.set(src.subarray(insertAt), insertAt + chunk.length);
  return new Blob([out], { type: 'image/png' });
}
