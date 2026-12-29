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
  onHoverAtoms?: (atomIndices: number[]) => void;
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

export function Nmr2dView({
  lang,
  drawing,
  molfile,
  solvent,
  mode,
  onChangeMode,
  onHoverAtoms,
  hSignalsHint,
  cSignalsHint,
}: Props) {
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

  const handleEnterPeak = (p: Nmr2dPeak) => {
    setHovered(p);
    onHoverAtoms?.(p.atomIndices);
  };
  const handleLeavePeak = () => {
    setHovered(null);
    onHoverAtoms?.([]);
  };

  const modeSummary =
    mode === 'cosy'
      ? bi(
          lang,
          'COSY (¹H–¹H): conecta protones vecinos (H–C–C–H) o geminales diastereotópicos.',
          'COSY (¹H–¹H): correlates neighboring (H–C–C–H) or diastereotopic geminal protons.',
        )
      : mode === 'hsqc'
        ? bi(
            lang,
            'HSQC (¹H–¹³C directo): muestra qué protón está unido directamente (¹J) a cada carbono. Cuaternarios ocultos.',
            'HSQC (direct ¹H–¹³C): shows which proton is directly bonded (¹J) to each carbon. Quaternary carbons are absent.',
          )
        : bi(
            lang,
            'HMBC (¹H–¹³C larga distancia): conecta protones con carbonos a 2 (²J) y 3 enlaces (³J); útil para unir fragmentos y C cuaternarios.',
            'HMBC (long-range ¹H–¹³C): correlates protons to carbons 2 (²J) and 3 bonds (³J) away; links fragments across quaternary carbons.',
          );

  return (
    <div className="nmr2d-wrap">
      <div className="nmr2d-head">
        <div className="nmr-seg">
          <button
            type="button"
            title={bi(lang, 'Volver al espectro 1D (¹H o ¹³C)', 'Return to 1D spectrum (¹H or ¹³C)')}
            onClick={() => { onHoverAtoms?.([]); onChangeMode('1d'); }}
          >
            1D
          </button>
          <button
            type="button"
            className={mode === 'cosy' ? 'active' : ''}
            title={bi(
              lang,
              'COSY (¹H–¹H): diagonal gris = señales 1D; picos azules fuera de la diagonal = protones vecinos acoplados (³J H–C–C–H o geminales).',
              'COSY (¹H–¹H): grey diagonal = 1D signals; off-diagonal blue cross-peaks = coupled neighbor protons (³J H–C–C–H or geminal).',
            )}
            onClick={() => { setHovered(null); onHoverAtoms?.([]); onChangeMode('cosy'); }}
          >
            COSY
          </button>
          <button
            type="button"
            className={mode === 'hsqc' ? 'active' : ''}
            title={bi(
              lang,
              'HSQC (¹H–¹³C directo): picos verdes = unión directa C–H (¹J, 1 enlace). Los carbonos cuaternarios (sin H) no aparecen.',
              'HSQC (direct ¹H–¹³C): green peaks = direct 1-bond C–H correlation (¹J). Quaternary carbons (no H) do not appear.',
            )}
            onClick={() => { setHovered(null); onHoverAtoms?.([]); onChangeMode('hsqc'); }}
          >
            HSQC
          </button>
          <button
            type="button"
            className={mode === 'hmbc' ? 'active' : ''}
            title={bi(
              lang,
              'HMBC (¹H–¹³C larga distancia): conecta protones con carbonos a 2 enlaces (²J, naranja) y 3 enlaces (³J, rosa); clave para unir fragmentos a través de carbonos cuaternarios o C=O.',
              'HMBC (long-range ¹H–¹³C): connects protons to carbons 2 bonds (²J, amber) and 3 bonds (³J, pink) away; links fragments across quaternary carbons or C=O.',
            )}
            onClick={() => { setHovered(null); onHoverAtoms?.([]); onChangeMode('hmbc'); }}
          >
            HMBC
          </button>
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

      <div className="nmr2d-legend">
        <span className="nmr2d-desc">{modeSummary}</span>
        <span className="nmr2d-keys">
          {mode === 'cosy' && (
            <>
              <span className="nmr2d-key"><i style={{ background: '#94a3b8' }} /> {bi(lang, 'Diagonal (1D)', 'Diagonal (1D)')}</span>
              <span className="nmr2d-key"><i style={{ background: '#60a5fa' }} /> {bi(lang, 'Cruce H↔H', 'H↔H cross-peak')}</span>
            </>
          )}
          {mode === 'hsqc' && (
            <span className="nmr2d-key"><i style={{ background: '#34d399' }} /> {bi(lang, '¹J C–H directo', '¹J direct C–H')}</span>
          )}
          {mode === 'hmbc' && (
            <>
              <span className="nmr2d-key"><i style={{ background: '#f59e0b' }} /> {bi(lang, '²J (2 enlaces)', '²J (2 bonds)')}</span>
              <span className="nmr2d-key"><i style={{ background: '#f472b6' }} /> {bi(lang, '³J (3 enlaces)', '³J (3 bonds)')}</span>
            </>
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
              onPointerEnter={() => handleEnterPeak(p)}
              onPointerLeave={handleLeavePeak}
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
