'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import * as api from '@/lib/client/api';
import { inkOn } from '@/lib/color';
import { ANSWER_MAX, CONSULTA_TITLE_MAX, consultedIds, type ConsultaDto, type ConsultaEventDto } from '@/lib/consultas';
import { DAYS, dayKey, formatEvent, MONTHS } from '@/lib/time';
import type { FolderDto, NoteDto } from '@/lib/types';
import { Dialog, fieldClass, primaryButton, quietButton } from './Dialog';
import { IconCalendar, IconPencil, IconPlus } from './icons';
import { Rich } from './Rich';

type Toast = (message: string, undo?: () => void) => void;

export interface CardInput {
  folderId: number;
  day: string;
  title: string;
  eventRef: string;
}

export interface Historial {
  list: ConsultaDto[];
  ready: boolean;
  failed: boolean;
  busy: boolean;
  consulted: ReadonlySet<number>;
  pending: ReadonlySet<number>;
  consult: (note: NoteDto) => Promise<void>;
  release: (noteId: number) => Promise<void>;
  answer: (noteId: number, text: string) => Promise<boolean>;
  register: (input: CardInput) => Promise<boolean>;
  update: (id: number, input: Omit<CardInput, 'folderId'>) => Promise<boolean>;
  remove: (id: number) => Promise<boolean>;
}

export function useHistorial(folderId: number, notes: NoteDto[], online: boolean, toast: Toast): Historial {
  const [list, setList] = useState<ConsultaDto[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<ReadonlySet<number>>(new Set());
  const tail = useRef<Promise<unknown>>(Promise.resolve());
  const inflight = useRef(0);
  const stamp = useMemo(() => `${notes.length}:${notes.reduce((latest, n) => (n.updatedAt > latest ? n.updatedAt : latest), '')}`, [notes]);

  useEffect(() => {
    setList(null);
    setFailed(false);
  }, [folderId]);

  useEffect(() => {
    let alive = true;
    api
      .getConsultas(folderId)
      .then((next) => {
        if (!alive) return;
        setList(next);
        setFailed(false);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [folderId, stamp, online]);

  const run = useCallback(
    (job: () => Promise<ConsultaDto[]>, message: string): Promise<ConsultaDto[] | null> => {
      inflight.current += 1;
      setBusy(true);
      const task = tail.current.then(async () => {
        try {
          const next = await job();
          setList(next);
          return next;
        } catch {
          toast(message);
          return null;
        }
      });
      tail.current = task;
      return task.finally(() => {
        inflight.current -= 1;
        if (inflight.current === 0) setBusy(false);
      });
    },
    [toast],
  );

  const release = useCallback(async (noteId: number) => void (await run(() => api.releaseConsulta(noteId, folderId), 'No se pudo volver a pendientes. Probá de nuevo.')), [run, folderId]);

  const consult = useCallback(
    async (note: NoteDto) => {
      if (note.folderId === null) return;
      const folder = note.folderId;
      setPending((current) => new Set(current).add(note.id));
      const next = await run(() => api.addConsulta({ folderId: folder, scope: folderId, noteIds: [note.id] }), 'No se pudo pasar al historial. Probá de nuevo.');
      setPending((current) => {
        const rest = new Set(current);
        rest.delete(note.id);
        return rest;
      });
      if (next) toast('Pasó al historial de consultas.', () => void release(note.id));
    },
    [run, folderId, toast, release],
  );

  const answer = useCallback(async (noteId: number, text: string) => (await run(() => api.answerConsulta(noteId, folderId, text), 'No se pudo guardar la respuesta. Probá de nuevo.')) !== null, [run, folderId]);
  const register = useCallback(async (input: CardInput) => (await run(() => api.addConsulta({ ...input, scope: folderId }), 'No se pudo registrar la consulta. Probá de nuevo.')) !== null, [run, folderId]);
  const update = useCallback(async (id: number, input: Omit<CardInput, 'folderId'>) => (await run(() => api.saveConsulta(id, folderId, input), 'No se pudo guardar la consulta. Probá de nuevo.')) !== null, [run, folderId]);
  const remove = useCallback(async (id: number) => (await run(() => api.removeConsulta(id, folderId), 'No se pudo eliminar la consulta. Probá de nuevo.')) !== null, [run, folderId]);

  const entries = useMemo(() => list ?? [], [list]);
  const consulted = useMemo(() => consultedIds(entries), [entries]);
  return { list: entries, ready: list !== null || failed, failed: failed && list === null, busy, consulted, pending, consult, release, answer, register, update, remove };
}

const longDay = (day: string): string => {
  const [y, m, d] = day.split('-').map(Number);
  const name = DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${name[0].toUpperCase()}${name.slice(1)} ${d} de ${MONTHS[m - 1]} de ${y}`;
};

function CardDate({ day, color }: { day: string; color: string }) {
  const [y, m, d] = day.split('-').map(Number);
  return (
    <div aria-hidden="true" className="flex w-[56px] flex-none flex-col items-center overflow-hidden rounded-[var(--rc)] border border-line">
      <span className="w-full py-0.5 text-center text-[12px] font-bold tracking-[0.08em] uppercase" style={{ background: color, color: inkOn(color) }}>
        {MONTHS[m - 1].slice(0, 3)}
      </span>
      <span className="pt-0.5 text-[22px] leading-tight font-bold">{d}</span>
      <span className="pb-1 text-[11px] leading-none text-muted">{y}</span>
    </div>
  );
}

function ConsultaDialog({
  initial,
  folders,
  fixedFolder,
  now,
  busy,
  onClose,
  onSave,
  onDelete,
}: {
  initial: ConsultaDto | null;
  folders: { id: number; name: string }[];
  fixedFolder: { id: number } | null;
  now: Date;
  busy: boolean;
  onClose: () => void;
  onSave: (input: CardInput) => void;
  onDelete: () => void;
}) {
  const uid = useId();
  const today = dayKey(now);
  const [day, setDay] = useState(initial?.day ?? today);
  const [title, setTitle] = useState(initial?.title ?? '');
  const [folderId, setFolderId] = useState(initial?.folderId ?? fixedFolder?.id ?? folders[0]?.id ?? 0);
  const [eventRef, setEventRef] = useState(initial?.eventRef ?? '');
  const [events, setEvents] = useState<ConsultaEventDto[] | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
    let alive = true;
    api
      .getConsultaEvents(day)
      .then((found) => {
        if (alive) setEvents(found);
      })
      .catch(() => {
        if (alive) setEvents([]);
      });
    return () => {
      alive = false;
    };
  }, [day]);

  const options = useMemo(() => {
    const found = events ?? [];
    const known = found.some((e) => e.ref === eventRef);
    const current = initial?.event && initial.event.ref === eventRef && !known ? [initial.event] : [];
    return [...current, ...found];
  }, [events, eventRef, initial]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return setError('Elegí la fecha de la consulta.');
    if (day > today) return setError('La fecha no puede ser futura.');
    onSave({ folderId, day, title: title.trim().replace(/\s+/g, ' '), eventRef });
  };

  return (
    <Dialog title={initial ? 'Editar consulta' : 'Registrar consulta'} onClose={onClose} busy={busy} wide>
      <form onSubmit={submit} className="flex flex-col gap-3.5" noValidate>
        {!initial && !fixedFolder && (
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${uid}-folder`} className="text-[13px] text-muted">
              Disciplina
            </label>
            <select id={`${uid}-folder`} className={fieldClass} value={folderId} onChange={(e) => setFolderId(Number(e.target.value))}>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${uid}-day`} className="text-[13px] text-muted">
            Fecha de la consulta
          </label>
          <input id={`${uid}-day`} type="date" className={fieldClass} value={day} max={today} onChange={(e) => setDay(e.target.value)} autoFocus />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${uid}-title`} className="text-[13px] text-muted">
            Título (opcional)
          </label>
          <input id={`${uid}-title`} className={fieldClass} value={title} maxLength={CONSULTA_TITLE_MAX} autoComplete="off" placeholder="Control anual, resultados de estudios…" onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${uid}-event`} className="text-[13px] text-muted">
            Evento del calendario
          </label>
          <select id={`${uid}-event`} className={fieldClass} value={eventRef} onChange={(e) => setEventRef(e.target.value)} disabled={events === null && !initial?.event}>
            <option value="">Sin vincular</option>
            {options.map((e) => (
              <option key={e.ref} value={e.ref}>
                {`${e.title} · ${formatEvent(new Date(e.at), e.hasTime)}${e.source === 'google' ? ' · Google' : ''}`}
              </option>
            ))}
            {eventRef !== '' && !options.some((e) => e.ref === eventRef) && <option value={eventRef}>Evento vinculado</option>}
          </select>
          <span className="text-[13px] text-muted">{events !== null && options.length === 0 ? 'No hay eventos del calendario cerca de esa fecha.' : 'Solo se ve acá: no cambia nada en Eventos ni en Google.'}</span>
        </div>
        {confirm && <p className="m-0 text-[13px] text-muted">Las notas de esta consulta vuelven a pendientes.</p>}
        {error && (
          <p role="alert" className="gxerr">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {initial ? (
            <button type="button" className={`${quietButton} gxdel`} disabled={busy} onClick={confirm ? onDelete : () => setConfirm(true)}>
              {confirm ? 'Confirmar eliminación' : 'Eliminar consulta'}
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button type="button" className={quietButton} disabled={busy} onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className={primaryButton} disabled={busy}>
              Guardar
            </button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}

const textButton = 'inline-flex min-h-9 items-center text-[13px] text-muted underline underline-offset-2 disabled:opacity-40';

export function HistorialSection({
  h,
  folder,
  folders,
  root,
  notes,
  now,
  online,
  loading,
  onEdit,
  onOpenKey,
}: {
  h: Historial;
  folder: FolderDto;
  folders: FolderDto[];
  root: FolderDto | null;
  notes: NoteDto[];
  now: Date;
  online: boolean;
  loading: boolean;
  onEdit: (note: NoteDto) => void;
  onOpenKey: (key: string) => void;
}) {
  const uid = useId();
  const [dialog, setDialog] = useState<{ id: number | null } | null>(null);
  const [answering, setAnswering] = useState<number | null>(null);
  const [draft, setDraft] = useState('');
  const isRoot = root !== null && root.id === folder.id;
  const live = useMemo(() => new Map(notes.map((n) => [n.id, n])), [notes]);
  const choices = useMemo(
    () => (root ? [{ id: root.id, name: 'General' }, ...folders.filter((f) => f.parentId === root.id).sort((a, b) => a.position - b.position).map((f) => ({ id: f.id, name: f.name }))] : []),
    [folders, root],
  );
  const editing = dialog?.id != null ? (h.list.find((c) => c.id === dialog.id) ?? null) : null;
  const total = h.list.reduce((sum, c) => sum + c.items.length, 0);
  const nameOf = (id: number) => (id === root?.id ? 'General' : (folders.find((f) => f.id === id)?.name ?? ''));
  const colorOf = (id: number) => folders.find((f) => f.id === id)?.color ?? folder.color;

  const saveDialog = async (input: CardInput) => {
    const ok = editing ? await h.update(editing.id, { day: input.day, title: input.title, eventRef: input.eventRef }) : await h.register(input);
    if (ok) setDialog(null);
  };

  return (
    <section aria-labelledby={`${uid}-h`} className="mt-5 flex min-w-0 flex-col gap-4 rounded-[var(--r)] border border-line p-5 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="flex flex-col gap-1">
          <h2 id={`${uid}-h`} className="text-[17px] leading-tight font-bold tracking-tight">
            Historial de consultas
          </h2>
          <span className="text-[13px] text-muted">{h.list.length === 0 ? 'Tu historia clínica, consulta por consulta' : `${h.list.length} ${h.list.length === 1 ? 'consulta' : 'consultas'} · ${total} ${total === 1 ? 'nota consultada' : 'notas consultadas'}`}</span>
        </div>
        <button type="button" className="btn-line gap-2" disabled={!online || choices.length === 0} onClick={() => setDialog({ id: null })}>
          <IconPlus width={16} height={16} />
          Registrar consulta
        </button>
      </div>

      {h.list.length === 0 ? (
        <p className="m-0 text-[15px] leading-snug text-muted">{h.failed ? 'No se pudo cargar el historial. Revisá la conexión.' : !h.ready || loading ? 'Cargando…' : 'Todavía no hay consultas. Tildá una nota o una pregunta cuando la consultes y queda acá con su fecha, o registrá una consulta pasada.'}</p>
      ) : (
        <ul aria-label="Consultas" className="m-0 grid list-none gap-4 p-0 md:grid-cols-2 xl:grid-cols-3">
          {h.list.map((c) => {
            const color = colorOf(c.folderId);
            const where = isRoot ? nameOf(c.folderId) : '';
            return (
              <li key={c.id} className="min-w-0">
                <article aria-labelledby={`${uid}-c${c.id}`} className="flex h-full flex-col gap-3 rounded-[var(--r)] border border-line p-4" style={{ ['--a' as string]: color }}>
                  <div className="flex items-start gap-3.5">
                    <CardDate day={c.day} color={color} />
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <h3 id={`${uid}-c${c.id}`} className="m-0 text-[16px] leading-snug font-semibold break-words">
                        {c.title || 'Consulta'}
                      </h3>
                      <span className="text-[13px] text-muted">{[longDay(c.day), where].filter(Boolean).join(' · ')}</span>
                    </div>
                    <button type="button" className="gxe gxs" disabled={!online} aria-label={`Editar la consulta del ${longDay(c.day)}`} onClick={() => setDialog({ id: c.id })}>
                      <IconPencil width={14} height={14} />
                    </button>
                  </div>

                  {c.eventRef !== '' &&
                    (c.event ? (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="tint ink inline-flex max-w-full items-center gap-1.5 rounded-[var(--rc)] px-2.5 py-1 text-[13px] font-medium">
                          <IconCalendar width={14} height={14} className="flex-none" />
                          <span className="truncate">{`${c.event.title} · ${formatEvent(new Date(c.event.at), c.event.hasTime)}`}</span>
                        </span>
                        <button type="button" className={textButton} onClick={() => onOpenKey('eventos')}>
                          Ver en el calendario
                        </button>
                      </div>
                    ) : (
                      <span className="text-[13px] text-muted">El evento vinculado ya no existe.</span>
                    ))}

                  {c.items.length === 0 ? (
                    <p className="m-0 text-[14px] text-faint">Sin notas en esta consulta.</p>
                  ) : (
                    <ul className="m-0 flex list-none flex-col p-0">
                      {c.items.map((item) => {
                        const note = live.get(item.note.id) ?? item.note;
                        const open = answering === note.id;
                        return (
                          <li key={note.id} className="flex flex-col gap-1.5 border-t border-line py-2.5">
                            <div className="text-[15px] leading-snug break-words">
                              <Rich text={note.body} />
                            </div>
                            {item.answer !== '' && !open && (
                              <div className="tint rounded-[var(--rc)] px-3 py-2">
                                <span className="ink block text-[12px] font-medium">Respuesta</span>
                                <p className="m-0 text-[14px] leading-snug break-words whitespace-pre-wrap">{item.answer}</p>
                              </div>
                            )}
                            {open ? (
                              <form
                                className="flex flex-col gap-2"
                                onSubmit={async (e) => {
                                  e.preventDefault();
                                  if (await h.answer(note.id, draft)) setAnswering(null);
                                }}
                              >
                                <textarea aria-label="Respuesta" className={`${fieldClass} min-h-20`} rows={3} maxLength={ANSWER_MAX} value={draft} autoFocus placeholder="Qué te respondieron" onChange={(e) => setDraft(e.target.value)} />
                                <div className="flex gap-2">
                                  <button type="submit" className="btn-dark" disabled={h.busy}>
                                    Guardar respuesta
                                  </button>
                                  <button type="button" className="btn-line" onClick={() => setAnswering(null)}>
                                    Cancelar
                                  </button>
                                </div>
                              </form>
                            ) : (
                              <div className="flex flex-wrap gap-x-4">
                                <button
                                  type="button"
                                  className={textButton}
                                  disabled={!online}
                                  onClick={() => {
                                    setDraft(item.answer);
                                    setAnswering(note.id);
                                  }}
                                >
                                  {item.answer === '' ? 'Responder' : 'Editar respuesta'}
                                </button>
                                <button type="button" className={textButton} disabled={!online || h.busy} onClick={() => void h.release(note.id)}>
                                  Volver a pendientes
                                </button>
                                <button type="button" className={textButton} disabled={!online} onClick={() => onEdit(note)}>
                                  Editar nota
                                </button>
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </article>
              </li>
            );
          })}
        </ul>
      )}

      {dialog && (
        <ConsultaDialog
          key={dialog.id ?? 'new'}
          initial={editing}
          folders={choices}
          fixedFolder={isRoot ? null : folder}
          now={now}
          busy={h.busy}
          onClose={() => setDialog(null)}
          onSave={(input) => void saveDialog(input)}
          onDelete={() => editing && void h.remove(editing.id).then((ok) => ok && setDialog(null))}
        />
      )}
    </section>
  );
}
