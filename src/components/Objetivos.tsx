'use client';

import { useState } from 'react';
import { pickedIds, todayOf } from '@/lib/client/picks';
import { stripMarks } from '@/lib/format';
import { shortDay } from '@/lib/time';
import type { FolderDto, GoalHistoryDay, GoalListDto, NoteDto, ObjetivosDto, PickDto } from '@/lib/types';
import { IconBack, IconCheck, IconPlus, IconSearch, IconTarget } from './icons';
import { Inline } from './Rich';
import { SwipeRow } from './SwipeRow';

export interface ObjetivosProps {
  data: ObjetivosDto | null;
  folders: FolderDto[];
  activeKey: string;
  now: Date;
  fade: boolean;
  online: boolean;
  queued: Record<number, string[]>;
  onToggle: (note: NoteDto) => void;
  onPick: (note: NoteDto) => void;
  onUnpick: (pick: PickDto) => void;
  onEdit: (note: NoteDto) => void;
  onDelete: (note: NoteDto) => void;
  onAdd: (folderId: number, body: string) => void;
  onOpen: (folderId: number) => void;
  onHome: () => void;
  onSearch: () => void;
}

const firstLine = (text: string) => text.split('\n')[0];
const MAX_SEGMENTS = 24;
const HISTORY_VISIBLE = 7;

function History({ days, accent }: { days: GoalHistoryDay[]; accent: string }) {
  const [all, setAll] = useState(false);
  const shown = all ? days : days.slice(0, HISTORY_VISIBLE);
  const completeDays = days.filter((d) => d.complete).length;
  const goalsDone = days.reduce((sum, d) => sum + d.done, 0);
  return (
    <section aria-labelledby="history-title" className="flex flex-col gap-4 rounded-[var(--r)] border border-line p-5 md:p-6" style={{ ['--a' as string]: accent }}>
      <div className="flex flex-col gap-1">
        <h2 id="history-title" className="text-[17px] leading-tight font-bold tracking-tight">
          Historial
        </h2>
        <span className="text-[13px] text-muted">
          {days.length === 0
            ? 'Acá quedan los objetivos que cumplís en Hoy, día por día.'
            : `${goalsDone} ${goalsDone === 1 ? 'objetivo cumplido' : 'objetivos cumplidos'} · ${completeDays} ${completeDays === 1 ? 'día completo' : 'días completos'} en los últimos 60 días`}
        </span>
      </div>
      {days.length > 0 && (
        <ol className="hist">
          {shown.map((d) => (
            <li key={d.day} className="flex flex-col gap-1.5 border-t border-line pt-3 first:border-t-0 first:pt-0">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[15px] font-bold">{d.label}</span>
                <span className={`flex items-center gap-1.5 text-[13px] ${d.complete ? 'ink font-bold' : 'text-muted'}`}>
                  {d.complete && <IconCheck width={14} height={14} strokeWidth={3} />}
                  {d.complete ? 'Día completo' : `${d.done}/${d.total}`}
                </span>
              </div>
              <ul className="flex flex-col gap-1">
                {d.items.map((item, i) => (
                  <li key={i} className="flex items-start gap-2 text-[14px] leading-snug">
                    <span className="mt-[7px] h-2 w-2 flex-none rounded-full" style={{ background: item.done ? item.color : 'transparent', border: `1.5px solid ${item.color}` }} aria-hidden="true" />
                    <span className={`min-w-0 flex-1 break-words ${item.done ? '' : 'text-faint line-through'}`}>
                      <Inline text={firstLine(item.body)} />
                      <span className="text-muted"> · {item.listName}</span>
                      {!item.done && <span className="sr-only"> (sin cumplir)</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
      {days.length > HISTORY_VISIBLE && (
        <button type="button" className="self-start text-[13px] text-muted underline underline-offset-2" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? 'Ver menos' : `Ver los ${days.length} días`}
        </button>
      )}
    </section>
  );
}

function Segments({ done, total, height }: { done: number; total: number; height: number }) {
  if (total === 0) return <span className="gbar" aria-hidden="true" style={{ height }} />;
  if (total > MAX_SEGMENTS) {
    return (
      <span className="gbar" role="img" aria-label={`${done} de ${total}`} style={{ height }}>
        <span style={{ width: `${Math.round((done / total) * 100)}%` }} />
      </span>
    );
  }
  return (
    <span role="img" aria-label={`${done} de ${total}`} className="flex gap-0.5">
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className="flex-1 transition-colors" style={{ height, borderRadius: 4, background: i < done ? 'var(--a)' : 'color-mix(in srgb, var(--a) 22%, var(--bg))' }} />
      ))}
    </span>
  );
}

interface PickMarkProps {
  note: NoteDto;
  pick: PickDto | undefined;
  picked: boolean;
  online: boolean;
  onPick: (note: NoteDto) => void;
  onUnpick: (pick: PickDto) => void;
}

function PickMark({ note, pick, picked, online, onPick, onUnpick }: PickMarkProps) {
  const label = stripMarks(firstLine(note.body));
  if (note.done) {
    return picked ? (
      <span className="gpick" data-on="true">
        <IconTarget width={13} height={13} />
        Hoy
      </span>
    ) : null;
  }
  if (picked && pick) {
    return (
      <button type="button" className="gpick" data-on="true" aria-label={`Sacar de Hoy: ${label}`} disabled={!online} onClick={() => onUnpick(pick)}>
        <IconTarget width={13} height={13} />
        Hoy
      </button>
    );
  }
  return (
    <button type="button" className="gpick" aria-label={`Agregar a Hoy: ${label}`} disabled={!online} onClick={() => onPick(note)}>
      <IconPlus width={13} height={13} strokeWidth={2.4} />
      Hoy
    </button>
  );
}

function missing(list: GoalListDto): string {
  if (list.total === 0) return 'Sin objetivos';
  const next = list.items.find((n) => !n.done);
  return next ? `Falta: ${stripMarks(firstLine(next.body))}` : 'Todo hecho';
}

export function Objetivos(p: ObjetivosProps) {
  const [adding, setAdding] = useState(false);
  const [value, setValue] = useState('');
  const lists = p.data?.lists ?? [];
  const active = lists.find((l) => l.key === p.activeKey) ?? lists[0];
  const others = lists.filter((l) => l !== active);
  const week = p.data?.week ?? [];
  const today = todayOf(p.data);
  const picked = pickedIds(today);
  const peak = Math.max(1, ...week.map((d) => d.done));
  const streak = p.data?.streak ?? 0;
  const isDaily = active?.key === 'objetivos.diarios';
  const remaining = active ? active.total - active.done : 0;
  const queued = active ? (p.queued[active.folderId] ?? []) : [];
  const dayName = shortDay(p.now);

  const submit = () => {
    const body = value.trim();
    if (!body || !active) return;
    p.onAdd(active.folderId, body);
    setValue('');
  };

  return (
    <div className={`scroll-thin min-h-0 flex-1 overflow-y-auto ${p.fade ? 'vfade' : ''}`}>
      <header className="flex items-center gap-2 border-b border-line px-3 pt-[env(safe-area-inset-top)] md:hidden" style={{ minHeight: 56 }}>
        <button type="button" onClick={p.onHome} aria-label="Volver al inicio" className="grid h-10 w-10 flex-none place-items-center rounded-full hover:bg-surface">
          <IconBack />
        </button>
        <h1 className="min-w-0 flex-1 truncate text-[20px] font-bold tracking-tight">Objetivos</h1>
        <button type="button" onClick={p.onSearch} aria-label="Buscar" className="grid h-10 w-10 flex-none place-items-center rounded-full hover:bg-surface">
          <IconSearch />
        </button>
      </header>

      <div className="px-5 pt-5 pb-10 md:px-12 md:pt-9 md:pb-14" style={{ ['--a' as string]: active?.color ?? '#2FA866' }}>
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 pb-5 md:pb-7">
          <div className="flex items-center gap-4 md:gap-5">
            <span className="tint deep hidden h-14 w-14 flex-none items-center justify-center rounded-[var(--rc)] md:flex">
              <IconTarget width={28} height={28} />
            </span>
            <div className="flex min-w-0 flex-col gap-1 md:gap-2">
              <span className="hidden text-[13px] text-muted md:block">Hábitos y metas</span>
              <h1 className="ink hidden text-[44px] leading-none font-bold tracking-[-0.045em] md:block">Objetivos</h1>
              {active && (
                <span className="text-[13px] text-muted">
                  {active.name} · {remaining > 0 ? `faltan ${remaining}${isDaily ? ' para hoy' : ''}` : active.total > 0 ? 'todo hecho' : 'sin objetivos todavía'}
                </span>
              )}
            </div>
          </div>
          {active && (
            <button
              type="button"
              className="btn-dark gap-2"
              onClick={() => {
                setAdding(true);
                setTimeout(() => document.getElementById('goal-add')?.focus(), 0);
              }}
            >
              <IconPlus width={18} height={18} />
              Agregar objetivo
            </button>
          )}
        </div>

        <div className="scroll-thin -mx-5 flex gap-2 overflow-x-auto px-5 pb-5 md:mx-0 md:flex-wrap md:px-0 md:pb-6" role="tablist" aria-label="Plazos">
          {lists.map((l) => {
            const on = l === active;
            return (
              <button
                key={l.key}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => p.onOpen(l.folderId)}
                className={`btn-line flex-none gap-2 ${on ? 'tint font-bold' : ''}`}
                style={{ ['--a' as string]: l.color, ...(on ? { borderColor: l.color } : {}) }}
              >
                {l.name}
                <span className="text-[13px] opacity-70">
                  {l.done}/{l.total}
                </span>
              </button>
            );
          })}
        </div>

        {p.data === null && <p className="py-10 text-center text-[14px] text-faint">Cargando…</p>}
        {p.data !== null && !active && <p className="rounded-[var(--r)] border border-line px-6 py-10 text-center text-[14px] text-faint">No hay listas de objetivos disponibles.</p>}

        {active && (
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
            <section className="flex min-w-0 flex-col gap-4 rounded-[var(--r)] border border-line p-5 md:p-6" style={{ ['--a' as string]: active.color }}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-baseline gap-3">
                  <span className="text-[34px] leading-none font-bold tracking-[-0.04em] md:text-[40px]">
                    {active.done} de {active.total}
                  </span>
                  <span className="text-[13px] text-muted">{isDaily ? `hoy · ${dayName}` : 'cumplidos'}</span>
                </div>
                {isDaily && streak > 0 && (
                  <span className="tint ink rounded-[var(--rc)] px-3 py-1.5 text-[13px] font-medium">
                    Racha de {streak} {streak === 1 ? 'día' : 'días'}
                  </span>
                )}
              </div>
              <Segments done={active.done} total={active.total} height={10} />

              <ul className="flex flex-col">
                {active.items.map((n) => (
                  <li key={n.id} className="border-b border-line last:border-b-0">
                    <SwipeRow onEdit={() => p.onEdit(n)} onDelete={() => p.onDelete(n)}>
                      <div className="grl">
                        <button type="button" role="checkbox" aria-checked={n.done} aria-label={stripMarks(firstLine(n.body))} className="gi" disabled={!p.online} onClick={() => p.onToggle(n)}>
                          <span className="cb">{n.done && <IconCheck width={14} height={14} strokeWidth={3} />}</span>
                          <span className={`min-w-0 flex-1 text-[16px] leading-snug break-words transition-colors duration-200 ${n.done ? 'text-faint line-through' : ''}`}>
                            <Inline text={firstLine(n.body)} />
                          </span>
                        </button>
                        <PickMark note={n} pick={today.picks.find((x) => x.note.id === n.id)} picked={picked.has(n.id)} online={p.online} onPick={p.onPick} onUnpick={p.onUnpick} />
                      </div>
                    </SwipeRow>
                  </li>
                ))}
                {queued.map((body, i) => (
                  <li key={`q${i}`} className="gi pointer-events-none opacity-60">
                    <span className="cb" aria-hidden="true" />
                    <span className="min-w-0 flex-1 text-[16px] leading-snug">
                      <Inline text={firstLine(body)} />
                    </span>
                    <span className="flex-none pt-0.5 text-[12px] text-faint">Sin enviar</span>
                  </li>
                ))}
              </ul>
              {active.items.length === 0 && queued.length === 0 && <p className="text-[14px] text-faint">Todavía no hay objetivos en esta lista.</p>}

              {adding ? (
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    submit();
                  }}
                >
                  <input
                    id="goal-add"
                    type="text"
                    value={value}
                    autoComplete="off"
                    enterKeyHint="done"
                    aria-label={`Agregar a ${active.name}`}
                    placeholder={`Nuevo objetivo · ${active.name}`}
                    onChange={(e) => setValue(e.target.value)}
                    onBlur={() => !value && setAdding(false)}
                    className="pillinput min-h-11 min-w-0 flex-1 px-4 text-[15px]"
                    style={{ borderRadius: 'var(--rc)' }}
                  />
                  <button type="submit" disabled={!value.trim()} className="btn-dark">
                    Agregar
                  </button>
                </form>
              ) : (
                <button type="button" className="btn-dash" onClick={() => setAdding(true)}>
                  <IconPlus width={18} height={18} />
                  Agregar a {active.name}
                </button>
              )}
            </section>

            <div className="flex min-w-0 flex-col gap-5">
              {isDaily && (
                <section className="flex flex-col gap-4 rounded-[var(--r)] border border-line p-5 md:p-6" style={{ ['--a' as string]: active.color }}>
                  <div className="flex flex-col gap-1">
                    <h2 className="text-[17px] leading-tight font-bold tracking-tight">Últimos 7 días</h2>
                    <span className="text-[13px] text-muted">Objetivos diarios cumplidos</span>
                  </div>
                  <div className="flex gap-2.5" role="img" aria-label={`Cumplidos por día: ${week.map((d) => d.done).join(', ')}`}>
                    {week.map((d) => (
                      <div key={d.day} className="flex flex-1 flex-col items-center gap-1.5">
                        <div className="flex h-14 w-full items-end">
                          <span
                            className="w-full transition-[height]"
                            style={{
                              height: d.done === 0 ? 4 : Math.max(8, Math.round((d.done / peak) * 56)),
                              borderRadius: 6,
                              background: d.today ? 'var(--a)' : 'color-mix(in srgb, var(--a) 40%, var(--bg))',
                            }}
                          />
                        </div>
                        <span className={`text-[13px] ${d.today ? 'font-bold' : 'text-muted'}`}>{d.label}</span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              <History days={p.data?.history ?? []} accent={active.color} />

              {others.length > 0 && (
                <section className="flex flex-col gap-5 rounded-[var(--r)] border border-line p-5 md:p-6">
                  <h2 className="text-[17px] leading-tight font-bold tracking-tight">Otros plazos</h2>
                  <div className="flex flex-col gap-6">
                    {others.map((l) => (
                      <button key={l.key} type="button" onClick={() => p.onOpen(l.folderId)} className="flex flex-col gap-2.5 text-left" style={{ ['--a' as string]: l.color }}>
                        <span className="flex items-center justify-between gap-3">
                          <span className="text-[15px] font-semibold">{l.name}</span>
                          <span className="text-[13px] text-muted">
                            {l.done} de {l.total}
                          </span>
                        </span>
                        <Segments done={l.done} total={l.total} height={8} />
                        <span className="truncate text-[13px] text-muted">{missing(l)}</span>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
