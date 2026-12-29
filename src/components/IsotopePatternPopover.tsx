import { useMemo } from 'react';
import { calcIsotopePattern, parseFormulaCounts } from '../chemistry/isotopePattern';
import { bi, type AppLang } from '../i18n';

interface Props {
  lang: AppLang;
  formula: string;
  onClose: () => void;
}

export function IsotopePatternModal({ lang, formula, onClose }: Props) {
  const peaks = useMemo(() => calcIsotopePattern(parseFormulaCounts(formula), { minRelPct: 0.3 }), [formula]);
  const svgW = 460;
  const svgH = 190;
  const padL = 38;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const minMz = peaks.length ? Math.floor(peaks[0].mz) - 1 : 0;
  const maxMz = peaks.length ? Math.ceil(peaks[peaks.length - 1].mz) + 1 : 10;
  const span = Math.max(2, maxMz - minMz);
  const xOf = (mz: number) => padL + ((mz - minMz) / span) * plotW;
  const yOf = (rel: number) => padT + plotH - (rel / 100) * plotH;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="dialog isotope-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <div>
            <span className="eyebrow">{bi(lang, 'ESPECTROMETRÍA DE MASAS', 'MASS SPECTROMETRY')}</span>
            <h2>{bi(lang, `Patrón isotópico · ${formula}`, `Isotopic pattern · ${formula}`)}</h2>
          </div>
          <button type="button" onClick={onClose}>×</button>
        </div>

        {peaks.length === 0 ? (
          <p className="isotope-empty">
            {bi(
              lang,
              'No se pudo calcular el patrón isotópico para alguno de los elementos de esta fórmula.',
              'Could not compute isotopic pattern for one or more elements in this formula.',
            )}
          </p>
        ) : (
          <>
            <svg className="isotope-svg" viewBox={`0 0 ${svgW} ${svgH}`} role="img" aria-label={`MS isotope pattern for ${formula}`}>
              <line x1={padL} y1={padT + plotH} x2={svgW - padR} y2={padT + plotH} stroke="currentColor" strokeOpacity={0.35} />
              <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="currentColor" strokeOpacity={0.25} />
              {[0, 50, 100].map((tick) => (
                <g key={tick}>
                  <line x1={padL - 4} y1={yOf(tick)} x2={svgW - padR} y2={yOf(tick)} stroke="currentColor" strokeOpacity={0.08} />
                  <text x={padL - 7} y={yOf(tick) + 3.5} textAnchor="end" fontSize="9.5" fill="currentColor" opacity={0.65}>{tick}</text>
                </g>
              ))}
              {peaks.map((p) => {
                const x = xOf(p.mz);
                const y = yOf(p.rel);
                return (
                  <g key={p.mz}>
                    <line x1={x} y1={padT + plotH} x2={x} y2={y} stroke="var(--indigo)" strokeWidth={2.2} strokeLinecap="round" />
                    {p.rel >= 5 && (
                      <text x={x} y={y - 5} textAnchor="middle" fontSize="9" fill="currentColor" opacity={0.85}>
                        {p.mz.toFixed(2)}
                      </text>
                    )}
                  </g>
                );
              })}
              <text x={(padL + svgW - padR) / 2} y={svgH - 8} textAnchor="middle" fontSize="10" fill="currentColor" opacity={0.75}>
                m/z
              </text>
            </svg>

            <div className="isotope-table-wrap">
              <table className="isotope-table">
                <thead>
                  <tr>
                    <th>m/z</th>
                    <th>{bi(lang, 'Intensidad rel. (%)', 'Rel. intensity (%)')}</th>
                  </tr>
                </thead>
                <tbody>
                  {peaks.slice(0, 12).map((p) => (
                    <tr key={p.mz}>
                      <td>{p.mz.toFixed(4)}</td>
                      <td>{p.rel.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        <div className="dialog-actions">
          <button type="button" className="outline-btn" onClick={onClose}>
            {bi(lang, 'Cerrar', 'Close')}
          </button>
        </div>
      </div>
    </div>
  );
}
