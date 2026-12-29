import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCompChemInput,
  detect3DFragments,
  isMethodSupportedByEngine,
  type CompChemOptions,
} from '../src/chemistry/compChemBuilder.ts';

const WATER_DIMER = [
  // Fragment 1: H2O near origin
  { element: 'O', x: 0.0, y: 0.0, z: 0.0 },
  { element: 'H', x: 0.96, y: 0.0, z: 0.0 },
  { element: 'H', x: -0.24, y: 0.93, z: 0.0 },
  // Fragment 2: H2O 3.5 A away
  { element: 'O', x: 3.5, y: 0.0, z: 0.0 },
  { element: 'H', x: 4.46, y: 0.0, z: 0.0 },
  { element: 'H', x: 3.26, y: 0.93, z: 0.0 },
];

const ION_PAIR_NACL = [
  { element: 'Na', x: 0.0, y: 0.0, z: 0.0 },
  { element: 'Cl', x: 3.8, y: 0.0, z: 0.0 },
];

function makeOpts(overrides: Partial<CompChemOptions> = {}): CompChemOptions {
  return {
    engine: 'orca',
    jobType: 'sp',
    functional: 'B3LYP',
    basis: 'def2-TZVP',
    dispersion: true,
    counterpoise: false,
    solventModel: 'none',
    solventIdx: 0,
    nstates: 10,
    root: 1,
    spinStates: 'singlets',
    useTda: false,
    wantNto: false,
    wantSoc: false,
    charge: 0,
    mult: 1,
    nprocs: 8,
    memGb: 16,
    title: 'test_mol',
    atoms: WATER_DIMER.slice(0, 3),
    ...overrides,
  };
}

describe('CompChem Input Builder (Gaussian 16 & ORCA 5/6)', () => {
  it('writes M06-2X and M06-L without hyphens in ORCA and Gaussian', () => {
    const orca2x = buildCompChemInput(makeOpts({ engine: 'orca', functional: 'M06-2X' })).input;
    assert.match(orca2x, /!\s+M062X\s+def2-TZVP/);
    assert.doesNotMatch(orca2x, /M06-2X/);
    assert.doesNotMatch(orca2x, /D3BJ/); // M06-2X should not auto-add D3BJ

    const orcaL = buildCompChemInput(makeOpts({ engine: 'orca', functional: 'M06-L' })).input;
    assert.match(orcaL, /!\s+M06L\s+def2-TZVP/);
    assert.doesNotMatch(orcaL, /M06-L/);

    const g2x = buildCompChemInput(makeOpts({ engine: 'gaussian', functional: 'M06-2X' })).input;
    assert.match(g2x, /#p M062X\/Def2TZVP/);
    const gL = buildCompChemInput(makeOpts({ engine: 'gaussian', functional: 'M06-L' })).input;
    assert.match(gL, /#p M06L\/Def2TZVP/);
  });

  it('flags ORCA-only methods (SCS-MP2, DLPNO-CCSD(T)) as unsupported in Gaussian', () => {
    assert.equal(isMethodSupportedByEngine('SCS-MP2', 'gaussian'), false);
    assert.equal(isMethodSupportedByEngine('DLPNO-CCSD(T)', 'gaussian'), false);
    assert.equal(isMethodSupportedByEngine('SCS-MP2', 'orca'), true);
    assert.equal(isMethodSupportedByEngine('DLPNO-CCSD(T)', 'orca'), true);
    assert.equal(isMethodSupportedByEngine('MP2', 'gaussian'), true);
    assert.equal(isMethodSupportedByEngine('CCSD(T)', 'gaussian'), true);

    const gDlpno = buildCompChemInput(makeOpts({ engine: 'gaussian', functional: 'DLPNO-CCSD(T)' }));
    assert.ok(gDlpno.warnings.length > 0);
    const gScs = buildCompChemInput(makeOpts({ engine: 'gaussian', functional: 'SCS-MP2' }));
    assert.ok(gScs.warnings.length > 0);
  });

  it('emits correlation auxiliary basis (/C) for ORCA B2PLYP, RI-SCS-MP2, and DLPNO-CCSD(T)', () => {
    const b2 = buildCompChemInput(makeOpts({ engine: 'orca', functional: 'B2PLYP', basis: 'def2-TZVP' })).input;
    assert.match(b2, /!\s+B2PLYP def2-TZVP D3BJ RIJCOSX def2\/J def2-TZVP\/C/);

    const scs = buildCompChemInput(makeOpts({ engine: 'orca', functional: 'SCS-MP2', basis: 'def2-TZVP' })).input;
    assert.match(scs, /!\s+RI-SCS-MP2 def2-TZVP RIJCOSX def2\/J def2-TZVP\/C/);

    const dlpno = buildCompChemInput(makeOpts({ engine: 'orca', functional: 'DLPNO-CCSD(T)', basis: 'cc-pVTZ' })).input;
    assert.match(dlpno, /!\s+DLPNO-CCSD\(T\) TightPNO cc-pVTZ RIJCOSX AutoAux/);
  });

  it('detects 3D fragments and respects custom per-fragment charges & multiplicities in Counterpoise BSSE', () => {
    const frags = detect3DFragments(WATER_DIMER);
    assert.deepEqual(frags, [1, 1, 1, 2, 2, 2]);

    const ionFrags = detect3DFragments(ION_PAIR_NACL);
    assert.deepEqual(ionFrags, [1, 2]);

    // Ionic pair: Na+ (+1, 1) and Cl- (-1, 1), total (0, 1)
    const gCp = buildCompChemInput(makeOpts({
      engine: 'gaussian',
      atoms: ION_PAIR_NACL,
      counterpoise: true,
      charge: 0,
      mult: 1,
      fragmentStates: [{ charge: 1, mult: 1 }, { charge: -1, mult: 1 }],
    })).input;
    assert.match(gCp, /Counterpoise=2/);
    assert.match(gCp, /\n0 1 1 1 -1 1\n/);
    assert.match(gCp, /Na\(Fragment=1\)/);
    assert.match(gCp, /Cl\(Fragment=2\)/);

    const oCp = buildCompChemInput(makeOpts({
      engine: 'orca',
      atoms: ION_PAIR_NACL,
      counterpoise: true,
      charge: 0,
      mult: 1,
      fragmentStates: [{ charge: 1, mult: 1 }, { charge: -1, mult: 1 }],
    })).input;
    assert.match(oCp, /\* xyz 0 1\n Na/);
    assert.match(oCp, /\$new_job[\s\S]*\* xyz 1 1\n Na[\s\S]*Cl :/);
    assert.match(oCp, /\$new_job[\s\S]*\* xyz -1 1\n Na :[\s\S]*Cl /);
  });

  it('handles wB97X-D dispersion and SMD/CPCM solvation cleanly', () => {
    const gWb = buildCompChemInput(makeOpts({
      engine: 'gaussian',
      functional: 'wB97X-D',
      dispersion: true,
      solventModel: 'smd',
      solventIdx: 0,
    })).input;
    assert.match(gWb, /#p wB97XD\/Def2TZVP SCRF=\(SMD,Solvent=Acetonitrile\)/);
    assert.doesNotMatch(gWb, /EmpiricalDispersion/);

    const oWb = buildCompChemInput(makeOpts({
      engine: 'orca',
      functional: 'wB97X-D',
      dispersion: true,
      solventModel: 'smd',
      solventIdx: 3, // DCM -> CH2Cl2
    })).input;
    assert.match(oWb, /!\s+wB97X-D3 def2-TZVP RIJCOSX def2\/J CPCM TightSCF/);
    assert.match(oWb, /SMDsolvent "Dichloromethane"/);
  });

  it('generates transition state (opt_ts) inputs and appends extraKeywords cleanly', () => {
    const gTs = buildCompChemInput(makeOpts({
      engine: 'gaussian',
      jobType: 'opt_ts',
      extraKeywords: 'Int=UltraFine\nNoSymm',
    }));
    assert.match(gTs.input, /Opt=\(TS,CalcFC,NoEigenTest\) Freq Int=UltraFine NoSymm/);
    assert.equal(gTs.warnings.length, 0);

    const oTs = buildCompChemInput(makeOpts({
      engine: 'orca',
      jobType: 'opt_ts',
      extraKeywords: 'DefGrid3',
    }));
    assert.match(oTs.input, /OptTS Freq TightSCF DefGrid3/);
    assert.match(oTs.input, /%geom\n  Calc_Hess true\nend/);
    assert.equal(oTs.warnings.length, 0);
  });

  it('emits irootmult triplet for ORCA excited-state triplet optimization and clamps root <= nstates', () => {
    const oTrip = buildCompChemInput(makeOpts({
      engine: 'orca',
      jobType: 'opt_s1',
      spinStates: 'triplets',
      nstates: 5,
      root: 9,
    }));
    assert.match(oTrip.input, /nroots 5/);
    assert.match(oTrip.input, /iroot 5/);
    assert.match(oTrip.input, /irootmult triplet/);
  });

  it('warns on invalid spin parity, heavy atoms with Pople basis, and incompatible method/job combinations', () => {
    const badParity = buildCompChemInput(makeOpts({ charge: 0, mult: 2 }));
    assert.ok(badParity.warnings.some((w) => /parity/i.test(w)));

    const heavyPople = buildCompChemInput(makeOpts({
      atoms: [{ element: 'Pd', x: 0, y: 0, z: 0 }, { element: 'Cl', x: 2.3, y: 0, z: 0 }, { element: 'Cl', x: -2.3, y: 0, z: 0 }],
      basis: '6-31G(d,p)',
      charge: 0,
      mult: 1,
    }));
    assert.ok(heavyPople.warnings.some((w) => /Z > 36/i.test(w)));

    const dlpnoOpt = buildCompChemInput(makeOpts({ engine: 'orca', functional: 'DLPNO-CCSD(T)', jobType: 'opt_freq' }));
    assert.ok(dlpnoOpt.warnings.some((w) => /single-point/i.test(w)));

    const mp2Td = buildCompChemInput(makeOpts({ engine: 'gaussian', functional: 'MP2', jobType: 'tddft' }));
    assert.ok(mp2Td.warnings.some((w) => /TD-DFT/i.test(w)));
  });

  it('emits PBE1PBE for PBE0 in Gaussian, keeps PBE0 in ORCA, and warns on ORCA wB97X-D -> wB97X-D3', () => {
    const gPbe0 = buildCompChemInput(makeOpts({ engine: 'gaussian', functional: 'PBE0', basis: 'def2-SVP' }));
    assert.match(gPbe0.input, /#p PBE1PBE\/Def2SVP/);

    const oPbe0 = buildCompChemInput(makeOpts({ engine: 'orca', functional: 'PBE0', basis: 'def2-SVP' }));
    assert.match(oPbe0.input, /! PBE0 def2-SVP/);

    const oWb97 = buildCompChemInput(makeOpts({ engine: 'orca', functional: 'wB97X-D', basis: 'def2-SVP' }));
    assert.match(oWb97.input, /wB97X-D3/);
    assert.ok(oWb97.warnings.some((w) => /wB97X-D3/.test(w)));
  });
});
