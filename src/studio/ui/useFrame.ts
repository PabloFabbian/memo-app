import { useEffect, useRef } from 'react';

export function useFrame(callback: (time: number) => void, active: boolean = true): void {
  const latest = useRef(callback);
  latest.current = callback;
  useEffect(() => {
    if (!active) return;
    let id = 0;
    const loop = (time: number) => {
      latest.current(time);
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [active]);
}
