import { useEffect, useRef, type RefObject } from 'react';

const BLOCK = 'input, textarea, select, audio, video, dialog, [data-noswipe], .swipe, .dial';
const MIN = 90;
const EDGE = 28;
const MAX_MS = 700;

type Side = 'next' | 'prev';

function scrollsSideways(el: Element | null, root: Element): boolean {
  for (let node = el; node && node !== root; node = node.parentElement) {
    if (node.scrollWidth > node.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(node).overflowX)) return true;
  }
  return false;
}

function ownedBySongs(target: Element | null, side: Side): boolean {
  const zone = target?.closest<HTMLElement>('[data-songswipe]');
  if (!zone) return false;
  return zone.getAttribute(side === 'next' ? 'data-can-next' : 'data-can-prev') !== 'false';
}

export function useSectionSwipe(ref: RefObject<HTMLElement | null>, enabled: boolean, onSwipe: (side: Side) => void) {
  const handler = useRef(onSwipe);
  handler.current = onSwipe;
  useEffect(() => {
    const root = ref.current;
    if (!root || !enabled) return;
    let from: { x: number; y: number; at: number; target: Element | null } | null = null;
    const down = (e: TouchEvent) => {
      const t = e.touches[0];
      const target = e.target instanceof Element ? e.target : null;
      const blocked =
        e.touches.length !== 1 ||
        !t ||
        t.clientX < EDGE ||
        t.clientX > window.innerWidth - EDGE ||
        (target !== null && (target.closest(BLOCK) !== null || scrollsSideways(target, root))) ||
        document.body.classList.contains('dragging') ||
        document.querySelector('dialog[open]') !== null;
      from = blocked || !t ? null : { x: t.clientX, y: t.clientY, at: e.timeStamp, target };
    };
    const move = (e: TouchEvent) => {
      if (e.touches.length > 1 || document.body.classList.contains('dragging')) from = null;
    };
    const up = (e: TouchEvent) => {
      const start = from;
      from = null;
      const t = e.changedTouches[0];
      if (!start || !t) return;
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      if (Math.abs(dx) < MIN || Math.abs(dx) < Math.abs(dy) * 2 || e.timeStamp - start.at > MAX_MS) return;
      const side: Side = dx < 0 ? 'next' : 'prev';
      if (ownedBySongs(start.target, side)) return;
      handler.current(side);
    };
    const cancel = () => {
      from = null;
    };
    root.addEventListener('touchstart', down, { passive: true });
    root.addEventListener('touchmove', move, { passive: true });
    root.addEventListener('touchend', up, { passive: true });
    root.addEventListener('touchcancel', cancel, { passive: true });
    return () => {
      root.removeEventListener('touchstart', down);
      root.removeEventListener('touchmove', move);
      root.removeEventListener('touchend', up);
      root.removeEventListener('touchcancel', cancel);
    };
  }, [ref, enabled]);
}
