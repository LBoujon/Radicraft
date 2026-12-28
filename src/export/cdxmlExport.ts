import type { Drawing } from '../types';
import { ATOMIC_NUMBERS } from '../chemistry/elements';

// ChemDraw CDXML export
export function exportCdxml(drawing: Drawing): string {
  const idMap = new Map<string, number>();
  let nextId = 10;
  drawing.atoms.forEach((a) => { idMap.set(a.id, nextId); nextId += 1; });
  const scale = 14.4 / 54; // ACS 1996 14.4 pt bond length
  const nodesXml = drawing.atoms.map((a) => {
    const cid = idMap.get(a.id)!;
    const x = (a.x * scale).toFixed(2), y = (a.y * scale).toFixed(2);
    const z = ATOMIC_NUMBERS[a.element];
    const elAttr = a.element !== 'C' && z ? ` Element="${z}"` : '';
    const chargeAttr = a.charge ? ` Charge="${a.charge}"` : '';
    const labelXml = a.element !== 'C'
      ? `<t p="${x} ${y}" Justification="Center"><s font="3" size="10" face="96">${a.element.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</s></t>`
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
      return `    <t id="${tid}" p="${x} ${y}"><s font="3" size="10">${safe}</s></t>`;
    }).join('\n');

  return `<?xml version="1.0" encoding="UTF-8" ?>
<!DOCTYPE CDXML SYSTEM "http://www.cambridgesoft.com/xml/cdxml.dtd" >
<CDXML CreationProgram="Radicraft" BondLength="14.40" LineWidth="0.60">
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
