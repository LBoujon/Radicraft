import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { build2dCorrelations } from '../src/chemistry/nmr2d.ts';
import { predictNmrOffline } from '../src/chemistry/nmrPredictor.ts';
import { parseCdxml } from '../src/parsers/cdxmlParser.ts';
import type { Drawing } from '../src/types.ts';

describe('Expanded CDXML Parser (Arrows, Brackets, Bonds, Notes)', () => {
  it('imports reaction arrows, polymer brackets, extended bond kinds, and plus signs', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8" ?>
<CDXML CreationProgram="Radicraft">
  <page id="1" BoundingBox="0 0 540 720">
    <fragment id="2">
      <n id="10" p="100 100"/>
      <n id="11" p="120 100" Element="8"/>
      <n id="12" p="140 100" Element="7"/>
      <b id="20" B="10" E="11" Order="2"/>
      <b id="21" B="11" E="12" Order="dative" Display="Dash"/>
    </fragment>
    <t id="30" p="160 100" RadicraftKind="plus"><s font="3" size="10">+</s></t>
    <arrow id="31" BoundingBox="180 100 240 100" Tail3D="180 100 0" Head3D="240 100 0" ArrowheadHead="Full" RadicraftKind="arrow"/>
    <arrow id="32" BoundingBox="180 140 240 140" Tail3D="180 140 0" Head3D="240 140 0" EquilibriumRatio="100"/>
    <graphic id="33" BoundingBox="90 80 150 120" GraphicType="Bracket" BracketUsage="GenericPolymer" Label="n"/>
  </page>
</CDXML>`;
    const d = parseCdxml(xml);
    assert.equal(d.atoms.length, 3);
    assert.equal(d.atoms[1].element, 'O');
    assert.equal(d.atoms[2].element, 'N');
    assert.equal(d.bonds[0].kind, 'double');
    assert.equal(d.bonds[1].kind, 'dative_dashed');
    assert.ok(d.notes.some((n) => n.kind === 'plus'));
    assert.ok(d.notes.some((n) => n.kind === 'arrow'));
    assert.ok(d.notes.some((n) => n.kind === 'equilibrium'));
    const poly = d.notes.find((n) => n.kind === 'polymer');
    assert.ok(poly);
    assert.equal(poly.text, 'n');
  });

  it('swaps bond endpoints for WedgeEnd, WedgedHashEnd, and HollowWedgeEnd to preserve stereochemistry', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8" ?>
<CDXML CreationProgram="ChemDraw">
  <page id="1">
    <fragment id="2">
      <n id="10" p="0 0"/>
      <n id="11" p="20 0" Element="17"/>
      <n id="12" p="0 20" Element="35"/>
      <n id="13" p="-20 0" Element="9"/>
      <b id="20" B="10" E="11" Order="1" Display="WedgeEnd"/>
      <b id="21" B="10" E="12" Order="1" Display="WedgedHashEnd"/>
      <b id="22" B="10" E="13" Order="1" Display="WedgeBegin"/>
    </fragment>
  </page>
</CDXML>`;
    const d = parseCdxml(xml);
    const byId = new Map(d.atoms.map((a) => [a.id, a.element]));
    const wEnd = d.bonds.find((b) => b.kind === 'wedge' && (byId.get(b.a) === 'Cl' || byId.get(b.b) === 'Cl'));
    assert.ok(wEnd);
    assert.equal(byId.get(wEnd.a), 'Cl');
    assert.equal(byId.get(wEnd.b), 'C');
    const hEnd = d.bonds.find((b) => b.kind === 'hash');
    assert.ok(hEnd);
    assert.equal(byId.get(hEnd.a), 'Br');
    assert.equal(byId.get(hEnd.b), 'C');
    const wBegin = d.bonds.find((b) => b.kind === 'wedge' && (byId.get(b.a) === 'F' || byId.get(b.b) === 'F'));
    assert.ok(wBegin);
    assert.equal(byId.get(wBegin.a), 'C');
    assert.equal(byId.get(wBegin.b), 'F');
  });

  it('ignores nested fragment nodes inside abbreviated group labels (e.g. Ph)', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8" ?>
<CDXML CreationProgram="ChemDraw">
  <page id="1">
    <fragment id="2">
      <n id="10" p="0 0"/>
      <n id="11" p="20 0" NodeType="Fragment">
        <fragment id="3">
          <n id="100" p="20 0"/>
          <n id="101" p="40 0"/>
          <b id="200" B="100" E="101" Order="2"/>
        </fragment>
        <t p="20 0"><s>Ph</s></t>
      </n>
      <b id="20" B="10" E="11" Order="1"/>
    </fragment>
  </page>
</CDXML>`;
    const d = parseCdxml(xml);
    assert.equal(d.atoms.length, 2);
    assert.equal(d.bonds.length, 1);
    assert.equal(d.atoms[1].element, 'Ph');
  });
});

describe('Schematic 2D NMR Correlations (COSY, HSQC, HMBC)', () => {
  const ethanol: Drawing = {
    atoms: [
      { id: 'c1', x: 0, y: 0, element: 'C' },
      { id: 'c2', x: 54, y: 0, element: 'C' },
      { id: 'o1', x: 108, y: 0, element: 'O' },
    ],
    bonds: [
      { id: 'b1', a: 'c1', b: 'c2', kind: 'single' },
      { id: 'b2', a: 'c2', b: 'o1', kind: 'single' },
    ],
    notes: [],
  };

  it('produces diagonal + vicinal cross-peaks for COSY on ethanol', () => {
    const h = predictNmrOffline(ethanol, '1H', '', { solvent: 'CDCl3' }).signals;
    const c = predictNmrOffline(ethanol, '13C', '', { solvent: 'CDCl3' }).signals;
    const cosy = build2dCorrelations(ethanol, h, c, 'cosy');
    assert.ok(cosy.peaks.filter((p) => p.kind === 'diag').length >= 2);
    assert.ok(cosy.peaks.filter((p) => p.kind === 'cosy').length >= 2);
  });

  it('produces direct 1J peaks for HSQC and 2J/3J peaks for HMBC on ethanol', () => {
    const h = predictNmrOffline(ethanol, '1H', '', { solvent: 'CDCl3' }).signals;
    const c = predictNmrOffline(ethanol, '13C', '', { solvent: 'CDCl3' }).signals;
    const hsqc = build2dCorrelations(ethanol, h, c, 'hsqc');
    const hmbc = build2dCorrelations(ethanol, h, c, 'hmbc');
    assert.equal(hsqc.peaks.filter((p) => p.kind === 'hsqc').length, 2);
    assert.ok(hmbc.peaks.some((p) => p.kind === 'hmbc-2j'));
    assert.ok(hsqc.peaks.every((p) => p.atomIndices.length > 0));
    assert.ok(hmbc.peaks.every((p) => p.atomIndices.length > 0));
  });
});
