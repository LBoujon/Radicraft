import { useMemo, useState } from 'react';
import type { CompChemOutputAnalysis } from './chemUtils';
import { EditableNumber } from './EditableNumber';

type Props = {
  analysis: CompChemOutputAnalysis;
  filename: string;
  onDownloadSvg: (filename: string, svgText: string) => void;
  onCreateJablonski?: (states: Array<{ label: string; energyEv: number; nm: number; osc: number }>) => void;
  onClose: () => void;
};

export function CompChemResultsModal({ analysis, filename, onDownloadSvg, onCreateJablonski, onClose }: Props) {
  const hasIr = analysis.frequencies.length > 0;
  const hasUv = analysis.tddftStates.length > 0;
  const [tab, setTab] = useState<'summary' | 'ir' | 'uv'>(hasUv ? 'uv' : hasIr ? 'ir' : 'summary');
  const [irFwhm, setIrFwhm] = useState(28);
  const [uvFwhmNm, setUvFwhmNm] = useState(22);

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
    const mapY = (v: number) => padT + (v / maxVal) * (H - padT - padB); // Transmittance-like downward peaks
    const d = pts.map((pt, i) => `${i === 0 ? 'M' : 'L'}${mapX(pt.w).toFixed(1)} ${mapY(pt.val).toFixed(1)}`).join(' ');
    const sticks = analysis.frequencies
      .filter((f) => f.freq >= minW && f.freq <= maxW && f.intensity > 0)
      .map((f) => ({ x: mapX(f.freq), y: mapY(f.intensity), freq: f.freq, intensity: f.intensity }));
    return { W, H, padL, padR, padT, padB, d, sticks, ticks: [4000, 3500, 3000, 2500, 2000, 1500, 1000, 500], mapX };
  }, [analysis.frequencies, hasIr, irFwhm]);

  // Build broadened UV-Vis spectrum path (nm)
  const uvSpectrum = useMemo(() => {
    if (!hasUv) return null;
    const W = 560, H = 210, padL = 44, padR = 16, padT = 18, padB = 34;
    const nms = analysis.tddftStates.map((s) => s.nm).filter((v) => v > 50 && v < 1500);
    const minNm = Math.max(120, Math.floor((Math.min(...nms) - 60) / 50) * 50);
    const maxNm = Math.min(1100, Math.ceil((Math.max(...nms) + 80) / 50) * 50);
    const span = Math.max(100, maxNm - minNm);
    const sigma = Math.max(4, uvFwhmNm / 2.355);
    const samples = 320;
    const pts: Array<{ nm: number; val: number }> = [];
    let maxVal = 1e-6;
    for (let i = 0; i <= samples; i += 1) {
      const nm = minNm + (i / samples) * span;
      let sum = 0;
      for (const s of analysis.tddftStates) {
        const diff = nm - s.nm;
        sum += s.osc * Math.exp(-(diff * diff) / (2 * sigma * sigma));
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
  }, [analysis.tddftStates, hasUv, uvFwhmNm]);

  const exportIrSvg = () => {
    if (!irSpectrum) return;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${irSpectrum.W} ${irSpectrum.H}" width="${irSpectrum.W}" height="${irSpectrum.H}"><rect width="100%" height="100%" fill="#ffffff"/><line x1="${irSpectrum.padL}" y1="${irSpectrum.H - irSpectrum.padB}" x2="${irSpectrum.W - irSpectrum.padR}" y2="${irSpectrum.H - irSpectrum.padB}" stroke="#334155" stroke-width="1.2"/><path d="${irSpectrum.d}" fill="none" stroke="#4f46e5" stroke-width="1.8"/>${irSpectrum.ticks.map((t) => `<text x="${irSpectrum.mapX(t).toFixed(1)}" y="${irSpectrum.H - 14}" text-anchor="middle" font-family="Arial" font-size="10" fill="#475569">${t}</text>`).join('')}<text x="${irSpectrum.W / 2}" y="${irSpectrum.H - 2}" text-anchor="middle" font-family="Arial" font-size="10.5" font-weight="700" fill="#1e293b">Número de onda (cm⁻¹)</text></svg>`;
    onDownloadSvg(`${filename.replace(/\.[^.]+$/, '')}_IR.svg`, svg);
  };

  const exportUvSvg = () => {
    if (!uvSpectrum) return;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${uvSpectrum.W} ${uvSpectrum.H}" width="${uvSpectrum.W}" height="${uvSpectrum.H}"><rect width="100%" height="100%" fill="#ffffff"/><line x1="${uvSpectrum.padL}" y1="${uvSpectrum.H - uvSpectrum.padB}" x2="${uvSpectrum.W - uvSpectrum.padR}" y2="${uvSpectrum.H - uvSpectrum.padB}" stroke="#334155" stroke-width="1.2"/>${uvSpectrum.sticks.map((s) => `<line x1="${s.x.toFixed(1)}" y1="${s.y0}" x2="${s.x.toFixed(1)}" y2="${s.y.toFixed(1)}" stroke="#f43f5e" stroke-width="1.4" opacity="0.65"/>`).join('')}<path d="${uvSpectrum.d}" fill="none" stroke="#4f46e5" stroke-width="1.9"/>${uvSpectrum.ticks.map((t) => `<text x="${uvSpectrum.mapX(t).toFixed(1)}" y="${uvSpectrum.H - 14}" text-anchor="middle" font-family="Arial" font-size="10" fill="#475569">${t}</text>`).join('')}<text x="${uvSpectrum.W / 2}" y="${uvSpectrum.H - 2}" text-anchor="middle" font-family="Arial" font-size="10.5" font-weight="700" fill="#1e293b">Longitud de onda (nm)</text></svg>`;
    onDownloadSvg(`${filename.replace(/\.[^.]+$/, '')}_UVVis.svg`, svg);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="dialog settings-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <div>
            <span className="eyebrow">ANALIZADOR COMPUTACIONAL · {analysis.program.toUpperCase()}</span>
            <h2>{filename}</h2>
          </div>
          <button onClick={onClose}>×</button>
        </div>

        <div className="settings-tabs" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
          <button type="button" className={tab === 'summary' ? 'active' : ''} onClick={() => setTab('summary')}>Resumen SCF</button>
          <button type="button" className={tab === 'ir' ? 'active' : ''} onClick={() => setTab('ir')} disabled={!hasIr}>Espectro IR ({analysis.frequencies.length})</button>
          <button type="button" className={tab === 'uv' ? 'active' : ''} onClick={() => setTab('uv')} disabled={!hasUv}>TD-DFT / UV-Vis ({analysis.tddftStates.length})</button>
        </div>

        <div className="settings-body">
          {tab === 'summary' && (
            <div className="settings-grid">
              <div className="cc-res-cards">
                <div className="settings-card">
                  <span className="eyebrow">ENERGÍA ELECTRÓNICA (SCF)</span>
                  <strong>{analysis.scfEnergyHartree !== undefined ? `${analysis.scfEnergyHartree.toFixed(6)} Eh` : 'No encontrada'}</strong>
                  {analysis.scfEnergyHartree !== undefined && <small>{(analysis.scfEnergyHartree * 627.5095).toFixed(2)} kcal/mol</small>}
                </div>
                <div className="settings-card">
                  <span className="eyebrow">ENERGÍA LIBRE DE GIBBS / ZPE</span>
                  <strong>{analysis.gibbsHartree !== undefined ? `${analysis.gibbsHartree.toFixed(6)} Eh` : analysis.zpeHartree !== undefined ? `ZPE: ${analysis.zpeHartree.toFixed(6)} Eh` : '—'}</strong>
                  <small>{analysis.converged === true ? '✓ Terminación normal' : analysis.converged === false ? '⚠ Convergencia incompleta' : 'Estado no especificado'}</small>
                </div>
                <div className="settings-card">
                  <span className="eyebrow">NATURALEZA DEL PUNTO ESTACIONARIO</span>
                  <strong>
                    {analysis.frequencies.length === 0
                      ? 'Sin cálculo Freq'
                      : analysis.imaginaryCount === 0
                        ? '✓ Mínimo verdadero (0 imag.)'
                        : analysis.imaginaryCount === 1
                          ? '⚡ Estado de transición TS‡ (1 imag.)'
                          : `⚠ ${analysis.imaginaryCount} frecuencias imaginarias`}
                  </strong>
                  <small>{analysis.frequencies.length} modos vibracionales</small>
                </div>
                <div className="settings-card">
                  <span className="eyebrow">GAP HOMO–LUMO</span>
                  <strong>{analysis.homoLumoGapEv !== undefined ? `${analysis.homoLumoGapEv.toFixed(2)} eV` : '—'}</strong>
                  <small>{analysis.tddftStates.length ? `${analysis.tddftStates.length} estados TD-DFT detectados` : 'Sin bloque TD-DFT'}</small>
                </div>
              </div>
            </div>
          )}

          {tab === 'ir' && irSpectrum && (
            <div className="settings-grid">
              <div className="settings-card">
                <div className="settings-row-between">
                  <span className="settings-card-title">Espectro IR calculado (cm⁻¹)</span>
                  <span>FWHM: <EditableNumber value={irFwhm} min={4} max={120} suffix=" cm⁻¹" onChange={setIrFwhm} /></span>
                </div>
                <input type="range" min={6} max={80} step={2} value={irFwhm} onChange={(e) => setIrFwhm(Number(e.target.value))} />
                <svg viewBox={`0 0 ${irSpectrum.W} ${irSpectrum.H}`} width="100%" className="spectrum-svg">
                  <line x1={irSpectrum.padL} y1={irSpectrum.H - irSpectrum.padB} x2={irSpectrum.W - irSpectrum.padR} y2={irSpectrum.H - irSpectrum.padB} stroke="currentColor" strokeOpacity="0.3" />
                  <path d={irSpectrum.d} fill="none" stroke="#6366f1" strokeWidth="1.9" />
                  {irSpectrum.ticks.map((t) => (
                    <text key={t} x={irSpectrum.mapX(t)} y={irSpectrum.H - 14} textAnchor="middle" fontSize="10" fill="currentColor" opacity="0.65">{t}</text>
                  ))}
                  <text x={irSpectrum.W / 2} y={irSpectrum.H - 2} textAnchor="middle" fontSize="10" fill="currentColor" opacity="0.7">Número de onda (cm⁻¹)</text>
                </svg>
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 6 }}>
                  <button type="button" className="outline-btn" style={{ height: 30 }} onClick={exportIrSvg}>Exportar IR (SVG)</button>
                </div>
              </div>
              <div className="settings-card">
                <div className="settings-card-title">Picos principales ({analysis.frequencies.length} modos)</div>
                <div className="cc-table-scroll">
                  <table className="cc-mini-table">
                    <thead><tr><th>#</th><th>Frecuencia (cm⁻¹)</th><th>Intensidad (km/mol)</th></tr></thead>
                    <tbody>
                      {analysis.frequencies.slice(0, 30).map((f, i) => (
                        <tr key={i} className={f.freq < 0 ? 'imag-row' : ''}>
                          <td>{i + 1}</td>
                          <td>{f.freq.toFixed(1)}{f.freq < 0 ? ' i' : ''}</td>
                          <td>{f.intensity.toFixed(1)}</td>
                        </tr>
                      ))}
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
                  <span className="settings-card-title">Espectro UV-Vis calculado (TD-DFT)</span>
                  <span>Ensanchamiento: <EditableNumber value={uvFwhmNm} min={5} max={80} suffix=" nm" onChange={setUvFwhmNm} /></span>
                </div>
                <input type="range" min={8} max={60} step={2} value={uvFwhmNm} onChange={(e) => setUvFwhmNm(Number(e.target.value))} />
                <svg viewBox={`0 0 ${uvSpectrum.W} ${uvSpectrum.H}`} width="100%" className="spectrum-svg">
                  <line x1={uvSpectrum.padL} y1={uvSpectrum.H - uvSpectrum.padB} x2={uvSpectrum.W - uvSpectrum.padR} y2={uvSpectrum.H - uvSpectrum.padB} stroke="currentColor" strokeOpacity="0.3" />
                  {uvSpectrum.sticks.map((s, i) => (
                    <line key={i} x1={s.x} y1={s.y0} x2={s.x} y2={s.y} stroke="#f43f5e" strokeWidth="1.5" opacity="0.65" />
                  ))}
                  <path d={uvSpectrum.d} fill="none" stroke="#6366f1" strokeWidth="2" />
                  {uvSpectrum.ticks.map((t) => (
                    <text key={t} x={uvSpectrum.mapX(t)} y={uvSpectrum.H - 14} textAnchor="middle" fontSize="10" fill="currentColor" opacity="0.65">{t}</text>
                  ))}
                  <text x={uvSpectrum.W / 2} y={uvSpectrum.H - 2} textAnchor="middle" fontSize="10" fill="currentColor" opacity="0.7">Longitud de onda (nm)</text>
                </svg>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                  {onCreateJablonski && (
                    <button
                      type="button"
                      className="outline-btn"
                      style={{ height: 30 }}
                      onClick={() => onCreateJablonski(analysis.tddftStates.slice(0, 4))}
                    >
                      ✦ Insertar Jablonski con estos estados
                    </button>
                  )}
                  <button type="button" className="outline-btn" style={{ height: 30 }} onClick={exportUvSvg}>Exportar UV-Vis (SVG)</button>
                </div>
              </div>
              <div className="settings-card">
                <div className="settings-card-title">Transiciones electrónicas</div>
                <div className="cc-table-scroll">
                  <table className="cc-mini-table">
                    <thead><tr><th>Estado</th><th>Energía (eV)</th><th>λ (nm)</th><th>f (osc.)</th></tr></thead>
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
        </div>

        <div className="dialog-actions">
          <button type="button" className="primary-btn" onClick={onClose}>Cerrar</button>
        </div>
      </div>
    </div>
  );
}
