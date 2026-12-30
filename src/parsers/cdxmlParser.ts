import type { Atom, Bond, Drawing, Note, NoteKind } from '../types';
import { Z_TO_ELEMENT } from '../chemistry/elements.ts';
import { extractCdxmlDrawing } from '../export/radicraftMeta.ts';

interface SimpleTag {
  attrs: Record<string, string>;
  text: string;
}

function unescapeXml(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function parseAttrs(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([A-Za-z_][\w:.-]*)\s*=\s*"([^"]*)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    attrs[m[1]] = unescapeXml(m[2]);
  }
  return attrs;
}

function mapBondKind(order: string, disp: string): { kind: string; reverse: boolean } {
  const reverse = disp === 'WedgeEnd' || disp === 'WedgedHashEnd' || disp === 'HollowWedgeEnd';
  if (disp.includes('HollowWedge')) return { kind: 'hollow_wedge', reverse };
  if (disp.includes('Wedge') && disp.includes('Hash')) return { kind: 'hash', reverse };
  if (disp.includes('Wedge')) return { kind: 'wedge', reverse };
  if (disp.includes('Wavy') && order === '2') return { kind: 'crossed_double', reverse: false };
  if (disp.includes('Wavy')) return { kind: 'wavy', reverse: false };
  if (disp.includes('Bold')) return { kind: 'bold', reverse: false };
  if (order === '2') return { kind: 'double', reverse: false };
  if (order === '3') return { kind: 'triple', reverse: false };
  if (order === '4') return { kind: 'quadruple', reverse: false };
  if (order === '2.5') return { kind: 'partial_2_5', reverse: false };
  if (order === '1.5') return { kind: 'aromatic', reverse: false };
  if (order === '0.5') return { kind: 'partial_0_5', reverse: false };
  if (order === 'dative') return { kind: disp.includes('Dash') ? 'dative_dashed' : 'dative', reverse: false };
  if (order === 'hydrogen') return { kind: 'hbond', reverse: false };
  return { kind: 'single', reverse: false };
}

function inferArrowKind(attrs: Record<string, string>): NoteKind {
  const explicit = attrs.RadicraftKind as NoteKind | undefined;
  if (explicit) return explicit;
  if (attrs.NoGo && attrs.NoGo !== 'None') return 'no_reaction';
  if (attrs.EquilibriumRatio) return 'equilibrium';
  if (attrs.ArrowheadHead === 'Full' && attrs.ArrowheadTail === 'Full') return 'resonance';
  if (attrs.LineType === 'Dashed') return 'dashed_arrow';
  if (attrs.LineType === 'Bold') return 'retro';
  if (attrs.Dipole === 'yes') return 'dipole_arrow';
  return 'arrow';
}

function extractTagsFromXml(xmlText: string): {
  nodes: SimpleTag[];
  bonds: SimpleTag[];
  texts: SimpleTag[];
  arrows: SimpleTag[];
  graphics: SimpleTag[];
} {
  if (typeof DOMParser !== 'undefined') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error('Archivo CDXML inválido.');
    const toTag = (el: Element): SimpleTag => {
      const attrs: Record<string, string> = {};
      for (const a of Array.from(el.attributes)) attrs[a.name] = a.value;
      return { attrs, text: el.textContent?.trim() ?? '' };
    };
    const hasAncestorNode = (el: Element): boolean => {
      let p = el.parentElement;
      while (p) {
        if (p.tagName.toLowerCase() === 'n') return true;
        p = p.parentElement;
      }
      return false;
    };
    return {
      nodes: Array.from(doc.querySelectorAll('n'))
        .filter((el) => !hasAncestorNode(el))
        .map((el) => {
          const t = toTag(el);
          const childT = Array.from(el.children).find((c) => c.tagName.toLowerCase() === 't');
          if (childT) t.text = childT.textContent?.trim() ?? '';
          return t;
        }),
      bonds: Array.from(doc.querySelectorAll('b'))
        .filter((el) => !hasAncestorNode(el))
        .map(toTag),
      texts: Array.from(doc.querySelectorAll('page > t')).map(toTag),
      arrows: Array.from(doc.querySelectorAll('arrow')).map(toTag),
      graphics: Array.from(doc.querySelectorAll('graphic')).map(toTag),
    };
  }

  // Lightweight pure-TS XML fallback for Node unit tests
  if (!xmlText.includes('<CDXML')) throw new Error('Archivo CDXML inválido.');
  // Strip nested <n ...>...</n> inner contents (abbreviated group fragments like Ph, Boc)
  // so only top-level atoms/bonds are extracted, matching the DOMParser path.
  const extractTopLevelNodesAndBonds = (src: string): { nodes: SimpleTag[]; bonds: SimpleTag[] } => {
    const nodes: SimpleTag[] = [];
    const bonds: SimpleTag[] = [];
    const tokRe = /<(\/?)(n|b|t)\b([^>]*?)(\/?)>/g;
    let nodeDepth = 0;
    let curNode: SimpleTag | null = null;
    let inDirectT = false;
    let tStart = 0;
    let m: RegExpExecArray | null;
    while ((m = tokRe.exec(src)) !== null) {
      const isClose = m[1] === '/';
      const tag = m[2];
      const attrStr = m[3];
      const selfClose = m[4] === '/';
      if (tag === 'n') {
        if (isClose) {
          nodeDepth = Math.max(0, nodeDepth - 1);
          if (nodeDepth === 0 && curNode) {
            nodes.push(curNode);
            curNode = null;
          }
        } else {
          if (nodeDepth === 0) {
            const nt: SimpleTag = { attrs: parseAttrs(attrStr), text: '' };
            if (selfClose) nodes.push(nt);
            else curNode = nt;
          }
          if (!selfClose) nodeDepth += 1;
        }
      } else if (tag === 'b') {
        if (!isClose && nodeDepth === 0) {
          bonds.push({ attrs: parseAttrs(attrStr), text: '' });
        }
      } else if (tag === 't') {
        if (nodeDepth === 1 && curNode) {
          if (!isClose && !selfClose) {
            inDirectT = true;
            tStart = tokRe.lastIndex;
          } else if (isClose && inDirectT) {
            const rawInner = src.slice(tStart, m.index);
            curNode.text = unescapeXml(rawInner.replace(/<[^>]+>/g, '').trim());
            inDirectT = false;
          }
        }
      }
    }
    return { nodes, bonds };
  };
  const findSelfOrPaired = (tag: string): SimpleTag[] => {
    const out: SimpleTag[] = [];
    const re = new RegExp(`<${tag}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${tag}>)`, 'g');
    let m: RegExpExecArray | null;
    while ((m = re.exec(xmlText)) !== null) {
      const body = m[2] ?? '';
      const stripped = unescapeXml(body.replace(/<[^>]+>/g, '').trim());
      out.push({ attrs: parseAttrs(m[1]), text: stripped });
    }
    return out;
  };
  const pageMatch = xmlText.match(/<page\b[^>]*>([\s\S]*?)<\/page>/);
  const pageInner = (pageMatch ? pageMatch[1] : xmlText).replace(/<fragment\b[\s\S]*?<\/fragment>/g, '');
  const texts: SimpleTag[] = [];
  const tRe = /<t\b([^>]*?)>([\s\S]*?)<\/t>/g;
  let tm: RegExpExecArray | null;
  while ((tm = tRe.exec(pageInner)) !== null) {
    texts.push({ attrs: parseAttrs(tm[1]), text: unescapeXml(tm[2].replace(/<[^>]+>/g, '').trim()) });
  }
  const { nodes, bonds } = extractTopLevelNodesAndBonds(xmlText);
  return {
    nodes,
    bonds,
    texts,
    arrows: findSelfOrPaired('arrow'),
    graphics: findSelfOrPaired('graphic'),
  };
}

function remapDrawingIds(drawing: Drawing): Drawing {
  const nonce = Math.random().toString(36).slice(2, 6);
  const atomIdMap = new Map<string, string>();
  const atoms: Atom[] = drawing.atoms.map((a, i) => {
    const nid = `cdx_a_${i}_${nonce}`;
    atomIdMap.set(a.id, nid);
    return { ...a, id: nid };
  });
  const bonds: Bond[] = drawing.bonds.flatMap((b, i) => {
    const a = atomIdMap.get(b.a);
    const end = atomIdMap.get(b.b);
    if (!a || !end) return [];
    return [{ ...b, id: `cdx_b_${i}_${nonce}`, a, b: end }];
  });
  const notes: Note[] = drawing.notes.map((n, i) => ({
    ...n,
    id: `cdx_n_${i}_${nonce}`,
  }));
  return { atoms, bonds, notes };
}

export function parseCdxml(xmlText: string): Drawing {
  const embedded = extractCdxmlDrawing(xmlText);
  if (embedded) return remapDrawingIds(embedded);

  const { nodes: rawNodes, bonds: rawBonds, texts: rawTexts, arrows: rawArrows, graphics: rawGraphics } =
    extractTagsFromXml(xmlText);
  if (!rawNodes.length) throw new Error('No se encontraron átomos en el archivo CDXML.');
  const scale = 54 / 14.4;
  const idMap = new Map<string, string>();
  const coords = rawNodes.map((n) => {
    const [xs, ys] = (n.attrs.p ?? '0 0').trim().split(/\s+/);
    return { x: parseFloat(xs) || 0, y: parseFloat(ys) || 0 };
  });
  const cx = coords.reduce((s, p) => s + p.x, 0) / coords.length;
  const cy = coords.reduce((s, p) => s + p.y, 0) / coords.length;

  const atoms: Atom[] = rawNodes.map((n, i) => {
    const cid = n.attrs.id ?? String(i);
    const nid = `cdx_${i}_${Math.random().toString(36).slice(2, 6)}`;
    idMap.set(cid, nid);
    const z = parseInt(n.attrs.Element ?? '', 10);
    const element = Number.isInteger(z) && Z_TO_ELEMENT[z] ? Z_TO_ELEMENT[z] : n.text || 'C';
    const charge = parseInt(n.attrs.Charge ?? '0', 10) || undefined;
    return {
      id: nid,
      x: 450 + (coords[i].x - cx) * scale,
      y: 270 + (coords[i].y - cy) * scale,
      element,
      ...(charge ? { charge } : {}),
    };
  });

  const bonds: Bond[] = rawBonds.flatMap((b, i) => {
    const a = idMap.get(b.attrs.B ?? '');
    const end = idMap.get(b.attrs.E ?? '');
    if (!a || !end) return [];
    const { kind, reverse } = mapBondKind(b.attrs.Order ?? '', b.attrs.Display ?? '');
    return [{
      id: `cdxb_${i}_${Math.random().toString(36).slice(2, 6)}`,
      a: reverse ? end : a,
      b: reverse ? a : end,
      kind,
    }];
  });

  const notes: Note[] = [];
  rawTexts.forEach((t, i) => {
    const txt = t.text;
    const pAttr = t.attrs.p;
    if (!txt || !pAttr) return;
    const [xs, ys] = pAttr.trim().split(/\s+/);
    const tx = parseFloat(xs);
    const ty = parseFloat(ys);
    if (!Number.isFinite(tx) || !Number.isFinite(ty)) return;
    const justification = t.attrs.Justification;
    const textAlign: Note['textAlign'] =
      justification === 'Center' ? 'middle' : justification === 'Right' ? 'end' : justification === 'Left' ? 'start' : undefined;
    const fontSize = t.attrs.RadicraftFontSize ? Number(t.attrs.RadicraftFontSize) : undefined;
    notes.push({
      id: `cdxt_${i}_${Math.random().toString(36).slice(2, 6)}`,
      x: 450 + (tx - cx) * scale,
      y: 270 + (ty - cy) * scale,
      kind: t.attrs.RadicraftKind === 'plus' || txt === '+' ? 'plus' : 'text',
      text: txt,
      ...(Number.isFinite(fontSize) && fontSize! > 0 ? { fontSize } : {}),
      ...(textAlign ? { textAlign } : {}),
      ...(t.attrs.RadicraftColor ? { color: t.attrs.RadicraftColor } : {}),
    });
  });

  rawArrows.forEach((ar, i) => {
    const tail = ar.attrs.Tail3D;
    const head = ar.attrs.Head3D;
    let x1 = 0;
    let y1 = 0;
    let x2 = 0;
    let y2 = 0;
    if (tail && head) {
      const [txs, tys] = tail.trim().split(/\s+/);
      const [hxs, hys] = head.trim().split(/\s+/);
      x1 = parseFloat(txs) || 0;
      y1 = parseFloat(tys) || 0;
      x2 = parseFloat(hxs) || 0;
      y2 = parseFloat(hys) || 0;
    } else if (ar.attrs.BoundingBox) {
      const [bx1, by1, bx2, by2] = ar.attrs.BoundingBox.trim().split(/\s+/).map(Number);
      x1 = bx1 || 0;
      y1 = by1 || 0;
      x2 = bx2 || 0;
      y2 = by2 || 0;
    } else {
      return;
    }
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const width = Math.max(24, Math.hypot(x2 - x1, y2 - y1) * scale);
    const angle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
    notes.push({
      id: `cdxa_${i}_${Math.random().toString(36).slice(2, 6)}`,
      x: 450 + (mx - cx) * scale,
      y: 270 + (my - cy) * scale,
      width,
      angle,
      kind: inferArrowKind(ar.attrs),
    });
  });

  rawGraphics.forEach((g, i) => {
    if (g.attrs.GraphicType !== 'Bracket' || !g.attrs.BoundingBox) return;
    const [x1, y1, x2, y2] = g.attrs.BoundingBox.trim().split(/\s+/).map(Number);
    if (![x1, y1, x2, y2].every(Number.isFinite)) return;
    const kind: NoteKind =
      g.attrs.RadicraftKind === 'polymer' || g.attrs.BracketUsage === 'GenericPolymer'
        ? 'polymer'
        : 'bracket';
    notes.push({
      id: `cdxg_${i}_${Math.random().toString(36).slice(2, 6)}`,
      x: 450 + ((x1 + x2) / 2 - cx) * scale,
      y: 270 + ((y1 + y2) / 2 - cy) * scale,
      width: Math.abs(x2 - x1) * scale,
      height: Math.abs(y2 - y1) * scale,
      kind,
      ...(g.attrs.Label ? { text: g.attrs.Label } : {}),
    });
  });

  return { atoms, bonds, notes };
}
