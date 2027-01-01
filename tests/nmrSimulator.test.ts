import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildC13HCounts,
  clearNmrPredictionCache,
  mapResponseAtomsToHeavyIndices,
  parseZakodiumResponse,
  predictNmr,
  predictNmrOffline,
  type NmrDrawing,
} from '../src/chemistry/nmrPredictor.ts';
import {
  computeHoseCodes,
  lookupHoseShift,
  type HoseGraphInput,
} from '../src/chemistry/nmrHoseDb.ts';
import {
  expandSignalToSubPeaks,
  formatAcsNmrText,
  formatNmrCsv,
  formatNmrLatexTable,
  simulateNmrSpectrum,
} from '../src/chemistry/nmrSimulator.ts';
import {
  jacobiSymmetricEigen,
  solveQuantumSpinSystem,
} from '../src/chemistry/nmrQuantumSpin.ts';
import {
  NMR_EXPORT_PRESETS,
  buildNmrPublicationSvg,
  computeSignalAssignments,
  createDefaultFigureConfig,
  formatPeakLabelMap,
  getFigureLayout,
  getHeteroatomLabel,
  wrapAcsText,
} from '../src/chemistry/nmrFigureExport.ts';
import {
  buildNmrJcampDx,
  buildPdfFromJpegBytes,
  buildTiffFromRgba,
  parseJcampDx,
} from '../src/chemistry/nmrFigureFormats.ts';
import {
  GIAO_REFERENCE_DEFAULTS,
  giaoEntriesToSignals,
  parseGiaoNmrOutput,
} from '../src/chemistry/nmrGiaoParser.ts';
import {
  buildSolventImpurityOverlay,
  spin1Weights,
} from '../src/chemistry/nmrSolventImpurities.ts';
import { build2dCorrelations } from '../src/chemistry/nmr2d.ts';
import * as OCL from 'openchemlib';
import {
  analyze3dConformerGeometry,
  computeDihedralDeg,
  haasnootAltonaKarplus,
} from '../src/chemistry/nmrKarplus3d.ts';
import {
  extractConnectedComponents,
  predictMixtureNmrOffline,
} from '../src/chemistry/nmrMixture.ts';
import {
  computeShiftMetrics,
  parseExperimentalShiftList,
} from '../src/chemistry/nmrMetrics.ts';

function ethanolDrawing(): NmrDrawing {
  // C0 - C1 - O2
  return {
    atoms: [
      { id: 'c0', element: 'C', x: 0, y: 0 },
      { id: 'c1', element: 'C', x: 40, y: 0 },
      { id: 'o2', element: 'O', x: 80, y: 0 },
    ],
    bonds: [
      { id: 'b0', a: 'c0', b: 'c1', kind: 'single' },
      { id: 'b1', a: 'c1', b: 'o2', kind: 'single' },
    ],
  };
}

function ethylAcetateDrawing(): NmrDrawing {
  // C0(CH3) - C1(=O2) - O3 - C4(CH2) - C5(CH3)
  return {
    atoms: [
      { id: 'c0', element: 'C', x: 0, y: 0 },
      { id: 'c1', element: 'C', x: 40, y: 0 },
      { id: 'o2', element: 'O', x: 40, y: -40 },
      { id: 'o3', element: 'O', x: 80, y: 0 },
      { id: 'c4', element: 'C', x: 120, y: 0 },
      { id: 'c5', element: 'C', x: 160, y: 0 },
    ],
    bonds: [
      { id: 'b0', a: 'c0', b: 'c1', kind: 'single' },
      { id: 'b1', a: 'c1', b: 'o2', kind: 'double' },
      { id: 'b2', a: 'c1', b: 'o3', kind: 'single' },
      { id: 'b3', a: 'o3', b: 'c4', kind: 'single' },
      { id: 'b4', a: 'c4', b: 'c5', kind: 'single' },
    ],
  };
}

function tolueneDrawing(): NmrDrawing {
  // Benzene ring C0..C5 + methyl C6 on C0
  const r = 40;
  const atoms = Array.from({ length: 6 }, (_, i) => ({
    id: `r${i}`,
    element: 'C',
    x: Math.cos((i * Math.PI) / 3) * r,
    y: Math.sin((i * Math.PI) / 3) * r,
  }));
  atoms.push({ id: 'me', element: 'C', x: r * 2, y: 0 });
  const bonds = [
    { id: 'rb0', a: 'r0', b: 'r1', kind: 'double' },
    { id: 'rb1', a: 'r1', b: 'r2', kind: 'single' },
    { id: 'rb2', a: 'r2', b: 'r3', kind: 'double' },
    { id: 'rb3', a: 'r3', b: 'r4', kind: 'single' },
    { id: 'rb4', a: 'r4', b: 'r5', kind: 'double' },
    { id: 'rb5', a: 'r5', b: 'r0', kind: 'single' },
    { id: 'rm', a: 'r0', b: 'me', kind: 'single' },
  ];
  return { atoms, bonds };
}

function benzaldehydeDrawing(): NmrDrawing {
  // Benzene ring C0..C5 + C6(=O7) on C0
  const r = 40;
  const atoms = Array.from({ length: 6 }, (_, i) => ({
    id: `r${i}`,
    element: 'C',
    x: Math.cos((i * Math.PI) / 3) * r,
    y: Math.sin((i * Math.PI) / 3) * r,
  }));
  atoms.push({ id: 'cho', element: 'C', x: r * 2, y: 0 });
  atoms.push({ id: 'o', element: 'O', x: r * 2 + 30, y: -25 });
  const bonds = [
    { id: 'rb0', a: 'r0', b: 'r1', kind: 'aromatic' },
    { id: 'rb1', a: 'r1', b: 'r2', kind: 'aromatic' },
    { id: 'rb2', a: 'r2', b: 'r3', kind: 'aromatic' },
    { id: 'rb3', a: 'r3', b: 'r4', kind: 'aromatic' },
    { id: 'rb4', a: 'r4', b: 'r5', kind: 'aromatic' },
    { id: 'rb5', a: 'r5', b: 'r0', kind: 'aromatic' },
    { id: 'ccho', a: 'r0', b: 'cho', kind: 'single' },
    { id: 'co', a: 'cho', b: 'o', kind: 'double' },
  ];
  return { atoms, bonds };
}

function transBut2EneDrawing(): NmrDrawing {
  // CH3(0) - CH(1) = CH(2) - CH3(3) with methyls on opposite sides of C=C
  return {
    atoms: [
      { id: 'c0', element: 'C', x: 0, y: -30 },
      { id: 'c1', element: 'C', x: 30, y: 0 },
      { id: 'c2', element: 'C', x: 70, y: 0 },
      { id: 'c3', element: 'C', x: 100, y: 30 },
    ],
    bonds: [
      { id: 'b0', a: 'c0', b: 'c1', kind: 'single' },
      { id: 'b1', a: 'c1', b: 'c2', kind: 'double' },
      { id: 'b2', a: 'c2', b: 'c3', kind: 'single' },
    ],
  };
}

// Synthetic V2000 molfile for ethanol with 3 heavy atoms (0:C, 1:C, 2:O) + 6 explicit H (3..8)
const ETHANOL_EXPLICIT_H_MOLFILE = [
  'Ethanol',
  '  Zakodium',
  '',
  '  9  8  0  0  0  0  0  0  0  0999 V2000',
  '    0.0000    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0',
  '    1.0000    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0',
  '    2.0000    0.0000    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0',
  '   -0.5000    0.5000    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0',
  '   -0.5000   -0.5000    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0',
  '    0.0000    0.5000    0.5000 H   0  0  0  0  0  0  0  0  0  0  0  0',
  '    1.0000    0.5000    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0',
  '    1.0000   -0.5000    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0',
  '    2.5000    0.5000    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0',
  '  1  2  1  0  0  0  0',
  '  2  3  1  0  0  0  0',
  '  1  4  1  0  0  0  0',
  '  1  5  1  0  0  0  0',
  '  1  6  1  0  0  0  0',
  '  2  7  1  0  0  0  0',
  '  2  8  1  0  0  0  0',
  '  3  9  1  0  0  0  0',
  'M  END',
].join('\n');

describe('NMR Prediction Parser (Zakodium / nmrdb.org)', () => {
  it('maps 1H explicit H indices back to heavy parent atoms via molfile bond table', () => {
    const ch3 = mapResponseAtomsToHeavyIndices([3, 4, 5], '1H', ETHANOL_EXPLICIT_H_MOLFILE, 3);
    const ch2 = mapResponseAtomsToHeavyIndices([6, 7], '1H', ETHANOL_EXPLICIT_H_MOLFILE, 3);
    const oh = mapResponseAtomsToHeavyIndices([8], '1H', ETHANOL_EXPLICIT_H_MOLFILE, 3);
    assert.deepEqual(ch3, [0]);
    assert.deepEqual(ch2, [1]);
    assert.deepEqual(oh, [2]);
  });

  it('parses a Zakodium 1H response sorted high-to-low ppm', () => {
    const parsed = parseZakodiumResponse({
      data: {
        molfile: ETHANOL_EXPLICIT_H_MOLFILE,
        joinedSignals: [
          { id: 's1', nbAtoms: 3, delta: 1.24, atoms: [3, 4, 5], multiplicity: 't', js: [{ coupling: 7.0, multiplicity: 't' }] },
          { id: 's2', nbAtoms: 2, delta: 3.71, atoms: [6, 7], multiplicity: 'q', js: [{ coupling: 7.0, multiplicity: 'q' }] },
        ],
      },
    }, '1H', 3);

    assert.equal(parsed.signals.length, 2);
    assert.equal(parsed.signals[0].delta, 3.71);
    assert.deepEqual(parsed.signals[0].heavyAtomIndices, [1]);
    assert.equal(parsed.signals[0].multiplicity, 'q');
    assert.equal(parsed.signals[1].delta, 1.24);
    assert.deepEqual(parsed.signals[1].heavyAtomIndices, [0]);
  });

  it('parses a Zakodium 13C response with direct 0-based heavy atom indices', () => {
    const parsed = parseZakodiumResponse({
      data: {
        joinedSignals: [
          { id: 'c0', nbAtoms: 1, delta: 18.4, atoms: [0] },
          { id: 'c1', nbAtoms: 1, delta: 58.2, atoms: [1] },
        ],
      },
    }, '13C', 3);

    assert.equal(parsed.signals[0].delta, 58.2);
    assert.deepEqual(parsed.signals[0].heavyAtomIndices, [1]);
    assert.equal(parsed.signals[0].multiplicity, 's');
    assert.equal(parsed.signals[0].js.length, 0);
  });
});

describe('Offline NMR Predictor (Pure TS)', () => {
  it('predicts ethanol 1H signals matching nmrdb.org (5H C-H by default, 6H with OH)', () => {
    const pred = predictNmrOffline(ethanolDrawing(), '1H', '');
    const totalH = pred.signals.reduce((sum, s) => sum + s.nbAtoms, 0);
    assert.equal(totalH, 5);
    assert.ok(pred.signals.every((s) => !s.heavyAtomIndices.includes(2)));

    const predWithOh = predictNmrOffline(ethanolDrawing(), '1H', '', { includeExchangeable: true });
    assert.equal(predWithOh.signals.reduce((sum, s) => sum + s.nbAtoms, 0), 6);
    assert.ok(predWithOh.signals.some((s) => s.heavyAtomIndices.includes(2) && s.exchangeable));

    const ch2 = pred.signals.find((s) => s.heavyAtomIndices.includes(1));
    const ch3 = pred.signals.find((s) => s.heavyAtomIndices.includes(0));
    assert.ok(ch2 && ch2.delta > 3.2 && ch2.delta < 4.2, `Expected CH2 ~3.6 ppm, got ${ch2?.delta}`);
    assert.ok(ch3 && ch3.delta > 0.8 && ch3.delta < 1.6, `Expected CH3 ~1.2 ppm, got ${ch3?.delta}`);
    assert.equal(ch2.multiplicity, 'q');
    assert.equal(ch3.multiplicity, 't');
  });

  it('predicts ethyl acetate 13C with carbonyl ~170, O-CH2 ~60, and CH3 ~14-26', () => {
    const pred = predictNmrOffline(ethylAcetateDrawing(), '13C', '');
    assert.equal(pred.signals.length, 4);
    assert.ok(pred.signals[0].delta > 165 && pred.signals[0].delta < 178);
    const och2 = pred.signals.find((s) => s.heavyAtomIndices.includes(4));
    assert.ok(och2 && och2.delta > 55 && och2.delta < 75, `Expected OCH2 ~60-68 ppm, got ${och2?.delta}`);
  });

  it('groups symmetric aromatic positions in toluene', () => {
    const predH = predictNmrOffline(tolueneDrawing(), '1H', '');
    const totalH = predH.signals.reduce((s, x) => s + x.nbAtoms, 0);
    assert.equal(totalH, 8);
    const me = predH.signals.find((s) => s.heavyAtomIndices.includes(6));
    assert.ok(me && me.delta > 2.0 && me.delta < 2.6, `Expected benzylic CH3 ~2.3 ppm, got ${me?.delta}`);
  });

  it('detects aldehyde CHO proton around 9.75 ppm and carbonyl C ~195 ppm', () => {
    const predH = predictNmrOffline(benzaldehydeDrawing(), '1H', '');
    assert.ok(predH.signals.some((s) => s.delta > 9.4 && s.delta < 10.2));
    const predC = predictNmrOffline(benzaldehydeDrawing(), '13C', '');
    assert.ok(predC.signals.some((s) => s.delta > 190 && s.delta < 205));
  });

  it('estimates trans alkene coupling ~15 Hz from 2D geometry', () => {
    const pred = predictNmrOffline(transBut2EneDrawing(), '1H', '');
    const alkeneSig = pred.signals.find((s) => s.delta > 5.0 && s.delta < 6.0);
    assert.ok(alkeneSig, 'Expected alkene signal around 5.4 ppm');
    assert.ok(alkeneSig.js.some((j) => j.coupling >= 14 && j.coupling <= 16.5));
  });
});

describe('Lorentzian Simulator & ACS Formatter', () => {
  it('expands a quartet into 4 sub-peaks with 1:3:3:1 relative weights', () => {
    const subs = expandSignalToSubPeaks({
      id: 'q1',
      nucleus: '1H',
      delta: 4.1,
      nbAtoms: 2,
      multiplicity: 'q',
      js: [{ coupling: 7.1, multiplicity: 'q' }],
      heavyAtomIndices: [0],
    }, 400);

    assert.equal(subs.length, 4);
    const total = subs.reduce((s, p) => s + p.weight, 0);
    assert.ok(Math.abs(total - 2) < 1e-6);
    assert.ok(Math.abs(subs[1].weight / subs[0].weight - 3) < 1e-6);
  });

  it('preserves sharp peak height in a 220 ppm 13C window via adaptive grid', () => {
    const sim = simulateNmrSpectrum({
      nucleus: '13C',
      frequencyMHz: 100,
      lineWidthHz: 1.0,
      signals: [
        { id: 'c1', nucleus: '13C', delta: 170.7, nbAtoms: 1, multiplicity: 's', js: [], heavyAtomIndices: [0] },
        { id: 'c2', nucleus: '13C', delta: 14.4, nbAtoms: 1, multiplicity: 's', js: [], heavyAtomIndices: [1] },
      ],
    });
    const peak170 = sim.points.filter((p) => Math.abs(p.x - 170.7) < 0.05).reduce((m, p) => Math.max(m, p.y), 0);
    const peak14 = sim.points.filter((p) => Math.abs(p.x - 14.4) < 0.05).reduce((m, p) => Math.max(m, p.y), 0);
    assert.ok(peak170 > 0.95, `Expected peak near 170.7 >= 0.95, got ${peak170}`);
    assert.ok(peak14 > 0.95, `Expected peak near 14.4 >= 0.95, got ${peak14}`);
  });

  it('computes normalized 1H cumulative integral curve from 0 to 1', () => {
    const sim = simulateNmrSpectrum({
      nucleus: '1H',
      frequencyMHz: 400,
      lineWidthHz: 1.2,
      signals: [
        { id: 'a', nucleus: '1H', delta: 4.1, nbAtoms: 2, multiplicity: 'q', js: [{ coupling: 7.1, multiplicity: 'q' }], heavyAtomIndices: [0] },
        { id: 'b', nucleus: '1H', delta: 2.04, nbAtoms: 3, multiplicity: 's', js: [], heavyAtomIndices: [1] },
        { id: 'c', nucleus: '1H', delta: 1.16, nbAtoms: 3, multiplicity: 't', js: [{ coupling: 7.1, multiplicity: 't' }], heavyAtomIndices: [2] },
      ],
    });
    assert.equal(sim.totalAtoms, 8);
    assert.ok(sim.integralCurve[0].y < 0.02);
    assert.ok(sim.integralCurve[sim.integralCurve.length - 1].y > 0.98);
  });

  it('formats publication-ready ACS strings for 1H and 13C', () => {
    const hText = formatAcsNmrText([
      { id: 'c', nucleus: '1H', delta: 1.16, nbAtoms: 3, multiplicity: 't', js: [{ coupling: 7.1, multiplicity: 't' }], heavyAtomIndices: [2] },
      { id: 'a', nucleus: '1H', delta: 4.1, nbAtoms: 2, multiplicity: 'q', js: [{ coupling: 7.1, multiplicity: 'q' }], heavyAtomIndices: [0] },
      { id: 'b', nucleus: '1H', delta: 2.04, nbAtoms: 3, multiplicity: 's', js: [], heavyAtomIndices: [1] },
    ], '1H', 400);
    assert.equal(hText, '¹H NMR (400 MHz) δ 4.10 (q, J = 7.1 Hz, 2H), 2.04 (s, 3H), 1.16 (t, J = 7.1 Hz, 3H).');

    const cText = formatAcsNmrText([
      { id: 'c0', nucleus: '13C', delta: 14.4, nbAtoms: 1, multiplicity: 's', js: [], heavyAtomIndices: [0] },
      { id: 'c1', nucleus: '13C', delta: 170.7, nbAtoms: 1, multiplicity: 's', js: [], heavyAtomIndices: [1] },
      { id: 'c2', nucleus: '13C', delta: 60.4, nbAtoms: 1, multiplicity: 's', js: [], heavyAtomIndices: [2] },
      { id: 'c3', nucleus: '13C', delta: 20.9, nbAtoms: 1, multiplicity: 's', js: [], heavyAtomIndices: [3] },
    ], '13C', 100);
    assert.equal(cText, '¹³C NMR (100 MHz) δ 170.7, 60.4, 20.9, 14.4.');
  });

  it('exports signals tables to RFC-4180 CSV and booktabs LaTeX with totals', () => {
    const signals = [
      { id: 'c', nucleus: '1H' as const, delta: 1.16, nbAtoms: 3, multiplicity: 't', js: [{ coupling: 7.1, multiplicity: 't' }], heavyAtomIndices: [0], label: 'CH₃' },
      { id: 'a', nucleus: '1H' as const, delta: 4.10, nbAtoms: 2, multiplicity: 'q', js: [{ coupling: 7.1, multiplicity: 'q' }], heavyAtomIndices: [1, 2], label: 'CH₂' },
    ];
    const csv = formatNmrCsv(signals, '1H', ['C', 'C', 'C']);
    const lines = csv.split('\n');
    assert.equal(lines[0], 'delta_ppm,multiplicity,J_Hz,integral_H,atoms,label');
    assert.equal(lines[1], '4.10,q,7.1,2,"C2, C3",CH₂');
    assert.equal(lines[2], '1.16,t,7.1,3,C1,CH₃');

    const tex = formatNmrLatexTable(signals, '1H', 400, 'ethyl_acetate', ['C', 'C', 'C']);
    assert.match(tex, /\\begin\{table\}/);
    assert.match(tex, /ethyl\\_acetate/);
    assert.match(tex, /CH\$_3\$/);
    assert.match(tex, /\\textbf\{Total\} & & & 5H & \\\\/);

    const cTex = formatNmrLatexTable([
      { id: 'x', nucleus: '13C', delta: 170.7, nbAtoms: 1, multiplicity: 's', js: [], heavyAtomIndices: [0] },
    ], '13C', 100, 'sample', ['C']);
    assert.match(cTex, /\\textbf\{Total\} & & 1C \\\\/);
  });
});

describe('Hybrid NMR Orchestrator (offlineMode, cache, fallback)', () => {
  it('never calls fetch when offlineMode is true', async () => {
    clearNmrPredictionCache();
    let called = false;
    const fakeFetch: typeof fetch = async () => {
      called = true;
      throw new Error('Should not be called');
    };
    const res = await predictNmr({
      nucleus: '1H',
      molfile: 'FAKE_MOL',
      drawing: ethanolDrawing(),
      preferredEngine: 'online',
      offlineMode: true,
      fetchImpl: fakeFetch,
    });
    assert.equal(called, false);
    assert.equal(res.source, 'offline');
    assert.equal(res.usedFallback, false);
  });

  it('caches successful online responses by (molfile, nucleus)', async () => {
    clearNmrPredictionCache();
    let calls = 0;
    const fakeFetch: typeof fetch = async () => {
      calls += 1;
      return new Response(JSON.stringify({
        data: {
          molfile: ETHANOL_EXPLICIT_H_MOLFILE,
          joinedSignals: [{ id: 's1', nbAtoms: 3, delta: 1.24, atoms: [3, 4, 5], multiplicity: 't', js: [{ coupling: 7.0, multiplicity: 't' }] }],
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    const r1 = await predictNmr({
      nucleus: '1H',
      molfile: 'CACHE_TEST_MOL',
      drawing: ethanolDrawing(),
      preferredEngine: 'online',
      offlineMode: false,
      fetchImpl: fakeFetch,
    });
    const r2 = await predictNmr({
      nucleus: '1H',
      molfile: 'CACHE_TEST_MOL',
      drawing: ethanolDrawing(),
      preferredEngine: 'online',
      offlineMode: false,
      fetchImpl: fakeFetch,
    });
    assert.equal(calls, 1);
    assert.equal(r1.source, 'online');
    assert.equal(r2.source, 'online');
  });

  it('falls back to offline predictor when fetch fails', async () => {
    clearNmrPredictionCache();
    const failingFetch: typeof fetch = async () => {
      throw new Error('network-down');
    };
    const res = await predictNmr({
      nucleus: '1H',
      molfile: 'FALLBACK_MOL',
      drawing: ethanolDrawing(),
      preferredEngine: 'online',
      offlineMode: false,
      fetchImpl: failingFetch,
    });
    assert.equal(res.source, 'offline');
    assert.equal(res.usedFallback, true);
    assert.equal(res.fallbackReason, 'network-down');
    assert.ok(res.signals.length > 0);
  });
});

function pyridineDrawing(): NmrDrawing {
  // N0 - C1 - C2 - C3 - C4 - C5
  const r = 40;
  const elements = ['N', 'C', 'C', 'C', 'C', 'C'];
  return {
    atoms: elements.map((el, i) => ({
      id: `p${i}`,
      element: el,
      x: Math.cos((i * Math.PI) / 3) * r,
      y: Math.sin((i * Math.PI) / 3) * r,
    })),
    bonds: Array.from({ length: 6 }, (_, i) => ({
      id: `pb${i}`,
      a: `p${i}`,
      b: `p${(i + 1) % 6}`,
      kind: 'aromatic',
    })),
  };
}

function furanDrawing(): NmrDrawing {
  // O0 - C1 - C2 - C3 - C4
  const r = 40;
  const elements = ['O', 'C', 'C', 'C', 'C'];
  return {
    atoms: elements.map((el, i) => ({
      id: `f${i}`,
      element: el,
      x: Math.cos((i * 2 * Math.PI) / 5) * r,
      y: Math.sin((i * 2 * Math.PI) / 5) * r,
    })),
    bonds: Array.from({ length: 5 }, (_, i) => ({
      id: `fb${i}`,
      a: `f${i}`,
      b: `f${(i + 1) % 5}`,
      kind: 'aromatic',
    })),
  };
}

function naphthaleneDrawing(): NmrDrawing {
  // Two fused benzene rings sharing C4-C5
  const atoms = [
    { id: 'c0', element: 'C', x: 0, y: 0 },
    { id: 'c1', element: 'C', x: 35, y: -20 },
    { id: 'c2', element: 'C', x: 70, y: 0 },
    { id: 'c3', element: 'C', x: 70, y: 40 },
    { id: 'c4', element: 'C', x: 35, y: 60 },
    { id: 'c5', element: 'C', x: 0, y: 40 },
    { id: 'c6', element: 'C', x: 105, y: -20 },
    { id: 'c7', element: 'C', x: 140, y: 0 },
    { id: 'c8', element: 'C', x: 140, y: 40 },
    { id: 'c9', element: 'C', x: 105, y: 60 },
  ];
  const pairs: Array<[number, number]> = [
    [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0],
    [2, 6], [6, 7], [7, 8], [8, 9], [9, 3],
  ];
  return {
    atoms,
    bonds: pairs.map(([a, b], i) => ({ id: `nb${i}`, a: atoms[a].id, b: atoms[b].id, kind: 'aromatic' })),
  };
}

function butaneDrawing(): NmrDrawing {
  // C0 - C1 - C2 - C3
  return {
    atoms: [
      { id: 'c0', element: 'C', x: 0, y: 0 },
      { id: 'c1', element: 'C', x: 40, y: 0 },
      { id: 'c2', element: 'C', x: 80, y: 0 },
      { id: 'c3', element: 'C', x: 120, y: 0 },
    ],
    bonds: [
      { id: 'b0', a: 'c0', b: 'c1', kind: 'single' },
      { id: 'b1', a: 'c1', b: 'c2', kind: 'single' },
      { id: 'b2', a: 'c2', b: 'c3', kind: 'single' },
    ],
  };
}

function chiralAlcoholDrawing(): NmrDrawing {
  // CH3(0) - CH(1)(OH(2)) - CH2(3) - CH3(4) -> 2-butanol (C1 stereogenic, C3 diastereotopic CH2)
  return {
    atoms: [
      { id: 'c0', element: 'C', x: 0, y: 0 },
      { id: 'c1', element: 'C', x: 40, y: 0 },
      { id: 'o2', element: 'O', x: 40, y: -40 },
      { id: 'c3', element: 'C', x: 80, y: 0 },
      { id: 'c4', element: 'C', x: 120, y: 0 },
    ],
    bonds: [
      { id: 'b0', a: 'c0', b: 'c1', kind: 'single' },
      { id: 'b1', a: 'c1', b: 'o2', kind: 'single' },
      { id: 'b2', a: 'c1', b: 'c3', kind: 'single' },
      { id: 'b3', a: 'c3', b: 'c4', kind: 'single' },
    ],
  };
}

describe('Upgraded Offline Engine (HOSE, Heterocycles, Grant-Paul, Multi-J, Solvents)', () => {
  it('computes canonical HOSE codes and matches curated sphere >= 2 entries', () => {
    const g: HoseGraphInput = {
      elements: ['C', 'C', 'O'],
      hybridization: ['sp3', 'sp3', 'sp3'],
      aromatic: [false, false, false],
      hCounts: [3, 2, 1],
      adj: [
        [{ to: 1, order: 1, aromatic: false }],
        [{ to: 0, order: 1, aromatic: false }, { to: 2, order: 1, aromatic: false }],
        [{ to: 1, order: 1, aromatic: false }],
      ],
    };
    const codesC0 = computeHoseCodes(g, 0, 4);
    assert.ok(codesC0.length >= 2);
    const matchC0 = lookupHoseShift(codesC0, '1H', 2);
    assert.ok(matchC0, 'Expected HOSE match for ethanol CH3');
    assert.equal(matchC0.delta, 1.24);
    assert.ok(matchC0.sphere >= 2);

    const matchC1 = lookupHoseShift(computeHoseCodes(g, 1, 4), '13C', 2);
    assert.ok(matchC1, 'Expected HOSE match for ethanol CH2OH (13C)');
    assert.equal(matchC1.delta, 58.3);
  });

  it('tracks hoseHits on offline predictions and hits ethanol textbook shifts', () => {
    const predH = predictNmrOffline(ethanolDrawing(), '1H', '');
    assert.ok((predH.hoseHits ?? 0) >= 2, `Expected >= 2 HOSE hits for ethanol 1H, got ${predH.hoseHits}`);
    const ch2 = predH.signals.find((s) => s.heavyAtomIndices.includes(1));
    const ch3 = predH.signals.find((s) => s.heavyAtomIndices.includes(0));
    assert.equal(ch2?.delta, 3.71);
    assert.equal(ch3?.delta, 1.24);
  });

  it('predicts heterocycle and fused-aromatic reference shifts (pyridine, furan, naphthalene)', () => {
    const pyrH = predictNmrOffline(pyridineDrawing(), '1H', '');
    assert.ok(pyrH.signals.some((s) => s.delta > 8.4 && s.delta < 8.9), 'Expected pyridine α-H ~8.6 ppm');
    const pyrC = predictNmrOffline(pyridineDrawing(), '13C', '');
    assert.ok(pyrC.signals.some((s) => s.delta > 147 && s.delta < 153), 'Expected pyridine α-C ~150 ppm');

    const furH = predictNmrOffline(furanDrawing(), '1H', '');
    assert.ok(furH.signals.some((s) => s.delta > 7.2 && s.delta < 7.7), 'Expected furan α-H ~7.4 ppm');
    assert.ok(furH.signals.some((s) => s.delta > 6.1 && s.delta < 6.6), 'Expected furan β-H ~6.4 ppm');
    const furC = predictNmrOffline(furanDrawing(), '13C', '');
    assert.ok(furC.signals.some((s) => s.delta > 140 && s.delta < 146), 'Expected furan α-C ~143 ppm');

    const napH = predictNmrOffline(naphthaleneDrawing(), '1H', '');
    assert.ok(napH.signals.some((s) => s.delta > 7.7 && s.delta < 8.0), 'Expected naphthalene α-H ~7.84 ppm');
    const napC = predictNmrOffline(naphthaleneDrawing(), '13C', '');
    assert.ok(napC.signals.some((s) => s.delta > 132 && s.delta < 135), 'Expected naphthalene bridgehead C ~133.5 ppm');
  });

  it('predicts n-butane 13C via Grant-Paul additive rules', () => {
    const predC = predictNmrOffline(butaneDrawing(), '13C', '');
    assert.equal(predC.signals.length, 2);
    const ch2 = predC.signals.find((s) => s.heavyAtomIndices.includes(1));
    const ch3 = predC.signals.find((s) => s.heavyAtomIndices.includes(0));
    assert.ok(ch2 && ch2.delta > 23 && ch2.delta < 27, `Expected n-butane CH2 ~25 ppm, got ${ch2?.delta}`);
    assert.ok(ch3 && ch3.delta > 11.5 && ch3.delta < 15.5, `Expected n-butane CH3 ~13.4 ppm, got ${ch3?.delta}`);
  });

  it('splits diastereotopic CH2 adjacent to a stereogenic center into two 1H AB/ABX signals with reciprocal J', () => {
    const pred = predictNmrOffline(chiralAlcoholDrawing(), '1H', '');
    const totalH = pred.signals.reduce((sum, s) => sum + s.nbAtoms, 0);
    assert.equal(totalH, 9, 'Expected 9 C-H protons in 2-butanol');
    const ch2Pair = pred.signals.filter((s) => s.heavyAtomIndices.includes(3));
    assert.equal(ch2Pair.length, 2, `Expected 2 separate 1H signals for diastereotopic CH2, got ${ch2Pair.length}`);
    assert.ok(ch2Pair.every((s) => s.nbAtoms === 1 && s.diastereotopic));
    assert.ok(ch2Pair.every((s) => s.js.some((j) => j.pathLength === 2 && j.coupling >= 12 && j.coupling <= 15)));
    assert.ok(ch2Pair[0].delta > ch2Pair[1].delta, 'Expected H_a downfield of H_b');
    const ch = pred.signals.find((s) => s.heavyAtomIndices.includes(1));
    assert.ok(ch && ch.multiplicity === 'dqd', `Expected chiral CH dqd, got ${ch?.multiplicity}`);
    assert.deepEqual(ch.js.map((j) => j.coupling), [8.4, 6.3, 5.0]);
  });

  it('applies deuterated solvent offsets (DMSO-d6 vs CDCl3) and formats ACS solvent header', () => {
    const cdcl3 = predictNmrOffline(benzaldehydeDrawing(), '1H', '', { solvent: 'CDCl3' });
    const dmso = predictNmrOffline(benzaldehydeDrawing(), '1H', '', { solvent: 'DMSO-d6' });
    assert.equal(dmso.solvent, 'DMSO-d6');
    const choCdcl3 = cdcl3.signals.find((s) => s.delta > 9.5);
    const choDmso = dmso.signals.find((s) => s.delta > 9.5);
    assert.ok(choCdcl3 && choDmso);
    assert.ok(choDmso.delta > choCdcl3.delta + 0.1, `Expected DMSO-d6 aldehyde shifted downfield: ${choDmso.delta} vs ${choCdcl3.delta}`);

    const acs = formatAcsNmrText([
      { id: 's1', nucleus: '1H', delta: 7.26, nbAtoms: 1, multiplicity: 's', js: [], heavyAtomIndices: [0] },
    ], '1H', 400, 'CDCl₃');
    assert.equal(acs, '¹H NMR (400 MHz, CDCl₃) δ 7.26 (s, 1H).');
  });
});

function phenoxyPropanolDrawing(): NmrDrawing {
  // CC(COC1=CC=CC=C1)O -> 1-phenoxypropan-2-ol
  const r = 40;
  return {
    atoms: [
      { id: 'c0', element: 'C', x: -120, y: 0 },
      { id: 'c1', element: 'C', x: -80, y: 0 },
      { id: 'c2', element: 'C', x: -40, y: 0 },
      { id: 'o3', element: 'O', x: 0, y: 0 },
      { id: 'c4', element: 'C', x: r, y: 0 },
      { id: 'c5', element: 'C', x: r + 20, y: -35 },
      { id: 'c6', element: 'C', x: r + 60, y: -35 },
      { id: 'c7', element: 'C', x: r + 80, y: 0 },
      { id: 'c8', element: 'C', x: r + 60, y: 35 },
      { id: 'c9', element: 'C', x: r + 20, y: 35 },
      { id: 'o10', element: 'O', x: -80, y: -40 },
    ],
    bonds: [
      { id: 'b0', a: 'c0', b: 'c1', kind: 'single' },
      { id: 'b1', a: 'c1', b: 'c2', kind: 'single' },
      { id: 'b2', a: 'c2', b: 'o3', kind: 'single' },
      { id: 'b3', a: 'o3', b: 'c4', kind: 'single' },
      { id: 'b4', a: 'c4', b: 'c5', kind: 'aromatic' },
      { id: 'b5', a: 'c5', b: 'c6', kind: 'aromatic' },
      { id: 'b6', a: 'c6', b: 'c7', kind: 'aromatic' },
      { id: 'b7', a: 'c7', b: 'c8', kind: 'aromatic' },
      { id: 'b8', a: 'c8', b: 'c9', kind: 'aromatic' },
      { id: 'b9', a: 'c9', b: 'c4', kind: 'aromatic' },
      { id: 'b10', a: 'c1', b: 'o10', kind: 'single' },
    ],
  };
}

describe('Peak Height Fidelity (OH broadening, m envelopes, NOE/T1, roofing, 1-phenoxypropan-2-ol)', () => {
  it('predicts 1-phenoxypropan-2-ol 1H with ABX diastereotopic CH2 pair, reciprocal J on CH/CH3, and broad short OH', () => {
    const pred = predictNmrOffline(phenoxyPropanolDrawing(), '1H', '', { includeExchangeable: true });
    assert.equal(pred.signals.reduce((sum, s) => sum + s.nbAtoms, 0), 12, 'Expected 12 total H with OH included');
    const para = pred.signals.find((s) => s.heavyAtomIndices.includes(7));
    const ortho = pred.signals.find((s) => s.heavyAtomIndices.includes(5));
    const oh = pred.signals.find((s) => s.exchangeable);
    const ch = pred.signals.find((s) => s.heavyAtomIndices.includes(1));
    const me = pred.signals.find((s) => s.heavyAtomIndices.includes(0));
    const ch2Pair = pred.signals.filter((s) => s.heavyAtomIndices.includes(2));
    const sim = simulateNmrSpectrum({ nucleus: '1H', signals: pred.signals, frequencyMHz: 400, lineWidthHz: 1.2 });

    assert.ok(para && para.delta < 7.05, `Expected para-H shielded ~6.8-6.95 ppm, got ${para?.delta}`);
    assert.ok(ortho && ortho.delta > (para?.delta ?? 0), `Expected ortho-H downfield of para-H, got ortho=${ortho?.delta} vs para=${para?.delta}`);
    assert.ok(ortho && ortho.js.some((j) => j.pathLength === 3 && j.coupling >= 7.5));
    assert.ok(ortho && ortho.js.some((j) => j.pathLength === 4));

    // ABX around 3.8–4.2 ppm: two separate 1H dd signals cleanly separated from CH(OH)
    assert.equal(ch2Pair.length, 2, `Expected 2 diastereotopic 1H signals for O-CH2, got ${ch2Pair.length}`);
    assert.ok(ch2Pair.every((s) => s.nbAtoms === 1 && s.multiplicity === 'dd'));
    assert.deepEqual(ch2Pair[0].js.map((j) => j.coupling), [9.2, 3.2]);
    assert.deepEqual(ch2Pair[1].js.map((j) => j.coupling), [9.2, 7.5]);
    assert.ok(ch && ch.delta - ch2Pair[0].delta >= 0.2, `Expected CH(OH) cleanly downfield of H_a, got CH=${ch?.delta} vs H_a=${ch2Pair[0].delta}`);

    // Geminal AB roofing: H_a (downfield) must lean toward H_b (upfield) and vice versa, NOT toward CH(OH)
    const haPeaks = sim.subPeaks.filter((p) => p.signalId === ch2Pair[0].id).sort((a, b) => a.ppm - b.ppm);
    const hbPeaks = sim.subPeaks.filter((p) => p.signalId === ch2Pair[1].id).sort((a, b) => a.ppm - b.ppm);
    assert.ok(haPeaks[0].weight > haPeaks[haPeaks.length - 1].weight, 'Expected H_a to roof upfield toward H_b');
    assert.ok(hbPeaks[hbPeaks.length - 1].weight > hbPeaks[0].weight, 'Expected H_b to roof downfield toward H_a');

    // Reciprocal J consistency on CH and CH3
    assert.equal(me?.multiplicity, 'd');
    assert.equal(me?.js[0].coupling, 6.3);
    assert.equal(ch?.multiplicity, 'dqd');
    assert.deepEqual(ch?.js.map((j) => j.coupling), [7.5, 6.3, 3.2]);

    const ohMax = Math.max(...sim.points.filter((p) => Math.abs(p.x - (oh?.delta ?? 0)) < 0.1).map((p) => p.y));
    const meMax = Math.max(...sim.points.filter((p) => Math.abs(p.x - 1.22) < 0.15).map((p) => p.y));
    assert.ok(ohMax < meMax * 0.3, `Expected broad OH peak << CH3 doublet, got OH=${ohMax.toFixed(3)} vs CH3=${meMax.toFixed(3)}`);

    // Kekulé benzene bonds must preserve ortho/meta symmetry (3 aromatic signals: 2H, 2H, 1H)
    const kekule = phenoxyPropanolDrawing();
    kekule.bonds = kekule.bonds.map((b) => {
      if (b.id === 'b4' || b.id === 'b6' || b.id === 'b8') return { ...b, kind: 'double' };
      if (b.id === 'b5' || b.id === 'b7' || b.id === 'b9') return { ...b, kind: 'single' };
      return b;
    });
    const kekPred = predictNmrOffline(kekule, '1H', '');
    const kekAr = kekPred.signals.filter((s) => s.delta > 6.5);
    assert.equal(kekAr.length, 3, `Expected 3 symmetric Ar-H signals for Kekulé ring, got ${kekAr.length}`);
  });

  it('supports simplified firstOrderOnly mode (collapses ABX CH2 to 2H d and CH to sextet)', () => {
    const pred = predictNmrOffline(phenoxyPropanolDrawing(), '1H', '', { firstOrderOnly: true });
    assert.equal(pred.signals.reduce((sum, s) => sum + s.nbAtoms, 0), 11);
    const ch2 = pred.signals.filter((s) => s.heavyAtomIndices.includes(2));
    const ch = pred.signals.find((s) => s.heavyAtomIndices.includes(1));
    assert.equal(ch2.length, 1, 'Expected single equivalent 2H signal in first-order mode');
    assert.equal(ch2[0].nbAtoms, 2);
    assert.equal(ch2[0].multiplicity, 'd');
    assert.ok(!ch2[0].diastereotopic);
    assert.equal(ch?.multiplicity, 'sext');
    assert.equal(ch?.js.length, 1);

    const sim = simulateNmrSpectrum({ nucleus: '1H', signals: pred.signals, frequencyMHz: 400, lineWidthHz: 1.2, enableRoofing: false });
    const dPeaks = sim.subPeaks.filter((p) => p.signalId === ch2[0].id);
    assert.equal(dPeaks.length, 2);
    assert.ok(Math.abs(dPeaks[0].weight - dPeaks[1].weight) < 1e-6, 'Expected equal Pascal doublet weights without roofing');
  });

  it('attenuates quaternary C_ipso relative to CH/CH2/CH3 in 13C 1-phenoxypropan-2-ol and keeps para-C ~121 ppm', () => {
    const pred = predictNmrOffline(phenoxyPropanolDrawing(), '13C', '');
    const ipso = pred.signals.find((s) => s.heavyAtomIndices.includes(4));
    const para = pred.signals.find((s) => s.heavyAtomIndices.includes(7));
    const ch2 = pred.signals.find((s) => s.heavyAtomIndices.includes(2));
    assert.ok(ipso && (ipso.intensityFactor ?? 1) < 0.4, `Expected low NOE/T1 factor for C_ipso, got ${ipso?.intensityFactor}`);
    assert.ok(para && para.delta > 118 && para.delta < 124, `Expected para-C ~121 ppm, got ${para?.delta}`);
    assert.ok(ch2 && ch2.delta > 69 && ch2.delta < 76, `Expected O-CH2 ~72-73 ppm, got ${ch2?.delta}`);

    const sim = simulateNmrSpectrum({ nucleus: '13C', signals: pred.signals, frequencyMHz: 100, lineWidthHz: 1.5 });
    const ipsoH = Math.max(...sim.points.filter((p) => Math.abs(p.x - (ipso?.delta ?? 0)) < 0.5).map((p) => p.y));
    const ch2H = Math.max(...sim.points.filter((p) => Math.abs(p.x - (ch2?.delta ?? 0)) < 0.5).map((p) => p.y));
    assert.ok(ipsoH < ch2H * 0.5, `Expected quaternary C_ipso shorter than CH2, got ${ipsoH.toFixed(3)} vs ${ch2H.toFixed(3)}`);
  });

  it('avoids double-counting alpha-C=O and alpha-Ar in 13C (butan-2-one)', () => {
    // CH3(0)-CH2(1)-C(=O3)(2)-CH3(4)
    const butanone: NmrDrawing = {
      atoms: [
        { id: 'c0', element: 'C', x: 0, y: 0 },
        { id: 'c1', element: 'C', x: 40, y: 0 },
        { id: 'c2', element: 'C', x: 80, y: 0 },
        { id: 'o3', element: 'O', x: 80, y: -40 },
        { id: 'c4', element: 'C', x: 120, y: 0 },
      ],
      bonds: [
        { id: 'b0', a: 'c0', b: 'c1', kind: 'single' },
        { id: 'b1', a: 'c1', b: 'c2', kind: 'single' },
        { id: 'b2', a: 'c2', b: 'o3', kind: 'double' },
        { id: 'b3', a: 'c2', b: 'c4', kind: 'single' },
      ],
    };
    const predC = predictNmrOffline(butanone, '13C', '');
    const ch2 = predC.signals.find((s) => s.heavyAtomIndices.includes(1));
    const ch3co = predC.signals.find((s) => s.heavyAtomIndices.includes(4));
    const ch3 = predC.signals.find((s) => s.heavyAtomIndices.includes(0));
    assert.ok(ch2 && ch2.delta > 34 && ch2.delta < 41, `Expected butan-2-one CH2 ~36.9 ppm, got ${ch2?.delta}`);
    assert.ok(ch3co && ch3co.delta > 26 && ch3co.delta < 33, `Expected butan-2-one CH3CO ~29.3 ppm, got ${ch3co?.delta}`);
    assert.ok(ch3 && ch3.delta > 5 && ch3.delta < 11, `Expected butan-2-one CH3 ~7.9 ppm, got ${ch3?.delta}`);
    const predH = predictNmrOffline(butanone, '1H', '');
    const hCh3co = predH.signals.find((s) => s.heavyAtomIndices.includes(4));
    assert.ok(hCh3co && hCh3co.delta > 2.05 && hCh3co.delta < 2.25, `Expected butan-2-one CH3CO ~2.14 ppm, got ${hCh3co?.delta}`);
  });

  it('handles symmetric rings (cyclohexane, p-xylene), terminal =CH2 alkenes, methyl esters, and aryl alkynes', () => {
    // Cyclohexane: 1H must be a 12H singlet, 13C ~26.9 ppm
    const cyc: NmrDrawing = {
      atoms: Array.from({ length: 6 }, (_, i) => ({ id: `c${i}`, element: 'C', x: Math.cos((i * Math.PI) / 3) * 40, y: Math.sin((i * Math.PI) / 3) * 40 })),
      bonds: Array.from({ length: 6 }, (_, i) => ({ id: `b${i}`, a: `c${i}`, b: `c${(i + 1) % 6}`, kind: 'single' })),
    };
    const cycH = predictNmrOffline(cyc, '1H', '');
    assert.equal(cycH.signals.length, 1);
    assert.equal(cycH.signals[0].nbAtoms, 12);
    assert.equal(cycH.signals[0].multiplicity, 's');
    const cycC = predictNmrOffline(cyc, '13C', '');
    assert.ok(cycC.signals[0].delta > 24 && cycC.signals[0].delta < 29.5, `Expected cyclohexane 13C ~26.9 ppm, got ${cycC.signals[0].delta}`);

    // p-Xylene: aromatic 4H singlet
    const pXyl: NmrDrawing = {
      atoms: [
        ...Array.from({ length: 6 }, (_, i) => ({ id: `r${i}`, element: 'C', x: Math.cos((i * Math.PI) / 3) * 40, y: Math.sin((i * Math.PI) / 3) * 40 })),
        { id: 'm0', element: 'C', x: 80, y: 0 },
        { id: 'm1', element: 'C', x: -80, y: 0 },
      ],
      bonds: [
        ...Array.from({ length: 6 }, (_, i) => ({ id: `rb${i}`, a: `r${i}`, b: `r${(i + 1) % 6}`, kind: 'aromatic' })),
        { id: 'bm0', a: 'r0', b: 'm0', kind: 'single' },
        { id: 'bm1', a: 'r3', b: 'm1', kind: 'single' },
      ],
    };
    const pxAr = predictNmrOffline(pXyl, '1H', '').signals.find((s) => s.delta > 6.5);
    assert.ok(pxAr && pxAr.nbAtoms === 4 && pxAr.multiplicity === 's', `Expected p-xylene Ar-H 4H singlet, got ${pxAr?.nbAtoms}H ${pxAr?.multiplicity}`);

    // Methyl acrylate: terminal =CH2 splits into 2x 1H dd (17.3/1.5 and 10.5/1.5), 13C beta-C ~130.9, OCH3 ~51.7
    const acrylate: NmrDrawing = {
      atoms: [
        { id: 'c0', element: 'C', x: 0, y: 0 },
        { id: 'c1', element: 'C', x: 40, y: 0 },
        { id: 'c2', element: 'C', x: 80, y: 0 },
        { id: 'o3', element: 'O', x: 80, y: -35 },
        { id: 'o4', element: 'O', x: 115, y: 0 },
        { id: 'c5', element: 'C', x: 150, y: 0 },
      ],
      bonds: [
        { id: 'b0', a: 'c0', b: 'c1', kind: 'double' },
        { id: 'b1', a: 'c1', b: 'c2', kind: 'single' },
        { id: 'b2', a: 'c2', b: 'o3', kind: 'double' },
        { id: 'b3', a: 'c2', b: 'o4', kind: 'single' },
        { id: 'b4', a: 'o4', b: 'c5', kind: 'single' },
      ],
    };
    const acrH = predictNmrOffline(acrylate, '1H', '');
    const term = acrH.signals.filter((s) => s.heavyAtomIndices.includes(0));
    assert.equal(term.length, 2, 'Expected 2 inequivalent =CH2 protons in methyl acrylate');
    assert.ok(term.every((s) => s.nbAtoms === 1 && s.multiplicity === 'dd'));
    assert.ok(term.some((s) => s.js.some((j) => j.coupling === 17.3)));
    assert.ok(term.some((s) => s.js.some((j) => j.coupling === 10.5)));
    const acrC = predictNmrOffline(acrylate, '13C', '');
    const ome = acrC.signals.find((s) => s.heavyAtomIndices.includes(5));
    const betaC = acrC.signals.find((s) => s.heavyAtomIndices.includes(0));
    assert.ok(ome && ome.delta > 50 && ome.delta < 53.5, `Expected methyl ester OCH3 ~51.7 ppm, got ${ome?.delta}`);
    assert.ok(betaC && betaC.delta > 128 && betaC.delta < 134, `Expected acrylate C_beta ~130.9 ppm, got ${betaC?.delta}`);

    // Phenylacetylene: terminal alkyne 1H ~3.08, 13C ~83.6 / 77.2
    const phyn: NmrDrawing = {
      atoms: [
        ...Array.from({ length: 6 }, (_, i) => ({ id: `r${i}`, element: 'C', x: Math.cos((i * Math.PI) / 3) * 40, y: Math.sin((i * Math.PI) / 3) * 40 })),
        { id: 'c6', element: 'C', x: 80, y: 0 },
        { id: 'c7', element: 'C', x: 120, y: 0 },
      ],
      bonds: [
        ...Array.from({ length: 6 }, (_, i) => ({ id: `rb${i}`, a: `r${i}`, b: `r${(i + 1) % 6}`, kind: 'aromatic' })),
        { id: 'b6', a: 'r0', b: 'c6', kind: 'single' },
        { id: 'b7', a: 'c6', b: 'c7', kind: 'triple' },
      ],
    };
    const alkH = predictNmrOffline(phyn, '1H', '').signals.find((s) => s.heavyAtomIndices.includes(7));
    assert.ok(alkH && alkH.delta > 2.9 && alkH.delta < 3.25, `Expected phenylacetylene ≡CH ~3.08 ppm, got ${alkH?.delta}`);
    const alkC = predictNmrOffline(phyn, '13C', '').signals.filter((s) => s.heavyAtomIndices.includes(6) || s.heavyAtomIndices.includes(7));
    assert.ok(alkC.some((s) => s.delta > 82 && s.delta < 86));
    assert.ok(alkC.some((s) => s.delta > 75 && s.delta < 80));
  });

  it('renders unresolved multiplet (m) with or without unspecified J as a multi-line envelope', () => {
    const subsNoJ = expandSignalToSubPeaks({
      id: 'm1',
      nucleus: '1H',
      delta: 4.15,
      nbAtoms: 1,
      multiplicity: 'm',
      js: [],
      heavyAtomIndices: [0],
    }, 400, 1.2);
    assert.ok(subsNoJ.length >= 5, `Expected multi-line envelope for unresolved m, got ${subsNoJ.length}`);
    assert.ok(Math.abs(subsNoJ.reduce((s, p) => s + p.weight, 0) - 1) < 1e-6);

    const subsWithJ = expandSignalToSubPeaks({
      id: 'm2',
      nucleus: '1H',
      delta: 1.94,
      nbAtoms: 1,
      multiplicity: 'm',
      js: [{ coupling: 7.1 }],
      heavyAtomIndices: [0],
    }, 400, 1.2);
    assert.ok(subsWithJ.length >= 5, `Expected multi-line envelope for m with unspecified J, got ${subsWithJ.length}`);
  });

  it('applies mild AB roofing leaning coupled doublets toward each other while conserving area', () => {
    const sim = simulateNmrSpectrum({
      nucleus: '1H',
      frequencyMHz: 400,
      lineWidthHz: 1.0,
      signals: [
        { id: 'a', nucleus: '1H', delta: 7.02, nbAtoms: 2, multiplicity: 'd', js: [{ coupling: 8.0, multiplicity: 'd' }], heavyAtomIndices: [0] },
        { id: 'b', nucleus: '1H', delta: 6.82, nbAtoms: 2, multiplicity: 'd', js: [{ coupling: 8.0, multiplicity: 'd' }], heavyAtomIndices: [1] },
      ],
    });
    const aPeaks = sim.subPeaks.filter((p) => p.signalId === 'a').sort((p, q) => p.ppm - q.ppm); // [lower ppm = inner, higher ppm = outer]
    const bPeaks = sim.subPeaks.filter((p) => p.signalId === 'b').sort((p, q) => p.ppm - q.ppm); // [lower ppm = outer, higher ppm = inner]
    assert.ok(aPeaks[0].weight > aPeaks[1].weight, 'Expected A doublet inner line taller than outer line');
    assert.ok(bPeaks[1].weight > bPeaks[0].weight, 'Expected B doublet inner line taller than outer line');
    const aTotal = aPeaks.reduce((s, p) => s + p.weight, 0);
    assert.ok(Math.abs(aTotal - 2) < 1e-6);
  });

  it('builds publication figure SVG across presets with customizable title, structure, and ACS footer', () => {
    const drawing = ethanolDrawing();
    const pred = predictNmrOffline(drawing, '1H', '');
    const spectrum = simulateNmrSpectrum({ nucleus: '1H', signals: pred.signals, frequencyMHz: 400, lineWidthHz: 1.2 });
    const acsPreset = NMR_EXPORT_PRESETS.find((p) => p.id === 'acs')!;
    const darkPreset = NMR_EXPORT_PRESETS.find((p) => p.id === 'dark')!;
    const cfg = createDefaultFigureConfig('Ethanol Sample <A>', '1H NMR (400 MHz, CDCl3)', false, false);

    const svgAcs = buildNmrPublicationSvg({
      config: {
        ...cfg,
        preset: acsPreset.id,
        curveColor: acsPreset.curveColor,
        backgroundColor: acsPreset.backgroundColor,
        showStructure: true,
        showAcsFooter: true,
      },
      nucleus: '1H',
      frequency: 400,
      solventLabel: 'CDCl₃',
      residualPpm: 7.26,
      sourceLabel: 'Offline',
      signals: pred.signals,
      spectrum,
      drawing,
      viewMin: 0,
      viewMax: 5,
      insetRange: null,
      acsText: formatAcsNmrText(pred.signals, '1H', 400, 'CDCl₃'),
    });
    assert.ok(svgAcs.startsWith('<?xml version="1.0" encoding="UTF-8"?>') && svgAcs.includes('<svg ') && svgAcs.endsWith('</svg>'));
    assert.ok(!/font-family="[^"]*"[A-Za-z]/.test(svgAcs), 'SVG font-family attribute must not contain unescaped double quotes');
    assert.ok(svgAcs.includes('Ethanol Sample &lt;A&gt;'));
    assert.ok(svgAcs.includes(acsPreset.curveColor));
    assert.ok(svgAcs.includes('¹H NMR (400 MHz, CDCl₃)'));

    const svgDarkMinimal = buildNmrPublicationSvg({
      config: {
        ...cfg,
        preset: darkPreset.id,
        curveColor: darkPreset.curveColor,
        backgroundColor: darkPreset.backgroundColor,
        showStructure: false,
        showAcsFooter: false,
      },
      nucleus: '1H',
      frequency: 400,
      solventLabel: 'CDCl₃',
      residualPpm: 7.26,
      sourceLabel: 'Offline',
      signals: pred.signals,
      spectrum,
      drawing,
      viewMin: 0,
      viewMax: 5,
      insetRange: null,
      acsText: formatAcsNmrText(pred.signals, '1H', 400, 'CDCl₃'),
    });
    assert.ok(svgDarkMinimal.includes(darkPreset.backgroundColor));
    assert.ok(svgDarkMinimal.includes(darkPreset.curveColor));
    assert.ok(!svgDarkMinimal.includes('¹H NMR (400 MHz, CDCl₃) δ'));

    // ACS, MNova, and TopSpin use authentic vertical rotated peak picking
    assert.ok(svgAcs.includes('rotate(-90 '), 'Expected ACS preset to render vertical rotated peak picking');
    const topspin = NMR_EXPORT_PRESETS.find((p) => p.id === 'topspin')!;
    const svgTopspin = buildNmrPublicationSvg({
      config: {
        ...cfg,
        preset: topspin.id,
        curveColor: topspin.curveColor,
        integralColor: topspin.integralColor,
        peakLabelColor: topspin.peakLabelColor,
        peakLabelStyle: topspin.peakLabelStyle,
        structurePos: { x: 240, y: 80 },
      },
      nucleus: '1H',
      frequency: 400,
      solventLabel: 'CDCl₃',
      residualPpm: 7.26,
      sourceLabel: 'Offline',
      signals: pred.signals,
      spectrum,
      drawing,
      viewMin: 0,
      viewMax: 5,
      insetRange: null,
      acsText: formatAcsNmrText(pred.signals, '1H', 400, 'CDCl₃'),
    });
    assert.ok(svgTopspin.includes('rotate(-90 '));
    assert.ok(svgTopspin.includes(topspin.curveColor));
    assert.ok(svgTopspin.includes('x="240" y="80"'), 'Expected custom dragged structurePos reflected in SVG');

    // Heteroatom implicit H labels (OH, HO, NH2, O-)
    const amineDraw: NmrDrawing = {
      atoms: [
        { id: 'n0', element: 'N', x: 0, y: 0 },
        { id: 'c1', element: 'C', x: 40, y: 0 },
        { id: 'o2', element: 'O', x: 80, y: 0 },
      ],
      bonds: [
        { id: 'b0', a: 'n0', b: 'c1', kind: 'single' },
        { id: 'b1', a: 'c1', b: 'o2', kind: 'single' },
      ],
    };
    assert.equal(getHeteroatomLabel(amineDraw.atoms[0], amineDraw), 'H₂N');
    assert.equal(getHeteroatomLabel(amineDraw.atoms[1], amineDraw), null);
    assert.equal(getHeteroatomLabel(amineDraw.atoms[2], amineDraw), 'OH');

    // Wrapped ACS footer prints full text without truncation ellipsis
    const longAcs = '¹H NMR (400 MHz, CDCl₃) δ 7.26 (d, J = 8.4 Hz, 2H), 6.95 (t, J = 7.4 Hz, 2H), 6.82 (tt, J = 7.4, 1.1 Hz, 1H), 4.22 (dqd, J = 7.5, 6.3, 3.2 Hz, 1H), 3.96 (dd, J = 9.2, 3.2 Hz, 1H), 3.80 (dd, J = 9.2, 7.5 Hz, 1H), 1.24 (d, J = 6.3 Hz, 3H).';
    const lines = wrapAcsText(longAcs, 100);
    assert.ok(lines.length >= 2);
    assert.ok(lines.join(' ') === longAcs);

    const svgFull = buildNmrPublicationSvg({
      config: {
        ...cfg,
        showSourceTag: false,
        insets: [{ id: 'i1', min: 1.0, max: 1.5, pos: null, scale: 1 }],
      },
      nucleus: '1H',
      frequency: 400,
      solventLabel: 'CDCl₃',
      residualPpm: 7.26,
      sourceLabel: 'Predicted locally (HOSE + AB/ABX)',
      signals: pred.signals,
      spectrum,
      drawing: amineDraw,
      viewMin: spectrum.minPpm,
      viewMax: spectrum.maxPpm,
      insetRange: null,
      acsText: longAcs,
    });
    assert.ok(!svgFull.includes('Predicted locally'), 'Expected source tag hidden by default');
    assert.ok(!svgFull.includes('…'), 'Expected no truncation ellipsis in wrapped ACS footer');
    assert.ok(svgFull.includes('1.24') && svgFull.includes('6.3 Hz, 3H).'), 'Expected tail of wrapped ACS footer without truncation');
    assert.ok(svgFull.includes('H₂N') && svgFull.includes('OH'), 'Expected implicit H labels in exported 2D structure');
    assert.ok(svgFull.includes('1.50–1.00 ppm'), 'Expected custom zoom expansion inset rendered');
  });

  it('encodes PDF 1.4, RGB TIFF with DPI tags, and JCAMP-DX 5.00 spectral files', () => {
    // Minimal synthetic JPEG payload check
    const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);
    const pdf = buildPdfFromJpegBytes(fakeJpeg, 800, 400, 468);
    const pdfAscii = new TextDecoder('latin1').decode(pdf);
    assert.ok(pdfAscii.startsWith('%PDF-1.4\n'));
    assert.ok(pdfAscii.includes('/Filter /DCTDecode'));
    assert.ok(pdfAscii.includes('/MediaBox [0 0 468 234]'));
    assert.ok(pdfAscii.endsWith('%%EOF\n'));

    // 2x2 RGBA -> uncompressed baseline RGB TIFF at 300 DPI
    const rgba = new Uint8ClampedArray([
      255, 0, 0, 255,
      0, 255, 0, 255,
      0, 0, 255, 255,
      255, 255, 255, 255,
    ]);
    const tiff = buildTiffFromRgba(rgba, 2, 2, 300);
    assert.deepEqual(Array.from(tiff.slice(0, 4)), [0x49, 0x49, 0x2a, 0x00]);
    const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
    const numTags = view.getUint16(8, true);
    assert.equal(numTags, 11);
    const expectedStripOffset = 8 + (2 + 11 * 12 + 4) + 6 + 8 + 8;
    assert.equal(tiff.byteLength, expectedStripOffset + 2 * 2 * 3);
    const xResOffset = 8 + (2 + 11 * 12 + 4) + 6;
    assert.equal(view.getUint32(xResOffset, true), 300);
    assert.equal(view.getUint32(xResOffset + 4, true), 1);

    // JCAMP-DX 5.00 uniform-grid spectrum export
    const pred = predictNmrOffline(ethanolDrawing(), '1H', '');
    const spectrum = simulateNmrSpectrum({ nucleus: '1H', signals: pred.signals, frequencyMHz: 400, lineWidthHz: 1.2 });
    const jdx = buildNmrJcampDx({
      title: 'Ethanol',
      nucleus: '1H',
      frequencyMHz: 400,
      solventLabel: 'CDCl₃',
      spectrum,
      nPoints: 128,
    });
    assert.ok(jdx.includes('##JCAMP-DX=5.00'));
    assert.ok(jdx.includes('##.OBSERVE NUCLEUS=^1H'));
    assert.ok(jdx.includes('##.SOLVENT NAME=CDCl3'));
    assert.ok(jdx.includes('##NPOINTS=128'));
    assert.ok(jdx.includes('##XYDATA=(X++(Y..Y))'));
    assert.ok(jdx.trimEnd().endsWith('##END='));
  });
});

describe('13C NMR Engine Accuracy (Alkenes, Alkynes, Carbonyls, Cycles, Fused Heterocycles)', () => {
  const mk = (atoms: Array<[string, number?, number?]>, bonds: Array<[number, number, string?]>,): NmrDrawing => ({
    atoms: atoms.map((a, i) => ({ id: `a${i}`, element: a[0], x: a[1] ?? i * 40, y: a[2] ?? 0 })),
    bonds: bonds.map((b, i) => ({ id: `b${i}`, a: `a${b[0]}`, b: `a${b[1]}`, kind: (b[2] ?? 'single') as 'single' | 'double' | 'triple' | 'aromatic' })),
  });
  const ring = (n: number, els?: string[], kind = 'aromatic'): NmrDrawing => mk(
    Array.from({ length: n }, (_, i) => [els?.[i] ?? 'C', Math.cos((i * 2 * Math.PI) / n) * 40, Math.sin((i * 2 * Math.PI) / n) * 40]),
    Array.from({ length: n }, (_, i) => [i, (i + 1) % n, kind]),
  );
  const fused65 = (het: string): NmrDrawing => mk(
    [['C', 0, 0], ['C', 35, -20], ['C', 70, 0], ['C', 70, 40], ['C', 35, 60], ['C', 0, 40], [het, 108, -12], ['C', 131, 20], ['C', 108, 52]],
    [[0, 1, 'aromatic'], [1, 2, 'aromatic'], [2, 3, 'aromatic'], [3, 4, 'aromatic'], [4, 5, 'aromatic'], [5, 0, 'aromatic'], [2, 6, 'aromatic'], [6, 7, 'aromatic'], [7, 8, 'aromatic'], [8, 3, 'aromatic']],
  );
  const shiftOf = (d: NmrDrawing, idx: number): number => {
    const s = predictNmrOffline(d, '13C', '').signals.find((sig) => sig.heavyAtomIndices.includes(idx));
    assert.ok(s, `Missing 13C signal for atom index ${idx}`);
    return s.delta;
  };
  const near = (actual: number, expected: number, tol: number, label: string) => {
    assert.ok(Math.abs(actual - expected) <= tol, `${label}: expected ${expected} ± ${tol}, got ${actual.toFixed(1)}`);
  };

  it('predicts polarized alkenes (acrylonitrile, vinyl acetate, styrene) and terminal/internal alkynes accurately', () => {
    const acr = mk([['C'], ['C'], ['C'], ['N']], [[0, 1, 'double'], [1, 2], [2, 3, 'triple']]);
    near(shiftOf(acr, 0), 137.4, 1.5, 'acrylonitrile =CH2');
    near(shiftOf(acr, 1), 108.1, 1.5, 'acrylonitrile CH=');

    const va = mk([['C'], ['C'], ['O'], ['C'], ['O'], ['C']], [[0, 1, 'double'], [1, 2], [2, 3], [3, 4, 'double'], [3, 5]]);
    near(shiftOf(va, 0), 97.6, 1.5, 'vinyl acetate =CH2');
    near(shiftOf(va, 1), 141.3, 1.5, 'vinyl acetate CH=');
    near(shiftOf(va, 3), 168.0, 1.5, 'vinyl acetate C=O');

    const b1 = mk([['C'], ['C'], ['C'], ['C']], [[0, 1, 'triple'], [1, 2], [2, 3]]);
    const b2 = mk([['C'], ['C'], ['C'], ['C']], [[0, 1], [1, 2, 'triple'], [2, 3]]);
    near(shiftOf(b1, 0), 68.2, 1.5, '1-butyne ≡CH');
    near(shiftOf(b1, 1), 84.9, 1.5, '1-butyne ≡C-');
    near(shiftOf(b2, 1), 74.8, 1.5, '2-butyne C≡C');
  });

  it('uses exact BFS distance layers for strained/heterocyclic rings and prevents aromatic γ double-counting', () => {
    near(shiftOf(ring(3, undefined, 'single'), 0), -2.6, 1.5, 'cyclopropane');
    near(shiftOf(ring(4, undefined, 'single'), 0), 22.4, 1.5, 'cyclobutane');
    near(shiftOf(ring(5, undefined, 'single'), 0), 25.6, 1.5, 'cyclopentane');
    near(shiftOf(ring(6, undefined, 'single'), 0), 26.9, 1.5, 'cyclohexane');
    near(shiftOf(ring(5, ['O', 'C', 'C', 'C', 'C'], 'single'), 1), 67.9, 1.5, 'THF C2');
    near(shiftOf(ring(5, ['O', 'C', 'C', 'C', 'C'], 'single'), 2), 25.6, 1.5, 'THF C3');
    near(shiftOf(ring(6, ['O', 'C', 'C', 'O', 'C', 'C'], 'single'), 1), 67.1, 1.5, '1,4-dioxane');
    near(shiftOf(ring(6, ['N', 'C', 'C', 'C', 'C', 'C'], 'single'), 1), 47.7, 2.0, 'piperidine C2');

    // Cyclohexanone C=O, C2, C3, C4
    const cycBase = ring(6, undefined, 'single');
    const chone = mk([...cycBase.atoms.map((a): [string, number, number] => [a.element, a.x, a.y]), ['O', 80, 0]], [
      ...cycBase.bonds.map((b): [number, number, string] => [Number(b.a.slice(1)), Number(b.b.slice(1)), b.kind]),
      [0, 6, 'double'],
    ]);
    near(shiftOf(chone, 0), 212.1, 1.5, 'cyclohexanone C=O');
    near(shiftOf(chone, 1), 42.0, 2.0, 'cyclohexanone C2');
    near(shiftOf(chone, 2), 27.0, 2.0, 'cyclohexanone C3');
    near(shiftOf(chone, 3), 25.0, 2.0, 'cyclohexanone C4');

    // Ethylbenzene CH3 must not get shielded by aromatic ortho carbons
    const ebBase = ring(6);
    const eb = mk([...ebBase.atoms.map((a): [string, number, number] => [a.element, a.x, a.y]), ['C', 80, 0], ['C', 120, 0]], [
      ...ebBase.bonds.map((b): [number, number, string] => [Number(b.a.slice(1)), Number(b.b.slice(1)), b.kind]),
      [0, 6, 'single'],
      [6, 7, 'single'],
    ]);
    near(shiftOf(eb, 7), 15.6, 1.0, 'ethylbenzene CH3');

    // Benzofuran & benzothiophene
    near(shiftOf(fused65('O'), 2), 155.1, 1.5, 'benzofuran C7a');
    near(shiftOf(fused65('O'), 7), 145.0, 1.5, 'benzofuran C2');
    near(shiftOf(fused65('O'), 8), 106.6, 1.5, 'benzofuran C3');
    near(shiftOf(fused65('S'), 7), 126.3, 1.5, 'benzothiophene C2');
    near(shiftOf(fused65('S'), 8), 123.9, 1.5, 'benzothiophene C3');
  });

  it('handles conjugated carbonyls, DMF, alcohols, and renders clean 13C figure without integrals', () => {
    const dmf = mk([['C'], ['O'], ['N'], ['C'], ['C']], [[0, 1, 'double'], [0, 2], [2, 3], [2, 4]]);
    near(shiftOf(dmf, 0), 162.6, 1.5, 'DMF CHO');
    near(shiftOf(dmf, 3), 36.5, 1.5, 'DMF CH3');

    const ipoh = mk([['C'], ['C'], ['C'], ['O']], [[0, 1], [1, 2], [1, 3]]);
    near(shiftOf(ipoh, 1), 64.5, 1.5, '2-propanol CH');
    near(shiftOf(ipoh, 0), 25.4, 1.5, '2-propanol CH3');

    const tbuoh = mk([['C'], ['C'], ['C'], ['C'], ['O']], [[0, 1], [0, 2], [0, 3], [0, 4]]);
    near(shiftOf(tbuoh, 0), 69.0, 1.5, 'tert-butanol C');
    near(shiftOf(tbuoh, 1), 31.3, 1.5, 'tert-butanol CH3');

    const pred = predictNmrOffline(dmf, '13C', '');
    const sim = simulateNmrSpectrum({ nucleus: '13C', signals: pred.signals, frequencyMHz: 100, lineWidthHz: 1.5 });
    const cfg = createDefaultFigureConfig('DMF', '¹³C NMR (100 MHz, CDCl₃)', false, false);
    const svg = buildNmrPublicationSvg({
      config: { ...cfg, showIntegrals: true, showSourceTag: true },
      nucleus: '13C',
      frequency: 100,
      solventLabel: 'CDCl₃',
      residualPpm: 77.16,
      sourceLabel: 'Predicted by Radicraft',
      signals: pred.signals,
      spectrum: sim,
      drawing: dmf,
      viewMin: 0,
      viewMax: 220,
      insetRange: null,
      acsText: formatAcsNmrText(pred.signals, '13C', 100, 'CDCl₃'),
    });
    assert.ok(svg.includes('Predicted by Radicraft'));
    assert.ok(svg.includes('CDCl₃ 77.16'));
    assert.ok(svg.includes('162.6'));
    assert.ok(svg.includes('id="nmr-plot-clip"'));
    assert.ok(!svg.includes('1.00') && !svg.includes('1H'), '13C SVG must not show 1H integral labels');
  });

  it('simulates DEPT-135 and DEPT-90 phase editing and renders centered DEPT-135 SVG without quaternary labels', () => {
    // Ethyl propanoate: CH3(0)-CH2(1)-C(=O(3))(2)-O(4)-CH2(5)-CH3(6) -> has CH3, CH2, quaternary C=O
    const ep = mk(
      [['C'], ['C'], ['C'], ['O'], ['O'], ['C'], ['C']],
      [[0, 1], [1, 2], [2, 3, 'double'], [2, 4], [4, 5], [5, 6]],
    );
    const epPred = predictNmrOffline(ep, '13C', '');
    const epH = buildC13HCounts(ep, epPred.signals);
    const sigByIdx = (idx: number) => epPred.signals.find((s) => s.heavyAtomIndices.includes(idx))!;
    const sCo = sigByIdx(2);
    const sOCh2 = sigByIdx(5);
    const sCh3 = sigByIdx(0);

    assert.equal(epH[sCo.id], 0, 'C=O must have 0 attached H');
    assert.equal(epH[sOCh2.id], 2, 'OCH2 must have 2 attached H');
    assert.equal(epH[sCh3.id], 3, 'CH3 must have 3 attached H');

    const dept135 = simulateNmrSpectrum({
      nucleus: '13C',
      signals: epPred.signals,
      frequencyMHz: 100,
      lineWidthHz: 1.5,
      c13DeptMode: 'dept135',
      c13HCounts: epH,
    });
    assert.equal(dept135.c13DeptMode, 'dept135');
    assert.equal(dept135.deptSigns?.[sCo.id], 0, 'quaternary C=O must be suppressed in DEPT-135');
    assert.equal(dept135.deptSigns?.[sOCh2.id], -1, 'CH2 must be inverted in DEPT-135');
    assert.equal(dept135.deptSigns?.[sCh3.id], 1, 'CH3 must be positive in DEPT-135');
    assert.ok(dept135.points.some((p) => p.y < -0.2), 'DEPT-135 curve must contain negative CH2 peak');
    assert.ok(dept135.points.some((p) => p.y > 0.2), 'DEPT-135 curve must contain positive CH3 peak');

    const cfg = createDefaultFigureConfig('Ethyl propanoate', 'DEPT-135 (100 MHz, CDCl₃)', false, false);
    const svg135 = buildNmrPublicationSvg({
      config: { ...cfg, showSourceTag: true },
      nucleus: '13C',
      frequency: 100,
      solventLabel: 'CDCl₃',
      residualPpm: 77.16,
      sourceLabel: 'Predicted by Radicraft',
      signals: epPred.signals,
      spectrum: dept135,
      drawing: ep,
      viewMin: 0,
      viewMax: 220,
      insetRange: null,
      acsText: formatAcsNmrText(epPred.signals, '13C', 100, 'CDCl₃'),
    });
    assert.ok(svg135.includes(sOCh2.delta.toFixed(1)), 'DEPT-135 SVG must label negative CH2 peak');
    assert.ok(!svg135.includes(`>${sCo.delta.toFixed(1)}</text>`), 'DEPT-135 SVG must hide suppressed quaternary peak label');

    // 2-Propanol: CH(1) and CH3(0,2) -> only CH survives in DEPT-90
    const ipoh = mk([['C'], ['C'], ['C'], ['O']], [[0, 1], [1, 2], [1, 3]]);
    const ipPred = predictNmrOffline(ipoh, '13C', '');
    const ipH = buildC13HCounts(ipoh, ipPred.signals);
    const sCh = ipPred.signals.find((s) => s.heavyAtomIndices.includes(1))!;
    const sIpCh3 = ipPred.signals.find((s) => s.heavyAtomIndices.includes(0))!;
    const dept90 = simulateNmrSpectrum({
      nucleus: '13C',
      signals: ipPred.signals,
      frequencyMHz: 100,
      lineWidthHz: 1.5,
      c13DeptMode: 'dept90',
      c13HCounts: ipH,
    });
    assert.equal(dept90.deptSigns?.[sCh.id], 1, 'CH must remain positive in DEPT-90');
    assert.equal(dept90.deptSigns?.[sIpCh3.id], 0, 'CH3 must be suppressed in DEPT-90');
    assert.ok(dept90.points.every((p) => p.y >= 0), 'DEPT-90 curve must be non-negative');
  });

  it('validates DEPT-135 and DEPT-90 across varied functional groups (aromatic, alkene, alkyne, cyclic ketone, nitrile, heterocycle)', () => {
    const checkDept = (name: string, d: NmrDrawing, expectedHByIdx: Record<number, number>) => {
      const pred = predictNmrOffline(d, '13C', '');
      const hMap = buildC13HCounts(d, pred.signals);
      const d135 = simulateNmrSpectrum({ nucleus: '13C', signals: pred.signals, frequencyMHz: 100, lineWidthHz: 1.5, c13DeptMode: 'dept135', c13HCounts: hMap });
      const d90 = simulateNmrSpectrum({ nucleus: '13C', signals: pred.signals, frequencyMHz: 100, lineWidthHz: 1.5, c13DeptMode: 'dept90', c13HCounts: hMap });
      for (const [idxStr, expH] of Object.entries(expectedHByIdx)) {
        const idx = Number(idxStr);
        const sig = pred.signals.find((s) => s.heavyAtomIndices.includes(idx));
        assert.ok(sig, `${name}: missing signal for atom ${idx}`);
        assert.equal(hMap[sig.id], expH, `${name}: atom ${idx} expected ${expH}H`);
        const exp135 = expH === 0 ? 0 : expH === 2 ? -1 : 1;
        const exp90 = expH === 1 ? 1 : 0;
        assert.equal(d135.deptSigns?.[sig.id], exp135, `${name}: DEPT-135 sign for atom ${idx} (${expH}H)`);
        assert.equal(d90.deptSigns?.[sig.id], exp90, `${name}: DEPT-90 sign for atom ${idx} (${expH}H)`);
      }
      if (Object.values(expectedHByIdx).every((h) => h !== 1)) {
        assert.ok(d90.points.every((p) => Math.abs(p.y) < 1e-6), `${name}: DEPT-90 must be completely flat when no CH carbons exist`);
      }
    };

    // Toluene: ipso(0)=C, ortho(1)/meta(2)/para(3)=CH, methyl(6)=CH3
    const tolBase = ring(6);
    const toluene = mk(
      [...tolBase.atoms.map((a): [string, number, number] => [a.element, a.x, a.y]), ['C', 80, 0]],
      [...tolBase.bonds.map((b): [number, number, string] => [Number(b.a.slice(1)), Number(b.b.slice(1)), b.kind]), [0, 6, 'single']],
    );
    checkDept('toluene', toluene, { 0: 0, 1: 1, 2: 1, 3: 1, 6: 3 });

    // 1-Butene: =CH2(0), =CH-(1), -CH2-(2), -CH3(3)
    const butene = mk([['C'], ['C'], ['C'], ['C']], [[0, 1, 'double'], [1, 2], [2, 3]]);
    checkDept('1-butene', butene, { 0: 2, 1: 1, 2: 2, 3: 3 });

    // 1-Butyne: ≡CH(0), ≡C-(1), -CH2-(2), -CH3(3)
    const butyne = mk([['C'], ['C'], ['C'], ['C']], [[0, 1, 'triple'], [1, 2], [2, 3]]);
    checkDept('1-butyne', butyne, { 0: 1, 1: 0, 2: 2, 3: 3 });

    // Cyclohexanone: C=O(0)=0H, C2(1)/C3(2)/C4(3)=2H -> DEPT-90 completely flat!
    const cycBase = ring(6, undefined, 'single');
    const cyclohexanone = mk(
      [...cycBase.atoms.map((a): [string, number, number] => [a.element, a.x, a.y]), ['O', 80, 0]],
      [...cycBase.bonds.map((b): [number, number, string] => [Number(b.a.slice(1)), Number(b.b.slice(1)), b.kind]), [0, 6, 'double']],
    );
    checkDept('cyclohexanone', cyclohexanone, { 0: 0, 1: 2, 2: 2, 3: 2 });

    // Propionitrile: CH3(0)-CH2(1)-C(2)≡N(3)
    const propionitrile = mk([['C'], ['C'], ['C'], ['N']], [[0, 1], [1, 2], [2, 3, 'triple']]);
    checkDept('propionitrile', propionitrile, { 0: 3, 1: 2, 2: 0 });

    // Benzofuran: bridgehead C7a(2)=0H, C3a(3)=0H, C2(7)=1H, C3(8)=1H, benzo CH(0,1,4,5)=1H
    checkDept('benzofuran', fused65('O'), { 0: 1, 1: 1, 2: 0, 3: 0, 7: 1, 8: 1 });
  });

  it('prevents overlapping horizontal ppm labels in Nature/RSC, Editorial, and Slide Dark presets and supports switching to vertical', () => {
    const parsePeakLabels = (svg: string, expectedTexts: string[]) => {
      const wanted = new Set(expectedTexts);
      const boxes: Array<{ text: string; x: number; y: number; hw: number; lh: number }> = [];
      const re = /<text x="([\d.-]+)" y="([\d.-]+)" text-anchor="middle" font-size="([\d.]+)" font-weight="600" fill="[^"]+">([^<]+)<\/text>/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(svg)) !== null) {
        const text = m[4];
        if (!wanted.has(text)) continue;
        const fs = Number(m[3]);
        boxes.push({
          text,
          x: Number(m[1]),
          y: Number(m[2]),
          hw: Math.max(10, text.length * fs * 0.28),
          lh: fs + 0.5,
        });
      }
      return boxes;
    };
    const assertNoOverlap = (boxes: ReturnType<typeof parsePeakLabels>, label: string) => {
      for (let i = 0; i < boxes.length; i += 1) {
        for (let j = i + 1; j < boxes.length; j += 1) {
          const a = boxes[i];
          const b = boxes[j];
          const hitX = Math.abs(a.x - b.x) < a.hw + b.hw;
          const hitY = Math.abs(a.y - b.y) < Math.min(a.lh, b.lh);
          assert.ok(!(hitX && hitY), `${label}: overlap between "${a.text}" (${a.x},${a.y}) and "${b.text}" (${b.x},${b.y})`);
        }
      }
    };

    const dummy = mk([['C'], ['C'], ['O']], [[0, 1], [1, 2]]);
    const close1H = [7.24, 7.25, 7.26, 7.27, 7.28].map((d, i) => ({
      id: `h${i}`,
      nucleus: '1H' as const,
      delta: d,
      nbAtoms: 1,
      multiplicity: 's',
      js: [],
      heavyAtomIndices: [0],
    }));
    const sim1H = simulateNmrSpectrum({ nucleus: '1H', signals: close1H, frequencyMHz: 400, lineWidthHz: 1.2 });

    for (const presetId of ['rsc', 'serif', 'dark'] as const) {
      const preset = NMR_EXPORT_PRESETS.find((p) => p.id === presetId)!;
      const cfg = {
        ...createDefaultFigureConfig('Cluster', '¹H NMR (400 MHz, CDCl₃)', false, false),
        preset: preset.id,
        font: preset.font,
        curveColor: preset.curveColor,
        integralColor: preset.integralColor,
        peakLabelColor: preset.peakLabelColor,
        backgroundColor: preset.backgroundColor,
        textColor: preset.textColor,
        mutedColor: preset.mutedColor,
        peakLabelStyle: preset.peakLabelStyle,
        showFrame: preset.showFrame,
        showGrid: preset.showGrid,
      };
      const svg = buildNmrPublicationSvg({
        config: cfg,
        nucleus: '1H',
        frequency: 400,
        solventLabel: 'CDCl₃',
        residualPpm: 7.26,
        sourceLabel: 'Predicted by Radicraft',
        signals: close1H,
        spectrum: sim1H,
        drawing: dummy,
        viewMin: 0,
        viewMax: 10,
        insetRange: null,
        acsText: '',
      });
      const boxes = parsePeakLabels(svg, close1H.map((s) => s.delta.toFixed(2)));
      assert.equal(boxes.length, close1H.length, `${presetId}: all 5 close 1H ppm labels must be rendered`);
      assertNoOverlap(boxes, `${presetId} 1H cluster`);

      // Switching the same preset to vertical style rotates all peak labels cleanly
      const svgVert = buildNmrPublicationSvg({
        config: { ...cfg, peakLabelStyle: 'vertical' },
        nucleus: '1H',
        frequency: 400,
        solventLabel: 'CDCl₃',
        residualPpm: 7.26,
        sourceLabel: 'Predicted by Radicraft',
        signals: close1H,
        spectrum: sim1H,
        drawing: dummy,
        viewMin: 0,
        viewMax: 10,
        insetRange: null,
        acsText: '',
      });
      assert.ok(svgVert.includes('rotate(-90 '), `${presetId}: vertical ppm override must rotate labels`);
    }

    // Tight 13C DEPT-135 cluster: 5 close positive CH peaks and 4 close negative CH2 peaks
    const deptSigs = [
      ...[128.1, 128.4, 128.7, 129.0, 129.3].map((d, i) => ({ id: `ch${i}`, nucleus: '13C' as const, delta: d, nbAtoms: 1, multiplicity: 's', js: [], heavyAtomIndices: [0] })),
      ...[31.0, 31.3, 31.6, 31.9].map((d, i) => ({ id: `ch2_${i}`, nucleus: '13C' as const, delta: d, nbAtoms: 1, multiplicity: 's', js: [], heavyAtomIndices: [1] })),
    ];
    const hCounts = Object.fromEntries(deptSigs.map((s) => [s.id, s.id.startsWith('ch2') ? 2 : 1]));
    const simDept = simulateNmrSpectrum({ nucleus: '13C', signals: deptSigs, frequencyMHz: 100, lineWidthHz: 1.5, c13DeptMode: 'dept135', c13HCounts: hCounts });
    const darkPreset = NMR_EXPORT_PRESETS.find((p) => p.id === 'dark')!;
    const svgDept = buildNmrPublicationSvg({
      config: {
        ...createDefaultFigureConfig('DEPT Cluster', 'DEPT-135 (100 MHz, CDCl₃)', false, false),
        preset: darkPreset.id,
        curveColor: darkPreset.curveColor,
        peakLabelColor: darkPreset.peakLabelColor,
        backgroundColor: darkPreset.backgroundColor,
        textColor: darkPreset.textColor,
        peakLabelStyle: 'horizontal',
      },
      nucleus: '13C',
      frequency: 100,
      solventLabel: 'CDCl₃',
      residualPpm: 77.16,
      sourceLabel: 'Predicted by Radicraft',
      signals: deptSigs,
      spectrum: simDept,
      drawing: dummy,
      viewMin: 0,
      viewMax: 160,
      insetRange: null,
      acsText: '',
    });
    const deptBoxes = parsePeakLabels(svgDept, deptSigs.map((s) => s.delta.toFixed(1)));
    assert.equal(deptBoxes.length, deptSigs.length, 'DEPT-135 dark: all 9 close labels must be rendered');
    assertNoOverlap(deptBoxes, 'dark DEPT-135 cluster');
  });

  it('adapts ACS footer and phase legend for DEPT, uses wider wrap, adds clipPaths, and disambiguates colliding 13C labels', () => {
    // 1. Wider ACS footer default wrap keeps moderate 13C strings on a single line
    const sample13C = '¹³C NMR (100 MHz, CDCl₃) δ 170.7, 155.1, 145.0, 133.2, 129.5, 128.4, 126.1, 121.0, 114.2, 73.2, 66.5, 37.5, 21.0, 18.8.';
    assert.equal(wrapAcsText(sample13C).length, 1, 'Moderate 13C ACS line should fit on 1 line with 158-char wrap');

    // 2. DEPT-135 & DEPT-90 ACS strings filter suppressed signals and tag phases
    const ep = mk(
      [['C'], ['C'], ['C'], ['O'], ['O'], ['C'], ['C']],
      [[0, 1], [1, 2], [2, 3, 'double'], [2, 4], [4, 5], [5, 6]],
    );
    const epPred = predictNmrOffline(ep, '13C', '');
    const epH = buildC13HCounts(ep, epPred.signals);
    const ep135 = simulateNmrSpectrum({ nucleus: '13C', signals: epPred.signals, frequencyMHz: 100, lineWidthHz: 1.5, c13DeptMode: 'dept135', c13HCounts: epH });
    const acs135 = formatAcsNmrText(epPred.signals, '13C', 100, 'CDCl₃', 'dept135', ep135.deptSigns);
    assert.ok(acs135.startsWith('DEPT-135 (100 MHz, CDCl₃) δ '));
    assert.ok(acs135.includes('(−)') && acs135.includes('(+)'));
    const coSig = epPred.signals.find((s) => s.heavyAtomIndices.includes(2))!;
    assert.ok(!acs135.includes(coSig.delta.toFixed(1)), 'DEPT-135 ACS footer must omit quaternary C=O');

    const ipoh = mk([['C'], ['C'], ['C'], ['O']], [[0, 1], [1, 2], [1, 3]]);
    const ipPred = predictNmrOffline(ipoh, '13C', '');
    const ipH = buildC13HCounts(ipoh, ipPred.signals);
    const ip90 = simulateNmrSpectrum({ nucleus: '13C', signals: ipPred.signals, frequencyMHz: 100, lineWidthHz: 1.5, c13DeptMode: 'dept90', c13HCounts: ipH });
    const acs90 = formatAcsNmrText(ipPred.signals, '13C', 100, 'CDCl₃', 'dept90', ip90.deptSigns);
    assert.ok(acs90.startsWith('DEPT-90 (100 MHz, CDCl₃) δ '));
    const ipCh = ipPred.signals.find((s) => s.heavyAtomIndices.includes(1))!;
    const ipCh3 = ipPred.signals.find((s) => s.heavyAtomIndices.includes(0))!;
    assert.ok(acs90.includes(ipCh.delta.toFixed(1)));
    assert.ok(!acs90.includes(ipCh3.delta.toFixed(1)), 'DEPT-90 ACS footer must omit CH3');

    // Empty DEPT-90 (cyclohexanone) shows clean em-dash instead of dangling comma
    const cycBase = ring(6, undefined, 'single');
    const cyc = mk(
      [...cycBase.atoms.map((a): [string, number, number] => [a.element, a.x, a.y]), ['O', 80, 0]],
      [...cycBase.bonds.map((b): [number, number, string] => [Number(b.a.slice(1)), Number(b.b.slice(1)), b.kind]), [0, 6, 'double']],
    );
    const cycPred = predictNmrOffline(cyc, '13C', '');
    const cyc90 = simulateNmrSpectrum({ nucleus: '13C', signals: cycPred.signals, frequencyMHz: 100, lineWidthHz: 1.5, c13DeptMode: 'dept90', c13HCounts: buildC13HCounts(cyc, cycPred.signals) });
    assert.equal(formatAcsNmrText(cycPred.signals, '13C', 100, 'CDCl₃', 'dept90', cyc90.deptSigns), 'DEPT-90 (100 MHz, CDCl₃) δ —.');

    // 3. Default DEPT figure config hides solvent; SVG includes phase legend and inset clipPath
    const cfgDept = createDefaultFigureConfig('EP', 'DEPT-135 (100 MHz, CDCl₃)', false, false, null, false);
    assert.equal(cfgDept.showSolvent, false);
    const svgDept135 = buildNmrPublicationSvg({
      lang: 'es',
      config: { ...cfgDept, insets: [{ id: 'ins1', min: 55, max: 68, pos: null, scale: 1 }] },
      nucleus: '13C',
      frequency: 100,
      solventLabel: 'CDCl₃',
      residualPpm: 77.16,
      sourceLabel: 'Predicted by Radicraft',
      signals: epPred.signals,
      spectrum: ep135,
      drawing: ep,
      viewMin: ep135.minPpm,
      viewMax: ep135.maxPpm,
      insetRange: null,
      acsText: acs135,
    });
    assert.ok(svgDept135.includes('CH, CH₃ ↑ · CH₂ ↓'));
    assert.ok(!svgDept135.includes('CDCl₃ 77.16'), 'DEPT-135 hides CDCl3 by default');
    assert.ok(svgDept135.includes('id="nmr-plot-clip"') && svgDept135.includes('id="nmr-inset-clip-0"'));

    const svgDept90En = buildNmrPublicationSvg({
      lang: 'en',
      config: cfgDept,
      nucleus: '13C',
      frequency: 100,
      solventLabel: 'CDCl₃',
      residualPpm: 77.16,
      sourceLabel: 'Predicted by Radicraft',
      signals: ipPred.signals,
      spectrum: ip90,
      drawing: ipoh,
      viewMin: 0,
      viewMax: 120,
      insetRange: null,
      acsText: acs90,
    });
    assert.ok(svgDept90En.includes('CH only'));

    const svgDept90NoLegend = buildNmrPublicationSvg({
      lang: 'en',
      config: { ...cfgDept, showDeptLegend: false },
      nucleus: '13C',
      frequency: 100,
      solventLabel: 'CDCl₃',
      residualPpm: 77.16,
      sourceLabel: 'Predicted by Radicraft',
      signals: ipPred.signals,
      spectrum: ip90,
      drawing: ipoh,
      viewMin: 0,
      viewMax: 120,
      insetRange: null,
      acsText: acs90,
    });
    assert.ok(!svgDept90NoLegend.includes('CH only') && svgDept90NoLegend.includes('DEPT-90 (100 MHz, CDCl₃)'));

    // 4. Colliding 13C peak labels (same 1-decimal value) auto-upgrade to 2 decimals
    const colliding = [
      { id: 'c1', nucleus: '13C' as const, delta: 129.48, nbAtoms: 1, multiplicity: 's', js: [], heavyAtomIndices: [0] },
      { id: 'c2', nucleus: '13C' as const, delta: 129.52, nbAtoms: 1, multiplicity: 's', js: [], heavyAtomIndices: [1] },
      { id: 'c3', nucleus: '13C' as const, delta: 162.61, nbAtoms: 1, multiplicity: 's', js: [], heavyAtomIndices: [2] },
    ];
    const lblMap = formatPeakLabelMap(colliding, '13C');
    assert.equal(lblMap.get('c1'), '129.48');
    assert.equal(lblMap.get('c2'), '129.52');
    assert.equal(lblMap.get('c3'), '162.6');
  });

  it('parses JCAMP-DX (.jdx) spectra, computes atom assignments, and renders stacked DEPT & overlay SVGs', () => {
    // 1. Round-trip parse of Radicraft's own (X++(Y..Y)) JCAMP-DX output
    const ep = mk(
      [['C'], ['C'], ['C'], ['O'], ['O'], ['C'], ['C']],
      [[0, 1], [1, 2], [2, 3, 'double'], [2, 4], [4, 5], [5, 6]],
    );
    const epPred = predictNmrOffline(ep, '13C', '');
    const epH = buildC13HCounts(ep, epPred.signals);
    const epOff = simulateNmrSpectrum({ nucleus: '13C', signals: epPred.signals, frequencyMHz: 100, lineWidthHz: 1.5, c13DeptMode: 'off', c13HCounts: epH });
    const ep135 = simulateNmrSpectrum({ nucleus: '13C', signals: epPred.signals, frequencyMHz: 100, lineWidthHz: 1.5, c13DeptMode: 'dept135', c13HCounts: epH });
    const ep90 = simulateNmrSpectrum({ nucleus: '13C', signals: epPred.signals, frequencyMHz: 100, lineWidthHz: 1.5, c13DeptMode: 'dept90', c13HCounts: epH });

    const jdx = buildNmrJcampDx({
      title: 'Ethyl propanoate exp',
      nucleus: '13C',
      frequencyMHz: 100,
      solventLabel: 'CDCl₃',
      spectrum: epOff,
      nPoints: 128,
    });
    const parsed = parseJcampDx(jdx);
    assert.ok(parsed, 'Round-trip JCAMP-DX must parse');
    assert.equal(parsed.title, 'Ethyl propanoate exp');
    assert.equal(parsed.nucleus, '13C');
    assert.equal(parsed.frequencyMHz, 100);
    assert.equal(parsed.points.length, 128);
    const maxY = Math.max(...parsed.points.map((p) => Math.abs(p.y)));
    assert.ok(Math.abs(maxY - 1) < 1e-3, 'Parsed spectrum must be normalized by max(|y|)');

    // 2. (XY..XY) format with HZ -> PPM conversion
    const xyHz = [
      '##TITLE=Hz Test',
      '##.OBSERVE NUCLEUS=^1H',
      '##.OBSERVE FREQUENCY=400.0',
      '##XUNITS=HZ',
      '##XYDATA=(XY..XY)',
      '0 0 400 10 800 0 1200 5',
      '##END=',
    ].join('\n');
    const parsedHz = parseJcampDx(xyHz);
    assert.ok(parsedHz, 'HZ (XY..XY) JCAMP-DX must parse');
    assert.equal(parsedHz.xUnits, 'PPM');
    assert.ok(Math.abs(parsedHz.maxPpm - 3.0) < 1e-4, `Expected 1200 Hz / 400 MHz = 3.0 ppm, got ${parsedHz.maxPpm}`);
    assert.ok(Math.abs(parsedHz.points[1].y - 1.0) < 1e-4);

    // 3. Signal assignments: descending δ order & merging diastereotopic letters on same atom
    const diasSigs = [
      { id: 'd1', nucleus: '1H' as const, delta: 7.20, nbAtoms: 1, multiplicity: 's', js: [], heavyAtomIndices: [0] },
      { id: 'd2', nucleus: '1H' as const, delta: 3.55, nbAtoms: 1, multiplicity: 'd', js: [], heavyAtomIndices: [1] },
      { id: 'd3', nucleus: '1H' as const, delta: 3.42, nbAtoms: 1, multiplicity: 'd', js: [], heavyAtomIndices: [1] },
      { id: 'd4', nucleus: '1H' as const, delta: 1.15, nbAtoms: 3, multiplicity: 't', js: [], heavyAtomIndices: [2] },
    ];
    const asgn = computeSignalAssignments(diasSigs);
    assert.equal(asgn.bySignalId.get('d1'), 'a');
    assert.equal(asgn.bySignalId.get('d2'), 'b');
    assert.equal(asgn.bySignalId.get('d3'), 'c');
    assert.equal(asgn.bySignalId.get('d4'), 'd');
    assert.deepEqual(asgn.byAtomIndex.get(1), ['b', 'c']);

    // Suppressed DEPT signals are skipped
    const epAsgn = computeSignalAssignments(epPred.signals, 'dept135', ep135.deptSigns);
    const coSig = epPred.signals.find((s) => s.heavyAtomIndices.includes(2))!;
    assert.equal(epAsgn.bySignalId.get(coSig.id), undefined, 'Suppressed C=O must not receive an assignment letter in DEPT-135');

    // 4. Stacked 13C / DEPT-135 / DEPT-90 SVG
    const baseCfg = createDefaultFigureConfig('Ethyl propanoate', '¹³C + DEPT Stack', false, false);
    const hSingle = getFigureLayout(baseCfg, '', 1).H;
    const hStack3 = getFigureLayout(baseCfg, '', 3).H;
    assert.ok(hStack3 > hSingle, '3-panel stacked layout must be taller than single panel');
    const svgStack = buildNmrPublicationSvg({
      config: baseCfg,
      nucleus: '13C',
      frequency: 100,
      solventLabel: 'CDCl₃',
      residualPpm: 77.16,
      sourceLabel: 'Predicted by Radicraft',
      signals: epPred.signals,
      spectrum: epOff,
      drawing: ep,
      viewMin: 0,
      viewMax: 200,
      insetRange: null,
      acsText: '',
      stackPanels: [
        { label: '¹³C{¹H}', deptMode: 'off', spectrum: epOff },
        { label: 'DEPT-135', deptMode: 'dept135', spectrum: ep135 },
        { label: 'DEPT-90', deptMode: 'dept90', spectrum: ep90 },
      ],
    });
    assert.ok(svgStack.includes('id="nmr-stack-clip-0"'));
    assert.ok(svgStack.includes('id="nmr-stack-clip-1"'));
    assert.ok(svgStack.includes('id="nmr-stack-clip-2"'));
    assert.ok(svgStack.includes('¹³C{¹H}') && svgStack.includes('DEPT-135') && svgStack.includes('DEPT-90'));

    // 5. showAssignments + overlaySpectrum in single-panel SVG
    const svgAssignOverlay = buildNmrPublicationSvg({
      config: { ...baseCfg, showAssignments: true, showStructure: true },
      nucleus: '13C',
      frequency: 100,
      solventLabel: 'CDCl₃',
      residualPpm: 77.16,
      sourceLabel: 'Predicted by Radicraft',
      signals: epPred.signals,
      spectrum: epOff,
      drawing: ep,
      viewMin: 0,
      viewMax: 200,
      insetRange: null,
      acsText: '',
      overlaySpectrum: { label: 'Exp Sample', points: parsed.points, offset: 0.2 },
    });
    assert.ok(svgAssignOverlay.includes('font-style="italic"'), 'Assignments must render italic badges on peaks/structure');
    assert.ok(svgAssignOverlay.includes('Exp: Exp Sample') && svgAssignOverlay.includes('Pred.'), 'Overlay legend must be rendered');
  });
});

function anisoleDrawing(): NmrDrawing {
  // Benzene ring c0..c5 + O6 attached to c0 + CH3 (c7) attached to O6
  return {
    atoms: [
      { id: 'c0', element: 'C', x: 1, y: 0 },
      { id: 'c1', element: 'C', x: 0.5, y: 0.866 },
      { id: 'c2', element: 'C', x: -0.5, y: 0.866 },
      { id: 'c3', element: 'C', x: -1, y: 0 },
      { id: 'c4', element: 'C', x: -0.5, y: -0.866 },
      { id: 'c5', element: 'C', x: 0.5, y: -0.866 },
      { id: 'o6', element: 'O', x: 2.2, y: 0 },
      { id: 'c7', element: 'C', x: 3.1, y: 0.7 },
    ],
    bonds: [
      { id: 'b0', a: 'c0', b: 'c1', kind: 'aromatic' },
      { id: 'b1', a: 'c1', b: 'c2', kind: 'aromatic' },
      { id: 'b2', a: 'c2', b: 'c3', kind: 'aromatic' },
      { id: 'b3', a: 'c3', b: 'c4', kind: 'aromatic' },
      { id: 'b4', a: 'c4', b: 'c5', kind: 'aromatic' },
      { id: 'b5', a: 'c5', b: 'c0', kind: 'aromatic' },
      { id: 'b6', a: 'c0', b: 'o6', kind: 'single' },
      { id: 'b7', a: 'o6', b: 'c7', kind: 'single' },
    ],
  };
}

function complexCrowdedBenzeneDrawing(): NmrDrawing {
  // Pentasubstituted benzene: 1-bromo-2-chloro-4-methoxy-5-nitro-3-methylbenzene (leaves c5 as a single crowded Ar-H)
  return {
    atoms: [
      { id: 'c0', element: 'C', x: 1, y: 0 },
      { id: 'c1', element: 'C', x: 0.5, y: 0.866 },
      { id: 'c2', element: 'C', x: -0.5, y: 0.866 },
      { id: 'c3', element: 'C', x: -1, y: 0 },
      { id: 'c4', element: 'C', x: -0.5, y: -0.866 },
      { id: 'c5', element: 'C', x: 0.5, y: -0.866 },
      { id: 'br', element: 'Br', x: 2.2, y: 0 },
      { id: 'cl', element: 'Cl', x: 1.1, y: 1.9 },
      { id: 'me', element: 'C', x: -1.1, y: 1.9 },
      { id: 'om', element: 'O', x: -2.2, y: 0 },
      { id: 'omc', element: 'C', x: -3.2, y: 0.6 },
      { id: 'n1', element: 'N', x: -1.1, y: -1.9 },
      { id: 'no1', element: 'O', x: -2.1, y: -2.3 },
      { id: 'no2', element: 'O', x: -0.4, y: -2.8 },
    ],
    bonds: [
      { id: 'b0', a: 'c0', b: 'c1', kind: 'aromatic' },
      { id: 'b1', a: 'c1', b: 'c2', kind: 'aromatic' },
      { id: 'b2', a: 'c2', b: 'c3', kind: 'aromatic' },
      { id: 'b3', a: 'c3', b: 'c4', kind: 'aromatic' },
      { id: 'b4', a: 'c4', b: 'c5', kind: 'aromatic' },
      { id: 'b5', a: 'c5', b: 'c0', kind: 'aromatic' },
      { id: 'b6', a: 'c0', b: 'br', kind: 'single' },
      { id: 'b7', a: 'c1', b: 'cl', kind: 'single' },
      { id: 'b8', a: 'c2', b: 'me', kind: 'single' },
      { id: 'b9', a: 'c3', b: 'om', kind: 'single' },
      { id: 'b10', a: 'om', b: 'omc', kind: 'single' },
      { id: 'b11', a: 'c4', b: 'n1', kind: 'single' },
      { id: 'b12', a: 'n1', b: 'no1', kind: 'double' },
      { id: 'b13', a: 'n1', b: 'no2', kind: 'double' },
    ],
  };
}

function trifluorotolueneDrawing(): NmrDrawing {
  // Benzene ring c0..c5 + CF3 (c6 + f7, f8, f9) attached to c0
  return {
    atoms: [
      { id: 'c0', element: 'C', x: 1, y: 0 },
      { id: 'c1', element: 'C', x: 0.5, y: 0.866 },
      { id: 'c2', element: 'C', x: -0.5, y: 0.866 },
      { id: 'c3', element: 'C', x: -1, y: 0 },
      { id: 'c4', element: 'C', x: -0.5, y: -0.866 },
      { id: 'c5', element: 'C', x: 0.5, y: -0.866 },
      { id: 'c6', element: 'C', x: 2.3, y: 0 },
      { id: 'f7', element: 'F', x: 3.1, y: 0.9 },
      { id: 'f8', element: 'F', x: 3.1, y: -0.9 },
      { id: 'f9', element: 'F', x: 3.4, y: 0 },
    ],
    bonds: [
      { id: 'b0', a: 'c0', b: 'c1', kind: 'aromatic' },
      { id: 'b1', a: 'c1', b: 'c2', kind: 'aromatic' },
      { id: 'b2', a: 'c2', b: 'c3', kind: 'aromatic' },
      { id: 'b3', a: 'c3', b: 'c4', kind: 'aromatic' },
      { id: 'b4', a: 'c4', b: 'c5', kind: 'aromatic' },
      { id: 'b5', a: 'c5', b: 'c0', kind: 'aromatic' },
      { id: 'b6', a: 'c0', b: 'c6', kind: 'single' },
      { id: 'b7', a: 'c6', b: 'f7', kind: 'single' },
      { id: 'b8', a: 'c6', b: 'f8', kind: 'single' },
      { id: 'b9', a: 'c6', b: 'f9', kind: 'single' },
    ],
  };
}

function fluorobenzeneDrawing(): NmrDrawing {
  // Benzene ring c0..c5 + F6 attached to c0
  return {
    atoms: [
      { id: 'c0', element: 'C', x: 1, y: 0 },
      { id: 'c1', element: 'C', x: 0.5, y: 0.866 },
      { id: 'c2', element: 'C', x: -0.5, y: 0.866 },
      { id: 'c3', element: 'C', x: -1, y: 0 },
      { id: 'c4', element: 'C', x: -0.5, y: -0.866 },
      { id: 'c5', element: 'C', x: 0.5, y: -0.866 },
      { id: 'f6', element: 'F', x: 2.2, y: 0 },
    ],
    bonds: [
      { id: 'b0', a: 'c0', b: 'c1', kind: 'aromatic' },
      { id: 'b1', a: 'c1', b: 'c2', kind: 'aromatic' },
      { id: 'b2', a: 'c2', b: 'c3', kind: 'aromatic' },
      { id: 'b3', a: 'c3', b: 'c4', kind: 'aromatic' },
      { id: 'b4', a: 'c4', b: 'c5', kind: 'aromatic' },
      { id: 'b5', a: 'c5', b: 'c0', kind: 'aromatic' },
      { id: 'b6', a: 'c0', b: 'f6', kind: 'single' },
    ],
  };
}

function dimethylMethylphosphonateDrawing(): NmrDrawing {
  // CH3 (c0) - P1(=O2)(O3-CH3(c4))(O5-CH3(c6))
  return {
    atoms: [
      { id: 'c0', element: 'C', x: -1.5, y: 0 },
      { id: 'p1', element: 'P', x: 0, y: 0 },
      { id: 'o2', element: 'O', x: 0, y: 1.4 },
      { id: 'o3', element: 'O', x: 1.2, y: -0.7 },
      { id: 'c4', element: 'C', x: 2.4, y: -0.2 },
      { id: 'o5', element: 'O', x: -0.2, y: -1.4 },
      { id: 'c6', element: 'C', x: -1.3, y: -2.0 },
    ],
    bonds: [
      { id: 'b0', a: 'c0', b: 'p1', kind: 'single' },
      { id: 'b1', a: 'p1', b: 'o2', kind: 'double' },
      { id: 'b2', a: 'p1', b: 'o3', kind: 'single' },
      { id: 'b3', a: 'o3', b: 'c4', kind: 'single' },
      { id: 'b4', a: 'p1', b: 'o5', kind: 'single' },
      { id: 'b5', a: 'o5', b: 'c6', kind: 'single' },
    ],
  };
}

describe('Peak Confidence & Transparent Breakdown Protocol', () => {
  it('assigns high confidence and HOSE breakdown for ethanol (1H & 13C)', () => {
    const hPred = predictNmrOffline(ethanolDrawing(), '1H', '');
    assert.ok(hPred.signals.length >= 2);
    for (const s of hPred.signals) {
      assert.equal(s.confidence, 'high', `Ethanol 1H signal ${s.id} should be high confidence`);
      assert.equal(s.sourceRule, 'hose');
      assert.ok(s.breakdown && s.breakdown.length > 0, 'Expected non-empty breakdown');
      assert.ok(s.breakdown.some((line) => /HOSE/i.test(line)), `Expected HOSE line in breakdown, got ${JSON.stringify(s.breakdown)}`);
    }

    const cPred = predictNmrOffline(ethanolDrawing(), '13C', '');
    for (const s of cPred.signals) {
      assert.equal(s.confidence, 'high', `Ethanol 13C signal ${s.id} should be high confidence`);
      assert.equal(s.sourceRule, 'hose');
      assert.ok(s.breakdown && s.breakdown.some((line) => /HOSE/i.test(line)));
    }
  });

  it('assigns medium confidence with additive benzene + -OCH3 + solvent breakdown for anisole', () => {
    const hPred = predictNmrOffline(anisoleDrawing(), '1H', '', { solvent: 'DMSO-d6' });
    // Aromatic ortho protons (c1, c5)
    const orthoSig = hPred.signals.find((s) => s.heavyAtomIndices.includes(1));
    assert.ok(orthoSig, 'Expected ortho aromatic proton signal in anisole');
    assert.equal(orthoSig.confidence, 'medium');
    assert.equal(orthoSig.sourceRule, 'additive');
    assert.ok(orthoSig.breakdown && orthoSig.breakdown.length >= 3, `Expected base + substituent + solvent lines, got ${JSON.stringify(orthoSig.breakdown)}`);
    assert.ok(orthoSig.breakdown.some((l) => /Base benceno.*7\.26/i.test(l)));
    assert.ok(orthoSig.breakdown.some((l) => /orto.*-O/i.test(l)));
    assert.ok(orthoSig.breakdown.some((l) => /Disolvente DMSO-d[6₆]/i.test(l)), `Expected DMSO-d6 solvent line, got ${JSON.stringify(orthoSig.breakdown)}`);

    const cPred = predictNmrOffline(anisoleDrawing(), '13C', '', { solvent: 'CDCl3' });
    const cOrtho = cPred.signals.find((s) => s.heavyAtomIndices.includes(1));
    assert.ok(cOrtho);
    assert.equal(cOrtho.confidence, 'medium');
    assert.equal(cOrtho.sourceRule, 'additive');
    assert.ok(cOrtho.breakdown?.some((l) => /Base benceno.*128\.5/i.test(l)), `Expected 13C benzene base, got ${JSON.stringify(cOrtho.breakdown)}`);
  });

  it('assigns low confidence on a crowded pentasubstituted aromatic ring', () => {
    const hPred = predictNmrOffline(complexCrowdedBenzeneDrawing(), '1H', '');
    const crowdedH = hPred.signals.find((s) => s.heavyAtomIndices.includes(5));
    assert.ok(crowdedH, 'Expected remaining aromatic proton on c5');
    assert.equal(crowdedH.confidence, 'low', `Crowded 5-substituent ring proton should be low confidence, got ${crowdedH.confidence}`);
    assert.ok(crowdedH.breakdown && crowdedH.breakdown.length >= 4);

    const cPred = predictNmrOffline(complexCrowdedBenzeneDrawing(), '13C', '');
    const crowdedC = cPred.signals.find((s) => s.heavyAtomIndices.includes(5));
    assert.ok(crowdedC);
    assert.equal(crowdedC.confidence, 'low');
    assert.ok(crowdedC.breakdown && crowdedC.breakdown.length >= 4);
  });
});

describe('Heteronuclear 19F and 31P Couplings (13C{1H} and 1H)', () => {
  it('predicts and simulates CF3 quartet (1J_CF ~272 Hz) and ring C-F quartets in trifluorotoluene', () => {
    const mol = trifluorotolueneDrawing();
    const cPred = predictNmrOffline(mol, '13C', '');
    const cf3Sig = cPred.signals.find((s) => s.heavyAtomIndices.includes(6));
    const ipsoSig = cPred.signals.find((s) => s.heavyAtomIndices.includes(0));
    const orthoSig = cPred.signals.find((s) => s.heavyAtomIndices.includes(1));

    assert.ok(cf3Sig && ipsoSig && orthoSig, 'Expected CF3, ipso, and ortho carbon signals');
    assert.equal(cf3Sig.multiplicity, 'q', 'CF3 carbon must be a quartet from 3 equivalent 19F');
    assert.equal(cf3Sig.js.length, 1);
    assert.equal(cf3Sig.js[0].partnerNucleus, '19F');
    assert.ok(cf3Sig.js[0].coupling >= 265 && cf3Sig.js[0].coupling <= 280, `Expected 1J(C,F) ~272 Hz, got ${cf3Sig.js[0].coupling}`);

    assert.equal(ipsoSig.multiplicity, 'q', 'C_ipso adjacent to CF3 must be a quartet');
    assert.equal(ipsoSig.js[0].partnerNucleus, '19F');
    assert.ok(ipsoSig.js[0].coupling >= 28 && ipsoSig.js[0].coupling <= 36, `Expected 2J(C,F) ~32 Hz, got ${ipsoSig.js[0].coupling}`);

    assert.equal(orthoSig.multiplicity, 'q', 'C_ortho to CF3 must be a quartet');
    assert.equal(orthoSig.js[0].partnerNucleus, '19F');
    assert.ok(orthoSig.js[0].coupling >= 3.0 && orthoSig.js[0].coupling <= 5.0, `Expected 3J(C,F) ~3.8 Hz, got ${orthoSig.js[0].coupling}`);

    // Simulator must expand 13C{1H} quartet into 4 Pascal lines spaced by J/freq
    const spec = simulateNmrSpectrum({
      nucleus: '13C',
      signals: cPred.signals,
      frequencyMHz: 100,
      lineWidthHz: 1.5,
    });
    const cf3Peaks = spec.subPeaks.filter((p) => p.signalId === cf3Sig.id).sort((a, b) => a.ppm - b.ppm);
    assert.equal(cf3Peaks.length, 4, 'CF3 must expand into 4 sub-peaks in 13C{1H}');
    const spacingHz = (cf3Peaks[1].ppm - cf3Peaks[0].ppm) * 100;
    assert.ok(Math.abs(spacingHz - cf3Sig.js[0].coupling) < 1e-6, `Expected spacing ${cf3Sig.js[0].coupling} Hz, got ${spacingHz}`);
    assert.ok(Math.abs(cf3Peaks[1].weight / cf3Peaks[0].weight - 3) < 1e-9, 'Quartet inner/outer ratio must be 3:1');

    // ACS text must report multiplicity and J for 13C
    const acs = formatAcsNmrText(cPred.signals, '13C', 100, 'CDCl₃');
    assert.match(acs, /\(q, J = 272\.0 Hz\)/);
    assert.match(acs, /\(q, J = 32\.0 Hz\)/);

    // DEPT-135 must suppress quaternary CF3 and ipso carbons while keeping ortho CH positive
    const hCounts = buildC13HCounts(mol, cPred.signals);
    const dept135 = simulateNmrSpectrum({
      nucleus: '13C',
      signals: cPred.signals,
      frequencyMHz: 100,
      lineWidthHz: 1.5,
      c13DeptMode: 'dept135',
      c13HCounts: hCounts,
    });
    assert.equal(dept135.deptSigns?.[cf3Sig.id], 0);
    assert.equal(dept135.deptSigns?.[ipsoSig.id], 0);
    assert.equal(dept135.deptSigns?.[orthoSig.id], 1);
  });

  it('predicts C-F and H-F couplings in fluorobenzene (13C{1H} and 1H)', () => {
    const mol = fluorobenzeneDrawing();
    const cPred = predictNmrOffline(mol, '13C', '');
    const cIpso = cPred.signals.find((s) => s.heavyAtomIndices.includes(0))!;
    const cOrtho = cPred.signals.find((s) => s.heavyAtomIndices.includes(1))!;
    const cMeta = cPred.signals.find((s) => s.heavyAtomIndices.includes(2))!;

    assert.equal(cIpso.multiplicity, 'd');
    assert.equal(cIpso.js[0].partnerNucleus, '19F');
    assert.ok(cIpso.js[0].coupling >= 240 && cIpso.js[0].coupling <= 252, `Expected Ar-F 1J ~245 Hz, got ${cIpso.js[0].coupling}`);

    assert.equal(cOrtho.multiplicity, 'd');
    assert.equal(cOrtho.js[0].partnerNucleus, '19F');
    assert.ok(cOrtho.js[0].coupling >= 19 && cOrtho.js[0].coupling <= 23, `Expected Ar ortho 2J ~21 Hz, got ${cOrtho.js[0].coupling}`);

    assert.equal(cMeta.multiplicity, 'd');
    assert.equal(cMeta.js[0].partnerNucleus, '19F');
    assert.ok(cMeta.js[0].coupling >= 6.5 && cMeta.js[0].coupling <= 9.0, `Expected Ar meta 3J ~7.8 Hz, got ${cMeta.js[0].coupling}`);

    // 1H spectrum must carry 3J(H,F) on ortho protons and 4J(H,F) on meta protons
    const hPred = predictNmrOffline(mol, '1H', '');
    const hOrtho = hPred.signals.find((s) => s.heavyAtomIndices.includes(1))!;
    const hMeta = hPred.signals.find((s) => s.heavyAtomIndices.includes(2))!;
    const hfOrtho = hOrtho.js.find((j) => j.partnerNucleus === '19F');
    const hfMeta = hMeta.js.find((j) => j.partnerNucleus === '19F');
    assert.ok(hfOrtho && hfOrtho.coupling >= 7.5 && hfOrtho.coupling <= 10.0, `Expected 3J(H,F) ~8.5 Hz, got ${hfOrtho?.coupling}`);
    assert.ok(hfMeta && hfMeta.coupling >= 4.5 && hfMeta.coupling <= 6.5, `Expected 4J(H,F) ~5.5 Hz, got ${hfMeta?.coupling}`);
  });

  it('predicts 1J/2J(C,P) and 2J/3J(H,P) in dimethyl methylphosphonate', () => {
    const mol = dimethylMethylphosphonateDrawing();
    const cPred = predictNmrOffline(mol, '13C', '');
    const cPMe = cPred.signals.find((s) => s.heavyAtomIndices.includes(0))!;
    const cOMe = cPred.signals.find((s) => s.heavyAtomIndices.includes(4))!;

    assert.equal(cPMe.multiplicity, 'd');
    assert.equal(cPMe.js[0].partnerNucleus, '31P');
    assert.ok(cPMe.js[0].coupling >= 135 && cPMe.js[0].coupling <= 185, `Expected phosphonate 1J(C,P) 140-180 Hz, got ${cPMe.js[0].coupling}`);

    assert.equal(cOMe.multiplicity, 'd');
    assert.equal(cOMe.js[0].partnerNucleus, '31P');
    assert.ok(cOMe.js[0].coupling >= 5 && cOMe.js[0].coupling <= 15, `Expected 2J(C,P) 5-15 Hz, got ${cOMe.js[0].coupling}`);

    const acsC = formatAcsNmrText(cPred.signals, '13C', 100);
    assert.match(acsC, /\(d, J = 144\.0 Hz\)/);

    const hPred = predictNmrOffline(mol, '1H', '');
    const hPMe = hPred.signals.find((s) => s.heavyAtomIndices.includes(0))!;
    const hOMe = hPred.signals.find((s) => s.heavyAtomIndices.includes(4))!;
    const hp2 = hPMe.js.find((j) => j.partnerNucleus === '31P');
    const hp3 = hOMe.js.find((j) => j.partnerNucleus === '31P');
    assert.ok(hp2 && hp2.coupling >= 10 && hp2.coupling <= 18.5, `Expected 2J(H,P) 10-18 Hz, got ${hp2?.coupling}`);
    assert.ok(hp3 && hp3.coupling >= 8 && hp3.coupling <= 15, `Expected 3J(H,P) 8-15 Hz, got ${hp3?.coupling}`);
  });
});

describe('2nd-Order Quantum Spin Diagonalizer (n = 2–4)', () => {
  it('diagonalizes symmetric matrices accurately with Jacobi rotations', () => {
    const A = [
      [4, 1, -2, 2],
      [1, 2, 0, 1],
      [-2, 0, 3, -2],
      [2, 1, -2, -1],
    ];
    const { eigenvalues, eigenvectors } = jacobiSymmetricEigen(A);
    assert.equal(eigenvalues.length, 4);
    // Verify A * v_k = lambda_k * v_k and orthonormality
    for (let k = 0; k < 4; k += 1) {
      for (let i = 0; i < 4; i += 1) {
        let av = 0;
        for (let j = 0; j < 4; j += 1) av += A[i][j] * eigenvectors[j][k];
        assert.ok(Math.abs(av - eigenvalues[k] * eigenvectors[i][k]) < 1e-11);
      }
      for (let m = 0; m < 4; m += 1) {
        let dot = 0;
        for (let i = 0; i < 4; i += 1) dot += eigenvectors[i][k] * eigenvectors[i][m];
        assert.ok(Math.abs(dot - (k === m ? 1 : 0)) < 1e-11);
      }
    }
  });

  it('reproduces textbook analytical AB frequencies, intensity ratio, and area = 2 exactly', () => {
    const nuA = 2000;
    const nuB = 1970;
    const deltaNu = nuA - nuB; // 30 Hz
    const J = 14; // |J/Δν| = 0.467 (strong 2nd-order regime)
    const nuMean = 0.5 * (nuA + nuB);
    // Standard Pople/Claridge AB parameter: 2C = D = sqrt(Δν² + J²), so C = 0.5 * sqrt(Δν² + J²)
    // Exact intensity ratio: I_inner / I_outer = (C + J/2) / (C - J/2) = (D + J) / (D - J)
    const D = Math.hypot(deltaNu, J);
    const C = 0.5 * D;
    const expectedFreqs = [
      nuMean - (C + J / 2),
      nuMean - (C - J / 2),
      nuMean + (C - J / 2),
      nuMean + (C + J / 2),
    ];
    const expectedRatio = (C + J / 2) / (C - J / 2);

    const res = solveQuantumSpinSystem({
      frequenciesHz: [nuA, nuB],
      couplingsHz: [
        [0, J],
        [J, 0],
      ],
      signalIds: ['A', 'B'],
    });

    assert.equal(res.transitions.length, 4, 'AB system must yield exactly 4 lines');
    assert.ok(Math.abs(res.totalIntensity - 2.0) < 1e-11, `Total area must equal 2, got ${res.totalIntensity}`);

    for (let i = 0; i < 4; i += 1) {
      assert.ok(
        Math.abs(res.transitions[i].frequencyHz - expectedFreqs[i]) < 1e-9,
        `Line ${i}: expected ${expectedFreqs[i]} Hz, got ${res.transitions[i].frequencyHz} Hz`,
      );
    }

    const outerLeft = res.transitions[0].intensity;
    const innerLeft = res.transitions[1].intensity;
    const innerRight = res.transitions[2].intensity;
    const outerRight = res.transitions[3].intensity;
    assert.ok(Math.abs(innerLeft / outerLeft - expectedRatio) < 1e-9);
    assert.ok(Math.abs(innerRight / outerRight - expectedRatio) < 1e-9);
    assert.ok(Math.abs((outerLeft + innerLeft) - 1.0) < 1e-11);
    assert.ok(Math.abs((innerRight + outerRight) - 1.0) < 1e-11);
  });

  it('solves textbook ABX (n = 3) and AA\'BB\' (n = 4) with strict integral conservation', () => {
    // Classic ABX: A=2010 Hz, B=1990 Hz, X=2800 Hz; J_AB=14, J_AX=8, J_BX=4 Hz
    const nuA = 2010;
    const nuB = 1990;
    const nuX = 2800;
    const jAB = 14;
    const jAX = 8;
    const jBX = 4;
    const abx = solveQuantumSpinSystem({
      frequenciesHz: [nuA, nuB, nuX],
      couplingsHz: [
        [0, jAB, jAX],
        [jAB, 0, jBX],
        [jAX, jBX, 0],
      ],
      signalIds: ['A', 'B', 'X'],
      intensityCutoff: 1e-7,
    });
    assert.ok(Math.abs(abx.totalIntensity - 3.0) < 1e-10, `ABX total intensity must equal 3, got ${abx.totalIntensity}`);

    // AB region (around 2000 Hz) has 8 lines (two AB sub-quartets split by X = alpha/beta)
    const abRegion = abx.transitions.filter((t) => Math.abs(t.frequencyHz - 2000) < 60);
    assert.equal(abRegion.length, 8, `Expected 8 AB-region lines in ABX, got ${abRegion.length}`);
    const abArea = abRegion.reduce((s, t) => s + t.intensity, 0);
    assert.ok(Math.abs(abArea - 2.0) < 1e-3, `AB region area should be ~2H, got ${abArea}`);

    // X region (around 2800 Hz) has 4 main lines + up to 2 weak combination lines, total ~1H
    const xRegion = abx.transitions.filter((t) => Math.abs(t.frequencyHz - 2800) < 60);
    assert.ok(xRegion.length >= 4 && xRegion.length <= 6, `Expected 4-6 X-region lines in ABX, got ${xRegion.length}`);
    const xArea = xRegion.reduce((s, t) => s + t.intensity, 0);
    assert.ok(Math.abs(xArea - 1.0) < 1e-3, `X region area should be ~1H, got ${xArea}`);

    // Exact textbook AB sub-quartet splitting check in X-approximation:
    // J_AB appears directly as the separation within each AB doublet pair
    const dPlus = Math.hypot((nuA - nuB) + 0.5 * (jAX - jBX), jAB);
    const dMinus = Math.hypot((nuA - nuB) - 0.5 * (jAX - jBX), jAB);
    const centerPlus = 0.5 * (nuA + nuB) + 0.25 * (jAX + jBX);
    const centerMinus = 0.5 * (nuA + nuB) - 0.25 * (jAX + jBX);
    const approxInnerPlus = centerPlus + 0.5 * (dPlus - jAB);
    const approxInnerMinus = centerMinus + 0.5 * (dMinus - jAB);
    assert.ok(abRegion.some((t) => Math.abs(t.frequencyHz - approxInnerPlus) < 0.05));
    assert.ok(abRegion.some((t) => Math.abs(t.frequencyHz - approxInnerMinus) < 0.05));

    // 4-spin AA'BB' (para-disubstituted aromatic): n = 4 -> 16x16 Hamiltonian
    const aabb = solveQuantumSpinSystem({
      frequenciesHz: [2840, 2840, 2800, 2800],
      couplingsHz: [
        [0, 2.4, 8.5, 0.4],
        [2.4, 0, 0.4, 8.5],
        [8.5, 0.4, 0, 2.0],
        [0.4, 8.5, 2.0, 0],
      ],
      signalIds: ['AA', 'AA', 'BB', 'BB'],
    });
    assert.ok(Math.abs(aabb.totalIntensity - 4.0) < 1e-10, `AA'BB' total intensity must equal 4, got ${aabb.totalIntensity}`);
    assert.ok(aabb.transitions.length >= 8, `AA'BB' must resolve fine 2nd-order lines beyond simple 4-line doublets, got ${aabb.transitions.length}`);
  });

  it('auto-triggers quantum diagonalizer in simulateNmrSpectrum for strong 2-4 spin 1H systems and respects first-order bypass', () => {
    // Strongly coupled AB at 400 MHz: Δν = 0.075 ppm = 30 Hz, J = 14 Hz => |J/Δν| = 0.467 > 0.08
    const abSignals = [
      { id: 'ha', nucleus: '1H' as const, delta: 5.000, nbAtoms: 1, multiplicity: 'd', js: [{ coupling: 14.0, multiplicity: 'd', pathLength: 2 }], heavyAtomIndices: [0] },
      { id: 'hb', nucleus: '1H' as const, delta: 4.925, nbAtoms: 1, multiplicity: 'd', js: [{ coupling: 14.0, multiplicity: 'd', pathLength: 2 }], heavyAtomIndices: [0] },
    ];

    const spec2nd = simulateNmrSpectrum({
      nucleus: '1H',
      signals: abSignals,
      frequencyMHz: 400,
      lineWidthHz: 1.0,
      enableRoofing: true,
    });
    assert.ok(spec2nd.quantumSubsystemSignalIds?.includes('ha') && spec2nd.quantumSubsystemSignalIds?.includes('hb'));
    const sorted = [...spec2nd.subPeaks].sort((a, b) => a.ppm - b.ppm);
    assert.equal(sorted.length, 4);
    const totalWeight = sorted.reduce((s, p) => s + p.weight, 0);
    assert.ok(Math.abs(totalWeight - 2.0) < 1e-10, `Total weight must be strictly 2.0, got ${totalWeight}`);
    const D = Math.hypot(30, 14);
    const expectedRatio = (D + 14) / (D - 14);
    assert.ok(Math.abs(sorted[1].weight / sorted[0].weight - expectedRatio) < 1e-8);

    // First-order only mode (enableRoofing: false) must bypass quantum diagonalizer
    const spec1st = simulateNmrSpectrum({
      nucleus: '1H',
      signals: abSignals,
      frequencyMHz: 400,
      lineWidthHz: 1.0,
      enableRoofing: false,
    });
    assert.equal(spec1st.quantumSubsystemSignalIds, undefined);
    for (const p of spec1st.subPeaks) {
      assert.ok(Math.abs(p.weight - 0.5) < 1e-9, 'First-order doublet lines must have equal 0.5 weights');
    }

    // Weakly coupled AX (|J/Δν| = 7 / 400 = 0.0175 <= 0.08) must stay on first-order + roofing path
    const axSignals = [
      { id: 'x1', nucleus: '1H' as const, delta: 4.0, nbAtoms: 1, multiplicity: 'd', js: [{ coupling: 7.0, multiplicity: 'd', pathLength: 3 }], heavyAtomIndices: [0] },
      { id: 'x2', nucleus: '1H' as const, delta: 3.0, nbAtoms: 1, multiplicity: 'd', js: [{ coupling: 7.0, multiplicity: 'd', pathLength: 3 }], heavyAtomIndices: [1] },
    ];
    const specWeak = simulateNmrSpectrum({
      nucleus: '1H',
      signals: axSignals,
      frequencyMHz: 400,
      lineWidthHz: 1.0,
      enableRoofing: true,
    });
    assert.equal(specWeak.quantumSubsystemSignalIds, undefined);

    // n > 4 spin system (ethyl 2H + 3H = 5 spins, even if close) must stay on fallback path
    const fiveSpinSignals = [
      { id: 'q', nucleus: '1H' as const, delta: 1.25, nbAtoms: 2, multiplicity: 'q', js: [{ coupling: 7.2, multiplicity: 'q', pathLength: 3 }], heavyAtomIndices: [0] },
      { id: 't', nucleus: '1H' as const, delta: 1.15, nbAtoms: 3, multiplicity: 't', js: [{ coupling: 7.2, multiplicity: 't', pathLength: 3 }], heavyAtomIndices: [1] },
    ];
    const spec5 = simulateNmrSpectrum({
      nucleus: '1H',
      signals: fiveSpinSignals,
      frequencyMHz: 400,
      lineWidthHz: 1.0,
      enableRoofing: true,
    });
    assert.equal(spec5.quantumSubsystemSignalIds, undefined);
    assert.ok(Math.abs(spec5.subPeaks.reduce((s, p) => s + p.weight, 0) - 5.0) < 1e-9);
  });

  it('generalizes across AA\'BB\' 1,2-dichlorobenzene, conjugated aldehydes (acrolein), and ethylphosphonate/phosphate esters', () => {
    // 1. 1,2-Dichlorobenzene (4-spin AA'BB' with dual J_ortho + J_meta couplings)
    const odcb: NmrDrawing = {
      atoms: [
        { id: 'c0', element: 'C', x: 1, y: 0 },
        { id: 'c1', element: 'C', x: 0.5, y: 0.866 },
        { id: 'c2', element: 'C', x: -0.5, y: 0.866 },
        { id: 'c3', element: 'C', x: -1, y: 0 },
        { id: 'c4', element: 'C', x: -0.5, y: -0.866 },
        { id: 'c5', element: 'C', x: 0.5, y: -0.866 },
        { id: 'cl0', element: 'Cl', x: 2.2, y: 0 },
        { id: 'cl1', element: 'Cl', x: 1.1, y: 1.9 },
      ],
      bonds: [
        { id: 'b0', a: 'c0', b: 'c1', kind: 'aromatic' },
        { id: 'b1', a: 'c1', b: 'c2', kind: 'aromatic' },
        { id: 'b2', a: 'c2', b: 'c3', kind: 'aromatic' },
        { id: 'b3', a: 'c3', b: 'c4', kind: 'aromatic' },
        { id: 'b4', a: 'c4', b: 'c5', kind: 'aromatic' },
        { id: 'b5', a: 'c5', b: 'c0', kind: 'aromatic' },
        { id: 'b6', a: 'c0', b: 'cl0', kind: 'single' },
        { id: 'b7', a: 'c1', b: 'cl1', kind: 'single' },
      ],
    };
    const odcbH = predictNmrOffline(odcb, '1H', '');
    const odcbSpec = simulateNmrSpectrum({ nucleus: '1H', signals: odcbH.signals, frequencyMHz: 400, lineWidthHz: 1.2 });
    assert.equal(odcbSpec.quantumSubsystemSignalIds?.length, 2, '1,2-Dichlorobenzene AA\'BB\' must trigger quantum 2nd-order solver');
    assert.ok(Math.abs(odcbSpec.subPeaks.reduce((s, p) => s + p.weight, 0) - 4.0) < 1e-10, 'AA\'BB\' area must conserve 4H strictly');

    // 2. Acrolein (CH2=CH-CHO): conjugated aldehyde 3J(CHO, =CH) ~7.7 Hz + 4-spin ABCX quantum solver
    const acrolein: NmrDrawing = {
      atoms: [
        { id: 'c0', element: 'C', x: 0, y: 0 },
        { id: 'c1', element: 'C', x: 1.2, y: 0 },
        { id: 'c2', element: 'C', x: 2.2, y: 0.8 },
        { id: 'o3', element: 'O', x: 2.2, y: 2.0 },
      ],
      bonds: [
        { id: 'b0', a: 'c0', b: 'c1', kind: 'double' },
        { id: 'b1', a: 'c1', b: 'c2', kind: 'single' },
        { id: 'b2', a: 'c2', b: 'o3', kind: 'double' },
      ],
    };
    const acrH = predictNmrOffline(acrolein, '1H', '');
    const choSig = acrH.signals.find((s) => s.heavyAtomIndices.includes(2))!;
    const alphaVinyl = acrH.signals.find((s) => s.heavyAtomIndices.includes(1))!;
    assert.equal(choSig.multiplicity, 'd');
    assert.ok(Math.abs(choSig.js[0].coupling - 7.7) < 0.2);
    assert.ok(alphaVinyl.js.some((j) => Math.abs(j.coupling - 7.7) < 0.2), 'α-vinyl proton must reciprocally couple to -CHO');
    const acrSpec = simulateNmrSpectrum({ nucleus: '1H', signals: acrH.signals, frequencyMHz: 400, lineWidthHz: 1.2 });
    assert.equal(acrSpec.quantumSubsystemSignalIds?.length, 4);
    assert.ok(Math.abs(acrSpec.subPeaks.reduce((s, p) => s + p.weight, 0) - 4.0) < 1e-10);

    // 3. Diethyl ethylphosphonate: CH3-CH2-P(=O)(OEt)2 (out-of-sample check for α-P, β-P, and phosphoryl-O shifts)
    const deep: NmrDrawing = {
      atoms: [
        { id: 'p0', element: 'P', x: 0, y: 0 },
        { id: 'o1', element: 'O', x: 0, y: 1.4 },
        { id: 'c2', element: 'C', x: -1.4, y: 0 },
        { id: 'c3', element: 'C', x: -2.6, y: 0.6 },
        { id: 'o4', element: 'O', x: 1.3, y: -0.5 },
        { id: 'c5', element: 'C', x: 2.5, y: 0 },
        { id: 'c6', element: 'C', x: 3.7, y: -0.6 },
        { id: 'o7', element: 'O', x: 0, y: -1.4 },
        { id: 'c8', element: 'C', x: 0.9, y: -2.3 },
        { id: 'c9', element: 'C', x: 0.5, y: -3.6 },
      ],
      bonds: [
        { id: 'b0', a: 'p0', b: 'o1', kind: 'double' },
        { id: 'b1', a: 'p0', b: 'c2', kind: 'single' },
        { id: 'b2', a: 'c2', b: 'c3', kind: 'single' },
        { id: 'b3', a: 'p0', b: 'o4', kind: 'single' },
        { id: 'b4', a: 'o4', b: 'c5', kind: 'single' },
        { id: 'b5', a: 'c5', b: 'c6', kind: 'single' },
        { id: 'b6', a: 'p0', b: 'o7', kind: 'single' },
        { id: 'b7', a: 'o7', b: 'c8', kind: 'single' },
        { id: 'b8', a: 'c8', b: 'c9', kind: 'single' },
      ],
    };
    const deepC = predictNmrOffline(deep, '13C', '');
    const cPCh2 = deepC.signals.find((s) => s.heavyAtomIndices.includes(2))!;
    const cPCh2Ch3 = deepC.signals.find((s) => s.heavyAtomIndices.includes(3))!;
    const cOCh2 = deepC.signals.find((s) => s.heavyAtomIndices.includes(5))!;
    assert.ok(cPCh2.delta >= 15 && cPCh2.delta <= 23, `Expected P-CH2 ~19 ppm, got ${cPCh2.delta}`);
    assert.ok(cPCh2Ch3.delta >= 4 && cPCh2Ch3.delta <= 11, `Expected P-CH2-CH3 ~7 ppm (no spurious γ-O), got ${cPCh2Ch3.delta}`);
    assert.ok(cOCh2.delta >= 58 && cOCh2.delta <= 66, `Expected P-O-CH2 ~61-63 ppm, got ${cOCh2.delta}`);

    const deepH = predictNmrOffline(deep, '1H', '');
    const hOCh2 = deepH.signals.find((s) => s.heavyAtomIndices.includes(5))!;
    assert.ok(hOCh2.delta >= 3.9 && hOCh2.delta <= 4.3, `Expected P-O-CH2 1H ~4.1 ppm, got ${hOCh2.delta}`);
  });
});

describe('GIAO DFT Import, Direct 19F/31P NMR, Expanded HOSE, Gottlieb Impurities & 2D NOESY', () => {
  it('parses Gaussian and ORCA GIAO shielding outputs and converts them to chemical shifts', () => {
    const gaussianSample = `
 SCF GIAO Magnetic shielding tensor (ppm):
    1  C    Isotropic =   125.4000   Anisotropy =    42.1000
    2  C    Isotropic =   168.1000   Anisotropy =    15.0000
    3  H    Isotropic =    24.6200   Anisotropy =     4.2000
    4  H    Isotropic =    24.6300   Anisotropy =     4.1000
    5  H    Isotropic =    30.6800   Anisotropy =     2.5000
    6  F    Isotropic =   251.5000   Anisotropy =    88.0000
`;
    const gParsed = parseGiaoNmrOutput(gaussianSample);
    assert.equal(gParsed.software, 'gaussian');
    assert.equal(gParsed.entries.length, 6);
    assert.ok(gParsed.elementsPresent.includes('C') && gParsed.elementsPresent.includes('H') && gParsed.elementsPresent.includes('F'));

    const gH = giaoEntriesToSignals(gParsed, '1H', { sigmaRef: 31.88, mergeEquivalent: true });
    assert.equal(gH.length, 2, 'Two equivalent aromatic H within tolerance should merge');
    assert.equal(gH[0].nbAtoms, 2);
    assert.ok(Math.abs(gH[0].delta - (31.88 - 24.625)) < 0.02);
    assert.equal(gH[0].sourceRule, 'giao');
    assert.equal(gH[0].confidence, 'high');
    assert.ok(gH[0].breakdown && gH[0].breakdown.some((b) => b.includes('Gaussian GIAO')));

    const gF = giaoEntriesToSignals(gParsed, '19F');
    assert.equal(gF.length, 1);
    const expectedF = GIAO_REFERENCE_DEFAULTS['19F'].defaultSigmaRef - 251.5;
    assert.ok(Math.abs(gF[0].delta - expectedF) < 0.2);

    const orcaSample = `
------------------------------------------------------------------------------
                          CHEMICAL SHIELDING SUMMARY (ppm)
------------------------------------------------------------------------------

  Nucleus  Element    Isotropic     Anisotropy
  -------  -------  ------------  ------------
       0       C       129.200       145.300
       1       P       298.500        65.000
       2       H        24.500         5.100
`;
    const oParsed = parseGiaoNmrOutput(orcaSample);
    assert.equal(oParsed.software, 'orca');
    assert.equal(oParsed.entries.length, 3);
    const oP = giaoEntriesToSignals(oParsed, '31P', { sigmaRef: 328.35 });
    assert.equal(oP.length, 1);
    assert.ok(Math.abs(oP[0].delta - (328.35 - 298.5)) < 0.2);
    assert.equal(oP[0].sourceRule, 'giao');
  });

  it('predicts direct 19F and 31P{1H} NMR spectra with realistic shifts, couplings, ACS text, and JCAMP-DX', () => {
    // 1. Trifluorotoluene (Ph-CF3): 19F singlet near -62.8 ppm
    const cf3Ph: NmrDrawing = {
      atoms: [
        ...Array.from({ length: 6 }, (_, i) => ({
          id: `c${i}`,
          element: 'C',
          x: Math.cos((i * Math.PI) / 3) * 40,
          y: Math.sin((i * Math.PI) / 3) * 40,
        })),
        { id: 'c6', element: 'C', x: 80, y: 0 },
        { id: 'f7', element: 'F', x: 110, y: -25 },
        { id: 'f8', element: 'F', x: 115, y: 0 },
        { id: 'f9', element: 'F', x: 110, y: 25 },
      ],
      bonds: [
        ...Array.from({ length: 6 }, (_, i) => ({ id: `rb${i}`, a: `c${i}`, b: `c${(i + 1) % 6}`, kind: 'aromatic' as const })),
        { id: 'b6', a: 'c0', b: 'c6', kind: 'single' as const },
        { id: 'b7', a: 'c6', b: 'f7', kind: 'single' as const },
        { id: 'b8', a: 'c6', b: 'f8', kind: 'single' as const },
        { id: 'b9', a: 'c6', b: 'f9', kind: 'single' as const },
      ],
    };
    const fCf3 = predictNmrOffline(cf3Ph, '19F', '');
    assert.equal(fCf3.signals.length, 1);
    assert.equal(fCf3.signals[0].nbAtoms, 3);
    assert.ok(fCf3.signals[0].delta > -67 && fCf3.signals[0].delta < -58, `Expected Ph-CF3 19F ~-62.8 ppm, got ${fCf3.signals[0].delta}`);
    const fSpec = simulateNmrSpectrum({ nucleus: '19F', signals: fCf3.signals, frequencyMHz: 376, lineWidthHz: 2.0 });
    assert.ok(fSpec.points.length > 50);
    const fAcs = formatAcsNmrText(fCf3.signals, '19F', 376, 'CDCl₃');
    assert.ok(fAcs.startsWith('¹⁹F NMR (376 MHz, CDCl₃) δ '));
    const fJdx = buildNmrJcampDx({ title: 'PhCF3', nucleus: '19F', frequencyMHz: 376, solventLabel: 'CDCl₃', spectrum: fSpec, nPoints: 64 });
    assert.ok(fJdx.includes('##.OBSERVE NUCLEUS=^19F'));

    // 2. Fluorobenzene (Ph-F): 19F near -113 ppm with ortho 3J(H,F) coupling
    const phF: NmrDrawing = {
      atoms: [
        ...Array.from({ length: 6 }, (_, i) => ({
          id: `c${i}`,
          element: 'C',
          x: Math.cos((i * Math.PI) / 3) * 40,
          y: Math.sin((i * Math.PI) / 3) * 40,
        })),
        { id: 'f6', element: 'F', x: 80, y: 0 },
      ],
      bonds: [
        ...Array.from({ length: 6 }, (_, i) => ({ id: `rb${i}`, a: `c${i}`, b: `c${(i + 1) % 6}`, kind: 'aromatic' as const })),
        { id: 'b6', a: 'c0', b: 'f6', kind: 'single' as const },
      ],
    };
    const fPh = predictNmrOffline(phF, '19F', '');
    assert.equal(fPh.signals.length, 1);
    assert.ok(fPh.signals[0].delta > -118 && fPh.signals[0].delta < -108, `Expected Ph-F 19F ~-113 ppm, got ${fPh.signals[0].delta}`);
    assert.ok(fPh.signals[0].js.length > 0, 'Expected Ph-F 19F to retain H-F coupling');

    // 3. Fluoroethane (CH3-CH2-F): alkyl 19F near -212 ppm with 2J(H,F) ~47 Hz and 3J(H,F) ~25 Hz
    const etF: NmrDrawing = {
      atoms: [
        { id: 'c0', element: 'C', x: 0, y: 0 },
        { id: 'c1', element: 'C', x: 40, y: 0 },
        { id: 'f2', element: 'F', x: 80, y: 0 },
      ],
      bonds: [
        { id: 'b0', a: 'c0', b: 'c1', kind: 'single' },
        { id: 'b1', a: 'c1', b: 'f2', kind: 'single' },
      ],
    };
    const fEt = predictNmrOffline(etF, '19F', '');
    assert.equal(fEt.signals.length, 1);
    assert.ok(fEt.signals[0].delta < -190 && fEt.signals[0].delta > -230, `Expected CH3CH2F 19F ~-212 ppm, got ${fEt.signals[0].delta}`);
    assert.ok(fEt.signals[0].js.some((j) => j.coupling >= 40), 'Expected geminal 2J(H,F) ~47 Hz');

    // 4. Direct 31P{1H}: DMMP (~+30 ppm), P(OEt)3 (~+139 ppm), P(=O)(OEt)3 (~-1 ppm), PPh3 (~-6 ppm)
    const dmmp: NmrDrawing = {
      atoms: [
        { id: 'p0', element: 'P', x: 0, y: 0 },
        { id: 'o1', element: 'O', x: 0, y: -40 },
        { id: 'c2', element: 'C', x: -40, y: 0 },
        { id: 'o3', element: 'O', x: 40, y: 0 },
        { id: 'c4', element: 'C', x: 80, y: 0 },
        { id: 'o5', element: 'O', x: 0, y: 40 },
        { id: 'c6', element: 'C', x: 40, y: 60 },
      ],
      bonds: [
        { id: 'b0', a: 'p0', b: 'o1', kind: 'double' },
        { id: 'b1', a: 'p0', b: 'c2', kind: 'single' },
        { id: 'b2', a: 'p0', b: 'o3', kind: 'single' },
        { id: 'b3', a: 'o3', b: 'c4', kind: 'single' },
        { id: 'b4', a: 'p0', b: 'o5', kind: 'single' },
        { id: 'b5', a: 'o5', b: 'c6', kind: 'single' },
      ],
    };
    const pDmmp = predictNmrOffline(dmmp, '31P', '');
    assert.equal(pDmmp.signals.length, 1);
    assert.ok(pDmmp.signals[0].delta > 20 && pDmmp.signals[0].delta < 40, `Expected DMMP 31P ~+30 ppm, got ${pDmmp.signals[0].delta}`);
    const pAcs = formatAcsNmrText(pDmmp.signals, '31P', 162, 'CDCl₃');
    assert.ok(pAcs.startsWith('³¹P{¹H} NMR (162 MHz, CDCl₃) δ '));
    const pSpec = simulateNmrSpectrum({ nucleus: '31P', signals: pDmmp.signals, frequencyMHz: 162, lineWidthHz: 2.0 });
    const pJdx = buildNmrJcampDx({ title: 'DMMP', nucleus: '31P', frequencyMHz: 162, solventLabel: 'CDCl₃', spectrum: pSpec, nPoints: 64 });
    assert.ok(pJdx.includes('##.OBSERVE NUCLEUS=^31P'));

    // Triethyl phosphite P(OCH2CH3)3 -> ~+138 ppm
    const pOet3: NmrDrawing = {
      atoms: [
        { id: 'p0', element: 'P', x: 0, y: 0 },
        { id: 'o1', element: 'O', x: 40, y: 0 }, { id: 'c2', element: 'C', x: 80, y: 0 }, { id: 'c3', element: 'C', x: 120, y: 0 },
        { id: 'o4', element: 'O', x: -20, y: 35 }, { id: 'c5', element: 'C', x: -40, y: 70 }, { id: 'c6', element: 'C', x: -60, y: 105 },
        { id: 'o7', element: 'O', x: -20, y: -35 }, { id: 'c8', element: 'C', x: -40, y: -70 }, { id: 'c9', element: 'C', x: -60, y: -105 },
      ],
      bonds: [
        { id: 'b0', a: 'p0', b: 'o1', kind: 'single' }, { id: 'b1', a: 'o1', b: 'c2', kind: 'single' }, { id: 'b2', a: 'c2', b: 'c3', kind: 'single' },
        { id: 'b3', a: 'p0', b: 'o4', kind: 'single' }, { id: 'b4', a: 'o4', b: 'c5', kind: 'single' }, { id: 'b5', a: 'c5', b: 'c6', kind: 'single' },
        { id: 'b6', a: 'p0', b: 'o7', kind: 'single' }, { id: 'b7', a: 'o7', b: 'c8', kind: 'single' }, { id: 'b8', a: 'c8', b: 'c9', kind: 'single' },
      ],
    };
    const pPhosphite = predictNmrOffline(pOet3, '31P', '');
    assert.ok(pPhosphite.signals[0].delta > 125 && pPhosphite.signals[0].delta < 148, `Expected P(OEt)3 31P ~+138 ppm, got ${pPhosphite.signals[0].delta}`);

    // Triethyl phosphate P(=O)(OCH2CH3)3 -> ~-1 ppm
    const pOet3Ox: NmrDrawing = {
      atoms: [...pOet3.atoms, { id: 'o10', element: 'O', x: 0, y: -40 }],
      bonds: [...pOet3.bonds, { id: 'b9', a: 'p0', b: 'o10', kind: 'double' }],
    };
    const pPhosphate = predictNmrOffline(pOet3Ox, '31P', '');
    assert.ok(pPhosphate.signals[0].delta > -6 && pPhosphate.signals[0].delta < 4, `Expected P(=O)(OEt)3 31P ~-1 ppm, got ${pPhosphate.signals[0].delta}`);
  });

  it('uses expanded sphere-3 HOSE dictionary for aryl acetates (aspirin -OCOCH3 ~2.31 ppm)', () => {
    // Aspirin: 2-acetoxybenzoic acid
    const aspirin: NmrDrawing = {
      atoms: [
        ...Array.from({ length: 6 }, (_, i) => ({
          id: `r${i}`,
          element: 'C',
          x: Math.cos((i * Math.PI) / 3) * 40,
          y: Math.sin((i * Math.PI) / 3) * 40,
        })),
        // C6(=O7)O8H on r0
        { id: 'c6', element: 'C', x: 80, y: 0 },
        { id: 'o7', element: 'O', x: 100, y: -35 },
        { id: 'o8', element: 'O', x: 100, y: 35 },
        // O9-C10(=O11)-C12H3 on r1
        { id: 'o9', element: 'O', x: 40, y: 70 },
        { id: 'c10', element: 'C', x: 80, y: 90 },
        { id: 'o11', element: 'O', x: 115, y: 70 },
        { id: 'c12', element: 'C', x: 80, y: 130 },
      ],
      bonds: [
        ...Array.from({ length: 6 }, (_, i) => ({ id: `rb${i}`, a: `r${i}`, b: `r${(i + 1) % 6}`, kind: 'aromatic' as const })),
        { id: 'b6', a: 'r0', b: 'c6', kind: 'single' as const },
        { id: 'b7', a: 'c6', b: 'o7', kind: 'double' as const },
        { id: 'b8', a: 'c6', b: 'o8', kind: 'single' as const },
        { id: 'b9', a: 'r1', b: 'o9', kind: 'single' as const },
        { id: 'b10', a: 'o9', b: 'c10', kind: 'single' as const },
        { id: 'b11', a: 'c10', b: 'o11', kind: 'double' as const },
        { id: 'b12', a: 'c10', b: 'c12', kind: 'single' as const },
      ],
    };
    const aspH = predictNmrOffline(aspirin, '1H', '');
    const acMe = aspH.signals.find((s) => s.heavyAtomIndices.includes(12));
    assert.ok(acMe, 'Missing aspirin -OCOCH3 1H signal');
    assert.equal(acMe.sourceRule, 'hose', 'Aspirin -OCOCH3 should hit sphere-3 HOSE entry');
    assert.ok(Math.abs(acMe.delta - 2.31) <= 0.05, `Expected aspirin -OCOCH3 ~2.31 ppm, got ${acMe.delta}`);
  });

  it('generates realistic spin-1 residual solvent multiplets and Gottlieb lab impurity overlays', () => {
    // Spin-1 Pascal weights: 1D -> 1:1:1 triplet, 2D -> 1:2:3:2:1 quintet, 3D -> 1:3:6:7:6:3:1 septet
    const w1 = spin1Weights(1);
    assert.equal(w1.length, 3);
    assert.ok(w1.every((v) => Math.abs(v - 1) < 1e-9));
    const w3 = spin1Weights(3);
    assert.equal(w3.length, 7);
    assert.ok(Math.abs(w3[0] - 1 / 7) < 1e-6 && Math.abs(w3[3] - 1) < 1e-6);

    // CDCl3 13C triplet around 77.16 ppm (J = 32 Hz at 100 MHz => +/- 0.32 ppm)
    const cdcl3 = buildSolventImpurityOverlay({
      nucleus: '13C',
      solvent: 'CDCl3',
      includeResidualMultiplet: true,
      impurityIds: [],
      frequencyMHz: 100,
      lineWidthHz: 1.5,
      minPpm: 0,
      maxPpm: 220,
    });
    assert.equal(cdcl3.markers.length, 1);
    assert.ok(Math.abs(cdcl3.markers[0].ppm - 77.16) < 0.01);
    // Check 3 local maxima around 76.84, 77.16, 77.48 ppm
    const nearLeft = cdcl3.points.filter((p) => Math.abs(p.x - 76.84) < 0.03);
    const nearMid = cdcl3.points.filter((p) => Math.abs(p.x - 77.16) < 0.03);
    const nearRight = cdcl3.points.filter((p) => Math.abs(p.x - 77.48) < 0.03);
    assert.ok(Math.max(...nearLeft.map((p) => p.y)) > 0.2);
    assert.ok(Math.max(...nearMid.map((p) => p.y)) > 0.2);
    assert.ok(Math.max(...nearRight.map((p) => p.y)) > 0.2);

    // DMSO-d6 1H residual + DCM + EtOAc impurities
    const imp = buildSolventImpurityOverlay({
      nucleus: '1H',
      solvent: 'DMSO-d6',
      includeResidualMultiplet: true,
      impurityIds: ['DCM', 'EtOAc'],
      frequencyMHz: 400,
      lineWidthHz: 1.2,
      minPpm: 0,
      maxPpm: 10,
    });
    assert.ok(imp.markers.some((m) => m.kind === 'solvent' && Math.abs(m.ppm - 2.50) < 0.02));
    assert.ok(imp.markers.some((m) => m.label.includes('DCM') && Math.abs(m.ppm - 5.76) < 0.02));
    assert.ok(imp.markers.filter((m) => m.label.includes('EtOAc')).length === 3);
    assert.ok(imp.points.some((p) => p.y > 0.1));
  });

  it('builds 2D NOESY through-space correlation maps with diagonal and cross-peaks', () => {
    const draw = ethanolDrawing();
    const hPred = predictNmrOffline(draw, '1H', '');
    const cPred = predictNmrOffline(draw, '13C', '');
    const noesy = build2dCorrelations(draw, hPred.signals, cPred.signals, 'noesy');
    assert.equal(noesy.mode, 'noesy');
    const diags = noesy.peaks.filter((p) => p.kind === 'diag');
    const cross = noesy.peaks.filter((p) => p.kind.startsWith('noesy-'));
    assert.equal(diags.length, hPred.signals.length);
    assert.ok(cross.length >= 2, `Expected symmetric NOESY cross-peaks between CH2 and CH3, got ${cross.length}`);
  });
});

describe('3D Karplus & NOESY r^-6, Cyclic Stereochemistry, Heterocycles, D2O pH, Mixtures & Metrics', () => {
  const mk = (
    atoms: Array<[string, number?, number?]>,
    bonds: Array<[number, number, string?]>,
  ): NmrDrawing => ({
    atoms: atoms.map((a, i) => ({ id: `a${i}`, element: a[0], x: a[1] ?? i * 40, y: a[2] ?? 0 })),
    bonds: bonds.map((b, i) => ({
      id: `b${i}`,
      a: `a${b[0]}`,
      b: `a${b[1]}`,
      kind: (b[2] ?? 'single') as 'single' | 'double' | 'triple' | 'aromatic' | 'wedge' | 'hash',
    })),
  });

  const ring = (n: number, els?: string[], kind = 'aromatic'): NmrDrawing => mk(
    Array.from({ length: n }, (_, i) => [els?.[i] ?? 'C', Math.cos((i * 2 * Math.PI) / n) * 40, Math.sin((i * 2 * Math.PI) / n) * 40]),
    Array.from({ length: n }, (_, i) => [i, (i + 1) % n, kind]),
  );

  it('computes Haasnoot–Altona Karplus 3J(H,H) dihedrals, 3D MMFF94 ring geometry, and 3D r^-6 NOESY', () => {
    // Pure dihedral angle geometry check
    const phi180 = computeDihedralDeg({ x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 1, y: -1, z: 0 });
    assert.ok(Math.abs(Math.abs(phi180) - 180) < 1e-6);
    const phi90 = computeDihedralDeg({ x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 1, y: 0, z: 1 });
    assert.ok(Math.abs(Math.abs(phi90) - 90) < 1e-6);

    // Haasnoot-Altona 1980 equation: anti (180°) >> gauche (60°) > orthogonal (90°)
    const alkSubs = [
      { element: 'C', xi: 1 as const },
      { element: 'C', xi: -1 as const },
    ];
    const jAnti = haasnootAltonaKarplus(180, alkSubs);
    const jGauche = haasnootAltonaKarplus(60, alkSubs);
    const jOrtho = haasnootAltonaKarplus(90, alkSubs);
    assert.ok(jAnti > 10.5 && jAnti < 14.2, `Expected anti 3J ~12-13 Hz, got ${jAnti}`);
    assert.ok(jGauche > 2.0 && jGauche < 5.0, `Expected gauche 3J ~3-4 Hz, got ${jGauche}`);
    assert.ok(jOrtho < 2.0, `Expected 90° 3J < 2 Hz, got ${jOrtho}`);
    // Electronegative O/F substituent attenuates anti 3J
    const jAntiO = haasnootAltonaKarplus(180, [{ element: 'O', xi: 1 }, { element: 'O', xi: -1 }]);
    assert.ok(jAntiO < jAnti, `Expected electronegative O to lower anti 3J (${jAntiO} < ${jAnti})`);

    // Build trans-1,2-dimethylcyclohexane via OCL -> V2000 molfile + matching drawing
    const mol = OCL.Molecule.fromSmiles('C[C@@H]1CCCC[C@H]1C') as unknown as {
      toMolfile: () => string;
      getAllAtoms: () => number;
      getAllBonds: () => number;
      getAtomLabel: (i: number) => string;
      getAtomX: (i: number) => number;
      getAtomY: (i: number) => number;
      getBondAtom: (n: number, b: number) => number;
    };
    const molfile = mol.toMolfile();
    const nAtoms = mol.getAllAtoms();
    const drawing: NmrDrawing = {
      atoms: Array.from({ length: nAtoms }, (_, i) => ({
        id: `a${i}`,
        element: mol.getAtomLabel(i),
        x: mol.getAtomX(i) * 30,
        y: mol.getAtomY(i) * 30,
      })),
      bonds: Array.from({ length: mol.getAllBonds() }, (_, b) => ({
        id: `b${b}`,
        a: `a${mol.getBondAtom(0, b)}`,
        b: `a${mol.getBondAtom(1, b)}`,
        kind: 'single',
      })),
    };

    const conf3d = analyze3dConformerGeometry(molfile, drawing);
    assert.ok(conf3d, 'Expected valid 3D MMFF94 conformer geometry for trans-1,2-dimethylcyclohexane');
    assert.ok(Object.keys(conf3d.karplusPairs).length >= 4, 'Expected Karplus 3J entries on cyclohexane ring bonds');
    assert.ok(Object.keys(conf3d.ringHOrientation).length >= 1, 'Expected axial/equatorial orientation classification on 6-ring CH');
    assert.ok(Object.keys(conf3d.noePairs).length >= 3, 'Expected 3D inter-proton NOE pairs');

    const hPred = predictNmrOffline(drawing, '1H', molfile, { conformer3d: conf3d });
    const cPred = predictNmrOffline(drawing, '13C', molfile, { conformer3d: conf3d });
    assert.ok(
      hPred.signals.some((s) => (s.breakdown ?? []).some((line) => line.includes('Karplus 3D') || line.includes('anillo 6'))),
      'Expected 1H signal breakdown to document 3D Karplus or 6-ring axial/equatorial geometry',
    );

    const noesy3d = build2dCorrelations(drawing, hPred.signals, cPred.signals, 'noesy', conf3d);
    assert.equal(noesy3d.used3dNoesy, true, 'Expected NOESY map to use 3D r^-6 distances');
    const cross3d = noesy3d.peaks.filter((p) => p.kind.startsWith('noesy-'));
    assert.ok(cross3d.length >= 2 && cross3d.some((p) => p.label.includes('Å')), 'Expected 3D NOESY cross-peaks labeled with Å distances');
  });

  it('predicts medicinal-chemistry heterocycles, sulfones, boronates, carbamates, ureas, lactones/lactams, and 2D cis-1,2 compression', () => {
    // Pyrazine: all 4 CH identical ~8.59 ppm (1H), ~145 ppm (13C)
    const pyrazine = ring(6, ['N', 'C', 'C', 'N', 'C', 'C'], 'aromatic');
    const pyzH = predictNmrOffline(pyrazine, '1H', '');
    const pyzC = predictNmrOffline(pyrazine, '13C', '');
    assert.equal(pyzH.signals.length, 1);
    assert.ok(pyzH.signals[0].delta > 8.2 && pyzH.signals[0].delta < 9.0, `Expected pyrazine 1H ~8.59, got ${pyzH.signals[0].delta}`);
    assert.equal(pyzH.signals[0].sourceRule, 'heterocycle');
    assert.ok(pyzC.signals[0].delta > 141 && pyzC.signals[0].delta < 149, `Expected pyrazine 13C ~145, got ${pyzC.signals[0].delta}`);

    // Thiazole: C2(1) between N(0) and S(2) -> H2 ~8.85 ppm, C2 ~153 ppm
    const thiazole = ring(5, ['N', 'C', 'S', 'C', 'C'], 'aromatic');
    const thzH = predictNmrOffline(thiazole, '1H', '');
    const thzC = predictNmrOffline(thiazole, '13C', '');
    const thzH2 = thzH.signals.find((s) => s.heavyAtomIndices.includes(1));
    const thzC2 = thzC.signals.find((s) => s.heavyAtomIndices.includes(1));
    assert.ok(thzH2 && thzH2.delta > 8.4 && thzH2.delta < 9.2, `Expected thiazole H2 ~8.85, got ${thzH2?.delta}`);
    assert.ok(thzC2 && thzC2.delta > 148 && thzC2.delta < 158, `Expected thiazole C2 ~153, got ${thzC2?.delta}`);

    // Oxazole: C2(1) between N(0) and O(2) -> H2 ~7.92 ppm, C2 ~150.6 ppm
    const oxazole = ring(5, ['N', 'C', 'O', 'C', 'C'], 'aromatic');
    const oxH2 = predictNmrOffline(oxazole, '1H', '').signals.find((s) => s.heavyAtomIndices.includes(1));
    assert.ok(oxH2 && oxH2.delta > 7.5 && oxH2.delta < 8.4, `Expected oxazole H2 ~7.92, got ${oxH2?.delta}`);

    // Pyrazole: N(0)-N(1)-C(2)-C(3)-C(4) -> H4(3) upfield ~6.3 ppm vs H3/H5 ~7.6 ppm
    const pyrazole = ring(5, ['N', 'N', 'C', 'C', 'C'], 'aromatic');
    const pyrH4 = predictNmrOffline(pyrazole, '1H', '').signals.find((s) => s.heavyAtomIndices.includes(3));
    const pyrH3 = predictNmrOffline(pyrazole, '1H', '').signals.find((s) => s.heavyAtomIndices.includes(2));
    assert.ok(pyrH4 && pyrH3 && pyrH4.delta < pyrH3.delta - 0.8, `Expected pyrazole H4 (${pyrH4?.delta}) upfield of H3 (${pyrH3?.delta})`);

    // Methyl phenyl sulfone: Ph-S(=O)2-CH3
    const phBase = ring(6);
    const sulfone = mk(
      [...phBase.atoms.map((a): [string, number, number] => [a.element, a.x, a.y]), ['S', 80, 0], ['O', 80, -35], ['O', 80, 35], ['C', 120, 0]],
      [...phBase.bonds.map((b): [number, number, string] => [Number(b.a.slice(1)), Number(b.b.slice(1)), b.kind]), [0, 6, 'single'], [6, 7, 'double'], [6, 8, 'double'], [6, 9, 'single']],
    );
    const sulfMeH = predictNmrOffline(sulfone, '1H', '').signals.find((s) => s.heavyAtomIndices.includes(9));
    const sulfMeC = predictNmrOffline(sulfone, '13C', '').signals.find((s) => s.heavyAtomIndices.includes(9));
    assert.ok(sulfMeH && sulfMeH.delta > 2.75 && sulfMeH.delta < 3.45, `Expected PhSO2Me 1H ~3.05, got ${sulfMeH?.delta}`);
    assert.ok(sulfMeC && sulfMeC.delta > 38 && sulfMeC.delta < 50, `Expected PhSO2Me 13C ~44, got ${sulfMeC?.delta}`);

    // Methyl N-methylcarbamate: CH3-O-C(=O)-NH-CH3 -> C=O ~156.5 ppm
    const carbamate = mk(
      [['C'], ['O'], ['C'], ['O'], ['N'], ['C']],
      [[0, 1], [1, 2], [2, 3, 'double'], [2, 4], [4, 5]],
    );
    const carbCo = predictNmrOffline(carbamate, '13C', '').signals.find((s) => s.heavyAtomIndices.includes(2));
    assert.ok(carbCo && carbCo.delta > 153 && carbCo.delta < 160, `Expected carbamate C=O ~156.5, got ${carbCo?.delta}`);

    // N,N'-dimethylurea: CH3-NH-C(=O)-NH-CH3 -> C=O ~158 ppm
    const urea = mk(
      [['C'], ['N'], ['C'], ['O'], ['N'], ['C']],
      [[0, 1], [1, 2], [2, 3, 'double'], [2, 4], [4, 5]],
    );
    const ureaCo = predictNmrOffline(urea, '13C', '').signals.find((s) => s.heavyAtomIndices.includes(2));
    assert.ok(ureaCo && ureaCo.delta > 155 && ureaCo.delta < 162, `Expected urea C=O ~158, got ${ureaCo?.delta}`);

    // γ-Butyrolactone (5-ring lactone) -> C=O ~177.5 ppm
    const gblRing = ring(5, ['C', 'O', 'C', 'C', 'C'], 'single');
    const gbl = mk(
      [...gblRing.atoms.map((a): [string, number, number] => [a.element, a.x, a.y]), ['O', 80, 0]],
      [...gblRing.bonds.map((b): [number, number, string] => [Number(b.a.slice(1)), Number(b.b.slice(1)), b.kind]), [0, 5, 'double']],
    );
    const gblCo = predictNmrOffline(gbl, '13C', '').signals.find((s) => s.heavyAtomIndices.includes(0));
    assert.ok(gblCo && gblCo.delta > 174 && gblCo.delta < 181, `Expected γ-lactone C=O ~177.5, got ${gblCo?.delta}`);

    // 2D cis-1,2 wedge/wedge cyclohexane vs trans-1,2 wedge/hash -> cis C1/C2 shielded upfield
    const cyc = ring(6, undefined, 'single');
    const cisCyc = mk(
      [...cyc.atoms.map((a): [string, number, number] => [a.element, a.x, a.y]), ['C', 80, 0], ['C', 55, 65]],
      [...cyc.bonds.map((b): [number, number, string] => [Number(b.a.slice(1)), Number(b.b.slice(1)), b.kind]), [0, 6, 'wedge'], [1, 7, 'wedge']],
    );
    const transCyc = mk(
      [...cyc.atoms.map((a): [string, number, number] => [a.element, a.x, a.y]), ['C', 80, 0], ['C', 55, 65]],
      [...cyc.bonds.map((b): [number, number, string] => [Number(b.a.slice(1)), Number(b.b.slice(1)), b.kind]), [0, 6, 'wedge'], [1, 7, 'hash']],
    );
    const cisC1 = predictNmrOffline(cisCyc, '13C', '').signals.find((s) => s.heavyAtomIndices.includes(0))!;
    const transC1 = predictNmrOffline(transCyc, '13C', '').signals.find((s) => s.heavyAtomIndices.includes(0))!;
    assert.ok(cisC1.delta < transC1.delta - 2.0, `Expected cis-1,2 C1 (${cisC1.delta}) upfield of trans-1,2 C1 (${transC1.delta})`);
  });

  it('applies D2O acidic (DCl) and basic (NaOD) protonation/deprotonation chemical shift changes', () => {
    // Ethylamine: CH3(0)-CH2(1)-NH2(2)
    const etnh2 = mk([['C'], ['C'], ['N']], [[0, 1], [1, 2]]);
    const neutH = predictNmrOffline(etnh2, '1H', '', { solvent: 'D2O', phMode: 'neutral' }).signals.find((s) => s.heavyAtomIndices.includes(1))!;
    const acidH = predictNmrOffline(etnh2, '1H', '', { solvent: 'D2O', phMode: 'acidic' }).signals.find((s) => s.heavyAtomIndices.includes(1))!;
    assert.ok(acidH.delta > neutH.delta + 0.35, `Expected protonated EtNH3+ α-CH2 (${acidH.delta}) downfield of neutral (${neutH.delta})`);

    const neutC = predictNmrOffline(etnh2, '13C', '', { solvent: 'D2O', phMode: 'neutral' }).signals.find((s) => s.heavyAtomIndices.includes(1))!;
    const acidC = predictNmrOffline(etnh2, '13C', '', { solvent: 'D2O', phMode: 'acidic' }).signals.find((s) => s.heavyAtomIndices.includes(1))!;
    assert.ok(acidC.delta < neutC.delta - 1.0, `Expected protonated EtNH3+ α-CH2 13C (${acidC.delta}) upfield of neutral (${neutC.delta})`);

    // Acetic acid: CH3(0)-C(1)(=O(2))-OH(3) in basic D2O (NaOD) -> acetate COO- shifts downfield in 13C, CH3 upfield in 1H
    const acoh = mk([['C'], ['C'], ['O'], ['O']], [[0, 1], [1, 2, 'double'], [1, 3]]);
    const acNeutH = predictNmrOffline(acoh, '1H', '', { solvent: 'D2O', phMode: 'neutral' }).signals.find((s) => s.heavyAtomIndices.includes(0))!;
    const acBaseH = predictNmrOffline(acoh, '1H', '', { solvent: 'D2O', phMode: 'basic' }).signals.find((s) => s.heavyAtomIndices.includes(0))!;
    assert.ok(acBaseH.delta < acNeutH.delta - 0.1, `Expected acetate CH3 1H (${acBaseH.delta}) upfield of AcOH (${acNeutH.delta})`);

    const acNeutC = predictNmrOffline(acoh, '13C', '', { solvent: 'D2O', phMode: 'neutral' }).signals.find((s) => s.heavyAtomIndices.includes(1))!;
    const acBaseC = predictNmrOffline(acoh, '13C', '', { solvent: 'D2O', phMode: 'basic' }).signals.find((s) => s.heavyAtomIndices.includes(1))!;
    assert.ok(acBaseC.delta > acNeutC.delta + 3.0, `Expected acetate COO- 13C (${acBaseC.delta}) downfield of COOH (${acNeutC.delta})`);
  });

  it('splits multi-fragment drawings and simulates molar-fraction reaction mixtures with remapped atom indices', () => {
    // Disconnected drawing: Ethanol (atoms 0..2, left) + Acetone (atoms 3..6, right)
    const crude: NmrDrawing = {
      atoms: [
        { id: 'e0', element: 'C', x: 0, y: 0 },
        { id: 'e1', element: 'C', x: 40, y: 0 },
        { id: 'e2', element: 'O', x: 80, y: 0 },
        { id: 'a0', element: 'C', x: 240, y: 0 },
        { id: 'a1', element: 'C', x: 280, y: 0 },
        { id: 'a2', element: 'O', x: 280, y: -40 },
        { id: 'a3', element: 'C', x: 320, y: 0 },
      ],
      bonds: [
        { id: 'eb0', a: 'e0', b: 'e1', kind: 'single' },
        { id: 'eb1', a: 'e1', b: 'e2', kind: 'single' },
        { id: 'ab0', a: 'a0', b: 'a1', kind: 'single' },
        { id: 'ab1', a: 'a1', b: 'a2', kind: 'double' },
        { id: 'ab2', a: 'a1', b: 'a3', kind: 'single' },
      ],
    };

    const comps = extractConnectedComponents(crude);
    assert.equal(comps.length, 2);
    assert.equal(comps[0].formula, 'C₂H₆O');
    assert.equal(comps[1].formula, 'C₃H₆O');

    const mix = predictMixtureNmrOffline({
      components: comps,
      ratios: [75, 25],
      nucleus: '1H',
      solvent: 'CDCl3',
    });
    assert.ok(Math.abs(mix.normalizedFractions[0] - 0.75) < 1e-6);
    assert.ok(Math.abs(mix.normalizedFractions[1] - 0.25) < 1e-6);

    const ethCh2 = mix.prediction.signals.find((s) => s.heavyAtomIndices.includes(1));
    const aceCh3 = mix.prediction.signals.find((s) => s.heavyAtomIndices.includes(3) && s.heavyAtomIndices.includes(6));
    assert.ok(ethCh2 && aceCh3, 'Expected remapped parent atom indices for both ethanol and acetone');
    // Ethanol (75% -> relScale 1.0): CH2 = 2.0H; Acetone (25% -> relScale 1/3): 6H * 1/3 = 2.0H
    assert.ok(Math.abs(ethCh2.nbAtoms - 2.0) < 0.05);
    assert.ok(Math.abs(aceCh3.nbAtoms - 2.0) < 0.05);
    assert.notEqual(
      mix.signalComponentMap[ethCh2.id].color,
      mix.signalComponentMap[aceCh3.id].color,
      'Expected distinct color tags per mixture component',
    );
  });

  it('parses experimental ACS shift strings and computes exact MAE, RMSE, CMAE, R², and DP subset matching', () => {
    const parsed = parseExperimentalShiftList('¹H NMR (400 MHz, CDCl₃) δ 7.35–7.25 (m, 2H), 6.91 (d, J = 8.4 Hz, 2H), 3.79 (s, 3H).');
    assert.deepEqual(parsed, [7.3, 6.91, 3.79]);

    // Constant +0.20 ppm systematic offset -> MAE = 0.20, RMSE = 0.20, CMAE = 0, R² = 1
    const mConst = computeShiftMetrics([7.5, 7.11, 3.99], [7.3, 6.91, 3.79]);
    assert.ok(mConst);
    assert.equal(mConst.nMatched, 3);
    assert.ok(Math.abs(mConst.mae - 0.2) < 1e-6);
    assert.ok(Math.abs(mConst.rmse - 0.2) < 1e-6);
    assert.ok(mConst.cmae < 1e-6);
    assert.ok(Math.abs(mConst.rSquared - 1) < 1e-6);

    // Unequal lengths: DP should drop the unmatched extra peak (1.20) and match 7.28, 3.80 cleanly
    const mSubset = computeShiftMetrics([7.28, 3.80, 1.20], [7.26, 3.79]);
    assert.ok(mSubset);
    assert.equal(mSubset.nMatched, 2);
    assert.ok(mSubset.mae < 0.02, `Expected DP subset match MAE < 0.02, got ${mSubset.mae}`);
  });

  it('predicts conjugated δ-lactones/lactams, heteroaromatic N-Me, Grant–Paul 3°(4°)/α-carbonyl sterics, 3D axial 13C shielding, and Kekulé fused aromatics', () => {
    const OclMol = OCL.Molecule as unknown as {
      fromSmiles: (smiles: string) => {
        ensureHelperArrays: (mask: number) => void;
        getAllAtoms: () => number;
        getAllBonds: () => number;
        getAtomLabel: (i: number) => string;
        getAtomX: (i: number) => number;
        getAtomY: (i: number) => number;
        getAtomCharge: (i: number) => number;
        getBondType: (i: number) => number;
        getBondAtom: (n: number, i: number) => number;
        toMolfile: () => string;
      };
      cHelperCoords: number;
      cHelperParities: number;
      cBondTypeDouble: number;
      cBondTypeTriple: number;
      cBondTypeUp: number;
      cBondTypeDown: number;
    };
    const fromSmiles = (smiles: string): { drawing: NmrDrawing; molfile: string } => {
      const m = OclMol.fromSmiles(smiles);
      m.ensureHelperArrays(OclMol.cHelperCoords | OclMol.cHelperParities);
      const atoms = Array.from({ length: m.getAllAtoms() }, (_, i) => ({
        id: `a${i}`,
        element: m.getAtomLabel(i),
        x: m.getAtomX(i) * 40,
        y: m.getAtomY(i) * 40,
        charge: m.getAtomCharge(i),
      }));
      const bonds = Array.from({ length: m.getAllBonds() }, (_, i) => {
        const t = m.getBondType(i);
        const kind = t === OclMol.cBondTypeDouble ? 'double'
          : t === OclMol.cBondTypeTriple ? 'triple'
          : t === OclMol.cBondTypeUp ? 'wedge'
          : t === OclMol.cBondTypeDown ? 'hash'
          : 'single';
        return { id: `b${i}`, a: `a${m.getBondAtom(0, i)}`, b: `a${m.getBondAtom(1, i)}`, kind };
      });
      return { drawing: { atoms, bonds }, molfile: m.toMolfile() };
    };

    // 1. Conjugated δ-lactone (coumarin, exp C=O 160.8 ppm) and conjugated cyclic lactam/urea + aromatic N-Me (caffeine)
    const coum = fromSmiles('O=c1ccc2ccccc2o1');
    const coumC = predictNmrOffline(coum.drawing, '13C', coum.molfile);
    const coumCO = coumC.signals.find((s) => s.label === 'C=O (lactone)');
    assert.ok(coumCO && coumCO.delta > 159.0 && coumCO.delta < 163.5, `Expected coumarin C=O ~161.2, got ${coumCO?.delta}`);

    const caff = fromSmiles('Cn1c(=O)c2c(ncn2C)n(C)c1=O');
    const caffC = predictNmrOffline(caff.drawing, '13C', caff.molfile);
    const caffH = predictNmrOffline(caff.drawing, '1H', caff.molfile);
    const caffLactam = caffC.signals.find((s) => s.label === 'C=O (lactam)');
    const caffUrea = caffC.signals.find((s) => s.label === 'C=O (urea)');
    assert.ok(caffLactam && caffLactam.delta > 155 && caffLactam.delta < 161, `Expected caffeine lactam C=O ~158.5, got ${caffLactam?.delta}`);
    assert.ok(caffUrea && caffUrea.delta > 149 && caffUrea.delta < 155, `Expected caffeine urea C=O ~152.0, got ${caffUrea?.delta}`);
    const caffNMe = caffH.signals.filter((s) => s.delta > 3.2 && s.delta < 4.2);
    assert.ok(caffNMe.length >= 2 && caffNMe.some((s) => s.delta > 3.6), `Expected heteroaryl N-CH3 > 3.6 ppm in caffeine, got ${caffH.signals.map((s) => s.delta).join(', ')}`);

    // 2. Heteroaromatic & aniline N-CH3 1H shifts
    const nMeIm = fromSmiles('Cn1ccnc1');
    const nMeImH = predictNmrOffline(nMeIm.drawing, '1H', nMeIm.molfile);
    const imMe = nMeImH.signals.find((s) => s.label === 'CH₃');
    assert.ok(imMe && Math.abs(imMe.delta - 3.71) < 0.15, `Expected N-methylimidazole N-CH3 ~3.71, got ${imMe?.delta}`);

    const dma = fromSmiles('CN(C)c1ccccc1');
    const dmaH = predictNmrOffline(dma.drawing, '1H', dma.molfile);
    const dmaMe = dmaH.signals.find((s) => s.label === 'CH₃');
    assert.ok(dmaMe && Math.abs(dmaMe.delta - 2.91) < 0.15, `Expected N,N-dimethylaniline N-CH3 ~2.91, got ${dmaMe?.delta}`);

    // 3. Grant–Paul 3°(4°) & α-carbonyl quaternary steric shielding
    const tmb = fromSmiles('CC(C)C(C)(C)C');
    const tmbC = predictNmrOffline(tmb.drawing, '13C', tmb.molfile);
    const tmbCh = tmbC.signals.find((s) => s.label === 'CH');
    assert.ok(tmbCh && Math.abs(tmbCh.delta - 38.3) < 1.5, `Expected 2,2,3-trimethylbutane CH ~38.3, got ${tmbCh?.delta}`);

    const pina = fromSmiles('CC(=O)C(C)(C)C');
    const pinaC = predictNmrOffline(pina.drawing, '13C', pina.molfile);
    const pinaQ = pinaC.signals.find((s) => s.label === 'C');
    assert.ok(pinaQ && Math.abs(pinaQ.delta - 44.2) < 2.0, `Expected pinacolone C(4°) ~44.2, got ${pinaQ?.delta}`);

    const camph = fromSmiles('CC1(C)C2CCC1(C)C(=O)C2');
    const camphC = predictNmrOffline(camph.drawing, '13C', camph.molfile);
    const camphQ = camphC.signals.filter((s) => s.label === 'C').map((s) => s.delta).sort((a, b) => b - a);
    assert.ok(camphQ.length >= 2 && Math.abs(camphQ[0] - 57.7) < 3.0, `Expected camphor C1 ~57.7, got ${camphQ[0]}`);

    // 4. Exocyclic cyclohexane -OH vs. endocyclic THP + 3D axial 1,3-diaxial shielding (trans vs. cis 4-tBu-cyclohexanol)
    const transCy = fromSmiles('CC(C)(C)[C@H]1CC[C@H](O)CC1');
    const cisCy = fromSmiles('CC(C)(C)[C@H]1CC[C@@H](O)CC1');
    const transC = predictNmrOffline(transCy.drawing, '13C', transCy.molfile, { conformer3d: analyze3dConformerGeometry(transCy.molfile) });
    const cisC = predictNmrOffline(cisCy.drawing, '13C', cisCy.molfile, { conformer3d: analyze3dConformerGeometry(cisCy.molfile) });
    const transC1 = transC.signals[0];
    const cisC1 = cisC.signals[0];
    assert.ok(Math.abs(transC1.delta - 71.2) < 1.5, `Expected trans-4-tBu-cyclohexanol C1 ~71.2, got ${transC1.delta}`);
    assert.ok(Math.abs(cisC1.delta - 65.9) < 1.5, `Expected cis-4-tBu-cyclohexanol C1 ~65.9, got ${cisC1.delta}`);
    assert.ok(transC1.delta - cisC1.delta > 3.5, `Expected axial -OH C1 shielded vs equatorial (${transC1.delta} vs ${cisC1.delta})`);

    // 5. Kekulé fused-ring aromaticity fixpoint (indole, quinoline, naphthalene drawn with alternating single/double bonds)
    const ind = fromSmiles('c1ccc2[nH]ccc2c1');
    const indH = predictNmrOffline(ind.drawing, '1H', ind.molfile);
    assert.ok(indH.signals.every((s) => s.sourceRule === 'heterocycle'), 'Expected Kekulé indole to perceive both fused rings as aromatic');
    const indMetrics = computeShiftMetrics(indH.signals.map((s) => s.delta), [7.65, 7.38, 7.21, 7.19, 7.12, 6.55]);
    assert.ok(indMetrics && indMetrics.mae < 0.08, `Expected Kekulé indole 1H MAE < 0.08, got ${indMetrics?.mae}`);

    const nap = fromSmiles('c1ccc2ccccc2c1');
    const napH = predictNmrOffline(nap.drawing, '1H', nap.molfile);
    const napMetrics = computeShiftMetrics(napH.signals.map((s) => s.delta), [7.85, 7.48]);
    assert.ok(napMetrics && napMetrics.mae < 0.05, `Expected Kekulé naphthalene 1H MAE < 0.05, got ${napMetrics?.mae}`);

    // 6. Conjugated δ-lactone priority over enol ester (2-pyrone vs. vinyl acetate) & Stothers/Pretsch α-branching on C=O
    const pyrone = fromSmiles('O=c1cccco1');
    const pyroneCO = predictNmrOffline(pyrone.drawing, '13C', pyrone.molfile).signals.find((s) => s.label === 'C=O (lactone)');
    assert.ok(pyroneCO && Math.abs(pyroneCO.delta - 162.0) < 1.2, `Expected 2-pyrone C=O ~161.2, got ${pyroneCO?.delta}`);

    const vac = fromSmiles('C=COC(C)=O');
    const vacCO = predictNmrOffline(vac.drawing, '13C', vac.molfile).signals.find((s) => s.label === 'C=O (ester)');
    assert.ok(vacCO && Math.abs(vacCO.delta - 168.1) < 1.0, `Expected vinyl acetate C=O ~168.0, got ${vacCO?.delta}`);

    const dipk = fromSmiles('CC(C)C(=O)C(C)C');
    const dipkCO = predictNmrOffline(dipk.drawing, '13C', dipk.molfile).signals[0];
    assert.ok(Math.abs(dipkCO.delta - 218.0) < 1.8, `Expected diisopropyl ketone C=O ~216.7, got ${dipkCO.delta}`);

    const mpiv = fromSmiles('COC(=O)C(C)(C)C');
    const mpivCO = predictNmrOffline(mpiv.drawing, '13C', mpiv.molfile).signals[0];
    assert.ok(Math.abs(mpivCO.delta - 179.0) < 1.2, `Expected methyl pivalate C=O ~178.5, got ${mpivCO.delta}`);

    const piva = fromSmiles('CC(C)(C)C(=O)O');
    const pivaCO = predictNmrOffline(piva.drawing, '13C', piva.molfile).signals[0];
    assert.ok(Math.abs(pivaCO.delta - 185.6) < 1.2, `Expected pivalic acid C=O ~185.3, got ${pivaCO.delta}`);
  });

  it('handles HALA spin-orbit halomethanes, allenes, quinones, acetals/hemiacetals, strained 3-/4-rings, and Z-dicarbonyl alkenes', () => {
    const OclMol = OCL.Molecule as unknown as {
      fromSmiles: (smiles: string) => {
        ensureHelperArrays: (mask: number) => void;
        getAllAtoms: () => number;
        getAllBonds: () => number;
        getAtomLabel: (i: number) => string;
        getAtomX: (i: number) => number;
        getAtomY: (i: number) => number;
        getAtomCharge: (i: number) => number;
        getBondType: (i: number) => number;
        getBondAtom: (n: number, i: number) => number;
        toMolfile: () => string;
      };
      cHelperCoords: number;
      cHelperParities: number;
      cBondTypeDouble: number;
      cBondTypeTriple: number;
      cBondTypeUp: number;
      cBondTypeDown: number;
    };
    const fromSmiles = (smiles: string): { drawing: NmrDrawing; molfile: string } => {
      const m = OclMol.fromSmiles(smiles);
      m.ensureHelperArrays(OclMol.cHelperCoords | OclMol.cHelperParities);
      const atoms = Array.from({ length: m.getAllAtoms() }, (_, i) => ({
        id: `a${i}`,
        element: m.getAtomLabel(i),
        x: m.getAtomX(i) * 40,
        y: m.getAtomY(i) * 40,
        charge: m.getAtomCharge(i),
      }));
      const bonds = Array.from({ length: m.getAllBonds() }, (_, i) => {
        const t = m.getBondType(i);
        const kind = t === OclMol.cBondTypeDouble ? 'double'
          : t === OclMol.cBondTypeTriple ? 'triple'
          : t === OclMol.cBondTypeUp ? 'wedge'
          : t === OclMol.cBondTypeDown ? 'hash'
          : 'single';
        return { id: `b${i}`, a: `a${m.getBondAtom(0, i)}`, b: `a${m.getBondAtom(1, i)}`, kind };
      });
      return { drawing: { atoms, bonds }, molfile: m.toMolfile() };
    };

    // 1. Heavy-atom relativistic spin-orbit (HALA) shielding on polyhalomethanes
    const chbr3 = fromSmiles('BrC(Br)Br');
    assert.ok(Math.abs(predictNmrOffline(chbr3.drawing, '13C', chbr3.molfile).signals[0].delta - 12.1) < 2.0);
    const cbr4 = fromSmiles('BrC(Br)(Br)Br');
    assert.ok(Math.abs(predictNmrOffline(cbr4.drawing, '13C', cbr4.molfile).signals[0].delta - (-28.5)) < 3.0);
    const ch2i2 = fromSmiles('ICI');
    assert.ok(Math.abs(predictNmrOffline(ch2i2.drawing, '13C', ch2i2.molfile).signals[0].delta - (-54.0)) < 3.0);
    const chi3 = fromSmiles('IC(I)I');
    assert.ok(Math.abs(predictNmrOffline(chi3.drawing, '13C', chi3.molfile).signals[0].delta - (-139.9)) < 6.0);

    // 2. Allenes (=C=)
    const allene = fromSmiles('C=C=C');
    const alleneC = predictNmrOffline(allene.drawing, '13C', allene.molfile).signals.map((s) => s.delta);
    assert.ok(Math.abs(alleneC[0] - 212.6) < 0.5 && Math.abs(alleneC[1] - 74.8) < 0.5);
    const dmAllene = fromSmiles('CC=C=CC');
    const dmAlleneC = predictNmrOffline(dmAllene.drawing, '13C', dmAllene.molfile).signals.map((s) => s.delta);
    assert.ok(Math.abs(dmAlleneC[0] - 206.0) < 1.0 && Math.abs(dmAlleneC[1] - 85.0) < 1.0);

    // 3. 1,4-Benzoquinone & 1,4-Naphthoquinone
    const bq = fromSmiles('O=C1C=CC(=O)C=C1');
    const bqC = predictNmrOffline(bq.drawing, '13C', bq.molfile).signals.map((s) => s.delta);
    const bqH = predictNmrOffline(bq.drawing, '1H', bq.molfile).signals[0].delta;
    assert.ok(Math.abs(bqC[0] - 187.2) < 0.5 && Math.abs(bqC[1] - 136.5) < 0.5 && Math.abs(bqH - 6.78) < 0.05);
    const nq = fromSmiles('O=C1C=CC(=O)c2ccccc12');
    const nqCO = predictNmrOffline(nq.drawing, '13C', nq.molfile).signals[0].delta;
    assert.ok(Math.abs(nqCO - 187.2) < 2.5, `Expected 1,4-naphthoquinone C=O ~187.2, got ${nqCO}`);

    // 4. Acetals / hemiacetals / sugars (O-C-O)
    const dmm = fromSmiles('COCOC');
    assert.ok(Math.abs(predictNmrOffline(dmm.drawing, '13C', dmm.molfile).signals[0].delta - 97.4) < 1.5);
    const diox = fromSmiles('C1COCO1');
    assert.ok(Math.abs(predictNmrOffline(diox.drawing, '13C', diox.molfile).signals[0].delta - 95.4) < 1.5);
    const glc = fromSmiles('OC[C@H]1OC(O)[C@H](O)[C@@H](O)[C@@H]1O');
    assert.ok(Math.abs(predictNmrOffline(glc.drawing, '13C', glc.molfile, { solvent: 'D2O' }).signals[0].delta - 96.6) < 2.0);

    // 5. Strained 3- and 4-rings & Z-dicarbonyl alkene
    const cyPr = fromSmiles('C1CC1');
    assert.ok(Math.abs(predictNmrOffline(cyPr.drawing, '1H', cyPr.molfile).signals[0].delta - 0.22) < 0.2);
    const propOx = fromSmiles('CC1CO1');
    const propOxMe = predictNmrOffline(propOx.drawing, '13C', propOx.molfile).signals.find((s) => s.label === 'CH₃');
    assert.ok(propOxMe && Math.abs(propOxMe.delta - 17.8) < 1.5);
    const bLac = fromSmiles('O=C1CCO1');
    assert.ok(Math.abs(predictNmrOffline(bLac.drawing, '13C', bLac.molfile).signals[0].delta - 168.4) < 3.0);
    const maleate = fromSmiles('CCOC(=O)/C=C\\C(=O)OCC');
    const malAlk = predictNmrOffline(maleate.drawing, '13C', maleate.molfile).signals.find((s) => s.label === 'C=C');
    assert.ok(malAlk && Math.abs(malAlk.delta - 129.8) < 1.5, `Expected diethyl maleate =CH ~130.4, got ${malAlk?.delta}`);
  });
});



