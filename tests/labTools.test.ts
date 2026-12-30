import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractPngDrawingBytes,
  extractSvgDrawing,
  injectPngDrawingBytes,
  injectSvgDrawing,
} from '../src/export/radicraftMeta.ts';
import { buildIsotopePatternSvg, calcAdductIsotopePattern, calcIsotopePattern, parseFormulaCounts } from '../src/chemistry/isotopePattern.ts';
import {
  classifyFragmentsByArrow,
  computeStoichiometry,
  stoichiometryToCsv,
  stoichiometryToMarkdown,
} from '../src/chemistry/stoichiometry.ts';
import { parsePeptideSequence } from '../src/chemistry/peptideBuilder.ts';
import { predictNmrOffline } from '../src/chemistry/nmrPredictor.ts';
import { alignCleaned2DCoordinates } from '../src/chemistry/align2d.ts';
import type { Drawing, Note } from '../src/types.ts';

function makeMinimalPng(): Uint8Array {
  // Valid 8-byte PNG signature + 25-byte IHDR + 12-byte IEND
  const out = new Uint8Array(8 + 25 + 12);
  out.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const v = new DataView(out.buffer);
  v.setUint32(8, 13, false); // IHDR length
  out.set([0x49, 0x48, 0x44, 0x52], 12); // IHDR
  v.setUint32(16, 1, false); // width
  v.setUint32(20, 1, false); // height
  // IEND at offset 33
  v.setUint32(33, 0, false);
  out.set([0x49, 0x45, 0x4e, 0x44], 37);
  return out;
}

const sampleDrawing: Drawing = {
  atoms: [
    { id: 'a1', x: 100, y: 100, element: 'C' },
    { id: 'a2', x: 154, y: 100, element: 'O' },
  ],
  bonds: [{ id: 'b1', a: 'a1', b: 'a2', kind: 'single' }],
  notes: [{ id: 'n1', x: 120, y: 140, kind: 'text', text: 'MeOH' }],
};

describe('Robust 2D Clean Alignment (IRLS Procrustes)', () => {
  it('keeps molecule orientation and core fixed when one atom is dragged far away', () => {
    const bondLen = 54;
    const ids = ['a0', 'a1', 'a2', 'a3', 'a4', 'a5'];
    // Ideal regular hexagon rotated by 23 degrees at (300, 200)
    const rot = (23 * Math.PI) / 180;
    const ideal = new Map<string, { x: number; y: number }>();
    const cleaned = new Map<string, { x: number; y: number }>();
    ids.forEach((id, i) => {
      const ang = (i * Math.PI) / 3;
      const cx = Math.cos(ang);
      const cy = Math.sin(ang);
      // Cleaned coordinates in OCL arbitrary frame (different rotation & scale)
      cleaned.set(id, { x: cx * 1.5, y: cy * 1.5 });
      // Original canvas coordinates
      ideal.set(id, {
        x: 300 + (cx * Math.cos(rot) - cy * Math.sin(rot)) * bondLen,
        y: 200 + (cx * Math.sin(rot) + cy * Math.cos(rot)) * bondLen,
      });
    });
    const originals = new Map(ideal);
    // Drag atom a0 320 px far away
    originals.set('a0', { x: ideal.get('a0')!.x + 320, y: ideal.get('a0')!.y - 180 });
    const bonds = ids.map((id, i) => ({ a: id, b: ids[(i + 1) % ids.length] }));

    const aligned = alignCleaned2DCoordinates(ids, originals, cleaned, bonds, bondLen);
    // All 5 untouched ring atoms must stay within < 0.5 px of their original positions (no rotation!)
    for (const id of ids.slice(1)) {
      const got = aligned.get(id)!;
      const exp = ideal.get(id)!;
      assert.ok(Math.hypot(got.x - exp.x, got.y - exp.y) < 0.5, `atom ${id} drifted too far`);
    }
    // Dragged atom a0 must snap back to its ideal ring position
    const got0 = aligned.get('a0')!;
    const exp0 = ideal.get('a0')!;
    assert.ok(Math.hypot(got0.x - exp0.x, got0.y - exp0.y) < 0.5, 'dragged atom did not snap back');
  });
});

describe('Editable PNG & SVG metadata roundtrip', () => {
  it('embeds and recovers a Drawing from PNG iTXt chunk', () => {
    const png = makeMinimalPng();
    const withMeta = injectPngDrawingBytes(png, sampleDrawing);
    assert.ok(withMeta.length > png.length);
    const recovered = extractPngDrawingBytes(withMeta);
    assert.deepEqual(recovered, sampleDrawing);
    assert.equal(extractPngDrawingBytes(png), null);
  });

  it('embeds and recovers a Drawing from SVG <metadata> tag', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><line x1="0" y1="0" x2="10" y2="10"/></svg>';
    const withMeta = injectSvgDrawing(svg, sampleDrawing);
    const recovered = extractSvgDrawing(withMeta);
    assert.deepEqual(recovered, sampleDrawing);
    assert.equal(extractSvgDrawing(svg), null);
  });
});

describe('MS Isotopic Pattern Calculator', () => {
  it('computes classic ~1:1 M / M+2 doublet for bromobenzene (C6H5Br)', () => {
    const counts = parseFormulaCounts('C₆H₅Br');
    assert.deepEqual(counts, { C: 6, H: 5, Br: 1 });
    const peaks = calcIsotopePattern(counts);
    assert.ok(peaks.length >= 3);
    const m = peaks[0];
    const m2 = peaks.find((p) => Math.abs(p.mz - (m.mz + 2)) < 0.15);
    const adductRes = calcAdductIsotopePattern(counts, 'MH+');
    const stickSvg = buildIsotopePatternSvg({ formula: 'C₆H₅Br', result: adductRes, plotMode: 'stick' });
    const profileSvg = buildIsotopePatternSvg({ formula: 'C₆H₅Br', result: adductRes, plotMode: 'profile' });
    assert.ok(stickSvg.startsWith('<svg ') && stickSvg.includes('Stick') && stickSvg.includes('<line '));
    assert.ok(profileSvg.includes('Profile') && profileSvg.includes('<path d="M'));
    assert.ok(m2);
    assert.ok(m2.rel > 95 && m2.rel <= 100, `Expected ~97-100% M+2, got ${m2.rel}`);
  });

  it('computes ~3:1 M / M+2 ratio for chlorobenzene (C6H5Cl)', () => {
    const peaks = calcIsotopePattern(parseFormulaCounts('C6H5Cl'));
    const m = peaks[0];
    const m2 = peaks.find((p) => Math.abs(p.mz - (m.mz + 2)) < 0.15);
    assert.ok(m2);
    assert.ok(m2.rel > 28 && m2.rel < 38, `Expected ~32% M+2, got ${m2.rel}`);
  });

  it('computes ESI adducts ([M+H]+, [M+Cl]-, [M+2H]2+) with monoisotopic and average m/z', () => {
    const mh = calcAdductIsotopePattern(parseFormulaCounts('C6H6'), 'MH+');
    assert.equal(mh.valid, true);
    assert.ok(Math.abs(mh.monoisotopicMz - 79.0542) < 0.002);
    assert.ok(mh.averageMz > mh.monoisotopicMz);

    const mcl = calcAdductIsotopePattern(parseFormulaCounts('C6H6'), 'MCl-');
    assert.equal(mcl.valid, true);
    const m2 = mcl.peaks.find((p) => Math.abs(p.mz - (mcl.peaks[0].mz + 2)) < 0.15);
    assert.ok(m2 && m2.rel > 28 && m2.rel < 38);

    const m2h = calcAdductIsotopePattern(parseFormulaCounts('C6H6'), 'M2H2+');
    assert.equal(m2h.valid, true);
    assert.ok(Math.abs(m2h.monoisotopicMz - 40.0308) < 0.005);
  });
});

describe('Reaction Stoichiometry Helper', () => {
  it('classifies fragments around a horizontal arrow and detects limiting reagent', () => {
    const d: Drawing = {
      atoms: [
        { id: 'r1', x: 100, y: 200, element: 'C' },
        { id: 'r2', x: 180, y: 260, element: 'C' },
        { id: 'p1', x: 450, y: 200, element: 'C' },
      ],
      bonds: [],
      notes: [],
    };
    const arrow: Note = { id: 'arr', x: 300, y: 200, angle: 0, kind: 'arrow' };
    const frags = classifyFragmentsByArrow(d, arrow);
    assert.equal(frags.filter((f) => f.defaultRole === 'reactant').length, 2);
    assert.equal(frags.filter((f) => f.defaultRole === 'product').length, 1);

    const rows = computeStoichiometry([
      { id: 'a', name: 'Substrate', formula: 'C6H5Br', mw: 157.01, role: 'reactant', coeff: 1, equiv: 1.0 },
      { id: 'b', name: 'Amine', formula: 'C4H11N', mw: 73.14, role: 'reactant', coeff: 1, equiv: 1.5, density: 0.71 },
      { id: 'c', name: 'Product', formula: 'C10H15N', mw: 149.23, role: 'product', coeff: 1, equiv: 1.0 },
    ], 2.0);
    assert.equal(rows[0].isLimiting, true);
    assert.equal(rows[1].isLimiting, false);
    assert.ok(Math.abs(rows[0].massMg - 314.02) < 0.05);
    assert.ok(rows[1].volumeMl !== null && rows[1].volumeMl > 0.3 && rows[1].volumeMl < 0.32);
    assert.ok(stoichiometryToCsv(rows).includes('Substrate'));
    assert.ok(stoichiometryToMarkdown(rows).includes('(lim.)'));

    const withPurityAndYield = computeStoichiometry([
      { id: 'a', name: 'HBr 48%', formula: 'HBr', mw: 80.91, role: 'reactant', coeff: 1, equiv: 1.0, purityPct: 48 },
      { id: 'b', name: 'Product', formula: 'C2H5Br', mw: 108.97, role: 'product', coeff: 1, equiv: 1.0 },
    ], 1.0, 80);
    assert.ok(Math.abs(withPurityAndYield[0].massMg - 80.91 / 0.48) < 0.1);
    assert.ok(Math.abs(withPurityAndYield[1].expectedMassMg - 108.97 * 0.8) < 0.1);
  });
});

describe('Peptide Sequence Builder', () => {
  it('parses explicit pep: prefix (1-letter) and hyphenated 3-letter sequences', () => {
    const p1 = parsePeptideSequence('pep:AGV');
    assert.ok(p1);
    assert.equal(p1.label, 'H-Ala-Gly-Val-OH');
    assert.ok(p1.smiles.endsWith('C(=O)O'));

    const p2 = parsePeptideSequence('H-Tyr-Gly-Gly-Phe-Leu-OH');
    assert.ok(p2);
    assert.equal(p2.codes3.length, 5);
    assert.equal(parsePeptideSequence('aspirin'), null);
    assert.equal(parsePeptideSequence('pep:X'), null);
  });
});

describe('NMR H/D Exchange in Protic Solvents', () => {
  it('suppresses labile OH proton in D2O and MeOD with a warning', () => {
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
    const inCdcl3 = predictNmrOffline(ethanol, '1H', '', { includeExchangeable: true, solvent: 'CDCl3' });
    const inD2o = predictNmrOffline(ethanol, '1H', '', { includeExchangeable: true, solvent: 'D2O' });
    assert.ok(inCdcl3.signals.some((s) => s.exchangeable));
    assert.ok(!inD2o.signals.some((s) => s.exchangeable));
    assert.ok(inD2o.warnings.some((w) => /H\/D exchange/i.test(w)));
  });
});
