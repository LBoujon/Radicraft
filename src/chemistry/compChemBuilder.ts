import type { Atom3D } from '../types';

const PERIODIC_SYMBOLS = [
  'H','He','Li','Be','B','C','N','O','F','Ne','Na','Mg','Al','Si','P','S','Cl','Ar',
  'K','Ca','Sc','Ti','V','Cr','Mn','Fe','Co','Ni','Cu','Zn','Ga','Ge','As','Se','Br','Kr',
  'Rb','Sr','Y','Zr','Nb','Mo','Tc','Ru','Rh','Pd','Ag','Cd','In','Sn','Sb','Te','I','Xe',
  'Cs','Ba','La','Ce','Pr','Nd','Pm','Sm','Eu','Gd','Tb','Dy','Ho','Er','Tm','Yb','Lu',
  'Hf','Ta','W','Re','Os','Ir','Pt','Au','Hg','Tl','Pb','Bi','Po','At','Rn',
  'Fr','Ra','Ac','Th','Pa','U','Np','Pu','Am','Cm','Bk','Cf','Es','Fm','Md','No','Lr',
  'Rf','Db','Sg','Bh','Hs','Mt','Ds','Rg','Cn','Nh','Fl','Mc','Lv','Ts','Og',
] as const;

const ATOMIC_Z: Record<string, number> = Object.fromEntries(
  PERIODIC_SYMBOLS.map((el, idx) => [el, idx + 1]),
);

const COVALENT_R: Record<string, number> = {
  H: 0.31, B: 0.84, C: 0.76, N: 0.71, O: 0.66, F: 0.57, Na: 1.66, Mg: 1.41,
  Al: 1.21, Si: 1.11, P: 1.07, S: 1.05, Cl: 1.02, K: 2.03, Ca: 1.76,
  Ti: 1.60, Cr: 1.39, Mn: 1.39, Fe: 1.32, Co: 1.26, Ni: 1.24, Cu: 1.32, Zn: 1.22,
  Se: 1.20, Br: 1.20, Mo: 1.54, Ru: 1.46, Rh: 1.42, Pd: 1.39, Ag: 1.45, Sn: 1.39,
  I: 1.39, W: 1.62, Re: 1.51, Ir: 1.41, Pt: 1.36, Au: 1.36, Hg: 1.32, Pb: 1.46,
};

function totalElectrons(atoms: Atom3D[], charge: number): number {
  return atoms.reduce((s, a) => s + (ATOMIC_Z[a.element] ?? 6), 0) - charge;
}

function inferDefaultMult(atoms: Atom3D[], charge: number): number {
  return totalElectrons(atoms, charge) % 2 === 0 ? 1 : 2;
}

function isParityValid(atoms: Atom3D[], charge: number, mult: number): boolean {
  const nElec = totalElectrons(atoms, charge);
  if (nElec < 0 || mult < 1) return false;
  return (nElec % 2) === ((mult - 1) % 2);
}

export type Engine = 'gaussian' | 'orca';
export type JobType = 'opt_freq' | 'opt' | 'opt_ts' | 'sp' | 'tddft' | 'opt_s1' | 'nmr' | 'nbo';
export type SolventModel = 'none' | 'smd' | 'pcm';
export type SpinStates = 'singlets' | 'triplets' | '50-50';

export type FragmentChargeMult = {
  charge: number;
  mult: number;
};

export type CompChemOptions = {
  engine: Engine;
  jobType: JobType;
  functional: string;
  basis: string;
  dispersion: boolean;
  counterpoise: boolean;
  solventModel: SolventModel;
  solventIdx: number;
  nstates: number;
  root: number;
  spinStates: SpinStates;
  useTda: boolean;
  wantNto: boolean;
  wantSoc: boolean;
  charge: number;
  mult: number;
  nprocs: number;
  memGb: number;
  title: string;
  atoms: Atom3D[];
  fragmentStates?: FragmentChargeMult[];
  extraKeywords?: string;
};

export type CompChemBuildResult = {
  input: string;
  warnings: string[];
  detectedFragCount: number;
};

export const METHOD_GROUPS: Array<{ labelEs: string; labelEn: string; methods: string[] }> = [
  {
    labelEs: 'DFT (Funcionales)',
    labelEn: 'DFT (Functionals)',
    methods: ['B3LYP', 'CAM-B3LYP', 'wB97X-D', 'M06-2X', 'PBE0', 'TPSSh', 'BLYP', 'M06-L', 'B2PLYP'],
  },
  {
    labelEs: 'Hartree–Fock',
    labelEn: 'Hartree–Fock',
    methods: ['HF'],
  },
  {
    labelEs: 'Perturbacionales (MPn)',
    labelEn: 'Perturbation Theory (MPn)',
    methods: ['MP2', 'SCS-MP2'],
  },
  {
    labelEs: 'Coupled Cluster',
    labelEn: 'Coupled Cluster',
    methods: ['CCSD', 'CCSD(T)', 'DLPNO-CCSD(T)'],
  },
];

export const ORCA_ONLY_METHODS = new Set(['SCS-MP2', 'DLPNO-CCSD(T)']);
const POST_HF_METHODS = new Set(['MP2', 'SCS-MP2', 'CCSD', 'CCSD(T)', 'DLPNO-CCSD(T)']);

export const NO_DISP_METHODS = new Set([
  'HF', 'MP2', 'SCS-MP2', 'CCSD', 'CCSD(T)', 'DLPNO-CCSD(T)', 'wB97X-D', 'M06-2X', 'M06-L',
]);

export const BASIS_SETS = [
  '6-31G(d,p)', '6-311+G(d,p)', '6-311++G(d,p)', 'def2-SVP', 'def2-TZVP', 'def2-TZVPP', 'cc-pVDZ', 'cc-pVTZ', 'aug-cc-pVDZ', 'aug-cc-pVTZ',
];

export const SOLVENTS: Array<{ labelEs: string; labelEn: string; gaussian: string; orca: string; orcaSmd: string }> = [
  { labelEs: 'Acetonitrilo (MeCN)', labelEn: 'Acetonitrile (MeCN)', gaussian: 'Acetonitrile', orca: 'Acetonitrile', orcaSmd: 'Acetonitrile' },
  { labelEs: 'Agua (H₂O)', labelEn: 'Water (H₂O)', gaussian: 'Water', orca: 'Water', orcaSmd: 'Water' },
  { labelEs: 'DMSO', labelEn: 'DMSO', gaussian: 'DimethylSulfoxide', orca: 'DMSO', orcaSmd: 'DimethylSulfoxide' },
  { labelEs: 'Diclorometano (DCM)', labelEn: 'Dichloromethane (DCM)', gaussian: 'Dichloromethane', orca: 'CH2Cl2', orcaSmd: 'Dichloromethane' },
  { labelEs: 'THF', labelEn: 'THF', gaussian: 'TetraHydroFuran', orca: 'THF', orcaSmd: 'TetraHydroFuran' },
  { labelEs: 'Tolueno', labelEn: 'Toluene', gaussian: 'Toluene', orca: 'Toluene', orcaSmd: 'Toluene' },
  { labelEs: 'Metanol (MeOH)', labelEn: 'Methanol (MeOH)', gaussian: 'Methanol', orca: 'Methanol', orcaSmd: 'Methanol' },
  { labelEs: 'Cloroformo (CHCl₃)', labelEn: 'Chloroform (CHCl₃)', gaussian: 'Chloroform', orca: 'Chloroform', orcaSmd: 'Chloroform' },
];

export function isMethodSupportedByEngine(method: string, engine: Engine): boolean {
  if (engine === 'gaussian' && ORCA_ONLY_METHODS.has(method)) return false;
  return true;
}

export function detect3DFragments(atoms: Atom3D[]): number[] {
  const n = atoms.length;
  const adj: number[][] = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      const a = atoms[i], b = atoms[j];
      const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
      const rSum = (COVALENT_R[a.element] ?? 0.77) + (COVALENT_R[b.element] ?? 0.77);
      if (d > 0.35 && d <= rSum + 0.42) {
        adj[i].push(j);
        adj[j].push(i);
      }
    }
  }
  const frag = new Array<number>(n).fill(0);
  let fId = 0;
  for (let i = 0; i < n; i += 1) {
    if (frag[i] !== 0) continue;
    fId += 1;
    const q = [i];
    frag[i] = fId;
    while (q.length) {
      const cur = q.shift()!;
      for (const nb of adj[cur]) {
        if (frag[nb] === 0) { frag[nb] = fId; q.push(nb); }
      }
    }
  }
  return frag;
}

export function buildDefaultFragmentStates(atoms: Atom3D[], fragIds: number[]): FragmentChargeMult[] {
  const detectedCount = Math.max(1, ...fragIds);
  const nFrags = Math.max(2, detectedCount);
  const assignFrag = (idx: number) => (detectedCount >= 2 ? fragIds[idx] : (idx < Math.ceil(atoms.length / 2) ? 1 : 2));
  return Array.from({ length: nFrags }, (_, fIdx) => {
    const fAtoms = atoms.filter((_, idx) => assignFrag(idx) === fIdx + 1);
    return {
      charge: 0,
      mult: inferDefaultMult(fAtoms, 0),
    };
  });
}

export function buildCompChemInput(opts: CompChemOptions): CompChemBuildResult {
  const {
    engine, jobType, functional, basis, dispersion, counterpoise,
    solventModel, solventIdx, nstates, root, spinStates, useTda, wantNto, wantSoc,
    charge, mult, nprocs, memGb, title, atoms, fragmentStates, extraKeywords,
  } = opts;

  const warnings: string[] = [];
  const safeTitle = (title || 'molecula').replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeNstates = Math.max(1, Math.trunc(nstates || 10));
  const safeRoot = Math.max(1, Math.min(safeNstates, Math.trunc(root || 1)));
  const cleanExtra = (extraKeywords ?? '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  const extraPart = cleanExtra ? ` ${cleanExtra}` : '';
  const isTd = jobType === 'tddft' || jobType === 'opt_s1';
  const fragIds = detect3DFragments(atoms);
  const detectedFragCount = Math.max(1, ...fragIds);
  const nFrags = Math.max(2, detectedFragCount);
  const assignFrag = (idx: number) => (detectedFragCount >= 2 ? fragIds[idx] : (idx < Math.ceil(atoms.length / 2) ? 1 : 2));
  const defaultFragStates = buildDefaultFragmentStates(atoms, fragIds);
  const resolvedFrags: FragmentChargeMult[] = Array.from({ length: nFrags }, (_, i) => (
    fragmentStates?.[i] ?? defaultFragStates[i] ?? { charge: 0, mult: 1 }
  ));

  if (atoms.length > 0 && !isParityValid(atoms, charge, mult)) {
    const nElec = totalElectrons(atoms, charge);
    warnings.push(
      `Invalid charge/multiplicity parity: ${nElec} electrons cannot have multiplicity ${mult} (expected ${nElec % 2 === 0 ? 'odd (1, 3, ...)' : 'even (2, 4, ...)'}).`,
    );
  }

  const heavyEls = Array.from(new Set(atoms.map((a) => a.element).filter((el) => (ATOMIC_Z[el] ?? 0) > 36)));
  if (heavyEls.length > 0 && basis.startsWith('6-31')) {
    warnings.push(
      `Basis ${basis} does not cover heavy elements (${heavyEls.join(', ')}, Z > 36) without custom GenECP. Switch to def2-SVP or def2-TZVP (built-in def2-ECP).`,
    );
  }

  if (functional === 'DLPNO-CCSD(T)' && jobType !== 'sp') {
    warnings.push('DLPNO-CCSD(T) in ORCA supports single-point (SP) energy only; switch Job type to Single Point or use DFT/MP2 for Opt/Freq/TD-DFT/NMR.');
  }

  if (isTd && POST_HF_METHODS.has(functional)) {
    warnings.push(`TD-DFT (${jobType}) cannot be combined with ${functional}. Select a DFT functional (e.g. CAM-B3LYP, wB97X-D, PBE0) or HF.`);
  }

  if (functional === 'B2PLYP' && (jobType === 'opt_s1' || jobType === 'nmr')) {
    warnings.push(`Double-hybrid B2PLYP with ${jobType} has limited/unsupported analytical derivatives; verify support or use a hybrid DFT functional.`);
  }

  if (counterpoise) {
    if (detectedFragCount < 2) {
      warnings.push('Counterpoise BSSE: only 1 connected fragment was detected in 3D; atoms were split 50/50 as fallback. Verify fragment assignments.');
    }
    const sumFragQ = resolvedFrags.reduce((s, f) => s + f.charge, 0);
    if (sumFragQ !== charge) {
      warnings.push(`Counterpoise BSSE: sum of fragment charges (${sumFragQ}) does not match total complex charge (${charge}).`);
    }
    for (let f = 1; f <= nFrags; f += 1) {
      const fAtoms = atoms.filter((_, idx) => assignFrag(idx) === f);
      const fState = resolvedFrags[f - 1] ?? { charge: 0, mult: 1 };
      if (fAtoms.length > 0 && !isParityValid(fAtoms, fState.charge, fState.mult)) {
        warnings.push(`Counterpoise Fragment ${f}: incompatible charge (${fState.charge}) / multiplicity (${fState.mult}) for ${totalElectrons(fAtoms, fState.charge)} electrons.`);
      }
    }
    if (engine === 'orca' && (jobType === 'opt' || jobType === 'opt_freq' || jobType === 'opt_ts' || jobType === 'opt_s1')) {
      warnings.push('ORCA Counterpoise ($new_job) evaluates ghost-atom monomers on the input coordinates, not the optimized geometry. Run Opt first, then Counterpoise as Single Point (SP).');
    }
  }

  const formatCoordLine = (a: Atom3D, frag?: number, ghost = false) => {
    const elPart = frag !== undefined
      ? `${a.element}(Fragment=${frag})`.padEnd(14)
      : ghost
        ? `${a.element} :`.padEnd(4)
        : a.element.padEnd(2);
    return ` ${elPart}  ${a.x.toFixed(6).padStart(12)}  ${a.y.toFixed(6).padStart(12)}  ${a.z.toFixed(6).padStart(12)}`;
  };

  const coords = atoms.map((a) => formatCoordLine(a)).join('\n');
  const solvent = SOLVENTS[solventIdx] ?? SOLVENTS[0];
  const dispAllowed = dispersion && !NO_DISP_METHODS.has(functional);

  if (engine === 'gaussian') {
    if (ORCA_ONLY_METHODS.has(functional)) {
      warnings.push(
        functional === 'DLPNO-CCSD(T)'
          ? 'DLPNO-CCSD(T) is ORCA-only; Gaussian 16 does not support DLPNO-CCSD(T). Switch to ORCA or select canonical CCSD(T).'
          : 'SCS-MP2 is not a native Gaussian 16 keyword. Switch to ORCA or select canonical MP2.',
      );
    }
    const gFunc = functional === 'wB97X-D'
      ? 'wB97XD'
      : functional === 'PBE0'
        ? 'PBE1PBE'
        : functional === 'M06-2X'
          ? 'M062X'
          : functional === 'M06-L'
            ? 'M06L'
            : functional === 'SCS-MP2'
              ? 'MP2'
              : functional === 'DLPNO-CCSD(T)'
              ? 'CCSD(T)'
              : functional === 'B2PLYP' && dispersion
                ? 'B2PLYPD3'
                : functional;
    const gBasis = basis.replace('def2-', 'Def2');
    const dispKw = dispAllowed && gFunc !== 'B2PLYPD3' ? ' EmpiricalDispersion=GD3BJ' : '';
    const scrfKw = solventModel === 'none'
      ? ''
      : solventModel === 'smd'
        ? ` SCRF=(SMD,Solvent=${solvent.gaussian})`
        : ` SCRF=(PCM,Solvent=${solvent.gaussian})`;
    const cpKw = counterpoise ? ` Counterpoise=${nFrags}` : '';

    let jobKw = '';
    if (jobType === 'opt_freq') jobKw = 'Opt Freq';
    else if (jobType === 'opt') jobKw = 'Opt';
    else if (jobType === 'opt_ts') jobKw = 'Opt=(TS,CalcFC,NoEigenTest) Freq';
    else if (jobType === 'sp') jobKw = '';
    else if (jobType === 'nmr') jobKw = 'NMR=GIAO';
    else if (jobType === 'nbo') jobKw = 'Pop=NBO';
    else if (isTd) {
      const tdMode = useTda ? 'TDA' : 'TD';
      const spinKw = spinStates === 'triplets' ? 'Triplets,' : spinStates === '50-50' ? '50-50,' : 'Singlets,';
      const optPart = jobType === 'opt_s1' ? ' Opt' : '';
      const ntoPart = wantNto ? ' Density=Current Pop=(Full,NTO)' : '';
      jobKw = `${tdMode}=(${spinKw}NStates=${safeNstates},Root=${safeRoot})${optPart}${ntoPart}`;
    }

    const route = `#p ${gFunc}/${gBasis}${dispKw}${scrfKw}${cpKw}${jobKw ? ` ${jobKw}` : ''}${extraPart}`.replace(/\s+/g, ' ').trim();
    const chgMultLine = counterpoise
      ? `${charge} ${mult} ${resolvedFrags.map((f) => `${f.charge} ${f.mult}`).join(' ')}`
      : `${charge} ${mult}`;
    const gCoords = counterpoise
      ? atoms.map((a, idx) => formatCoordLine(a, assignFrag(idx))).join('\n')
      : coords;
    const cpNote = counterpoise && detectedFragCount < 2
      ? ' (Check Fragment=1/2 assignments)'
      : '';
    return {
      input: `%chk=${safeTitle}.chk\n%nprocshared=${nprocs}\n%mem=${memGb}GB\n${route}\n\n${safeTitle} - generated by Radicraft${cpNote}\n\n${chgMultLine}\n${gCoords}\n\n`,
      warnings,
      detectedFragCount,
    };
  }

  // ORCA 5/6 input
  if (functional === 'wB97X-D') {
    warnings.push('ORCA emits wB97X-D3 (Grimme D3 parametrization), which differs slightly from Gaussian\'s wB97XD (Chai–Head-Gordon D2). Verify dispersion consistency when comparing energies across programs.');
  }
  const needsCorrAux = ['MP2', 'SCS-MP2', 'B2PLYP', 'CCSD', 'CCSD(T)', 'DLPNO-CCSD(T)'].includes(functional);
  const oFunc = functional === 'wB97X-D'
    ? 'wB97X-D3'
    : functional === 'M06-2X'
      ? 'M062X'
      : functional === 'M06-L'
        ? 'M06L'
        : functional === 'MP2'
          ? 'RI-MP2'
          : functional === 'SCS-MP2'
            ? 'RI-SCS-MP2'
            : functional === 'DLPNO-CCSD(T)'
              ? 'DLPNO-CCSD(T) TightPNO'
              : functional;
  const dispKw = dispAllowed ? ' D3BJ' : '';
  const riKw = needsCorrAux
    ? (basis.startsWith('def2') ? ` RIJCOSX def2/J ${basis}/C` : ' RIJCOSX AutoAux')
    : (basis.startsWith('def2') ? ' RIJCOSX def2/J' : ' RIJCOSX AutoAux');
  const solvKw = solventModel === 'none'
    ? ''
    : solventModel === 'smd'
      ? ' CPCM'
      : ` CPCM(${solvent.orca})`;
  let jobKw = '';
  if (jobType === 'opt_freq') jobKw = ' Opt Freq';
  else if (jobType === 'opt' || jobType === 'opt_s1') jobKw = ' Opt';
  else if (jobType === 'opt_ts') jobKw = ' OptTS Freq';
  else if (jobType === 'nmr') jobKw = ' NMR';
  else if (jobType === 'nbo') jobKw = ' NBO';

  const maxcoreMb = Math.max(500, Math.floor((memGb * 1024 * 0.75) / Math.max(1, nprocs)));
  const headerLine = `! ${oFunc} ${basis}${dispKw}${riKw}${solvKw}${jobKw} TightSCF${extraPart}`.replace(/\s+/g, ' ').trim();
  const blocks: string[] = [
    headerLine,
    `%pal nprocs ${nprocs} end`,
    `%maxcore ${maxcoreMb}`,
  ];

  if (jobType === 'opt_ts') {
    blocks.push(`%geom\n  Calc_Hess true\nend`);
  }

  if (solventModel === 'smd') {
    blocks.push(`%cpcm\n  smd true\n  SMDsolvent "${solvent.orcaSmd}"\nend`);
  }

  if (isTd) {
    const tdLines = [
      `%tddft`,
      `  nroots ${safeNstates}`,
      `  iroot ${safeRoot}`,
      `  tda ${useTda ? 'true' : 'false'}`,
    ];
    if (spinStates === 'triplets' || spinStates === '50-50' || wantSoc) {
      tdLines.push(`  triplets true`);
    }
    if (jobType === 'opt_s1' && spinStates === 'triplets') {
      tdLines.push(`  irootmult triplet`);
    }
    if (wantSoc) {
      tdLines.push(`  dosoc true`);
    }
    if (wantNto) {
      tdLines.push(`  DoNTO true`);
      tdLines.push(`  NTOStates ${safeRoot}`);
    }
    tdLines.push(`end`);
    blocks.push(tdLines.join('\n'));
  }

  if (counterpoise) {
    const spHeader = `! ${oFunc} ${basis}${dispKw}${riKw}${solvKw} TightSCF${extraPart}`.replace(/\s+/g, ' ').trim();
    blocks.push(`# Counterpoise BSSE Job 1: Full complex (${nFrags} fragments)\n* xyz ${charge} ${mult}\n${coords}\n*`);
    for (let f = 1; f <= nFrags; f += 1) {
      const fState = resolvedFrags[f - 1] ?? { charge: 0, mult: 1 };
      const fCoords = atoms.map((a, idx) => formatCoordLine(a, undefined, assignFrag(idx) !== f)).join('\n');
      blocks.push(`$new_job\n# Counterpoise BSSE Job ${f + 1}: Fragment ${f} with ghost atoms (:)\n${spHeader}\n* xyz ${fState.charge} ${fState.mult}\n${fCoords}\n*`);
    }
    return {
      input: `${blocks.join('\n\n')}\n`,
      warnings,
      detectedFragCount,
    };
  }

  blocks.push(`* xyz ${charge} ${mult}\n${coords}\n*`);
  return {
    input: `${blocks.join('\n\n')}\n`,
    warnings,
    detectedFragCount,
  };
}
