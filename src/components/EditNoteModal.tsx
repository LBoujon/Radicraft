import { SHAPE_TOOL_SET, getNoteDefaultBox } from '../appConfig';
import { type AppLang, bi } from '../i18n';
import { ORBITAL_KIND_SET } from '../renderer/orbitalRenderer';
import type { Note } from '../types';
import { ColorPickerRow } from './ColorPickerRow';
import { EditableNumber } from './EditableNumber';

type Swatch = { label: string; value: string };

type Props = {
  lang: AppLang;
  note: Note;
  swatches: Swatch[];
  onChange: (next: Note) => void;
  onSave: (note: Note) => void;
  onClose: () => void;
};

export function EditNoteModal({ lang, note, swatches, onChange, onSave, onClose }: Props) {
  const L = (es: string, en: string) => bi(lang, es, en);
  const editingNote = note;
  const setEditingNote = onChange;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <div>
            <span className="eyebrow">
              {editingNote.kind === 'energy_level'
                ? L('NIVEL DE ENERGÍA', 'ENERGY LEVEL')
                : editingNote.kind === 'highlight_box'
                  ? L('RECUADRO DE RESALTADO', 'HIGHLIGHT BOX')
                  : SHAPE_TOOL_SET.has(editingNote.kind)
                    ? L('FORMA / DIAGRAMA', 'SHAPE / DIAGRAM')
                    : editingNote.kind === 'polymer'
                      ? L('CORCHETE DE POLÍMERO', 'POLYMER BRACKET')
                      : editingNote.kind === 'bracket'
                        ? L('CORCHETES', 'BRACKETS')
                        : L('EDITAR ANOTACIÓN / FLECHA', 'EDIT ANNOTATION / ARROW')}
            </span>
            <h2>
              {editingNote.kind === 'energy_level'
                ? L('Editar nivel de energía', 'Edit energy level')
                : editingNote.kind === 'highlight_box'
                  ? L('Editar recuadro de resaltado', 'Edit highlight box')
                  : SHAPE_TOOL_SET.has(editingNote.kind)
                    ? L('Editar forma', 'Edit shape')
                    : editingNote.kind === 'polymer'
                      ? L('Editar corchete de polímero', 'Edit polymer bracket')
                      : editingNote.kind === 'bracket'
                        ? L('Editar corchetes', 'Edit brackets')
                        : L('Propiedades del elemento', 'Element properties')}
            </h2>
          </div>
          <button onClick={onClose}>×</button>
        </div>

        {['arrow', 'equilibrium', 'retro', 'hv_arrow', 'nonrad_arrow', 'dashed_arrow', 'curved', 'fishhook', 'arc_arrow', 'arc_converge', 'arc_inout'].includes(editingNote.kind) ? (
          <div className="note-edit-grid">
            <label>{L('Texto superior (reactivos / hν / ISC)', 'Top text (reagents / hν / ISC)')}<input className="text-input" value={editingNote.topText ?? ''} onChange={(e) => setEditingNote({ ...editingNote, topText: e.target.value })} placeholder={L('Ej. Pd(PPh3)4, K2CO3 o hν (365 nm)', 'e.g. Pd(PPh3)4, K2CO3 or hν (365 nm)')} autoFocus/></label>
            <label>{L('Texto inferior (disolvente / T / rendimiento)', 'Bottom text (solvent / T / yield)')}<input className="text-input" value={editingNote.bottomText ?? ''} onChange={(e) => setEditingNote({ ...editingNote, bottomText: e.target.value })} placeholder={L('Ej. THF/H2O, 80 °C, 12 h (92%)', 'e.g. THF/H2O, 80 °C, 12 h (92%)')}/></label>
            {editingNote.kind === 'arc_arrow' ? (
              <>
                <label>
                  <span className="sp-label-row">{L('Radio del arco', 'Arc radius')} <EditableNumber lang={lang} value={editingNote.radius ?? 115} min={40} max={320} suffix=" px" onChange={(v) => setEditingNote({ ...editingNote, radius: v })} /></span>
                  <input type="range" min={50} max={240} step={5} value={Math.min(240, Math.max(50, editingNote.radius ?? 115))} onChange={(e) => setEditingNote({ ...editingNote, radius: Number(e.target.value) })} />
                </label>
                <label>
                  <span className="sp-label-row">{L('Amplitud del arco', 'Arc sweep')} <EditableNumber lang={lang} value={editingNote.sweepDeg ?? 75} min={15} max={300} suffix="°" onChange={(v) => setEditingNote({ ...editingNote, sweepDeg: v })} /></span>
                  <input type="range" min={20} max={180} step={5} value={Math.min(180, Math.max(20, editingNote.sweepDeg ?? 75))} onChange={(e) => setEditingNote({ ...editingNote, sweepDeg: Number(e.target.value) })} />
                </label>
              </>
            ) : (
              <label>
                <span className="sp-label-row">{L('Largo', 'Length')} <EditableNumber lang={lang} value={editingNote.length ?? 92} min={30} max={360} suffix=" px" onChange={(v) => setEditingNote({ ...editingNote, length: v })} /></span>
                <input type="range" min={36} max={260} step={4} value={Math.min(260, Math.max(36, editingNote.length ?? 92))} onChange={(e) => setEditingNote({ ...editingNote, length: Number(e.target.value) })} />
              </label>
            )}
            {(editingNote.kind === 'curved' || editingNote.kind === 'fishhook') && (
              <label>
                <span className="sp-label-row">{L('Curvatura del arco', 'Arch curvature')} <EditableNumber lang={lang} value={editingNote.cy && editingNote.cy >= 8 && editingNote.cy <= 220 ? editingNote.cy : Math.round(Math.max(18, (editingNote.length ?? 84) * 0.48))} min={10} max={180} suffix=" px" onChange={(v) => setEditingNote({ ...editingNote, cy: v })} /></span>
                <input type="range" min={12} max={140} step={2} value={Math.min(140, Math.max(12, editingNote.cy && editingNote.cy >= 8 && editingNote.cy <= 220 ? editingNote.cy : Math.round(Math.max(18, (editingNote.length ?? 84) * 0.48))))} onChange={(e) => setEditingNote({ ...editingNote, cy: Number(e.target.value) })} />
              </label>
            )}
            {(editingNote.kind === 'arc_converge' || editingNote.kind === 'arc_inout' || editingNote.kind === 'arc_arrow' || editingNote.kind === 'curved' || editingNote.kind === 'fishhook') && (
              <label className="check-row" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                <input type="checkbox" checked={Boolean(editingNote.flip)} onChange={(e) => setEditingNote({ ...editingNote, flip: e.target.checked })} />
                {L('Invertir lado / curvatura', 'Flip side / curvature')}
              </label>
            )}
            <label>
              <span className="sp-label-row">{L('Grosor (ancho)', 'Thickness (width)')} <EditableNumber lang={lang} value={editingNote.strokeWidth ?? 1.8} min={0.8} max={6} step={0.2} decimals={1} suffix=" px" onChange={(v) => setEditingNote({ ...editingNote, strokeWidth: v })} /></span>
              <input type="range" min={1} max={5} step={0.2} value={Math.min(5, Math.max(1, editingNote.strokeWidth ?? 1.8))} onChange={(e) => setEditingNote({ ...editingNote, strokeWidth: Number(e.target.value) })} />
            </label>
            <label>
              <span className="sp-label-row">{L('Ángulo', 'Angle')} <EditableNumber lang={lang} value={editingNote.angle ?? 0} min={-180} max={360} suffix="°" onChange={(v) => setEditingNote({ ...editingNote, angle: v })} /></span>
              <input type="range" min={-180} max={180} step={5} value={editingNote.angle ?? 0} onChange={(e) => setEditingNote({ ...editingNote, angle: Number(e.target.value) })} />
              <div className="gp-chips">{[0, 30, 45, 60, 90, 120, 180, -45, -90].map((deg) => <button key={deg} type="button" className={(editingNote.angle ?? 0) === deg ? 'active' : ''} onClick={() => setEditingNote({ ...editingNote, angle: deg })}>{deg}°</button>)}</div>
            </label>
          </div>
        ) : ORBITAL_KIND_SET.has(editingNote.kind) ? (
          <div className="note-edit-grid">
            <label>
              <span className="sp-label-row">{L('Tamaño', 'Size')} <EditableNumber lang={lang} value={editingNote.size ?? 28} min={3} max={120} suffix=" px" onChange={(v) => setEditingNote({ ...editingNote, size: v })} /></span>
              <input type="range" min={3} max={90} step={1} value={editingNote.size ?? 28} onChange={(e) => setEditingNote({ ...editingNote, size: Number(e.target.value) })} />
            </label>
            <label>
              <span className="sp-label-row">{L('Ángulo', 'Angle')} <EditableNumber lang={lang} value={editingNote.angle ?? 0} min={-180} max={360} suffix="°" onChange={(v) => setEditingNote({ ...editingNote, angle: v })} /></span>
              <input type="range" min={-180} max={180} step={5} value={editingNote.angle ?? 0} onChange={(e) => setEditingNote({ ...editingNote, angle: Number(e.target.value) })} />
              <div className="gp-chips">{[0, 30, 45, 60, 90, 120, 180, -45, -90].map((deg) => <button key={deg} type="button" className={(editingNote.angle ?? 0) === deg ? 'active' : ''} onClick={() => setEditingNote({ ...editingNote, angle: deg })}>{deg}°</button>)}</div>
            </label>
            {editingNote.kind !== 'lone_pair' && editingNote.kind !== 'radical' && (
              <label className="check-row" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                <input type="checkbox" checked={Boolean(editingNote.showSigns)} onChange={(e) => setEditingNote({ ...editingNote, showSigns: e.target.checked })} />
                {L('Mostrar signos de fase (+ / −)', 'Show phase signs (+ / −)')}
              </label>
            )}
          </div>
        ) : editingNote.kind === 'energy_level' ? (
          <div className="note-edit-grid">
            <label>
              {L('Etiqueta del estado (S₀, S₁, T₁, CT, HOMO…)', 'State label (S₀, S₁, T₁, CT, HOMO…)')}
              <input className="text-input" value={editingNote.text ?? ''} onChange={(e) => setEditingNote({ ...editingNote, text: e.target.value })} placeholder="S₁" autoFocus/>
            </label>
            <div className="gp-chips">
              {['S₀', 'S₁', 'S₂', 'T₁', 'T₂', 'CT', 'D₀', 'D₁', 'HOMO', 'LUMO'].map((st) => (
                <button key={st} type="button" className={(editingNote.text ?? '') === st ? 'active' : ''} onClick={() => setEditingNote({ ...editingNote, text: st })}>{st}</button>
              ))}
            </div>
            <div className="gp-chips">
              <button type="button" className={(editingNote.borderStyle ?? 'solid') === 'solid' ? 'active' : ''} onClick={() => setEditingNote({ ...editingNote, borderStyle: 'solid' })}>{L('Línea continua', 'Solid line')}</button>
              <button type="button" className={editingNote.borderStyle === 'dashed' ? 'active' : ''} onClick={() => setEditingNote({ ...editingNote, borderStyle: 'dashed' })}>{L('Línea discontinua', 'Dashed line')}</button>
              <button type="button" className={(editingNote.labelPos ?? 'right') === 'right' ? 'active' : ''} onClick={() => setEditingNote({ ...editingNote, labelPos: 'right' })}>{L('Texto a la derecha', 'Label right')}</button>
              <button type="button" className={editingNote.labelPos === 'left' ? 'active' : ''} onClick={() => setEditingNote({ ...editingNote, labelPos: 'left' })}>{L('Texto a la izquierda', 'Label left')}</button>
            </div>
            <label>
              <span className="sp-label-row">{L('Ancho del nivel', 'Level width')} <EditableNumber lang={lang} value={editingNote.length ?? 76} min={28} max={280} suffix=" px" onChange={(v) => setEditingNote({ ...editingNote, length: v })} /></span>
              <input type="range" min={32} max={220} step={4} value={Math.min(220, Math.max(32, editingNote.length ?? 76))} onChange={(e) => setEditingNote({ ...editingNote, length: Number(e.target.value) })} />
            </label>
            <div className="cc-inline-pair">
              <label>
                <span className="sp-label-row">{L('Grosor', 'Thickness')} <EditableNumber lang={lang} value={editingNote.strokeWidth ?? 2.8} min={1} max={7} step={0.2} decimals={1} suffix=" px" onChange={(v) => setEditingNote({ ...editingNote, strokeWidth: v })} /></span>
                <input type="range" min={1} max={6} step={0.2} value={Math.min(6, Math.max(1, editingNote.strokeWidth ?? 2.8))} onChange={(e) => setEditingNote({ ...editingNote, strokeWidth: Number(e.target.value) })} />
              </label>
              <label>
                <span className="sp-label-row">{L('Tamaño texto', 'Label size')} <EditableNumber lang={lang} value={editingNote.fontSize ?? 13} min={8} max={32} suffix=" px" onChange={(v) => setEditingNote({ ...editingNote, fontSize: v })} /></span>
                <input type="range" min={9} max={28} step={1} value={Math.min(28, Math.max(9, editingNote.fontSize ?? 13))} onChange={(e) => setEditingNote({ ...editingNote, fontSize: Number(e.target.value) })} />
              </label>
            </div>
          </div>
        ) : editingNote.kind === 'highlight_box' ? (
          <div className="note-edit-grid">
            <label>{L('Etiqueta (vacío para ocultar)', 'Label (blank to hide)')}<input className="text-input" value={editingNote.text ?? ''} onChange={(e) => setEditingNote({ ...editingNote, text: e.target.value })} placeholder={L('p. ej. Donador, Aceptor, Cromóforo…', 'e.g. Donor, Acceptor, Chromophore…')} autoFocus/></label>
            <div className="gp-chips">
              {[
                { label: L('Donador', 'Donor'), val: L('Donador (D)', 'Donor (D)') },
                { label: L('Aceptor', 'Acceptor'), val: L('Aceptor (A)', 'Acceptor (A)') },
                { label: L('Cromóforo', 'Chromophore'), val: L('Cromóforo', 'Chromophore') },
                { label: L('Ligando', 'Ligand'), val: L('Ligando', 'Ligand') },
                { label: L('Sitio activo', 'Active site'), val: L('Sitio activo', 'Active site') },
                { label: L('Sin texto', 'None'), val: '' },
              ].map((preset) => (
                <button key={preset.label} type="button" className={(editingNote.text ?? '') === preset.val ? 'active' : ''} onClick={() => setEditingNote({ ...editingNote, text: preset.val })}>{preset.label}</button>
              ))}
            </div>
            <div className="gp-chips">
              <button type="button" className={(editingNote.borderStyle ?? 'dashed') === 'dashed' ? 'active' : ''} onClick={() => setEditingNote({ ...editingNote, borderStyle: 'dashed' })}>{L('Borde discontinuo', 'Dashed border')}</button>
              <button type="button" className={editingNote.borderStyle === 'solid' ? 'active' : ''} onClick={() => setEditingNote({ ...editingNote, borderStyle: 'solid' })}>{L('Borde sólido', 'Solid border')}</button>
              <button type="button" className={(editingNote.labelPos ?? 'top') === 'top' ? 'active' : ''} onClick={() => setEditingNote({ ...editingNote, labelPos: 'top' })}>{L('Arriba', 'Top')}</button>
              <button type="button" className={editingNote.labelPos === 'inside' ? 'active' : ''} onClick={() => setEditingNote({ ...editingNote, labelPos: 'inside' })}>{L('Dentro', 'Inside')}</button>
              <button type="button" className={editingNote.labelPos === 'bottom' ? 'active' : ''} onClick={() => setEditingNote({ ...editingNote, labelPos: 'bottom' })}>{L('Abajo', 'Bottom')}</button>
            </div>
            <div className="cc-inline-pair">
              <label>
                <span className="sp-label-row">{L('Ancho', 'Width')} <EditableNumber lang={lang} value={editingNote.width ?? 110} min={36} max={420} suffix=" px" onChange={(v) => setEditingNote({ ...editingNote, width: v })} /></span>
                <input type="range" min={40} max={320} step={4} value={Math.min(320, Math.max(40, editingNote.width ?? 110))} onChange={(e) => setEditingNote({ ...editingNote, width: Number(e.target.value) })} />
              </label>
              <label>
                <span className="sp-label-row">{L('Alto', 'Height')} <EditableNumber lang={lang} value={editingNote.height ?? 76} min={28} max={320} suffix=" px" onChange={(v) => setEditingNote({ ...editingNote, height: v })} /></span>
                <input type="range" min={30} max={260} step={4} value={Math.min(260, Math.max(30, editingNote.height ?? 76))} onChange={(e) => setEditingNote({ ...editingNote, height: Number(e.target.value) })} />
              </label>
            </div>
            <div className="cc-inline-pair">
              <label>
                <span className="sp-label-row">{L('Opacidad relleno', 'Fill opacity')} <EditableNumber lang={lang} value={Math.round((editingNote.fillOpacity ?? 0.14) * 100)} min={0} max={60} suffix="%" onChange={(v) => setEditingNote({ ...editingNote, fillOpacity: v / 100 })} /></span>
                <input type="range" min={0} max={55} step={2} value={Math.round((editingNote.fillOpacity ?? 0.14) * 100)} onChange={(e) => setEditingNote({ ...editingNote, fillOpacity: Number(e.target.value) / 100 })} />
              </label>
              <label>
                <span className="sp-label-row">{L('Radio esquinas', 'Corner radius')} <EditableNumber lang={lang} value={editingNote.cornerRadius ?? 10} min={0} max={40} suffix=" px" onChange={(v) => setEditingNote({ ...editingNote, cornerRadius: v })} /></span>
                <input type="range" min={0} max={32} step={2} value={Math.min(32, Math.max(0, editingNote.cornerRadius ?? 10))} onChange={(e) => setEditingNote({ ...editingNote, cornerRadius: Number(e.target.value) })} />
              </label>
            </div>
            <label>
              <span className="sp-label-row">{L('Tamaño etiqueta', 'Label size')} <EditableNumber lang={lang} value={editingNote.fontSize ?? 11} min={8} max={26} suffix=" px" onChange={(v) => setEditingNote({ ...editingNote, fontSize: v })} /></span>
              <input type="range" min={9} max={24} step={1} value={Math.min(24, Math.max(9, editingNote.fontSize ?? 11))} onChange={(e) => setEditingNote({ ...editingNote, fontSize: Number(e.target.value) })} />
            </label>
          </div>
        ) : SHAPE_TOOL_SET.has(editingNote.kind) ? (
          <div className="note-edit-grid">
            <label>{L('Texto interior (multilínea con Enter)', 'Interior text (multiline with Enter)')}<textarea rows={2} value={editingNote.text ?? ''} onChange={(e) => setEditingNote({ ...editingNote, text: e.target.value })} placeholder={L('p. ej. Etapa 1, ¿Condición?, Nota…', 'e.g. Step 1, Condition?, Note…')} autoFocus/></label>
            <div className="gp-chips">
              <button type="button" className={(editingNote.borderStyle ?? 'solid') === 'solid' ? 'active' : ''} onClick={() => setEditingNote({ ...editingNote, borderStyle: 'solid' })}>{L('Borde sólido', 'Solid border')}</button>
              <button type="button" className={editingNote.borderStyle === 'dashed' ? 'active' : ''} onClick={() => setEditingNote({ ...editingNote, borderStyle: 'dashed' })}>{L('Borde discontinuo', 'Dashed border')}</button>
              {editingNote.kind === 'shape_callout' && (
                <button type="button" className={editingNote.flip ? 'active' : ''} onClick={() => setEditingNote({ ...editingNote, flip: !editingNote.flip })}>{editingNote.flip ? L('Cola izquierda', 'Left tail') : L('Cola derecha', 'Right tail')}</button>
              )}
            </div>
            <div className="cc-inline-pair">
              <label>
                <span className="sp-label-row">{L('Ancho', 'Width')} <EditableNumber lang={lang} value={editingNote.width ?? getNoteDefaultBox(editingNote.kind).w} min={36} max={420} suffix=" px" onChange={(v) => setEditingNote({ ...editingNote, width: v })} /></span>
                <input type="range" min={40} max={340} step={4} value={Math.min(340, Math.max(40, editingNote.width ?? getNoteDefaultBox(editingNote.kind).w))} onChange={(e) => setEditingNote({ ...editingNote, width: Number(e.target.value) })} />
              </label>
              <label>
                <span className="sp-label-row">{L('Alto', 'Height')} <EditableNumber lang={lang} value={editingNote.height ?? getNoteDefaultBox(editingNote.kind).h} min={28} max={320} suffix=" px" onChange={(v) => setEditingNote({ ...editingNote, height: v })} /></span>
                <input type="range" min={30} max={260} step={4} value={Math.min(260, Math.max(30, editingNote.height ?? getNoteDefaultBox(editingNote.kind).h))} onChange={(e) => setEditingNote({ ...editingNote, height: Number(e.target.value) })} />
              </label>
            </div>
            <div className="cc-inline-pair">
              <label>
                <span className="sp-label-row">{L('Opacidad relleno', 'Fill opacity')} <EditableNumber lang={lang} value={Math.round((editingNote.fillOpacity ?? 0.1) * 100)} min={0} max={80} suffix="%" onChange={(v) => setEditingNote({ ...editingNote, fillOpacity: v / 100 })} /></span>
                <input type="range" min={0} max={70} step={2} value={Math.round((editingNote.fillOpacity ?? 0.1) * 100)} onChange={(e) => setEditingNote({ ...editingNote, fillOpacity: Number(e.target.value) / 100 })} />
              </label>
              <label>
                <span className="sp-label-row">{L('Grosor borde', 'Stroke width')} <EditableNumber lang={lang} value={editingNote.strokeWidth ?? 1.7} min={0.5} max={6} step={0.1} decimals={1} suffix=" px" onChange={(v) => setEditingNote({ ...editingNote, strokeWidth: v })} /></span>
                <input type="range" min={0.8} max={5} step={0.1} value={Math.min(5, Math.max(0.8, editingNote.strokeWidth ?? 1.7))} onChange={(e) => setEditingNote({ ...editingNote, strokeWidth: Number(e.target.value) })} />
              </label>
            </div>
            <div className="cc-inline-pair">
              <label>
                <span className="sp-label-row">{L('Tamaño texto', 'Text size')} <EditableNumber lang={lang} value={editingNote.fontSize ?? 12.5} min={8} max={36} suffix=" px" onChange={(v) => setEditingNote({ ...editingNote, fontSize: v })} /></span>
                <input type="range" min={9} max={28} step={1} value={Math.min(28, Math.max(9, editingNote.fontSize ?? 12.5))} onChange={(e) => setEditingNote({ ...editingNote, fontSize: Number(e.target.value) })} />
              </label>
              {(editingNote.kind === 'shape_rect' || editingNote.kind === 'shape_callout') && (
                <label>
                  <span className="sp-label-row">{L('Radio esquinas', 'Corner radius')} <EditableNumber lang={lang} value={editingNote.cornerRadius ?? 8} min={0} max={40} suffix=" px" onChange={(v) => setEditingNote({ ...editingNote, cornerRadius: v })} /></span>
                  <input type="range" min={0} max={28} step={2} value={Math.min(28, Math.max(0, editingNote.cornerRadius ?? 8))} onChange={(e) => setEditingNote({ ...editingNote, cornerRadius: Number(e.target.value) })} />
                </label>
              )}
            </div>
            <label>
              <span className="sp-label-row">{L('Ángulo', 'Angle')} <EditableNumber lang={lang} value={editingNote.angle ?? 0} min={-180} max={360} suffix="°" onChange={(v) => setEditingNote({ ...editingNote, angle: ((v % 360) + 360) % 360 })} /></span>
              <input type="range" min={0} max={355} step={5} value={(((editingNote.angle ?? 0) % 360) + 360) % 360} onChange={(e) => setEditingNote({ ...editingNote, angle: Number(e.target.value) })} />
            </label>
          </div>
        ) : editingNote.kind === 'polymer' || editingNote.kind === 'bracket' ? (
          <div className="note-edit-grid">
            {editingNote.kind === 'polymer' ? (
              <>
                <label>
                  {L('Índice / número de repetición (n, m, 10, 25…)', 'Repeat count / index (n, m, 10, 25…)')}
                  <input className="text-input" value={editingNote.subscript ?? 'n'} onChange={(e) => setEditingNote({ ...editingNote, subscript: e.target.value })} placeholder="n" autoFocus/>
                </label>
                <div className="gp-chips">
                  {['n', 'm', 'x', '2', '3', '5', '10', '20', 'n+1'].map((preset) => (
                    <button key={preset} type="button" className={(editingNote.subscript ?? 'n') === preset ? 'active' : ''} onClick={() => setEditingNote({ ...editingNote, subscript: preset })}>{preset}</button>
                  ))}
                </div>
                <label>
                  <span className="sp-label-row">{L('Tamaño del índice', 'Index font size')} <EditableNumber lang={lang} value={editingNote.fontSize ?? 13} min={8} max={36} suffix=" px" onChange={(v) => setEditingNote({ ...editingNote, fontSize: v })} /></span>
                  <input type="range" min={9} max={30} step={1} value={Math.min(30, Math.max(9, editingNote.fontSize ?? 13))} onChange={(e) => setEditingNote({ ...editingNote, fontSize: Number(e.target.value) })} />
                </label>
              </>
            ) : (
              <label>
                {L('Carga / etiqueta opcional (ej. 2+, −, ‡)', 'Optional charge / label (e.g. 2+, −, ‡)')}
                <input className="text-input" value={editingNote.text ?? ''} onChange={(e) => setEditingNote({ ...editingNote, text: e.target.value })} placeholder="2+, −, ‡" autoFocus/>
              </label>
            )}
            <div className="cc-inline-pair">
              <label>
                <span className="sp-label-row">{L('Ancho', 'Width')} <EditableNumber lang={lang} value={editingNote.width ?? (editingNote.kind === 'polymer' ? 64 : 52)} min={24} max={420} suffix=" px" onChange={(v) => setEditingNote({ ...editingNote, width: v })} /></span>
                <input type="range" min={28} max={300} step={2} value={Math.min(300, Math.max(28, editingNote.width ?? (editingNote.kind === 'polymer' ? 64 : 52)))} onChange={(e) => setEditingNote({ ...editingNote, width: Number(e.target.value) })} />
              </label>
              <label>
                <span className="sp-label-row">{L('Alto', 'Height')} <EditableNumber lang={lang} value={editingNote.height ?? (editingNote.kind === 'polymer' ? 60 : 52)} min={24} max={320} suffix=" px" onChange={(v) => setEditingNote({ ...editingNote, height: v })} /></span>
                <input type="range" min={28} max={240} step={2} value={Math.min(240, Math.max(28, editingNote.height ?? (editingNote.kind === 'polymer' ? 60 : 52)))} onChange={(e) => setEditingNote({ ...editingNote, height: Number(e.target.value) })} />
              </label>
            </div>
            <label>
              <span className="sp-label-row">{L('Grosor de línea', 'Line thickness')} <EditableNumber lang={lang} value={editingNote.strokeWidth ?? 1.8} min={0.8} max={6} step={0.2} decimals={1} suffix=" px" onChange={(v) => setEditingNote({ ...editingNote, strokeWidth: v })} /></span>
              <input type="range" min={1} max={5} step={0.2} value={Math.min(5, Math.max(1, editingNote.strokeWidth ?? 1.8))} onChange={(e) => setEditingNote({ ...editingNote, strokeWidth: Number(e.target.value) })} />
            </label>
            <label>
              <span className="sp-label-row">{L('Ángulo', 'Angle')} <EditableNumber lang={lang} value={editingNote.angle ?? 0} min={-180} max={360} suffix="°" onChange={(v) => setEditingNote({ ...editingNote, angle: v })} /></span>
              <input type="range" min={-180} max={180} step={5} value={editingNote.angle ?? 0} onChange={(e) => setEditingNote({ ...editingNote, angle: Number(e.target.value) })} />
              <div className="gp-chips">{[0, 30, 45, 90, -45, -90].map((deg) => <button key={deg} type="button" className={(editingNote.angle ?? 0) === deg ? 'active' : ''} onClick={() => setEditingNote({ ...editingNote, angle: deg })}>{deg}°</button>)}</div>
            </label>
          </div>
        ) : (
          <div className="note-edit-grid">
            <label>{L('Texto', 'Text')}<input className="text-input" value={editingNote.text ?? ''} onChange={(e) => setEditingNote({ ...editingNote, text: e.target.value })} autoFocus/></label>
            <label>{L('Tamaño de fuente', 'Font size')}<input type="number" min={9} max={32} value={editingNote.fontSize ?? 14} onChange={(e) => setEditingNote({ ...editingNote, fontSize: Number(e.target.value) || 14 })}/></label>
          </div>
        )}

        <div style={{ marginTop: 10 }}>
          <ColorPickerRow lang={lang} label="Color" swatches={swatches} value={editingNote.color ?? ''} onChange={(c) => setEditingNote({ ...editingNote, color: c || undefined })} />
        </div>
        <div className="dialog-actions">
          <button className="outline-btn" onClick={onClose}>{L('Cancelar', 'Cancel')}</button>
          <button className="primary-btn" onClick={() => onSave(editingNote)}>{L('Guardar cambios', 'Save changes')}</button>
        </div>
      </div>
    </div>
  );
}
