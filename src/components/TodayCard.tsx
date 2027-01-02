'use client';

import { useState, type ReactNode } from 'react';
import { dayDone } from '@/lib/client/picks';
import { stripMarks } from '@/lib/format';
import type { NoteDto, PickDto, TodayDto } from '@/lib/types';
import { IconCheck, IconClose } from './icons';
import { GoalItem } from './GoalItem';
import { Inline } from './Rich';
import { useTooltip } from './tooltip';

export interface TodayCardProps {
  desktop: boolean;
  date: string;
  accent: string;
  today: TodayDto;
  celebration: number;
  done: number;
  total: number;
  swallowed: () => boolean;
  onToggle: (note: NoteDto) => void;
  onUnpick: (pick: PickDto) => void;
  onEdit: (note: NoteDto) => void;
  onDelete: (note: NoteDto) => void;
  onHistory: () => void;
  onAll: () => void;
  habit?: ReactNode;
  children?: ReactNode;
}

const firstLine = (text: string) => text.split('\n')[0];

function Remove({ label, onClick }: { label: string; onClick: () => void }) {
  const { bind, node } = useTooltip('Sacar de hoy');
  return (
    <>
      <button type="button" className="hx" aria-label={label} onClick={onClick} {...bind}>
        <IconClose width={16} height={16} />
      </button>
      {node}
    </>
  );
}

function Picks(p: TodayCardProps) {
  const picks = p.today.picks;
  if (picks.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-[15px] font-bold tracking-tight">Elegidos para hoy</h3>
      <ul className="hslots" aria-label="Elegidos para hoy">
        {picks.map((pick) => {
          const n = pick.note;
          const label = stripMarks(firstLine(n.body));
          return (
            <GoalItem key={n.id} note={n} onEdit={p.onEdit} onDelete={p.onDelete} className="hslot" data-done={n.done || undefined}>
              <div className="gi">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={n.done}
                  aria-label={label}
                  className="cb relative after:absolute after:-inset-3 after:content-['']"
                  disabled={n.done}
                  onClick={() => {
                    if (!p.swallowed()) p.onToggle(n);
                  }}
                >
                  {n.done && <IconCheck width={14} height={14} strokeWidth={3} />}
                </button>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className={`line-clamp-2 text-[15px] leading-snug transition-colors duration-200 ${n.done ? 'hm line-through' : ''}`}>
                    <Inline text={firstLine(n.body)} />
                  </span>
                  <span className="flex items-center gap-1.5 text-[12px] hm">
                    <span className="kd" style={{ ['--a' as string]: pick.color }} />
                    <span className="truncate">{pick.listName}</span>
                  </span>
                </span>
              </div>
              {!n.done && <Remove label={`Sacar de Hoy: ${label}`} onClick={() => p.onUnpick(pick)} />}
            </GoalItem>
          );
        })}
      </ul>
    </div>
  );
}

export function TodayCard(p: TodayCardProps) {
  const complete = p.total > 0 && p.done === p.total;
  const [mounted] = useState(p.celebration);
  const fresh = p.celebration !== mounted;
  const pct = p.total > 0 ? Math.round((p.done / p.total) * 100) : 0;

  return (
    <section
      aria-labelledby="today-title"
      className="hoy"
      data-done={complete || undefined}
      data-fresh={fresh && dayDone(p.today) ? 'true' : undefined}
      style={{ ['--a' as string]: p.accent }}
    >
      <div className="flex items-start justify-between gap-4">
        <h2 id="today-title" className="flex flex-wrap items-baseline gap-x-2.5 text-[22px] leading-tight font-bold tracking-tight md:text-[30px]">
          <span>Hoy</span>
          <span aria-hidden="true" className="hidden font-normal hm md:inline">
            |
          </span>
          <span className="ink basis-full md:basis-auto">{p.date}</span>
        </h2>
        {p.total > 0 &&
          (complete ? (
            <span className="hdone ink flex-none pt-1 md:pt-2" key={p.celebration}>
              <span className="hbadge">
                <IconCheck width={16} height={16} strokeWidth={3} />
              </span>
              Todo hecho
            </span>
          ) : (
            <span className="flex-none pt-1.5 text-[13px] font-medium hm md:pt-3">
              {p.done}/{p.total}
            </span>
          ))}
      </div>

      {p.total > 0 && (
        <span className="gbar" aria-hidden="true">
          <span style={{ width: `${pct}%` }} />
        </span>
      )}

      <Picks {...p} />

      {p.children}

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        {p.habit ?? <span />}
        <span className="ml-auto flex items-center gap-4 whitespace-nowrap">
          <button type="button" className="py-1 text-[13px] hm underline underline-offset-2" onClick={p.onAll}>
            Ver todos
          </button>
          <button type="button" className="py-1 text-[13px] hm underline underline-offset-2" onClick={p.onHistory}>
            Ver historial
          </button>
        </span>
      </div>
    </section>
  );
}

export function TodayCompact(p: TodayCardProps) {
  const complete = p.total > 0 && p.done === p.total;
  const [mounted] = useState(p.celebration);
  const fresh = p.celebration !== mounted;
  const pct = p.total > 0 ? Math.round((p.done / p.total) * 100) : 0;

  return (
    <section aria-labelledby="today-title" className="flex flex-col gap-3" style={{ ['--a' as string]: p.accent }}>
      <div className="hbar-wrap">
        <div className="hoy hbar" data-done={complete || undefined} data-fresh={fresh && dayDone(p.today) ? 'true' : undefined}>
          <span className="hring" role="img" aria-label={`${pct}% completado`}>
            <svg width="46" height="46" viewBox="0 0 46 46" aria-hidden="true">
              <circle cx="23" cy="23" r="19" fill="none" stroke="color-mix(in srgb, var(--a) 22%, var(--bg))" strokeWidth="5" />
              <circle cx="23" cy="23" r="19" fill="none" stroke="var(--a)" strokeWidth="5" strokeLinecap="round" pathLength={100} strokeDasharray={`${pct} 100`} transform="rotate(-90 23 23)" style={{ transition: 'stroke-dasharray 0.4s' }} />
            </svg>
            <span className="hring-n">{complete ? <IconCheck width={18} height={18} strokeWidth={3} /> : p.done}</span>
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <h2 id="today-title" className="text-[15px] leading-tight font-bold tracking-tight">
              {p.total === 0 ? 'Hoy' : complete ? <span key={p.celebration} className="hdone ink">Todo hecho</span> : `${p.done} de ${p.total} hechas`}
            </h2>
            <span className="truncate pt-0.5 text-[13px] hm">{p.date}</span>
          </span>
        </div>
      </div>

      <Picks {...p} />

      {p.children}

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1.5">
        {p.habit ?? <span />}
        <span className="ml-auto flex items-center gap-4 whitespace-nowrap">
          <button type="button" className="py-1 text-[13px] hm underline underline-offset-2" onClick={p.onAll}>
            Ver todos
          </button>
          <button type="button" className="py-1 text-[13px] hm underline underline-offset-2" onClick={p.onHistory}>
            Ver historial
          </button>
        </span>
      </div>
    </section>
  );
}
