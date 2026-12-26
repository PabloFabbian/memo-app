'use client';

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

export interface HoldView {
  id: number;
  index: number;
}

const HOLD_MS = 380;
const SLOP = 8;
const EDGE = 56;
const STEP = 16;

function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY;
    if ((overflow === 'auto' || overflow === 'scroll') && node.scrollHeight > node.clientHeight) return node;
  }
  return null;
}

export type HoldLayout = 'list' | 'wrap';

export function useHoldReorder(enabled: boolean, onDrop: (id: number, index: number) => void, layout: HoldLayout = 'list', onDropTo?: (id: number, key: string) => void) {
  const [hold, setHold] = useState<HoldView | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const swallow = useRef(false);
  const stop = useRef<(() => void) | null>(null);
  const drop = useRef(onDrop);
  const dropTo = useRef(onDropTo);

  useEffect(() => {
    drop.current = onDrop;
    dropTo.current = onDropTo;
  });

  useEffect(
    () => () => {
      stop.current?.();
    },
    [],
  );

  const begin = useCallback(
    (e: ReactPointerEvent<HTMLElement>, id: number, label: string, anywhere = false) => {
      if (!enabled || stop.current) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const row = e.currentTarget;
      const wrap = layout === 'wrap';
      const direct = e.pointerType !== 'touch';
      const attr = wrap ? 'data-track' : 'data-song';
      const list = wrap ? row.closest<HTMLElement>('[data-track-list]') : (row.closest('.swipe')?.parentElement ?? null);
      if (!list) return;
      const scroller = scrollParent(row);
      const origin = { x: e.clientX, y: e.clientY };
      const pointer = { x: e.clientX, y: e.clientY };
      let active = false;
      let index = 0;
      let target: string | null = null;
      let ghost: HTMLDivElement | null = null;
      let frame = 0;
      let timer: ReturnType<typeof setTimeout> | null = null;

      const others = () => [...list.querySelectorAll<HTMLElement>(`[${attr}]`)].filter((r) => Number(r.getAttribute(attr)) !== id);

      const count = () => {
        let next = 0;
        for (const r of others()) {
          const box = r.getBoundingClientRect();
          if (wrap) {
            if (pointer.y > box.bottom || (pointer.y >= box.top && pointer.x > box.left + box.width / 2)) next += 1;
          } else if (pointer.y > box.top + box.height / 2) next += 1;
        }
        return next;
      };

      const locate = () => {
        const found = dropTo.current ? (document.elementFromPoint(pointer.x, pointer.y)?.closest<HTMLElement>('[data-album-drop]')?.getAttribute('data-album-drop') ?? null) : null;
        if (found !== target) {
          target = found;
          setOver(found);
        }
        const next = count();
        if (next !== index) {
          index = next;
          setHold({ id, index });
        }
      };

      const place = () => {
        if (ghost) ghost.style.transform = `translate(${Math.max(8, pointer.x - 40)}px, ${pointer.y - 56}px)`;
      };

      const tick = () => {
        if (scroller) {
          const box = scroller.getBoundingClientRect();
          const up = box.top + EDGE - pointer.y;
          const down = pointer.y - (box.bottom - EDGE);
          const dy = up > 0 ? -Math.min(STEP, Math.ceil(up / 4)) : down > 0 ? Math.min(STEP, Math.ceil(down / 4)) : 0;
          if (dy !== 0) {
            scroller.scrollTop += dy;
            locate();
          }
        }
        frame = requestAnimationFrame(tick);
      };

      const block = (ev: TouchEvent) => {
        if (active) ev.preventDefault();
      };
      const quiet = (ev: Event) => ev.preventDefault();

      const finish = (commit: boolean) => {
        if (timer) clearTimeout(timer);
        cancelAnimationFrame(frame);
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', cancel);
        window.removeEventListener('touchmove', block);
        window.removeEventListener('contextmenu', quiet);
        stop.current = null;
        ghost?.remove();
        ghost = null;
        document.body.classList.remove('dragging');
        if (!active) return;
        if (commit) {
          if (target !== null) dropTo.current?.(id, target);
          else drop.current(id, index);
        }
        setOver(null);
        setTimeout(() => {
          swallow.current = false;
        }, 60);
        setHold(null);
      };

      const move = (ev: PointerEvent) => {
        pointer.x = ev.clientX;
        pointer.y = ev.clientY;
        if (!active) {
          const dx = pointer.x - origin.x;
          const dy = pointer.y - origin.y;
          if (Math.hypot(dx, dy) <= SLOP) return;
          if (direct && (wrap || anywhere || Math.abs(dy) >= Math.abs(dx))) {
            if (timer) clearTimeout(timer);
            timer = null;
            start();
          } else {
            finish(false);
            return;
          }
        }
        ev.preventDefault();
        place();
        locate();
      };
      const up = () => finish(true);
      const cancel = () => finish(false);

      const start = () => {
        active = true;
        swallow.current = true;
        navigator.vibrate?.(12);
        window.getSelection()?.removeAllRanges();
        ghost = document.createElement('div');
        ghost.className = 'dghost';
        ghost.setAttribute('aria-hidden', 'true');
        ghost.textContent = label;
        (row.closest('dialog[open]') ?? document.body).appendChild(ghost);
        document.body.classList.add('dragging');
        place();
        index = count();
        setHold({ id, index });
        frame = requestAnimationFrame(tick);
      };

      timer = setTimeout(() => {
        timer = null;
        start();
      }, HOLD_MS);

      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', cancel);
      window.addEventListener('touchmove', block, { passive: false });
      window.addEventListener('contextmenu', quiet);
      stop.current = () => finish(false);
    },
    [enabled, layout],
  );

  const swallowed = useCallback(() => swallow.current, []);

  return { hold, over, begin, swallowed };
}
