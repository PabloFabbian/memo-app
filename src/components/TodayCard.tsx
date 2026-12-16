'use client';

import { useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { DAY_TARGET, dayDone } from '@/lib/client/picks';
import { stripMarks } from '@/lib/format';
import type { NoteDto, PickDto, TodayDto } from '@/lib/types';
import { IconCheck, IconClose } from './icons';
import { GoalItem } from './GoalItem';
import { Inline } from './Rich';
import { useTooltip } from './tooltip';
import type { DragSource } from './useGoalDrag';

export interface TodayCardProps {
  desktop: boolean;
  date: string;
  accent: string;
  today: TodayDto;
  celebration: number;
  dragFrom: DragSource | null;
  dragId: number | null;
  over: boolean;
  swallowed: () => boolean;
  onBegin: (e: ReactPointerEvent<HTMLElement>, id: number, from: DragSource, label: string) => void;
  onToggle: (note: NoteDto) => void;
  onUnpick: (pick: PickDto) => void;
  onEdit: (note: NoteDto) => void;
  onDelete: (note: NoteDto) => void;
  onHistory: () => void;
  habit?: ReactNode;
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

export function TodayCard(p: TodayCardProps) {
  const picks = p.today.picks;
  const done = picks.filter((x) => x.note.done).length;
  const complete = dayDone(p.today);
  const [mounted] = useState(p.celebration);
  const fresh = p.celebration !== mounted;
  const empties = Math.max(0, DAY_TARGET - picks.length);
  const pct = picks.length > 0 ? Math.round((done / picks.length) * 100) : 0;

  return (
    <section
      aria-labelledby="today-title"
      className="hoy"
      data-drop="today"
      data-over={p.over || undefined}
      data-ready={(p.dragFrom === 'list' && !p.over) || undefined}
      data-done={complete || undefined}
      data-fresh={fresh && complete ? 'true' : undefined}
      style={{ ['--a' as string]: p.accent }}
    >
      <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between md:gap-4">
        <div className="flex min-w-0 flex-col gap-1.5">
          <h2 id="today-title" className="flex flex-wrap items-baseline gap-x-2.5 text-[22px] leading-tight font-bold tracking-tight md:text-[30px]">
            <span>Hoy</span>
            <span aria-hidden="true" className="font-normal hm">
              |
            </span>
            <span className="ink">{p.date}</span>
          </h2>
          {picks.length === 0 && (
            <p className="text-[14px] hm">
              {p.desktop ? 'Arrastrá hasta acá los objetivos que querés cumplir hoy. Con 3 alcanza.' : 'Arrastrá el asa de un objetivo hasta acá para sumarlo a hoy. Con 3 alcanza.'}
            </p>
          )}
        </div>
        {picks.length > 0 &&
          (complete ? (
            <span className="hdone ink flex-none md:pt-2" key={p.celebration}>
              <span className="hbadge">
                <IconCheck width={16} height={16} strokeWidth={3} />
              </span>
              Día completo
            </span>
          ) : (
            <span className="flex-none text-[13px] font-medium hm md:pt-3">
              {done}/{picks.length}
            </span>
          ))}
      </div>

      {picks.length > 0 && (
        <span className="gbar" aria-hidden="true">
          <span style={{ width: `${pct}%` }} />
        </span>
      )}

      <ul className="hslots" aria-label="Objetivos de hoy">
        {picks.map((pick) => {
          const n = pick.note;
          const label = stripMarks(firstLine(n.body));
          return (
            <GoalItem
              key={n.id}
              note={n}
              onEdit={p.onEdit}
              onDelete={p.onDelete}
              className="hslot"
              data-done={n.done || undefined}
              data-dragging={p.dragId === n.id || undefined}
              onPointerDown={p.desktop && !n.done ? (e) => p.onBegin(e, n.id, 'today', label) : undefined}
            >
              <button
                type="button"
                role="checkbox"
                aria-checked={n.done}
                aria-label={label}
                className="gi"
                onClick={() => {
                  if (!p.swallowed()) p.onToggle(n);
                }}
              >
                <span className="cb">{n.done && <IconCheck width={14} height={14} strokeWidth={3} />}</span>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className={`line-clamp-2 text-[15px] leading-snug transition-colors duration-200 ${n.done ? 'hm line-through' : ''}`}>
                    <Inline text={firstLine(n.body)} />
                  </span>
                  <span className="flex items-center gap-1.5 text-[12px] hm">
                    <span className="kd" style={{ ['--a' as string]: pick.color }} />
                    <span className="truncate">{pick.listName}</span>
                  </span>
                </span>
              </button>
              {!n.done && <Remove label={`Sacar de Hoy: ${label}`} onClick={() => p.onUnpick(pick)} />}
            </GoalItem>
          );
        })}
        {Array.from({ length: empties }, (_, i) => (
          <li key={`empty-${i}`} className="hslot empty" aria-hidden="true">
            {p.desktop ? (p.dragFrom === 'list' ? 'Soltalo acá' : 'Arrastrá un objetivo acá') : i === 0 && picks.length === 0 ? 'Elegí un objetivo de abajo' : ''}
          </li>
        ))}
      </ul>

      <div className="flex items-center justify-between gap-3">
        {p.habit ?? <span />}
        <button type="button" className="py-1 text-[13px] hm underline underline-offset-2" onClick={p.onHistory}>
          Ver historial
        </button>
      </div>
    </section>
  );
}
