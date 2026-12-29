import { useMemo, useState } from 'react';
import { build2dCorrelations, type Nmr2dKind, type Nmr2dPeak } from '../chemistry/nmr2d';
import { predictNmrOffline, type NmrDrawing, type NmrSignal } from '../chemistry/nmrPredictor';
import type { NmrSolvent } from '../chemistry/nmrHoseDb';
import { bi, type AppLang } from '../i18n';

interface Props {
  lang: AppLang;
  drawing: NmrDrawing;
  molfile: string;
  solvent: NmrSolvent;
  mode: Nmr2dKind;
  onChangeMode: (next: Nmr2dKind | '1d') => void;
  hSignalsHint?: NmrSignal[];
  cSignalsHint?: NmrSignal[];
}

function makeTicks(min: number, max: number, count = 6): number[] {
  const span = Math.max(0.5, max - min);
  const rawStep = span / count;
  const pow = 10 ** Math.floor(Math.log10(rawStep));
  const norm = rawStep / pow;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * pow;
  const start = Math.ceil(min / step) * step;
  const out: number[] = [];
  for (let v = start; v <= max + 1e-6; v += step) out.push(Number(v.toFixed(4)));
  return out;
}

export function Nmr2dView({ lang, drawing, molfile, solvent, mode, onChangeMode, hSignalsHint, cSignalsHint }: Props) {
  const [hovered, setHovered] = useState<Nmr2dPeak | null>(null);

  const spec = useMemo(() => {
    const hSigs = hSignalsHint ?? predictNmrOffline(drawing, '1H', molfile, { solvent }).signals;
    const cSigs = cSignalsHint ?? predictNmrOffline(drawing, '13C', molfile, { solvent }).signals;
    return build2dCorrelations(drawing, hSigs, cSigs, mode);
  }, [drawing, molfile, solvent, mode, hSignalsHint, cSignalsHint]);

  const W = 820;
  const H = 330;
  const padL = 54;
  const padR = 24;
  const padT = 18;
  const padB = 40;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const f2Span = Math.max(0.5, spec.f2Max - spec.f2Min);
  const f1Span = Math.max(0.5, spec.f1Max - spec.f1Min);
  const xOf = (f2: number) => padL + ((spec.f2Max - f2) / f2Span) * plotW;
  const yOf = (f1: number) => padT + ((spec.f1Max - f1) / f1Span) * plotH;

  const f2Ticks = makeTicks(spec.f2Min, spec.f2Max, 8);
  const f1Ticks = makeTicks(spec.f1Min, spec.f1Max, 6);

  return (
    <div className="nmr2d-wrap">
      <div className="nmr2d-head">
        <div className="nmr-seg">
          <button type="button" onClick={() => onChangeMode('1d')}>1D</button>
          <button type="button" className={mode === 'cosy' ? 'active' : ''} onClick={() => onChangeMode('cosy')}>COSY</button>
          <button type="button" className={mode === 'hsqc' ? 'active' : ''} onClick={() => onChangeMode('hsqc')}>HSQC</button>
          <button type="button" className={mode === 'hmbc' ? 'active' : ''} onClick={() => onChangeMode('hmbc')}>HMBC</button>
        </div>
        <span className="nmr2d-meta">
          {hovered
            ? `${hovered.label} · (${hovered.f2.toFixed(2)}, ${hovered.f1.toFixed(mode === 'cosy' ? 2 : 1)} ppm)`
            : bi(
                lang,
                `Mapa esquemático ${mode.toUpperCase()} (${spec.peaks.length} correlaciones) · pasa el cursor por un pico`,
                `Schematic ${mode.toUpperCase()} map (${spec.peaks.length} correlations) · hover a cross-peak`,
              )}
        </span>
      </div>

      <svg className="nmr2d-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Schematic 2D ${mode.toUpperCase()} NMR`}>
        <rect x={padL} y={padT} width={plotW} height={plotH} fill="none" stroke="currentColor" strokeOpacity={0.28} />

        {f2Ticks.map((t) => {
          const x = xOf(t);
          return (
            <g key={`x-${t}`}>
              <line x1={x} y1={padT} x2={x} y2={padT + plotH} stroke="currentColor" strokeOpacity={0.07} />
              <line x1={x} y1={padT + plotH} x2={x} y2={padT + plotH + 4} stroke="currentColor" strokeOpacity={0.4} />
              <text x={x} y={padT + plotH + 15} textAnchor="middle" fontSize="9.5" fill="currentColor" opacity={0.75}>
                {t.toFixed(f2Span < 4 ? 1 : 0)}
              </text>
            </g>
          );
        })}

        {f1Ticks.map((t) => {
          const y = yOf(t);
          return (
            <g key={`y-${t}`}>
              <line x1={padL} y1={y} x2={padL + plotW} y2={y} stroke="currentColor" strokeOpacity={0.07} />
              <line x1={padL - 4} y1={y} x2={padL} y2={y} stroke="currentColor" strokeOpacity={0.4} />
              <text x={padL - 7} y={y + 3.5} textAnchor="end" fontSize="9.5" fill="currentColor" opacity={0.75}>
                {t.toFixed(mode === 'cosy' && f1Span < 4 ? 1 : 0)}
              </text>
            </g>
          );
        })}

        {mode === 'cosy' && (
          <line
            x1={xOf(spec.f2Max)}
            y1={yOf(spec.f1Max)}
            x2={xOf(spec.f2Min)}
            y2={yOf(spec.f1Min)}
            stroke="currentColor"
            strokeOpacity={0.18}
            strokeDasharray="4 4"
          />
        )}

        {spec.peaks.map((p) => {
          const cx = xOf(p.f2);
          const cy = yOf(p.f1);
          const color =
            p.kind === 'diag' ? '#94a3b8'
            : p.kind === 'cosy' ? '#60a5fa'
            : p.kind === 'hsqc' ? '#34d399'
            : p.kind === 'hmbc-2j' ? '#f59e0b'
            : '#f472b6';
          const r = p.kind === 'diag' ? 4.5 : 6;
          const active = hovered?.id === p.id;
          return (
            <g
              key={p.id}
              onPointerEnter={() => setHovered(p)}
              onPointerLeave={() => setHovered(null)}
              style={{ cursor: 'pointer' }}
            >
              <circle cx={cx} cy={cy} r={r + (active ? 4 : 2.5)} fill={color} fillOpacity={active ? 0.3 : 0.16} />
              <circle cx={cx} cy={cy} r={r} fill="none" stroke={color} strokeWidth={active ? 2 : 1.4} />
              <circle cx={cx} cy={cy} r={1.8} fill={color} />
            </g>
          );
        })}

        <text x={padL + plotW / 2} y={H - 8} textAnchor="middle" fontSize="10.5" fill="currentColor" opacity={0.8}>
          F2: ¹H δ (ppm)
        </text>
        <text
          x={14}
          y={padT + plotH / 2}
          textAnchor="middle"
          fontSize="10.5"
          fill="currentColor"
          opacity={0.8}
          transform={`rotate(-90 14 ${padT + plotH / 2})`}
        >
          {mode === 'cosy' ? 'F1: ¹H δ (ppm)' : 'F1: ¹³C δ (ppm)'}
        </text>
      </svg>
    </div>
  );
}
