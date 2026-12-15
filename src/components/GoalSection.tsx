'use client';

import { useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { stripMarks } from '@/lib/format';
import { moveId, shiftId } from '@/lib/goalOrder';
import type { FolderDto, HomeList, NoteDto, PickDto, TodayDto } from '@/lib/types';
import { GoalItem } from './GoalItem';
import { IconCheck, IconChevron, IconGrip, IconPlus } from './icons';
import { Inline } from './Rich';
import { TodayCard } from './TodayCard';
import { useGoalDrag, type DragSource } from './useGoalDrag';

export interface GoalSectionProps {
  desktop: boolean;
  date: string;
  today: TodayDto;
  celebration: number;
  lists: HomeList[];
  folders: FolderDto[];
  queued: Record<number, string[]>;
  onToggle: (note: NoteDto) => void;
  onPick: (note: NoteDto) => void;
  onUnpick: (pick: PickDto) => void;
  onAdd: (folderId: number, body: string) => void;
  onReorder: (folderId: number, before: number[], after: number[]) => void;
  onOpen: (folder: FolderDto) => void;
  onOpenKey: (key: string) => void;
  onEdit: (note: NoteDto) => void;
  onDelete: (note: NoteDto) => void;
  habit?: ReactNode;
}

const OTHER_KEYS = ['objetivos.semanales', 'objetivos.mensuales', 'objetivos.extras'];

const firstLine = (text: string) => text.split('\n')[0];

export function hasGoalContent(lists: HomeList[], folders: FolderDto[], today: TodayDto): boolean {
  return lists.length > 0 || today.picks.length > 0 || OTHER_KEYS.some((key) => folders.some((f) => f.key === key && !f.locked));
}

function Head({ list, onOpen }: { list: HomeList; onOpen: () => void }) {
  const pct = list.total > 0 ? Math.round((list.done / list.total) * 100) : 0;
  return (
    <div className="flex flex-col gap-2 pb-2">
      <div className="flex items-center gap-2.5">
        <span className="kd" />
        <button type="button" onClick={onOpen} className="min-w-0 flex-1 truncate text-left text-[17px] font-bold tracking-tight">
          {list.name}
        </button>
        {list.total > 0 && (
          <span className="flex-none text-[13px] font-medium text-muted">
            {list.done}/{list.total}
          </span>
        )}
      </div>
      <span className="gbar" aria-hidden="true">
        <span style={{ width: `${pct}%` }} />
      </span>
    </div>
  );
}

interface BodyProps {
  list: HomeList;
  queued: string[];
  dragId: number | null;
  draggable: boolean;
  slot: number | null;
  swallowed: () => boolean;
  onBegin: (e: ReactPointerEvent<HTMLElement>, id: number, from: DragSource, label: string, folderId?: number | null) => void;
  onShift: (folderId: number, id: number, delta: number) => void;
  onToggle: (note: NoteDto) => void;
  onPick: (note: NoteDto) => void;
  onAdd: (folderId: number, body: string) => void;
  onEdit: (note: NoteDto) => void;
  onDelete: (note: NoteDto) => void;
  onMore: () => void;
}

function Body({ list, queued, dragId, draggable, slot, swallowed, onBegin, onShift, onToggle, onPick, onAdd, onEdit, onDelete, onMore }: BodyProps) {
  const [value, setValue] = useState('');
  const pending = list.items.filter((n) => !n.done);
  const rest = pending.filter((n) => n.id !== dragId);
  const before = slot !== null && slot < rest.length ? rest[slot].id : null;
  const after = slot !== null && slot >= rest.length && rest.length > 0 ? rest[rest.length - 1].id : null;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      {list.items.length === 0 && queued.length === 0 ? (
        <p className="px-1.5 pt-1 text-[14px] text-faint">Todavía no hay objetivos en esta lista.</p>
      ) : (
        <ul className="flex flex-col" data-reorder={list.folderId}>
          {list.items.map((n) => (
            <GoalItem
              key={n.id}
              note={n}
              onEdit={onEdit}
              onDelete={onDelete}
              className="grl"
              data-item={n.done ? undefined : n.id}
              data-before={before === n.id || undefined}
              data-after={after === n.id || undefined}
              data-dragging={dragId === n.id || undefined}
              onPointerDown={draggable && !n.done ? (e) => onBegin(e, n.id, 'list', stripMarks(firstLine(n.body)), list.folderId) : undefined}
            >
              <button
                type="button"
                role="checkbox"
                aria-checked={n.done}
                className="gi"
                onClick={() => {
                  if (!swallowed()) onToggle(n);
                }}
                onKeyDown={(e) => {
                  if (!e.altKey || n.done || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
                  e.preventDefault();
                  onShift(list.folderId, n.id, e.key === 'ArrowUp' ? -1 : 1);
                }}
              >
                <span className="cb">{n.done && <IconCheck width={14} height={14} strokeWidth={3} />}</span>
                <span className={`line-clamp-2 min-w-0 flex-1 text-[15px] leading-snug transition-colors duration-200 ${n.done ? 'text-faint line-through' : ''}`}>
                  <Inline text={firstLine(n.body)} />
                </span>
              </button>
              {!n.done && !draggable && pending.length > 1 && (
                <span
                  className="ggrip"
                  aria-hidden="true"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onBegin(e, n.id, 'list', stripMarks(firstLine(n.body)), list.folderId);
                  }}
                >
                  <IconGrip width={16} height={16} />
                </span>
              )}
              {!n.done && (
                <button type="button" className="gpick" aria-label={`Agregar a Hoy: ${stripMarks(firstLine(n.body))}`} onClick={() => onPick(n)}>
                  <IconPlus width={13} height={13} strokeWidth={2.4} />
                  Hoy
                </button>
              )}
            </GoalItem>
          ))}
          {queued.map((body, i) => (
            <li key={`queued-${i}`} className="gi pointer-events-none opacity-60">
              <span className="cb" aria-hidden="true" />
              <span className="line-clamp-2 min-w-0 flex-1 text-[15px] leading-snug">
                <Inline text={firstLine(body)} />
              </span>
              <span className="flex-none pt-0.5 text-[12px] text-faint">Sin enviar</span>
            </li>
          ))}
        </ul>
      )}
      {list.total > list.items.length && (
        <button type="button" className="px-1.5 text-left text-[13px] text-muted underline underline-offset-2" onClick={onMore}>
          Ver las {list.total}
        </button>
      )}
      <form
        className="mt-auto pt-1"
        onSubmit={(e) => {
          e.preventDefault();
          const body = value.trim();
          if (!body) return;
          onAdd(list.folderId, body);
          setValue('');
        }}
      >
        <input
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-label={`Agregar a ${list.name}`}
          placeholder="+ Agregar"
          enterKeyHint="done"
          autoComplete="off"
          className="gadd placeholder:text-faint"
        />
      </form>
    </div>
  );
}

export function GoalSection(p: GoalSectionProps) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const reorder = (folderId: number, id: number, move: (ids: number[]) => number[]) => {
    const list = p.lists.find((l) => l.folderId === folderId);
    if (!list) return;
    const ids = list.items.filter((n) => !n.done).map((n) => n.id);
    const next = move(ids);
    if (next !== ids) p.onReorder(folderId, ids, next);
  };
  const { drag, begin, swallowed } = useGoalDrag(
    (id, from) => {
      if (from === 'list') {
        const note = p.lists.flatMap((l) => l.items).find((n) => n.id === id);
        if (note) p.onPick(note);
        return;
      }
      const pick = p.today.picks.find((x) => x.note.id === id);
      if (pick) p.onUnpick(pick);
    },
    (folderId, id, index) => reorder(folderId, id, (ids) => moveId(ids, id, index)),
  );
  const shift = (folderId: number, id: number, delta: number) => {
    reorder(folderId, id, (ids) => shiftId(ids, id, delta));
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-item="${id}"] .gi`)?.focus());
  };
  const byId = new Map(p.folders.map((f) => [f.id, f]));
  const others = OTHER_KEYS.map((key) => p.folders.find((f) => f.key === key)).filter((f): f is FolderDto => f !== undefined && !f.locked);
  if (!hasGoalContent(p.lists, p.folders, p.today)) return null;
  const accent = p.folders.find((f) => f.key === 'objetivos')?.color ?? '#2FA866';

  const todayCard = (
    <TodayCard
      desktop={p.desktop}
      date={p.date}
      accent={accent}
      today={p.today}
      celebration={p.celebration}
      dragFrom={drag?.from ?? null}
      dragId={drag?.id ?? null}
      over={drag?.from === 'list' && drag.over}
      swallowed={swallowed}
      onBegin={begin}
      onToggle={p.onToggle}
      onUnpick={p.onUnpick}
      onEdit={p.onEdit}
      onDelete={p.onDelete}
      onHistory={() => p.onOpenKey('objetivos')}
      habit={p.habit}
    />
  );

  const bodyProps = {
    dragId: drag?.id ?? null,
    onShift: shift,
    swallowed,
    onBegin: begin,
    onToggle: p.onToggle,
    onPick: p.onPick,
    onAdd: p.onAdd,
    onEdit: p.onEdit,
    onDelete: p.onDelete,
  };

  const openList = (list: HomeList) => {
    const folder = byId.get(list.folderId);
    if (folder) p.onOpen(folder);
  };

  const otherTerms = others.length > 0 && (
    <div className="gcard" style={{ ['--a' as string]: accent }}>
      <h3 className="pb-2.5 text-[17px] font-bold tracking-tight">Otros plazos</h3>
      <div className="flex flex-wrap gap-2">
        {others.map((f) => (
          <button key={f.id} type="button" className="pill" onClick={() => p.onOpen(f)}>
            {f.name}
            <span className="pl-2 text-muted">{f.count}</span>
          </button>
        ))}
      </div>
    </div>
  );

  if (!p.desktop) {
    const shown = p.lists.filter((l) => l.total > 0 || (p.queued[l.folderId]?.length ?? 0) > 0 || open[l.key] === true);
    const quiet = p.lists.filter((l) => !shown.includes(l));
    return (
      <div className="pb-5">
        {todayCard}
        <section aria-label="Objetivos" className="pt-6">
          <div className="flex items-baseline justify-between gap-3 pb-2">
            <h2 className="text-[17px] font-bold tracking-tight">Objetivos</h2>
            <button type="button" className="text-[13px] text-muted underline underline-offset-2" onClick={() => p.onOpenKey('objetivos')}>
              Ver todos
            </button>
          </div>
          <div className="flex flex-col gap-2.5">
            {shown.map((list) => {
              const isOpen = open[list.key] !== false;
              return (
                <div key={list.key} className="gcard" style={{ ['--a' as string]: list.color }}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={`goals-${list.folderId}`}
                    onClick={() => setOpen((prev) => ({ ...prev, [list.key]: !isOpen }))}
                    className="flex min-h-11 w-full items-center gap-2.5 text-left"
                  >
                    <span className="kd" />
                    <span className="min-w-0 flex-1 truncate text-[16px] font-bold">{list.name}</span>
                    {list.total > 0 && (
                      <span className="flex-none text-[13px] font-medium text-muted">
                        {list.done}/{list.total}
                      </span>
                    )}
                    <IconChevron width={18} height={18} className={`flex-none text-faint transition-transform ${isOpen ? 'rotate-90' : ''}`} />
                  </button>
                  {isOpen && (
                    <div id={`goals-${list.folderId}`} className="vfade pt-1">
                      <Body {...bodyProps} list={list} slot={drag?.folderId === list.folderId ? drag.index : null} queued={p.queued[list.folderId] ?? []} draggable={false} onMore={() => openList(list)} />
                    </div>
                  )}
                </div>
              );
            })}
            {quiet.length > 0 && (
              <div className="gcard" style={{ ['--a' as string]: accent }}>
                <h3 className="pb-2.5 text-[15px] font-bold tracking-tight">Sin objetivos todavía</h3>
                <div className="flex flex-wrap gap-2">
                  {quiet.map((list) => (
                    <button key={list.key} type="button" className="pill" onClick={() => setOpen((prev) => ({ ...prev, [list.key]: true }))}>
                      {list.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {otherTerms}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="mb-8 flex flex-col gap-9">
      {todayCard}
      <section aria-labelledby="goals-title">
        <div className="flex items-baseline justify-between gap-3 pb-3">
          <h2 id="goals-title" className="text-[20px] font-bold tracking-tight">
            Objetivos
          </h2>
          {drag?.from === 'today' ? (
            <span className="text-[13px] text-muted">Soltalo acá para sacarlo de hoy</span>
          ) : (
            <button type="button" className="text-[13px] text-muted underline underline-offset-2" onClick={() => p.onOpenKey('objetivos')}>
              Ver todos
            </button>
          )}
        </div>
        <div className="ggrid" data-drop="lists" data-over={(drag?.from === 'today' && drag.over) || undefined} style={{ ['--a' as string]: accent }}>
          {p.lists.map((list) => (
            <div key={list.key} className="gcard" style={{ ['--a' as string]: list.color }}>
              <Head list={list} onOpen={() => openList(list)} />
              <Body {...bodyProps} list={list} slot={drag?.folderId === list.folderId ? drag.index : null} queued={p.queued[list.folderId] ?? []} draggable onMore={() => openList(list)} />
            </div>
          ))}
          {otherTerms}
        </div>
      </section>
    </div>
  );
}
