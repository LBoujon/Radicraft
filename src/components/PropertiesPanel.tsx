import type { Note } from '../types';
import type { I18nKey } from '../i18n';
import type { IsomerRelation } from '../chemistry/isomerDetector';
import { Icon } from './Icon';

interface PropertiesPanelProps {
  t: (key: I18nKey) => string;
  L: (es: string, en: string) => string;
  panelOpen: boolean;
  openSections: { rightProps: boolean; rightIds: boolean; rightExport: boolean };
  onTogglePanel: () => void;
  onToggleSection: (key: 'rightProps' | 'rightIds' | 'rightExport') => void;
  isomerRelation: IsomerRelation | null;
  structureWarnings: string[];
  showMolecularAnalysis: boolean;
  moleculeComponentCount: number;
  tabName: string;
  selectionAtomsCount: number;
  activeFormula: string;
  propertyScope: string;
  activeExactMass: number;
  activeMolecularWeight: number;
  msAdducts: { mhPlus: number; mNaPlus: number; mhMinus: number } | null;
  targetArrow: Note | null;
  autoLookupIupac: boolean;
  offlineMode: boolean;
  iupacName: { value: string; inchiKey: string; loading: boolean };
  activeCanonicalSmiles: string;
  elementalAnalysisText: string;
  physChem: { cLogP?: number; tpsa?: number; hbd?: number; hba?: number };
  hasSelection: boolean;
  exportScope: 'all' | 'selection';
  onChangeExportScope: (scope: 'all' | 'selection') => void;
  onInsertAnalysisBox: () => void;
  onCopyFullSummary: () => void;
  onOpenIsotope: () => void;
  onOpenNmr: (nucleus: '1H' | '13C') => void;
  onOpenStoichiometry: (arrow: Note) => void;
  onLookupIupac: (smiles: string) => void;
  onInsertIupacOnCanvas: (value: string) => void;
  onCopyText: (text: string, notice: string) => void;
  onOpenExportPreview: () => void;
  onExportSvg: () => void;
  onExportPdf: () => void;
  onExportPng: () => void;
  onExportCdxml: () => void;
  onExportMol: (sdf?: boolean) => void;
  onExportSmiles: () => void;
  onExportXyz: () => void;
  onCopyPng: () => void;
}

export function PropertiesPanel({
  t,
  L,
  panelOpen,
  openSections,
  onTogglePanel,
  onToggleSection,
  isomerRelation,
  structureWarnings,
  showMolecularAnalysis,
  moleculeComponentCount,
  tabName,
  selectionAtomsCount,
  activeFormula,
  propertyScope,
  activeExactMass,
  activeMolecularWeight,
  msAdducts,
  targetArrow,
  autoLookupIupac,
  offlineMode,
  iupacName,
  activeCanonicalSmiles,
  elementalAnalysisText,
  physChem,
  hasSelection,
  exportScope,
  onChangeExportScope,
  onInsertAnalysisBox,
  onCopyFullSummary,
  onOpenIsotope,
  onOpenNmr,
  onOpenStoichiometry,
  onLookupIupac,
  onInsertIupacOnCanvas,
  onCopyText,
  onOpenExportPreview,
  onExportSvg,
  onExportPdf,
  onExportPng,
  onExportCdxml,
  onExportMol,
  onExportSmiles,
  onExportXyz,
  onCopyPng,
}: PropertiesPanelProps) {
  return (
    <aside className={`rightbar ${panelOpen ? '' : 'panel-collapsed'}`}>
      <div className="panel-heading">
        <div>
          <span className="eyebrow">{t('molecularAnalysis')}</span>
          <h2>{t('properties')}</h2>
        </div>
        <button
          className="dots-btn"
          aria-label={panelOpen ? L('Contraer propiedades', 'Collapse properties') : L('Expandir propiedades', 'Expand properties')}
          title={panelOpen ? L('Contraer panel (E)', 'Collapse panel (E)') : L('Expandir panel (E)', 'Expand panel (E)')}
          onClick={onTogglePanel}
        >
          {panelOpen ? '›' : '‹'}
        </button>
      </div>
      {isomerRelation && (
        <div className="isomer-card" style={{ borderColor: isomerRelation.badgeColor }}>
          <span className="eyebrow">{t('stereoRelation')}</span>
          <strong style={{ color: isomerRelation.badgeColor }}>{isomerRelation.label}</strong>
          <p>{isomerRelation.detail}</p>
        </div>
      )}
      {structureWarnings.length > 0 && (
        <div className="struct-warn-box" title={L('Advertencias no intrusivas de validación química', 'Non-intrusive chemical validation warnings')}>
          <strong>{t('reviewStructure')}</strong>
          <span>{structureWarnings.join(' · ')}</span>
        </div>
      )}
      {showMolecularAnalysis ? (
        <>
          <div className="right-section">
            <button type="button" className="group-toggle" onClick={() => onToggleSection('rightProps')}>
              <span>{L('Resumen y masa', 'Summary & mass')}</span>
              <span className="chev">{openSections.rightProps ? '▾' : '▸'}</span>
            </button>
            {openSections.rightProps && (
              <>
                <div className="molecule-card">
                  <div className="molecule-card-top">
                    <div className="molecule-glyph">
                      <svg viewBox="0 0 40 40" fill="none">
                        <path d="M21.9 20.5 L23.5 20.7 M21.9 17.4 L24.5 17.8 M21.9 14.3 L25.5 14.9 M21.9 11.3 L26.5 12.1" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" opacity=".45" />
                        <path d="M22 25 L30.42 13.51 L34.05 17.4 Z" fill="currentColor" />
                        <path d="M31.03 12.69 L32.05 11.29 L36.38 15.93 L34.91 16.85 Z" fill="currentColor" opacity=".6" />
                        <path d="M32.59 10.55 L33.79 8.91 C36.04 8.24 39.7 12.16 38.87 14.36 L37.15 15.44 Z" fill="#f43f5e" />
                        <path d="M4.5 33 L11 25 L22 25 L28.5 33" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
                        <path d="M8 34.4 L13.1 28.1" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                        <circle cx="9.6" cy="20.4" r="2.0" fill="#f43f5e" />
                      </svg>
                    </div>
                    <div>
                      <strong>{tabName}</strong>
                      <span>{selectionAtomsCount ? t('activeSelection') : t('singleCompound')}</span>
                    </div>
                    <button className="card-menu" title={L('Insertar análisis en el lienzo', 'Insert analysis on canvas')} onClick={onInsertAnalysisBox}>+T</button>
                  </div>
                  <div className="formula">{activeFormula}</div>
                  <div className="formula-caption">{propertyScope.toUpperCase()} · {t('molecularFormula')}</div>
                </div>
                <div className="stats-grid">
                  <div className="stat-card"><span>{t('exactMass')}</span><strong>{activeExactMass.toFixed(4)} <small>Da</small></strong></div>
                  <div className="stat-card"><span>{t('molWeight')}</span><strong>{activeMolecularWeight.toFixed(2)} <small>g/mol</small></strong></div>
                </div>
                <button type="button" className="summary-copy-btn" onClick={onCopyFullSummary}>{L('Copiar ficha completa', 'Copy full summary')}</button>
                {msAdducts && (
                  <div className="identifier" style={{ marginTop: 8 }}>
                    <div className="field-label">{t('msAdducts')}</div>
                    <div className="ms-adducts-row" title={L('Iones frecuentes en espectrometría de masas ESI (m/z)', 'Common ESI mass spectrometry ions (m/z)')}>
                      <span><b>[M+H]⁺</b> {msAdducts.mhPlus.toFixed(4)}</span>
                      <span><b>[M+Na]⁺</b> {msAdducts.mNaPlus.toFixed(4)}</span>
                      <span><b>[M−H]⁻</b> {msAdducts.mhMinus.toFixed(4)}</span>
                    </div>
                    <button type="button" className="summary-copy-btn" style={{ marginTop: 6 }} onClick={onOpenIsotope}>
                      {L('Patrón isotópico MS…', 'MS isotopic pattern…')}
                    </button>
                  </div>
                )}
                <div className="nmr-quick-row">
                  <button type="button" onClick={() => onOpenNmr('1H')} title={L('Abrir simulador RMN en protón (¹H)', 'Open proton (¹H) NMR simulator')}>
                    <Icon name="nmr" size={13} /> <span>{t('nmr1H')}</span>
                  </button>
                  <button type="button" onClick={() => onOpenNmr('13C')} title={L('Abrir simulador RMN en carbono (¹³C)', 'Open carbon (¹³C) NMR simulator')}>
                    <Icon name="nmr" size={13} /> <span>{t('nmr13C')}</span>
                  </button>
                </div>
                {targetArrow && (
                  <button
                    type="button"
                    className="summary-copy-btn"
                    style={{ marginTop: 6, width: '100%' }}
                    onClick={() => onOpenStoichiometry(targetArrow)}
                    title={L('Calcular tabla de estequiometría alrededor de la flecha de reacción', 'Calculate stoichiometry table around the reaction arrow')}
                  >
                    ⚖ {L('Tabla de estequiometría…', 'Stoichiometry table…')}
                  </button>
                )}
              </>
            )}
          </div>
          <div className="right-section">
            <button type="button" className="group-toggle" onClick={() => onToggleSection('rightIds')}>
              <span>{L('Identificadores', 'Identifiers')}</span>
              <span className="chev">{openSections.rightIds ? '▾' : '▸'}</span>
            </button>
            {openSections.rightIds && (
              <>
                <div className="identifier" style={{ marginTop: 0 }}>
                  <div className="field-label">
                    {t('iupacName')}{' '}
                    <span className="iupac-actions">
                      {!autoLookupIupac && !offlineMode && !iupacName.value && !iupacName.loading && activeCanonicalSmiles && (
                        <span className="copy" onClick={() => onLookupIupac(activeCanonicalSmiles.trim())}>{L('Consultar PubChem', 'Lookup PubChem')}</span>
                      )}
                      {iupacName.value && (
                        <span className="copy" onClick={() => onInsertIupacOnCanvas(iupacName.value)}>{t('toCanvas')}</span>
                      )}
                      {iupacName.value && (
                        <span className="copy" onClick={() => onCopyText(iupacName.value, L('Nombre IUPAC copiado', 'IUPAC name copied'))}>{t('copy')}</span>
                      )}
                    </span>
                  </div>
                  <div className={`code-box ${!iupacName.value ? 'muted' : ''}`}>
                    {iupacName.loading
                      ? t('calculatingIupac')
                      : (iupacName.value || (offlineMode ? L('Modo avión activo (sin red)', 'Airplane mode active (offline)') : !autoLookupIupac ? L('Búsqueda automática desactivada (privacidad)', 'Auto-lookup off (privacy)') : t('notAvailable')))}
                  </div>
                </div>
                {iupacName.inchiKey && (
                  <div className="identifier">
                    <div className="field-label">
                      INCHIKEY{' '}
                      <span className="copy" onClick={() => onCopyText(iupacName.inchiKey, L('InChIKey copiado', 'InChIKey copied'))}>{t('copy')}</span>
                    </div>
                    <div className="code-box">{iupacName.inchiKey}</div>
                  </div>
                )}
                <div className="identifier">
                  <div className="field-label">
                    {t('canonicalSmiles')}{' '}
                    <span className="copy" onClick={() => { if (activeCanonicalSmiles) onCopyText(activeCanonicalSmiles, L('SMILES copiado', 'SMILES copied')); }}>{t('copy')}</span>
                  </div>
                  <div className="code-box">{activeCanonicalSmiles || t('notAvailable')}</div>
                </div>
                <div className="identifier">
                  <div className="field-label">
                    {t('elementalAnalysis')}{' '}
                    <span className="copy" onClick={onInsertAnalysisBox}>{t('insertOnCanvas')}</span>
                  </div>
                  <div className="code-box">{elementalAnalysisText}</div>
                </div>
                {(physChem.cLogP !== undefined || physChem.tpsa !== undefined) && (
                  <div className="physchem-grid">
                    <div className="physchem-pill"><span>cLogP</span><strong>{physChem.cLogP?.toFixed(2) ?? '—'}</strong></div>
                    <div className="physchem-pill"><span>TPSA (Å²)</span><strong>{physChem.tpsa?.toFixed(1) ?? '—'}</strong></div>
                    <div className="physchem-pill"><span>HBD / HBA</span><strong>{physChem.hbd ?? 0} / {physChem.hba ?? 0}</strong></div>
                  </div>
                )}
              </>
            )}
          </div>
        </>
      ) : (
        <div className="right-section">
          <button type="button" className="group-toggle" onClick={() => onToggleSection('rightProps')}>
            <span>{L('Resumen y masa', 'Summary & mass')}</span>
            <span className="chev">{openSections.rightProps ? '▾' : '▸'}</span>
          </button>
          {openSections.rightProps && (
            <div className="analysis-empty">
              <strong>{moleculeComponentCount > 1 ? `${moleculeComponentCount} ${t('molsOnCanvas')}` : t('noActiveMol')}</strong>
              <p>{moleculeComponentCount > 1 ? t('selectToAnalyze') : t('drawToAnalyze')}</p>
            </div>
          )}
        </div>
      )}
      <div className="right-section right-section-export">
        <button type="button" className="group-toggle" onClick={() => onToggleSection('rightExport')}>
          <span>{t('quickExport')}</span>
          <span className="chev">{openSections.rightExport ? '▾' : '▸'}</span>
        </button>
        {openSections.rightExport && (
          <>
            {hasSelection && (
              <div className="export-scope-row">
                <button type="button" className={exportScope === 'all' ? 'active' : ''} onClick={() => onChangeExportScope('all')}>{L('Todo el lienzo', 'Full canvas')}</button>
                <button type="button" className={exportScope === 'selection' ? 'active' : ''} onClick={() => onChangeExportScope('selection')}>{L('Solo selección', 'Selection only')}</button>
              </div>
            )}
            <button type="button" className="summary-copy-btn" style={{ marginBottom: 7 }} onClick={onOpenExportPreview}>
              {L('Vista previa de exportación…', 'Export preview…')}
            </button>
            <div className="export-grid">
              <button onClick={onExportSvg}>SVG</button>
              <button onClick={onExportPdf}>PDF</button>
              <button onClick={onExportPng}>PNG</button>
              <button onClick={onExportCdxml}>CDXML</button>
              <button onClick={() => onExportMol()}>MOL</button>
              <button onClick={() => onExportMol(true)}>SDF</button>
              <button onClick={onExportSmiles}>SMILES</button>
              <button onClick={onExportXyz} title={L('Abrir visor 3D interactivo y exportar .xyz / Z-Matrix', 'Open interactive 3D viewer and export .xyz / Z-Matrix')}>3D / XYZ / Z-Mat</button>
              <button onClick={onCopyPng} title={L('Copiar PNG transparente al portapapeles (Ctrl+Shift+C)', 'Copy transparent PNG to clipboard (Ctrl+Shift+C)')}>{t('copyPng')}</button>
            </div>
          </>
        )}
      </div>
      <div className="engine-note"><span className="engine-dot" /> {t('engineFoot')}</div>
    </aside>
  );
}
