'use client';

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

export type DragSource = 'list' | 'today';
type Zone = 'today' | 'lists';

export interface DragView {
  id: number;
  from: DragSource;
  over: boolean;
}

interface Press {
  id: number;
  from: DragSource;
  label: string;
  x: number;
  y: number;
  started: boolean;
}

const SLOP = 6;
const EDGE = 64;
const STEP = 18;

const accepts = (from: DragSource, zone: Zone | null): boolean => (from === 'list' && zone === 'today') || (from === 'today' && zone === 'lists');

function zoneAt(x: number, y: number): Zone | null {
  const zone = document.elementFromPoint(x, y)?.closest('[data-drop]')?.getAttribute('data-drop');
  return zone === 'today' || zone === 'lists' ? zone : null;
}

export function useGoalDrag(onDrop: (id: number, from: DragSource) => void) {
  const [drag, setDrag] = useState<DragView | null>(null);
  const swallow = useRef(false);
  const drop = useRef(onDrop);
  const stop = useRef<(() => void) | null>(null);

  useEffect(() => {
    drop.current = onDrop;
  });

  useEffect(
    () => () => {
      stop.current?.();
    },
    [],
  );

  const begin = useCallback((e: ReactPointerEvent<HTMLElement>, id: number, from: DragSource, label: string) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || stop.current) return;
    if ((e.target as HTMLElement).closest('.gpick, .hx')) return;
    const press: Press = { id, from, label, x: e.clientX, y: e.clientY, started: false };
    const pointer = { x: e.clientX, y: e.clientY };
    const scroller = e.currentTarget.closest<HTMLElement>('.scroll-thin');
    let ghost: HTMLDivElement | null = null;
    let frame = 0;

    const refreshOver = () => {
      const over = accepts(press.from, zoneAt(pointer.x, pointer.y));
      setDrag((d) => (d && d.over !== over ? { ...d, over } : d));
    };

    const place = () => {
      if (ghost) ghost.style.transform = `translate(${pointer.x + 14}px, ${pointer.y + 14}px)`;
    };

    const tick = () => {
      if (scroller) {
        const r = scroller.getBoundingClientRect();
        const top = r.top + EDGE - pointer.y;
        const bottom = pointer.y - (r.bottom - EDGE);
        const dy = top > 0 ? -Math.min(STEP, Math.ceil(top / 5)) : bottom > 0 ? Math.min(STEP, Math.ceil(bottom / 5)) : 0;
        if (dy !== 0) {
          scroller.scrollTop += dy;
          refreshOver();
        }
      }
      frame = requestAnimationFrame(tick);
    };

    const finish = (commit: boolean) => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key);
      window.removeEventListener('blur', cancel);
      stop.current = null;
      ghost?.remove();
      ghost = null;
      document.body.classList.remove('dragging');
      if (!press.started) return;
      if (commit && accepts(press.from, zoneAt(pointer.x, pointer.y))) drop.current(press.id, press.from);
      setTimeout(() => {
        swallow.current = false;
      }, 0);
      setDrag(null);
    };

    const move = (ev: PointerEvent) => {
      pointer.x = ev.clientX;
      pointer.y = ev.clientY;
      if (!press.started) {
        if (Math.hypot(ev.clientX - press.x, ev.clientY - press.y) < SLOP) return;
        press.started = true;
        swallow.current = true;
        ghost = document.createElement('div');
        ghost.className = 'dghost';
        ghost.setAttribute('aria-hidden', 'true');
        ghost.textContent = press.label;
        document.body.appendChild(ghost);
        document.body.classList.add('dragging');
        window.getSelection()?.removeAllRanges();
        setDrag({ id: press.id, from: press.from, over: false });
        frame = requestAnimationFrame(tick);
      }
      place();
      refreshOver();
    };
    const up = () => finish(true);
    const cancel = () => finish(false);
    const key = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') finish(false);
    };

    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key);
    window.addEventListener('blur', cancel);
    stop.current = () => finish(false);
  }, []);

  const swallowed = useCallback(() => swallow.current, []);

  return { drag, begin, swallowed };
}
