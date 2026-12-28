import { useMemo, useState } from 'react';
import type { Atom3D } from '../types';
import type { CompChemOutputAnalysis, VibrationalModeEntry } from '../parsers/compChemParser';
import { EditableNumber } from './EditableNumber';
import { type AppLang, bi } from '../i18n';

type Props = {
  lang?: AppLang;
  analysis: CompChemOutputAnalysis;
  filename: string;
  onDownloadSvg: (filename: string, svgText: string) => void;
  onCreateJablonski?: (states: Array<{ label: string; energyEv: number; nm: number; osc: number }>) => void;
  onAnimateMode?: (atoms: Atom3D[], mode: VibrationalModeEntry) => void;
  onClose: () => void;
};

export function CompChemResultsModal({
  lang = 'es',
  analysis,
  filename,
  onDownloadSvg,
  onCreateJablonski,
  onAnimateMode,
  onClose,
}: Props) {
  const hasIr = analysis.frequencies.length > 0;
  const hasUv = analysis.tddftStates.length > 0;
  const hasNmr = analysis.nmrShieldings.length > 0;
  const [tab, setTab] = useState<'summary' | 'ir' | 'uv' | 'nmr'>(
    hasUv ? 'uv' : hasIr ? 'ir' : hasNmr ? 'nmr' : 'summary',
  );
  const [irFwhm, setIrFwhm] = useState(28);
  const [uvFwhmEv, setUvFwhmEv] = useState(0.30);

  // NMR state (1H vs 13C + adjustable TMS isotropic reference)
  const has1H = analysis.nmrShieldings.some((s) => s.element === 'H');
  const has13C = analysis.nmrShieldings.some((s) => s.element === 'C');
  const [nmrNucleus, setNmrNucleus] = useState<'H' | 'C'>(has1H ? 'H' : 'C');
  const [tmsPreset, setTmsPreset] = useState('b3lyp_6311gdp');
  const [tmsRefH, setTmsRefH] = useState(31.88);
  const [tmsRefC, setTmsRefC] = useState(182.47);
  const TMS_PRESETS: Array<{ id: string; label: string; h: number; c: number }> = [
    { id: 'b3lyp_6311gdp', label: 'B3LYP/6-311+G(2d,p)', h: 31.88, c: 182.47 },
    { id: 'mpw1pw91_6311gdp', label: 'mPW1PW91/6-311+G(2d,p)', h: 31.78, c: 186.37 },
    { id: 'pbe0_def2tzvp', label: 'PBE0/def2-TZVP', h: 31.75, c: 189.20 },
    { id: 'wb97xd_def2tzvp', label: 'ωB97X-D/def2-TZVP', h: 31.80, c: 187.50 },
  ];
  const [nmrWidthPpm, setNmrWidthPpm] = useState(0.08);

  // Build broadened IR spectrum path (4000 -> 400 cm^-1)
  const irSpectrum = useMemo(() => {
    if (!hasIr) return null;
    const W = 560, H = 210, padL = 44, padR = 16, padT = 16, padB = 34;
    const minW = 400, maxW = 4000, samples = 360;
    const gamma = Math.max(4, irFwhm / 2);
    const pts: Array<{ w: number; val: number }> = [];
    let maxVal = 1e-6;
    for (let i = 0; i <= samples; i += 1) {
      const w = maxW - (i / samples) * (maxW - minW);
      let sum = 0;
      for (const f of analysis.frequencies) {
        if (f.freq <= 0) continue;
        const dw = w - f.freq;
        sum += (f.intensity * (gamma * gamma)) / (dw * dw + gamma * gamma);
      }
      if (sum > maxVal) maxVal = sum;
      pts.push({ w, val: sum });
    }
    const mapX = (w: number) => padL + ((maxW - w) / (maxW - minW)) * (W - padL - padR);
    const mapY = (v: number) => padT + (v / maxVal) * (H - padT - padB);
    const d = pts.map((pt, i) => `${i === 0 ? 'M' : 'L'}${mapX(pt.w).toFixed(1)} ${mapY(pt.val).toFixed(1)}`).join(' ');
    return { W, H, padL, padR, padT, padB, d, ticks: [4000, 3500, 3000, 2500, 2000, 1500, 1000, 500], mapX };
  }, [analysis.frequencies, hasIr, irFwhm]);

  // Build broadened UV-Vis spectrum path (nm)
  const uvSpectrum = useMemo(() => {
    if (!hasUv) return null;
    const W = 560, H = 210, padL = 44, padR = 16, padT = 18, padB = 34;
    const nms = analysis.tddftStates.map((s) => s.nm).filter((v) => v > 50 && v < 1500);
    const minNm = Math.max(120, Math.floor(((nms.length ? Math.min(...nms) : 200) - 60) / 50) * 50);
    const maxNm = Math.min(1100, Math.ceil(((nms.length ? Math.max(...nms) : 500) + 80) / 50) * 50);
    const span = Math.max(100, maxNm - minNm);
    const sigmaEv = Math.max(0.04, uvFwhmEv / 2.355);
    const samples = 320;
    const pts: Array<{ nm: number; val: number }> = [];
    let maxVal = 1e-6;
    for (let i = 0; i <= samples; i += 1) {
      const nm = minNm + (i / samples) * span;
      const ePoint = 1239.84193 / nm;
      let sum = 0;
      for (const s of analysis.tddftStates) {
        const diffEv = ePoint - s.energyEv;
        sum += s.osc * Math.exp(-(diffEv * diffEv) / (2 * sigmaEv * sigmaEv));
      }
      if (sum > maxVal) maxVal = sum;
      pts.push({ nm, val: sum });
    }
    const mapX = (nm: number) => padL + ((nm - minNm) / span) * (W - padL - padR);
    const mapY = (v: number) => H - padB - (v / maxVal) * (H - padT - padB);
    const d = pts.map((pt, i) => `${i === 0 ? 'M' : 'L'}${mapX(pt.nm).toFixed(1)} ${mapY(pt.val).toFixed(1)}`).join(' ');
    const sticks = analysis.tddftStates.map((s) => ({
      x: mapX(s.nm),
      y: mapY(s.osc),
      y0: H - padB,
      ...s,
    }));
    const tickStep = span > 450 ? 100 : 50;
    const ticks: number[] = [];
    for (let t = Math.ceil(minNm / tickStep) * tickStep; t <= maxNm; t += tickStep) ticks.push(t);
    return { W, H, padL, padR, padT, padB, d, sticks, ticks, mapX };
  }, [analysis.tddftStates, hasUv, uvFwhmEv]);

  // Build GIAO NMR spectrum (1H: 12 -> 0 ppm, 13C: 220 -> 0 ppm)
  const nmrSpectrum = useMemo(() => {
    if (!hasNmr) return null;
    const ref = nmrNucleus === 'H' ? tmsRefH : tmsRefC;
    const entries = analysis.nmrShieldings
      .filter((s) => s.element === nmrNucleus)
      .map((s) => ({ ...s, delta: ref - s.isotropic }));
    const W = 560, H = 210, padL = 36, padR = 20, padT = 18, padB = 34;
    const minPpm = nmrNucleus === 'H' ? -0.5 : -5;
    const maxPpm = nmrNucleus === 'H'
      ? Math.max(11, Math.ceil(Math.max(0, ...entries.map((e) => e.delta)) + 1))
      : Math.max(220, Math.ceil((Math.max(0, ...entries.map((e) => e.delta)) + 15) / 20) * 20);
    const gamma = nmrNucleus === 'H' ? Math.max(0.02, nmrWidthPpm) : Math.max(0.4, nmrWidthPpm * 12);
    const samples = 420;
    const pts: Array<{ ppm: number; val: number }> = [];
    let maxVal = 1e-6;
    for (let i = 0; i <= samples; i += 1) {
      const ppm = maxPpm - (i / samples) * (maxPpm - minPpm);
      let sum = 0;
      for (const e of entries) {
        const dp = ppm - e.delta;
        sum += (gamma * gamma) / (dp * dp + gamma * gamma);
      }
      if (sum > maxVal) maxVal = sum;
      pts.push({ ppm, val: sum });
    }
    const mapX = (ppm: number) => padL + ((maxPpm - ppm) / (maxPpm - minPpm)) * (W - padL - padR);
    const mapY = (v: number) => H - padB - (v / maxVal) * (H - padT - padB);
    const d = pts.map((pt, i) => `${i === 0 ? 'M' : 'L'}${mapX(pt.ppm).toFixed(1)} ${mapY(pt.val).toFixed(1)}`).join(' ');
    const step = nmrNucleus === 'H' ? 1 : 20;
    const ticks: number[] = [];
    for (let t = Math.floor(maxPpm / step) * step; t >= 0; t -= step) ticks.push(t);
    return { W, H, padL, padR, padT, padB, d, ticks, entries, mapX };
  }, [analysis.nmrShieldings, hasNmr, nmrNucleus, tmsRefH, tmsRefC, nmrWidthPpm]);

  const exportIrSvg = () => {
    if (!irSpectrum) return;
    const xLabel = bi(lang, 'Número de onda (cm⁻¹)', 'Wavenumber (cm⁻¹)');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${irSpectrum.W} ${irSpectrum.H}" width="${irSpectrum.W}" height="${irSpectrum.H}"><rect width="100%" height="100%" fill="#ffffff"/><line x1="${irSpectrum.padL}" y1="${irSpectrum.H - irSpectrum.padB}" x2="${irSpectrum.W - irSpectrum.padR}" y2="${irSpectrum.H - irSpectrum.padB}" stroke="#334155" stroke-width="1.2"/><path d="${irSpectrum.d}" fill="none" stroke="#4f46e5" stroke-width="1.8"/>${irSpectrum.ticks.map((t) => `<text x="${irSpectrum.mapX(t).toFixed(1)}" y="${irSpectrum.H - 14}" text-anchor="middle" font-family="Arial" font-size="10" fill="#475569">${t}</text>`).join('')}<text x="${irSpectrum.W / 2}" y="${irSpectrum.H - 2}" text-anchor="middle" font-family="Arial" font-size="10.5" font-weight="700" fill="#1e293b">${xLabel}</text></svg>`;
    onDownloadSvg(`${filename.replace(/\.[^.]+$/, '')}_IR.svg`, svg);
  };

  const exportUvSvg = () => {
    if (!uvSpectrum) return;
    const xLabel = bi(lang, 'Longitud de onda (nm)', 'Wavelength (nm)');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${uvSpectrum.W} ${uvSpectrum.H}" width="${uvSpectrum.W}" height="${uvSpectrum.H}"><rect width="100%" height="100%" fill="#ffffff"/><line x1="${uvSpectrum.padL}" y1="${uvSpectrum.H - uvSpectrum.padB}" x2="${uvSpectrum.W - uvSpectrum.padR}" y2="${uvSpectrum.H - uvSpectrum.padB}" stroke="#334155" stroke-width="1.2"/>${uvSpectrum.sticks.map((s) => `<line x1="${s.x.toFixed(1)}" y1="${s.y0}" x2="${s.x.toFixed(1)}" y2="${s.y.toFixed(1)}" stroke="#f43f5e" stroke-width="1.4" opacity="0.65"/>`).join('')}<path d="${uvSpectrum.d}" fill="none" stroke="#4f46e5" stroke-width="1.9"/>${uvSpectrum.ticks.map((t) => `<text x="${uvSpectrum.mapX(t).toFixed(1)}" y="${uvSpectrum.H - 14}" text-anchor="middle" font-family="Arial" font-size="10" fill="#475569">${t}</text>`).join('')}<text x="${uvSpectrum.W / 2}" y="${uvSpectrum.H - 2}" text-anchor="middle" font-family="Arial" font-size="10.5" font-weight="700" fill="#1e293b">${xLabel}</text></svg>`;
    onDownloadSvg(`${filename.replace(/\.[^.]+$/, '')}_UVVis.svg`, svg);
  };

  const exportNmrSvg = () => {
    if (!nmrSpectrum) return;
    const xLabel = `δ ${nmrNucleus === 'H' ? '¹H' : '¹³C'} (ppm)`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${nmrSpectrum.W} ${nmrSpectrum.H}" width="${nmrSpectrum.W}" height="${nmrSpectrum.H}"><rect width="100%" height="100%" fill="#ffffff"/><line x1="${nmrSpectrum.padL}" y1="${nmrSpectrum.H - nmrSpectrum.padB}" x2="${nmrSpectrum.W - nmrSpectrum.padR}" y2="${nmrSpectrum.H - nmrSpectrum.padB}" stroke="#334155" stroke-width="1.2"/><path d="${nmrSpectrum.d}" fill="none" stroke="#0ea5e9" stroke-width="1.8"/>${nmrSpectrum.ticks.map((t) => `<text x="${nmrSpectrum.mapX(t).toFixed(1)}" y="${nmrSpectrum.H - 14}" text-anchor="middle" font-family="Arial" font-size="9.5" fill="#475569">${t}</text>`).join('')}<text x="${nmrSpectrum.W / 2}" y="${nmrSpectrum.H - 2}" text-anchor="middle" font-family="Arial" font-size="10.5" font-weight="700" fill="#1e293b">${xLabel}</text></svg>`;
    onDownloadSvg(`${filename.replace(/\.[^.]+$/, '')}_${nmrNucleus === 'H' ? '1H' : '13C'}_NMR.svg`, svg);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="dialog settings-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <div>
            <span className="eyebrow">{bi(lang, `ANALIZADOR COMPUTACIONAL · ${analysis.program.toUpperCase()}`, `COMPUTATIONAL ANALYZER · ${analysis.program.toUpperCase()}`)}</span>
            <h2>{filename}</h2>
          </div>
          <button onClick={onClose}>×</button>
        </div>

        <div className="settings-tabs" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
          <button type="button" className={tab === 'summary' ? 'active' : ''} onClick={() => setTab('summary')}>{bi(lang, 'Resumen SCF', 'SCF Summary')}</button>
          <button type="button" className={tab === 'ir' ? 'active' : ''} onClick={() => setTab('ir')} disabled={!hasIr}>{bi(lang, `IR / Modos (${analysis.frequencies.length})`, `IR / Modes (${analysis.frequencies.length})`)}</button>
          <button type="button" className={tab === 'uv' ? 'active' : ''} onClick={() => setTab('uv')} disabled={!hasUv}>UV-Vis ({analysis.tddftStates.length})</button>
          <button type="button" className={tab === 'nmr' ? 'active' : ''} onClick={() => setTab('nmr')} disabled={!hasNmr}>RMN / NMR ({analysis.nmrShieldings.length})</button>
        </div>

        <div className="settings-body">
          {tab === 'summary' && (
            <div className="settings-grid">
              <div className="cc-res-cards">
                <div className="settings-card">
                  <span className="eyebrow">{bi(lang, 'ENERGÍA ELECTRÓNICA (SCF)', 'ELECTRONIC ENERGY (SCF)')}</span>
                  <strong>{analysis.scfEnergyHartree !== undefined ? `${analysis.scfEnergyHartree.toFixed(6)} Eh` : bi(lang, 'No encontrada', 'Not found')}</strong>
                  {analysis.scfEnergyHartree !== undefined && <small>{(analysis.scfEnergyHartree * 627.5095).toFixed(2)} kcal/mol</small>}
                </div>
                <div className="settings-card">
                  <span className="eyebrow">{bi(lang, 'ENERGÍA LIBRE DE GIBBS / ZPE', 'GIBBS FREE ENERGY / ZPE')}</span>
                  <strong>{analysis.gibbsHartree !== undefined ? `${analysis.gibbsHartree.toFixed(6)} Eh` : analysis.zpeHartree !== undefined ? `ZPE: ${analysis.zpeHartree.toFixed(6)} Eh` : '—'}</strong>
                  <small>{analysis.converged === true ? bi(lang, '✓ Terminación normal', '✓ Normal termination') : analysis.converged === false ? bi(lang, '⚠ Convergencia incompleta', '⚠ Incomplete convergence') : bi(lang, 'Estado no especificado', 'Status unspecified')}</small>
                </div>
                <div className="settings-card">
                  <span className="eyebrow">{bi(lang, 'NATURALEZA DEL PUNTO ESTACIONARIO', 'STATIONARY POINT NATURE')}</span>
                  <strong>
                    {analysis.frequencies.length === 0
                      ? bi(lang, 'Sin cálculo Freq', 'No Freq job')
                      : analysis.imaginaryCount === 0
                        ? bi(lang, '✓ Mínimo verdadero (0 imag.)', '✓ True minimum (0 imag.)')
                        : analysis.imaginaryCount === 1
                          ? bi(lang, '⚡ Estado de transición TS‡ (1 imag.)', '⚡ Transition state TS‡ (1 imag.)')
                          : bi(lang, `⚠ ${analysis.imaginaryCount} frecuencias imaginarias`, `⚠ ${analysis.imaginaryCount} imaginary frequencies`)}
                  </strong>
                  <small>{analysis.frequencies.length} {bi(lang, 'modos vibracionales', 'vibrational modes')}</small>
                </div>
                <div className="settings-card">
                  <span className="eyebrow">{bi(lang, 'GAP HOMO–LUMO / RMN', 'HOMO–LUMO GAP / NMR')}</span>
                  <strong>{analysis.homoLumoGapEv !== undefined ? `${analysis.homoLumoGapEv.toFixed(2)} eV` : hasNmr ? `${analysis.nmrShieldings.length} GIAO` : '—'}</strong>
                  <small>
                    {analysis.tddftStates.length
                      ? bi(lang, `${analysis.tddftStates.length} estados TD-DFT`, `${analysis.tddftStates.length} TD-DFT states`)
                      : hasNmr
                        ? bi(lang, 'Tensores RMN detectados', 'NMR shieldings detected')
                        : bi(lang, 'Sin bloque TD-DFT', 'No TD-DFT block')}
                  </small>
                </div>
              </div>
            </div>
          )}

          {tab === 'ir' && irSpectrum && (
            <div className="settings-grid">
              <div className="settings-card">
                <div className="settings-row-between">
                  <span className="settings-card-title">{bi(lang, 'Espectro IR calculado (cm⁻¹)', 'Computed IR Spectrum (cm⁻¹)')}</span>
                  <span>FWHM: <EditableNumber lang={lang} value={irFwhm} min={4} max={120} suffix=" cm⁻¹" onChange={setIrFwhm} /></span>
                </div>
                <input type="range" min={6} max={80} step={2} value={irFwhm} onChange={(e) => setIrFwhm(Number(e.target.value))} />
                <svg viewBox={`0 0 ${irSpectrum.W} ${irSpectrum.H}`} width="100%" className="spectrum-svg">
                  <line x1={irSpectrum.padL} y1={irSpectrum.H - irSpectrum.padB} x2={irSpectrum.W - irSpectrum.padR} y2={irSpectrum.H - irSpectrum.padB} stroke="currentColor" strokeOpacity="0.3" />
                  <path d={irSpectrum.d} fill="none" stroke="#6366f1" strokeWidth="1.9" />
                  {irSpectrum.ticks.map((t) => (
                    <text key={t} x={irSpectrum.mapX(t)} y={irSpectrum.H - 14} textAnchor="middle" fontSize="10" fill="currentColor" opacity="0.65">{t}</text>
                  ))}
                  <text x={irSpectrum.W / 2} y={irSpectrum.H - 2} textAnchor="middle" fontSize="10" fill="currentColor" opacity="0.7">{bi(lang, 'Número de onda (cm⁻¹)', 'Wavenumber (cm⁻¹)')}</text>
                </svg>
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 6 }}>
                  <button type="button" className="outline-btn" style={{ height: 30 }} onClick={exportIrSvg}>{bi(lang, 'Exportar IR (SVG)', 'Export IR (SVG)')}</button>
                </div>
              </div>
              <div className="settings-card">
                <div className="settings-card-title">{bi(lang, `Modos normales (${analysis.frequencies.length})`, `Normal modes (${analysis.frequencies.length})`)}</div>
                <div className="cc-table-scroll">
                  <table className="cc-mini-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>{bi(lang, 'Frecuencia (cm⁻¹)', 'Frequency (cm⁻¹)')}</th>
                        <th>{bi(lang, 'Intensidad', 'Intensity')}</th>
                        {onAnimateMode && analysis.atoms3D && <th>3D</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {analysis.frequencies.map((f, i) => {
                        const canAnim = Boolean(onAnimateMode && analysis.atoms3D && f.displacements && f.displacements.length === analysis.atoms3D.length);
                        return (
                          <tr key={i} className={f.freq < 0 ? 'imag-row' : ''}>
                            <td>{i + 1}</td>
                            <td>{f.freq < 0 ? `⚡ ${Math.abs(f.freq).toFixed(1)} i` : f.freq.toFixed(1)}</td>
                            <td>{f.intensity.toFixed(1)}</td>
                            {onAnimateMode && analysis.atoms3D && (
                              <td>
                                {canAnim ? (
                                  <button
                                    type="button"
                                    className="outline-btn"
                                    style={{ height: 22, padding: '0 7px', fontSize: 10.5, borderColor: f.freq < 0 ? '#f43f5e' : undefined, color: f.freq < 0 ? '#f43f5e' : undefined }}
                                    onClick={() => onAnimateMode(analysis.atoms3D!, f)}
                                  >
                                    ▶ {bi(lang, 'Animar', 'Animate')}
                                  </button>
                                ) : '—'}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {tab === 'uv' && uvSpectrum && (
            <div className="settings-grid">
              <div className="settings-card">
                <div className="settings-row-between">
                  <span className="settings-card-title">{bi(lang, 'Espectro UV-Vis calculado (TD-DFT)', 'Computed UV-Vis Spectrum (TD-DFT)')}</span>
                  <span>{bi(lang, 'Ensanchamiento:', 'Broadening:')} <EditableNumber lang={lang} value={uvFwhmEv} min={0.08} max={1.0} step={0.02} decimals={2} suffix=" eV" onChange={setUvFwhmEv} /></span>
                </div>
                <input type="range" min={0.10} max={0.80} step={0.02} value={uvFwhmEv} onChange={(e) => setUvFwhmEv(Number(e.target.value))} />
                <svg viewBox={`0 0 ${uvSpectrum.W} ${uvSpectrum.H}`} width="100%" className="spectrum-svg">
                  <line x1={uvSpectrum.padL} y1={uvSpectrum.H - uvSpectrum.padB} x2={uvSpectrum.W - uvSpectrum.padR} y2={uvSpectrum.H - uvSpectrum.padB} stroke="currentColor" strokeOpacity="0.3" />
                  {uvSpectrum.sticks.map((s, i) => (
                    <line key={i} x1={s.x} y1={s.y0} x2={s.x} y2={s.y} stroke="#f43f5e" strokeWidth="1.5" opacity="0.65" />
                  ))}
                  <path d={uvSpectrum.d} fill="none" stroke="#6366f1" strokeWidth="2" />
                  {uvSpectrum.ticks.map((t) => (
                    <text key={t} x={uvSpectrum.mapX(t)} y={uvSpectrum.H - 14} textAnchor="middle" fontSize="10" fill="currentColor" opacity="0.65">{t}</text>
                  ))}
                  <text x={uvSpectrum.W / 2} y={uvSpectrum.H - 2} textAnchor="middle" fontSize="10" fill="currentColor" opacity="0.7">{bi(lang, 'Longitud de onda (nm)', 'Wavelength (nm)')}</text>
                </svg>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                  {onCreateJablonski && (
                    <button
                      type="button"
                      className="outline-btn"
                      style={{ height: 30 }}
                      onClick={() => onCreateJablonski(analysis.tddftStates.slice(0, 4))}
                    >
                      {bi(lang, '✦ Insertar Jablonski con estos estados', '✦ Insert Jablonski from these states')}
                    </button>
                  )}
                  <button type="button" className="outline-btn" style={{ height: 30 }} onClick={exportUvSvg}>{bi(lang, 'Exportar UV-Vis (SVG)', 'Export UV-Vis (SVG)')}</button>
                </div>
              </div>
              <div className="settings-card">
                <div className="settings-card-title">{bi(lang, 'Transiciones electrónicas', 'Electronic transitions')}</div>
                <div className="cc-table-scroll">
                  <table className="cc-mini-table">
                    <thead><tr><th>{bi(lang, 'Estado', 'State')}</th><th>{bi(lang, 'Energía (eV)', 'Energy (eV)')}</th><th>λ (nm)</th><th>f (osc.)</th></tr></thead>
                    <tbody>
                      {analysis.tddftStates.slice(0, 20).map((s, i) => (
                        <tr key={i}>
                          <td>{s.label}</td>
                          <td>{s.energyEv.toFixed(2)}</td>
                          <td>{s.nm.toFixed(1)}</td>
                          <td>{s.osc.toFixed(4)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {tab === 'nmr' && nmrSpectrum && (
            <div className="settings-grid">
              <div className="settings-card">
                <div className="settings-row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <div className="gp-chips">
                    <button type="button" className={nmrNucleus === 'H' ? 'active' : ''} disabled={!has1H} onClick={() => setNmrNucleus('H')}>¹H RMN</button>
                    <button type="button" className={nmrNucleus === 'C' ? 'active' : ''} disabled={!has13C} onClick={() => setNmrNucleus('C')}>¹³C RMN</button>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12, flexWrap: 'wrap' }}>
                    <select
                      className="text-input"
                      style={{ height: 26, fontSize: 11.5, width: 'auto', padding: '0 6px' }}
                      value={tmsPreset}
                      onChange={(e) => {
                        const val = e.target.value;
                        setTmsPreset(val);
                        const pr = TMS_PRESETS.find((p) => p.id === val);
                        if (pr) { setTmsRefH(pr.h); setTmsRefC(pr.c); }
                      }}
                    >
                      {TMS_PRESETS.map((p) => <option key={p.id} value={p.id}>TMS: {p.label}</option>)}
                      <option value="custom">{bi(lang, 'TMS: Personalizado', 'TMS: Custom')}</option>
                    </select>
                    <span>
                      σ<sub>ref</sub>(TMS):{' '}
                      {nmrNucleus === 'H' ? (
                        <EditableNumber lang={lang} value={tmsRefH} min={20} max={45} step={0.1} decimals={2} suffix=" ppm" onChange={(v) => { setTmsRefH(v); setTmsPreset('custom'); }} />
                      ) : (
                        <EditableNumber lang={lang} value={tmsRefC} min={150} max={220} step={0.2} decimals={2} suffix=" ppm" onChange={(v) => { setTmsRefC(v); setTmsPreset('custom'); }} />
                      )}
                    </span>
                    <span>
                      {bi(lang, 'Anchura:', 'Width:')}{' '}
                      <EditableNumber lang={lang} value={nmrWidthPpm} min={0.02} max={0.5} step={0.02} decimals={2} onChange={setNmrWidthPpm} />
                    </span>
                  </div>
                </div>
                <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 6 }}>
                  {bi(
                    lang,
                    '⚠ Nota: σ_ref(TMS) depende del funcional, conjunto de base y disolvente. Para precisión de publicación, calcula el TMS al mismo nivel de teoría e introduce su σ_iso.',
                    '⚠ Note: σ_ref(TMS) depends on functional, basis set, and solvent model. For publication accuracy, compute TMS at the exact same level of theory and enter its σ_iso.',
                  )}
                </div>
                <svg viewBox={`0 0 ${nmrSpectrum.W} ${nmrSpectrum.H}`} width="100%" className="spectrum-svg" style={{ marginTop: 8 }}>
                  <line x1={nmrSpectrum.padL} y1={nmrSpectrum.H - nmrSpectrum.padB} x2={nmrSpectrum.W - nmrSpectrum.padR} y2={nmrSpectrum.H - nmrSpectrum.padB} stroke="currentColor" strokeOpacity="0.3" />
                  <path d={nmrSpectrum.d} fill="none" stroke="#0ea5e9" strokeWidth="1.9" />
                  {nmrSpectrum.ticks.map((t) => (
                    <text key={t} x={nmrSpectrum.mapX(t)} y={nmrSpectrum.H - 14} textAnchor="middle" fontSize="9.5" fill="currentColor" opacity="0.65">{t}</text>
                  ))}
                  <text x={nmrSpectrum.W / 2} y={nmrSpectrum.H - 2} textAnchor="middle" fontSize="10" fill="currentColor" opacity="0.7">
                    δ {nmrNucleus === 'H' ? '¹H' : '¹³C'} (ppm)
                  </text>
                </svg>
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 6 }}>
                  <button type="button" className="outline-btn" style={{ height: 30 }} onClick={exportNmrSvg}>
                    {bi(lang, `Exportar RMN ${nmrNucleus === 'H' ? '¹H' : '¹³C'} (SVG)`, `Export ${nmrNucleus === 'H' ? '¹H' : '¹³C'} NMR (SVG)`)}
                  </button>
                </div>
              </div>
              <div className="settings-card">
                <div className="settings-card-title">{bi(lang, `Desplazamientos calculados (δ = σ_TMS − σ_iso)`, `Computed chemical shifts (δ = σ_TMS − σ_iso)`)}</div>
                <div className="cc-table-scroll">
                  <table className="cc-mini-table">
                    <thead>
                      <tr>
                        <th>{bi(lang, 'Átomo', 'Atom')}</th>
                        <th>σ<sub>iso</sub> (ppm)</th>
                        <th>δ (ppm)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {nmrSpectrum.entries.map((e, i) => (
                        <tr key={i}>
                          <td>{e.element}{e.atomIndex}</td>
                          <td>{e.isotropic.toFixed(2)}</td>
                          <td><strong>{e.delta.toFixed(2)}</strong></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="dialog-actions">
          <button type="button" className="primary-btn" onClick={onClose}>{bi(lang, 'Cerrar', 'Close')}</button>
        </div>
      </div>
    </div>
  );
}
