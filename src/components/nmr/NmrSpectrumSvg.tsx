import type { PointerEvent as ReactPointerEvent, RefObject, WheelEvent as ReactWheelEvent } from 'react';
import type { NmrNucleus, NmrPrediction, NmrSignal } from '../../chemistry/nmrPredictor';
import type { C13DeptMode } from '../../chemistry/nmrSimulator';
import type { ParsedGiaoOutput } from '../../chemistry/nmrGiaoParser';
import {
  PAD_L,
  PAD_R,
  PAD_T,
  PLOT_H,
  PLOT_W,
  SVG_H,
  SVG_W,
  bi,
  formatTickLabel,
  type NmrModalLang,
} from './nmrModalUtils';

export interface NmrInsetBoxView {
  bx: number;
  by: number;
  bw: number;
  bh: number;
  innerL: number;
  innerR: number;
  innerB: number;
  baseY: number;
  label: string;
  path: string;
  ticks: Array<{ val: number; x: number; text: string }>;
  srcX1: number;
  srcX2: number;
}

interface NmrSpectrumSvgProps {
  lang: NmrModalLang;
  svgRef: RefObject<SVGSVGElement>;
  nucleus: NmrNucleus;
  c13DeptMode: C13DeptMode;
  frequency: number;
  loading: boolean;
  prediction: NmrPrediction | null;
  giaoData: { filename: string; parsed: ParsedGiaoOutput } | null;
  giaoMode: 'replace' | 'overlay';
  signals: NmrSignal[];
  totalIntegrated: number;
  monoStyle: boolean;
  rulerMode: boolean;
  rulerSpan: { startPpm: number; endPpm: number } | null;
  zoomRange: { min: number; max: number } | null;
  insetRange: { min: number; max: number } | null;
  insetBox: NmrInsetBoxView | null;
  insetDrag: boolean;
  dragSel: { startX: number; currentX: number } | null;
  showResidualMarker: boolean;
  residualPpm: number;
  solventAcsLabel: string;
  activeSignalIds: Set<string>;
  viewMin: number;
  viewMax: number;
  viewSpan: number;
  isDept135: boolean;
  deptBaseY: number;
  curvePath: string;
  integralPath: string;
  impurityOverlayPath: string;
  impurityMarkers: Array<{ label: string; ppm: number }> | null;
  giaoOverlayPath: string;
  peakLabels: Array<{ signal: NmrSignal; x: number; y: number; text: string }>;
  integralLabels: Array<{ id: string; x: number; text: string }>;
  ticks: { major: number[]; minor: number[] };
  xOfPpm: (ppm: number) => number;
  onToggleMono: (v: boolean) => void;
  onClearRuler: () => void;
  onPinInset: () => void;
  onResetZoom: () => void;
  onClearInset: () => void;
  onHoverSignal: (id: string | null) => void;
  onWheel: (e: ReactWheelEvent<SVGSVGElement>) => void;
  onPointerDown: (e: ReactPointerEvent<SVGSVGElement>) => void;
  onPointerMove: (e: ReactPointerEvent<SVGSVGElement>) => void;
  onPointerUp: () => void;
  onPointerLeave: () => void;
  onInsetPointerDown: (e: ReactPointerEvent<SVGGElement>) => void;
  onInsetResizePointerDown: (e: ReactPointerEvent<SVGElement>) => void;
}

export function NmrSpectrumSvg({
  lang,
  svgRef,
  nucleus,
  c13DeptMode,
  frequency,
  loading,
  prediction,
  giaoData,
  giaoMode,
  signals,
  totalIntegrated,
  monoStyle,
  rulerMode,
  rulerSpan,
  zoomRange,
  insetRange,
  insetBox,
  insetDrag,
  dragSel,
  showResidualMarker,
  residualPpm,
  solventAcsLabel,
  activeSignalIds,
  viewMin,
  viewMax,
  viewSpan,
  isDept135,
  deptBaseY,
  curvePath,
  integralPath,
  impurityOverlayPath,
  impurityMarkers,
  giaoOverlayPath,
  peakLabels,
  integralLabels,
  ticks,
  xOfPpm,
  onToggleMono,
  onClearRuler,
  onPinInset,
  onResetZoom,
  onClearInset,
  onHoverSignal,
  onWheel,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerLeave,
  onInsetPointerDown,
  onInsetResizePointerDown,
}: NmrSpectrumSvgProps) {
  return (
    <>
      <div className="nmr-spectrum-head">
        <span className="nmr-spectrum-meta">
          <strong>
            {nucleus === '1H'
              ? '¹H'
              : nucleus === '19F'
                ? '¹⁹F'
                : nucleus === '31P'
                  ? '³¹P{¹H}'
                  : c13DeptMode === 'dept135'
                    ? 'DEPT-135'
                    : c13DeptMode === 'dept90'
                      ? 'DEPT-90'
                      : '¹³C'}{' '}
            ({frequency} MHz)
          </strong>
          <span>·</span>
          <span
            title={
              prediction?.source === 'offline' && (prediction.hoseHits ?? 0) > 0
                ? bi(lang, `${prediction.hoseHits} señales refinadas con tabla HOSE`, `${prediction.hoseHits} signals matched via HOSE table`)
                : undefined
            }
          >
            {loading
              ? bi(lang, 'Calculando espectro…', 'Predicting spectrum…')
              : giaoData && giaoMode === 'replace'
                ? `GIAO DFT (${giaoData.parsed.software === 'orca' ? 'ORCA' : 'Gaussian'})`
                : prediction?.source === 'online'
                  ? 'nmrdb.org (Zakodium)'
                  : bi(lang, 'Predictor local (HOSE + reglas)', 'Local predictor (HOSE + rules)')}
          </span>
          <span>·</span>
          <span>{signals.length} {bi(lang, signals.length === 1 ? 'señal' : 'señales', signals.length === 1 ? 'signal' : 'signals')}</span>
          {signals.length > 0 && (
            <>
              <span>·</span>
              <span className="nmr-total-pill">
                {nucleus === '1H'
                  ? `Total: ${totalIntegrated} H`
                  : nucleus === '19F'
                    ? `Total: ${totalIntegrated} F`
                    : nucleus === '31P'
                      ? `Total: ${totalIntegrated} P`
                      : `Total: ${totalIntegrated} C`}
              </span>
            </>
          )}
        </span>
        <div className="nmr-spectrum-tools">
          <label
            className="nmr-check nmr-mono-check"
            title={bi(lang, 'Estilo monocromo ACS para figuras de publicación (pantalla y SVG/PNG)', 'Monochrome ACS journal style for publication figures (preview and SVG/PNG)')}
          >
            <input type="checkbox" checked={monoStyle} onChange={(e) => onToggleMono(e.target.checked)} />
            <span>{bi(lang, 'B/N', 'B/W')}</span>
          </label>
          <span className="nmr-zoom-hint">
            {rulerMode
              ? bi(lang, 'Arrastra para medir ΔHz', 'Drag to measure ΔHz')
              : bi(lang, 'Arrastra zoom · Shift+arrastra ΔHz', 'Drag zoom · Shift+drag ΔHz')}
          </span>
          {rulerSpan && (
            <button type="button" className="nmr-reset-btn" onClick={onClearRuler}>
              {bi(lang, 'Quitar regla', 'Clear ruler')}
            </button>
          )}
          {zoomRange && (
            <>
              <button
                type="button"
                className="nmr-inset-btn"
                title={bi(lang, 'Mostrar esta región ampliada como recuadro flotante en la figura completa y al exportar SVG/PNG', 'Pin this zoomed region as a floating inset on the full figure and in exported SVG/PNG')}
                onClick={onPinInset}
              >
                {bi(lang, 'Fijar recuadro', 'Pin inset')}
              </button>
              <button type="button" className="nmr-reset-btn" onClick={onResetZoom}>
                {bi(lang, 'Resetear zoom', 'Reset zoom')}
              </button>
            </>
          )}
          {insetRange && !zoomRange && (
            <button type="button" className="nmr-reset-btn" onClick={onClearInset}>
              {bi(lang, 'Quitar recuadro', 'Clear inset')}
            </button>
          )}
        </div>
      </div>

      <svg
        ref={svgRef}
        className={`nmr-svg ${monoStyle ? 'mono' : ''} ${rulerMode ? 'ruler-cursor' : ''}`}
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerLeave}
        onDoubleClick={onResetZoom}
      >
        <defs>
          <clipPath id="nmr-modal-plot-clip">
            <rect x={PAD_L} y={PAD_T} width={PLOT_W} height={PLOT_H} />
          </clipPath>
        </defs>

        <line className="nmr-baseline" x1={PAD_L} y1={PAD_T + PLOT_H} x2={SVG_W - PAD_R} y2={PAD_T + PLOT_H} />

        {showResidualMarker && (() => {
          const sx = xOfPpm(residualPpm);
          const label = `${solventAcsLabel} ${residualPpm.toFixed(2)}`;
          return (
            <g className="nmr-solvent-marker" pointerEvents="none">
              <line className="nmr-solvent-line" x1={sx} y1={PAD_T + 8} x2={sx} y2={PAD_T + PLOT_H} />
              <text className="nmr-solvent-label" x={sx} y={PAD_T + 4} textAnchor="middle">{label}</text>
            </g>
          );
        })()}

        {signals.map((s) => {
          if (!activeSignalIds.has(s.id)) return null;
          const cx = xOfPpm(s.delta);
          const halfW = Math.max(10, Math.min(28, (nucleus === '1H' ? 0.16 : 2.2) / viewSpan * PLOT_W));
          return (
            <rect
              key={`hl-${s.id}`}
              className="nmr-peak-band"
              x={Math.max(PAD_L, cx - halfW)}
              y={PAD_T}
              width={Math.min(SVG_W - PAD_R, cx + halfW) - Math.max(PAD_L, cx - halfW)}
              height={PLOT_H}
              rx={4}
            />
          );
        })}

        {integralPath && <path className="nmr-integral-curve" d={integralPath} fill="none" />}

        {isDept135 && (
          <line className="nmr-baseline" x1={PAD_L} y1={deptBaseY} x2={SVG_W - PAD_R} y2={deptBaseY} opacity={0.55} />
        )}

        {impurityOverlayPath && (
          <g clipPath="url(#nmr-modal-plot-clip)">
            <path className="nmr-impurity-curve" d={impurityOverlayPath} fill="none" />
          </g>
        )}
        {impurityMarkers && impurityMarkers.map((m, idx) => {
          if (m.ppm < viewMin || m.ppm > viewMax) return null;
          return (
            <text key={`imp-${m.label}-${idx}`} className="nmr-impurity-label" x={xOfPpm(m.ppm)} y={PAD_T + 10} textAnchor="middle">
              {m.label}
            </text>
          );
        })}

        {giaoOverlayPath && (
          <g clipPath="url(#nmr-modal-plot-clip)">
            <path className="nmr-giao-curve" d={giaoOverlayPath} fill="none" />
          </g>
        )}

        {curvePath && (
          <g clipPath="url(#nmr-modal-plot-clip)">
            <path className="nmr-curve" d={curvePath} fill="none" />
          </g>
        )}

        {peakLabels.map((pl) => (
          <g
            key={`lbl-${pl.signal.id}`}
            className={`nmr-peak-label ${activeSignalIds.has(pl.signal.id) ? 'active' : ''}`}
            onPointerEnter={() => onHoverSignal(pl.signal.id)}
          >
            <text x={pl.x} y={pl.y} textAnchor="middle">{pl.text}</text>
          </g>
        ))}

        {insetBox && (
          <>
            <rect
              className="nmr-inset-source"
              pointerEvents="none"
              x={insetBox.srcX1}
              y={PAD_T + PLOT_H - 18}
              width={Math.max(4, insetBox.srcX2 - insetBox.srcX1)}
              height={18}
            />
            <g className={`nmr-inset-group ${insetDrag ? 'dragging' : ''}`} onPointerDown={onInsetPointerDown}>
              <title>{bi(lang, 'Arrastra para mover el recuadro', 'Drag to move inset box')}</title>
              <rect className="nmr-inset-box" x={insetBox.bx} y={insetBox.by} width={insetBox.bw} height={insetBox.bh} rx={5} />
              <text className="nmr-inset-title" x={insetBox.bx + 8} y={insetBox.by + 11.5}>
                {`${bi(lang, 'Recuadro', 'Inset')} · ${insetBox.label}`}
              </text>
              <line className="nmr-baseline" x1={insetBox.innerL} y1={insetBox.baseY} x2={insetBox.innerR} y2={insetBox.baseY} opacity={isDept135 ? 0.55 : 1} />
              <path className="nmr-curve nmr-inset-curve" d={insetBox.path} fill="none" />
              {insetBox.ticks.map((t) => (
                <g key={`it-${t.val}`}>
                  <line className="nmr-tick" x1={t.x} y1={insetBox.innerB} x2={t.x} y2={insetBox.innerB + 3.5} />
                  <text className="nmr-inset-tick-label" x={t.x} y={insetBox.innerB + 12} textAnchor="middle">{t.text}</text>
                </g>
              ))}
              <g className="nmr-inset-resize-handle" onPointerDown={onInsetResizePointerDown}>
                <title>{bi(lang, 'Arrastra para cambiar el tamaño', 'Drag to resize')}</title>
                <rect x={insetBox.bx + insetBox.bw - 14} y={insetBox.by + insetBox.bh - 14} width={14} height={14} fill="transparent" />
                <path
                  d={`M${insetBox.bx + insetBox.bw - 9},${insetBox.by + insetBox.bh - 3} L${insetBox.bx + insetBox.bw - 3},${insetBox.by + insetBox.bh - 9} M${insetBox.bx + insetBox.bw - 5.5},${insetBox.by + insetBox.bh - 3} L${insetBox.bx + insetBox.bw - 3},${insetBox.by + insetBox.bh - 5.5}`}
                  stroke="currentColor"
                  strokeWidth="1.2"
                  strokeLinecap="round"
                />
              </g>
            </g>
          </>
        )}

        {integralLabels.map((il) => (
          <text key={`int-${il.id}`} className={`nmr-int-label ${activeSignalIds.has(il.id) ? 'active' : ''}`} x={il.x} y={PAD_T + PLOT_H + 34} textAnchor="middle">
            {il.text}
          </text>
        ))}

        {ticks.minor.map((t) => (
          <line key={`mt-${t}`} className="nmr-tick minor" x1={xOfPpm(t)} y1={PAD_T + PLOT_H} x2={xOfPpm(t)} y2={PAD_T + PLOT_H + 3.5} />
        ))}
        {ticks.major.map((t) => {
          const x = xOfPpm(t);
          return (
            <g key={`maj-${t}`}>
              <line className="nmr-tick" x1={x} y1={PAD_T + PLOT_H} x2={x} y2={PAD_T + PLOT_H + 6.5} />
              <text className="nmr-tick-label" x={x} y={PAD_T + PLOT_H + 20} textAnchor="middle">{formatTickLabel(t, viewSpan)}</text>
            </g>
          );
        })}

        <text className="nmr-axis-title" x={SVG_W - PAD_R} y={PAD_T + PLOT_H + 36} textAnchor="end">δ (ppm)</text>

        {dragSel && Math.abs(dragSel.currentX - dragSel.startX) > 4 && (
          <rect className="nmr-drag-rect" x={Math.min(dragSel.startX, dragSel.currentX)} y={PAD_T} width={Math.abs(dragSel.currentX - dragSel.startX)} height={PLOT_H} />
        )}

        {rulerSpan && (() => {
          const dPpm = Math.abs(rulerSpan.endPpm - rulerSpan.startPpm);
          const dHz = dPpm * frequency;
          if (dHz < 0.04) return null;
          const rx1 = Math.max(PAD_L, Math.min(SVG_W - PAD_R, xOfPpm(rulerSpan.startPpm)));
          const rx2 = Math.max(PAD_L, Math.min(SVG_W - PAD_R, xOfPpm(rulerSpan.endPpm)));
          const midX = Math.max(PAD_L + 78, Math.min(SVG_W - PAD_R - 78, (rx1 + rx2) / 2));
          const barY = PAD_T + 20;
          const label = `Δδ = ${dPpm.toFixed(nucleus === '1H' ? 3 : 2)} ppm · J = ${dHz.toFixed(1)} Hz`;
          const pillW = Math.max(136, label.length * 6.1 + 14);
          return (
            <g className="nmr-ruler-group" pointerEvents="none">
              <line className="nmr-ruler-guide" x1={rx1} y1={barY} x2={rx1} y2={PAD_T + PLOT_H} />
              <line className="nmr-ruler-guide" x1={rx2} y1={barY} x2={rx2} y2={PAD_T + PLOT_H} />
              <line className="nmr-ruler-bar" x1={rx1} y1={barY} x2={rx2} y2={barY} />
              <line className="nmr-ruler-bar" x1={rx1} y1={barY - 5} x2={rx1} y2={barY + 5} />
              <line className="nmr-ruler-bar" x1={rx2} y1={barY - 5} x2={rx2} y2={barY + 5} />
              <rect className="nmr-ruler-pill" x={midX - pillW / 2} y={barY - 17} width={pillW} height={16} rx={4} />
              <text className="nmr-ruler-label" x={midX} y={barY - 6} textAnchor="middle">{label}</text>
            </g>
          );
        })()}

        {!loading && signals.length === 0 && (
          <text className="nmr-empty-text" x={SVG_W / 2} y={PAD_T + PLOT_H / 2} textAnchor="middle">
            {nucleus === '1H'
              ? bi(lang, 'No se detectaron protones (H) en esta estructura.', 'No protons (H) detected in this structure.')
              : nucleus === '19F'
                ? bi(lang, 'No se detectaron átomos de flúor (F) en esta estructura.', 'No fluorine (F) atoms detected in this structure.')
                : nucleus === '31P'
                  ? bi(lang, 'No se detectaron átomos de fósforo (P) en esta estructura.', 'No phosphorus (P) atoms detected in this structure.')
                  : bi(lang, 'No se detectaron carbonos (C) en esta estructura.', 'No carbons (C) detected in this structure.')}
          </text>
        )}
      </svg>
    </>
  );
}
