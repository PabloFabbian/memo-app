'use client';

import { inkOn } from '@/lib/color';
import { bandAt, bandHours, blockRange, dayBlocks, dayHours, plannedHours, SEMANA_DAY_LETTERS, SEMANA_DAY_NAMES, weekdayIndex, type SemanaDto } from '@/lib/semana';
import { longDate } from '@/lib/time';
import { IconChevron } from './icons';

export function SemanaCard({ semana, now, className = '', onOpen }: { semana: SemanaDto; now: Date; className?: string; onOpen: () => void }) {
  const today = weekdayIndex(now);
  const nowBand = bandAt(now);
  const byId = new Map(semana.activities.map((a) => [a.id, a]));
  const empty = plannedHours(semana.grid) === 0;
  const hours = dayHours(semana.grid[today] ?? '');
  return (
    <button type="button" onClick={onOpen} aria-label={`Semana. ${SEMANA_DAY_NAMES[today]}: ${hours} h planificadas. Abrir`} className={`flex w-full flex-col gap-4 rounded-[var(--r)] border border-line p-4 text-left hover:bg-surface md:p-5 ${className}`}>
      <span className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="text-[17px] font-bold tracking-tight">Hoy</span>
          <span className="truncate text-[13px] text-muted">{longDate(now)}</span>
        </span>
        <span className="flex flex-none items-center gap-1 text-[13px] text-muted">
          Semana
          <IconChevron width={14} height={14} />
        </span>
      </span>
      {empty ? (
        <span className="text-[14px] text-muted">Pintá tus franjas de la semana para ver acá cómo viene el día.</span>
      ) : (
        <span className="flex h-[58px] gap-1" aria-hidden="true">
          {dayBlocks(semana.grid[today] ?? '').map((block) => {
            const activity = byId.get(block.id);
            const weight = Array.from({ length: block.span }, (_, k) => bandHours(block.from + k)).reduce((a, b) => a + b, 0);
            const current = nowBand !== null && nowBand >= block.from && nowBand < block.from + block.span;
            return (
              <span key={block.from} className="relative flex min-w-0 flex-col justify-between overflow-hidden rounded-lg px-2 py-1.5 text-[12px] leading-tight" style={{ flex: weight, background: activity?.color ?? 'var(--surface)', color: activity ? inkOn(activity.color) : 'var(--muted)' }}>
                <span className="truncate font-bold">{activity?.name ?? 'Libre'}</span>
                <span className="truncate opacity-80">{blockRange(block)}</span>
                {current && <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-current ring-2 ring-[color:var(--bg)]" />}
              </span>
            );
          })}
        </span>
      )}
      <span className="grid grid-cols-7 gap-1.5" aria-hidden="true">
        {semana.grid.map((row, d) => (
          <span key={SEMANA_DAY_LETTERS[d]} className="flex flex-col items-center gap-1">
            <span className="flex h-8 w-full flex-col gap-[2px]">
              {[...row].map((c, b) => (
                <span key={b} className="min-h-0 rounded-[3px]" style={{ flex: bandHours(b), background: byId.get(c)?.color ?? 'var(--surface-2)', opacity: d === today ? 1 : 0.75 }} />
              ))}
            </span>
            <span className={`grid h-5 w-full place-items-center rounded-full text-[11px] font-bold ${d === today ? 'bg-btn text-btn-fg' : 'text-muted'}`}>{SEMANA_DAY_LETTERS[d]}</span>
          </span>
        ))}
      </span>
    </button>
  );
}
