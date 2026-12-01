'use client';

import { useCallback, useEffect, useState, type FocusEvent, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';

export type TipSide = 'top' | 'right';

interface TipState {
  x: number;
  y: number;
  side: TipSide | 'bottom';
  start: boolean;
}

export function useTooltip(label: string, side: TipSide = 'top', enabled = true) {
  const [tip, setTip] = useState<TipState | null>(null);
  const hide = useCallback(() => setTip(null), []);

  useEffect(() => {
    if (!enabled) hide();
  }, [enabled, hide]);

  const show = (el: HTMLElement) => {
    if (!enabled) return;
    const r = el.getBoundingClientRect();
    if (side === 'right') return setTip({ x: r.right, y: r.top + r.height / 2, side: 'right', start: false });
    const center = r.left + r.width / 2;
    const start = center < 96;
    const x = start ? Math.max(8, r.left) : center;
    setTip({ x, y: r.top < 48 ? r.bottom : r.top, side: r.top < 48 ? 'bottom' : 'top', start });
  };

  const bind = {
    onPointerEnter: (e: PointerEvent<HTMLElement>) => {
      if (e.pointerType !== 'touch') show(e.currentTarget);
    },
    onPointerLeave: hide,
    onFocus: (e: FocusEvent<HTMLElement>) => {
      if (e.currentTarget.matches(':focus-visible')) show(e.currentTarget);
    },
    onBlur: hide,
  };

  const node =
    tip && typeof document !== 'undefined'
      ? createPortal(
          <span role="tooltip" className={`tip ${tip.side}${tip.start ? ' start' : ''}`} style={{ left: tip.x, top: tip.y }}>
            {label}
          </span>,
          document.body,
        )
      : null;

  return { bind, node, hide };
}
