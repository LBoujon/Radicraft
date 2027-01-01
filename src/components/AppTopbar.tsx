import type { DocumentStyle } from '../types';
import type { AppLang, I18nKey } from '../i18n';
import { Icon } from './Icon';

interface AppTopbarProps {
  t: (key: I18nKey) => string;
  L: (es: string, en: string) => string;
  lang: AppLang;
  dark: boolean;
  leftPanelOpen: boolean;
  panelOpen: boolean;
  offlineMode: boolean;
  uiScale: number;
  uiScaleOpen: boolean;
  exportMenuOpen: boolean;
  exportScope: 'all' | 'selection';
  hasSelection: boolean;
  documentStyle: DocumentStyle;
  historyCount: number;
  futureCount: number;
  onToggleLeftPanel: () => void;
  onToggleRightPanel: () => void;
  onNewProject: () => void;
  onOpenFile: (file: File | undefined) => void;
  onOpenQuickImport: () => void;
  onOpenCompChem: () => void;
  onOpenNmr: () => void;
  onToggleExportMenu: () => void;
  onCloseExportMenu: () => void;
  onOpenExportPreview: () => void;
  onChangeExportScope: (scope: 'all' | 'selection') => void;
  onExportSvg: () => void;
  onExportPdf: () => void;
  onExportPng: () => void;
  onExportCdxml: () => void;
  onExportMol: () => void;
  onExportXyz: () => void;
  onCopyPng: () => void;
  onCopySvg: () => void;
  onCopyCdxml: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onSaveProject: () => void;
  onToggleUiScaleMenu: () => void;
  onChangeUiScale: (pct: number) => void;
  onToggleLang: () => void;
  onToggleOffline: () => void;
  onToggleTheme: () => void;
  onToggleCheatsheet: () => void;
  onOpenSettings: () => void;
}

export function AppTopbar({
  t,
  L,
  lang,
  dark,
  leftPanelOpen,
  panelOpen,
  offlineMode,
  uiScale,
  uiScaleOpen,
  exportMenuOpen,
  exportScope,
  hasSelection,
  documentStyle,
  historyCount,
  futureCount,
  onToggleLeftPanel,
  onToggleRightPanel,
  onNewProject,
  onOpenFile,
  onOpenQuickImport,
  onOpenCompChem,
  onOpenNmr,
  onToggleExportMenu,
  onCloseExportMenu,
  onOpenExportPreview,
  onChangeExportScope,
  onExportSvg,
  onExportPdf,
  onExportPng,
  onExportCdxml,
  onExportMol,
  onExportXyz,
  onCopyPng,
  onCopySvg,
  onCopyCdxml,
  onUndo,
  onRedo,
  onSaveProject,
  onToggleUiScaleMenu,
  onChangeUiScale,
  onToggleLang,
  onToggleOffline,
  onToggleTheme,
  onToggleCheatsheet,
  onOpenSettings,
}: AppTopbarProps) {
  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          type="button"
          className={`icon-btn ${leftPanelOpen ? 'active' : ''}`}
          title={leftPanelOpen ? L('Ocultar barra de herramientas (Q / Ctrl+B)', 'Hide toolbar (Q / Ctrl+B)') : L('Mostrar barra de herramientas (Q / Ctrl+B)', 'Show toolbar (Q / Ctrl+B)')}
          onClick={onToggleLeftPanel}
        >
          <Icon name="panelLeft" size={16} />
        </button>
        <div className="brand">
          <div className="brand-mark">
            <svg viewBox="0 0 40 40" fill="none">
              <path d="M21.9 20.5 L23.5 20.7 M21.9 17.4 L24.5 17.8 M21.9 14.3 L25.5 14.9 M21.9 11.3 L26.5 12.1" stroke={dark ? '#94a3b8' : '#64748b'} strokeWidth="1.3" strokeLinecap="round" opacity=".5" />
              <path d="M22 25 L30.42 13.51 L34.05 17.4 Z" fill={dark ? '#818cf8' : '#4f46e5'} />
              <path d="M31.03 12.69 L32.05 11.29 L36.38 15.93 L34.91 16.85 Z" fill={dark ? '#cbd5e1' : '#94a3b8'} opacity=".92" />
              <path d="M32.59 10.55 L33.79 8.91 C36.04 8.24 39.7 12.16 38.87 14.36 L37.15 15.44 Z" fill={dark ? '#fb7185' : '#f43f5e'} />
              <path d="M4.5 33 L11 25 L22 25 L28.5 33" stroke={dark ? '#e2e8f0' : '#1e293b'} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M8 34.4 L13.1 28.1" stroke={dark ? '#e2e8f0' : '#1e293b'} strokeWidth="2" strokeLinecap="round" />
              <circle cx="9.6" cy="20.4" r="2.0" fill={dark ? '#fb7185' : '#f43f5e'} />
            </svg>
          </div>
          <strong>Radicraft</strong>
        </div>
      </div>

      <div className="topbar-center">
        <button type="button" className="tb-btn" onClick={onNewProject} title={t('newDoc')}>
          <Icon name="filePlus" size={14} />
          <span className="tb-label">{t('newDoc')}</span>
        </button>
        <label className="tb-btn file-command" title={L('Abrir archivo químico o proyecto', 'Open chemistry file or project')}>
          <Icon name="folder" size={14} />
          <span className="tb-label">{t('open')}</span>
          <input
            type="file"
            accept=".json,.mol,.sdf,.cdxml,.xyz,.cif,.pdb,.com,.gjf,.inp,.png,.svg"
            onChange={(e) => onOpenFile(e.target.files?.[0])}
          />
        </label>
        <button type="button" className="tb-btn" onClick={onOpenQuickImport} title={L('Buscar por nombre, CAS, SMILES, InChI o archivo (Ctrl+K)', 'Search by name, CAS, SMILES, InChI, or file (Ctrl+K)')}>
          <Icon name="globe" size={14} />
          <span className="tb-label">{t('importBtn')}</span>
        </button>
        <button type="button" className="tb-btn" onClick={onOpenCompChem} title={L('Generar input para Gaussian 16 u ORCA 5/6', 'Generate input for Gaussian 16 or ORCA 5/6')}>
          <Icon name="terminal" size={14} />
          <span className="tb-label">Gaussian / ORCA</span>
        </button>
        <button type="button" className="tb-btn" onClick={onOpenNmr} title={L('Simular espectro RMN (¹H y ¹³C)', 'Simulate NMR spectrum (¹H & ¹³C)')}>
          <Icon name="nmr" size={14} />
          <span className="tb-label">{t('nmrBtn')}</span>
        </button>
        <div className="export-wrap">
          <button type="button" className="primary-btn" onClick={onToggleExportMenu}>
            <Icon name="download" size={14} />
            <span className="tb-export-label">{t('exportBtn')}</span>
            <span>⌄</span>
          </button>
          {exportMenuOpen && (
            <div className="export-menu">
              <button type="button" onClick={() => { onOpenExportPreview(); onCloseExportMenu(); }}><strong>{L('Vista previa…', 'Preview…')}</strong></button>
              <div className="menu-divider" />
              {hasSelection && (
                <div className="export-scope-row" style={{ margin: '2px 4px 6px' }}>
                  <button type="button" className={exportScope === 'all' ? 'active' : ''} onClick={() => onChangeExportScope('all')}>{L('Lienzo', 'Canvas')}</button>
                  <button type="button" className={exportScope === 'selection' ? 'active' : ''} onClick={() => onChangeExportScope('selection')}>{L('Selección', 'Selection')}</button>
                </div>
              )}
              <button onClick={() => { onExportSvg(); onCloseExportMenu(); }}>{L('SVG (vectorial)', 'SVG (vector)')}</button>
              <button onClick={() => { onExportPdf(); onCloseExportMenu(); }}>{L('PDF (vectorial)', 'PDF (vector)')}</button>
              <button onClick={() => { onExportPng(); onCloseExportMenu(); }}>PNG ({documentStyle.pngResolution} DPI)</button>
              <button onClick={() => { onExportCdxml(); onCloseExportMenu(); }}>CDXML (ChemDraw)</button>
              <button onClick={() => { onExportMol(); onCloseExportMenu(); }}>MOL / SDF</button>
              <button onClick={() => { onExportXyz(); onCloseExportMenu(); }}>{L('Vista 3D / XYZ / Z-Matrix', '3D View / XYZ / Z-Matrix')}</button>
              <div className="menu-divider" />
              <button onClick={() => { onCopyPng(); onCloseExportMenu(); }}>{L('Copiar PNG (Word / PPT · Ctrl+⇧+C)', 'Copy PNG (Word / PPT · Ctrl+⇧+C)')}</button>
              <button onClick={() => { onCopySvg(); onCloseExportMenu(); }}>{L('Copiar SVG (vectorial)', 'Copy SVG (vector)')}</button>
              <button onClick={() => { onCopyCdxml(); onCloseExportMenu(); }}>{L('Copiar CDXML (ChemDraw)', 'Copy CDXML (ChemDraw)')}</button>
            </div>
          )}
        </div>
        <span className="tb-sep" />
        <button type="button" className="icon-btn" title={`${L('Deshacer (Ctrl+Z)', 'Undo (Ctrl+Z)')}${historyCount ? ` · ${historyCount}` : ''}`} onClick={onUndo} disabled={!historyCount}><Icon name="undo" size={16} /></button>
        <button type="button" className="icon-btn" title={`${L('Rehacer (Ctrl+Y)', 'Redo (Ctrl+Y)')}${futureCount ? ` · ${futureCount}` : ''}`} onClick={onRedo} disabled={!futureCount}><Icon name="redo" size={16} /></button>
      </div>

      <div className="topbar-right">
        <button type="button" className="tb-btn" onClick={onSaveProject} title={t('saveJson')}>
          <Icon name="save" size={14} />
          <span className="tb-label">{t('saveJson')}</span>
        </button>
        <div className="export-wrap">
          <button type="button" className={`tb-chip ${uiScale !== 100 ? 'active' : ''}`} title={L(`Tamaño de interfaz (${uiScale}%)`, `Interface scale (${uiScale}%)`)} onClick={onToggleUiScaleMenu}>Aa</button>
          {uiScaleOpen && (
            <div className="export-menu ui-scale-menu">
              {[85, 100, 115, 130].map((pct) => (
                <button key={pct} className={uiScale === pct ? 'active-scale' : ''} onClick={() => { onChangeUiScale(pct); onToggleUiScaleMenu(); }}>
                  {L(`Interfaz ${pct}%`, `UI Scale ${pct}%`)}
                </button>
              ))}
            </div>
          )}
        </div>
        <button type="button" className="tb-chip" title={L('Cambiar idioma (ES / EN)', 'Switch language (ES / EN)')} onClick={onToggleLang}>
          {lang.toUpperCase()}
        </button>
        <button
          type="button"
          className={`icon-btn ${offlineMode ? 'active' : ''}`}
          aria-pressed={offlineMode}
          title={offlineMode ? L('Modo avión / privado activo (0 red · clic para desactivar)', 'Airplane / private mode active (0 network · click to disable)') : L('Modo avión / privado (sin peticiones de red)', 'Airplane / private mode (no network requests)')}
          onClick={onToggleOffline}
        >
          <Icon name="plane" size={16} />
        </button>
        <button type="button" className="icon-btn" title={L('Tema claro / oscuro', 'Light / Dark theme')} onClick={onToggleTheme}>
          <Icon name={dark ? 'sun' : 'moon'} size={16} />
        </button>
        <button type="button" className="icon-btn" title={L('Atajos de teclado (?)', 'Keyboard shortcuts (?)')} onClick={onToggleCheatsheet}>
          <Icon name="help" size={16} />
        </button>
        <button type="button" className="icon-btn" title={L('Opciones y preferencias de usuario (Ctrl+,)', 'User settings & preferences (Ctrl+,)')} onClick={onOpenSettings}>
          <Icon name="settings" size={16} />
        </button>
        <button
          type="button"
          className={`icon-btn ${panelOpen ? 'active' : ''}`}
          title={panelOpen ? L('Ocultar panel de propiedades (E)', 'Hide properties panel (E)') : L('Mostrar panel de propiedades (E)', 'Show properties panel (E)')}
          onClick={onToggleRightPanel}
        >
          <Icon name="panelRight" size={16} />
        </button>
      </div>
    </header>
  );
}
