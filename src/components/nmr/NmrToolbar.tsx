import type { RefObject } from 'react';
import type { Nmr2dKind } from '../../chemistry/nmr2d';
import {
  NMR_SOLVENT_LIST,
  NMR_SOLVENTS,
  type NmrEngine,
  type NmrNucleus,
  type NmrPhMode,
  type NmrPrediction,
  type NmrSolvent,
} from '../../chemistry/nmrPredictor';
import type { C13DeptMode } from '../../chemistry/nmrSimulator';
import { LAB_IMPURITIES, type LabImpurityId } from '../../chemistry/nmrSolventImpurities';
import type { ShiftComparisonMetrics } from '../../chemistry/nmrMetrics';
import {
  ENABLE_HETERONUCLEI_UI,
  FREQ_OPTIONS,
  bi,
  type NmrModalLang,
} from './nmrModalUtils';

interface NmrToolbarProps {
  lang: NmrModalLang;
  view2dMode: '1d' | Nmr2dKind;
  nucleus: NmrNucleus;
  frequency: number;
  solvent: NmrSolvent;
  solventLabel: string;
  phMode: NmrPhMode;
  lineWidthHz: number;
  showIntegrals: boolean;
  showExchangeable: boolean;
  firstOrderOnly: boolean;
  c13DeptMode: C13DeptMode;
  showC13Noe: boolean;
  enable3dKarplus: boolean;
  effectiveEngine: NmrEngine;
  offlineMode: boolean;
  isLocalOnlyNucleus: boolean;
  prediction: NmrPrediction | null;
  mixtureMode: boolean;
  componentsCount: number;
  advancedOpen: boolean;
  showSolventMultiplet: boolean;
  selectedImpurities: LabImpurityId[];
  impurityMenuOpen: boolean;
  impurityWrapRef: RefObject<HTMLDivElement>;
  giaoFileRef: RefObject<HTMLInputElement>;
  hasGiaoData: boolean;
  rulerMode: boolean;
  hasRulerSpan: boolean;
  expWrapRef: RefObject<HTMLDivElement>;
  expCompareOpen: boolean;
  expInput: string;
  expMetrics: ShiftComparisonMetrics | null;
  signalsCount: number;
  copiedKey: string | null;
  onSelect1dNucleus: (n: NmrNucleus) => void;
  onToggle2dMode: () => void;
  onChangeFrequency: (f: number) => void;
  onChangeSolvent: (sv: NmrSolvent) => void;
  onChangePhMode: (ph: NmrPhMode) => void;
  onChangeLineWidth: (lw: number) => void;
  onToggleIntegrals: (v: boolean) => void;
  onToggleExchangeable: (v: boolean) => void;
  onToggleFirstOrder: (v: boolean) => void;
  onChangeDeptMode: (m: C13DeptMode) => void;
  onToggleC13Noe: (v: boolean) => void;
  onToggle3dKarplus: (v: boolean) => void;
  onChangeEngine: (e: NmrEngine) => void;
  onToggleAdvanced: () => void;
  onToggleImpurityMenu: () => void;
  onClearImpurities: () => void;
  onToggleSolventMultiplet: (v: boolean) => void;
  onToggleImpurity: (id: LabImpurityId) => void;
  onGiaoFile: (file: File | null) => void;
  onToggleRuler: () => void;
  onToggleExpCompare: () => void;
  onChangeExpInput: (v: string) => void;
  onToggleMixture: () => void;
  onCopyAcs: () => void;
  onOpenExport: () => void;
}

export function NmrToolbar({
  lang,
  view2dMode,
  nucleus,
  frequency,
  solvent,
  solventLabel,
  phMode,
  lineWidthHz,
  showIntegrals,
  showExchangeable,
  firstOrderOnly,
  c13DeptMode,
  showC13Noe,
  enable3dKarplus,
  effectiveEngine,
  offlineMode,
  isLocalOnlyNucleus,
  prediction,
  mixtureMode,
  componentsCount,
  advancedOpen,
  showSolventMultiplet,
  selectedImpurities,
  impurityMenuOpen,
  impurityWrapRef,
  giaoFileRef,
  hasGiaoData,
  rulerMode,
  hasRulerSpan,
  expWrapRef,
  expCompareOpen,
  expInput,
  expMetrics,
  signalsCount,
  copiedKey,
  onSelect1dNucleus,
  onToggle2dMode,
  onChangeFrequency,
  onChangeSolvent,
  onChangePhMode,
  onChangeLineWidth,
  onToggleIntegrals,
  onToggleExchangeable,
  onToggleFirstOrder,
  onChangeDeptMode,
  onToggleC13Noe,
  onToggle3dKarplus,
  onChangeEngine,
  onToggleAdvanced,
  onToggleImpurityMenu,
  onClearImpurities,
  onToggleSolventMultiplet,
  onToggleImpurity,
  onGiaoFile,
  onToggleRuler,
  onToggleExpCompare,
  onChangeExpInput,
  onToggleMixture,
  onCopyAcs,
  onOpenExport,
}: NmrToolbarProps) {
  const advCount =
    ((nucleus === '1H' || nucleus === '13C') && (showSolventMultiplet || selectedImpurities.length > 0) ? 1 : 0) +
    (hasGiaoData ? 1 : 0) +
    (rulerMode || hasRulerSpan ? 1 : 0) +
    (expMetrics ? 1 : 0) +
    (mixtureMode && componentsCount >= 2 && effectiveEngine === 'offline' ? 1 : 0);

  return (
    <div className="nmr-toolbar">
      <div className={`nmr-toolbar-row${effectiveEngine === 'offline' ? ' nmr-row-spread' : ''}`}>
        <div className="nmr-seg">
          <button type="button" className={view2dMode === '1d' && nucleus === '1H' ? 'active' : ''} onClick={() => onSelect1dNucleus('1H')}>¹H</button>
          <button type="button" className={view2dMode === '1d' && nucleus === '13C' ? 'active' : ''} onClick={() => onSelect1dNucleus('13C')}>¹³C</button>
          {ENABLE_HETERONUCLEI_UI && (
            <>
              <button
                type="button"
                className={view2dMode === '1d' && nucleus === '19F' ? 'active' : ''}
                title={bi(lang, 'Espectro ¹⁹F RMN (ref. CFCl₃ = 0 ppm)', '¹⁹F NMR spectrum (ref. CFCl₃ = 0 ppm)')}
                onClick={() => onSelect1dNucleus('19F')}
              >
                ¹⁹F
              </button>
              <button
                type="button"
                className={view2dMode === '1d' && nucleus === '31P' ? 'active' : ''}
                title={bi(lang, 'Espectro ³¹P{¹H} RMN (ref. H₃PO₄ 85% = 0 ppm)', '³¹P{¹H} NMR spectrum (ref. 85% H₃PO₄ = 0 ppm)')}
                onClick={() => onSelect1dNucleus('31P')}
              >
                ³¹P
              </button>
            </>
          )}
          <button
            type="button"
            className={view2dMode !== '1d' ? 'active' : ''}
            title={bi(lang, 'Mapas 2D esquemáticos — COSY, NOESY (espacial), HSQC (¹J) y HMBC (²J/³J)', 'Schematic 2D maps — COSY, NOESY (through-space), HSQC (¹J), and HMBC (²J/³J)')}
            onClick={onToggle2dMode}
          >
            2D
          </button>
        </div>

        <label className="nmr-ctrl">
          <span>{bi(lang, 'Frecuencia', 'Frequency')}</span>
          <select value={frequency} onChange={(e) => onChangeFrequency(Number(e.target.value))}>
            {FREQ_OPTIONS[nucleus].map((f) => (
              <option key={f} value={f}>{f} MHz</option>
            ))}
          </select>
        </label>

        <label
          className="nmr-ctrl"
          title={bi(lang, 'Pico residual del disolvente y cabecera ACS (los desplazamientos se ajustan en el predictor local)', 'Residual solvent peak and ACS header (chemical shift offsets apply in local predictor)')}
        >
          <span>{bi(lang, 'Disolvente', 'Solvent')}</span>
          <select value={solvent} onChange={(e) => onChangeSolvent(e.target.value as NmrSolvent)}>
            {NMR_SOLVENT_LIST.map((sv) => (
              <option key={sv} value={sv}>
                {sv === 'acetone-d6' ? bi(lang, 'Acetona-d₆', 'Acetone-d₆') : NMR_SOLVENTS[sv].label}
              </option>
            ))}
          </select>
        </label>

        {solvent === 'D2O' && effectiveEngine === 'offline' && (
          <label
            className="nmr-ctrl nmr-ph-select"
            title={bi(lang, 'Estado de protonación en D₂O: DCl/TFA protona aminas/piridinas (+δ), NaOD desprotona ácidos y fenoles (−δ)', 'Protonation state in D₂O: DCl/TFA protonates amines/pyridines (+δ), NaOD deprotonates acids & phenols (−δ)')}
          >
            <span>pH (D₂O)</span>
            <select value={phMode} onChange={(e) => onChangePhMode(e.target.value as NmrPhMode)}>
              <option value="neutral">{bi(lang, 'Neutro', 'Neutral')}</option>
              <option value="acidic">{bi(lang, 'Ácido (DCl)', 'Acidic (DCl)')}</option>
              <option value="basic">{bi(lang, 'Básico (NaOD)', 'Basic (NaOD)')}</option>
            </select>
          </label>
        )}

        <label className="nmr-ctrl nmr-lw">
          <span>{bi(lang, 'Ancho', 'Line width')}: <b>{lineWidthHz.toFixed(1)} Hz</b></span>
          <input type="range" min={0.3} max={3.0} step={0.1} value={lineWidthHz} onChange={(e) => onChangeLineWidth(Number(e.target.value))} />
        </label>

        {nucleus === '1H' && (
          <>
            <label className="nmr-check">
              <input type="checkbox" checked={showIntegrals} onChange={(e) => onToggleIntegrals(e.target.checked)} />
              <span>{bi(lang, 'Integrales', 'Integrals')}</span>
            </label>
            {(effectiveEngine === 'offline' || prediction?.source === 'offline') && (
              <>
                <label className="nmr-check" title={bi(lang, 'Incluir protones lábiles intercambiables (OH, NH, SH) en el modo local', 'Include labile exchangeable protons (OH, NH, SH) in local mode')}>
                  <input type="checkbox" checked={showExchangeable} onChange={(e) => onToggleExchangeable(e.target.checked)} />
                  <span>OH/NH</span>
                </label>
                <label
                  className="nmr-check"
                  title={bi(
                    lang,
                    'Aproximación de primer orden (regla n+1): trata los protones CH₂ diastereotópicos como equivalentes (sin desdoblamiento geminal ²J), unifica constantes ³J casi iguales y desactiva el efecto roofing AB. Útil para comparar con predicciones simplificadas como nmrdb.org; desactivada muestra el desdoblamiento AB/ABX real.',
                    'First-order approximation (n+1 rule): treats diastereotopic CH₂ protons as equivalent (no geminal ²J splitting), merges near-equal ³J couplings, and disables AB roofing. Useful to compare with simplified predictions like nmrdb.org; disabled shows realistic AB/ABX splitting.',
                  )}
                >
                  <input type="checkbox" checked={firstOrderOnly} onChange={(e) => onToggleFirstOrder(e.target.checked)} />
                  <span>{bi(lang, '1.ᵉʳ orden', '1st order')}</span>
                </label>
              </>
            )}
          </>
        )}

        {nucleus === '13C' && (
          <>
            <div className="nmr-seg" title={bi(lang, 'DEPT-135: CH y CH₃ arriba (+), CH₂ abajo (−), cuaternarios ocultos. DEPT-90: solo CH.', 'DEPT-135: CH and CH₃ up (+), CH₂ down (−), quaternary suppressed. DEPT-90: CH only.')}>
              <button type="button" className={c13DeptMode === 'off' ? 'active' : ''} onClick={() => onChangeDeptMode('off')}>¹³C&#123;¹H&#125;</button>
              <button type="button" className={c13DeptMode === 'dept135' ? 'active' : ''} onClick={() => onChangeDeptMode('dept135')}>DEPT-135</button>
              <button type="button" className={c13DeptMode === 'dept90' ? 'active' : ''} onClick={() => onChangeDeptMode('dept90')}>DEPT-90</button>
            </div>
            {c13DeptMode === 'off' && (
              <label className="nmr-check" title={bi(lang, 'Atenuar carbonos cuaternarios y carbonilos por relajación T₁ / NOE (no cambia Σ C)', 'Attenuate quaternary and carbonyl carbons for T₁ / NOE relaxation (does not affect Σ C)')}>
                <input type="checkbox" checked={showC13Noe} onChange={(e) => onToggleC13Noe(e.target.checked)} />
                <span>NOE/T₁</span>
              </label>
            )}
          </>
        )}

        {effectiveEngine === 'offline' && !mixtureMode && (nucleus === '1H' || nucleus === '13C' || view2dMode !== '1d') && (
          <label
            className="nmr-check"
            title={bi(lang, 'Geometría 3D MMFF94: ecuación de Karplus (Haasnoot–Altona) para ³J en anillos, axial vs ecuatorial en ciclos de 6, apantallamiento γ-gauche en ¹³C y NOESY 3D (r⁻⁶)', '3D MMFF94 geometry: Haasnoot–Altona Karplus ³J in rings, axial vs equatorial in 6-rings, ¹³C γ-gauche shielding, and 3D r⁻⁶ NOESY')}
          >
            <input type="checkbox" checked={enable3dKarplus} onChange={(e) => onToggle3dKarplus(e.target.checked)} />
            <span>3D Karplus</span>
          </label>
        )}
      </div>

      <div className="nmr-toolbar-row">
        <div className="nmr-toolbar-left-tools">
          <div
            className="nmr-seg nmr-engine"
            title={
              offlineMode
                ? bi(lang, 'Bloqueado en local porque el modo avión está activo', 'Locked to local while airplane mode is active')
                : isLocalOnlyNucleus
                  ? bi(lang, '¹⁹F y ³¹P se calculan siempre con el motor local', '¹⁹F and ³¹P always run on the local engine')
                  : undefined
            }
          >
            <button type="button" className={effectiveEngine === 'online' ? 'active' : ''} disabled={offlineMode || isLocalOnlyNucleus} onClick={() => onChangeEngine('online')}>Online (nmrdb)</button>
            <button type="button" className={effectiveEngine === 'offline' ? 'active' : ''} onClick={() => onChangeEngine('offline')}>{bi(lang, 'Offline (local)', 'Offline (local)')}</button>
          </div>

          {view2dMode === '1d' && (
            <div className={`nmr-adv-wrap ${advancedOpen ? 'open' : ''}`}>
              <button
                type="button"
                className={`outline-btn nmr-compact-btn nmr-adv-toggle ${advancedOpen || advCount > 0 ? 'active' : ''}`}
                aria-expanded={advancedOpen}
                title={bi(lang, 'Mostrar u ocultar herramientas avanzadas (impurezas, GIAO DFT, regla ΔHz, comparar experimental, mezcla)', 'Show or hide advanced tools (impurities, GIAO DFT, ΔHz ruler, compare exp., mixture)')}
                onClick={onToggleAdvanced}
              >
                <span>{bi(lang, 'Avanzado', 'Advanced')}{!advancedOpen && advCount > 0 ? ` (${advCount})` : ''}</span>
                <svg className="nmr-adv-chevron" width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                  <path d="M4.5 2.5L8 6L4.5 9.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              {advancedOpen && (
                <div className="nmr-adv-slider">
                  {(nucleus === '1H' || nucleus === '13C') && (
                    <div className="nmr-pop-wrap" ref={impurityWrapRef}>
                      <button
                        type="button"
                        className={`outline-btn nmr-compact-btn ${(showSolventMultiplet || selectedImpurities.length > 0) ? 'active' : ''}`}
                        title={bi(lang, 'Superponer pico residual real del disolvente e impurezas de laboratorio (Gottlieb 1997)', 'Overlay real deuterated solvent multiplet and Gottlieb lab impurities')}
                        onClick={onToggleImpurityMenu}
                      >
                        {bi(lang, 'Impurezas', 'Impurities')}
                        {(showSolventMultiplet || selectedImpurities.length > 0) ? ` (${(showSolventMultiplet ? 1 : 0) + selectedImpurities.length})` : ''}
                      </button>
                      {impurityMenuOpen && (
                        <div className="nmr-impurity-popover">
                          <div className="nmr-imp-head">
                            <span>{bi(lang, 'Disolvente e impurezas (Gottlieb)', 'Solvent & lab impurities')}</span>
                            {(showSolventMultiplet || selectedImpurities.length > 0) && (
                              <button type="button" className="nmr-link-btn" onClick={onClearImpurities}>{bi(lang, 'Limpiar', 'Clear')}</button>
                            )}
                          </div>
                          <label className="nmr-imp-item strong">
                            <input type="checkbox" checked={showSolventMultiplet} onChange={(e) => onToggleSolventMultiplet(e.target.checked)} />
                            <span>{bi(lang, `Pico residual ${solventLabel} (multiplete real)`, `Real ${solventLabel} residual multiplet`)}</span>
                          </label>
                          <div className="nmr-imp-grid">
                            {LAB_IMPURITIES.map((imp) => (
                              <label key={imp.id} className="nmr-imp-item">
                                <input type="checkbox" checked={selectedImpurities.includes(imp.id)} onChange={() => onToggleImpurity(imp.id)} />
                                <span>{bi(lang, imp.nameEs, imp.nameEn)}</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  <input
                    ref={giaoFileRef}
                    type="file"
                    accept=".log,.out,.txt"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      onGiaoFile(e.target.files?.[0] ?? null);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    className={`outline-btn nmr-compact-btn ${hasGiaoData ? 'active' : ''}`}
                    title={bi(lang, 'Importar tensores de apantallamiento GIAO DFT desde Gaussian (.log/.out) u ORCA (.out)', 'Import DFT GIAO shielding tensors from Gaussian (.log/.out) or ORCA (.out)')}
                    onClick={() => giaoFileRef.current?.click()}
                  >
                    GIAO DFT
                  </button>
                  <button
                    type="button"
                    className={`outline-btn nmr-compact-btn ${rulerMode || hasRulerSpan ? 'active' : ''}`}
                    title={bi(lang, 'Regla interactiva de acoplamiento J en Hz (también funciona con Shift+arrastrar)', 'Interactive J-coupling caliper in Hz (also works via Shift+drag)')}
                    onClick={onToggleRuler}
                  >
                    ΔHz
                  </button>
                  <div className="nmr-pop-wrap" ref={expWrapRef}>
                    <button
                      type="button"
                      className={`outline-btn nmr-compact-btn ${expMetrics ? 'active' : ''}`}
                      title={bi(lang, 'Pegar desplazamientos experimentales para calcular MAE, RMSE, CMAE y R²', 'Paste experimental shifts to compute MAE, RMSE, CMAE, and R²')}
                      onClick={onToggleExpCompare}
                    >
                      {bi(lang, 'Comparar exp.', 'Compare exp.')}
                      {expMetrics ? ` (${expMetrics.mae.toFixed(nucleus === '1H' ? 2 : 1)})` : ''}
                    </button>
                    {expCompareOpen && (
                      <div className="nmr-exp-compare-popover">
                        <div className="nmr-imp-head">
                          <span>{bi(lang, `Validación cuantitativa (${nucleus})`, `Quantitative benchmark (${nucleus})`)}</span>
                          {expInput && (
                            <button type="button" className="nmr-link-btn" onClick={() => onChangeExpInput('')}>{bi(lang, 'Limpiar', 'Clear')}</button>
                          )}
                        </div>
                        <textarea
                          className="nmr-exp-textarea"
                          rows={3}
                          value={expInput}
                          onChange={(e) => onChangeExpInput(e.target.value)}
                          placeholder={bi(lang, 'Pega picos experimentales o texto ACS, ej.: 7.26, 6.91, 3.79 o 7.28 (d, 2H), 3.81 (s, 3H)', 'Paste experimental shifts or ACS text, e.g. 7.26, 6.91, 3.79 or 7.28 (d, 2H), 3.81 (s, 3H)')}
                        />
                        {expMetrics ? (
                          <>
                            <div className="nmr-metrics-strip">
                              <span><b>MAE</b> {expMetrics.mae.toFixed(nucleus === '1H' ? 2 : 1)}</span>
                              <span><b>RMSE</b> {expMetrics.rmse.toFixed(nucleus === '1H' ? 2 : 1)}</span>
                              <span><b>CMAE</b> {expMetrics.cmae.toFixed(nucleus === '1H' ? 2 : 1)}</span>
                              <span><b>R²</b> {expMetrics.rSquared.toFixed(4)}</span>
                              <span><b>Max</b> {expMetrics.maxError.toFixed(nucleus === '1H' ? 2 : 1)}</span>
                            </div>
                            <div className="nmr-metrics-pairs">
                              {expMetrics.pairs.slice(0, 8).map((p, i) => (
                                <div key={i} className="nmr-metric-pair-row">
                                  <span>{p.calc.toFixed(nucleus === '1H' ? 2 : 1)}</span>
                                  <span>vs {p.exp.toFixed(nucleus === '1H' ? 2 : 1)}</span>
                                  <span className={Math.abs(p.diff) <= (nucleus === '1H' ? 0.25 : 2.5) ? 'ok' : 'warn'}>
                                    {p.diff >= 0 ? '+' : ''}{p.diff.toFixed(nucleus === '1H' ? 2 : 1)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </>
                        ) : (
                          <div className="nmr-breakdown-empty">
                            {bi(lang, 'Introduce al menos 1 desplazamiento en ppm para emparejar automáticamente.', 'Enter at least 1 shift in ppm for automatic optimal matching.')}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                  {componentsCount >= 2 && effectiveEngine === 'offline' && (
                    <button
                      type="button"
                      className={`outline-btn nmr-compact-btn ${mixtureMode ? 'active' : ''}`}
                      title={bi(lang, 'Simular crudo de reacción / mezcla con fracciones molares ajustables por componente', 'Simulate reaction crude / mixture with adjustable molar fractions per component')}
                      onClick={onToggleMixture}
                    >
                      {bi(lang, `Mezcla (${componentsCount})`, `Mixture (${componentsCount})`)}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="nmr-actions">
          <button type="button" className="outline-btn" onClick={onCopyAcs} disabled={signalsCount === 0}>
            {copiedKey === 'acs' ? bi(lang, '✓ Copiado', '✓ Copied') : bi(lang, 'Copiar ACS', 'Copy ACS')}
          </button>
          <button
            type="button"
            className="primary-btn"
            onClick={onOpenExport}
            disabled={signalsCount === 0}
            title={bi(lang, 'Abrir vista previa con estilos de publicación (ACS, Nature/RSC, MestReNova…) y personalización', 'Open publication preview with journal presets (ACS, Nature/RSC, MestReNova…) and styling')}
          >
            {bi(lang, 'Exportar figura…', 'Export figure…')}
          </button>
        </div>
      </div>
    </div>
  );
}
