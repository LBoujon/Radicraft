import type { Drawing } from '../types.ts';
import { crc32 } from './pngDpi.ts';

export const RADICRAFT_PNG_KEYWORD = 'RadicraftDrawing';
export const RADICRAFT_META_VERSION = 1;
/** Soft size limit (bytes) above which callers may warn the user about embedded metadata. */
export const RADICRAFT_META_WARN_BYTES = 512 * 1024;

export interface RadicraftMetaPayload {
  v: number;
  app: 'Radicraft';
  drawing: Drawing;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function hasPngSignature(bytes: Uint8Array): boolean {
  if (bytes.length < 33) return false;
  for (let i = 0; i < PNG_SIGNATURE.length; i += 1) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return false;
  }
  return true;
}

function isValidDrawing(value: unknown): value is Drawing {
  if (!value || typeof value !== 'object') return false;
  const d = value as Record<string, unknown>;
  return Array.isArray(d.atoms) && Array.isArray(d.bonds) && Array.isArray(d.notes);
}

export function serializeDrawingPayload(drawing: Drawing): { json: string; byteLength: number } {
  const payload: RadicraftMetaPayload = {
    v: RADICRAFT_META_VERSION,
    app: 'Radicraft',
    drawing,
  };
  const json = JSON.stringify(payload);
  const byteLength = new TextEncoder().encode(json).length;
  return { json, byteLength };
}

function parseDrawingPayload(rawJson: string): Drawing | null {
  try {
    const parsed = JSON.parse(rawJson) as unknown;
    if (!parsed || typeof parsed !== 'object') return null;
    const obj = parsed as Record<string, unknown>;
    if (obj.app === 'Radicraft' && isValidDrawing(obj.drawing)) {
      return obj.drawing;
    }
    if (isValidDrawing(obj)) return obj;
    return null;
  } catch {
    return null;
  }
}

/**
 * Build a PNG iTXt chunk carrying UTF-8 uncompressed JSON under RADICRAFT_PNG_KEYWORD.
 * Layout: keyword + 0x00 + compressionFlag(0) + compressionMethod(0) + langTag("") + 0x00 + translatedKeyword("") + 0x00 + utf8Text
 */
function buildITxtChunk(keyword: string, text: string): Uint8Array {
  const enc = new TextEncoder();
  const keyBytes = enc.encode(keyword);
  const textBytes = enc.encode(text);
  const dataLen = keyBytes.length + 5 + textBytes.length;
  const chunk = new Uint8Array(12 + dataLen);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, dataLen, false);
  chunk[4] = 0x69; // 'i'
  chunk[5] = 0x54; // 'T'
  chunk[6] = 0x58; // 'X'
  chunk[7] = 0x74; // 't'
  let p = 8;
  chunk.set(keyBytes, p);
  p += keyBytes.length;
  chunk[p++] = 0; // null separator after keyword
  chunk[p++] = 0; // compression flag (uncompressed)
  chunk[p++] = 0; // compression method
  chunk[p++] = 0; // language tag terminator
  chunk[p++] = 0; // translated keyword terminator
  chunk.set(textBytes, p);
  view.setUint32(8 + dataLen, crc32(chunk.subarray(4, 8 + dataLen)), false);
  return chunk;
}

/** Embed an editable Radicraft Drawing JSON inside a PNG as an iTXt chunk (right after IHDR). */
export function injectPngDrawingBytes(src: Uint8Array, drawing: Drawing): Uint8Array {
  if (!hasPngSignature(src)) return src;
  const { json } = serializeDrawingPayload(drawing);
  const chunk = buildITxtChunk(RADICRAFT_PNG_KEYWORD, json);
  const insertAt = 33; // 8-byte signature + 25-byte IHDR
  const out = new Uint8Array(src.length + chunk.length);
  out.set(src.subarray(0, insertAt), 0);
  out.set(chunk, insertAt);
  out.set(src.subarray(insertAt), insertAt + chunk.length);
  return out;
}

export async function injectPngDrawing(blob: Blob, drawing: Drawing): Promise<Blob> {
  const src = new Uint8Array(await blob.arrayBuffer());
  const out = injectPngDrawingBytes(src, drawing);
  return out === src ? blob : new Blob([out as BlobPart], { type: 'image/png' });
}

/** Extract an embedded Radicraft Drawing JSON from PNG iTXt/tEXt chunks (returns null if absent). */
export function extractPngDrawingBytes(src: Uint8Array): Drawing | null {
  if (!hasPngSignature(src)) return null;
  const view = new DataView(src.buffer, src.byteOffset, src.byteLength);
  const dec = new TextDecoder('utf-8');
  const keyBytes = new TextEncoder().encode(RADICRAFT_PNG_KEYWORD);
  let offset = 8;
  while (offset + 12 <= src.length) {
    const len = view.getUint32(offset, false);
    const type = String.fromCharCode(src[offset + 4], src[offset + 5], src[offset + 6], src[offset + 7]);
    const dataStart = offset + 8;
    const dataEnd = dataStart + len;
    if (dataEnd + 4 > src.length) break;
    if (type === 'iTXt' || type === 'tEXt') {
      if (len > keyBytes.length + 1 && src[dataStart + keyBytes.length] === 0) {
        let matches = true;
        for (let i = 0; i < keyBytes.length; i += 1) {
          if (src[dataStart + i] !== keyBytes[i]) {
            matches = false;
            break;
          }
        }
        if (matches) {
          if (type === 'tEXt') {
            const text = dec.decode(src.subarray(dataStart + keyBytes.length + 1, dataEnd));
            return parseDrawingPayload(text);
          }
          // iTXt: skip compressionFlag, compressionMethod, langTag\0, translatedKeyword\0
          let p = dataStart + keyBytes.length + 1;
          const compFlag = src[p++];
          p += 1; // compressionMethod
          if (compFlag === 0) {
            while (p < dataEnd && src[p] !== 0) p += 1;
            p += 1; // end langTag
            while (p < dataEnd && src[p] !== 0) p += 1;
            p += 1; // end translatedKeyword
            if (p <= dataEnd) {
              const text = dec.decode(src.subarray(p, dataEnd));
              return parseDrawingPayload(text);
            }
          }
        }
      }
    }
    if (type === 'IEND') break;
    offset = dataEnd + 4;
  }
  return null;
}

export async function extractPngDrawing(file: Blob): Promise<Drawing | null> {
  return extractPngDrawingBytes(new Uint8Array(await file.arrayBuffer()));
}

function escapeXmlText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function unescapeXmlText(text: string): string {
  return text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

/** Embed an editable Radicraft Drawing JSON inside an SVG <metadata> element. */
export function injectSvgDrawing(svgText: string, drawing: Drawing): string {
  const { json } = serializeDrawingPayload(drawing);
  const tag = `<metadata id="radicraft-drawing" data-app="Radicraft" data-version="${RADICRAFT_META_VERSION}">${escapeXmlText(json)}</metadata>`;
  const closeIdx = svgText.lastIndexOf('</svg>');
  if (closeIdx === -1) return svgText;
  return `${svgText.slice(0, closeIdx)}${tag}${svgText.slice(closeIdx)}`;
}

/** Extract an embedded Radicraft Drawing JSON from an SVG <metadata id="radicraft-drawing"> element. */
export function extractSvgDrawing(svgText: string): Drawing | null {
  const m = svgText.match(/<metadata\b[^>]*\bid=["']radicraft-drawing["'][^>]*>([\s\S]*?)<\/metadata>/i);
  if (!m) return null;
  const raw = m[1].trim();
  if (!raw) return null;
  return parseDrawingPayload(unescapeXmlText(raw));
}

/**
 * Embed an editable Radicraft Drawing JSON inside a CDXML XML comment.
 * Comments are ignored by ChemDraw / DTD validators while remaining 100% lossless in Radicraft.
 * Escapes "--" as "\u002d\u002d" so the JSON is always valid inside XML comments.
 */
export function injectCdxmlDrawing(cdxmlText: string, drawing: Drawing): string {
  const { json } = serializeDrawingPayload(drawing);
  const safeJson = json.replace(/--/g, '\\u002d\\u002d');
  const comment = `<!-- radicraft-drawing:${safeJson} -->`;
  const closeIdx = cdxmlText.lastIndexOf('</CDXML>');
  if (closeIdx === -1) return `${cdxmlText}\n${comment}\n`;
  return `${cdxmlText.slice(0, closeIdx)}${comment}\n${cdxmlText.slice(closeIdx)}`;
}

/** Extract an embedded Radicraft Drawing JSON from a CDXML XML comment. */
export function extractCdxmlDrawing(cdxmlText: string): Drawing | null {
  const m = cdxmlText.match(/<!--\s*radicraft-drawing:([\s\S]*?)-->/);
  if (!m) return null;
  const raw = m[1].trim();
  if (!raw) return null;
  return parseDrawingPayload(raw);
}
