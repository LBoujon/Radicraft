import type { Atom3D } from './chemUtils';

const ATOMIC_Z: Record<string, number> = {
  H: 1, He: 2, Li: 3, Be: 4, B: 5, C: 6, N: 7, O: 8, F: 9, Ne: 10,
  Na: 11, Mg: 12, Al: 13, Si: 14, P: 15, S: 16, Cl: 17, Ar: 18, K: 19, Ca: 20,
  Ti: 22, Cr: 24, Mn: 25, Fe: 26, Co: 27, Ni: 28, Cu: 29, Zn: 30,
  Ga: 31, Ge: 32, As: 33, Se: 34, Br: 35, Kr: 36, Ru: 44, Rh: 45, Pd: 46, Ag: 47,
  Sn: 50, Sb: 51, Te: 52, I: 53, Xe: 54, Ir: 77, Pt: 78, Au: 79, Hg: 80, Pb: 82,
};

const COVALENT_R: Record<string, number> = {
  H: 0.31, B: 0.84, C: 0.76, N: 0.71, O: 0.66, F: 0.57, Na: 1.66, Mg: 1.41,
  Al: 1.21, Si: 1.11, P: 1.07, S: 1.05, Cl: 1.02, K: 2.03, Ca: 1.76,
  Fe: 1.32, Co: 1.26, Ni: 1.24, Cu: 1.32, Zn: 1.22, Br: 1.20, Pd: 1.39, I: 1.39, Pt: 1.36, Au: 1.36,
};

function inferDefaultMult(atoms: Atom3D[], charge: number): number {
  const totalE = atoms.reduce((s, a) => s + (ATOMIC_Z[a.element] ?? 6), 0) - charge;
  return totalE % 2 === 0 ? 1 : 2;
}

export type Engine = 'gaussian' | 'orca';
export type JobType = 'opt_freq' | 'opt' | 'sp' | 'tddft' | 'opt_s1' | 'nmr' | 'nbo';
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

/** Methods that are only natively supported in ORCA (not Gaussian 16). */
export const ORCA_ONLY_METHODS = new Set(['SCS-MP2', 'DLPNO-CCSD(T)']);

/** Methods that already include dispersion or are wavefunction methods where D3BJ should not be added blindly. */
export const NO_DISP_METHODS = new Set([
  'HF', 'MP2', 'SCS-MP2', 'CCSD', 'CCSD(T)', 'DLPNO-CCSD(T)', 'wB97X-D', 'M06-2X', 'M06-L',
]);

export const BASIS_SETS = [
  '6-31G(d,p)', '6-311+G(d,p)', '6-311++G(d,p)', 'def2-SVP', 'def2-TZVP', 'def2-TZVPP', 'cc-pVDZ', 'cc-pVTZ', 'aug-cc-pVDZ', 'aug-cc-pVTZ',
];

export const SOLVENTS: Array<{ labelEs: string; labelEn: string; gaussian: string; orca: string }> = [
  { labelEs: 'Acetonitrilo (MeCN)', labelEn: 'Acetonitrile (MeCN)', gaussian: 'Acetonitrile', orca: 'Acetonitrile' },
  { labelEs: 'Agua (H₂O)', labelEn: 'Water (H₂O)', gaussian: 'Water', orca: 'Water' },
  { labelEs: 'DMSO', labelEn: 'DMSO', gaussian: 'DimethylSulfoxide', orca: 'DMSO' },
  { labelEs: 'Diclorometano (DCM)', labelEn: 'Dichloromethane (DCM)', gaussian: 'Dichloromethane', orca: 'CH2Cl2' },
  { labelEs: 'THF', labelEn: 'THF', gaussian: 'TetraHydroFuran', orca: 'THF' },
  { labelEs: 'Tolueno', labelEn: 'Toluene', gaussian: 'Toluene', orca: 'Toluene' },
  { labelEs: 'Metanol (MeOH)', labelEn: 'Methanol (MeOH)', gaussian: 'Methanol', orca: 'Methanol' },
  { labelEs: 'Cloroformo (CHCl₃)', labelEn: 'Chloroform (CHCl₃)', gaussian: 'Chloroform', orca: 'Chloroform' },
];

export function isMethodSupportedByEngine(method: string, engine: Engine): boolean {
  if (engine === 'gaussian' && ORCA_ONLY_METHODS.has(method)) return false;
  return true;
}

/** Infers connected molecular fragments (1-indexed) from 3D covalent radii for Counterpoise BSSE. */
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
    charge, mult, nprocs, memGb, title, atoms, fragmentStates,
  } = opts;

  const warnings: string[] = [];
  const safeTitle = (title || 'molecula').replace(/[^a-zA-Z0-9_-]/g, '_');
  const isTd = jobType === 'tddft' || jobType === 'opt_s1';
  const fragIds = detect3DFragments(atoms);
  const detectedFragCount = Math.max(1, ...fragIds);
  const nFrags = Math.max(2, detectedFragCount);
  const assignFrag = (idx: number) => (detectedFragCount >= 2 ? fragIds[idx] : (idx < Math.ceil(atoms.length / 2) ? 1 : 2));
  const defaultFragStates = buildDefaultFragmentStates(atoms, fragIds);
  const resolvedFrags: FragmentChargeMult[] = Array.from({ length: nFrags }, (_, i) => (
    fragmentStates?.[i] ?? defaultFragStates[i] ?? { charge: 0, mult: 1 }
  ));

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
    else if (jobType === 'sp') jobKw = '';
    else if (jobType === 'nmr') jobKw = 'NMR=GIAO';
    else if (jobType === 'nbo') jobKw = 'Pop=NBO';
    else if (isTd) {
      const tdMode = useTda ? 'TDA' : 'TD';
      const spinKw = spinStates === 'triplets' ? 'Triplets,' : spinStates === '50-50' ? '50-50,' : 'Singlets,';
      const optPart = jobType === 'opt_s1' ? ' Opt' : '';
      const ntoPart = wantNto ? ' Density=Current Pop=(Full,NTO)' : '';
      jobKw = `${tdMode}=(${spinKw}NStates=${nstates},Root=${root})${optPart}${ntoPart}`;
    }

    const route = `#p ${gFunc}/${gBasis}${dispKw}${scrfKw}${cpKw}${jobKw ? ` ${jobKw}` : ''}`.replace(/\s+/g, ' ').trim();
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
  const solvKw = solventModel === 'none' ? '' : ` CPCM(${solvent.orca})`;
  let jobKw = '';
  if (jobType === 'opt_freq') jobKw = ' Opt Freq';
  else if (jobType === 'opt' || jobType === 'opt_s1') jobKw = ' Opt';
  else if (jobType === 'nmr') jobKw = ' NMR';
  else if (jobType === 'nbo') jobKw = ' NBO';

  const maxcoreMb = Math.max(500, Math.floor((memGb * 1024 * 0.75) / Math.max(1, nprocs)));
  const headerLine = `! ${oFunc} ${basis}${dispKw}${riKw}${solvKw}${jobKw} TightSCF`.replace(/\s+/g, ' ').trim();
  const blocks: string[] = [
    headerLine,
    `%pal nprocs ${nprocs} end`,
    `%maxcore ${maxcoreMb}`,
  ];

  if (solventModel === 'smd') {
    blocks.push(`%cpcm\n  smd true\n  SMDsolvent "${solvent.orca}"\nend`);
  }

  if (isTd) {
    const tdLines = [
      `%tddft`,
      `  nroots ${nstates}`,
      `  iroot ${root}`,
      `  tda ${useTda ? 'true' : 'false'}`,
    ];
    if (spinStates === 'triplets' || spinStates === '50-50' || wantSoc) {
      tdLines.push(`  triplets true`);
    }
    if (wantSoc) {
      tdLines.push(`  dosoc true`);
    }
    if (wantNto) {
      tdLines.push(`  DoNTO true`);
      tdLines.push(`  NTOStates ${root}`);
    }
    tdLines.push(`end`);
    blocks.push(tdLines.join('\n'));
  }

  if (counterpoise) {
    // ORCA Boys-Bernardi Counterpoise BSSE multi-job: Full complex + each fragment with ghost atoms (:)
    const spHeader = `! ${oFunc} ${basis}${dispKw}${riKw}${solvKw} TightSCF`.replace(/\s+/g, ' ').trim();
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
