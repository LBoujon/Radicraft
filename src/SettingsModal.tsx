import { useEffect, useState } from 'react';
import type { DocumentStyle } from './chemUtils';
import { ColorPickerRow } from './ColorPickerRow';
import { EditableNumber } from './EditableNumber';
import { type AppLang, tr } from './i18n';

export type ThemeMode = 'dark' | 'light' | 'system';

type DesktopWindowState = {
  width: number;
  height: number;
  maximized: boolean;
  fullScreen: boolean;
  alwaysOnTop: boolean;
};

type DesktopBridge = {
  isDesktop?: boolean;
  getWindowState: () => Promise<DesktopWindowState | null>;
  setWindowSize: (width: number, height: number) => Promise<DesktopWindowState | null>;
  setWindowMode: (mode: 'normal' | 'maximized' | 'fullscreen') => Promise<DesktopWindowState | null>;
  setAlwaysOnTop: (flag: boolean) => Promise<DesktopWindowState | null>;
};

declare global {
  interface Window {
    radicraftDesktop?: DesktopBridge;
    chemrawDesktop?: DesktopBridge;
  }
}

type Props = {
  lang: AppLang;
  onChangeLang: (lang: AppLang) => void;
  themeMode: ThemeMode;
  onChangeThemeMode: (mode: ThemeMode) => void;
  uiScale: number;
  onChangeUiScale: (pct: number) => void;
  panelOpen: boolean;
  onChangePanelOpen: (open: boolean) => void;
  documentStyle: DocumentStyle;
  documentPresets: DocumentStyle[];
  canvasBgSwatches: Array<{ label: string; value: string }>;
  isHexDark: (hex: string) => boolean;
  onChangeDocumentStyle: (style: DocumentStyle) => void;
  gridMode: 'dots' | 'hex' | 'none';
  onChangeGridMode: (mode: 'dots' | 'hex' | 'none') => void;
  gridSnap: boolean;
  onChangeGridSnap: (snap: boolean) => void;
  gridScale: number;
  onChangeGridScale: (scale: number) => void;
  gridAngle: number;
  onChangeGridAngle: (angle: number) => void;
  smartGuidesEnabled: boolean;
  onChangeSmartGuides: (enabled: boolean) => void;
  cipEnabled: boolean;
  onChangeCipEnabled: (enabled: boolean) => void;
  restoreSession: boolean;
  onChangeRestoreSession: (enabled: boolean) => void;
  autoLookupIupac: boolean;
  onChangeAutoLookupIupac: (enabled: boolean) => void;
  onExportSettings: () => void;
  onImportSettings: (file: File) => void;
  onResetDefaults: () => void;
  onClose: () => void;
};

type SectionTab = 'appearance' | 'canvas' | 'window' | 'workflow';

const WINDOW_PRESETS = [
  { label: 'Compacta (1280×800)', w: 1280, h: 800 },
  { label: 'Estándar (1440×920)', w: 1440, h: 920 },
  { label: 'Amplia (1680×1020)', w: 1680, h: 1020 },
  { label: 'Full HD (1920×1080)', w: 1920, h: 1080 },
];

export function SettingsModal(props: Props) {
  const {
    lang, onChangeLang,
    themeMode, onChangeThemeMode,
    uiScale, onChangeUiScale,
    panelOpen, onChangePanelOpen,
    documentStyle, documentPresets, canvasBgSwatches, isHexDark, onChangeDocumentStyle,
    gridMode, onChangeGridMode,
    gridSnap, onChangeGridSnap,
    gridScale, onChangeGridScale,
    gridAngle, onChangeGridAngle,
    smartGuidesEnabled, onChangeSmartGuides,
    cipEnabled, onChangeCipEnabled,
    restoreSession, onChangeRestoreSession,
    autoLookupIupac, onChangeAutoLookupIupac,
    onExportSettings, onImportSettings, onResetDefaults,
    onClose,
  } = props;

  const [tab, setTab] = useState<SectionTab>('appearance');
  const bridge = typeof window !== 'undefined' ? (window.radicraftDesktop ?? window.chemrawDesktop) : undefined;
  const [winState, setWinState] = useState<DesktopWindowState>({
    width: typeof window !== 'undefined' ? window.innerWidth : 1440,
    height: typeof window !== 'undefined' ? window.innerHeight : 920,
    maximized: false,
    fullScreen: false,
    alwaysOnTop: false,
  });
  const [customW, setCustomW] = useState(winState.width);
  const [customH, setCustomH] = useState(winState.height);

  useEffect(() => {
    if (!bridge) return;
    void bridge.getWindowState().then((st) => {
      if (st) {
        setWinState(st);
        setCustomW(st.width);
        setCustomH(st.height);
      }
    });
  }, [bridge]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === 'Enter') {
        const el = e.target as HTMLElement | null;
        const tag = el?.tagName;
        if (tag === 'INPUT' || tag === 'SELECT' || tag === 'BUTTON' || tag === 'LABEL') return;
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const applyWinSize = async (w: number, h: number) => {
    setCustomW(w);
    setCustomH(h);
    if (bridge) {
      const st = await bridge.setWindowSize(w, h);
      if (st) setWinState(st);
    }
  };

  const applyWinMode = async (mode: 'normal' | 'maximized' | 'fullscreen') => {
    if (bridge) {
      const st = await bridge.setWindowMode(mode);
      if (st) {
        setWinState(st);
        setCustomW(st.width);
        setCustomH(st.height);
      }
    }
  };

  const toggleAlwaysOnTop = async (flag: boolean) => {
    if (bridge) {
      const st = await bridge.setAlwaysOnTop(flag);
      if (st) setWinState(st);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="dialog settings-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <div>
            <span className="eyebrow">{tr(lang, 'settingsEyebrow')}</span>
            <h2>{tr(lang, 'settingsTitle')}</h2>
          </div>
          <button onClick={onClose} title="Esc">×</button>
        </div>

        <div className="settings-tabs">
          <button type="button" className={tab === 'appearance' ? 'active' : ''} onClick={() => setTab('appearance')}>{tr(lang, 'tabAppearance')}</button>
          <button type="button" className={tab === 'canvas' ? 'active' : ''} onClick={() => setTab('canvas')}>{tr(lang, 'tabCanvas')}</button>
          <button type="button" className={tab === 'window' ? 'active' : ''} onClick={() => setTab('window')}>{tr(lang, 'tabWindow')}</button>
          <button type="button" className={tab === 'workflow' ? 'active' : ''} onClick={() => setTab('workflow')}>{tr(lang, 'tabWorkflow')}</button>
        </div>

        <div className="settings-body">
          {tab === 'appearance' && (
            <div className="settings-grid">
              <div className="settings-card">
                <div className="settings-card-title">{tr(lang, 'languageTitle')}</div>
                <p className="settings-hint">{tr(lang, 'languageHint')}</p>
                <div className="settings-seg" style={{ gridTemplateColumns: '1fr 1fr' }}>
                  <button type="button" className={lang === 'es' ? 'active' : ''} onClick={() => onChangeLang('es')}>🇪🇸 Español</button>
                  <button type="button" className={lang === 'en' ? 'active' : ''} onClick={() => onChangeLang('en')}>🇬🇧 English</button>
                </div>
              </div>

              <div className="settings-card">
                <div className="settings-card-title">{tr(lang, 'themeTitle')}</div>
                <p className="settings-hint">{tr(lang, 'themeHint')}</p>
                <div className="settings-seg">
                  <button type="button" className={themeMode === 'dark' ? 'active' : ''} onClick={() => onChangeThemeMode('dark')}>{tr(lang, 'themeDark')}</button>
                  <button type="button" className={themeMode === 'light' ? 'active' : ''} onClick={() => onChangeThemeMode('light')}>{tr(lang, 'themeLight')}</button>
                  <button type="button" className={themeMode === 'system' ? 'active' : ''} onClick={() => onChangeThemeMode('system')}>{tr(lang, 'themeSystem')}</button>
                </div>
              </div>

              <div className="settings-card">
                <div className="settings-row-between">
                  <span className="settings-card-title">{tr(lang, 'uiScaleTitle')}</span>
                  <EditableNumber value={uiScale} min={80} max={150} suffix="%" onChange={onChangeUiScale} />
                </div>
                <p className="settings-hint">{tr(lang, 'uiScaleHint')}</p>
                <input type="range" min={80} max={150} step={5} value={uiScale} onChange={(e) => onChangeUiScale(Number(e.target.value))} />
                <div className="gp-chips" style={{ marginTop: 6 }}>
                  {[85, 95, 100, 110, 115, 125, 135].map((pct) => (
                    <button key={pct} type="button" className={uiScale === pct ? 'active' : ''} onClick={() => onChangeUiScale(pct)}>{pct}%</button>
                  ))}
                </div>
              </div>

              <div className="settings-card">
                <label className="settings-toggle-row">
                  <div>
                    <strong>{tr(lang, 'rightPanelTitle')}</strong>
                    <span>{tr(lang, 'rightPanelHint')}</span>
                  </div>
                  <input type="checkbox" checked={panelOpen} onChange={(e) => onChangePanelOpen(e.target.checked)} />
                </label>
              </div>
            </div>
          )}

          {tab === 'canvas' && (
            <div className="settings-grid">
              <div className="settings-card">
                <div className="settings-row-between">
                  <span className="settings-card-title">Plantilla de estilo editorial</span>
                  <select className="settings-select" value={documentStyle.id} onChange={(e) => {
                    const found = documentPresets.find((p) => p.id === e.target.value);
                    if (found) onChangeDocumentStyle(found);
                  }}>
                    {documentPresets.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
                <div style={{ marginTop: 10 }}>
                  <ColorPickerRow
                    label="Color de fondo del lienzo"
                    swatches={canvasBgSwatches}
                    value={documentStyle.canvasBg || (documentStyle.darkCanvas ? '#20222c' : '#fafbfc')}
                    onChange={(hex) => onChangeDocumentStyle({ ...documentStyle, canvasBg: hex, darkCanvas: isHexDark(hex) })}
                  />
                </div>
                <div className="settings-two-col" style={{ marginTop: 10 }}>
                  <label className="check-row"><input type="checkbox" checked={documentStyle.cpk} onChange={(e) => onChangeDocumentStyle({ ...documentStyle, cpk: e.target.checked })} /> Colores CPK en heteroátomos</label>
                  <label className="check-row"><input type="checkbox" checked={documentStyle.showMethyl} onChange={(e) => onChangeDocumentStyle({ ...documentStyle, showMethyl: e.target.checked })} /> Mostrar CH₃ terminales</label>
                  <label className="check-row"><input type="checkbox" checked={documentStyle.transparent} onChange={(e) => onChangeDocumentStyle({ ...documentStyle, transparent: e.target.checked })} /> Fondo transparente al exportar</label>
                  <label className="check-row"><input type="checkbox" checked={cipEnabled} onChange={(e) => onChangeCipEnabled(e.target.checked)} /> Descriptores CIP (R/S, E/Z)</label>
                </div>
              </div>

              <div className="settings-card">
                <div className="settings-card-title">Cuadrícula y alineación predeterminadas</div>
                <div className="settings-seg" style={{ marginTop: 6 }}>
                  <button type="button" className={gridMode === 'dots' ? 'active' : ''} onClick={() => onChangeGridMode('dots')}>▦ Puntos</button>
                  <button type="button" className={gridMode === 'hex' ? 'active' : ''} onClick={() => onChangeGridMode('hex')}>⬡ Hexagonal</button>
                  <button type="button" className={gridMode === 'none' ? 'active' : ''} onClick={() => onChangeGridMode('none')}>Oculta</button>
                </div>
                <div className="settings-two-col" style={{ marginTop: 10 }}>
                  <div>
                    <div className="settings-row-between"><span>Escala grid</span><EditableNumber value={gridScale} min={25} max={400} suffix="%" onChange={onChangeGridScale} /></div>
                    <input type="range" min={50} max={250} step={5} value={Math.min(250, Math.max(50, gridScale))} onChange={(e) => onChangeGridScale(Number(e.target.value))} style={{ width: '100%' }} />
                  </div>
                  <div>
                    <div className="settings-row-between"><span>Ángulo grid</span><EditableNumber value={gridAngle} min={0} max={180} suffix="°" onChange={(v) => onChangeGridAngle(((v % 180) + 180) % 180)} /></div>
                    <input type="range" min={0} max={180} step={5} value={gridAngle} onChange={(e) => onChangeGridAngle(Number(e.target.value))} style={{ width: '100%' }} />
                  </div>
                </div>
                <div className="settings-two-col" style={{ marginTop: 8 }}>
                  <label className="check-row"><input type="checkbox" checked={gridSnap} onChange={(e) => onChangeGridSnap(e.target.checked)} /> 🧲 Ajustar al grid hexagonal</label>
                  <label className="check-row"><input type="checkbox" checked={smartGuidesEnabled} onChange={(e) => onChangeSmartGuides(e.target.checked)} /> ⫯ Guías magnéticas de alineación</label>
                </div>
              </div>
            </div>
          )}

          {tab === 'window' && (
            <div className="settings-grid">
              {bridge ? (
                <>
                  <div className="settings-card">
                    <div className="settings-card-title">Modo de ventana (App de Escritorio)</div>
                    <p className="settings-hint">El tamaño, posición y modo de ventana se guardan automáticamente al redimensionar o cerrar Radicraft.</p>
                    <div className="settings-seg">
                      <button type="button" className={!winState.maximized && !winState.fullScreen ? 'active' : ''} onClick={() => void applyWinMode('normal')}>🗔 Ventana normal</button>
                      <button type="button" className={winState.maximized && !winState.fullScreen ? 'active' : ''} onClick={() => void applyWinMode('maximized')}>🗖 Maximizada</button>
                      <button type="button" className={winState.fullScreen ? 'active' : ''} onClick={() => void applyWinMode('fullscreen')}>⛶ Pantalla completa (F11)</button>
                    </div>
                  </div>

                  <div className="settings-card">
                    <div className="settings-card-title">Dimensiones de ventana</div>
                    <div className="gp-chips" style={{ marginTop: 6 }}>
                      {WINDOW_PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          className={!winState.maximized && !winState.fullScreen && Math.abs(winState.width - preset.w) < 12 && Math.abs(winState.height - preset.h) < 12 ? 'active' : ''}
                          onClick={() => void applyWinSize(preset.w, preset.h)}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                    <div className="settings-win-custom">
                      <span>Personalizado:</span>
                      <EditableNumber value={customW} min={960} max={3840} suffix=" px" onChange={setCustomW} />
                      <span>×</span>
                      <EditableNumber value={customH} min={640} max={2400} suffix=" px" onChange={setCustomH} />
                      <button type="button" className="outline-btn" style={{ height: 30, padding: '0 12px' }} onClick={() => void applyWinSize(customW, customH)}>Redimensionar</button>
                    </div>
                  </div>

                  <div className="settings-card">
                    <label className="settings-toggle-row">
                      <div>
                        <strong>Mantener ventana siempre encima (Always on top)</strong>
                        <span>Muy útil para dibujar estructuras mientras consultas un artículo PDF o navegador al lado.</span>
                      </div>
                      <input type="checkbox" checked={winState.alwaysOnTop} onChange={(e) => void toggleAlwaysOnTop(e.target.checked)} />
                    </label>
                  </div>
                </>
              ) : (
                <div className="settings-card">
                  <div className="settings-card-title">Ejecutando en navegador web</div>
                  <p className="settings-hint">Los controles de tamaño de ventana nativa, maximizado y &ldquo;siempre encima&rdquo; están activos automáticamente al abrir Radicraft como aplicación de escritorio en Linux o Windows (<code>radicraft</code>). También puedes pulsar <strong>F11</strong> en tu navegador para pantalla completa.</p>
                </div>
              )}
            </div>
          )}

          {tab === 'workflow' && (
            <div className="settings-grid">
              <div className="settings-card">
                <label className="settings-toggle-row">
                  <div>
                    <strong>Restaurar sesión anterior al iniciar</strong>
                    <span>Reabre automáticamente las pestañas y moléculas en las que estabas trabajando al cerrar Radicraft.</span>
                  </div>
                  <input type="checkbox" checked={restoreSession} onChange={(e) => onChangeRestoreSession(e.target.checked)} />
                </label>
              </div>

              <div className="settings-card">
                <label className="settings-toggle-row">
                  <div>
                    <strong>Consulta automática de nombre IUPAC online</strong>
                    <span>Consulta PubChem / NCI Cactus para mostrar el nombre IUPAC en el panel derecho. Desactívalo si trabajas 100% offline o con estructuras confidenciales.</span>
                  </div>
                  <input type="checkbox" checked={autoLookupIupac} onChange={(e) => onChangeAutoLookupIupac(e.target.checked)} />
                </label>
              </div>

              <div className="settings-card">
                <div className="settings-card-title">Copia de seguridad y restablecimiento</div>
                <p className="settings-hint">Guarda tus preferencias en un archivo JSON para llevarlas a otro equipo o vuelve a los ajustes originales.</p>
                <div className="settings-backup-actions">
                  <button type="button" className="outline-btn" onClick={onExportSettings}>Exportar ajustes (.json)</button>
                  <label className="outline-btn file-command" style={{ cursor: 'pointer' }}>
                    Importar ajustes
                    <input type="file" accept=".json" onChange={(e) => { const f = e.target.files?.[0]; if (f) onImportSettings(f); e.target.value = ''; }} />
                  </label>
                  <button type="button" className="outline-btn settings-danger-btn" onClick={onResetDefaults}>Restablecer fábrica</button>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="dialog-actions">
          <span className="settings-footer-note">{tr(lang, 'quickShortcut')} <kbd>Ctrl+,</kbd></span>
          <button type="button" className="primary-btn" onClick={onClose}>{tr(lang, 'done')}</button>
        </div>
      </div>
    </div>
  );
}
