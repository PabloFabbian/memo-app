'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { chordShape, type ChordShape } from '@/lib/chordShape';

const ROWS = 5;
const LEFT = 30;
const GAP = 20;
const TOP = 28;
const CELL = 24;
const WIDTH = LEFT + GAP * 5 + 18;
const HEIGHT = TOP + CELL * ROWS + 8;

const stringX = (i: number) => LEFT + GAP * i;
const rowY = (row: number) => TOP + CELL * row;

export function ChordDiagram({ shape, label }: { shape: ChordShape; label: string }) {
  const { frets, base } = shape;
  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="block h-auto w-[148px]" role="img" aria-label={`Cómo se toca ${label}`}>
      {Array.from({ length: ROWS + 1 }, (_, r) => (
        <line key={`f${r}`} x1={stringX(0)} x2={stringX(5)} y1={rowY(r)} y2={rowY(r)} stroke={r === 0 && base === 1 ? 'var(--fg)' : 'var(--line-strong)'} strokeWidth={r === 0 && base === 1 ? 4 : 1} strokeLinecap="round" />
      ))}
      {Array.from({ length: 6 }, (_, s) => (
        <line key={`s${s}`} x1={stringX(s)} x2={stringX(s)} y1={rowY(0)} y2={rowY(ROWS)} stroke="var(--fg)" strokeWidth={1 + (5 - s) * 0.08} />
      ))}
      {base > 1 && (
        <text x={LEFT - 14} y={rowY(0) + CELL / 2 + 4} textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--fg)">
          {base}
        </text>
      )}
      {frets.map((fret, s) => {
        if (fret === null) {
          return (
            <g key={`m${s}`} stroke="var(--muted)" strokeWidth="1.6" strokeLinecap="round">
              <line x1={stringX(s) - 4} y1={TOP - 16} x2={stringX(s) + 4} y2={TOP - 8} />
              <line x1={stringX(s) + 4} y1={TOP - 16} x2={stringX(s) - 4} y2={TOP - 8} />
            </g>
          );
        }
        if (fret === 0) return <circle key={`o${s}`} cx={stringX(s)} cy={TOP - 12} r={4.5} fill="none" stroke="var(--fg)" strokeWidth="1.6" />;
        const row = fret - base;
        if (row < 0 || row >= ROWS) return null;
        return <circle key={`d${s}`} cx={stringX(s)} cy={rowY(row) + CELL / 2} r={7.5} fill="var(--fg)" />;
      })}
    </svg>
  );
}

interface Spot {
  left: number;
  top: number;
}

export function ChordHint({ chord, className, children }: { chord: string; className?: string; children?: ReactNode }) {
  const shape = useMemo(() => chordShape(chord), [chord]);
  const [open, setOpen] = useState(false);
  const [spot, setSpot] = useState<Spot | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const kind = useRef('mouse');
  const id = useId();

  const close = useCallback(() => setOpen(false), []);

  useLayoutEffect(() => {
    if (!open) {
      setSpot(null);
      return;
    }
    const a = button.current?.getBoundingClientRect();
    const c = card.current?.getBoundingClientRect();
    if (!a || !c) return;
    const margin = 8;
    const below = a.bottom + 8;
    const top = below + c.height + margin <= window.innerHeight ? below : Math.max(margin, a.top - 8 - c.height);
    const left = Math.min(Math.max(margin, a.left + a.width / 2 - c.width / 2), window.innerWidth - c.width - margin);
    setSpot({ left, top });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      const target = e.target as Node;
      if (button.current?.contains(target)) return;
      setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', key);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', key);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open, close]);

  if (!shape) return <span className={className}>{children ?? chord}</span>;

  return (
    <>
      <button
        ref={button}
        type="button"
        className={`${className ?? ''} cursor-pointer`}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        aria-label={`${chord}, ver cómo se toca`}
        onPointerDown={(e) => {
          kind.current = e.pointerType;
        }}
        onPointerEnter={(e) => {
          if (e.pointerType === 'mouse') setOpen(true);
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse') setOpen(false);
        }}
        onFocus={(e) => {
          if (e.currentTarget.matches(':focus-visible')) setOpen(true);
        }}
        onBlur={() => setOpen(false)}
        onClick={() => {
          if (kind.current !== 'mouse') setOpen((v) => !v);
        }}
      >
        {children ?? chord}
      </button>
      {open &&
        createPortal(
          <div
            ref={card}
            id={id}
            role="tooltip"
            className="pointer-events-none fixed z-[90] flex flex-col items-center gap-1 rounded-[var(--r)] border border-line-strong bg-bg px-3 pt-2 pb-1.5 shadow-2xl"
            style={{ left: spot?.left ?? 0, top: spot?.top ?? 0, visibility: spot ? 'visible' : 'hidden' }}
          >
            <strong className="text-[15px] leading-none">{chord}</strong>
            <ChordDiagram shape={shape} label={chord} />
          </div>,
          document.body,
        )}
    </>
  );
}
