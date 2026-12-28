import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Atom3D } from '../types';
import { COVALENT_RADII, CPK_COLORS } from '../chemistry/elements';
import { buildGaussianCom, buildZMatrix } from '../chemistry/zmatrix';
import type { VibrationalModeEntry } from '../parsers/compChemParser';
import { type CubeVolume, extractCubeIsosurface } from '../parsers/cubeParser';
import { EditableNumber } from './EditableNumber';
import { type AppLang, bi } from '../i18n';

type Props = {
  lang?: AppLang;
  atoms: Atom3D[];
  totalCharge: number;
  title: string;
  vibMode?: VibrationalModeEntry;
  cubeVolume?: CubeVolume;
  onClose: () => void;
  xyzText?: string;
  onDownloadXyz?: () => void;
  onDownloadZmat?: (zmatText: string) => void;
  onCopyCoords?: (text: string, format: 'xyz' | 'zmat') => void;
  onDownloadGaussian?: (comText: string) => void;
  onOpenCompChem?: () => void;
};

export function Viewer3DModal({
  lang = 'es',
  atoms,
  totalCharge,
  title,
  vibMode,
  cubeVolume,
  onClose,
  xyzText,
  onDownloadXyz,
  onDownloadZmat,
  onCopyCoords,
  onDownloadGaussian,
  onOpenCompChem,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [viewMode, setViewMode] = useState<'3d' | 'coords'>('3d');
  const [coordFormat, setCoordFormat] = useState<'xyz' | 'zmat'>('xyz');
  const [copiedFormat, setCopiedFormat] = useState<'xyz' | 'zmat' | null>(null);
  const [rot, setRot] = useState({ x: 0.35, y: 0.55 });
  const [zoom, setZoom] = useState(1);
  const [picked, setPicked] = useState<number[]>([]);

  // Vibrational mode animation state
  const [animPlaying, setAnimPlaying] = useState(true);
  const [animAmp, setAnimAmp] = useState(0.55);
  const [showVectors, setShowVectors] = useState(true);
  const phaseRef = useRef(0);
  const projectedRef = useRef<Array<{ idx: number; element: string; sx: number; sy: number; vx2?: number; vy2?: number; z: number; r: number }>>([]);

  // Volumetric .cube orbital / density isosurface state
  const defaultIso = useMemo(() => {
    if (!cubeVolume) return 0.03;
    return cubeVolume.hasNegative
      ? Number(Math.min(0.06, Math.max(0.005, cubeVolume.maxAbs * 0.18)).toFixed(3))
      : Number(Math.min(0.04, Math.max(0.002, cubeVolume.maxAbs * 0.08)).toFixed(3));
  }, [cubeVolume]);
  const [isovalue, setIsovalue] = useState(defaultIso);
  useEffect(() => {
    setIsovalue(defaultIso);
  }, [defaultIso]);
  const [lobeOpacity, setLobeOpacity] = useState(42);

  const dragging = useRef<{ x: number; y: number } | null>(null);
  const moved = useRef(false);
  const zmatText = useMemo(() => buildZMatrix(atoms), [atoms]);
  const resolvedXyzText = useMemo(() => {
    if (xyzText && xyzText.trim()) return xyzText;
    const rows = atoms.map((a) => `${a.element} ${a.x.toFixed(6)} ${a.y.toFixed(6)} ${a.z.toFixed(6)}`);
    return `${atoms.length}\n${title || 'RadiCraft'}\n${rows.join('\n')}\n`;
  }, [xyzText, atoms, title]);
  const activeCoordText = coordFormat === 'xyz' ? resolvedXyzText : zmatText;
  const copyFeedbackTimer = useRef<number | null>(null);
  useEffect(() => () => {
    if (copyFeedbackTimer.current) window.clearTimeout(copyFeedbackTimer.current);
  }, []);
  const handleCopyCoords = async () => {
    try {
      if (onCopyCoords) {
        onCopyCoords(activeCoordText, coordFormat);
      } else {
        await navigator.clipboard?.writeText(activeCoordText);
      }
      setCopiedFormat(coordFormat);
      if (copyFeedbackTimer.current) window.clearTimeout(copyFeedbackTimer.current);
      copyFeedbackTimer.current = window.setTimeout(() => setCopiedFormat(null), 1800);
    } catch {
      setCopiedFormat(null);
    }
  };

  const centroid = useMemo(() => {
    if (!atoms.length) return { cx: 0, cy: 0, cz: 0 };
    return {
      cx: atoms.reduce((s, a) => s + a.x, 0) / atoms.length,
      cy: atoms.reduce((s, a) => s + a.y, 0) / atoms.length,
      cz: atoms.reduce((s, a) => s + a.z, 0) / atoms.length,
    };
  }, [atoms]);

  const baseCentered = useMemo(
    () => atoms.map((a) => ({ ...a, x: a.x - centroid.cx, y: a.y - centroid.cy, z: a.z - centroid.cz })),
    [atoms, centroid],
  );

  // Equilibrium bonds computed once from un-displaced geometry so bonds never flicker during vibration
  const bonds = useMemo(() => {
    const list: Array<[number, number]> = [];
    for (let i = 0; i < baseCentered.length; i += 1) {
      for (let j = i + 1; j < baseCentered.length; j += 1) {
        const a = baseCentered[i], b = baseCentered[j];
        const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
        const rSum = (COVALENT_RADII[a.element] ?? 0.77) + (COVALENT_RADII[b.element] ?? 0.77);
        if (d > 0.35 && d <= rSum + 0.42) list.push([i, j]);
      }
    }
    return list;
  }, [baseCentered]);

  const isoPoints = useMemo(() => {
    if (!cubeVolume) return [];
    const pts = extractCubeIsosurface(cubeVolume, isovalue);
    return pts.map((pt) => ({
      ...pt,
      x: pt.x - centroid.cx,
      y: pt.y - centroid.cy,
      z: pt.z - centroid.cz,
    }));
  }, [cubeVolume, isovalue, centroid]);

  const sceneScale = useMemo(() => {
    const W = 540, H = 360;
    const maxAtomR = Math.max(2.2, ...baseCentered.map((a) => Math.hypot(a.x, a.y, a.z)));
    const maxIsoR = isoPoints.length ? Math.max(2.2, ...isoPoints.map((p) => Math.hypot(p.x, p.y, p.z))) : 2.2;
    const maxR = Math.max(maxAtomR, maxIsoR * 0.92);
    return ((Math.min(W, H) * 0.36) / maxR) * zoom;
  }, [baseCentered, isoPoints, zoom]);

  const projectedIso = useMemo(() => {
    if (!isoPoints.length || !cubeVolume) return [];
    const W = 540, H = 360;
    const cosX = Math.cos(rot.x), sinX = Math.sin(rot.x);
    const cosY = Math.cos(rot.y), sinY = Math.sin(rot.y);
    const voxelStep = Math.max(0.14, Math.hypot(...cubeVolume.ax));
    return isoPoints.map((pt) => {
      const x1 = pt.x * cosY + pt.z * sinY;
      const z1 = -pt.x * sinY + pt.z * cosY;
      const y2 = pt.y * cosX - z1 * sinX;
      const z2 = pt.y * sinX + z1 * cosX;
      const persp = 14 / (14 - z2 * 0.45);
      return {
        sx: W / 2 + x1 * sceneScale * persp,
        sy: H / 2 - y2 * sceneScale * persp,
        z: z2,
        r: Math.max(2.6, voxelStep * sceneScale * 0.78 * persp),
        sign: pt.sign,
      };
    });
  }, [isoPoints, cubeVolume, rot, sceneScale]);

  const drawScene = useCallback((phaseVal: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 540, H = 360;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
      canvas.width = W * dpr;
      canvas.height = H * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#141720';
    ctx.fillRect(0, 0, W, H);

    const cosX = Math.cos(rot.x), sinX = Math.sin(rot.x);
    const cosY = Math.cos(rot.y), sinY = Math.sin(rot.y);
    const factor = vibMode?.displacements?.length ? Math.sin(phaseVal) * animAmp : 0;

    const proj = baseCentered.map((base, idx) => {
      const dv = vibMode?.displacements?.[idx];
      const ax = dv ? base.x + dv[0] * factor : base.x;
      const ay = dv ? base.y + dv[1] * factor : base.y;
      const az = dv ? base.z + dv[2] * factor : base.z;
      const x1 = ax * cosY + az * sinY;
      const z1 = -ax * sinY + az * cosY;
      const y2 = ay * cosX - z1 * sinX;
      const z2 = ay * sinX + z1 * cosX;
      const persp = 14 / (14 - z2 * 0.45);
      let vx2: number | undefined;
      let vy2: number | undefined;
      if (dv && showVectors && Math.hypot(dv[0], dv[1], dv[2]) > 0.08) {
        const tx = ax + dv[0] * 1.15, ty = ay + dv[1] * 1.15, tz = az + dv[2] * 1.15;
        const tx1 = tx * cosY + tz * sinY;
        const tz1 = -tx * sinY + tz * cosY;
        const ty2 = ty * cosX - tz1 * sinX;
        vx2 = W / 2 + tx1 * sceneScale * persp;
        vy2 = H / 2 - ty2 * sceneScale * persp;
      }
      return {
        idx,
        element: base.element,
        sx: W / 2 + x1 * sceneScale * persp,
        sy: H / 2 - y2 * sceneScale * persp,
        vx2,
        vy2,
        z: z2,
        r: Math.max(5, (base.element === 'H' ? 7 : 12) * Math.sqrt(zoom) * persp),
      };
    });
    projectedRef.current = proj;

    const pickedSet = new Set(picked);
    type DrawItem = { z: number; draw: () => void };
    const queue: DrawItem[] = [];

    for (const [i, j] of bonds) {
      const a = proj[i], b = proj[j];
      if (!a || !b) continue;
      queue.push({
        z: (a.z + b.z) / 2 - 0.05,
        draw: () => {
          ctx.beginPath();
          ctx.moveTo(a.sx, a.sy);
          ctx.lineTo(b.sx, b.sy);
          ctx.strokeStyle = '#9aa4b8';
          ctx.lineWidth = Math.max(2, 3.6 * Math.sqrt(zoom));
          ctx.lineCap = 'round';
          ctx.stroke();
        },
      });
    }

    for (const p of proj) {
      queue.push({
        z: p.z,
        draw: () => {
          const base = CPK_COLORS[p.element] ?? '#8b95a5';
          const grad = ctx.createRadialGradient(p.sx - p.r * 0.3, p.sy - p.r * 0.35, p.r * 0.1, p.sx, p.sy, p.r);
          grad.addColorStop(0, '#ffffff');
          grad.addColorStop(0.35, base);
          grad.addColorStop(1, '#0c0e14');
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, p.r, 0, Math.PI * 2);
          ctx.fillStyle = grad;
          ctx.fill();
          if (pickedSet.has(p.idx)) {
            ctx.strokeStyle = '#ffd166';
            ctx.lineWidth = 2.5;
            ctx.stroke();
          }
          if (p.vx2 !== undefined && p.vy2 !== undefined) {
            const dx = p.vx2 - p.sx, dy = p.vy2 - p.sy;
            const len = Math.hypot(dx, dy);
            if (len > 4) {
              const ux = dx / len, uy = dy / len;
              const col = vibMode && vibMode.freq < 0 ? '#f43f5e' : '#38bdf8';
              ctx.beginPath();
              ctx.moveTo(p.sx, p.sy);
              ctx.lineTo(p.vx2, p.vy2);
              ctx.strokeStyle = col;
              ctx.lineWidth = 2;
              ctx.stroke();
              ctx.beginPath();
              ctx.moveTo(p.vx2, p.vy2);
              ctx.lineTo(p.vx2 - ux * 6 - uy * 3.5, p.vy2 - uy * 6 + ux * 3.5);
              ctx.lineTo(p.vx2 - ux * 6 + uy * 3.5, p.vy2 - uy * 6 - ux * 3.5);
              ctx.closePath();
              ctx.fillStyle = col;
              ctx.fill();
            }
          }
        },
      });
    }

    const alpha = Math.max(0.08, Math.min(0.9, lobeOpacity / 100));
    for (const ip of projectedIso) {
      queue.push({
        z: ip.z,
        draw: () => {
          ctx.beginPath();
          ctx.arc(ip.sx, ip.sy, ip.r, 0, Math.PI * 2);
          ctx.fillStyle = ip.sign > 0 ? `rgba(99, 102, 241, ${alpha})` : `rgba(244, 63, 94, ${alpha})`;
          ctx.fill();
        },
      });
    }

    queue.sort((a, b) => a.z - b.z);
    for (const item of queue) item.draw();
  }, [baseCentered, bonds, projectedIso, rot, zoom, sceneScale, picked, lobeOpacity, vibMode, animAmp, showVectors]);

  useEffect(() => {
    if (viewMode === '3d') drawScene(phaseRef.current);
  }, [drawScene, viewMode]);

  useEffect(() => {
    if (!vibMode || !animPlaying || viewMode !== '3d') return;
    let raf = 0;
    const t0 = performance.now() - (phaseRef.current / (Math.PI * 2.6)) * 1000;
    const tick = (now: number) => {
      phaseRef.current = ((now - t0) / 1000) * Math.PI * 2.6;
      drawScene(phaseRef.current);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [vibMode, animPlaying, viewMode, drawScene]);

  const exportSnapshotPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `${(title || 'radicraft_3d').replace(/[^a-z0-9_\-]+/gi, '_')}.png`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }, 'image/png');
  };

  const measurement = useMemo(() => {
    if (picked.length === 2) {
      const a = atoms[picked[0]], b = atoms[picked[1]];
      if (!a || !b) return '';
      const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
      return `${bi(lang, 'Distancia', 'Distance')} ${a.element}${picked[0] + 1}–${b.element}${picked[1] + 1}: ${d.toFixed(3)} Å`;
    }
    if (picked.length === 3) {
      const a = atoms[picked[0]], b = atoms[picked[1]], c = atoms[picked[2]];
      if (!a || !b || !c) return '';
      const v1 = [a.x - b.x, a.y - b.y, a.z - b.z];
      const v2 = [c.x - b.x, c.y - b.y, c.z - b.z];
      const dot = v1[0] * v2[0] + v1[1] * v2[1] + v1[2] * v2[2];
      const n1 = Math.hypot(...v1) || 1, n2 = Math.hypot(...v2) || 1;
      const ang = (Math.acos(Math.max(-1, Math.min(1, dot / (n1 * n2)))) * 180) / Math.PI;
      return `${bi(lang, 'Ángulo', 'Angle')} ${a.element}${picked[0] + 1}–${b.element}${picked[1] + 1}–${c.element}${picked[2] + 1}: ${ang.toFixed(1)}°`;
    }
    return bi(lang, 'Arrastra para rotar · Rueda para zoom · Clic en 2–3 átomos para medir', 'Drag to rotate · Scroll to zoom · Click 2–3 atoms to measure');
  }, [picked, atoms, lang]);

  const headerEyebrow = cubeVolume
    ? bi(lang, `VISOR DE ORBITALES / DENSIDAD .CUBE · ${cubeVolume.nx}×${cubeVolume.ny}×${cubeVolume.nz}`, `.CUBE ORBITAL / DENSITY VIEWER · ${cubeVolume.nx}×${cubeVolume.ny}×${cubeVolume.nz}`)
    : vibMode
      ? bi(lang, `ANIMACIÓN DE MODO VIBRACIONAL · ${vibMode.freq < 0 ? 'ESTADO DE TRANSICIÓN TS‡' : 'IR'}`, `VIBRATIONAL MODE ANIMATION · ${vibMode.freq < 0 ? 'TRANSITION STATE TS‡' : 'IR'}`)
      : bi(lang, 'CONFORMERO 3D · MMFF94', '3D CONFORMER · MMFF94');

  const headerTitle = cubeVolume
    ? cubeVolume.title
    : vibMode
      ? `${vibMode.freq < 0 ? '⚡ ' : ''}${Math.abs(vibMode.freq).toFixed(1)}${vibMode.freq < 0 ? 'i' : ''} cm⁻¹ (${atoms.length} ${bi(lang, 'átomos', 'atoms')})`
      : bi(lang, `Vista previa 3D (${atoms.length} átomos)`, `3D Preview (${atoms.length} atoms)`);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="dialog viewer-3d-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <div>
            <span className="eyebrow">{headerEyebrow}</span>
            <h2>{headerTitle}</h2>
          </div>
          <button onClick={onClose}>×</button>
        </div>

        {!cubeVolume && !vibMode && (
          <div className="cc-tabs" style={{ marginBottom: 10 }}>
            <button className={viewMode === '3d' ? 'active' : ''} onClick={() => setViewMode('3d')}>{bi(lang, 'Vista 3D interactiva', 'Interactive 3D view')}</button>
            <button className={viewMode === 'coords' ? 'active' : ''} onClick={() => setViewMode('coords')}>{bi(lang, 'Coordenadas (XYZ / Z-Matrix)', 'Coordinates (XYZ / Z-Matrix)')}</button>
          </div>
        )}

        {vibMode && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 10, flexWrap: 'wrap', fontSize: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button type="button" className="outline-btn" style={{ height: 28, padding: '0 10px' }} onClick={() => setAnimPlaying((p) => !p)}>
                {animPlaying ? bi(lang, '⏸ Pausar', '⏸ Pause') : bi(lang, '▶ Animar', '▶ Play')}
              </button>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                <input type="checkbox" checked={showVectors} onChange={(e) => setShowVectors(e.target.checked)} />
                {bi(lang, 'Vectores', 'Vectors')}
              </label>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span>{bi(lang, 'Amplitud:', 'Amplitude:')}</span>
              <EditableNumber lang={lang} value={animAmp} min={0.1} max={1.6} step={0.05} decimals={2} suffix=" Å" onChange={setAnimAmp} />
              <input type="range" min={0.15} max={1.4} step={0.05} value={animAmp} onChange={(e) => setAnimAmp(Number(e.target.value))} style={{ width: 95 }} />
            </div>
          </div>
        )}

        {cubeVolume && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 10, flexWrap: 'wrap', fontSize: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span>{bi(lang, 'Isovalor:', 'Isovalue:')}</span>
              <EditableNumber lang={lang} value={isovalue} min={0.001} max={0.3} step={0.002} decimals={3} onChange={setIsovalue} />
              <input type="range" min={0.002} max={Math.min(0.25, Math.max(0.08, cubeVolume.maxAbs * 0.6))} step={0.002} value={isovalue} onChange={(e) => setIsovalue(Number(e.target.value))} style={{ width: 105 }} />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span>{bi(lang, 'Opacidad:', 'Opacity:')}</span>
              <EditableNumber lang={lang} value={lobeOpacity} min={10} max={90} suffix="%" onChange={setLobeOpacity} />
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginLeft: 4, fontSize: 11 }}>
                <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#6366f1', display: 'inline-block' }} /> +
                {cubeVolume.hasNegative && <><span style={{ width: 9, height: 9, borderRadius: '50%', background: '#f43f5e', display: 'inline-block', marginLeft: 4 }} /> −</>}
              </span>
            </div>
          </div>
        )}

        {viewMode === '3d' ? (
          <>
            <canvas
              ref={canvasRef}
              width={540}
              height={360}
              className="viewer-3d-canvas"
              onPointerDown={(e) => {
                dragging.current = { x: e.clientX, y: e.clientY };
                moved.current = false;
                e.currentTarget.setPointerCapture?.(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (!dragging.current) return;
                const dx = e.clientX - dragging.current.x;
                const dy = e.clientY - dragging.current.y;
                if (Math.hypot(dx, dy) > 3) moved.current = true;
                setRot((r) => ({ x: r.x + dy * 0.01, y: r.y + dx * 0.01 }));
                dragging.current = { x: e.clientX, y: e.clientY };
              }}
              onPointerUp={(e) => {
                const wasClick = !moved.current;
                dragging.current = null;
                if (wasClick) {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const x = ((e.clientX - rect.left) / rect.width) * 540;
                  const y = ((e.clientY - rect.top) / rect.height) * 360;
                  const hit = [...projectedRef.current].sort((a, b) => b.z - a.z).find((p) => Math.hypot(p.sx - x, p.sy - y) <= p.r + 4);
                  if (hit) setPicked((prev) => prev.length >= 3 ? [hit.idx] : [...prev, hit.idx]);
                  else setPicked([]);
                }
              }}
              onWheel={(e) => {
                e.preventDefault();
                setZoom((z) => Math.max(0.4, Math.min(2.6, z + (e.deltaY < 0 ? 0.12 : -0.12))));
              }}
            />
            <div className="viewer-3d-measure">{measurement}</div>
          </>
        ) : (
          <div style={{ display: 'grid', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <div className="export-scope-row" style={{ marginBottom: 0, minWidth: 240 }}>
                <button
                  type="button"
                  className={coordFormat === 'xyz' ? 'active' : ''}
                  onClick={() => { setCoordFormat('xyz'); setCopiedFormat(null); }}
                >
                  {bi(lang, 'XYZ (cartesianas)', 'XYZ (Cartesian)')}
                </button>
                <button
                  type="button"
                  className={coordFormat === 'zmat' ? 'active' : ''}
                  onClick={() => { setCoordFormat('zmat'); setCopiedFormat(null); }}
                >
                  {bi(lang, 'Z-Matrix (internas)', 'Z-Matrix (internal)')}
                </button>
              </div>
              <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 600 }}>
                {atoms.length} {bi(lang, 'átomos', 'atoms')}
              </span>
            </div>
            <textarea className="cc-preview" rows={13} value={activeCoordText} readOnly spellCheck={false} />
          </div>
        )}

        <div className="dialog-actions">
          {viewMode === '3d' ? (
            <>
              <button className="outline-btn" onClick={() => { setRot({ x: 0.35, y: 0.55 }); setZoom(1); setPicked([]); }}>{bi(lang, 'Reset vista', 'Reset view')}</button>
              <button className="outline-btn" onClick={exportSnapshotPng}>{bi(lang, 'Guardar PNG 3D', 'Save 3D PNG')}</button>
            </>
          ) : (
            <button type="button" className="outline-btn" onClick={() => void handleCopyCoords()}>
              {copiedFormat === coordFormat
                ? bi(lang, '✓ Copiado', '✓ Copied')
                : coordFormat === 'xyz'
                  ? bi(lang, 'Copiar XYZ', 'Copy XYZ')
                  : bi(lang, 'Copiar Z-Matrix', 'Copy Z-Matrix')}
            </button>
          )}
          {!cubeVolume && !vibMode && (
            <>
              {onOpenCompChem ? (
                <button className="outline-btn" onClick={onOpenCompChem}>Gaussian / ORCA…</button>
              ) : (
                onDownloadGaussian && <button className="outline-btn" onClick={() => onDownloadGaussian(buildGaussianCom(atoms, totalCharge, title))}>{bi(lang, 'Descargar .com', 'Download .com')}</button>
              )}
              {viewMode === 'coords' ? (
                coordFormat === 'zmat'
                  ? onDownloadZmat && <button className="primary-btn" onClick={() => onDownloadZmat(zmatText)}>{bi(lang, 'Descargar .zmat', 'Download .zmat')}</button>
                  : onDownloadXyz && <button className="primary-btn" onClick={onDownloadXyz}>{bi(lang, 'Descargar .xyz', 'Download .xyz')}</button>
              ) : (
                <>
                  {onDownloadZmat && <button className="outline-btn" onClick={() => onDownloadZmat(zmatText)}>{bi(lang, 'Descargar .zmat', 'Download .zmat')}</button>}
                  {onDownloadXyz && <button className="primary-btn" onClick={onDownloadXyz}>{bi(lang, 'Descargar .xyz', 'Download .xyz')}</button>}
                </>
              )}
            </>
          )}
          {(cubeVolume || vibMode) && (
            <button className="primary-btn" onClick={onClose}>{bi(lang, 'Cerrar', 'Close')}</button>
          )}
        </div>
      </div>
    </div>
  );
}
