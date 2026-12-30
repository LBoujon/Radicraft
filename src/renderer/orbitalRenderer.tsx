import type { ReactNode } from 'react';
import type { NoteKind } from '../types';

export const ORBITAL_TOOLS: Array<{
  id: NoteKind;
  short: string;
  title: string;
  group: 'pares' | 'sp' | 'df' | 'charges';
}> = [
  { id: 'radical', short: 'Rad •', title: 'Electrón desapareado / Radical (•)', group: 'charges' },
  { id: 'lone_pair', short: 'Par :', title: 'Par electrónico solitario (:)', group: 'charges' },
  { id: 'lone_pair_bar', short: 'Par —', title: 'Par solitario en barra (—)', group: 'charges' },
  { id: 'radical_cation', short: '⊕•', title: 'Catión radical (⊕•)', group: 'charges' },
  { id: 'radical_anion', short: '⊖•', title: 'Anión radical (⊖•)', group: 'charges' },
  { id: 'ts_dagger', short: '‡', title: 'Estado de transición (‡)', group: 'charges' },
  { id: 'aromatic_ring', short: '◯', title: 'Círculo de aromaticidad (benceno / Cp⁻)', group: 'charges' },
  { id: 'charge_plus', short: '+', title: 'Carga positiva plana (+)', group: 'charges' },
  { id: 'charge_minus', short: '−', title: 'Carga negativa plana (−)', group: 'charges' },
  { id: 'charge_plus_circle', short: '⊕', title: 'Carga positiva en círculo (⊕)', group: 'charges' },
  { id: 'charge_minus_circle', short: '⊖', title: 'Carga negativa en círculo (⊖)', group: 'charges' },
  { id: 'partial_plus', short: 'δ+', title: 'Carga parcial positiva (δ+)', group: 'charges' },
  { id: 'partial_minus', short: 'δ−', title: 'Carga parcial negativa (δ−)', group: 'charges' },
  { id: 'excited_star', short: '*', title: 'Estado excitado (*)', group: 'charges' },

  { id: 'orbital_s', short: 's (+)', title: 'Orbital s (fase positiva / sombreado)', group: 'sp' },
  { id: 'orbital_s_empty', short: 's (−)', title: 'Orbital s (fase opuesta / vacío)', group: 'sp' },
  { id: 'orbital_p', short: 'p ±', title: 'Orbital p (2 lóbulos con fases + / −)', group: 'sp' },
  { id: 'orbital_p_shaded', short: 'p ++', title: 'Orbital p (ambos lóbulos sombreados)', group: 'sp' },
  { id: 'orbital_p_empty', short: 'p −−', title: 'Orbital p (ambos lóbulos vacíos)', group: 'sp' },
  { id: 'orbital_p_pair', short: 'p :', title: 'Orbital p con par de electrones (••)', group: 'sp' },
  { id: 'orbital_sp3', short: 'sp³', title: 'Orbital híbrido sp³ / sp² / sp', group: 'sp' },
  { id: 'orbital_sp3_inv', short: 'sp³ (−)', title: 'Orbital híbrido sp³ (fase invertida)', group: 'sp' },
  { id: 'orbital_sp3_pair', short: 'sp³ :', title: 'Orbital híbrido sp³ / sp² / sp con par solitario (••)', group: 'sp' },
  { id: 'orbital_lobe', short: 'σ (+)', title: 'Lóbulo simple sombreado (solapamiento σ)', group: 'sp' },
  { id: 'orbital_lobe_empty', short: 'σ (−)', title: 'Lóbulo simple vacío (solapamiento σ*)', group: 'sp' },
  { id: 'orbital_pi', short: 'π', title: 'Nube π deslocalizada / doble nube', group: 'sp' },

  { id: 'orbital_dz2', short: 'dz²', title: 'Orbital d_z² (lóbulos axiales + anillo toroidal)', group: 'df' },
  { id: 'orbital_dx2y2', short: 'dx²−y²', title: 'Orbital d_{x²−y²} (4 lóbulos sobre ejes)', group: 'df' },
  { id: 'orbital_dxy', short: 'dxy', title: 'Orbital d_{xy} / d_{xz} / d_{yz} (4 lóbulos a 45°)', group: 'df' },
  { id: 'orbital_fz3', short: 'fz³', title: 'Orbital f_z³ (axial + doble toroide)', group: 'df' },
  { id: 'orbital_fxyz', short: 'f (6)', title: 'Orbital f (roseta de 6 lóbulos alternados)', group: 'df' },
];

export const ORBITAL_KIND_SET = new Set<string>(ORBITAL_TOOLS.map((o) => o.id));

export function getDefaultSymbolSize(kind: string, fallbackOrbitalSize = 28): number {
  if (kind === 'lone_pair' || kind === 'lone_pair_bar') return 13;
  if (kind === 'radical') return 5;
  if (kind === 'radical_cation' || kind === 'radical_anion') return 12;
  if (kind === 'charge_plus_circle' || kind === 'charge_minus_circle') return 11;
  if (kind === 'charge_plus' || kind === 'charge_minus') return 19;
  if (kind === 'partial_plus' || kind === 'partial_minus') return 17;
  if (kind === 'excited_star') return 24;
  if (kind === 'ts_dagger') return 21;
  if (kind === 'aromatic_ring') return 26;
  return fallbackOrbitalSize;
}

function lobePath(r: number, widthFactor = 0.56): string {
  const w = r * widthFactor;
  return `M0 0 C${(-w).toFixed(2)} ${(-r * 0.44).toFixed(2)} ${(-w).toFixed(2)} ${(-r).toFixed(2)} 0 ${(-r).toFixed(2)} C${w.toFixed(2)} ${(-r).toFixed(2)} ${w.toFixed(2)} ${(-r * 0.44).toFixed(2)} 0 0 Z`;
}

export function renderOrbitalSvg(
  kind: NoteKind,
  strokeCol: string,
  size = 28,
  showSigns = false,
  bondWidth?: number,
): ReactNode {
  const r = size;
  const shadedFill = strokeCol;
  const emptyFill = 'var(--canvas, #ffffff)';
  const sw = 1.45;

  const renderLobe = (deg: number, shaded: boolean, scale = 1, key?: number, sign?: '+' | '−') => {
    const lr = r * scale;
    return (
      <g key={key} transform={deg ? `rotate(${deg})` : undefined}>
        <path
          d={lobePath(lr)}
          fill={shaded ? shadedFill : emptyFill}
          fillOpacity={shaded ? 0.3 : 0.82}
          stroke={strokeCol}
          strokeWidth={sw}
        />
        {showSigns && sign && (
          <text
            x="0"
            y={-lr * 0.58}
            textAnchor="middle"
            dominantBaseline="central"
            style={{ fontSize: Math.max(8, lr * 0.34), fontWeight: 700, fill: strokeCol, stroke: 'none' }}
          >
            {sign}
          </text>
        )}
      </g>
    );
  };

  switch (kind) {
    case 'lone_pair': {
      const sp = Math.max(3, size * 0.5);
      const dotR = Math.max(1.8, size * 0.27);
      return (
        <>
          <rect x={-sp - dotR - 4} y={-dotR - 5} width={(sp + dotR + 4) * 2} height={(dotR + 5) * 2} fill="transparent" stroke="none" />
          <circle cx={-sp} cy="0" r={dotR} fill={strokeCol} stroke="none" />
          <circle cx={sp} cy="0" r={dotR} fill={strokeCol} stroke="none" />
        </>
      );
    }
    case 'lone_pair_bar': {
      const hw = Math.max(5, size * 0.85);
      const barW = Math.max(1.4, size * 0.24);
      return (
        <>
          <rect x={-hw - 5} y={-barW - 5} width={hw * 2 + 10} height={(barW + 5) * 2} fill="transparent" stroke="none" />
          <line x1={-hw} y1="0" x2={hw} y2="0" stroke={strokeCol} strokeWidth={barW} strokeLinecap="round" />
        </>
      );
    }
    case 'radical':
      return (
        <>
          <circle r={Math.max(10, size + 6)} fill="transparent" stroke="none" />
          <circle cx="0" cy="0" r={Math.max(2.5, size)} fill={strokeCol} stroke="none" />
        </>
      );
    case 'radical_cation': {
      const cr = Math.max(5, size * 0.82);
      const arm = cr * 0.55;
      const lineW = Math.max(1, cr * 0.19);
      const dotR = Math.max(1.8, cr * 0.32);
      const cx = -cr * 0.35;
      return (
        <>
          <circle r={cr + 8} fill="transparent" stroke="none" />
          <circle cx={cx} cy="0" r={cr} fill={emptyFill} stroke={strokeCol} strokeWidth={lineW} />
          <line x1={cx - arm} y1="0" x2={cx + arm} y2="0" stroke={strokeCol} strokeWidth={lineW} strokeLinecap="round" />
          <line x1={cx} y1={-arm} x2={cx} y2={arm} stroke={strokeCol} strokeWidth={lineW} strokeLinecap="round" />
          <circle cx={cx + cr + dotR * 1.4} cy={-cr * 0.4} r={dotR} fill={strokeCol} stroke="none" />
        </>
      );
    }
    case 'radical_anion': {
      const cr = Math.max(5, size * 0.82);
      const arm = cr * 0.55;
      const lineW = Math.max(1, cr * 0.19);
      const dotR = Math.max(1.8, cr * 0.32);
      const cx = -cr * 0.35;
      return (
        <>
          <circle r={cr + 8} fill="transparent" stroke="none" />
          <circle cx={cx} cy="0" r={cr} fill={emptyFill} stroke={strokeCol} strokeWidth={lineW} />
          <line x1={cx - arm} y1="0" x2={cx + arm} y2="0" stroke={strokeCol} strokeWidth={lineW} strokeLinecap="round" />
          <circle cx={cx + cr + dotR * 1.4} cy={-cr * 0.4} r={dotR} fill={strokeCol} stroke="none" />
        </>
      );
    }
    case 'ts_dagger': {
      const fs = Math.max(10, size * 1.15);
      return (
        <>
          <circle r={fs * 0.7} fill="transparent" stroke="none" />
          <text x="0" y="0" textAnchor="middle" dominantBaseline="central" style={{ fontSize: fs, fontWeight: 700, fill: strokeCol, stroke: 'none' }}>‡</text>
        </>
      );
    }
    case 'charge_plus': {
      const fs = Math.max(9, size);
      return (
        <>
          <circle r={fs * 0.75} fill="transparent" stroke="none" />
          <text x="0" y="0" textAnchor="middle" dominantBaseline="central" style={{ fontSize: fs, fontWeight: 700, fill: strokeCol, stroke: 'none' }}>+</text>
        </>
      );
    }
    case 'charge_minus': {
      const fs = Math.max(9, size);
      return (
        <>
          <circle r={fs * 0.75} fill="transparent" stroke="none" />
          <text x="0" y="0" textAnchor="middle" dominantBaseline="central" style={{ fontSize: fs, fontWeight: 700, fill: strokeCol, stroke: 'none' }}>−</text>
        </>
      );
    }
    case 'charge_plus_circle': {
      const cr = Math.max(4.5, size * 0.85);
      const arm = cr * 0.55;
      const lineW = Math.max(1, cr * 0.19);
      return (
        <>
          <circle r={cr + 5} fill="transparent" stroke="none" />
          <circle cx="0" cy="0" r={cr} fill={emptyFill} stroke={strokeCol} strokeWidth={lineW} />
          <line x1={-arm} y1="0" x2={arm} y2="0" stroke={strokeCol} strokeWidth={lineW} strokeLinecap="round" />
          <line x1="0" y1={-arm} x2="0" y2={arm} stroke={strokeCol} strokeWidth={lineW} strokeLinecap="round" />
        </>
      );
    }
    case 'charge_minus_circle': {
      const cr = Math.max(4.5, size * 0.85);
      const arm = cr * 0.55;
      const lineW = Math.max(1, cr * 0.19);
      return (
        <>
          <circle r={cr + 5} fill="transparent" stroke="none" />
          <circle cx="0" cy="0" r={cr} fill={emptyFill} stroke={strokeCol} strokeWidth={lineW} />
          <line x1={-arm} y1="0" x2={arm} y2="0" stroke={strokeCol} strokeWidth={lineW} strokeLinecap="round" />
        </>
      );
    }
    case 'partial_plus': {
      const fs = Math.max(9, size);
      return (
        <>
          <circle r={fs * 0.8} fill="transparent" stroke="none" />
          <text x="0" y="0" textAnchor="middle" dominantBaseline="central" style={{ fontSize: fs, fontWeight: 700, fill: strokeCol, stroke: 'none' }}>δ+</text>
        </>
      );
    }
    case 'partial_minus': {
      const fs = Math.max(9, size);
      return (
        <>
          <circle r={fs * 0.8} fill="transparent" stroke="none" />
          <text x="0" y="0" textAnchor="middle" dominantBaseline="central" style={{ fontSize: fs, fontWeight: 700, fill: strokeCol, stroke: 'none' }}>δ−</text>
        </>
      );
    }
    case 'excited_star': {
      const fs = Math.max(10, size);
      return (
        <>
          <circle r={fs * 0.65} fill="transparent" stroke="none" />
          <text x="0" y="0" textAnchor="middle" dominantBaseline="central" style={{ fontSize: fs, fontWeight: 800, fill: strokeCol, stroke: 'none' }}>*</text>
        </>
      );
    }
    case 'aromatic_ring': {
      const ar = Math.max(6, size);
      const arSw = Math.max(0.8, bondWidth ?? 1.6);
      return (
        <>
          <circle cx="0" cy="0" r={ar} fill="none" stroke="transparent" strokeWidth="10" />
          <circle cx="0" cy="0" r={ar} fill="none" stroke={strokeCol} strokeWidth={arSw} />
        </>
      );
    }

    case 'orbital_s': {
      const sr = r * 0.65;
      return (
        <>
          <circle cx="0" cy="0" r={sr} fill={shadedFill} fillOpacity="0.26" stroke={strokeCol} strokeWidth={sw} />
          {showSigns && <text x="0" y="0" textAnchor="middle" dominantBaseline="central" style={{ fontSize: Math.max(9, sr * 0.65), fontWeight: 700, fill: strokeCol, stroke: 'none' }}>+</text>}
        </>
      );
    }
    case 'orbital_s_empty': {
      const sr = r * 0.65;
      return (
        <>
          <circle cx="0" cy="0" r={sr} fill={emptyFill} fillOpacity="0.82" stroke={strokeCol} strokeWidth={sw} />
          {showSigns && <text x="0" y="0" textAnchor="middle" dominantBaseline="central" style={{ fontSize: Math.max(9, sr * 0.65), fontWeight: 700, fill: strokeCol, stroke: 'none' }}>−</text>}
        </>
      );
    }

    case 'orbital_p':
      return (
        <>
          {renderLobe(0, true, 1, 0, '+')}
          {renderLobe(180, false, 1, 1, '−')}
        </>
      );
    case 'orbital_p_shaded':
      return (
        <>
          {renderLobe(0, true, 1, 0, '+')}
          {renderLobe(180, true, 1, 1, '+')}
        </>
      );
    case 'orbital_p_empty':
      return (
        <>
          {renderLobe(0, false, 1, 0, '−')}
          {renderLobe(180, false, 1, 1, '−')}
        </>
      );
    case 'orbital_p_pair': {
      const dotR = Math.max(1.4, r * 0.11);
      const dotSp = Math.max(2.2, r * 0.18);
      const dotY = -r * 0.56;
      return (
        <>
          {renderLobe(0, true, 1, 0, undefined)}
          {renderLobe(180, false, 1, 1, '−')}
          <circle cx={-dotSp} cy={dotY} r={dotR} fill={strokeCol} stroke="none" />
          <circle cx={dotSp} cy={dotY} r={dotR} fill={strokeCol} stroke="none" />
          {showSigns && (
            <text
              x="0"
              y={-r * 0.8}
              textAnchor="middle"
              dominantBaseline="central"
              style={{ fontSize: Math.max(8, r * 0.3), fontWeight: 700, fill: strokeCol, stroke: 'none' }}
            >
              +
            </text>
          )}
        </>
      );
    }

    case 'orbital_sp3':
      return (
        <>
          {renderLobe(180, false, 0.38, 1, '−')}
          {renderLobe(0, true, 1.05, 0, '+')}
        </>
      );
    case 'orbital_sp3_inv':
      return (
        <>
          {renderLobe(180, true, 0.38, 1, '+')}
          {renderLobe(0, false, 1.05, 0, '−')}
        </>
      );
    case 'orbital_sp3_pair': {
      const dotR = Math.max(1.4, r * 0.11);
      const dotSp = Math.max(2.2, r * 0.19);
      const dotY = -r * 0.6;
      return (
        <>
          {renderLobe(180, false, 0.38, 1, '−')}
          {renderLobe(0, true, 1.05, 0, undefined)}
          <circle cx={-dotSp} cy={dotY} r={dotR} fill={strokeCol} stroke="none" />
          <circle cx={dotSp} cy={dotY} r={dotR} fill={strokeCol} stroke="none" />
          {showSigns && (
            <text
              x="0"
              y={-r * 0.84}
              textAnchor="middle"
              dominantBaseline="central"
              style={{ fontSize: Math.max(8, r * 0.3), fontWeight: 700, fill: strokeCol, stroke: 'none' }}
            >
              +
            </text>
          )}
        </>
      );
    }

    case 'orbital_lobe':
      return renderLobe(0, true, 1, 0, '+');
    case 'orbital_lobe_empty':
      return renderLobe(0, false, 1, 0, '−');

    case 'orbital_pi': {
      const w = r * 1.1;
      const h = r * 0.42;
      const gap = r * 0.22;
      return (
        <>
          <rect x={-w} y={-gap - h * 2} width={w * 2} height={(gap + h * 2) * 2} fill="transparent" stroke="none" />
          <ellipse cx="0" cy={-gap - h * 0.7} rx={w} ry={h} fill={shadedFill} fillOpacity="0.28" stroke={strokeCol} strokeWidth={sw} />
          <ellipse cx="0" cy={gap + h * 0.7} rx={w} ry={h} fill={emptyFill} fillOpacity="0.82" stroke={strokeCol} strokeWidth={sw} />
          {showSigns && (
            <>
              <text x="0" y={-gap - h * 0.7} textAnchor="middle" dominantBaseline="central" style={{ fontSize: Math.max(8, h * 0.9), fontWeight: 700, fill: strokeCol, stroke: 'none' }}>+</text>
              <text x="0" y={gap + h * 0.7} textAnchor="middle" dominantBaseline="central" style={{ fontSize: Math.max(8, h * 0.9), fontWeight: 700, fill: strokeCol, stroke: 'none' }}>−</text>
            </>
          )}
        </>
      );
    }

    case 'orbital_dz2':
      return (
        <>
          {renderLobe(0, true, 1.05, 0, '+')}
          {renderLobe(180, true, 1.05, 1, '+')}
          <ellipse cx="0" cy="0" rx={r * 0.58} ry={r * 0.2} fill={emptyFill} fillOpacity="0.92" stroke={strokeCol} strokeWidth={sw} />
          {showSigns && <text x={r * 0.74} y="0" textAnchor="middle" dominantBaseline="central" style={{ fontSize: Math.max(8, r * 0.3), fontWeight: 700, fill: strokeCol, stroke: 'none' }}>−</text>}
        </>
      );

    case 'orbital_dx2y2':
      return (
        <>
          {renderLobe(0, true, 1, 0, '+')}
          {renderLobe(90, false, 1, 1, '−')}
          {renderLobe(180, true, 1, 2, '+')}
          {renderLobe(270, false, 1, 3, '−')}
        </>
      );

    case 'orbital_dxy':
      return (
        <>
          {renderLobe(45, true, 1, 0, '+')}
          {renderLobe(135, false, 1, 1, '−')}
          {renderLobe(225, true, 1, 2, '+')}
          {renderLobe(315, false, 1, 3, '−')}
        </>
      );

    case 'orbital_fz3':
      return (
        <>
          {renderLobe(0, true, 1.08, 0, '+')}
          {renderLobe(180, false, 1.08, 1, '−')}
          <ellipse cx="0" cy={-r * 0.24} rx={r * 0.54} ry={r * 0.15} fill={emptyFill} fillOpacity="0.9" stroke={strokeCol} strokeWidth={1.3} />
          <ellipse cx="0" cy={r * 0.24} rx={r * 0.54} ry={r * 0.15} fill={shadedFill} fillOpacity="0.34" stroke={strokeCol} strokeWidth={1.3} />
        </>
      );

    case 'orbital_fxyz':
      return (
        <>
          {[0, 60, 120, 180, 240, 300].map((deg, idx) =>
            renderLobe(deg, idx % 2 === 0, 0.96, idx, idx % 2 === 0 ? '+' : '−'),
          )}
        </>
      );

    default:
      return null;
  }
}

export function renderOrbitalToolIcon(kind: NoteKind): ReactNode {
  return (
    <svg width="22" height="22" viewBox="-16 -16 32 32" fill="none" stroke="currentColor">
      {renderOrbitalSvg(kind, 'currentColor', kind === 'lone_pair' ? 7 : kind === 'radical' ? 3 : 12.5, false)}
    </svg>
  );
}
