import type { NmrNucleus, NmrSignal } from '../../chemistry/nmrPredictor';
import { bi, confidenceLabel, sourceRuleLabel, type NmrModalLang } from './nmrModalUtils';

export interface NmrBreakdownPopoverState {
  signal: NmrSignal;
  x: number;
  y: number;
  pinned: boolean;
}

interface NmrBreakdownPopoverProps {
  lang: NmrModalLang;
  nucleus: NmrNucleus;
  popover: NmrBreakdownPopoverState;
  onClose: () => void;
}

export function NmrBreakdownPopover({
  lang,
  nucleus,
  popover,
  onClose,
}: NmrBreakdownPopoverProps) {
  const { signal, x, y, pinned } = popover;
  return (
    <div
      className={`nmr-breakdown-popover ${y < 0 ? 'above' : 'below'}`}
      style={{ left: `${x}px`, top: `${Math.abs(y)}px` }}
      role="dialog"
      aria-label={bi(lang, 'Protocolo de cálculo de desplazamiento', 'Shift calculation breakdown')}
    >
      <div className="nmr-breakdown-head">
        <div className="nmr-breakdown-title">
          <strong>δ {signal.delta.toFixed(nucleus === '1H' ? 2 : 1)} ppm</strong>
          {signal.confidence && (
            <span className={`nmr-conf-pill ${signal.confidence}`}>
              {confidenceLabel(signal.confidence, lang)}
            </span>
          )}
        </div>
        {pinned && (
          <button
            type="button"
            className="nmr-breakdown-close"
            onClick={onClose}
            aria-label={bi(lang, 'Cerrar desglose', 'Close breakdown')}
          >
            ×
          </button>
        )}
      </div>
      <div className="nmr-breakdown-source">
        {sourceRuleLabel(signal.sourceRule, lang)}
      </div>
      {signal.breakdown && signal.breakdown.length > 0 ? (
        <ul className="nmr-breakdown-list">
          {signal.breakdown.map((line, idx) => (
            <li key={idx}>{line}</li>
          ))}
        </ul>
      ) : (
        <div className="nmr-breakdown-empty">
          {bi(lang, 'Sin pasos adicionales disponibles.', 'No additional breakdown steps available.')}
        </div>
      )}
    </div>
  );
}
