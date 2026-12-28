import type { Atom, Bond, Drawing, Note } from '../types';
import { Z_TO_ELEMENT } from '../chemistry/elements';

export function parseCdxml(xmlText: string): Drawing {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Archivo CDXML inválido.');
  const scale = 54 / 14.4;
  const rawNodes = Array.from(doc.querySelectorAll('n'));
  if (!rawNodes.length) throw new Error('No se encontraron átomos en el archivo CDXML.');
  const idMap = new Map<string, string>();
  const coords = rawNodes.map((n) => {
    const [xs, ys] = (n.getAttribute('p') ?? '0 0').trim().split(/\s+/);
    return { x: parseFloat(xs) || 0, y: parseFloat(ys) || 0 };
  });
  const cx = coords.reduce((s, p) => s + p.x, 0) / coords.length;
  const cy = coords.reduce((s, p) => s + p.y, 0) / coords.length;
  const atoms: Atom[] = rawNodes.map((n, i) => {
    const cid = n.getAttribute('id') ?? String(i);
    const nid = `cdx_${i}_${Math.random().toString(36).slice(2, 6)}`;
    idMap.set(cid, nid);
    const z = parseInt(n.getAttribute('Element') ?? '', 10);
    const textEl = n.querySelector('t')?.textContent?.trim();
    const element = Number.isInteger(z) && Z_TO_ELEMENT[z] ? Z_TO_ELEMENT[z] : textEl || 'C';
    const charge = parseInt(n.getAttribute('Charge') ?? '0', 10) || undefined;
    return {
      id: nid,
      x: 450 + (coords[i].x - cx) * scale,
      y: 270 + (coords[i].y - cy) * scale,
      element,
      ...(charge ? { charge } : {}),
    };
  });
  const bonds: Bond[] = Array.from(doc.querySelectorAll('b')).flatMap((b, i) => {
    const a = idMap.get(b.getAttribute('B') ?? '');
    const end = idMap.get(b.getAttribute('E') ?? '');
    if (!a || !end) return [];
    const order = b.getAttribute('Order');
    const disp = b.getAttribute('Display') ?? '';
    let kind = 'single';
    if (disp.includes('Wedge') && disp.includes('Hash')) kind = 'hash';
    else if (disp.includes('Wedge')) kind = 'wedge';
    else if (disp.includes('Wavy')) kind = 'wavy';
    else if (order === '2') kind = 'double';
    else if (order === '3') kind = 'triple';
    else if (order === '1.5') kind = 'aromatic';
    return [{ id: `cdxb_${i}_${Math.random().toString(36).slice(2, 6)}`, a, b: end, kind }];
  });
  // Import top-level text notes (outside <n>)
  const notes: Note[] = [];
  Array.from(doc.querySelectorAll('page > t')).forEach((t, i) => {
    const txt = t.textContent?.trim();
    const pAttr = t.getAttribute('p');
    if (!txt || !pAttr) return;
    const [xs, ys] = pAttr.trim().split(/\s+/);
    const tx = parseFloat(xs), ty = parseFloat(ys);
    if (Number.isFinite(tx) && Number.isFinite(ty)) {
      notes.push({
        id: `cdxt_${i}_${Math.random().toString(36).slice(2, 6)}`,
        x: 450 + (tx - cx) * scale,
        y: 270 + (ty - cy) * scale,
        kind: 'text',
        text: txt,
      });
    }
  });
  return { atoms, bonds, notes };
}
