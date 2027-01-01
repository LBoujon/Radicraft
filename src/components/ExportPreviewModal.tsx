import type { DocumentStyle } from '../types';
import { PX_PER_PT } from '../appConfig';
import { getPngExportMetrics } from '../export/canvasExport';

interface ExportPreviewModalProps {
  L: (es: string, en: string) => string;
  hasSelection: boolean;
  exportScope: 'all' | 'selection';
  documentStyle: DocumentStyle;
  embedMetadata: boolean;
  exportPreview: { url: string; width: number; height: number; empty: boolean } | null;
  onChangeScope: (scope: 'all' | 'selection') => void;
  onToggleTransparent: () => void;
  onChangeEmbedMetadata: (checked: boolean) => void;
  onExportPng: () => void;
  onExportSvg: () => void;
  onExportPdf: () => void;
  onCopyPng: () => void;
  onCopySvg: () => void;
  onClose: () => void;
}

export function ExportPreviewModal({
  L,
  hasSelection,
  exportScope,
  documentStyle,
  embedMetadata,
  exportPreview,
  onChangeScope,
  onToggleTransparent,
  onChangeEmbedMetadata,
  onExportPng,
  onExportSvg,
  onExportPdf,
  onCopyPng,
  onCopySvg,
  onClose,
}: ExportPreviewModalProps) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="dialog export-preview-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <div>
            <span className="eyebrow">{L('VISTA PREVIA DE EXPORTACIÓN', 'EXPORT PREVIEW')}</span>
            <h2>{L('Vista previa de figura', 'Figure preview')}</h2>
          </div>
          <button type="button" onClick={onClose}>×</button>
        </div>
        <div className="export-preview-controls">
          {hasSelection && (
            <div className="export-scope-row export-preview-scope">
              <button type="button" className={exportScope === 'all' ? 'active' : ''} onClick={() => onChangeScope('all')}>
                {L('Todo el lienzo', 'Full canvas')}
              </button>
              <button type="button" className={exportScope === 'selection' ? 'active' : ''} onClick={() => onChangeScope('selection')}>
                {L('Solo selección', 'Selection only')}
              </button>
            </div>
          )}
          <label className="export-preview-check">
            <input
              type="checkbox"
              checked={documentStyle.transparent}
              onChange={onToggleTransparent}
            />
            <span>{L('Fondo transparente', 'Transparent background')}</span>
          </label>
          <label
            className="export-preview-check"
            title={L(
              'Incrusta el dibujo editable en PNG (iTXt) y SVG (<metadata>) para reabrirlo en Radicraft. Desactívalo para reducir tamaño o por privacidad.',
              'Embeds the editable drawing in PNG (iTXt) and SVG (<metadata>) so you can reopen it in Radicraft. Turn off for privacy or smaller files.',
            )}
          >
            <input
              type="checkbox"
              checked={embedMetadata}
              onChange={(e) => onChangeEmbedMetadata(e.target.checked)}
            />
            <span>{L('Dibujo editable (PNG/SVG)', 'Editable metadata (PNG/SVG)')}</span>
          </label>
          {exportPreview && (() => {
            const expScale = documentStyle.exportScale ?? 1;
            const wCm = ((exportPreview.width / PX_PER_PT) * expScale * 2.54) / 72;
            const hCm = ((exportPreview.height / PX_PER_PT) * expScale * 2.54) / 72;
            const { dpi, pxWidth, pxHeight } = getPngExportMetrics(exportPreview.width, exportPreview.height, documentStyle);
            return (
              <span className="export-preview-dims">
                {wCm.toFixed(2)} × {hCm.toFixed(2)} cm · PNG {pxWidth} × {pxHeight} px ({dpi} DPI ×{expScale})
              </span>
            );
          })()}
        </div>
        <div className={`export-preview-stage${documentStyle.transparent ? ' checker' : ''}`}>
          {exportPreview?.empty ? (
            <div className="export-preview-empty">{L('No hay elementos para exportar en este alcance.', 'No elements to export in this scope.')}</div>
          ) : exportPreview?.url ? (
            <img src={exportPreview.url} alt={L('Vista previa de la figura exportada', 'Exported figure preview')} />
          ) : (
            <div className="export-preview-empty">{L('Generando vista previa…', 'Generating preview…')}</div>
          )}
        </div>
        <div className="export-preview-actions">
          <button type="button" className="primary-btn" onClick={onExportPng}>{L('PNG', 'PNG')}</button>
          <button type="button" className="outline-btn" onClick={onExportSvg}>SVG</button>
          <button type="button" className="outline-btn" onClick={onExportPdf}>PDF</button>
          <button type="button" className="outline-btn" onClick={onCopyPng}>{L('Copiar PNG', 'Copy PNG')}</button>
          <button type="button" className="outline-btn" onClick={onCopySvg}>{L('Copiar SVG', 'Copy SVG')}</button>
          <button type="button" className="outline-btn export-preview-close" onClick={onClose}>{L('Cerrar', 'Close')}</button>
        </div>
      </div>
    </div>
  );
}
