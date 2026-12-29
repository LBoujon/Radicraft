import type { DocumentStyle, Drawing } from '../types';
import { ATOMIC_NUMBERS } from '../chemistry/elements';
import { PX_PER_PT, documentPresets, getStyleMetrics, pxToPt } from '../appConfig';

function resolveCdxmlFontName(fontCss: string): string {
  const lower = fontCss.toLowerCase();
  if (lower.includes('times')) return 'Times New Roman';
  if (lower.includes('helvetica') && !lower.startsWith('arial')) return 'Helvetica';
  if (lower.includes('inter')) return 'Arial';
  return 'Arial';
}

// ChemDraw CDXML export with exact editorial stylesheet metrics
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
    const x = (a.x * scale).toFixed(2), y = (a.y * scale).toFixed(2);
    const z = ATOMIC_NUMBERS[a.element];
    const elAttr = a.element !== 'C' && z ? ` Element="${z}"` : '';
    const chargeAttr = a.charge ? ` Charge="${a.charge}"` : '';
    const labelXml = a.element !== 'C'
      ? `<t p="${x} ${y}" Justification="Center"><s font="3" size="${labelSizePt}" face="${labelFace}">${a.element.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</s></t>`
      : '';
    return `      <n id="${cid}" p="${x} ${y}"${elAttr}${chargeAttr}>${labelXml}</n>`;
  }).join('\n');
  const bondsXml = drawing.bonds.map((b) => {
    const bid = nextId; nextId += 1;
    const begin = idMap.get(b.a), end = idMap.get(b.b);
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
    .filter((n) => n.kind === 'text' && n.text)
    .map((n) => {
      const tid = nextId; nextId += 1;
      const x = (n.x * scale).toFixed(2), y = (n.y * scale).toFixed(2);
      const safe = (n.text ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
      const noteSize = n.fontSize ? pxToPt(n.fontSize).toFixed(1).replace(/\.0$/, '') : labelSizePt;
      return `    <t id="${tid}" p="${x} ${y}"><s font="3" size="${noteSize}">${safe}</s></t>`;
    }).join('\n');

  return `<?xml version="1.0" encoding="UTF-8" ?>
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
  </page>
</CDXML>
`;
}
