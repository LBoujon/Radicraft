import type { DocumentStyle, Drawing, Note } from '../types';
import { ATOMIC_NUMBERS } from '../chemistry/elements';
import { PX_PER_PT, documentPresets, getStyleMetrics, pxToPt } from '../appConfig';
import { injectCdxmlDrawing } from './radicraftMeta';

function resolveCdxmlFontName(fontCss: string): string {
  const lower = fontCss.toLowerCase();
  if (lower.includes('times')) return 'Times New Roman';
  if (lower.includes('helvetica') && !lower.startsWith('arial')) return 'Helvetica';
  if (lower.includes('inter')) return 'Arial';
  return 'Arial';
}

function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const ARROW_NOTE_KINDS = new Set<Note['kind']>([
  'arrow',
  'hv_arrow',
  'dashed_arrow',
  'equilibrium',
  'equilibrium_fwd',
  'resonance',
  'retro',
  'no_reaction',
  'dipole_arrow',
]);

function arrowTypeAttr(kind: Note['kind']): string {
  if (kind === 'equilibrium' || kind === 'equilibrium_fwd') return ' ArrowheadType="Full" EquilibriumRatio="100"';
  if (kind === 'resonance') return ' ArrowheadHead="Full" ArrowheadTail="Full"';
  if (kind === 'retro') return ' ArrowheadType="Full" LineType="Bold"';
  if (kind === 'no_reaction') return ' ArrowheadType="Full" NoGo="Cross"';
  if (kind === 'dashed_arrow') return ' ArrowheadType="Full" LineType="Dashed"';
  if (kind === 'dipole_arrow') return ' ArrowheadType="Full" Dipole="yes"';
  return ' ArrowheadHead="Full"';
}

// ChemDraw CDXML export with exact editorial stylesheet metrics, reaction arrows, brackets, and annotations
export function exportCdxml(drawing: Drawing, style: DocumentStyle = documentPresets[0]): string {
  const idMap = new Map<string, number>();
  let nextId = 10;
  drawing.atoms.forEach((a) => { idMap.set(a.id, nextId); nextId += 1; });

  const metrics = getStyleMetrics(style);
  const scale = 1 / PX_PER_PT; // Exact canvas px -> physical pt (54 px = 14.4 pt)
  const bondLenPt = pxToPt(metrics.bondLength).toFixed(2);
  const lineWidthPt = pxToPt(metrics.bondWidth).toFixed(2);
  const boldWidthPt = pxToPt(metrics.boldWidth).toFixed(2);
  const hashSpacingPt = pxToPt(metrics.hashSpacing).toFixed(2);
  const marginWidthPt = pxToPt(metrics.marginWidth).toFixed(2);
  const labelSizePt = pxToPt(style.labelSize).toFixed(1).replace(/\.0$/, '');
  const bondSpacingPct = String(Math.round(style.doubleGap));
  const fontName = resolveCdxmlFontName(style.font);
  const labelFace = metrics.fontWeight >= 600 ? '97' : '96'; // 96 = formula, 97 = formula + bold

  const nodesXml = drawing.atoms.map((a) => {
    const cid = idMap.get(a.id)!;
    const x = (a.x * scale).toFixed(2);
    const y = (a.y * scale).toFixed(2);
    const z = ATOMIC_NUMBERS[a.element];
    const elAttr = a.element !== 'C' && z ? ` Element="${z}"` : '';
    const chargeAttr = a.charge ? ` Charge="${a.charge}"` : '';
    const labelXml = a.element !== 'C'
      ? `<t p="${x} ${y}" Justification="Center"><s font="3" size="${labelSizePt}" face="${labelFace}">${escapeXml(a.element)}</s></t>`
      : '';
    return `      <n id="${cid}" p="${x} ${y}"${elAttr}${chargeAttr}>${labelXml}</n>`;
  }).join('\n');

  const bondsXml = drawing.bonds.map((b) => {
    const bid = nextId; nextId += 1;
    const begin = idMap.get(b.a);
    const end = idMap.get(b.b);
    if (!begin || !end) return '';
    const orderAttr =
      b.kind === 'double' || b.kind === 'crossed_double' ? ' Order="2"'
      : b.kind === 'triple' ? ' Order="3"'
      : b.kind === 'quadruple' ? ' Order="4"'
      : b.kind === 'aromatic' || b.kind === 'partial_1_5' ? ' Order="1.5"'
      : b.kind === 'partial_2_5' ? ' Order="2.5"'
      : b.kind === 'partial_0_5' ? ' Order="0.5"'
      : b.kind === 'dative' || b.kind === 'dative_dashed' ? ' Order="dative"'
      : b.kind === 'hbond' ? ' Order="hydrogen"'
      : '';
    const dispAttr =
      b.kind === 'wedge' ? ' Display="WedgeBegin"'
      : b.kind === 'hollow_wedge' ? ' Display="HollowWedgeBegin"'
      : b.kind === 'hash' ? ' Display="WedgedHashBegin"'
      : b.kind === 'wavy' ? ' Display="Wavy"'
      : b.kind === 'bold' ? ' Display="Bold"'
      : b.kind === 'crossed_double' ? ' Display="Wavy"'
      : b.kind === 'partial_0_5' || b.kind === 'dative_dashed' ? ' Display="Dash"'
      : '';
    return `      <b id="${bid}" B="${begin}" E="${end}"${orderAttr}${dispAttr}/>`;
  }).filter(Boolean).join('\n');

  const textsXml = drawing.notes
    .filter((n) => (n.kind === 'text' || n.kind === 'latex' || n.kind === 'plus') && (n.kind === 'plus' || n.text))
    .map((n) => {
      const tid = nextId; nextId += 1;
      const x = (n.x * scale).toFixed(2);
      const y = (n.y * scale).toFixed(2);
      const rawText = n.kind === 'plus' ? '+' : (n.text ?? '');
      const noteSize = n.fontSize ? pxToPt(n.fontSize).toFixed(1).replace(/\.0$/, '') : labelSizePt;
      const face = ((n.bold ? 1 : 0) | (n.italic ? 2 : 0)) || 0;
      const faceAttr = face ? ` face="${face}"` : '';
      const kindAttr = n.kind === 'plus' ? ' RadicraftKind="plus"' : '';
      const alignAttr = n.textAlign ? ` Justification="${n.textAlign === 'middle' ? 'Center' : n.textAlign === 'end' ? 'Right' : 'Left'}"` : '';
      const colorAttr = n.color ? ` RadicraftColor="${escapeXml(n.color)}"` : '';
      const sizeAttr = n.fontSize ? ` RadicraftFontSize="${n.fontSize}"` : '';
      return `    <t id="${tid}" p="${x} ${y}"${alignAttr}${kindAttr}${colorAttr}${sizeAttr}><s font="3" size="${noteSize}"${faceAttr}>${escapeXml(rawText)}</s></t>`;
    }).join('\n');

  const arrowsXml = drawing.notes
    .filter((n) => ARROW_NOTE_KINDS.has(n.kind))
    .map((n) => {
      const aid = nextId; nextId += 1;
      const half = (n.width ?? 80) / 2;
      const rad = ((n.angle ?? 0) * Math.PI) / 180;
      const dx = Math.cos(rad) * half;
      const dy = Math.sin(rad) * half;
      const tx = ((n.x - dx) * scale).toFixed(2);
      const ty = ((n.y - dy) * scale).toFixed(2);
      const hx = ((n.x + dx) * scale).toFixed(2);
      const hy = ((n.y + dy) * scale).toFixed(2);
      const bbox = `${Math.min(Number(tx), Number(hx)).toFixed(2)} ${Math.min(Number(ty), Number(hy)).toFixed(2)} ${Math.max(Number(tx), Number(hx)).toFixed(2)} ${Math.max(Number(ty), Number(hy)).toFixed(2)}`;
      return `    <arrow id="${aid}" BoundingBox="${bbox}" Tail3D="${tx} ${ty} 0" Head3D="${hx} ${hy} 0"${arrowTypeAttr(n.kind)} RadicraftKind="${n.kind}"/>`;
    }).join('\n');

  const bracketsXml = drawing.notes
    .filter((n) => n.kind === 'bracket' || n.kind === 'polymer')
    .map((n) => {
      const gid = nextId; nextId += 1;
      const w = (n.width ?? 90) * scale;
      const h = (n.height ?? 90) * scale;
      const cx = n.x * scale;
      const cy = n.y * scale;
      const x1 = (cx - w / 2).toFixed(2);
      const y1 = (cy - h / 2).toFixed(2);
      const x2 = (cx + w / 2).toFixed(2);
      const y2 = (cy + h / 2).toFixed(2);
      const usage = n.kind === 'polymer' ? 'GenericPolymer' : 'Unspecified';
      const labelAttr = n.text ? ` Label="${escapeXml(n.text)}"` : '';
      return `    <graphic id="${gid}" BoundingBox="${x1} ${y1} ${x2} ${y2}" GraphicType="Bracket" BracketType="SquarePair" BracketUsage="${usage}"${labelAttr} RadicraftKind="${n.kind}"/>`;
    }).join('\n');

  const cdxml = `<?xml version="1.0" encoding="UTF-8" ?>
<!DOCTYPE CDXML SYSTEM "http://www.cambridgesoft.com/xml/cdxml.dtd" >
<CDXML CreationProgram="Radicraft" BondLength="${bondLenPt}" LineWidth="${lineWidthPt}" BoldWidth="${boldWidthPt}" BondSpacing="${bondSpacingPct}" HashSpacing="${hashSpacingPt}" MarginWidth="${marginWidthPt}" ChainAngle="120" LabelFont="3" LabelSize="${labelSizePt}" LabelFace="${labelFace}" CaptionFont="3" CaptionSize="${labelSizePt}">
  <colortable>
    <color r="1" g="1" b="1"/>
    <color r="0" g="0" b="0"/>
  </colortable>
  <fonttable>
    <font id="3" charset="iso-8859-1" name="${fontName}"/>
  </fonttable>
  <page id="1" BoundingBox="0 0 540 720">
    <fragment id="2">
${nodesXml}
${bondsXml}
    </fragment>
${textsXml}
${arrowsXml}
${bracketsXml}
  </page>
</CDXML>
`;
  return injectCdxmlDrawing(cdxml, drawing);
}
