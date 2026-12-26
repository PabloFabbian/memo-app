import { useEffect, useRef, type RefObject } from 'react';

const MIN = 40;
const MAX_MS = 800;

type Side = 'next' | 'prev';

export function useSectionSwipe(ref: RefObject<HTMLElement | null>, enabled: boolean, onSwipe: (side: Side) => void) {
  const handler = useRef(onSwipe);
  handler.current = onSwipe;
  useEffect(() => {
    const root = ref.current;
    if (!root || !enabled) return;
    let from: { x: number; y: number; at: number } | null = null;
    const down = (e: TouchEvent) => {
      const t = e.touches[0];
      from = e.touches.length === 1 && t ? { x: t.clientX, y: t.clientY, at: e.timeStamp } : null;
    };
    const move = (e: TouchEvent) => {
      if (e.touches.length > 1) from = null;
    };
    const up = (e: TouchEvent) => {
      const start = from;
      from = null;
      const t = e.changedTouches[0];
      if (!start || !t) return;
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      if (Math.abs(dx) < MIN || Math.abs(dx) < Math.abs(dy) * 1.5 || e.timeStamp - start.at > MAX_MS) return;
      handler.current(dx < 0 ? 'prev' : 'next');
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
