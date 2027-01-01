import { trRingName } from '../i18n';
import type { AppLang } from '../i18n';
import type { DocTab, RingTemplate } from '../appConfig';
import { Icon } from './Icon';

interface ScaleDialogProps {
  L: (es: string, en: string) => string;
  scaleInput: string;
  onChangeInput: (val: string) => void;
  onApply: (pct: number) => void;
  onClose: () => void;
}

export function ScaleSelectionDialog({ L, scaleInput, onChangeInput, onApply, onClose }: ScaleDialogProps) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="dialog" style={{ width: 'min(360px, 94vw)' }} onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <div>
            <span className="eyebrow">{L('ESCALAR SELECCIÓN', 'SCALE SELECTION')}</span>
            <h2>{L('Escala personalizada (%)', 'Custom scale (%)')}</h2>
          </div>
          <button onClick={onClose}>×</button>
        </div>
        <label className="dialog-label">{L('Porcentaje de escala (ej. 50, 75, 125, 150, 200)', 'Scale percentage (e.g. 50, 75, 125, 150, 200)')}</label>
        <input
          className="text-input"
          type="number"
          min={10}
          max={500}
          step={5}
          value={scaleInput}
          onChange={(e) => onChangeInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              onApply(Number(scaleInput));
              onClose();
            }
          }}
          autoFocus
        />
        <div className="custom-labels" style={{ marginTop: 10 }}>
          {[50, 75, 85, 115, 125, 150, 200].map((pct) => (
            <button key={pct} onClick={() => { onApply(pct); onClose(); }}>{pct}%</button>
          ))}
        </div>
        <div className="dialog-actions">
          <button className="outline-btn" onClick={onClose}>{L('Cancelar', 'Cancel')}</button>
          <button className="primary-btn" onClick={() => { onApply(Number(scaleInput)); onClose(); }}>{L('Aplicar', 'Apply')}</button>
        </div>
      </div>
    </div>
  );
}

interface ChainLengthDialogProps {
  L: (es: string, en: string) => string;
  angle: number;
  value: string;
  onChangeValue: (val: string) => void;
  onChangeAngle: (angle: number) => void;
  onApply: (rawCount: number, angleDeg: number) => void;
  onClose: () => void;
}

export function ChainLengthDialog({
  L,
  angle,
  value,
  onChangeValue,
  onChangeAngle,
  onApply,
  onClose,
}: ChainLengthDialogProps) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="dialog" style={{ width: 'min(370px, 94vw)' }} onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <div>
            <span className="eyebrow">{L('CADENA ALIFÁTICA · SHIFT+CLIC', 'ALIPHATIC CHAIN · SHIFT+CLICK')}</span>
            <h2>{L('Número de carbonos', 'Carbon count')}</h2>
          </div>
          <button onClick={onClose}>×</button>
        </div>
        <input
          className="text-input"
          type="number"
          min={2}
          max={40}
          step={1}
          value={value}
          onChange={(e) => onChangeValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              const n = Number(value);
              if (Number.isFinite(n)) onApply(n, angle);
            } else if (e.key === 'Escape') {
              onClose();
            }
          }}
          autoFocus
        />
        <div className="custom-labels" style={{ marginTop: 10 }}>
          {[4, 6, 8, 10, 12, 16, 18, 20].map((n) => (
            <button key={n} type="button" onClick={() => onApply(n, angle)}>{n} C</button>
          ))}
        </div>
        <div className="custom-labels" style={{ marginTop: 6 }}>
          {[
            { l: '→ 0°', v: 0 },
            { l: '↗ -30°', v: -30 },
            { l: '↘ 30°', v: 30 },
            { l: '↓ 90°', v: 90 },
          ].map((a) => (
            <button
              key={a.v}
              type="button"
              className={angle === a.v ? 'active' : ''}
              onClick={() => onChangeAngle(a.v)}
            >
              {a.l}
            </button>
          ))}
        </div>
        <div className="dialog-actions">
          <button className="outline-btn" onClick={onClose}>{L('Cancelar', 'Cancel')}</button>
          <button
            className="primary-btn"
            onClick={() => {
              const n = Number(value);
              if (Number.isFinite(n)) onApply(n, angle);
            }}
          >
            {L('Insertar cadena', 'Insert chain')}
          </button>
        </div>
      </div>
    </div>
  );
}

interface RotationDialogProps {
  L: (es: string, en: string) => string;
  lang: AppLang;
  mode: 'ring' | 'mirror' | 'orbital' | 'arrow' | 'selection';
  ringTemplate: RingTemplate;
  value: string;
  onChangeValue: (val: string) => void;
  onApply: (deg: number) => void;
  onClose: () => void;
}

export function RotationAngleDialog({
  L,
  lang,
  mode,
  ringTemplate,
  value,
  onChangeValue,
  onApply,
  onClose,
}: RotationDialogProps) {
  const title = mode === 'ring'
    ? L(`Ángulo de ${ringTemplate.name}`, `${trRingName(lang, ringTemplate.name)} angle`)
    : mode === 'mirror'
      ? L('Ángulo del plano espejo', 'Mirror plane angle')
      : mode === 'orbital'
        ? L('Ángulo del orbital', 'Orbital angle')
        : mode === 'arrow'
          ? L('Ángulo de la flecha', 'Arrow angle')
          : L('Rotar selección', 'Rotate selection');

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="dialog" style={{ width: 'min(370px, 94vw)' }} onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <div>
            <span className="eyebrow">{L('ÁNGULO PERSONALIZADO · TAB', 'CUSTOM ANGLE · TAB')}</span>
            <h2>{title}</h2>
          </div>
          <button onClick={onClose}>×</button>
        </div>
        <label className="dialog-label">
          {mode === 'mirror'
            ? L('Ángulo en grados (90° = vertical, 0° = horizontal)', 'Angle in degrees (90° = vertical, 0° = horizontal)')
            : L('Ángulo en grados (ej. 15, 30, 45, −30, 90, 180)', 'Angle in degrees (e.g. 15, 30, 45, −30, 90, 180)')}
        </label>
        <input
          className="text-input"
          type="number"
          step="1"
          value={value}
          onChange={(e) => onChangeValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              const val = Number(value);
              if (Number.isFinite(val)) onApply(val);
              onClose();
            }
          }}
          autoFocus
        />
        <div className="custom-labels" style={{ marginTop: 10 }}>
          {[0, 15, 30, 45, 60, 90, 120, 135, 180].map((deg) => (
            <button key={deg} onClick={() => { onApply(mode === 'mirror' ? deg % 180 : deg); onClose(); }}>
              {mode === 'mirror' && deg === 90 ? '90° (Vertical)' : mode === 'mirror' && deg === 0 ? '0° (Horiz.)' : `${deg}°`}
            </button>
          ))}
        </div>
        <div className="dialog-actions">
          <button className="outline-btn" onClick={onClose}>{L('Cancelar', 'Cancel')}</button>
          <button className="primary-btn" onClick={() => { const val = Number(value); if (Number.isFinite(val)) onApply(val); onClose(); }}>{L('Aplicar', 'Apply')}</button>
        </div>
      </div>
    </div>
  );
}

interface QuitConfirmDialogProps {
  L: (es: string, en: string) => string;
  onDiscard: () => void;
  onSaveAndQuit: () => void;
  onClose: () => void;
}

export function QuitConfirmDialog({ L, onDiscard, onSaveAndQuit, onClose }: QuitConfirmDialogProps) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="dialog" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <div>
            <span className="eyebrow">{L('SALIR DE RADICRAFT', 'QUIT RADICRAFT')}</span>
            <h2>{L('¿Guardar tu trabajo antes de cerrar?', 'Save your work before closing?')}</h2>
          </div>
          <button onClick={onClose}>×</button>
        </div>
        <p style={{ margin: '0 0 14px', fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.5 }}>
          {L(
            'La restauración automática de sesión está desactivada. Si cierras Radicraft sin guardar, se perderá el progreso de las pestañas abiertas.',
            'Automatic session restore is turned off. Closing Radicraft without saving will discard the progress in your open tabs.',
          )}
        </p>
        <div className="dialog-actions" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <button
            className="outline-btn"
            style={{ color: '#e11d48', borderColor: 'rgba(225,29,72,0.35)' }}
            onClick={onDiscard}
          >
            {L('Cerrar sin guardar', 'Close without saving')}
          </button>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="outline-btn" onClick={onClose}>{L('Cancelar', 'Cancel')}</button>
            <button className="primary-btn" onClick={onSaveAndQuit}>{L('Guardar JSON y salir', 'Save JSON & quit')}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface CloseTabConfirmDialogProps {
  L: (es: string, en: string) => string;
  tab: DocTab;
  onDiscard: () => void;
  onSaveAndClose: () => void;
  onClose: () => void;
}

export function CloseTabConfirmDialog({ L, tab, onDiscard, onSaveAndClose, onClose }: CloseTabConfirmDialogProps) {
  const aCount = tab.drawing.atoms.length;
  const bCount = tab.drawing.bonds.length;
  const nCount = tab.drawing.notes.length;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="dialog" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <div>
            <span className="eyebrow">{L('CERRAR PESTAÑA', 'CLOSE TAB')}</span>
            <h2>{L(`¿Guardar «${tab.name}» antes de cerrar?`, `Save "${tab.name}" before closing?`)}</h2>
          </div>
          <button onClick={onClose}>×</button>
        </div>
        <p style={{ margin: '0 0 14px', fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.5 }}>
          {L(
            `Esta pestaña contiene trabajo (${aCount} átomos, ${bCount} enlaces, ${nCount} anotaciones). Si la cierras sin guardar, se perderá su contenido.`,
            `This tab contains unsaved work (${aCount} atoms, ${bCount} bonds, ${nCount} annotations). Closing it without saving will discard its contents.`,
          )}
        </p>
        <div className="dialog-actions" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <button
            className="outline-btn"
            style={{ color: '#e11d48', borderColor: 'rgba(225,29,72,0.35)' }}
            onClick={onDiscard}
          >
            {L('Cerrar sin guardar', 'Close without saving')}
          </button>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="outline-btn" onClick={onClose}>{L('Cancelar', 'Cancel')}</button>
            <button className="primary-btn" onClick={onSaveAndClose}>{L('Guardar JSON y cerrar', 'Save JSON & close')}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface TextPromptDialogProps {
  L: (es: string, en: string) => string;
  kind: 'name' | 'smiles' | 'text';
  value: string;
  onChangeValue: (val: string) => void;
  onOpenFile: (file: File | undefined) => void;
  onSubmit: () => void;
  onClose: () => void;
}

export function TextPromptDialog({
  L,
  kind,
  value,
  onChangeValue,
  onOpenFile,
  onSubmit,
  onClose,
}: TextPromptDialogProps) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <div>
            <span className="eyebrow">
              {kind === 'name' ? 'PUBCHEM' : kind === 'smiles' ? L('IMPORTAR ESTRUCTURA', 'IMPORT STRUCTURE') : L('ANOTACIÓN', 'ANNOTATION')}
            </span>
            <h2>
              {kind === 'name'
                ? L('Estructura desde nombre', 'Structure from name')
                : kind === 'smiles'
                  ? L('Añadir una molécula', 'Add a molecule')
                  : L('Añadir texto', 'Add text')}
            </h2>
          </div>
          <button onClick={onClose}>×</button>
        </div>
        {kind === 'name' ? (
          <>
            <label className="dialog-label">{L('Nombre químico, IUPAC, español o común', 'Chemical, IUPAC, or common name')}</label>
            <input
              className="text-input"
              value={value}
              onChange={(e) => onChangeValue(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') onSubmit(); }}
              placeholder="e.g. nifedipine, caffeine, aspirin, DMF, 2-methylphenol"
              autoFocus
            />
          </>
        ) : kind === 'smiles' ? (
          <>
            <label className="dialog-label">{L('Pega una cadena SMILES o elige un archivo (.mol, .sdf, .cdxml, .xyz, .cif)', 'Paste a SMILES string or choose a file (.mol, .sdf, .cdxml, .xyz, .cif)')}</label>
            <textarea rows={4} value={value} onChange={(e) => onChangeValue(e.target.value)} placeholder="c1ccccc1" autoFocus />
            <label className="file-drop">
              <Icon name="import" /> {L('Seleccionar archivo MOL / SDF / CDXML / XYZ / CIF', 'Select MOL / SDF / CDXML / XYZ / CIF file')}
              <input type="file" accept=".mol,.sdf,.cdxml,.xyz,.cif,.json" onChange={(e) => onOpenFile(e.target.files?.[0])} />
            </label>
          </>
        ) : (
          <>
            <label className="dialog-label">{L('Texto que aparecerá en el lienzo', 'Text to display on canvas')}</label>
            <input
              className="text-input"
              value={value}
              onChange={(e) => onChangeValue(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') onSubmit(); }}
              placeholder={L('p. ej. disolvente, temperatura, hν, S₁…', 'e.g. solvent, temperature, hν, S₁…')}
              autoFocus
            />
          </>
        )}
        <div className="dialog-actions">
          <button className="outline-btn" onClick={onClose}>{L('Cancelar', 'Cancel')}</button>
          <button className="primary-btn" onClick={onSubmit}>
            {kind === 'name'
              ? L('Buscar en PubChem', 'Search PubChem')
              : kind === 'smiles'
                ? L('Importar estructura', 'Import structure')
                : L('Añadir texto', 'Add text')}
          </button>
        </div>
      </div>
    </div>
  );
}
