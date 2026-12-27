'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { subtreeIds } from '@/lib/access';
import * as api from '@/lib/client/api';
import { inkOn } from '@/lib/color';
import { eventTitle } from '@/lib/eventTitle';
import { idOfColor } from '@/lib/gcal/colors';
import { dayAnchor, gcalAnchor, noteAnchor } from '@/lib/links';
import { stripMarks } from '@/lib/format';
import { extractUrls, stripUrls } from '@/lib/text';
import { REFLECTION_MAX } from '@/lib/phrase';
import { suggest } from '@/lib/suggest';
import { addDays, DAYS_SHORT, dayKey, eventWhen, fromLocal, MONTHS, shortWhen, startOfDay, toLocal } from '@/lib/time';
import type { FolderDto, GcalEventDto, NoteDto } from '@/lib/types';
import { DateTile } from './DateTile';
import { fieldClass } from './Dialog';
import { EventDialog } from './EventDialog';
import { EventEditor, editOf, type EventDraft } from './EventEditor';
import { ExerciseDetail, type ExerciseNoun } from './Exercise';
import { flatTree } from './FolderDialog';
import { GcalStrip } from './GcalStrip';
import { NoteLinks } from './LinkedNotes';
import { LinkPreviewCard } from './LinkPreviewCard';
import { AddLine, Empty, MoreButton, Shell, rowBorder, type FolderViewProps } from './FolderViews';
import { IconCalendar, IconCheck, IconChat, IconChevron, IconClose, IconLock, IconPlus, IconQuote } from './icons';
import { Inline, Rich } from './Rich';
import { SwipeRow } from './SwipeRow';
import { FloatActions } from './FloatActions';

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

const PHRASE_LIMIT = 6;
const touched = (a: NoteDto, b: NoteDto) => b.updatedAt.localeCompare(a.updatedAt) || b.id - a.id;

function ReflectionEditor({ initial, reviewed, disabled, onSave, onCancel }: { initial: string; reviewed: boolean; disabled: boolean; onSave: (text: string, review: boolean) => void; onCancel: () => void }) {
  const [text, setText] = useState(initial);
  const form = useRef<HTMLFormElement>(null);
  const changed = text.trim() !== initial.trim();
  useEffect(() => {
    form.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  return (
    <form
      ref={form}
      className="flex scroll-mb-28 flex-col gap-3 border-t border-line pt-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (changed) onSave(text, false);
      }}
    >
      <label className="flex flex-col gap-1.5">
        <span className="ink text-[13px]">Reflexión</span>
        <textarea
          autoFocus
          value={text}
          rows={6}
          maxLength={REFLECTION_MAX}
          placeholder="¿Por qué la anotaste? ¿Qué te hace pensar o sentir? ¿Qué harías con ella?"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              onCancel();
            } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              if (changed) onSave(text, false);
            }
          }}
          className={`${fieldClass} field-sizing-content max-h-[60dvh] min-h-36 resize-none text-[16px] leading-relaxed`}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn-dark" disabled={disabled || !changed}>
          Guardar
        </button>
        {!reviewed && (
          <button type="button" className="btn-line" disabled={disabled || !text.trim()} onClick={() => onSave(text, true)}>
            Guardar y marcar revisada
          </button>
        )}
        <button type="button" className="btn-line" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

export function FrasesView(p: FolderViewProps) {
  const [tab, setTab] = useState<'pending' | 'reviewed'>('pending');
  const [expanded, setExpanded] = useState({ pending: false, reviewed: false });
  const [writing, setWriting] = useState<number | null>(null);
  const [moving, setMoving] = useState<NoteDto | null>(null);
  const [more, setMore] = useState(false);
  const [adding, setAdding] = useState(false);
  const firstSeen = useRef<Set<string> | null>(null);
  if (firstSeen.current === null) firstSeen.current = new Set(p.notes.map((n) => n.clientId));
  const known = firstSeen.current;
  let arrivals = 0;

  const pending = useMemo(() => p.notes.filter((n) => !n.reviewed), [p.notes]);
  const reviewed = useMemo(() => p.notes.filter((n) => n.reviewed).sort(touched), [p.notes]);

  const options = useMemo(() => {
    if (!moving) return { main: [] as { id: number | null; label: string; color: string; suggested: boolean }[], rest: [] as { id: number; label: string; color: string }[] };
    const open = p.folders.filter((f) => !f.locked && f.id !== moving.folderId);
    const wanted = ['psicologa.temas', 'objetivos.diarios', 'musica', 'musica.barras', 'links'];
    const hint = suggest(moving.body)?.folderKey ?? null;
    const keys = hint && !wanted.includes(hint) ? [hint, ...wanted] : wanted;
    const main = keys
      .map((key) => open.find((f) => f.key === key))
      .filter((f): f is FolderDto => Boolean(f))
      .map((f) => ({ id: f.id as number | null, label: folderPath(f, p.folders), color: f.color, suggested: f.key === hint }))
      .sort((a, b) => Number(b.suggested) - Number(a.suggested));
    if (moving.folderId !== null) main.push({ id: null, label: 'Sin carpeta', color: '#3B6FE0', suggested: false });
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

  const closeTools = () => {
    setWriting(null);
    setMoving(null);
    setMore(false);
  };

  const toggleReviewed = (note: NoteDto) => {
    const next = !note.reviewed;
    closeTools();
    p.onPatch(note, { reviewed: next });
    p.onToast(next ? 'Frase revisada.' : 'Vuelve a por revisar.', () => p.onPatch({ ...note, reviewed: next }, { reviewed: !next }));
  };

  const saveReflection = (note: NoteDto, text: string, review: boolean) => {
    setWriting(null);
    p.onPatch(note, { reflection: text, ...(review ? { reviewed: true } : {}) });
  };

  const card = (n: NoteDto) => {
    const isWriting = writing === n.id;
    const isMoving = moving?.id === n.id;
    const reflection = n.reflection ?? '';
    const arrived = !known.has(n.clientId);
    const delay = arrived ? Math.min(arrivals++, 8) * 70 : 0;
    const style = isWriting || isMoving ? { borderColor: 'var(--a)' } : arrived ? { animationDelay: `${delay}ms` } : undefined;
    return (
      <SwipeRow key={n.clientId} note={n} className="rounded-[var(--r)]" onEdit={() => p.onEdit(n)} onDelete={() => p.onDelete(n)}>
        <article className={`${arrived ? 'narrive' : 'nrise'} flex min-w-0 flex-col gap-4 rounded-[var(--r)] border p-5 md:p-6 ${isWriting || isMoving ? 'tint' : 'border-line'}`} style={style}>
          <p className="m-0 text-[22px] leading-tight font-medium tracking-[-0.02em] break-words md:text-[24px]">
            “<Inline text={unquote(n.body)} />”
          </p>
          {isWriting ? (
            <ReflectionEditor initial={reflection} reviewed={n.reviewed} disabled={!p.online} onSave={(text, review) => saveReflection(n, text, review)} onCancel={() => setWriting(null)} />
          ) : (
            reflection && (
              <div className="flex flex-col gap-1.5 border-t border-line pt-3">
                <span className="ink text-[13px]">Reflexión</span>
                <div className="text-[16px] leading-relaxed break-words">
                  <Rich text={reflection} />
                </div>
              </div>
            )
          )}
          {isMoving && (
            <div className="flex flex-col gap-2.5 border-t border-line pt-3">
              <span className="text-[13px] text-muted">Mover a</span>
              <div className="flex flex-wrap gap-2">
                {options.main.map((o) => (
                  <button key={o.id ?? 'none'} type="button" className="btn-line gap-2" onClick={() => move(n, o.id)}>
                    <span className="kd" style={{ background: o.color }} />
                    {o.label}
                    {o.suggested && <span className="text-[12px] text-muted">sugerida</span>}
                  </button>
                ))}
                {!more && options.rest.length > 0 && (
                  <button type="button" className="btn-line" onClick={() => setMore(true)}>
                    Otras carpetas
                  </button>
                )}
              </div>
              {more && (
                <div className="flex flex-wrap gap-2">
                  {options.rest.map((o) => (
                    <button key={o.id} type="button" className="btn-line gap-2" onClick={() => move(n, o.id)}>
                      <span className="kd" style={{ background: o.color }} />
                      {o.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2.5">
            <span className="text-[13px] text-muted">{shortWhen(new Date(n.createdAt), p.now)}</span>
            <div className="grid w-full grid-cols-2 gap-2 md:flex md:w-auto md:flex-wrap">
              <button
                type="button"
                className="btn-line"
                disabled={!p.online}
                onClick={() => {
                  setMoving(null);
                  setMore(false);
                  setWriting(isWriting ? null : n.id);
                }}
              >
                {reflection ? 'Editar reflexión' : 'Desarrollar'}
              </button>
              <button
                type="button"
                className={isMoving ? 'btn-dark' : 'btn-line'}
                disabled={!p.online}
                onClick={() => {
                  setWriting(null);
                  setMore(false);
                  setMoving(isMoving ? null : n);
                }}
              >
                Mover a…
              </button>
              <button type="button" className={`${n.reviewed ? 'btn-line' : 'btn-dark'} col-span-2 md:col-auto`} disabled={!p.online} onClick={() => toggleReviewed(n)}>
                {n.reviewed ? (
                  'Volver a por revisar'
                ) : (
                  <>
                    <IconCheck width={16} height={16} />
                    Marcar revisada
                  </>
                )}
              </button>
            </div>
          </div>
        </article>
      </SwipeRow>
    );
  };

  const pane = (key: 'pending' | 'reviewed', title: string, list: NoteDto[], emptyText: string) => {
    const shown = expanded[key] ? list : list.slice(0, PHRASE_LIMIT);
    const hidden = list.length - shown.length;
    return (
      <section aria-label={title} className={`min-w-0 flex-col gap-4 ${tab === key ? 'flex' : 'hidden'} md:flex`}>
        <div className="hidden items-baseline justify-between gap-3 border-b border-line pb-3 md:flex">
          <h2 className="text-[17px] leading-tight font-bold tracking-tight">{title}</h2>
          <span className="text-[13px] text-muted">{list.length}</span>
        </div>
        {list.length === 0 && <p className="m-0 rounded-[var(--r)] border border-dashed border-line-strong px-5 py-8 text-center text-[14px] leading-snug text-faint">{p.loading ? 'Cargando…' : emptyText}</p>}
        {shown.map(card)}
        {hidden > 0 && (
          <button type="button" className="btn-line justify-center" onClick={() => setExpanded((v) => ({ ...v, [key]: true }))}>
            Ver las {hidden} restantes
          </button>
        )}
        {key === 'pending' && p.hasMore && (
          <button type="button" className="btn-line justify-center" disabled={p.loadingMore} onClick={p.onMore}>
            {p.loadingMore ? 'Cargando…' : 'Ver anteriores'}
          </button>
        )}
      </section>
    );
  };

  const none = p.notes.length === 0;

  return (
    <Shell
      {...p}
      icon={<IconQuote width={28} height={28} />}
      caption="Sueltas"
      title={p.folder.name}
      subtitle={`${pending.length} por revisar · ${reviewed.length} ${reviewed.length === 1 ? 'revisada' : 'revisadas'}`}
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
      <div className="flex gap-2 pb-4 md:hidden" role="tablist" aria-label="Frases">
        <button type="button" role="tab" aria-selected={tab === 'pending'} className={`btn-line flex-1 ${tab === 'pending' ? 'tint font-bold' : ''}`} style={tab === 'pending' ? { borderColor: 'var(--a)' } : undefined} onClick={() => setTab('pending')}>
          Por revisar · {pending.length}
        </button>
        <button type="button" role="tab" aria-selected={tab === 'reviewed'} className={`btn-line flex-1 ${tab === 'reviewed' ? 'tint font-bold' : ''}`} style={tab === 'reviewed' ? { borderColor: 'var(--a)' } : undefined} onClick={() => setTab('reviewed')}>
          Revisadas · {reviewed.length}
        </button>
      </div>
      <div className="grid items-start gap-x-8 gap-y-6 md:grid-cols-2">
        {pane('pending', 'Por revisar', pending, none ? 'Todavía no hay frases. Tocá “Nueva frase” para guardar la primera.' : 'No te quedan frases por revisar.')}
        {pane('reviewed', 'Revisadas', reviewed, 'Las frases que marques como revisadas aparecen acá.')}
      </div>
    </Shell>
  );
}

function Finished({ id, title, count, open, onToggle, children }: { id: string; title: string; count: number; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 border-t border-line pt-3">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={onToggle} className="flex min-h-11 w-full items-center justify-between gap-3 text-left">
        <span className="flex flex-col">
          <span className="text-[17px] leading-tight font-bold tracking-tight">{title}</span>
          <span className="text-[13px] text-muted">{count}</span>
        </span>
        <IconChevron width={16} height={16} className={`flex-none text-faint transition-transform ${open ? 'rotate-90' : ''}`} />
      </button>
      {open && (
        <div id={id} className="flex flex-col">
          {children}
        </div>
      )}
    </div>
  );
}

function BulletInput({ label, placeholder, disabled, onSubmit }: { label: string; placeholder: string; disabled: boolean; onSubmit: (value: string) => void }) {
  const [value, setValue] = useState('');
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const body = value.trim();
        if (!body || disabled) return;
        onSubmit(body);
        setValue('');
      }}
    >
      <input type="text" value={value} autoComplete="off" aria-label={label} placeholder={placeholder} onChange={(e) => setValue(e.target.value)} className="pillinput min-h-11 min-w-0 flex-1 px-4 text-[15px]" style={{ borderRadius: 'var(--rc)' }} />
      <button type="submit" disabled={!value.trim() || disabled} className="btn-dark">
        Agregar
      </button>
    </form>
  );
}

export function PsicologaView(p: FolderViewProps) {
  const child = (name: string) => p.folders.find((f) => f.key === `psicologa.${name}`) ?? null;
  const notasFolder = child('notas');
  const temasFolder = child('temas');
  const ejerciciosFolder = child('ejercicios');
  const mensajesFolder = child('mensajes');
  const procesosFolder = child('procesos');

  const partition = (folder: FolderDto | null, fallback: (n: NoteDto) => boolean) =>
    p.notes.filter((n) => (folder ? n.folderId === folder.id : fallback(n)));
  const ejercicios = partition(ejerciciosFolder, () => false);
  const mensajes = partition(mensajesFolder, () => false);
  const notas = useMemo(() => (notasFolder ? p.notes.filter((n) => n.folderId === notasFolder.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id) : []), [p.notes, notasFolder]);
  const procesos = useMemo(() => (procesosFolder ? p.notes.filter((n) => n.folderId === procesosFolder.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id) : []), [p.notes, procesosFolder]);
  const procesosPending = procesos.filter((n) => !n.done);
  const procesosDone = procesos.filter((n) => n.done);
  const temas = p.notes.filter((n) => !ejercicios.includes(n) && !mensajes.includes(n) && !notas.includes(n) && !procesos.includes(n) && !(n.eventAt && n.folderId === p.folder.id));
  const pending = ejercicios.filter((n) => !n.done);
  const finished = ejercicios.filter((n) => n.done);
  const pendingTemas = temas.filter((n) => !n.done);
  const finishedTemas = temas.filter((n) => n.done);
  const oldest = (list: NoteDto[]) => [...list].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id)[0] ?? null;
  const focusExercise = oldest(pending);
  const focusTema = oldest(pendingTemas);
  const focus = focusExercise ? { kind: 'ejercicio' as const, note: focusExercise } : focusTema ? { kind: 'tema' as const, note: focusTema } : null;
  const protectedFolder = p.folder.hasPassword || mensajesFolder?.hasPassword;

  const tree = useMemo(() => new Set(subtreeIds(p.folders, p.folder.id)), [p.folders, p.folder.id]);
  const kindOf = (n: NoteDto): ExerciseNoun | null => {
    if (ejerciciosFolder && n.folderId === ejerciciosFolder.id) return 'ejercicio';
    if (n.folderId === null || !tree.has(n.folderId)) return null;
    if (mensajesFolder && n.folderId === mensajesFolder.id) return null;
    if (notasFolder && n.folderId === notasFolder.id) return null;
    if (procesosFolder && n.folderId === procesosFolder.id) return null;
    if (n.eventAt && n.folderId === p.folder.id) return null;
    return 'tema';
  };

  const [showFinished, setShowFinished] = useState(true);
  const [showFinishedTemas, setShowFinishedTemas] = useState(true);
  const [showProcesosDone, setShowProcesosDone] = useState(false);
  const [linkValue, setLinkValue] = useState('');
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

  const onPreview = p.onPreview;
  useEffect(() => {
    for (const n of procesos) if (!n.link && extractUrls(n.body).length > 0) onPreview(n);
  }, [procesos, onPreview]);

  const saveLink = () => {
    const body = linkValue.trim();
    if (!body || !procesosFolder) return;
    p.onAdd(procesosFolder.id, body);
    setLinkValue('');
  };

  const procesoRow = (n: NoteDto) => {
    const url = extractUrls(n.body)[0] ?? null;
    const own = firstLine(stripUrls(n.body)).trim();
    const title = n.link?.title || own;
    return (
      <SwipeRow key={n.clientId} note={n} className={rowBorder} onEdit={() => p.onEdit(n)} onDelete={() => p.onDelete(n)}>
        <div className="@container flex flex-col gap-3 py-4">
          {own && n.link?.title && own !== n.link.title && (
            <p className="m-0 text-[15px] leading-snug break-words">
              <Inline text={own} />
            </p>
          )}
          <LinkPreviewCard url={url} title={title} description={n.link?.description ?? ''} image={n.link?.image ?? null} caption={`guardado ${shortWhen(new Date(n.createdAt), p.now)}`} color={p.folder.color} />
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn-line" disabled={!p.online} onClick={() => p.onPatch(n, { done: !n.done })}>
              {n.done ? 'Volver a llevar' : 'Ya lo hablé'}
            </button>
          </div>
        </div>
      </SwipeRow>
    );
  };

  const idsKey = [...ejercicios, ...temas]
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
        listed={[...ejercicios, ...temas].find((n) => n.id === p.itemId) ?? null}
        kindOf={kindOf}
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

  const itemRow = (n: NoteDto) => (
    <SwipeRow key={n.clientId} note={n} className={rowBorder} onEdit={() => p.onEdit(n)} onDelete={() => p.onDelete(n)}>
      <div className="flex items-start gap-3.5 py-3">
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
        <button type="button" onClick={() => p.onOpenItem(n.id)} className="flex min-w-0 flex-1 items-start gap-3 text-left">
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className={`text-[16px] leading-6 break-words ${n.done ? 'text-muted' : ''}`}>
              <Inline text={firstLine(n.body)} />
            </span>
            {(counts[n.id] ?? 0) > 0 && (
              <span className="text-[13px] text-muted">
                {counts[n.id]} {counts[n.id] === 1 ? 'nota' : 'notas'}
              </span>
            )}
          </span>
          <IconChevron width={16} height={16} className="mt-1 flex-none text-faint" />
        </button>
      </div>
    </SwipeRow>
  );

  return (
    <Shell {...p} icon={<IconChat width={28} height={28} />} caption="Salud mental" title={p.folder.name} subtitle="5 listas">
      <section className="tint mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-4 rounded-[var(--r)] p-5 md:p-6">
        <div className="flex min-w-0 max-w-full flex-col gap-1.5 md:max-w-[26rem]">
          <span className="ink text-[13px]">{focus ? (focus.kind === 'ejercicio' ? 'Ejercicio pendiente' : 'Tema para charlar') : 'Todo al día'}</span>
          {focus ? (
            <button type="button" onClick={() => p.onOpenItem(focus.note.id)} className="min-w-0 text-left">
              <span className="line-clamp-2 text-[24px] leading-tight font-bold tracking-[-0.03em] break-words md:text-[28px]">
                <Inline text={firstLine(focus.note.body)} />
              </span>
            </button>
          ) : (
            <>
              <span className="text-[24px] leading-tight font-bold tracking-[-0.03em] md:text-[28px]">Sin pendientes</span>
              <span className="text-[14px] text-muted">Agregá un tema para la próxima sesión.</span>
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
          <div className="flex flex-col gap-0.5">
            <span className="text-[28px] leading-none font-bold tracking-[-0.03em]">{pendingTemas.length}</span>
            <span className="ink text-[13px]">temas por charlar</span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-[28px] leading-none font-bold tracking-[-0.03em]">{pending.length}</span>
            <span className="ink text-[13px]">ejercicios por hacer</span>
          </div>
        </div>
      </section>

      <section aria-labelledby="psico-notas" className={`${panel} mb-5`}>
        <div className="flex flex-col gap-1">
          <h2 id="psico-notas" className="text-[17px] leading-tight font-bold tracking-tight">
            Notas
          </h2>
          <span className="text-[13px] text-muted">{notas.length === 0 ? 'Puntos para tener presentes cuando hables con ella' : `${notas.length} ${notas.length === 1 ? 'punto' : 'puntos'} para la próxima sesión`}</span>
        </div>
        {notasFolder ? (
          <>
            {notas.length > 0 && (
              <ul className="m-0 flex list-none flex-col p-0">
                {notas.map((n) => (
                  <li key={n.clientId} className={rowBorder}>
                    <SwipeRow note={n} onEdit={() => p.onEdit(n)} onDelete={() => p.onDelete(n)}>
                      <div className="flex items-start gap-3 py-2.5">
                        <span aria-hidden="true" className="dot mt-2 h-1.5 w-1.5 flex-none rounded-full" />
                        <div className="min-w-0 flex-1 text-[16px] leading-snug break-words">
                          <Rich text={n.body} />
                        </div>
                      </div>
                    </SwipeRow>
                  </li>
                ))}
              </ul>
            )}
            {notas.length === 0 && p.loading && <p className="m-0 text-[14px] text-faint">Cargando…</p>}
            <BulletInput label="Agregar nota" placeholder="Escribí un punto y apretá Enter" disabled={!p.online} onSubmit={(b) => p.onAdd(notasFolder.id, b)} />
          </>
        ) : (
          <p className="m-0 text-[14px] text-faint">Esta sección se activa al actualizar la base. Recargá la página.</p>
        )}
      </section>

      <section aria-labelledby="psico-procesos" className={`${panel} mb-5`}>
        <div className="flex flex-col gap-1">
          <h2 id="psico-procesos" className="text-[17px] leading-tight font-bold tracking-tight">
            Procesos
          </h2>
          <span className="text-[13px] text-muted">{procesos.length === 0 ? 'Posts de Instagram para llevar a sesión' : procesosPending.length === 0 ? 'Todo hablado' : `${procesosPending.length} para llevar a sesión`}</span>
        </div>
        {procesosFolder ? (
          <>
            <form
              className="flex gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                saveLink();
              }}
            >
              <input
                type="text"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                aria-label="Nuevo link de Procesos"
                data-plain
                placeholder="Pegá un link…"
                value={linkValue}
                onChange={(e) => setLinkValue(e.target.value)}
                className="pillinput min-h-12 min-w-0 flex-1 px-4 text-[16px]"
                style={{ borderRadius: 'var(--rc)' }}
              />
              <button type="submit" disabled={!linkValue.trim() || !p.online} className="btn-dark px-6">
                Guardar
              </button>
            </form>
            <div className="flex flex-col">
              {procesosPending.length === 0 && <p className="text-[14px] text-faint">{p.loading ? 'Cargando…' : procesos.length === 0 ? 'Compartí un post de Instagram a Memo o pegá su link acá.' : 'No te quedan posts por llevar.'}</p>}
              {procesosPending.map(procesoRow)}
            </div>
            {procesosDone.length > 0 && (
              <Finished id="procesos-hablados" title="Ya hablados" count={procesosDone.length} open={showProcesosDone} onToggle={() => setShowProcesosDone((v) => !v)}>
                {procesosDone.map(procesoRow)}
              </Finished>
            )}
          </>
        ) : (
          <p className="m-0 text-[14px] text-faint">Esta sección se activa al actualizar la base. Recargá la página.</p>
        )}
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-3">
        <section className={panel}>
          <div className="flex flex-col gap-1">
            <h2 className="text-[17px] leading-tight font-bold tracking-tight">Temas a charlar</h2>
            <span className="text-[13px] text-muted">{temas.length === 0 ? 'Sin temas' : pendingTemas.length === 0 ? 'Todo charlado' : `${pendingTemas.length} para la próxima sesión`}</span>
          </div>
          <div className="flex flex-col">
            {pendingTemas.length === 0 && <p className="text-[14px] text-faint">{p.loading ? 'Cargando…' : temas.length === 0 ? 'Todavía no hay temas.' : 'No te quedan temas por charlar.'}</p>}
            {pendingTemas.map(itemRow)}
          </div>
          {temas.length > 0 && <p className="m-0 text-[13px] text-faint">Tocá un tema para escribir notas, sumar fotos y links adentro.</p>}
          <AddLine label="Agregar tema" placeholder="Nuevo tema" onSubmit={(b) => p.onAdd(target(temasFolder), b)} />
          {finishedTemas.length > 0 && (
            <Finished id="temas-charlados" title="Temas charlados" count={finishedTemas.length} open={showFinishedTemas} onToggle={() => setShowFinishedTemas((v) => !v)}>
              {finishedTemas.map(itemRow)}
            </Finished>
          )}
        </section>

        <section className={panel}>
          <div className="flex flex-col gap-1">
            <h2 className="text-[17px] leading-tight font-bold tracking-tight">Ejercicios pendientes</h2>
            <span className="text-[13px] text-muted">{ejercicios.length === 0 ? 'Sin ejercicios' : pending.length === 0 ? 'Todo hecho' : `${pending.length} por hacer`}</span>
          </div>
          <div className="flex flex-col">
            {pending.length === 0 && <p className="text-[14px] text-faint">{p.loading ? 'Cargando…' : ejercicios.length === 0 ? 'Todavía no hay ejercicios.' : 'No te quedan ejercicios por hacer.'}</p>}
            {pending.map(itemRow)}
          </div>
          {ejercicios.length > 0 && <p className="m-0 text-[13px] text-faint">Tocá un ejercicio para escribir notas, sumar fotos y links adentro.</p>}
          <AddLine label="Agregar ejercicio" placeholder="Nuevo ejercicio" onSubmit={(b) => p.onAdd(target(ejerciciosFolder), b)} />
          {finished.length > 0 && (
            <Finished id="ejercicios-completados" title="Ejercicios completados" count={finished.length} open={showFinished} onToggle={() => setShowFinished((v) => !v)}>
              {finished.map(itemRow)}
            </Finished>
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
              <SwipeRow key={n.clientId} note={n} className="rounded-[var(--rc)]" onEdit={() => p.onEdit(n)} onDelete={() => p.onDelete(n)}>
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
      <MoreButton p={p} />
    </Shell>
  );
}

const WEEK = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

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

function GoogleTag({ link, onEdit }: { link: string | null; onEdit?: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      <span className="rounded-[var(--rc)] bg-surface px-3 py-1.5 text-[13px] font-medium text-muted">Google Calendar</span>
      {onEdit && (
        <button type="button" className="inline-flex min-h-9 items-center px-2 text-[14px] text-muted underline underline-offset-2" onClick={onEdit}>
          Editar
        </button>
      )}
      {link && (
        <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center px-2 text-[14px] text-muted underline underline-offset-2">
          Abrir en Google ↗
        </a>
      )}
    </div>
  );
}

const pad = (n: number) => String(n).padStart(2, '0');

export function EventosView(p: FolderViewProps) {
  const today = toLocal(p.now);
  const [ym, setYm] = useState({ y: today.y, m: today.m });
  const [sel, setSel] = useState<string | null>(null);
  const [filter, setFilter] = useState<TimeFilter>('all');
  const [dialog, setDialog] = useState(false);
  const [editing, setEditing] = useState<Entry | null>(null);

  const linked = useMemo(() => new Set(p.gcal?.status.push ? p.gcal.status.linked : []), [p.gcal]);
  const fallback = p.gcal?.status.configured ? p.gcal.calendarColor : p.folder.color;
  const noteColors = p.gcal?.noteColors;
  const canEditGoogle = Boolean(p.gcal?.status.push && (p.gcal.status.access === 'owner' || p.gcal.status.access === 'writer'));
  const editable = (e: Entry) => e.kind === 'note' || canEditGoogle;
  const open = (e: Entry, ev: ReactMouseEvent) => {
    if (!editable(e) || (ev.target as Element).closest('a, button, input, select, textarea, [data-noswipe]') || window.getSelection()?.toString()) return;
    setEditing(e);
  };
  const draftOf = (e: Entry): EventDraft => {
    const at = toLocal(e.at);
    return { title: e.title, date: dayKey(e.at), time: entryTimed(e) ? `${pad(at.hh)}:${pad(at.mm)}` : '', color: idOfColor(e.color, fallback) };
  };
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

  const selLabel = sel ? `${Number(sel.slice(8))} de ${MONTHS[Number(sel.slice(5, 7)) - 1]}` : '';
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
      actionDesktop
      subtitle={`${upcoming.length} ${upcoming.length === 1 ? 'próximo' : 'próximos'} · las fechas de tus notas se detectan solas`}
      action={
        <button type="button" className="btn-dark gap-2" onClick={() => setDialog(true)}>
          <IconPlus width={16} height={16} />
          Evento
        </button>
      }
    >
      <FloatActions label="Acciones de eventos" actions={[{ key: 'event', label: 'Nuevo evento', icon: <IconPlus width={20} height={20} />, onClick: () => setDialog(true) }]} />
      <div className="@container flex flex-col gap-5">
        <div className="grid items-start gap-5 @4xl:grid-cols-[minmax(0,5fr)_minmax(0,3fr)]">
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
                <button type="button" className="btn-line w-11 px-0" aria-label="Mes anterior" onClick={() => step(-1)}>
                  <IconChevron width={18} height={18} className="rotate-180" />
                </button>
                <button type="button" className="btn-line w-11 px-0" aria-label="Mes siguiente" onClick={() => step(1)}>
                  <IconChevron width={18} height={18} />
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
                    aria-label={`${parts.d} de ${MONTHS[parts.m - 1]}${count ? `, ${count} ${count === 1 ? 'evento' : 'eventos'}: ${names}${count > 4 ? '…' : ''}` : ''}`}
                    aria-pressed={on}
                    onClick={(ev) => {
                      const pill = (ev.target as Element).closest<HTMLElement>('[data-entry]');
                      const hit = pill ? list.find((x) => entryKey(x) === pill.dataset.entry) : undefined;
                      if (hit) setEditing(hit);
                      else setSel(on ? null : key);
                    }}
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
                          <span
                            key={entryKey(e)}
                            title={e.title}
                            data-entry={editable(e) ? entryKey(e) : undefined}
                            className={`block truncate rounded-[5px] px-1.5 py-[2px] text-left text-[12px] leading-4 font-medium ${editable(e) ? 'cursor-pointer' : ''}`}
                            style={{ background: e.color, color: inkOn(e.color) }}
                          >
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

          <div className="flex min-w-0 flex-col gap-5">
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
                      <SwipeRow key={entryKey(e)} note={e.note} className={rowBorder} onEdit={() => setEditing(e)} onDelete={() => p.onDelete(e.note)}>
                        <div className="flex cursor-pointer items-start gap-3 py-2.5" onClick={(ev) => open(e, ev)}>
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
                        <div className={`flex items-start gap-3 py-2.5 ${canEditGoogle ? 'cursor-pointer' : ''}`} onClick={(ev) => open(e, ev)}>
                          <span className="pt-[7px]">
                            <Swatch color={e.color} />
                          </span>
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <span className="text-[16px] leading-snug font-semibold break-words">{e.event.title}</span>
                            <span className="text-[13px] text-muted">{whenOf(e)}</span>
                            <GoogleTag link={e.event.link} onEdit={canEditGoogle ? () => setEditing(e) : undefined} />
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
              {sel && (
                <div className="flex flex-col gap-2 border-b border-line pb-4">
                  <span className="text-[13px] text-muted">Notas del {selLabel}</span>
                  <NoteLinks source={p} anchor={dayAnchor(sel)} label={selLabel} />
                </div>
              )}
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
                  const tile = <DateTile at={e.at} color={e.color} />;
                  if (e.kind === 'google') {
                    return (
                      <div key={entryKey(e)} className={rowBorder}>
                        <div className={`flex items-start gap-4 py-3.5 ${canEditGoogle ? 'cursor-pointer' : ''}`} onClick={(ev) => open(e, ev)}>
                          {tile}
                          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                            <span className="text-[16px] leading-snug font-semibold break-words">{e.event.title}</span>
                            <span className="text-[13px] text-muted">{whenOf(e)}</span>
                            <GoogleTag link={e.event.link} onEdit={canEditGoogle ? () => setEditing(e) : undefined} />
                            <NoteLinks source={p} anchor={gcalAnchor(e.event.id)} label={e.event.title} />
                          </div>
                        </div>
                      </div>
                    );
                  }
                  const where = placeOf(e.note);
                  return (
                    <SwipeRow key={entryKey(e)} note={e.note} className={rowBorder} onEdit={() => setEditing(e)} onDelete={() => p.onDelete(e.note)}>
                      <div className="flex cursor-pointer items-start gap-4 py-3.5" onClick={(ev) => open(e, ev)}>
                        {tile}
                        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                          <span className="text-[16px] leading-snug font-semibold break-words">
                            <Inline text={firstLine(e.note.body)} />
                          </span>
                          <span className="text-[13px] text-muted">{whenOf(e)}</span>
                          <NoteLinks source={p} anchor={noteAnchor(e.note.id)} label={e.title} />
                          {where && (
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-[var(--rc)] bg-surface px-3 py-1.5 text-[13px] font-medium text-muted">Detectado de una nota</span>
                              <button type="button" className="min-h-9 px-2 text-[14px] text-muted underline underline-offset-2" onClick={() => p.onOpenFolder(where)}>
                                Ver {where.name}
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
        </div>

        <span className="px-1 text-[13px] text-muted">Escribí “jueves 15:30 turno” en una nota y el evento se crea solo.</span>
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
      {editing && (
        <EventEditor
          key={entryKey(editing)}
          heading={editing.kind === 'note' ? 'Editar evento' : 'Editar evento de Google'}
          initial={draftOf(editing)}
          fallback={fallback}
          extra={
            editing.kind === 'note' ? (
              <button
                type="button"
                className="min-h-9 px-2 text-[14px] text-muted underline underline-offset-2"
                onClick={() => {
                  const note = editing.note;
                  setEditing(null);
                  p.onEdit(note);
                }}
              >
                Abrir la nota completa
              </button>
            ) : editing.event.link ? (
              <a href={editing.event.link} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center px-2 text-[14px] text-muted underline underline-offset-2">
                Abrir en Google ↗
              </a>
            ) : undefined
          }
          onClose={() => setEditing(null)}
          onSave={(draft, changes) => {
            const target = editing;
            setEditing(null);
            const edit = editOf(draft, changes);
            if (Object.keys(edit).length === 0) return;
            if (target.kind === 'note') p.onEditEvent(target.note, edit);
            else p.onEditGoogle(target.event, edit);
          }}
        />
      )}
    </Shell>
  );
}
