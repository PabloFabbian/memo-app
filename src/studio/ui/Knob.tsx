'use client';

import { useRef, type KeyboardEvent, type PointerEvent } from 'react';

interface Props {
  value: number;
  label: string;
  size?: number;
  onChange: (value: number) => void;
}

const REST = 70;

export function Knob({ value, label, size = 54, onChange }: Props) {
  const drag = useRef<{ y: number; from: number } | null>(null);
  const angle = -135 + 2.7 * value;

  const down = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { y: event.clientY, from: value };
  };

  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const next = drag.current.from + (drag.current.y - event.clientY) * 0.8;
    onChange(Math.max(0, Math.min(100, Math.round(next))));
  };

  const up = (event: PointerEvent<HTMLDivElement>) => {
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const key = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 10 : 2;
    let next: number | null = null;
    if (event.key === 'ArrowUp' || event.key === 'ArrowRight') next = value + step;
    else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') next = value - step;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = 100;
    if (next === null) return;
    event.preventDefault();
    event.stopPropagation();
    onChange(Math.max(0, Math.min(100, next)));
  };

  return (
    <div
      className="st-knob"
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      style={{ width: size, height: size }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onDoubleClick={() => onChange(REST)}
      onKeyDown={key}
    >
      <svg width={size} height={size} viewBox="0 0 56 56" aria-hidden="true">
        <circle cx="28" cy="28" r="23" fill="var(--st-bg)" stroke="var(--st-bd)" strokeWidth="1.5" />
        <line x1="28" y1="28" x2="28" y2="9" stroke="var(--st-tx)" strokeWidth="3.5" strokeLinecap="round" transform={`rotate(${angle} 28 28)`} />
      </svg>
    </div>
  );
}
