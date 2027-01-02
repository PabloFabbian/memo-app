'use client';

import { useEffect, useState } from 'react';
import { monthKeyOf, monthLabel, shiftMonth } from '@/lib/resumen';
import { toLocal } from '@/lib/time';
import { IconCalendar, IconChevron, IconClose } from './icons';

const SEEN = 'mn_recap_seen';
const FIRST_DAYS = 7;

export const markRecapSeen = (now: Date) => {
  try {
    localStorage.setItem(SEEN, monthKeyOf(now));
  } catch {}
};

export function RecapCard({ now, onOpen }: { now: Date; onOpen: () => void }) {
  const [seen, setSeen] = useState(true);
  const current = monthKeyOf(now);
  useEffect(() => {
    try {
      setSeen(localStorage.getItem(SEEN) === current);
    } catch {
      setSeen(false);
    }
  }, [current]);
  if (seen || toLocal(now).d > FIRST_DAYS) return null;
  const hide = () => {
    markRecapSeen(now);
    setSeen(true);
  };
  return (
    <div className="mb-5 flex items-center gap-1 rounded-[var(--rc)] border border-line-strong bg-surface pr-1">
      <button
        type="button"
        className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-3.5 text-left"
        onClick={() => {
          hide();
          onOpen();
        }}
      >
        <IconCalendar width={20} height={20} className="flex-none" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold">Resumen de {monthLabel(shiftMonth(current, -1), false)}</span>
          <span className="block truncate text-[13px] text-muted">Mirá lo que lograste y compará con el mes anterior</span>
        </span>
        <IconChevron width={16} height={16} className="flex-none text-muted" />
      </button>
      <button type="button" className="grid h-9 w-9 flex-none place-items-center rounded-full text-muted hover:bg-bg" aria-label="Ocultar resumen" onClick={hide}>
        <IconClose width={16} height={16} />
      </button>
    </div>
  );
}
