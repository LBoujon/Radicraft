import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseSdfMulti } from '../src/parsers/sdfParser.ts';
import { parseXyzTo3D, parseXyzToMolfile } from '../src/parsers/xyzParser.ts';
import { parsePdbToMolfile } from '../src/parsers/pdbParser.ts';
import { parseCifToMolfile } from '../src/parsers/cifParser.ts';
import { detectImportKind } from '../src/parsers/importDetect.ts';
import { detectIsomerRelation } from '../src/chemistry/isomerDetector.ts';
import { alignCleaned2DCoordinates } from '../src/chemistry/align2d.ts';
import type { Drawing } from '../src/types.ts';

describe('Molecular File Parsers (SDF, XYZ, PDB, CIF, Import Detection)', () => {
  it('splits multi-molecule SDF files cleanly with parseSdfMulti', () => {
    const molBlock = [
      'MolA',
      '  Radicraft',
      '',
      '  1  0  0  0  0  0            999 V2000',
      '    0.0000    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0',
      'M  END',
    ].join('\n');
    const sdf = `${molBlock}\n> <NAME>\nMethane\n$$$$\n${molBlock.replace('MolA', 'MolB')}\n$$$$\n   `;
    const records = parseSdfMulti(sdf);
    assert.equal(records.length, 2);
    assert.ok(records[0].startsWith('MolA'));
    assert.ok(records[1].startsWith('MolB'));
  });

  it('parses XYZ coordinates to Atom3D[] and V2000 Molfile', () => {
    const waterXyz = [
      '3',
      'Water molecule',
      'O   0.000000   0.000000   0.000000',
      'H   0.757000   0.586000   0.000000',
      'H  -0.757000   0.586000   0.000000',
    ].join('\n');
    const atoms = parseXyzTo3D(waterXyz);
    assert.equal(atoms.length, 3);
    assert.equal(atoms[0].element, 'O');
    assert.equal(atoms[1].element, 'H');

    const mol = parseXyzToMolfile(waterXyz);
    assert.ok(mol.includes('V2000'));
    assert.ok(mol.includes('M  END'));
    assert.throws(() => parseXyzTo3D('1\nshort'));
  });

  it('parses PDB ATOM/HETATM records into a V2000 Molfile', () => {
    const pdb = [
      'HEADER    ETHANOL',
      'HETATM    1  C1  EOH A   1       0.000   0.000   0.000  1.00  0.00           C',
      'HETATM    2  C2  EOH A   1       1.520   0.000   0.000  1.00  0.00           C',
      'HETATM    3  O1  EOH A   1       2.050   1.320   0.000  1.00  0.00           O',
      'END',
    ].join('\n');
    const mol = parsePdbToMolfile(pdb);
    assert.ok(mol.includes('V2000'));
    assert.ok(mol.includes(' O '));
    assert.throws(() => parsePdbToMolfile('HEADER EMPTY\nEND'));
  });

  it('parses fractional CIF unit-cell coordinates into a V2000 Molfile', () => {
    const cif = [
      'data_test_cell',
      '_cell_length_a   10.000(2)',
      '_cell_length_b   10.000(2)',
      '_cell_length_c   10.000(2)',
      '_cell_angle_alpha 90.0',
      '_cell_angle_beta  90.0',
      '_cell_angle_gamma 90.0',
      'loop_',
      '_atom_site_label',
      '_atom_site_type_symbol',
      '_atom_site_fract_x',
      '_atom_site_fract_y',
      '_atom_site_fract_z',
      'C1 C 0.000(1) 0.000(1) 0.000(1)',
      'C2 C 0.154(1) 0.000(1) 0.000(1)',
      'O1 O 0.210(1) 0.130(1) 0.000(1)',
    ].join('\n');
    const mol = parseCifToMolfile(cif);
    assert.ok(mol.includes('V2000'));
    assert.ok(mol.includes('M  END'));
    assert.throws(() => parseCifToMolfile('data_empty\n_cell_length_a 5.0'));
  });

  it('detects input formats accurately via detectImportKind', () => {
    assert.equal(detectImportKind('InChI=1S/C2H6O/c1-2-3/h3H,2H2,1H3'), 'inchi');
    assert.equal(detectImportKind('LFQSCWFLJHTTHZ-UHFFFAOYSA-N'), 'inchikey');
    assert.equal(detectImportKind('64-17-5'), 'cas');
    assert.equal(detectImportKind('CID: 702'), 'cid');
    assert.equal(detectImportKind('c1ccccc1O'), 'smiles');
    assert.equal(detectImportKind('aspirin'), 'name');
    assert.equal(detectImportKind('hdr\n  app\n\n  1  0  0  0  0  0            999 V2000\nM  END'), 'mol');
  });
});

describe('Stereochemistry Isomer Detector & Robust 2D Alignment', () => {
  const mkDrawing = (
    atoms: Array<{ id: string; element: string; x: number; y: number }>,
    bonds: Array<{ id: string; a: string; b: string; kind: Drawing['bonds'][number]['kind'] }>,
  ): Drawing => ({ atoms, bonds, notes: [] });

  it('classifies identical, constitutional isomers, enantiomers, and different formulas', () => {
    // Ethanol vs Dimethyl ether (constitutional isomers: C2H6O)
    const ethanol = mkDrawing(
      [
        { id: 'a1', element: 'C', x: 0, y: 0 },
        { id: 'a2', element: 'C', x: 40, y: 0 },
        { id: 'a3', element: 'O', x: 80, y: 0 },
      ],
      [
        { id: 'b1', a: 'a1', b: 'a2', kind: 'single' },
        { id: 'b2', a: 'a2', b: 'a3', kind: 'single' },
      ],
    );
    const dme = mkDrawing(
      [
        { id: 'a1', element: 'C', x: 0, y: 0 },
        { id: 'a2', element: 'O', x: 40, y: 0 },
        { id: 'a3', element: 'C', x: 80, y: 0 },
      ],
      [
        { id: 'b1', a: 'a1', b: 'a2', kind: 'single' },
        { id: 'b2', a: 'a2', b: 'a3', kind: 'single' },
      ],
    );
    const propane = mkDrawing(
      [
        { id: 'a1', element: 'C', x: 0, y: 0 },
        { id: 'a2', element: 'C', x: 40, y: 0 },
        { id: 'a3', element: 'C', x: 80, y: 0 },
      ],
      [
        { id: 'b1', a: 'a1', b: 'a2', kind: 'single' },
        { id: 'b2', a: 'a2', b: 'a3', kind: 'single' },
      ],
    );

    assert.equal(detectIsomerRelation(ethanol, ethanol, 'en')?.kind, 'identical');
    assert.equal(detectIsomerRelation(ethanol, dme, 'en')?.kind, 'constitutional');
    assert.equal(detectIsomerRelation(ethanol, propane, 'en')?.kind, 'different');

    // (R)- vs (S)-1-bromo-1-chloroethane: wedge vs hash on same tetrahedral carbon -> enantiomers
    const chiralR = mkDrawing(
      [
        { id: 'c0', element: 'C', x: 0, y: 0 },
        { id: 'c1', element: 'C', x: 0, y: -40 },
        { id: 'br', element: 'Br', x: 35, y: 20 },
        { id: 'cl', element: 'Cl', x: -35, y: 20 },
      ],
      [
        { id: 'b1', a: 'c0', b: 'c1', kind: 'single' },
        { id: 'b2', a: 'c0', b: 'br', kind: 'wedge' },
        { id: 'b3', a: 'c0', b: 'cl', kind: 'single' },
      ],
    );
    const chiralS = mkDrawing(
      chiralR.atoms,
      [
        { id: 'b1', a: 'c0', b: 'c1', kind: 'single' },
        { id: 'b2', a: 'c0', b: 'br', kind: 'hash' },
        { id: 'b3', a: 'c0', b: 'cl', kind: 'single' },
      ],
    );
    assert.equal(detectIsomerRelation(chiralR, chiralS, 'en')?.kind, 'enantiomers');
  });

  it('aligns cleaned 2D coordinates onto intact core despite a dragged outlier atom', () => {
    const ids = ['a0', 'a1', 'a2', 'a3', 'a4'];
    const bonds = [
      { a: 'a0', b: 'a1' },
      { a: 'a1', b: 'a2' },
      { a: 'a2', b: 'a3' },
      { a: 'a3', b: 'a4' },
    ];
    // Regular zig-zag at 40 px bond length, rotated 90 deg in cleaned space
    const orig = new Map([
      ['a0', { x: 100, y: 100 }],
      ['a1', { x: 140, y: 100 }],
      ['a2', { x: 160, y: 134.64 }],
      ['a3', { x: 200, y: 134.64 }],
      ['a4', { x: 380, y: 310 }], // dragged far away outlier!
    ]);
    // Cleaned coordinates: exact geometry rotated by 90° and scaled by 0.5
    const ideal = [
      { x: 100, y: 100 },
      { x: 140, y: 100 },
      { x: 160, y: 134.64 },
      { x: 200, y: 134.64 },
      { x: 220, y: 169.28 },
    ];
    const cleaned = new Map(ids.map((id, i) => [id, { x: -ideal[i].y * 0.5, y: ideal[i].x * 0.5 }]));

    const aligned = alignCleaned2DCoordinates(ids, orig, cleaned, bonds, 40);
    // Intact core a0..a3 should stay within ~2 px of their original coordinates
    for (const coreId of ['a0', 'a1', 'a2', 'a3']) {
      const p = aligned.get(coreId)!;
      const q = orig.get(coreId)!;
      assert.ok(Math.hypot(p.x - q.x, p.y - q.y) < 2.5, `Core atom ${coreId} drifted too far: (${p.x}, ${p.y}) vs (${q.x}, ${q.y})`);
    }
    // Dragged outlier a4 should snap near ideal (220, 169.28)
    const p4 = aligned.get('a4')!;
    assert.ok(Math.hypot(p4.x - 220, p4.y - 169.28) < 3.0, `Outlier a4 did not snap back cleanly: (${p4.x}, ${p4.y})`);
  });
});
