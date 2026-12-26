import { useMemo, useState } from 'react';
import { Atom3D, COVALENT_RADII, calcDefaultMultiplicity } from './chemUtils';
import { type AppLang, bi } from './i18n';

type Engine = 'gaussian' | 'orca';
type JobType = 'opt_freq' | 'opt' | 'sp' | 'tddft' | 'opt_s1' | 'nmr' | 'nbo';
type SolventModel = 'none' | 'smd' | 'pcm';
type SpinStates = 'singlets' | 'triplets' | '50-50';

type Props = {
  lang?: AppLang;
  atoms: Atom3D[];
  defaultCharge: number;
  title: string;
  onClose: () => void;
  onDownload: (filename: string, content: string) => void;
  onCopy: (content: string) => void;
};

const METHOD_GROUPS: Array<{ labelEs: string; labelEn: string; methods: string[] }> = [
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

const NO_DISP_METHODS = new Set(['HF', 'MP2', 'SCS-MP2', 'CCSD', 'CCSD(T)', 'DLPNO-CCSD(T)', 'wB97X-D', 'M06-2X', 'M06-L']);

const BASIS_SETS = [
  '6-31G(d,p)', '6-311+G(d,p)', '6-311++G(d,p)', 'def2-SVP', 'def2-TZVP', 'def2-TZVPP', 'cc-pVDZ', 'cc-pVTZ', 'aug-cc-pVDZ', 'aug-cc-pVTZ',
];

/** Infers connected molecular fragments (1-indexed) from 3D covalent radii for Counterpoise BSSE. */
function detect3DFragments(atoms: Atom3D[]): number[] {
  const n = atoms.length;
  const adj: number[][] = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      const a = atoms[i], b = atoms[j];
      const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
      const rSum = (COVALENT_RADII[a.element] ?? 0.77) + (COVALENT_RADII[b.element] ?? 0.77);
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

const SOLVENTS: Array<{ labelEs: string; labelEn: string; gaussian: string; orca: string }> = [
  { labelEs: 'Acetonitrilo (MeCN)', labelEn: 'Acetonitrile (MeCN)', gaussian: 'Acetonitrile', orca: 'Acetonitrile' },
  { labelEs: 'Agua (H₂O)', labelEn: 'Water (H₂O)', gaussian: 'Water', orca: 'Water' },
  { labelEs: 'DMSO', labelEn: 'DMSO', gaussian: 'DimethylSulfoxide', orca: 'DMSO' },
  { labelEs: 'Diclorometano (DCM)', labelEn: 'Dichloromethane (DCM)', gaussian: 'Dichloromethane', orca: 'CH2Cl2' },
  { labelEs: 'THF', labelEn: 'THF', gaussian: 'TetraHydroFuran', orca: 'THF' },
  { labelEs: 'Tolueno', labelEn: 'Toluene', gaussian: 'Toluene', orca: 'Toluene' },
  { labelEs: 'Metanol (MeOH)', labelEn: 'Methanol (MeOH)', gaussian: 'Methanol', orca: 'Methanol' },
  { labelEs: 'Cloroformo (CHCl₃)', labelEn: 'Chloroform (CHCl₃)', gaussian: 'Chloroform', orca: 'Chloroform' },
];

export function CompChemModal({ lang = 'es', atoms, defaultCharge, title, onClose, onDownload, onCopy }: Props) {
  const [engine, setEngine] = useState<Engine>('gaussian');
  const [jobType, setJobType] = useState<JobType>('tddft');
  const [functional, setFunctional] = useState('CAM-B3LYP');
  const [basis, setBasis] = useState('def2-TZVP');
  const [dispersion, setDispersion] = useState(true);
  const [counterpoise, setCounterpoise] = useState(false);
  const [solventModel, setSolventModel] = useState<SolventModel>('smd');
  const [solventIdx, setSolventIdx] = useState(0);
  const [nstates, setNstates] = useState(10);
  const [root, setRoot] = useState(1);
  const [spinStates, setSpinStates] = useState<SpinStates>('singlets');
  const [useTda, setUseTda] = useState(false);
  const [wantNto, setWantNto] = useState(true);
  const [wantSoc, setWantSoc] = useState(false);
  const [charge, setCharge] = useState(defaultCharge);
  const [mult, setMult] = useState(() => calcDefaultMultiplicity(atoms, defaultCharge));
  const [nprocs, setNprocs] = useState(8);
  const [memGb, setMemGb] = useState(16);
  const [customText, setCustomText] = useState<string | null>(null);

  const safeTitle = (title || 'molecula').replace(/[^a-zA-Z0-9_-]/g, '_');
  const isTd = jobType === 'tddft' || jobType === 'opt_s1';
  const fragIds = useMemo(() => detect3DFragments(atoms), [atoms]);
  const detectedFragCount = useMemo(() => Math.max(1, ...fragIds), [fragIds]);

  const generated = useMemo(() => {
    const formatCoordLine = (a: Atom3D, frag?: number, ghost = false) => {
      const elPart = frag !== undefined
        ? `${a.element}(Fragment=${frag})`.padEnd(14)
        : ghost
          ? `${a.element} :`.padEnd(4)
          : a.element.padEnd(2);
      return ` ${elPart}  ${a.x.toFixed(6).padStart(12)}  ${a.y.toFixed(6).padStart(12)}  ${a.z.toFixed(6).padStart(12)}`;
    };
    const nFrags = Math.max(2, detectedFragCount);
    const assignFrag = (idx: number) => (detectedFragCount >= 2 ? fragIds[idx] : (idx < Math.ceil(atoms.length / 2) ? 1 : 2));
    const coords = atoms.map((a) => formatCoordLine(a)).join('\n');
    const solvent = SOLVENTS[solventIdx] ?? SOLVENTS[0];
    const dispAllowed = dispersion && !NO_DISP_METHODS.has(functional);

    if (engine === 'gaussian') {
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
        ? `${charge} ${mult} ${Array.from({ length: nFrags }, () => '0 1').join(' ')}`
        : `${charge} ${mult}`;
      const gCoords = counterpoise
        ? atoms.map((a, idx) => formatCoordLine(a, assignFrag(idx))).join('\n')
        : coords;
      const cpNote = counterpoise && detectedFragCount < 2
        ? ' (Check Fragment=1/2 assignments)'
        : '';
      return `%chk=${safeTitle}.chk\n%nprocshared=${nprocs}\n%mem=${memGb}GB\n${route}\n\n${safeTitle} - generated by Radicraft${cpNote}\n\n${chgMultLine}\n${gCoords}\n\n`;
    }

    // ORCA 5/6 input
    const isWfMethod = ['MP2', 'SCS-MP2', 'CCSD', 'CCSD(T)', 'DLPNO-CCSD(T)'].includes(functional);
    const oFunc = functional === 'wB97X-D'
      ? 'wB97X-D3'
      : functional === 'MP2'
        ? 'RI-MP2'
        : functional === 'SCS-MP2'
          ? 'RI-SCS-MP2'
          : functional === 'DLPNO-CCSD(T)'
            ? 'DLPNO-CCSD(T) TightPNO'
            : functional;
    const dispKw = dispAllowed ? ' D3BJ' : '';
    const riKw = isWfMethod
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
      // ORCA Boys-Bernardi Counterpoise BSSE multi-job: AB complex + A(ghost B) + B(ghost A)
      const spHeader = `! ${oFunc} ${basis}${dispKw}${riKw}${solvKw} TightSCF`.replace(/\s+/g, ' ').trim();
      const coordsA = atoms.map((a, idx) => formatCoordLine(a, undefined, assignFrag(idx) !== 1)).join('\n');
      const coordsB = atoms.map((a, idx) => formatCoordLine(a, undefined, assignFrag(idx) !== 2)).join('\n');
      blocks.push(`# Counterpoise BSSE Job 1: Full complex (A + B)\n* xyz ${charge} ${mult}\n${coords}\n*`);
      blocks.push(`$new_job\n# Counterpoise BSSE Job 2: Fragment 1 with Fragment 2 ghost atoms (:)\n${spHeader}\n* xyz 0 1\n${coordsA}\n*`);
      blocks.push(`$new_job\n# Counterpoise BSSE Job 3: Fragment 2 with Fragment 1 ghost atoms (:)\n${spHeader}\n* xyz 0 1\n${coordsB}\n*`);
      return `${blocks.join('\n\n')}\n`;
    }

    blocks.push(`* xyz ${charge} ${mult}\n${coords}\n*`);
    return `${blocks.join('\n\n')}\n`;
  }, [atoms, engine, jobType, functional, basis, dispersion, counterpoise, solventModel, solventIdx, nstates, root, spinStates, useTda, wantNto, wantSoc, charge, mult, nprocs, memGb, safeTitle, isTd, fragIds, detectedFragCount]);

  const textValue = customText ?? generated;
  const ext = engine === 'gaussian' ? 'com' : 'inp';

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="dialog compchem-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <div>
            <span className="eyebrow">{bi(lang, `QUÍMICA COMPUTACIONAL · ${atoms.length} ÁTOMOS (MMFF94 3D)`, `COMPUTATIONAL CHEMISTRY · ${atoms.length} ATOMS (MMFF94 3D)`)}</span>
            <h2>{bi(lang, 'Constructor de inputs Gaussian / ORCA', 'Gaussian / ORCA Input Builder')}</h2>
          </div>
          <button onClick={onClose}>×</button>
        </div>

        <div className="cc-tabs">
          <button className={engine === 'gaussian' ? 'active' : ''} onClick={() => { setEngine('gaussian'); setCustomText(null); }}>Gaussian 16 (.com)</button>
          <button className={engine === 'orca' ? 'active' : ''} onClick={() => { setEngine('orca'); setCustomText(null); }}>ORCA 5/6 (.inp)</button>
        </div>

        <div className="cc-grid">
          <label>
            {bi(lang, 'Tipo de cálculo', 'Job type')}
            <select value={jobType} onChange={(e) => { setJobType(e.target.value as JobType); setCustomText(null); }}>
              <option value="opt_freq">{bi(lang, 'Optimización + Frecuencias (S₀)', 'Optimization + Frequencies (S₀)')}</option>
              <option value="opt">{bi(lang, 'Solo Optimización (S₀)', 'Optimization only (S₀)')}</option>
              <option value="sp">{bi(lang, 'Single Point (Energía)', 'Single Point (Energy)')}</option>
              <option value="tddft">{bi(lang, 'TD-DFT (Absorción / Estados excitados)', 'TD-DFT (Absorption / Excited states)')}</option>
              <option value="opt_s1">{bi(lang, 'Optimización estado excitado (S₁ / Emisión)', 'Excited-state Optimization (S₁ / Emission)')}</option>
              <option value="nmr">{bi(lang, 'RMN (GIAO / Desplazamientos)', 'NMR (GIAO / Chemical shifts)')}</option>
              <option value="nbo">{bi(lang, 'Análisis NBO', 'NBO Analysis')}</option>
            </select>
          </label>

          <label>
            {bi(lang, 'Método (DFT / HF / MPn / CC)', 'Method (DFT / HF / MPn / CC)')}
            <select value={functional} onChange={(e) => { setFunctional(e.target.value); setCustomText(null); }}>
              {METHOD_GROUPS.map((grp) => (
                <optgroup key={grp.labelEn} label={bi(lang, grp.labelEs, grp.labelEn)}>
                  {grp.methods.map((m) => <option key={m} value={m}>{m}</option>)}
                </optgroup>
              ))}
            </select>
          </label>

          <label>
            {bi(lang, 'Conjunto de base', 'Basis set')}
            <select value={basis} onChange={(e) => { setBasis(e.target.value); setCustomText(null); }}>
              {BASIS_SETS.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          </label>

          <label>
            {bi(lang, 'Disolvente (modelo)', 'Solvent model')}
            <select value={solventModel} onChange={(e) => { setSolventModel(e.target.value as SolventModel); setCustomText(null); }}>
              <option value="none">{bi(lang, 'Fase gas (vacío)', 'Gas phase (vacuum)')}</option>
              <option value="smd">{bi(lang, 'SMD (recomendado)', 'SMD (recommended)')}</option>
              <option value="pcm">{engine === 'gaussian' ? 'PCM (IEFPCM)' : 'CPCM'}</option>
            </select>
          </label>

          {solventModel !== 'none' && (
            <label>
              {bi(lang, 'Disolvente', 'Solvent')}
              <select value={solventIdx} onChange={(e) => { setSolventIdx(Number(e.target.value)); setCustomText(null); }}>
                {SOLVENTS.map((s, idx) => <option key={s.labelEs} value={idx}>{bi(lang, s.labelEs, s.labelEn)}</option>)}
              </select>
            </label>
          )}

          <div className="cc-inline-pair">
            <label>
              {bi(lang, 'Carga', 'Charge')}
              <input type="number" value={charge} onChange={(e) => {
                const c = Number(e.target.value) || 0;
                setCharge(c);
                setMult(calcDefaultMultiplicity(atoms, c));
                setCustomText(null);
              }} />
            </label>
            <label>
              {bi(lang, 'Multiplicidad', 'Multiplicity')}
              <input type="number" min={1} max={9} value={mult} onChange={(e) => { setMult(Math.max(1, Number(e.target.value) || 1)); setCustomText(null); }} />
            </label>
          </div>

          <div className="cc-inline-pair">
            <label>
              CPUs
              <input type="number" min={1} max={128} value={nprocs} onChange={(e) => { setNprocs(Math.max(1, Number(e.target.value) || 1)); setCustomText(null); }} />
            </label>
            <label>
              RAM (GB)
              <input type="number" min={1} max={512} value={memGb} onChange={(e) => { setMemGb(Math.max(1, Number(e.target.value) || 1)); setCustomText(null); }} />
            </label>
          </div>

          <div className="cc-inline-pair">
            <label className="cc-check">
              <input type="checkbox" checked={dispersion} disabled={NO_DISP_METHODS.has(functional)} onChange={(e) => { setDispersion(e.target.checked); setCustomText(null); }} />
              {bi(lang, 'Dispersión D3BJ', 'D3BJ Dispersion')}
            </label>
            <label className="cc-check" title={bi(lang, 'Corrección de error de superposición de base (Boys–Bernardi) con detección automática de fragmentos', 'Basis Set Superposition Error (Boys–Bernardi) correction with automatic fragment detection')}>
              <input type="checkbox" checked={counterpoise} onChange={(e) => { setCounterpoise(e.target.checked); setCustomText(null); }} />
              {bi(lang, `Counterpoise BSSE${detectedFragCount >= 2 ? ` (${detectedFragCount} frag.)` : ''}`, `Counterpoise BSSE${detectedFragCount >= 2 ? ` (${detectedFragCount} frags)` : ''}`)}
            </label>
          </div>
        </div>

        {isTd && (
          <div className="cc-td-box">
            <div className="cc-td-title">{bi(lang, 'Opciones de Estados Excitados (TD-DFT)', 'Excited State Options (TD-DFT)')}</div>
            <div className="cc-grid">
              <label>
                {bi(lang, 'Nº estados (nstates/nroots)', '# of states (nstates/nroots)')}
                <input type="number" min={1} max={50} value={nstates} onChange={(e) => { setNstates(Math.max(1, Number(e.target.value) || 10)); setCustomText(null); }} />
              </label>
              <label>
                {bi(lang, 'Estado objetivo (root)', 'Target state (root)')}
                <input type="number" min={1} max={nstates} value={root} onChange={(e) => { setRoot(Math.max(1, Number(e.target.value) || 1)); setCustomText(null); }} />
              </label>
              <label>
                {bi(lang, 'Espín', 'Spin')}
                <select value={spinStates} onChange={(e) => { setSpinStates(e.target.value as SpinStates); setCustomText(null); }}>
                  <option value="singlets">{bi(lang, 'Singletes (Sₙ)', 'Singlets (Sₙ)')}</option>
                  <option value="triplets">{bi(lang, 'Tripletes (Tₙ)', 'Triplets (Tₙ)')}</option>
                  <option value="50-50">{bi(lang, 'Singletes + Tripletes (50-50)', 'Singlets + Triplets (50-50)')}</option>
                </select>
              </label>
              <label className="cc-check">
                <input type="checkbox" checked={useTda} onChange={(e) => { setUseTda(e.target.checked); setCustomText(null); }} />
                {bi(lang, 'Aproximación TDA', 'TDA approximation')}
              </label>
              <label className="cc-check">
                <input type="checkbox" checked={wantNto} onChange={(e) => { setWantNto(e.target.checked); setCustomText(null); }} />
                {bi(lang, 'Calcular NTOs (orbitales de transición)', 'Compute NTOs (transition orbitals)')}
              </label>
              {engine === 'orca' && (
                <label className="cc-check">
                  <input type="checkbox" checked={wantSoc} onChange={(e) => { setWantSoc(e.target.checked); setCustomText(null); }} />
                  {bi(lang, 'Acoplamiento espín-órbita (DOSOC / ISC)', 'Spin-orbit coupling (DOSOC / ISC)')}
                </label>
              )}
            </div>
          </div>
        )}

        <textarea
          className="cc-preview"
          rows={11}
          value={textValue}
          onChange={(e) => setCustomText(e.target.value)}
          spellCheck={false}
        />

        <div className="dialog-actions">
          {customText !== null && (
            <button className="outline-btn" onClick={() => setCustomText(null)}>{bi(lang, 'Regenerar', 'Regenerate')}</button>
          )}
          <button className="outline-btn" onClick={() => onCopy(textValue)}>{bi(lang, 'Copiar input', 'Copy input')}</button>
          <button className="primary-btn" onClick={() => onDownload(`${safeTitle}_${jobType}.${ext}`, textValue)}>
            {bi(lang, `Descargar .${ext}`, `Download .${ext}`)}
          </button>
        </div>
      </div>
    </div>
  );
}
