'use client';

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { moveId, shiftId } from '@/lib/goalOrder';

const SLOP = 6;
const HOLD_MS = 260;
const EDGE = 56;
const STEP = 16;

export interface BeginOptions {
  immediate?: boolean;
}

export function useReorder(ids: number[], scope: string, onCommit: (ids: number[]) => void) {
  const [preview, setPreview] = useState<{ id: number; order: number[] } | null>(null);
  const base = useRef(ids);
  const commit = useRef(onCommit);
  const swallow = useRef(false);
  const stop = useRef<(() => void) | null>(null);

  useEffect(() => {
    base.current = ids;
    commit.current = onCommit;
  });

  useEffect(
    () => () => {
      stop.current?.();
    },
    [],
  );

  const begin = useCallback(
    (e: ReactPointerEvent<HTMLElement>, id: number, label: string, options: BeginOptions = {}) => {
      const touch = e.pointerType === 'touch';
      if ((e.pointerType !== 'mouse' && !touch && e.pointerType !== 'pen') || e.button !== 0 || stop.current) return;
      const start = { x: e.clientX, y: e.clientY };
      const pointer = { x: e.clientX, y: e.clientY };
      const scroller = e.currentTarget.closest<HTMLElement>('[data-rscroll]');
      const origin = base.current;
      let current = origin;
      let started = false;
      let ghost: HTMLDivElement | null = null;
      let frame = 0;
      let hold: ReturnType<typeof setTimeout> | null = null;

      const items = () => [...document.querySelectorAll<HTMLElement>(`[data-rlist="${scope}"] [data-ritem]`)].filter((el) => Number(el.getAttribute('data-ritem')) !== id);

      const aim = () => {
        let index = 0;
        for (const el of items()) {
          const r = el.getBoundingClientRect();
          if (pointer.y > r.top + r.height / 2) index += 1;
        }
        const next = moveId(origin, id, index);
        if (next.some((x, i) => x !== current[i])) {
          current = next;
          setPreview({ id, order: next });
        }
      };

      const place = () => {
        if (ghost) ghost.style.transform = `translate(${pointer.x + 14}px, ${pointer.y + 14}px)`;
      };

      const tick = () => {
        if (scroller) {
          const r = scroller.getBoundingClientRect();
          const top = r.top + EDGE - pointer.y;
          const bottom = pointer.y - (r.bottom - EDGE);
          const dy = top > 0 ? -Math.min(STEP, Math.ceil(top / 4)) : bottom > 0 ? Math.min(STEP, Math.ceil(bottom / 4)) : 0;
          if (dy !== 0) {
            scroller.scrollTop += dy;
            aim();
          }
        }
        frame = requestAnimationFrame(tick);
      };

      const finish = (save: boolean) => {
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
        if (!started) return;
        setTimeout(() => {
          swallow.current = false;
        }, 0);
        setPreview(null);
        if (save && current.some((x, i) => x !== origin[i])) commit.current(current);
      };

      const arm = () => {
        hold = null;
        started = true;
        swallow.current = true;
        navigator.vibrate?.(8);
        ghost = document.createElement('div');
        ghost.className = 'dghost';
        ghost.setAttribute('aria-hidden', 'true');
        ghost.textContent = label;
        document.body.appendChild(ghost);
        document.body.classList.add('dragging');
        window.getSelection()?.removeAllRanges();
        setPreview({ id, order: current });
        frame = requestAnimationFrame(tick);
        place();
        aim();
      };

      const move = (ev: PointerEvent) => {
        pointer.x = ev.clientX;
        pointer.y = ev.clientY;
        if (!started) {
          if (Math.hypot(pointer.x - start.x, pointer.y - start.y) < SLOP) return;
          if (touch && !options.immediate) finish(false);
          else arm();
          return;
        }
        ev.preventDefault();
        place();
        aim();
      };
      const up = () => finish(true);
      const cancel = () => finish(false);
      const key = (ev: KeyboardEvent) => {
        if (ev.key === 'Escape') finish(false);
      };

      window.addEventListener('pointermove', move, { passive: false });
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', cancel);
      window.addEventListener('keydown', key);
      window.addEventListener('blur', cancel);
      stop.current = () => finish(false);
      if (options.immediate) arm();
      else hold = setTimeout(arm, HOLD_MS);
    },
    [scope],
  );

  const swallowed = useCallback(() => swallow.current, []);
  const shift = useCallback((id: number, delta: number) => {
    const next = shiftId(base.current, id, delta);
    if (next !== base.current) commit.current(next);
  }, []);

  return { order: preview?.order ?? ids, dragId: preview?.id ?? null, begin, swallowed, shift };
}
