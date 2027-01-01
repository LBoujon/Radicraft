import type { Dispatch, SetStateAction } from 'react';
import type { MixtureComponent, MixturePredictionResult } from '../../chemistry/nmrMixture';
import type { NmrEngine, NmrNucleus, NmrPrediction, NmrSignal } from '../../chemistry/nmrPredictor';
import type { ParsedGiaoOutput } from '../../chemistry/nmrGiaoParser';
import { GIAO_REFERENCE_DEFAULTS } from '../../chemistry/nmrGiaoParser';
import type { ShiftComparisonMetrics } from '../../chemistry/nmrMetrics';
import { bi, type NmrModalLang } from './nmrModalUtils';

interface NmrBannersProps {
  lang: NmrModalLang;
  offlineMode: boolean;
  nucleus: NmrNucleus;
  effectiveEngine: NmrEngine;
  prediction: NmrPrediction | null;
  giaoError: string | null;
  giaoData: { filename: string; parsed: ParsedGiaoOutput } | null;
  giaoSignals: NmrSignal[];
  giaoMetrics: ShiftComparisonMetrics | null;
  giaoSigmaRef: number;
  giaoMode: 'replace' | 'overlay';
  mixtureMode: boolean;
  components: MixtureComponent[];
  mixtureResult: MixturePredictionResult | null;
  mixtureRatios: number[];
  onClearGiaoError: () => void;
  onSetGiaoSigmaRef: (val: number) => void;
  onSetGiaoMode: (mode: 'replace' | 'overlay') => void;
  onClearGiaoData: () => void;
  onSetMixtureRatios: Dispatch<SetStateAction<number[]>>;
  onRetryOnline: () => void;
}

export function NmrBanners({
  lang,
  offlineMode,
  nucleus,
  effectiveEngine,
  prediction,
  giaoError,
  giaoData,
  giaoSignals,
  giaoMetrics,
  giaoSigmaRef,
  giaoMode,
  mixtureMode,
  components,
  mixtureResult,
  mixtureRatios,
  onClearGiaoError,
  onSetGiaoSigmaRef,
  onSetGiaoMode,
  onClearGiaoData,
  onSetMixtureRatios,
  onRetryOnline,
}: NmrBannersProps) {
  return (
    <>
      {offlineMode && (
        <div className="nmr-banner info">
          <span>{bi(lang, 'Modo avión activo: usando predictor local (sin peticiones de red).', 'Airplane mode active: using local predictor (no network requests).')}</span>
        </div>
      )}
      {giaoError && (
        <div className="nmr-banner warn">
          <span>{giaoError}</span>
          <button type="button" onClick={onClearGiaoError}>×</button>
        </div>
      )}
      {giaoData && (
        <div className="nmr-banner info nmr-giao-bar">
          <span>
            <strong>GIAO ({giaoData.parsed.software === 'orca' ? 'ORCA' : 'Gaussian'})</strong>
            {' · '}{giaoData.filename}{' · '}
            {giaoSignals.length} {bi(lang, 'señales', 'signals')} ({nucleus})
            {giaoMetrics && (
              <span className="nmr-giao-metrics">
                {' · '}MAE {giaoMetrics.mae.toFixed(nucleus === '1H' ? 2 : 1)} · RMSE {giaoMetrics.rmse.toFixed(nucleus === '1H' ? 2 : 1)} · R² {giaoMetrics.rSquared.toFixed(4)}
              </span>
            )}
          </span>
          <div className="nmr-giao-controls">
            <label>
              <span>σ<sub>ref</sub> ({GIAO_REFERENCE_DEFAULTS[nucleus].refName}):</span>
              <input
                type="number"
                step="0.05"
                value={giaoSigmaRef}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  if (Number.isFinite(v)) onSetGiaoSigmaRef(v);
                }}
              />
            </label>
            <div className="nmr-seg">
              <button
                type="button"
                className={giaoMode === 'overlay' ? 'active' : ''}
                onClick={() => onSetGiaoMode('overlay')}
              >
                {bi(lang, 'Superponer', 'Overlay')}
              </button>
              <button
                type="button"
                className={giaoMode === 'replace' ? 'active' : ''}
                onClick={() => onSetGiaoMode('replace')}
              >
                {bi(lang, 'Solo GIAO', 'GIAO only')}
              </button>
            </div>
            <button type="button" onClick={onClearGiaoData}>
              {bi(lang, 'Quitar', 'Clear')}
            </button>
          </div>
        </div>
      )}
      {mixtureMode && components.length >= 2 && effectiveEngine === 'offline' && (
        <div className="nmr-mixture-bar">
          <span className="nmr-mix-title">{bi(lang, 'Crudo / Mezcla (% mol):', 'Crude / Mixture (mol %):')}</span>
          <div className="nmr-mix-list">
            {components.map((comp, idx) => {
              const frac = mixtureResult?.normalizedFractions[idx] ?? (1 / components.length);
              const pct = Math.round(frac * 100);
              return (
                <label key={comp.index} className="nmr-mix-row">
                  <i className="nmr-comp-dot" style={{ background: comp.color }} />
                  <span className="nmr-mix-formula">{comp.formula}</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={mixtureRatios[idx] ?? 50}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      onSetMixtureRatios((prev) => prev.map((r, i) => (i === idx ? val : r)));
                    }}
                  />
                  <span className="nmr-mix-pct">{pct}%</span>
                </label>
              );
            })}
          </div>
          <button
            type="button"
            className="nmr-link-btn"
            onClick={() => onSetMixtureRatios(components.map(() => Math.round(100 / components.length)))}
          >
            {bi(lang, 'Igualar', 'Equal')}
          </button>
        </div>
      )}
      {!offlineMode && prediction?.usedFallback && (
        <div className="nmr-banner warn">
          <span>
            {bi(
              lang,
              `No se pudo conectar con nmrdb.org (${prediction.fallbackReason ?? 'red'}). Mostrando predicción local aproximada.`,
              `Could not reach nmrdb.org (${prediction.fallbackReason ?? 'network'}). Showing approximate local prediction.`,
            )}
          </span>
          <button type="button" onClick={onRetryOnline}>
            {bi(lang, 'Reintentar', 'Retry')}
          </button>
        </div>
      )}
    </>
  );
}
