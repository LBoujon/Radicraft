import { useMemo, useState } from 'react';
import {
  ISOTOPE_ADDUCTS,
  buildIsotopePatternSvg,
  buildIsotopeProfile,
  calcAdductIsotopePattern,
  isotopePatternToCsv,
  parseFormulaCounts,
  type IsotopeAdductKey,
  type IsotopePeak,
} from '../chemistry/isotopePattern';
import { bi, type AppLang } from '../i18n';

interface Props {
  lang: AppLang;
  formula: string;
  onClose: () => void;
  onCopy?: (text: string, label: string) => void;
}

export function IsotopePatternModal({ lang, formula, onClose, onCopy }: Props) {
  const [adduct, setAdduct] = useState<IsotopeAdductKey>('MH+');
  const [plotMode, setPlotMode] = useState<'stick' | 'profile'>('stick');
  const [hovered, setHovered] = useState<IsotopePeak | null>(null);
  const [copied, setCopied] = useState(false);

  const counts = useMemo(() => parseFormulaCounts(formula), [formula]);
  const result = useMemo(
    () => calcAdductIsotopePattern(counts, adduct, { minRelPct: 0.25 }),
    [counts, adduct],
  );
  const peaks = result.peaks;

  const svgW = 500;
  const svgH = 200;
  const padL = 40;
  const padR = 16;
  const padT = 22;
  const padB = 34;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const minMz = peaks.length ? Math.floor(peaks[0].mz) - 0.8 : 0;
  const maxMz = peaks.length ? Math.ceil(peaks[peaks.length - 1].mz) + 0.8 : 10;
  const span = Math.max(2, maxMz - minMz);
  const xOf = (mz: number) => padL + ((mz - minMz) / span) * plotW;
  const yOf = (rel: number) => padT + plotH - (rel / 100) * plotH;

  const profilePath = useMemo(() => {
    if (plotMode !== 'profile' || !peaks.length) return '';
    const fwhm = result.adduct.charge > 1 ? 0.08 : 0.14;
    const pts = buildIsotopeProfile(peaks, minMz, maxMz, fwhm, 340);
    return pts
      .map((pt, i) => `${i === 0 ? 'M' : 'L'}${xOf(pt.mz).toFixed(1)},${yOf(pt.rel).toFixed(1)}`)
      .join(' ');
  }, [plotMode, peaks, minMz, maxMz, result.adduct.charge]);

  const firstMz = peaks[0]?.mz ?? 0;
  const peakTag = (mz: number) => {
    const shift = Math.round((mz - firstMz) * result.adduct.charge);
    return shift <= 0 ? 'M' : `M+${shift}`;
  };

  const handleCopyCsv = () => {
    const csv = isotopePatternToCsv(peaks, firstMz, result.adduct.charge);
    if (onCopy) {
      onCopy(csv, bi(lang, 'Tabla isotópica copiada (CSV)', 'Isotopic table copied (CSV)'));
    } else {
      void navigator.clipboard?.writeText(csv);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const safeSlug = () =>
    `${formula.replace(/[^a-zA-Z0-9]+/g, '') || 'molecule'}_${adduct}_${plotMode}`;

  const handleExportSvg = () => {
    if (!result.valid || !peaks.length) return;
    const svg = buildIsotopePatternSvg({ formula, result, plotMode });
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `isotope_${safeSlug()}.svg`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportPng = () => {
    if (!result.valid || !peaks.length) return;
    const svgWExp = 640;
    const svgHExp = 316;
    const scale = 4;
    const svg = buildIsotopePatternSvg({ formula, result, plotMode, width: svgWExp, height: svgHExp });
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = svgWExp * scale;
      canvas.height = svgHExp * scale;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0, svgWExp, svgHExp);
        canvas.toBlob((pngBlob) => {
          if (!pngBlob) return;
          const pngUrl = URL.createObjectURL(pngBlob);
          const a = document.createElement('a');
          a.href = pngUrl;
          a.download = `isotope_${safeSlug()}.png`;
          a.click();
          window.setTimeout(() => URL.revokeObjectURL(pngUrl), 1000);
        }, 'image/png');
      }
      URL.revokeObjectURL(url);
    };
    img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
  };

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

        <div className="isotope-toolbar">
          <div className="isotope-adducts" role="group" aria-label={bi(lang, 'Aducto / Ion', 'Adduct / Ion')}>
            {ISOTOPE_ADDUCTS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                className={adduct === opt.key ? 'active' : ''}
                onClick={() => { setAdduct(opt.key); setHovered(null); }}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div className="isotope-mode-seg" role="group">
            <button
              type="button"
              className={plotMode === 'stick' ? 'active' : ''}
              onClick={() => setPlotMode('stick')}
              title={bi(lang, 'Espectro de barras (centroides)', 'Stick / centroid spectrum')}
            >
              {bi(lang, 'Barras', 'Stick')}
            </button>
            <button
              type="button"
              className={plotMode === 'profile' ? 'active' : ''}
              onClick={() => setPlotMode('profile')}
              title={bi(lang, 'Perfil gaussiano simulado', 'Simulated Gaussian profile')}
            >
              {bi(lang, 'Perfil', 'Profile')}
            </button>
          </div>
        </div>

        {!result.valid || peaks.length === 0 ? (
          <p className="isotope-empty">
            {bi(
              lang,
              'No se pudo calcular el patrón isotópico para esta fórmula/aducto (comprueba si contiene H para [M−H]⁻ o elementos soportados).',
              'Could not compute isotopic pattern for this formula/adduct (check H availability for [M−H]⁻ or supported elements).',
            )}
          </p>
        ) : (
          <>
            <div className="isotope-summary">
              <div className="isotope-stat">
                <span>{bi(lang, 'Monoisotópica', 'Monoisotopic')}</span>
                <strong>{result.monoisotopicMz.toFixed(4)}</strong>
              </div>
              <div className="isotope-stat">
                <span>{bi(lang, 'Masa media (MW)', 'Average mass')}</span>
                <strong>{result.averageMz.toFixed(4)}</strong>
              </div>
              <div className="isotope-stat">
                <span>{bi(lang, 'Pico base (100%)', 'Base peak (100%)')}</span>
                <strong>{result.basePeakMz.toFixed(4)}</strong>
              </div>
            </div>

            <div className="isotope-hover-bar">
              {hovered
                ? `${peakTag(hovered.mz)} · m/z ${hovered.mz.toFixed(4)} · ${bi(lang, 'Rel.', 'Rel.')} ${hovered.rel.toFixed(2)}% · ${bi(lang, 'Abund.', 'Abund.')} ${(hovered.prob * 100).toFixed(2)}%`
                : bi(
                    lang,
                    `${result.adduct.label} (z = ${result.adduct.charge}) · pasa el cursor por un pico para ver detalles`,
                    `${result.adduct.label} (z = ${result.adduct.charge}) · hover a peak for details`,
                  )}
            </div>

            <svg className="isotope-svg" viewBox={`0 0 ${svgW} ${svgH}`} role="img" aria-label={`MS isotope pattern for ${formula} ${result.adduct.label}`}>
              <line x1={padL} y1={padT + plotH} x2={svgW - padR} y2={padT + plotH} stroke="currentColor" strokeOpacity={0.35} />
              <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="currentColor" strokeOpacity={0.25} />
              {[0, 50, 100].map((tick) => (
                <g key={tick}>
                  <line x1={padL - 4} y1={yOf(tick)} x2={svgW - padR} y2={yOf(tick)} stroke="currentColor" strokeOpacity={0.08} />
                  <text x={padL - 7} y={yOf(tick) + 3.5} textAnchor="end" fontSize="9.5" fill="currentColor" opacity={0.65}>{tick}</text>
                </g>
              ))}

              {plotMode === 'profile' && profilePath && (
                <path
                  d={profilePath}
                  fill="none"
                  stroke="var(--indigo)"
                  strokeWidth={1.8}
                  strokeLinejoin="round"
                />
              )}

              {peaks.map((p) => {
                const x = xOf(p.mz);
                const y = yOf(p.rel);
                const isActive = hovered?.mz === p.mz;
                return (
                  <g
                    key={p.mz}
                    onPointerEnter={() => setHovered(p)}
                    onPointerLeave={() => setHovered(null)}
                    style={{ cursor: 'pointer' }}
                  >
                    <rect x={x - 6} y={padT} width={12} height={plotH} fill="transparent" />
                    <line
                      x1={x}
                      y1={padT + plotH}
                      x2={x}
                      y2={y}
                      stroke="var(--indigo)"
                      strokeOpacity={plotMode === 'profile' ? (isActive ? 0.8 : 0.25) : 1}
                      strokeWidth={isActive ? 3.2 : 2.2}
                      strokeLinecap="round"
                    />
                    {(p.rel >= 5 || isActive) && (
                      <text
                        x={x}
                        y={y - 5}
                        textAnchor="middle"
                        fontSize={isActive ? '9.5' : '8.8'}
                        fontWeight={isActive ? 700 : 500}
                        fill="currentColor"
                        opacity={isActive ? 1 : 0.82}
                      >
                        {p.mz.toFixed(2)}
                      </text>
                    )}
                  </g>
                );
              })}

              <text x={(padL + svgW - padR) / 2} y={svgH - 8} textAnchor="middle" fontSize="10" fill="currentColor" opacity={0.75}>
                m/z ({result.adduct.label})
              </text>
            </svg>

            <div className="isotope-table-wrap">
              <table className="isotope-table">
                <thead>
                  <tr>
                    <th>{bi(lang, 'Pico', 'Peak')}</th>
                    <th>m/z</th>
                    <th>{bi(lang, 'Rel. (%)', 'Rel. (%)')}</th>
                    <th>{bi(lang, 'Abund. (%)', 'Abund. (%)')}</th>
                  </tr>
                </thead>
                <tbody>
                  {peaks.slice(0, 14).map((p) => (
                    <tr
                      key={p.mz}
                      className={hovered?.mz === p.mz ? 'active' : ''}
                      onPointerEnter={() => setHovered(p)}
                      onPointerLeave={() => setHovered(null)}
                    >
                      <td>{peakTag(p.mz)}</td>
                      <td>{p.mz.toFixed(4)}</td>
                      <td>{p.rel.toFixed(2)}</td>
                      <td>{(p.prob * 100).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {result.valid && peaks.length > 0 && (
          <div className="dialog-actions">
            <button type="button" className="outline-btn" onClick={handleCopyCsv}>
              {copied ? bi(lang, '✓ Copiado', '✓ Copied') : bi(lang, 'Copiar CSV', 'Copy CSV')}
            </button>
            <button type="button" className="outline-btn" onClick={handleExportSvg} title={bi(lang, 'Descargar gráfico vectorial (.svg)', 'Download vector plot (.svg)')}>
              {bi(lang, 'Exportar SVG', 'Export SVG')}
            </button>
            <button type="button" className="primary-btn" onClick={handleExportPng} title={bi(lang, 'Descargar gráfico en alta resolución (.png 4×)', 'Download high-res plot (.png 4×)')}>
              {bi(lang, 'Exportar PNG', 'Export PNG')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
