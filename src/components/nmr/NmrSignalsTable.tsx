import type { MixturePredictionResult } from '../../chemistry/nmrMixture';
import type { NmrCoupling, NmrDrawing, NmrNucleus, NmrSignal } from '../../chemistry/nmrPredictor';
import type { C13DeptMode, SimulatedSpectrum } from '../../chemistry/nmrSimulator';
import type { NmrBreakdownPopoverState } from './NmrBreakdownPopover';
import {
  bi,
  confidenceLabel,
  formatAtomSummary,
  formatCouplingDisplay,
  type NmrModalLang,
} from './nmrModalUtils';

export interface EditingSignalCell {
  signalId: string;
  field: 'delta' | 'j';
  raw: string;
}

interface NmrSignalsTableProps {
  lang: NmrModalLang;
  nucleus: NmrNucleus;
  drawing: NmrDrawing;
  signals: NmrSignal[];
  spectrum: SimulatedSpectrum;
  loading: boolean;
  totalIntegrated: number;
  hasManualEdits: boolean;
  manualOverrides: Record<string, { delta?: number; js?: NmrCoupling[] }>;
  editingCell: EditingSignalCell | null;
  activeSignalIds: Set<string>;
  c13DeptMode: C13DeptMode;
  c13HCounts: Record<string, number> | undefined;
  mixtureResult: MixturePredictionResult | null;
  breakdownPopover: NmrBreakdownPopoverState | null;
  copiedKey: string | null;
  acsText: string;
  onResetManualEdits: () => void;
  onSetEditingCell: (cell: EditingSignalCell | null) => void;
  onCommitInlineEdit: () => void;
  onHoverSignal: (signalId: string | null) => void;
  onOpenBreakdown: (signal: NmrSignal, target: HTMLElement, pinned: boolean) => void;
  onCloseBreakdown: (onlyUnpinned?: boolean) => void;
  onCopyTable: (format: 'csv' | 'tex') => void;
  onDownloadTable: (format: 'csv' | 'tex') => void;
}

export function NmrSignalsTable({
  lang,
  nucleus,
  drawing,
  signals,
  spectrum,
  loading,
  totalIntegrated,
  hasManualEdits,
  manualOverrides,
  editingCell,
  activeSignalIds,
  c13DeptMode,
  c13HCounts,
  mixtureResult,
  breakdownPopover,
  copiedKey,
  acsText,
  onResetManualEdits,
  onSetEditingCell,
  onCommitInlineEdit,
  onHoverSignal,
  onOpenBreakdown,
  onCloseBreakdown,
  onCopyTable,
  onDownloadTable,
}: NmrSignalsTableProps) {
  const hasAnyJs = signals.some((s) => s.js.length > 0);
  const showJCol = nucleus === '1H' || hasAnyJs;
  const showConfCol = signals.some((s) => Boolean(s.confidence));
  const colCount = 3 + (showJCol ? 1 : 0) + (nucleus === '1H' ? 1 : 0) + (showConfCol ? 1 : 0);

  return (
    <div className="nmr-table-card">
      <div className="nmr-card-title">
        <div className="nmr-card-title-left">
          <span>{bi(lang, 'Tabla de señales', 'Signals table')}</span>
          {signals.length > 0 && (
            <span
              className="nmr-total-badge"
              title={
                nucleus === '1H'
                  ? bi(lang, 'Suma total de protones integrados', 'Sum of integrated protons')
                  : nucleus === '19F'
                    ? bi(lang, 'Número total de núcleos ¹⁹F', 'Total ¹⁹F nuclei')
                    : nucleus === '31P'
                      ? bi(lang, 'Número total de núcleos ³¹P', 'Total ³¹P nuclei')
                      : bi(lang, 'Número total de carbonos asignados', 'Total assigned carbons')
              }
            >
              {nucleus === '1H'
                ? `Σ ${totalIntegrated}H`
                : nucleus === '19F'
                  ? `Σ ${totalIntegrated}F`
                  : nucleus === '31P'
                    ? `Σ ${totalIntegrated}P`
                    : `Σ ${totalIntegrated}C`}
            </span>
          )}
          {hasManualEdits && (
            <button
              type="button"
              className="nmr-link-btn"
              title={bi(lang, 'Descartar ediciones manuales de δ y J', 'Reset manual δ and J edits')}
              onClick={onResetManualEdits}
            >
              {bi(lang, 'Restablecer', 'Reset')}
            </button>
          )}
        </div>
        <small>{bi(lang, 'Clic en δ o J para editar', 'Click δ or J to edit')}</small>
      </div>
      <div className="nmr-table-wrap" onScroll={() => onCloseBreakdown(true)}>
        <table className="nmr-table">
          <thead>
            <tr>
              <th>δ (ppm)</th>
              <th>{bi(lang, 'Mult.', 'Mult.')}</th>
              {showJCol && <th>J (Hz)</th>}
              {nucleus === '1H' && <th>Int.</th>}
              {showConfCol && <th>{bi(lang, 'Conf.', 'Conf.')}</th>}
              <th>{bi(lang, 'Átomos', 'Atoms')}</th>
            </tr>
          </thead>
          <tbody>
            {signals.length === 0 ? (
              <tr>
                <td colSpan={colCount} className="nmr-table-empty">
                  {loading ? bi(lang, 'Calculando…', 'Calculating…') : bi(lang, 'Sin señales', 'No signals')}
                </td>
              </tr>
            ) : signals.map((s) => {
              const active = activeSignalIds.has(s.id);
              const jStr = s.js.length ? s.js.map(formatCouplingDisplay).join(', ') : '—';
              const deptActive = nucleus === '13C' && c13DeptMode !== 'off';
              const deptSign = deptActive ? (spectrum.deptSigns?.[s.id] ?? 0) : 1;
              const hCount = deptActive ? (c13HCounts?.[s.id] ?? 0) : 0;
              const deptBadge = deptActive
                ? hCount === 0
                  ? 'C'
                  : hCount === 1
                    ? 'CH ↑'
                    : hCount === 2
                      ? (c13DeptMode === 'dept135' ? 'CH₂ ↓' : 'CH₂')
                      : 'CH₃ ↑'
                : null;
              const isEdited = Boolean(manualOverrides[s.id]);
              const rowClass = [
                active ? 'active' : '',
                deptActive && deptSign === 0 ? 'nmr-dept-suppressed' : '',
                isEdited ? 'nmr-row-edited' : '',
              ].filter(Boolean).join(' ');
              const conf = s.confidence;
              const isPinnedThis = breakdownPopover?.pinned && breakdownPopover.signal.id === s.id;
              const isEditingDelta = editingCell?.signalId === s.id && editingCell.field === 'delta';
              const isEditingJ = editingCell?.signalId === s.id && editingCell.field === 'j';
              return (
                <tr
                  key={s.id}
                  className={rowClass}
                  onPointerEnter={() => onHoverSignal(s.id)}
                  onPointerLeave={() => onHoverSignal(null)}
                >
                  <td
                    className="num nmr-editable-cell"
                    title={bi(lang, 'Clic para editar δ (ppm)', 'Click to edit δ (ppm)')}
                    onClick={() => {
                      if (!isEditingDelta) {
                        onSetEditingCell({ signalId: s.id, field: 'delta', raw: s.delta.toFixed(nucleus === '1H' ? 2 : 1) });
                      }
                    }}
                  >
                    {isEditingDelta ? (
                      <input
                        type="text"
                        className="nmr-inline-input"
                        autoFocus
                        value={editingCell.raw}
                        onChange={(e) => onSetEditingCell({ ...editingCell, raw: e.target.value })}
                        onBlur={onCommitInlineEdit}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') onCommitInlineEdit();
                          else if (e.key === 'Escape') onSetEditingCell(null);
                        }}
                      />
                    ) : (
                      <>
                        {mixtureResult?.signalComponentMap[s.id] && (
                          <i
                            className="nmr-comp-dot inline"
                            style={{ background: mixtureResult.signalComponentMap[s.id].color }}
                            title={`${mixtureResult.signalComponentMap[s.id].formula} (${mixtureResult.signalComponentMap[s.id].molarPct}%)`}
                          />
                        )}
                        <b>{s.delta.toFixed(nucleus === '1H' ? 2 : 1)}</b>
                      </>
                    )}
                  </td>
                  <td>{s.multiplicity || 's'}{s.exchangeable ? '*' : ''}</td>
                  {showJCol && (
                    <td
                      className="num nmr-editable-cell"
                      title={bi(lang, 'Clic para editar constantes J (Hz, separadas por coma)', 'Click to edit J couplings (Hz, comma-separated)')}
                      onClick={() => {
                        if (!isEditingJ) {
                          onSetEditingCell({
                            signalId: s.id,
                            field: 'j',
                            raw: s.js.map((j) => j.coupling.toFixed(1)).join(', '),
                          });
                        }
                      }}
                    >
                      {isEditingJ ? (
                        <input
                          type="text"
                          className="nmr-inline-input j"
                          autoFocus
                          value={editingCell.raw}
                          onChange={(e) => onSetEditingCell({ ...editingCell, raw: e.target.value })}
                          onBlur={onCommitInlineEdit}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') onCommitInlineEdit();
                            else if (e.key === 'Escape') onSetEditingCell(null);
                          }}
                        />
                      ) : jStr}
                    </td>
                  )}
                  {nucleus === '1H' && (
                    <td className="num">
                      {mixtureResult && Math.abs(s.nbAtoms - Math.round(s.nbAtoms)) > 0.04
                        ? `${s.nbAtoms.toFixed(1)}H`
                        : `${Math.round(s.nbAtoms)}H`}
                    </td>
                  )}
                  {showConfCol && (
                    <td className="conf">
                      {conf ? (
                        <button
                          type="button"
                          className={`nmr-conf-badge ${conf} ${isPinnedThis ? 'pinned' : ''}`}
                          aria-label={bi(lang, `Confianza ${confidenceLabel(conf, lang)}: ver desglose`, `${confidenceLabel(conf, lang)} confidence: view breakdown`)}
                          title={s.breakdown?.join(' · ') || confidenceLabel(conf, lang)}
                          onMouseEnter={(e) => {
                            if (!breakdownPopover?.pinned) {
                              onOpenBreakdown(s, e.currentTarget, false);
                            }
                          }}
                          onMouseLeave={() => {
                            if (!breakdownPopover?.pinned) onCloseBreakdown(false);
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (isPinnedThis) onCloseBreakdown(false);
                            else onOpenBreakdown(s, e.currentTarget, true);
                          }}
                        >
                          <span className="nmr-conf-dot" aria-hidden="true" />
                          {confidenceLabel(conf, lang)}
                        </button>
                      ) : '—'}
                    </td>
                  )}
                  <td className="atoms">
                    {formatAtomSummary(s, drawing)}
                    {deptBadge ? <span className="nmr-tag">{deptBadge}</span> : null}
                    {s.label ? <span className="nmr-tag">{s.label}</span> : null}
                    {s.diastereotopic && !(s.label ?? '').includes('diast') ? <span className="nmr-tag">diast.</span> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="nmr-table-exports">
        <div className="nmr-export-group">
          <span>CSV</span>
          <button type="button" onClick={() => onCopyTable('csv')} disabled={signals.length === 0}>
            {copiedKey === 'csv' ? '✓' : bi(lang, 'Copiar', 'Copy')}
          </button>
          <button type="button" onClick={() => onDownloadTable('csv')} disabled={signals.length === 0}>
            .csv
          </button>
        </div>
        <div className="nmr-export-group">
          <span>LaTeX</span>
          <button type="button" onClick={() => onCopyTable('tex')} disabled={signals.length === 0}>
            {copiedKey === 'tex' ? '✓' : bi(lang, 'Copiar', 'Copy')}
          </button>
          <button type="button" onClick={() => onDownloadTable('tex')} disabled={signals.length === 0}>
            .tex
          </button>
        </div>
      </div>
      <div className="nmr-acs-box" title={acsText}>
        <span>{acsText}</span>
      </div>
    </div>
  );
}
