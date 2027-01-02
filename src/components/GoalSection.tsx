'use client';

import { useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { stripMarks } from '@/lib/format';
import { moveId, shiftId } from '@/lib/goalOrder';
import type { FolderDto, HomeList, NoteDto, PickDto, TodayDto } from '@/lib/types';
import { GoalItem } from './GoalItem';
import { clearField } from '@/lib/client/ime';
import { IconCheck, IconChevron, IconGrip } from './icons';
import { Inline } from './Rich';
import { TodayCard, TodayCompact } from './TodayCard';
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
  return (
    <div className="flex items-center gap-2.5 pb-1">
      <span className="kd" />
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 truncate text-left text-[16px] font-bold tracking-tight">
        {list.name}
      </button>
      {list.total > 0 && (
        <span className="flex-none text-[13px] font-medium hm">
          {list.done}/{list.total}
        </span>
      )}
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
  onBegin: (e: ReactPointerEvent<HTMLElement>, id: number, from: DragSource, label: string, folderId?: number | null, immediate?: boolean) => void;
  onShift: (folderId: number, id: number, delta: number) => void;
  onToggle: (note: NoteDto) => void;
  onAdd: (folderId: number, body: string) => void;
  onEdit: (note: NoteDto) => void;
  onDelete: (note: NoteDto) => void;
  onMore: () => void;
  wide?: boolean;
  round?: boolean;
}

function Body({ wide, round, list, queued, dragId, draggable, slot, swallowed, onBegin, onShift, onToggle, onAdd, onEdit, onDelete, onMore }: BodyProps) {
  const [value, setValue] = useState('');
  const pending = list.items.filter((n) => !n.done);
  const rest = pending.filter((n) => n.id !== dragId);
  const before = slot !== null && slot < rest.length ? rest[slot].id : null;
  const after = slot !== null && slot >= rest.length && rest.length > 0 ? rest[rest.length - 1].id : null;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      {pending.length === 0 && queued.length === 0 ? (
        <p className="px-1.5 pt-1 text-[14px] text-faint">{list.items.length === 0 ? 'Todavía no hay objetivos en esta lista.' : 'Sin pendientes. Lo cumplido está en el Historial.'}</p>
      ) : (
        <ul className={`flex flex-col ${wide ? 'min-[900px]:grid min-[900px]:grid-cols-2 min-[900px]:gap-x-9' : ''}`} data-reorder={list.folderId}>
          {pending.map((n) => (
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
              {!n.done && (
                <span
                  className="ggrip"
                  aria-hidden="true"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onBegin(e, n.id, 'list', stripMarks(firstLine(n.body)), list.folderId, true);
                  }}
                >
                  <IconGrip width={16} height={16} />
                </span>
              )}
              <div className="gi">
                <span className={`line-clamp-2 min-w-0 flex-1 text-[15px] leading-snug transition-colors duration-200 ${n.done ? 'text-faint line-through' : ''}`}>
                  <Inline text={firstLine(n.body)} />
                </span>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={n.done}
                  aria-label={stripMarks(firstLine(n.body))}
                  className={`cb relative after:absolute after:-inset-3 after:content-['']${round ? ' cbr' : ''}`}
                  onClick={() => {
                    if (!swallowed()) onToggle(n);
                  }}
                  onKeyDown={(e) => {
                    if (!e.altKey || n.done || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
                    e.preventDefault();
                    onShift(list.folderId, n.id, e.key === 'ArrowUp' ? -1 : 1);
                  }}
                >
                  {n.done && <IconCheck width={14} height={14} strokeWidth={3} />}
                </button>
              </div>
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
      {(round ? list.total - list.done > pending.length : list.total > list.items.length) && (
        <button type="button" className="px-1.5 text-left text-[13px] text-muted underline underline-offset-2" onClick={onMore}>
          Ver las {round ? list.total - list.done : list.total}
        </button>
      )}
      <form
        className="mt-auto pt-1"
        onSubmit={(e) => {
          e.preventDefault();
          const body = value.trim();
          if (!body) return;
          onAdd(list.folderId, body);
          clearField(e.currentTarget.querySelector('input'), () => setValue(''));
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

interface FoldProps {
  list: HomeList;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}

function Fold({ list, open, onToggle, children }: FoldProps) {
  const next = list.items.find((n) => !n.done);
  const pct = list.total > 0 ? Math.round((list.done / list.total) * 100) : 0;
  const id = `fold-${list.folderId}`;
  return (
    <section className="hsec" data-open={open || undefined} style={{ ['--a' as string]: list.color }}>
      <button type="button" className="hsec-head" aria-expanded={open} aria-controls={id} onClick={onToggle}>
        <span className="kd" />
        <span className="flex min-w-0 flex-1 flex-col text-left">
          <span className="truncate text-[16px] leading-tight font-bold tracking-tight">{list.name}</span>
          {!open && <span className="truncate pt-0.5 text-[13px] font-normal hm">{next ? `Próxima: ${stripMarks(firstLine(next.body))}` : list.total > 0 ? 'Todo hecho' : 'Sin objetivos todavía'}</span>}
        </span>
        {open && list.total > 0 && (
          <span className="gbar flex-none" style={{ width: 54 }} aria-hidden="true">
            <span style={{ width: `${pct}%` }} />
          </span>
        )}
        {list.total > 0 && (
          <span className="flex-none text-[13px] font-medium hm">
            {list.done}/{list.total}
          </span>
        )}
        <IconChevron width={16} height={16} className="flex-none hm" style={{ transform: `rotate(${open ? -90 : 90}deg)`, transition: 'transform 0.2s' }} />
      </button>
      {open && (
        <div id={id} className="hsec-body">
          {children}
        </div>
      )}
    </section>
  );
}

export function GoalSection(p: GoalSectionProps) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [folded, setFolded] = useState<Record<string, boolean>>({});
  const reorder = (folderId: number, id: number, move: (ids: number[]) => number[]) => {
    const list = p.lists.find((l) => l.folderId === folderId);
    if (!list) return;
    const ids = list.items.filter((n) => !n.done).map((n) => n.id);
    const next = move(ids);
    if (next.join(',') !== ids.join(',')) p.onReorder(folderId, ids, next);
  };
  const { drag, begin, swallowed } = useGoalDrag(
    () => undefined,
    (folderId, id, index) => reorder(folderId, id, (ids) => moveId(ids, id, index)),
  );
  const shift = (folderId: number, id: number, delta: number) => {
    reorder(folderId, id, (ids) => shiftId(ids, id, delta));
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-item="${id}"] .cb`)?.focus());
  };
  const byId = new Map(p.folders.map((f) => [f.id, f]));
  const others = OTHER_KEYS.map((key) => p.folders.find((f) => f.key === key)).filter((f): f is FolderDto => f !== undefined && !f.locked);
  if (!hasGoalContent(p.lists, p.folders, p.today)) return null;
  const accent = p.folders.find((f) => f.key === 'objetivos')?.color ?? '#2FA866';

  const bodyProps = {
    dragId: drag?.id ?? null,
    onShift: shift,
    swallowed,
    onBegin: begin,
    onToggle: p.onToggle,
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

  const queuedOf = (list: HomeList) => p.queued[list.folderId] ?? [];
  const shown = p.desktop ? p.lists : p.lists.filter((l) => l.total > 0 || queuedOf(l).length > 0 || open[l.key] === true);
  const quiet = p.desktop ? [] : p.lists.filter((l) => !shown.includes(l));
  const done = p.lists.reduce((n, l) => n + l.done, 0) + p.today.picks.filter((x) => x.note.done).length;
  const total = p.lists.reduce((n, l) => n + l.total, 0) + p.today.picks.length;

  const common = {
    desktop: p.desktop,
    date: p.date,
    accent,
    today: p.today,
    celebration: p.celebration,
    done,
    total,
    swallowed,
    onToggle: p.onToggle,
    onUnpick: p.onUnpick,
    onEdit: p.onEdit,
    onDelete: p.onDelete,
    onHistory: () => p.onOpenKey('objetivos'),
    onAll: () => p.onOpenKey('objetivos'),
    habit: p.habit,
  };

  const card = p.desktop ? (
    <TodayCard {...common}>
      <div className="hgroups">
        {shown.map((list) => (
          <div key={list.key} className={`hgroup${list.key === 'objetivos.diarios' ? ' hgroup-wide' : ''}`} style={{ ['--a' as string]: list.color }}>
            <Head list={list} onOpen={() => openList(list)} />
            <Body {...bodyProps} list={list} slot={drag?.folderId === list.folderId ? drag.index : null} queued={queuedOf(list)} draggable={p.desktop} wide={list.key === 'objetivos.diarios'} onMore={() => openList(list)} />
          </div>
        ))}
      </div>
    </TodayCard>
  ) : (
    <TodayCompact {...common}>
      {shown.map((list) => {
        const isOpen = folded[list.key] ?? list.key === 'objetivos.diarios';
        return (
          <Fold key={list.key} list={list} open={isOpen} onToggle={() => setFolded((prev) => ({ ...prev, [list.key]: !isOpen }))}>
            <Body {...bodyProps} list={list} slot={drag?.folderId === list.folderId ? drag.index : null} queued={queuedOf(list)} draggable={false} round onMore={() => openList(list)} />
            <button type="button" className="hsec-open" onClick={() => openList(list)}>
              Abrir {list.name.toLowerCase()}
            </button>
          </Fold>
        );
      })}
    </TodayCompact>
  );

  return (
    <div className={p.desktop ? 'mb-8 flex flex-col gap-6' : 'flex flex-col gap-4 pb-5'}>
      {card}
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
  );
}
