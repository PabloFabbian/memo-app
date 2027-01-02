'use client';

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

export type DragSource = 'list' | 'today';
type Zone = 'today' | 'lists';

export interface DragView {
  id: number;
  from: DragSource;
  over: boolean;
  folderId: number | null;
  index: number | null;
}

interface Press {
  id: number;
  from: DragSource;
  label: string;
  folderId: number | null;
  touch: boolean;
  x: number;
  y: number;
  started: boolean;
}

const SLOP = 6;
const HOLD_MS = 260;
const EDGE = 64;
const STEP = 18;

const accepts = (from: DragSource, zone: Zone | null): boolean => (from === 'list' && zone === 'today') || (from === 'today' && zone === 'lists');

function zoneAt(x: number, y: number): Zone | null {
  const zone = document.elementFromPoint(x, y)?.closest('[data-drop]')?.getAttribute('data-drop');
  return zone === 'today' || zone === 'lists' ? zone : null;
}

function indexAt(x: number, y: number, folderId: number, dragged: number): number | null {
  const list = document.elementFromPoint(x, y)?.closest('[data-reorder]');
  if (!list || Number(list.getAttribute('data-reorder')) !== folderId) return null;
  const rows = [...list.querySelectorAll<HTMLElement>('[data-item]')].filter((row) => Number(row.getAttribute('data-item')) !== dragged);
  const boxes = rows.map((row) => row.getBoundingClientRect());
  const wrapped = boxes.some((r) => Math.abs(r.left - boxes[0].left) > 4);
  let index = 0;
  for (const r of boxes) {
    if (wrapped ? y > r.bottom || (y >= r.top && x > r.left + r.width / 2) : y > r.top + r.height / 2) index += 1;
  }
  return index;
}

export function useGoalDrag(onDrop: (id: number, from: DragSource) => void, onReorder: (folderId: number, id: number, index: number) => void) {
  const [drag, setDrag] = useState<DragView | null>(null);
  const swallow = useRef(false);
  const drop = useRef(onDrop);
  const reorder = useRef(onReorder);
  const stop = useRef<(() => void) | null>(null);

  useEffect(() => {
    drop.current = onDrop;
    reorder.current = onReorder;
  });

  useEffect(
    () => () => {
      stop.current?.();
    },
    [],
  );

  const begin = useCallback((e: ReactPointerEvent<HTMLElement>, id: number, from: DragSource, label: string, folderId: number | null = null, immediate = false) => {
    const touch = e.pointerType === 'touch';
    if ((e.pointerType !== 'mouse' && !touch) || e.button !== 0 || stop.current) return;
    if (touch && (from !== 'list' || folderId === null)) return;
    if ((e.target as HTMLElement).closest('.gpick, .hx')) return;
    const press: Press = { id, from, label, folderId, touch, x: e.clientX, y: e.clientY, started: false };
    const pointer = { x: e.clientX, y: e.clientY };
    const scroller = e.currentTarget.closest<HTMLElement>('.scroll-thin');
    let ghost: HTMLDivElement | null = null;
    let frame = 0;
    let hold: ReturnType<typeof setTimeout> | null = null;

    const target = () => {
      const over = !press.touch && accepts(press.from, zoneAt(pointer.x, pointer.y));
      const index = !over && press.from === 'list' && press.folderId !== null ? indexAt(pointer.x, pointer.y, press.folderId, press.id) : null;
      return { over, index };
    };

    const refreshOver = () => {
      const { over, index } = target();
      setDrag((d) => (d && (d.over !== over || d.index !== index) ? { ...d, over, index } : d));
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
      if (hold) clearTimeout(hold);
      hold = null;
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
      if (commit) {
        const { over, index } = target();
        if (over) drop.current(press.id, press.from);
        else if (index !== null && press.folderId !== null) reorder.current(press.folderId, press.id, index);
      }
      setTimeout(() => {
        swallow.current = false;
      }, 0);
      setDrag(null);
    };

    const arm = () => {
      hold = null;
      press.started = true;
      swallow.current = true;
      navigator.vibrate?.(8);
      ghost = document.createElement('div');
      ghost.className = 'dghost';
      ghost.setAttribute('aria-hidden', 'true');
      ghost.textContent = press.label;
      document.body.appendChild(ghost);
      document.body.classList.add('dragging');
      window.getSelection()?.removeAllRanges();
      setDrag({ id: press.id, from: press.from, over: false, folderId: press.folderId, index: null });
      frame = requestAnimationFrame(tick);
      place();
      refreshOver();
    };

    const move = (ev: PointerEvent) => {
      pointer.x = ev.clientX;
      pointer.y = ev.clientY;
      if (!press.started) {
        if (Math.hypot(ev.clientX - press.x, ev.clientY - press.y) >= SLOP) finish(false);
        return;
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
    if (immediate) arm();
    else hold = setTimeout(arm, HOLD_MS);
  }, []);

  const swallowed = useCallback(() => swallow.current, []);

  return { drag, begin, swallowed };
}
