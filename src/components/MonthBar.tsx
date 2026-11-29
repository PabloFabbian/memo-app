'use client';

import { monthProgress } from '@/lib/time';

export function monthSummary(now: Date): string {
  const p = monthProgress(now);
  const name = p.month.charAt(0).toUpperCase() + p.month.slice(1);
  const left = p.left === 0 ? 'último día' : p.left === 1 ? 'queda 1 día' : `quedan ${p.left} días`;
  return `${name} · día ${p.day} de ${p.days} · ${left}`;
}

export function MonthBar({ now, className = '' }: { now: Date; className?: string }) {
  const p = monthProgress(now);
  const text = monthSummary(now);
  return (
    <div
      role="progressbar"
      aria-label="Avance del mes"
      aria-valuemin={0}
      aria-valuemax={p.days}
      aria-valuenow={p.day}
      aria-valuetext={text}
      title={text}
      className={`monthbar ${className}`}
      style={{ ['--days' as string]: p.days }}
    >
      <span style={{ width: `${p.fraction * 100}%` }} />
    </div>
  );
}
