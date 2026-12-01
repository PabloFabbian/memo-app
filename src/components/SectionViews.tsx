'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import * as api from '@/lib/client/api';
import { inkOn } from '@/lib/color';
import { eventTitle } from '@/lib/eventTitle';
import { stripMarks } from '@/lib/format';
import { suggest } from '@/lib/suggest';
import { addDays, DAYS_SHORT, dayKey, eventWhen, fromLocal, MONTHS, sessionLabel, shortWhen, startOfDay, toLocal, untilLabel } from '@/lib/time';
import type { FolderDto, GcalEventDto, NoteDto } from '@/lib/types';
import { Dialog, fieldClass, primaryButton, quietButton } from './Dialog';
import { ExerciseDetail } from './Exercise';
import { flatTree } from './FolderDialog';
import { GcalStrip } from './GcalStrip';
import { AddLine, Empty, Shell, rowBorder, type FolderViewProps } from './FolderViews';
import { IconCalendar, IconCheck, IconChat, IconChevron, IconClose, IconLock, IconPlus, IconQuote } from './icons';
import { Inline, Rich } from './Rich';
import { SwipeRow } from './SwipeRow';

const firstLine = (text: string) => text.split('\n')[0];
const panel = 'flex min-w-0 flex-col gap-4 rounded-[var(--r)] border border-line p-5 md:p-6';

export function folderPath(folder: FolderDto, folders: FolderDto[]): string {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const parts: string[] = [];
  let cursor: FolderDto | undefined = folder;
  for (let i = 0; cursor && i < 8; i += 1) {
    parts.unshift(cursor.name);
    cursor = cursor.parentId === null ? undefined : byId.get(cursor.parentId);
  }
  return parts.join(' › ');
}

const unquote = (text: string) => text.trim().replace(/^[“"«'‘]+|[”"»'’]+$/g, '').trim();

export function FrasesView(p: FolderViewProps) {
  const [limit, setLimit] = useState(5);
  const [all, setAll] = useState(false);
  const [moving, setMoving] = useState<NoteDto | null>(null);
  const [more, setMore] = useState(false);
  const [adding, setAdding] = useState(false);

  const total = Math.max(p.folder.count, p.notes.length);
  const shown = all ? p.notes : p.notes.slice(0, limit);
  const remaining = Math.max(total - shown.length, 0);

  const options = useMemo(() => {
    if (!moving) return { main: [] as { id: number | null; label: string; color: string; suggested: boolean }[], rest: [] as { id: number; label: string; color: string }[] };
    const open = p.folders.filter((f) => !f.locked && f.id !== moving.folderId);
    const wanted = ['psicologa.temas', 'objetivos.diarios', 'musica', 'links'];
    const hint = suggest(moving.body)?.folderKey ?? null;
    const keys = hint && !wanted.includes(hint) ? [hint, ...wanted] : wanted;
    const main = keys
      .map((key) => open.find((f) => f.key === key))
      .filter((f): f is FolderDto => Boolean(f))
      .map((f) => ({ id: f.id as number | null, label: folderPath(f, p.folders), color: f.color, suggested: f.key === hint }))
      .sort((a, b) => Number(b.suggested) - Number(a.suggested));
    if (moving.folderId !== null) main.push({ id: null, label: 'Bandeja', color: '#3B6FE0', suggested: false });
    const used = new Set(main.map((m) => m.id));
    const rest = flatTree(open).filter(({ folder }) => !used.has(folder.id)).map(({ folder }) => ({ id: folder.id, label: folderPath(folder, p.folders), color: folder.color }));
    return { main, rest };
  }, [moving, p.folders]);

  const move = (note: NoteDto, folderId: number | null) => {
    setMoving(null);
    setMore(false);
    p.onMove(note, folderId);
  };

  const add = (value: string) => {
    p.onAdd(p.folder.id, value);
    setAdding(false);
  };

  return (
    <Shell
      {...p}
      icon={<IconQuote width={28} height={28} />}
      caption="Sueltas"
      title={p.folder.name}
      subtitle={`${shown.length > 0 ? `Mostrando ${shown.length} de ${total}` : `${total} ${total === 1 ? 'frase' : 'frases'}`} · mandá “#frase” al bot y llegan acá`}
      action={
        <button type="button" className="btn-dark gap-2" onClick={() => setAdding((v) => !v)}>
          <IconPlus width={16} height={16} />
          Nueva frase
        </button>
      }
    >
      {adding && (
        <div className="pb-5">
          <AddLine label="Nueva frase" placeholder="Escribí la frase" onSubmit={add} />
        </div>
      )}
      <div className={`grid items-start gap-6 ${moving ? 'lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-8' : ''}`}>
        <div className="grid gap-4 sm:grid-cols-2 md:gap-5">
          {shown.length === 0 && (
            <div className="sm:col-span-2">
              <Empty loading={p.loading} text="Todavía no hay frases. Mandá “#frase” y lo que quieras guardar." />
            </div>
          )}
          {shown.map((n) => {
            const on = moving?.id === n.id;
            return (
              <SwipeRow key={n.clientId} fill className="rounded-[var(--r)]" onEdit={() => p.onEdit(n)} onDelete={() => p.onDelete(n)}>
                <article
                  className={`nrise flex h-full min-h-44 min-w-0 flex-col justify-between gap-5 rounded-[var(--r)] border p-5 md:min-h-50 md:p-6 ${on ? 'tint' : 'border-line'}`}
                  style={on ? { borderColor: 'var(--a)' } : undefined}
                >
                  <span aria-hidden="true" className="h-[3px] w-6 rounded-sm" style={{ background: 'var(--a)' }} />
                  <p className="m-0 text-[22px] leading-tight font-medium tracking-[-0.02em] break-words md:text-[24px]">
                    “<Inline text={unquote(n.body)} />”
                  </p>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[13px] text-muted">{shortWhen(new Date(n.createdAt), p.now)}</span>
                    <button type="button" className={on ? 'btn-dark' : 'btn-line'} disabled={!p.online} onClick={() => setMoving(on ? null : n)}>
                      Mover a…
                    </button>
                  </div>
                </article>
              </SwipeRow>
            );
          })}
          {!all && remaining > 0 && (
            <button
              type="button"
              className="flex min-h-32 items-center justify-center rounded-[var(--r)] border border-dashed border-line-strong text-[15px] font-semibold hover:bg-surface"
              onClick={() => {
                setAll(true);
                if (p.hasMore) p.onMore();
              }}
            >
              Ver las {remaining} restantes
            </button>
          )}
          {all && p.hasMore && (
            <button type="button" className="btn-line sm:col-span-2" disabled={p.loadingMore} onClick={p.onMore}>
              {p.loadingMore ? 'Cargando…' : 'Ver anteriores'}
            </button>
          )}
        </div>

        {moving && (
          <aside className="order-first lg:sticky lg:top-6 lg:order-none" aria-label="Mover frase">
            <section className={panel}>
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-[17px] leading-tight font-bold tracking-tight">Mover frase de carpeta</h2>
                <button type="button" aria-label="Cerrar" className="grid h-11 w-11 flex-none place-items-center rounded-full hover:bg-surface" onClick={() => setMoving(null)}>
                  <IconClose width={16} height={16} />
                </button>
              </div>
              <p className="tint m-0 rounded-[var(--rc)] px-4 py-3.5 text-[16px] leading-snug break-words">
                “<Inline text={unquote(moving.body)} />”
              </p>
              <span className="text-[13px] text-muted">Mover a →</span>
              <div className="flex flex-col gap-0.5">
                {options.main.map((o) => (
                  <button key={o.id ?? 'bandeja'} type="button" className="flex min-h-11 items-center gap-3 rounded-[var(--rc)] px-3 text-left text-[15px] hover:bg-surface" onClick={() => move(moving, o.id)}>
                    <span className="kd" style={{ background: o.color }} />
                    <span className="min-w-0 flex-1 truncate">{o.label}</span>
                    {o.suggested && <span className="text-[12px] text-muted">sugerida</span>}
                  </button>
                ))}
                {more &&
                  options.rest.map((o) => (
                    <button key={o.id} type="button" className="flex min-h-11 items-center gap-3 rounded-[var(--rc)] px-3 text-left text-[15px] hover:bg-surface" onClick={() => move(moving, o.id)}>
                      <span className="kd" style={{ background: o.color }} />
                      <span className="min-w-0 flex-1 truncate">{o.label}</span>
                    </button>
                  ))}
              </div>
              {!more && options.rest.length > 0 && (
                <button type="button" className="btn-line self-start" onClick={() => setMore(true)}>
                  Otras carpetas
                </button>
              )}
            </section>
          </aside>
        )}
      </div>
    </Shell>
  );
}

export function PsicologaView(p: FolderViewProps) {
  const child = (name: string) => p.folders.find((f) => f.key === `psicologa.${name}`) ?? null;
  const temasFolder = child('temas');
  const ejerciciosFolder = child('ejercicios');
  const mensajesFolder = child('mensajes');

  const partition = (folder: FolderDto | null, fallback: (n: NoteDto) => boolean) =>
    p.notes.filter((n) => (folder ? n.folderId === folder.id : fallback(n)));
  const ejercicios = partition(ejerciciosFolder, () => false);
  const mensajes = partition(mensajesFolder, () => false);
  const temas = p.notes.filter((n) => !ejercicios.includes(n) && !mensajes.includes(n) && !(n.eventAt && n.folderId === p.folder.id));
  const pending = ejercicios.filter((n) => !n.done);
  const finished = ejercicios.filter((n) => n.done);
  const at = p.session?.eventAt ? new Date(p.session.eventAt) : null;
  const protectedFolder = p.folder.hasPassword || mensajesFolder?.hasPassword;

  const [showFinished, setShowFinished] = useState(true);
  const [copied, setCopied] = useState<number | null>(null);
  const copy = async (n: NoteDto) => {
    try {
      await navigator.clipboard.writeText(n.body);
      setCopied(n.id);
      setTimeout(() => setCopied((c) => (c === n.id ? null : c)), 1800);
    } catch {
      setCopied(null);
    }
  };

  const target = (folder: FolderDto | null) => folder?.id ?? p.folder.id;

  const idsKey = ejercicios
    .map((n) => n.id)
    .filter((id) => id > 0)
    .join(',');
  const [counts, setCounts] = useState<Record<string, number>>({});
  const loadCounts = useCallback(() => {
    if (!idsKey) {
      setCounts({});
      return;
    }
    api
      .fetchEntryCounts(idsKey.split(',').map(Number))
      .then(setCounts)
      .catch(() => {});
  }, [idsKey]);

  useEffect(() => {
    loadCounts();
  }, [loadCounts, p.online]);

  if (p.itemId !== null) {
    return (
      <ExerciseDetail
        key={p.itemId}
        id={p.itemId}
        listed={ejercicios.find((n) => n.id === p.itemId) ?? null}
        accept={(n) => ejerciciosFolder !== null && n.folderId === ejerciciosFolder.id}
        folder={p.folder}
        now={p.now}
        online={p.online}
        onBack={() => p.onOpenItem(null)}
        onSearch={p.onSearch}
        onToggle={(n) => p.onPatch(n, { done: !n.done })}
        onEditTitle={p.onEdit}
        onToast={p.onToast}
        onChanged={loadCounts}
        onGone={() => p.onOpenItem(null)}
      />
    );
  }

  const exerciseRow = (n: NoteDto) => (
    <SwipeRow key={n.clientId} className={rowBorder} onEdit={() => p.onEdit(n)} onDelete={() => p.onDelete(n)}>
      <div className="flex items-center gap-3.5 py-3">
        <button
          type="button"
          role="checkbox"
          aria-checked={n.done}
          aria-label={stripMarks(firstLine(n.body))}
          disabled={!p.online}
          onClick={() => p.onPatch(n, { done: !n.done })}
          className={`grid h-6 w-6 flex-none place-items-center rounded-md border-[1.5px] ${n.done ? 'tint' : 'border-line-strong bg-bg'}`}
          style={n.done ? { borderColor: 'var(--a)' } : undefined}
        >
          {n.done && <IconCheck width={14} height={14} />}
        </button>
        <button type="button" onClick={() => p.onOpenItem(n.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className={`text-[16px] leading-snug break-words ${n.done ? 'text-muted' : ''}`}>
              <Inline text={firstLine(n.body)} />
            </span>
            {(counts[n.id] ?? 0) > 0 && (
              <span className="text-[13px] text-muted">
                {counts[n.id]} {counts[n.id] === 1 ? 'nota' : 'notas'}
              </span>
            )}
          </span>
          <IconChevron width={16} height={16} className="flex-none text-faint" />
        </button>
      </div>
    </SwipeRow>
  );

  return (
    <Shell {...p} icon={<IconChat width={28} height={28} />} caption="Salud mental" title={p.folder.name} subtitle="3 listas · se ordena sola desde el bot">
      <section className="tint mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-4 rounded-[var(--r)] p-5 md:p-6">
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="ink text-[13px]">Próxima sesión</span>
          <span className="text-[28px] leading-none font-bold tracking-[-0.04em] md:text-[34px]">{at && p.session ? sessionLabel(at, p.session.eventHasTime) : 'Sin sesión agendada'}</span>
          {!at && <span className="text-[14px] text-muted">Anotala con #psico y la fecha.</span>}
        </div>
        <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
          <div className="flex flex-col gap-0.5">
            <span className="text-[28px] leading-none font-bold tracking-[-0.03em]">{temas.length}</span>
            <span className="ink text-[13px]">temas listos</span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-[28px] leading-none font-bold tracking-[-0.03em]">{pending.length}</span>
            <span className="ink text-[13px]">ejercicios por hacer</span>
          </div>
          {at && <span className="ink rounded-[var(--rc)] bg-bg px-3 py-1.5 text-[13px] font-medium">{untilLabel(at, p.now)}</span>}
        </div>
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-3">
        <section className={panel}>
          <div className="flex flex-col gap-1">
            <h2 className="text-[17px] leading-tight font-bold tracking-tight">Temas a charlar</h2>
            <span className="text-[13px] text-muted">{temas.length} · para la próxima sesión</span>
          </div>
          <div className="flex flex-col">
            {temas.length === 0 && <p className="text-[14px] text-faint">{p.loading ? 'Cargando…' : 'Todavía no hay temas.'}</p>}
            {temas.map((n) => (
              <SwipeRow key={n.clientId} className={rowBorder} onEdit={() => p.onEdit(n)} onDelete={() => p.onDelete(n)}>
                <div className="flex items-start gap-3 py-3">
                  <span className="kd mt-[9px]" style={{ background: 'var(--a)' }} />
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <div className="text-[16px] leading-snug break-words">
                      <Rich text={n.body} />
                    </div>
                    <span className="text-[13px] text-muted">{[`anotado ${shortWhen(new Date(n.createdAt), p.now)}`, n.source === 'telegram' ? 'Telegram' : null].filter(Boolean).join(' · ')}</span>
                  </div>
                </div>
              </SwipeRow>
            ))}
          </div>
          <AddLine label="Agregar tema" placeholder="Nuevo tema" onSubmit={(b) => p.onAdd(target(temasFolder), b)} />
        </section>

        <section className={panel}>
          <div className="flex flex-col gap-1">
            <h2 className="text-[17px] leading-tight font-bold tracking-tight">Ejercicios pendientes</h2>
            <span className="text-[13px] text-muted">{ejercicios.length === 0 ? 'Sin ejercicios' : pending.length === 0 ? 'Todo hecho' : `${pending.length} por hacer`}</span>
          </div>
          <div className="flex flex-col">
            {pending.length === 0 && <p className="text-[14px] text-faint">{p.loading ? 'Cargando…' : ejercicios.length === 0 ? 'Todavía no hay ejercicios.' : 'No te quedan ejercicios por hacer.'}</p>}
            {pending.map(exerciseRow)}
          </div>
          {ejercicios.length > 0 && <p className="m-0 text-[13px] text-faint">Tocá un ejercicio para escribir notas, sumar fotos y links adentro.</p>}
          <AddLine label="Agregar ejercicio" placeholder="Nuevo ejercicio" onSubmit={(b) => p.onAdd(target(ejerciciosFolder), b)} />
          {finished.length > 0 && (
            <div className="flex flex-col gap-1 border-t border-line pt-3">
              <button
                type="button"
                aria-expanded={showFinished}
                aria-controls="ejercicios-completados"
                onClick={() => setShowFinished((v) => !v)}
                className="flex min-h-11 w-full items-center justify-between gap-3 text-left"
              >
                <span className="flex flex-col">
                  <span className="text-[17px] leading-tight font-bold tracking-tight">Ejercicios completados</span>
                  <span className="text-[13px] text-muted">{finished.length}</span>
                </span>
                <IconChevron width={16} height={16} className={`flex-none text-faint transition-transform ${showFinished ? 'rotate-90' : ''}`} />
              </button>
              {showFinished && (
                <div id="ejercicios-completados" className="flex flex-col">
                  {finished.map(exerciseRow)}
                </div>
              )}
            </div>
          )}
        </section>

        <section className={panel}>
          <div className="flex flex-col gap-1">
            <h2 className="text-[17px] leading-tight font-bold tracking-tight">Mensajes para ella</h2>
            <span className="text-[13px] text-muted">{mensajes.length} {mensajes.length === 1 ? 'borrador' : 'borradores'}</span>
          </div>
          {protectedFolder && (
            <span className="tint ink inline-flex items-center gap-2 self-start rounded-[var(--rc)] px-3 py-1.5 text-[13px] font-medium">
              <IconLock width={14} height={14} />
              Protegida con contraseña
            </span>
          )}
          <div className="flex flex-col gap-3">
            {mensajes.length === 0 && <p className="text-[14px] text-faint">{p.loading ? 'Cargando…' : 'Todavía no hay borradores.'}</p>}
            {mensajes.map((n) => (
              <SwipeRow key={n.clientId} className="rounded-[var(--rc)]" onEdit={() => p.onEdit(n)} onDelete={() => p.onDelete(n)}>
                <div className="tint flex flex-col gap-3 rounded-[var(--rc)] p-4">
                  <div className="m-0 text-[15px] leading-snug break-words">
                    <Rich text={n.body} />
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[13px] text-muted">borrador de {shortWhen(new Date(n.createdAt), p.now)}</span>
                    <button type="button" className="btn-line min-h-9 bg-bg" onClick={() => void copy(n)}>
                      {copied === n.id ? 'Copiado' : 'Copiar'}
                    </button>
                  </div>
                </div>
              </SwipeRow>
            ))}
          </div>
          <AddLine label="Escribir mensaje" placeholder="Nuevo mensaje" onSubmit={(b) => p.onAdd(target(mensajesFolder), b)} />
        </section>
      </div>
    </Shell>
  );
}

const WEEK = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

function EventDialog({ onClose, onSave }: { onClose: () => void; onSave: (body: string) => void }) {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const ready = title.trim().length > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date);

  return (
    <Dialog title="Nuevo evento" onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ready) return;
          const [y, m, d] = date.split('-');
          onSave(`${title.trim().replace(/\s+/g, ' ')} ${d}/${m}/${y}${time ? ` ${time}` : ''}`);
        }}
      >
        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
          Qué es
          <input autoFocus value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} className={fieldClass} placeholder="Ej: Turno de oftalmología" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
            Fecha
            <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} className={fieldClass} />
          </label>
          <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
            Hora (opcional)
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={fieldClass} />
          </label>
        </div>
        <div className="flex gap-2">
          <button type="submit" disabled={!ready} className={`${primaryButton} flex-1`}>
            Crear evento
          </button>
          <button type="button" onClick={onClose} className={quietButton}>
            Cancelar
          </button>
        </div>
      </form>
    </Dialog>
  );
}

type TimeFilter = 'all' | 'time' | 'free';

type Entry =
  | { kind: 'note'; note: NoteDto; at: Date; color: string; title: string }
  | { kind: 'google'; event: GcalEventDto; at: Date; color: string; title: string };

const entryKey = (e: Entry) => (e.kind === 'note' ? e.note.clientId : `g:${e.event.id}`);
const entryTimed = (e: Entry) => (e.kind === 'note' ? e.note.eventHasTime : !e.event.allDay);

const MAX_PILLS = 3;
const WEEK_LONG = [1, 2, 3, 4, 5, 6, 0].map((i) => DAYS_SHORT[i]);
const calendarPanel = 'flex min-w-0 flex-col gap-3 rounded-[var(--r)] border border-line p-3 md:p-5';

function Swatch({ color, size = 'h-2.5 w-2.5' }: { color: string; size?: string }) {
  return <span aria-hidden="true" className={`flex-none rounded-full ${size}`} style={{ background: color }} />;
}

function GoogleTag({ link }: { link: string | null }) {
  return (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      <span className="rounded-[var(--rc)] bg-surface px-3 py-1.5 text-[13px] font-medium text-muted">Google Calendar</span>
      {link && (
        <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center px-2 text-[14px] text-muted underline underline-offset-2">
          Abrir en Google ↗
        </a>
      )}
    </div>
  );
}

export function EventosView(p: FolderViewProps) {
  const today = toLocal(p.now);
  const [ym, setYm] = useState({ y: today.y, m: today.m });
  const [sel, setSel] = useState<string | null>(null);
  const [filter, setFilter] = useState<TimeFilter>('all');
  const [dialog, setDialog] = useState(false);

  const linked = useMemo(() => new Set(p.gcal?.status.push ? p.gcal.status.linked : []), [p.gcal]);
  const fallback = p.gcal?.status.configured ? p.gcal.calendarColor : p.folder.color;
  const noteColors = p.gcal?.noteColors;
  const events = useMemo<Entry[]>(() => {
    const own = p.notes
      .filter((n) => n.eventAt)
      .map((note): Entry => ({ kind: 'note', note, at: new Date(note.eventAt!), color: noteColors?.[String(note.id)] ?? fallback, title: eventTitle(note.body) }));
    const theirs = (p.gcal?.events ?? []).map((event): Entry => ({ kind: 'google', event, at: new Date(event.start), color: event.color, title: event.title }));
    return [...own, ...theirs].sort((a, b) => a.at.getTime() - b.at.getTime());
  }, [p.notes, p.gcal, noteColors, fallback]);
  const byDay = useMemo(() => {
    const map = new Map<string, Entry[]>();
    for (const e of events) {
      const key = dayKey(e.at);
      const list = map.get(key);
      if (list) list.push(e);
      else map.set(key, [e]);
    }
    return map;
  }, [events]);

  const startToday = startOfDay(p.now).getTime();
  const upcoming = events.filter((e) => e.at.getTime() >= startToday);
  const todays = events.filter((e) => dayKey(e.at) === dayKey(p.now));
  const base = sel ? events.filter((e) => dayKey(e.at) === sel) : upcoming;
  const listed = base.filter((e) => (filter === 'time' ? entryTimed(e) : filter === 'free' ? !entryTimed(e) : true));

  const first = fromLocal(ym.y, ym.m, 1);
  const lead = (toLocal(first).dow + 6) % 7;
  const length = new Date(Date.UTC(ym.y, ym.m, 0)).getUTCDate();
  const weeks = Math.ceil((lead + length) / 7);
  const start = addDays(first, -lead);
  const cells = Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i));
  const inThisMonth = ym.y === today.y && ym.m === today.m;

  const step = (delta: number) => {
    setSel(null);
    setYm((v) => {
      const total = v.y * 12 + (v.m - 1) + delta;
      return { y: Math.floor(total / 12), m: (total % 12) + 1 };
    });
  };

  const placeOf = (n: NoteDto) => {
    if (n.folderId === null || n.folderId === p.folder.id) return null;
    return p.folders.find((f) => f.id === n.folderId) ?? null;
  };

  const whenOf = (e: Entry) => {
    const text = eventWhen(e.at, entryTimed(e), p.now);
    if (e.kind === 'google') return e.event.place ? `${text} · ${e.event.place}` : text;
    return linked.has(e.note.id) ? `${text} · en Google` : text;
  };

  const filters: [TimeFilter, string][] = [
    ['all', 'Todos'],
    ['time', 'Con hora'],
    ['free', 'Sin hora'],
  ];

  return (
    <Shell
      {...p}
      icon={<IconCalendar width={28} height={28} />}
      caption="Agenda"
      title="Eventos próximos"
      subtitle={`${upcoming.length} ${upcoming.length === 1 ? 'próximo' : 'próximos'} · las fechas de tus notas se detectan solas`}
      action={
        <button type="button" className="btn-dark gap-2" onClick={() => setDialog(true)}>
          <IconPlus width={16} height={16} />
          Evento
        </button>
      }
    >
      <div className="@container flex flex-col gap-5">
        <section className={calendarPanel} aria-label="Calendario">
          <div className="flex items-center justify-between gap-3 px-1 pt-1 md:px-0 md:pt-0">
            <h2 className="text-[17px] leading-tight font-bold tracking-tight capitalize">
              {MONTHS[ym.m - 1]} {ym.y}
            </h2>
            <div className="flex gap-2">
              {!inThisMonth && (
                <button
                  type="button"
                  className="btn-line"
                  onClick={() => {
                    setSel(null);
                    setYm({ y: today.y, m: today.m });
                  }}
                >
                  Hoy
                </button>
              )}
              <button type="button" className="btn-line w-11 px-0 text-[20px]" aria-label="Mes anterior" onClick={() => step(-1)}>
                ‹
              </button>
              <button type="button" className="btn-line w-11 px-0 text-[20px]" aria-label="Mes siguiente" onClick={() => step(1)}>
                ›
              </button>
            </div>
          </div>
          <div aria-hidden="true" className="grid grid-cols-7 text-center text-[13px] text-muted">
            {WEEK.map((d, i) => (
              <span key={i}>
                <span className="md:hidden">{d}</span>
                <span className="hidden capitalize md:inline">{WEEK_LONG[i]}</span>
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7 md:overflow-hidden md:rounded-[var(--rc)] md:border md:border-line">
            {cells.map((c) => {
              const parts = toLocal(c);
              const key = dayKey(c);
              const inMonth = parts.m === ym.m;
              const list = byDay.get(key) ?? [];
              const count = list.length;
              const isToday = key === dayKey(p.now);
              const on = sel === key;
              const shown = count > MAX_PILLS ? list.slice(0, MAX_PILLS - 1) : list;
              const hidden = count - shown.length;
              const names = list
                .slice(0, 4)
                .map((e) => e.title)
                .join(', ');
              return (
                <button
                  key={key}
                  type="button"
                  disabled={count === 0}
                  aria-label={`${parts.d} de ${MONTHS[parts.m - 1]}${count ? `, ${count} ${count === 1 ? 'evento' : 'eventos'}: ${names}${count > 4 ? '…' : ''}` : ''}`}
                  aria-pressed={on}
                  onClick={() => setSel(on ? null : key)}
                  className={`flex min-h-14 min-w-0 flex-col items-center gap-1 overflow-hidden border-t border-line pt-1.5 md:min-h-[108px] md:items-stretch md:gap-1.5 md:border-l md:px-1.5 md:pt-2 md:pb-1.5 md:[&:nth-child(-n+7)]:border-t-0 md:[&:nth-child(7n+1)]:border-l-0 ${on ? 'tint' : ''}`}
                >
                  <span
                    className={`grid h-8 w-8 flex-none place-items-center rounded-full text-[15px] md:h-7 md:w-7 md:self-start md:text-[14px] ${isToday ? 'tint ink font-bold' : inMonth ? 'font-medium' : 'text-faint'}`}
                    style={on ? { boxShadow: '0 0 0 2px var(--fg)' } : undefined}
                  >
                    {parts.d}
                  </span>
                  {count > 0 && (
                    <span aria-hidden="true" className="flex gap-1 md:hidden">
                      {list.slice(0, 3).map((e) => (
                        <Swatch key={entryKey(e)} color={e.color} size="h-1.5 w-1.5" />
                      ))}
                    </span>
                  )}
                  {count > 0 && (
                    <span aria-hidden="true" className={`hidden min-w-0 flex-col gap-[3px] md:flex ${inMonth ? '' : 'opacity-75'}`}>
                      {shown.map((e) => (
                        <span key={entryKey(e)} title={e.title} className="block truncate rounded-[5px] px-1.5 py-[2px] text-left text-[12px] leading-4 font-medium" style={{ background: e.color, color: inkOn(e.color) }}>
                          {e.title}
                        </span>
                      ))}
                      {hidden > 0 && <span className="px-1 text-left text-[12px] leading-4 text-muted">+{hidden} más</span>}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        <div className="grid items-start gap-5 @3xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <section className={panel}>
            <div className="flex flex-col gap-1">
              <h2 className="text-[17px] leading-tight font-bold tracking-tight">Hoy</h2>
              <span className="text-[13px] text-muted capitalize">{`${['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'][today.dow]} ${today.d}`}</span>
            </div>
            {todays.length === 0 ? (
              <span className="text-[15px] text-muted">Nada para hoy.</span>
            ) : (
              <div className="flex flex-col">
                {todays.map((e) =>
                  e.kind === 'note' ? (
                    <SwipeRow key={entryKey(e)} className={rowBorder} onEdit={() => p.onEdit(e.note)} onDelete={() => p.onDelete(e.note)}>
                      <div className="flex items-start gap-3 py-2.5">
                        <span className="pt-[7px]">
                          <Swatch color={e.color} />
                        </span>
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <span className="text-[16px] leading-snug font-semibold break-words">
                            <Inline text={firstLine(e.note.body)} />
                          </span>
                          <span className="text-[13px] text-muted">{whenOf(e)}</span>
                        </div>
                      </div>
                    </SwipeRow>
                  ) : (
                    <div key={entryKey(e)} className={rowBorder}>
                      <div className="flex items-start gap-3 py-2.5">
                        <span className="pt-[7px]">
                          <Swatch color={e.color} />
                        </span>
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <span className="text-[16px] leading-snug font-semibold break-words">{e.event.title}</span>
                          <span className="text-[13px] text-muted">{whenOf(e)}</span>
                          <GoogleTag link={e.event.link} />
                        </div>
                      </div>
                    </div>
                  ),
                )}
              </div>
            )}
          </section>

          <section className={panel}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <h2 className="text-[17px] leading-tight font-bold tracking-tight">{sel ? 'Ese día' : 'Próximos'}</h2>
                <span className="text-[13px] text-muted">{listed.length}</span>
              </div>
              {sel && (
                <button type="button" className="btn-line min-h-9" onClick={() => setSel(null)}>
                  Ver próximos
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {filters.map(([key, label]) => (
                <button key={key} type="button" aria-pressed={filter === key} className={`btn-line ${filter === key ? 'tint font-bold' : ''}`} style={filter === key ? { borderColor: 'var(--a)' } : undefined} onClick={() => setFilter(key)}>
                  {label}
                </button>
              ))}
            </div>
            <div className="flex flex-col">
              {listed.length === 0 && <Empty loading={p.loading} text={sel ? 'No hay eventos ese día.' : 'No hay eventos próximos.'} />}
              {listed.map((e) => {
                const parts = toLocal(e.at);
                const tile = (
                  <div className="flex w-[52px] flex-none flex-col items-center overflow-hidden rounded-[var(--rc)] border border-line">
                    <span className="w-full py-0.5 text-center text-[12px] font-bold tracking-[0.08em] uppercase" style={{ background: e.color, color: inkOn(e.color) }}>
                      {DAYS_SHORT[parts.dow]}
                    </span>
                    <span className="pt-0.5 pb-1 text-[22px] leading-tight font-bold">{parts.d}</span>
                  </div>
                );
                if (e.kind === 'google') {
                  return (
                    <div key={entryKey(e)} className={rowBorder}>
                      <div className="flex items-start gap-4 py-3.5">
                        {tile}
                        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                          <span className="text-[16px] leading-snug font-semibold break-words">{e.event.title}</span>
                          <span className="text-[13px] text-muted">{whenOf(e)}</span>
                          <GoogleTag link={e.event.link} />
                        </div>
                      </div>
                    </div>
                  );
                }
                const where = placeOf(e.note);
                return (
                  <SwipeRow key={entryKey(e)} className={rowBorder} onEdit={() => p.onEdit(e.note)} onDelete={() => p.onDelete(e.note)}>
                    <div className="flex items-start gap-4 py-3.5">
                      {tile}
                      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                        <span className="text-[16px] leading-snug font-semibold break-words">
                          <Inline text={firstLine(e.note.body)} />
                        </span>
                        <span className="text-[13px] text-muted">{whenOf(e)}</span>
                        {where && (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-[var(--rc)] bg-surface px-3 py-1.5 text-[13px] font-medium text-muted">Detectado de una nota</span>
                            <button type="button" className="min-h-9 px-2 text-[14px] text-muted underline underline-offset-2" onClick={() => p.onOpenFolder(where)}>
                              Ver {where.name} →
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </SwipeRow>
                );
              })}
            </div>
            {p.hasMore && (
              <button type="button" className="btn-line self-start" disabled={p.loadingMore} onClick={p.onMore}>
                {p.loadingMore ? 'Cargando…' : 'Ver anteriores'}
              </button>
            )}
          </section>
        </div>

        <span className="px-1 text-[13px] text-muted">Escribí “jueves 15:30 turno” en el bot y el evento se crea solo.</span>
        <GcalStrip gcal={p.gcal} busy={p.gcalBusy} now={p.now} onSync={p.onGcalSync} onOpen={p.onGcalOpen} />
      </div>
      {dialog && (
        <EventDialog
          onClose={() => setDialog(false)}
          onSave={(body) => {
            p.onAdd(p.folder.id, body);
            setDialog(false);
          }}
        />
      )}
    </Shell>
  );
}
