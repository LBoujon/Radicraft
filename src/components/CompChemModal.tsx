import { useEffect, useMemo, useState } from 'react';
import type { Atom3D } from '../types';
import { calcDefaultMultiplicity } from '../chemistry/properties';
import {
  BASIS_SETS,
  type Engine,
  type FragmentChargeMult,
  type IrcDirection,
  type JobType,
  METAL_BASIS_SETS,
  METHOD_GROUPS,
  type MetalBasis,
  NO_DISP_METHODS,
  ORCA_ONLY_METHODS,
  SOLVENTS,
  type SolventModel,
  type SpinStates,
  buildCompChemInput,
  buildDefaultFragmentStates,
  detect3DFragments,
  isMethodSupportedByEngine,
} from '../chemistry/compChemBuilder';
import { buildZMatrix } from '../chemistry/zmatrix';
import { type AppLang, bi } from '../i18n';

type PreviewTab = 'gaussian' | 'orca' | 'xyz' | 'zmatrix';

type Props = {
  lang?: AppLang;
  atoms: Atom3D[];
  defaultCharge: number;
  title: string;
  onClose: () => void;
  onDownload: (filename: string, content: string) => void;
  onCopy: (content: string) => void;
};

const CC_PREFS_KEY = 'radicraft-compchem-prefs-v1';

function loadCompChemPrefs() {
  try {
    const raw = localStorage.getItem(CC_PREFS_KEY);
    if (raw) return JSON.parse(raw) as Partial<{ engine: Engine; functional: string; basis: string; nprocs: number; memGb: number }>;
  } catch { /* ignore */ }
  return {};
}

export function CompChemModal({ lang = 'es', atoms, defaultCharge, title, onClose, onDownload, onCopy }: Props) {
  const savedPrefs = useMemo(loadCompChemPrefs, []);
  const [activeTab, setActiveTab] = useState<PreviewTab>(savedPrefs.engine ?? 'gaussian');
  const engine: Engine = activeTab === 'orca' ? 'orca' : 'gaussian';
  const [jobType, setJobType] = useState<JobType>('tddft');
  const [functional, setFunctional] = useState(savedPrefs.functional ?? 'CAM-B3LYP');
  const [engineNotice, setEngineNotice] = useState<string | null>(null);
  const [basis, setBasis] = useState(savedPrefs.basis ?? 'def2-TZVP');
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
  const [nprocs, setNprocs] = useState(savedPrefs.nprocs ?? 8);
  const [memGb, setMemGb] = useState(savedPrefs.memGb ?? 16);
  const [ircDirection, setIrcDirection] = useState<IrcDirection>('both');
  const [ircMaxPoints, setIrcMaxPoints] = useState(30);
  const [ircStepSize, setIrcStepSize] = useState(10);
  const [useMixedBasis, setUseMixedBasis] = useState(false);
  const [metalBasis, setMetalBasis] = useState<MetalBasis>('SDD');
  const [extraKeywords, setExtraKeywords] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [customText, setCustomText] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(CC_PREFS_KEY, JSON.stringify({ engine, functional, basis, nprocs, memGb }));
    } catch { /* ignore */ }
  }, [engine, functional, basis, nprocs, memGb]);

  useEffect(() => {
    setCharge(defaultCharge);
    setMult(calcDefaultMultiplicity(atoms, defaultCharge));
  }, [atoms, defaultCharge]);

  const safeTitle = (title || 'molecula').replace(/[^a-zA-Z0-9_-]/g, '_');
  const isTd = jobType === 'tddft' || jobType === 'opt_s1';
  const fragIds = useMemo(() => detect3DFragments(atoms), [atoms]);
  const detectedFragCount = useMemo(() => Math.max(1, ...fragIds), [fragIds]);
  const nFrags = Math.max(2, detectedFragCount);
  const fragAtomCounts = useMemo(() => {
    const assignFrag = (idx: number) => (detectedFragCount >= 2 ? fragIds[idx] : (idx < Math.ceil(atoms.length / 2) ? 1 : 2));
    return Array.from({ length: nFrags }, (_, fIdx) => atoms.filter((_, idx) => assignFrag(idx) === fIdx + 1).length);
  }, [atoms, fragIds, detectedFragCount, nFrags]);

  const [fragmentStates, setFragmentStates] = useState<FragmentChargeMult[]>(() =>
    buildDefaultFragmentStates(atoms, fragIds),
  );

  useEffect(() => {
    setFragmentStates(buildDefaultFragmentStates(atoms, fragIds));
  }, [atoms, fragIds]);

  const handleTabSwitch = (nextTab: PreviewTab) => {
    setActiveTab(nextTab);
    setCustomText(null);
    if (nextTab === 'gaussian' && ORCA_ONLY_METHODS.has(functional)) {
      const fallback = functional === 'DLPNO-CCSD(T)' ? 'CCSD(T)' : 'MP2';
      setEngineNotice(
        bi(
          lang,
          `${functional} es exclusivo de ORCA (no existe en Gaussian 16). Se ha cambiado automáticamente a ${fallback}.`,
          `${functional} is ORCA-only (not supported in Gaussian 16). Automatically switched to ${fallback}.`,
        ),
      );
      setFunctional(fallback);
    } else {
      setEngineNotice(null);
    }
  };

  const updateFragmentState = (idx: number, patch: Partial<FragmentChargeMult>) => {
    setFragmentStates((prev) => {
      const next = prev.map((f, i) => {
        if (i !== idx) return f;
        const nextCharge = patch.charge !== undefined ? patch.charge : f.charge;
        let nextMult = patch.mult !== undefined ? Math.max(1, patch.mult) : f.mult;
        if (patch.charge !== undefined && patch.mult === undefined) {
          const assignFrag = (aIdx: number) => (detectedFragCount >= 2 ? fragIds[aIdx] : (aIdx < Math.ceil(atoms.length / 2) ? 1 : 2));
          const fAtoms = atoms.filter((_, aIdx) => assignFrag(aIdx) === i + 1);
          nextMult = calcDefaultMultiplicity(fAtoms, nextCharge);
        }
        return { charge: nextCharge, mult: nextMult };
      });
      // Keep total complex charge consistent with sum of fragment charges when editing fragment charges
      if (patch.charge !== undefined) {
        const totalQ = next.reduce((s, f) => s + f.charge, 0);
        setCharge(totalQ);
        setMult(calcDefaultMultiplicity(atoms, totalQ));
      }
      return next;
    });
    setCustomText(null);
  };

  const built = useMemo(() => buildCompChemInput({
    engine, jobType, functional, basis, dispersion, counterpoise,
    solventModel, solventIdx, nstates, root, spinStates, useTda, wantNto, wantSoc,
    charge, mult, nprocs, memGb, title, atoms, fragmentStates,
    ircDirection, ircMaxPoints, ircStepSize, useMixedBasis, metalBasis, extraKeywords,
  }), [
    engine, jobType, functional, basis, dispersion, counterpoise,
    solventModel, solventIdx, nstates, root, spinStates, useTda, wantNto, wantSoc,
    charge, mult, nprocs, memGb, title, atoms, fragmentStates,
    ircDirection, ircMaxPoints, ircStepSize, useMixedBasis, metalBasis, extraKeywords,
  ]);

  const generatedText = useMemo(() => {
    if (activeTab === 'xyz') {
      const rows = atoms.map((a) => `${a.element.padEnd(2, ' ')}  ${a.x.toFixed(6).padStart(11)}  ${a.y.toFixed(6).padStart(11)}  ${a.z.toFixed(6).padStart(11)}`);
      return `${atoms.length}\n${title || 'Radicraft'}\n${rows.join('\n')}\n`;
    }
    if (activeTab === 'zmatrix') return buildZMatrix(atoms);
    return built.input;
  }, [activeTab, atoms, title, built.input]);

  const isInputTab = activeTab === 'gaussian' || activeTab === 'orca';
  const eCheck = built.electronCheck;
  const textValue = customText ?? generatedText;
  const ext = activeTab === 'gaussian' ? 'com' : activeTab === 'orca' ? 'inp' : activeTab === 'xyz' ? 'xyz' : 'zmat';

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="dialog compchem-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <div>
            <span className="eyebrow">
              {bi(
                lang,
                `QUÍMICA COMPUTACIONAL · ${atoms.length} ÁTOMOS · ${eCheck.totalElectrons} e⁻`,
                `COMPUTATIONAL CHEMISTRY · ${atoms.length} ATOMS · ${eCheck.totalElectrons} e⁻`,
              )}
            </span>
            <h2>{bi(lang, 'Constructor de inputs Gaussian / ORCA', 'Gaussian / ORCA Input Builder')}</h2>
          </div>
          <button onClick={onClose}>×</button>
        </div>

        <div className="cc-tabs" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
          <button className={activeTab === 'gaussian' ? 'active' : ''} onClick={() => handleTabSwitch('gaussian')}>Gaussian 16 (.com)</button>
          <button className={activeTab === 'orca' ? 'active' : ''} onClick={() => handleTabSwitch('orca')}>ORCA 5/6 (.inp)</button>
          <button className={activeTab === 'xyz' ? 'active' : ''} onClick={() => handleTabSwitch('xyz')}>XYZ (.xyz)</button>
          <button className={activeTab === 'zmatrix' ? 'active' : ''} onClick={() => handleTabSwitch('zmatrix')}>Z-Matrix (.zmat)</button>
        </div>

        {isInputTab && engineNotice && (
          <div className="struct-warn-box" style={{ marginBottom: 10 }}>
            <strong>{bi(lang, 'Aviso de compatibilidad de método', 'Method compatibility notice')}</strong>
            <span>{engineNotice}</span>
          </div>
        )}

        {isInputTab && (
        <>
        <div className="cc-grid">
          <label>
            {bi(lang, 'Tipo de cálculo', 'Job type')}
            <select value={jobType} onChange={(e) => { setJobType(e.target.value as JobType); setCustomText(null); }}>
              <option value="opt_freq">{bi(lang, 'Optimización + Frecuencias (S₀)', 'Optimization + Frequencies (S₀)')}</option>
              <option value="opt">{bi(lang, 'Solo Optimización (S₀)', 'Optimization only (S₀)')}</option>
              <option value="opt_ts">{bi(lang, 'Estado de transición (TS‡ + Freq)', 'Transition State (TS‡ + Freq)')}</option>
              <option value="irc">{bi(lang, 'IRC (Coordenada de reacción)', 'IRC (Reaction path)')}</option>
              <option value="sp">{bi(lang, 'Single Point (Energía)', 'Single Point (Energy)')}</option>
              <option value="tddft">{bi(lang, 'TD-DFT (Absorción / Estados excitados)', 'TD-DFT (Absorption / Excited states)')}</option>
              <option value="opt_s1">{bi(lang, 'Optimización estado excitado (S₁ / Emisión)', 'Excited-state Optimization (S₁ / Emission)')}</option>
              <option value="nmr">{bi(lang, 'RMN (GIAO / Desplazamientos)', 'NMR (GIAO / Chemical shifts)')}</option>
              <option value="nbo">{bi(lang, 'Análisis NBO', 'NBO Analysis')}</option>
            </select>
          </label>

          <label>
            {bi(lang, 'Método (DFT / HF / MPn / CC)', 'Method (DFT / HF / MPn / CC)')}
            <select value={functional} onChange={(e) => { setFunctional(e.target.value); setEngineNotice(null); setCustomText(null); }}>
              {METHOD_GROUPS.map((grp) => {
                const supported = grp.methods.filter((m) => isMethodSupportedByEngine(m, engine));
                if (!supported.length) return null;
                return (
                  <optgroup key={grp.labelEn} label={bi(lang, grp.labelEs, grp.labelEn)}>
                    {supported.map((m) => (
                      <option key={m} value={m}>
                        {ORCA_ONLY_METHODS.has(m) ? `${m} (ORCA)` : m}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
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

          {eCheck.hasMetals && (
            <div className="cc-inline-pair">
              <label className="cc-check">
                <input type="checkbox" checked={useMixedBasis} onChange={(e) => { setUseMixedBasis(e.target.checked); setCustomText(null); }} />
                {bi(lang, `Base mixta GenECP (${eCheck.metalElements.join(', ')})`, `Mixed GenECP (${eCheck.metalElements.join(', ')})`)}
              </label>
              {useMixedBasis && (
                <label>
                  {bi(lang, 'Base para metal', 'Metal basis')}
                  <select value={metalBasis} onChange={(e) => { setMetalBasis(e.target.value as MetalBasis); setCustomText(null); }}>
                    {METAL_BASIS_SETS.map((mb) => <option key={mb} value={mb}>{mb}</option>)}
                  </select>
                </label>
              )}
            </div>
          )}

          {jobType === 'irc' && (
            <div className="cc-inline-pair" style={{ gridColumn: '1 / -1', gridTemplateColumns: '1fr 1fr 1fr' }}>
              <label>
                {bi(lang, 'Dirección IRC', 'IRC Direction')}
                <select value={ircDirection} onChange={(e) => { setIrcDirection(e.target.value as IrcDirection); setCustomText(null); }}>
                  <option value="both">{bi(lang, 'Ambas (Forward + Reverse)', 'Both (Forward + Reverse)')}</option>
                  <option value="forward">{bi(lang, 'Solo Forward', 'Forward only')}</option>
                  <option value="reverse">{bi(lang, 'Solo Reverse', 'Reverse only')}</option>
                </select>
              </label>
              <label>
                {bi(lang, 'Puntos máx.', 'Max points')}
                <input type="number" min={5} max={200} value={ircMaxPoints} onChange={(e) => { setIrcMaxPoints(Math.max(5, Number(e.target.value) || 30)); setCustomText(null); }} />
              </label>
              <label>
                StepSize
                <input type="number" min={1} max={50} value={ircStepSize} onChange={(e) => { setIrcStepSize(Math.max(1, Number(e.target.value) || 10)); setCustomText(null); }} />
              </label>
            </div>
          )}

          <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-start' }}>
            <button
              type="button"
              className="outline-btn"
              style={{ height: 26, fontSize: 10, padding: '0 9px' }}
              onClick={() => setShowAdvanced((v) => !v)}
            >
              {showAdvanced ? '▾ ' : '▸ '}
              {bi(lang, 'Opciones avanzadas (keywords extra)', 'Advanced options (extra keywords)')}
            </button>
          </div>

          {showAdvanced && (
            <label style={{ gridColumn: '1 / -1' }}>
              {bi(lang, 'Keywords adicionales (opcional)', 'Extra keywords (optional)')}
              <input
                type="text"
                className="text-input"
                style={{ height: 32, padding: '0 9px' }}
                value={extraKeywords}
                placeholder={engine === 'gaussian' ? 'TightOpt Int=UltraFine MaxDisk=50GB' : 'TightOpt VeryTightSCF DefGrid3'}
                onChange={(e) => { setExtraKeywords(e.target.value); setCustomText(null); }}
              />
            </label>
          )}
        </div>

        {counterpoise && (
          <div className="cc-td-box">
            <div className="cc-td-title">
              {bi(lang, `Carga y multiplicidad por fragmento (Counterpoise BSSE · ${nFrags} fragmentos)`, `Per-fragment charge & multiplicity (Counterpoise BSSE · ${nFrags} fragments)`)}
            </div>
            <div className="cc-grid">
              {fragmentStates.slice(0, nFrags).map((fState, idx) => (
                <div key={idx} className="cc-inline-pair">
                  <label>
                    {bi(lang, `Frag. ${idx + 1} (${fragAtomCounts[idx]} át.) Carga`, `Frag. ${idx + 1} (${fragAtomCounts[idx]} at.) Charge`)}
                    <input
                      type="number"
                      value={fState.charge}
                      onChange={(e) => updateFragmentState(idx, { charge: Number(e.target.value) || 0 })}
                    />
                  </label>
                  <label>
                    {bi(lang, `Mult.`, `Mult.`)}
                    <input
                      type="number"
                      min={1}
                      max={9}
                      value={fState.mult}
                      onChange={(e) => updateFragmentState(idx, { mult: Math.max(1, Number(e.target.value) || 1) })}
                    />
                  </label>
                </div>
              ))}
            </div>
          </div>
        )}

        {isTd && (
          <div className="cc-td-box">
            <div className="cc-td-title">{bi(lang, 'Opciones de Estados Excitados (TD-DFT)', 'Excited State Options (TD-DFT)')}</div>
            <div className="cc-grid">
              <label>
                {bi(lang, 'Nº estados (nstates/nroots)', '# of states (nstates/nroots)')}
                <input type="number" min={1} max={50} value={nstates} onChange={(e) => { const nextN = Math.max(1, Number(e.target.value) || 10); setNstates(nextN); setRoot((r) => Math.min(r, nextN)); setCustomText(null); }} />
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
                  <option value="50-50">{bi(lang, 'Singletes + Tripletes (50-50)', 'Singlets + Tripletes (50-50)')}</option>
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

        {built.warnings.length > 0 && (
          <div className="struct-warn-box" style={{ marginBottom: 10 }}>
            <strong>{bi(lang, 'Avisos de validación del input', 'Input validation warnings')}</strong>
            {built.warnings.map((w, i) => (
              <span key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span>• {w}</span>
                {!eCheck.isParityValid && i === 0 && (
                  <button
                    type="button"
                    className="outline-btn"
                    style={{ height: 22, padding: '0 8px', fontSize: 10, flex: 'none' }}
                    onClick={() => { setMult(eCheck.suggestedMult); setCustomText(null); }}
                  >
                    {bi(lang, `Corregir mult. → ${eCheck.suggestedMult}`, `Fix mult. → ${eCheck.suggestedMult}`)}
                  </button>
                )}
              </span>
            ))}
          </div>
        )}
        </>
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
          <button className="primary-btn" onClick={() => onDownload(`${safeTitle}${isInputTab ? `_${jobType}` : ''}.${ext}`, textValue)}>
            {bi(lang, `Descargar .${ext}`, `Download .${ext}`)}
          </button>
        </div>
      </div>
    </div>
  );
}
