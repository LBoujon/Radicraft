import { useMemo } from 'react';
import type { NmrDrawing, NmrSignal } from '../../chemistry/nmrPredictor';
import {
  computeMedianBondLength,
  findBondRingCentroid2D,
  getHeteroatomLabel,
} from '../../chemistry/nmrFigureExport';
import { CPK_COLORS, bi, type NmrModalLang } from './nmrModalUtils';

interface NmrMiniStructureProps {
  lang: NmrModalLang;
  drawing: NmrDrawing;
  signals: NmrSignal[];
  activeAtomIndices: Set<number>;
  onHoverAtom: (idx: number | null) => void;
}

export function NmrMiniStructure({
  lang,
  drawing,
  signals,
  activeAtomIndices,
  onHoverAtom,
}: NmrMiniStructureProps) {
  const miniStruct = useMemo(() => {
    const atoms = drawing.atoms;
    if (!atoms.length) return null;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const a of atoms) {
      if (a.x < minX) minX = a.x;
      if (a.x > maxX) maxX = a.x;
      if (a.y < minY) minY = a.y;
      if (a.y > maxY) maxY = a.y;
    }
    const w = Math.max(40, maxX - minX);
    const h = Math.max(40, maxY - minY);
    const medianLen = computeMedianBondLength(drawing);
    const pad = Math.max(medianLen * 0.55, Math.max(w, h) * 0.12);
    const idToIdx = new Map(atoms.map((a, i) => [a.id, i]));
    return {
      viewBox: `${minX - pad} ${minY - pad} ${w + pad * 2} ${h + pad * 2}`,
      strokeW: Math.max(1.1, medianLen * 0.048),
      gap: Math.max(2.4, medianLen * 0.155),
      fontSize: Math.max(10, medianLen * 0.36),
      haloR: Math.max(9, medianLen * 0.32),
      idToIdx,
    };
  }, [drawing]);

  return (
    <div className="nmr-struct-card">
      <div className="nmr-card-title">
        <span>{bi(lang, 'Estructura 2D interactiva', 'Interactive 2D structure')}</span>
        <small>{bi(lang, 'Pasa el cursor por un átomo', 'Hover an atom')}</small>
      </div>
      {miniStruct ? (
        <svg className="nmr-struct-svg" viewBox={miniStruct.viewBox}>
          {drawing.bonds.map((b) => {
            const ia = miniStruct.idToIdx.get(b.a);
            const ib = miniStruct.idToIdx.get(b.b);
            if (ia === undefined || ib === undefined) return null;
            const a1 = drawing.atoms[ia];
            const a2 = drawing.atoms[ib];
            if (b.kind === 'hbond') return null;
            const dx = a2.x - a1.x;
            const dy = a2.y - a1.y;
            const len = Math.max(1e-4, Math.hypot(dx, dy));
            const ux = dx / len;
            const uy = dy / len;
            const nx = -uy;
            const ny = ux;
            const gap = miniStruct.gap;
            if (b.kind === 'double') {
              const ringCenter = findBondRingCentroid2D(b, drawing.atoms, drawing.bonds);
              if (ringCenter) {
                const midX = (a1.x + a2.x) / 2;
                const midY = (a1.y + a2.y) / 2;
                const sign = (ringCenter.x - midX) * nx + (ringCenter.y - midY) * ny >= 0 ? 1 : -1;
                const inset = len * 0.15;
                return (
                  <g key={b.id} stroke="currentColor" strokeLinecap="round">
                    <line x1={a1.x} y1={a1.y} x2={a2.x} y2={a2.y} strokeWidth={miniStruct.strokeW} />
                    <line
                      x1={a1.x + nx * gap * sign + ux * inset}
                      y1={a1.y + ny * gap * sign + uy * inset}
                      x2={a2.x + nx * gap * sign - ux * inset}
                      y2={a2.y + ny * gap * sign - uy * inset}
                      strokeWidth={miniStruct.strokeW * 0.88}
                    />
                  </g>
                );
              }
              return (
                <g key={b.id} stroke="currentColor" strokeWidth={miniStruct.strokeW * 0.9} strokeLinecap="round">
                  <line x1={a1.x + nx * gap * 0.5} y1={a1.y + ny * gap * 0.5} x2={a2.x + nx * gap * 0.5} y2={a2.y + ny * gap * 0.5} />
                  <line x1={a1.x - nx * gap * 0.5} y1={a1.y - ny * gap * 0.5} x2={a2.x - nx * gap * 0.5} y2={a2.y - ny * gap * 0.5} />
                </g>
              );
            }
            if (b.kind === 'triple') {
              const tg = gap * 0.9;
              return (
                <g key={b.id} stroke="currentColor" strokeWidth={miniStruct.strokeW * 0.82} strokeLinecap="round">
                  <line x1={a1.x} y1={a1.y} x2={a2.x} y2={a2.y} />
                  <line x1={a1.x + nx * tg} y1={a1.y + ny * tg} x2={a2.x + nx * tg} y2={a2.y + ny * tg} />
                  <line x1={a1.x - nx * tg} y1={a1.y - ny * tg} x2={a2.x - nx * tg} y2={a2.y - ny * tg} />
                </g>
              );
            }
            if (b.kind === 'aromatic') {
              const ringCenter = findBondRingCentroid2D(b, drawing.atoms, drawing.bonds);
              if (ringCenter) {
                const midX = (a1.x + a2.x) / 2;
                const midY = (a1.y + a2.y) / 2;
                const sign = (ringCenter.x - midX) * nx + (ringCenter.y - midY) * ny >= 0 ? 1 : -1;
                const inset = len * 0.16;
                return (
                  <g key={b.id} stroke="currentColor" strokeLinecap="round">
                    <line x1={a1.x} y1={a1.y} x2={a2.x} y2={a2.y} strokeWidth={miniStruct.strokeW} />
                    <line
                      x1={a1.x + nx * gap * sign + ux * inset}
                      y1={a1.y + ny * gap * sign + uy * inset}
                      x2={a2.x + nx * gap * sign - ux * inset}
                      y2={a2.y + ny * gap * sign - uy * inset}
                      strokeWidth={miniStruct.strokeW * 0.82}
                      strokeDasharray={`${gap * 0.9} ${gap * 0.65}`}
                    />
                  </g>
                );
              }
            }
            return (
              <line
                key={b.id}
                x1={a1.x}
                y1={a1.y}
                x2={a2.x}
                y2={a2.y}
                stroke="currentColor"
                strokeWidth={miniStruct.strokeW}
                strokeDasharray={b.kind === 'aromatic' ? `${gap * 1.1} ${gap * 0.75}` : undefined}
                strokeLinecap="round"
              />
            );
          })}

          {drawing.atoms.map((a, idx) => {
            const hasSignal = signals.some((s) => s.heavyAtomIndices.includes(idx));
            const isActive = activeAtomIndices.has(idx);
            const label = getHeteroatomLabel(a, drawing);
            const pillW = label ? Math.max(miniStruct.fontSize * 1.15, label.length * miniStruct.fontSize * 0.56 + 4) : 0;
            const pillH = miniStruct.fontSize * 1.18;
            return (
              <g
                key={a.id}
                className={`nmr-atom-node ${hasSignal ? 'has-signal' : ''} ${isActive ? 'active' : ''}`}
                onPointerEnter={() => onHoverAtom(idx)}
                onPointerLeave={() => onHoverAtom(null)}
              >
                <circle cx={a.x} cy={a.y} r={miniStruct.haloR} className="nmr-atom-halo" />
                {label && (
                  <>
                    <rect
                      x={a.x - pillW / 2}
                      y={a.y - pillH / 2}
                      width={pillW}
                      height={pillH}
                      rx={miniStruct.fontSize * 0.25}
                      className="nmr-atom-bg"
                    />
                    <text
                      x={a.x}
                      y={a.y}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={miniStruct.fontSize}
                      fontWeight="700"
                      fill={CPK_COLORS[a.element] ?? 'currentColor'}
                    >
                      {label}
                    </text>
                  </>
                )}
                {isActive && (
                  <circle cx={a.x} cy={a.y} r={miniStruct.haloR * 0.55} className="nmr-atom-dot" />
                )}
              </g>
            );
          })}
        </svg>
      ) : (
        <div className="nmr-empty-box">{bi(lang, 'Sin estructura', 'No structure')}</div>
      )}
    </div>
  );
}
