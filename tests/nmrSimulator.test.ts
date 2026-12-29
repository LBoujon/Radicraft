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



