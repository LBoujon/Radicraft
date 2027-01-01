import { useRef, useState, type Dispatch, type PointerEvent as ReactPointerEvent, type SetStateAction } from 'react';
import {
  clampBoxPos,
  type FigureLayout,
  type NmrFigureConfig,
} from '../../chemistry/nmrFigureExport';

export type ExportDragTarget = { kind: 'structure' } | { kind: 'inset'; id: string };

interface DragState {
  target: ExportDragTarget;
  mode: 'move' | 'resize';
  startClientX: number;
  startClientY: number;
  origX: number;
  origY: number;
  origScale: number;
  w: number;
  h: number;
}

export function useNmrExportDrag(
  config: NmrFigureConfig,
  setConfig: Dispatch<SetStateAction<NmrFigureConfig>>,
  layout: FigureLayout,
) {
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const begin = (
    mode: 'move' | 'resize',
    target: ExportDragTarget,
    rect: { x: number; y: number; w: number; h: number },
  ) => (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const captureEl = mode === 'resize' ? e.currentTarget.parentElement : e.currentTarget;
    captureEl?.setPointerCapture(e.pointerId);
    const origScale = target.kind === 'structure'
      ? config.structureScale
      : (config.insets.find((it) => it.id === target.id)?.scale ?? 1);
    dragRef.current = {
      target,
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: rect.x,
      origY: rect.y,
      origScale,
      w: rect.w,
      h: rect.h,
    };
    setDraggingKey(target.kind === 'structure' ? 'structure' : target.id);
  };

  const moveBoxDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const state = dragRef.current;
    const wrap = wrapRef.current;
    if (!state || !wrap) return;
    const bounds = wrap.getBoundingClientRect();
    const scaleX = layout.W / Math.max(1, bounds.width);
    const scaleY = layout.H / Math.max(1, bounds.height);
    if (state.mode === 'resize') {
      const dx = (e.clientX - state.startClientX) * scaleX;
      const dy = (e.clientY - state.startClientY) * scaleY;
      const baseDiag = Math.max(40, Math.hypot(state.w, state.h));
      const deltaDiag = (dx * state.w + dy * state.h) / baseDiag;
      const rawScale = state.origScale * ((baseDiag + deltaDiag) / baseDiag);
      const nextScale = Math.round(Math.max(0.6, Math.min(1.6, rawScale)) * 100) / 100;
      setConfig((prev) => {
        if (state.target.kind === 'structure') {
          return { ...prev, structureScale: nextScale };
        }
        const targetId = state.target.id;
        return {
          ...prev,
          insets: prev.insets.map((it) => (it.id === targetId ? { ...it, scale: nextScale } : it)),
        };
      });
      return;
    }
    const nextPos = clampBoxPos(
      {
        x: state.origX + (e.clientX - state.startClientX) * scaleX,
        y: state.origY + (e.clientY - state.startClientY) * scaleY,
      },
      state.w,
      state.h,
      layout,
    );
    setConfig((prev) => {
      if (state.target.kind === 'structure') {
        return { ...prev, structurePos: nextPos };
      }
      const targetId = state.target.id;
      return {
        ...prev,
        insets: prev.insets.map((it) => (it.id === targetId ? { ...it, pos: nextPos } : it)),
      };
    });
  };

  const endBoxDrag = () => {
    dragRef.current = null;
    setDraggingKey(null);
  };

  return {
    wrapRef,
    draggingKey,
    startBoxDrag: (target: ExportDragTarget, rect: { x: number; y: number; w: number; h: number }) =>
      begin('move', target, rect),
    startBoxResize: (target: ExportDragTarget, rect: { x: number; y: number; w: number; h: number }) =>
      begin('resize', target, rect),
    moveBoxDrag,
    endBoxDrag,
  };
}
