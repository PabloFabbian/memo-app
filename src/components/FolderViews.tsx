'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { inkOn } from '@/lib/color';
import { stripMarks } from '@/lib/format';
import { AUDIO_ACCEPT } from '@/lib/audioFile';
import { chordRows, songOfNote, songTitle, type SongFields } from '@/lib/song';
import { extractUrls, stripUrls } from '@/lib/text';
import { eventWhen, fromInputValue, shortWhen, toInputValue, untilLabel } from '@/lib/time';
import type { FolderDto, GcalDto, NoteDto } from '@/lib/types';
import { BarrasPanel } from './Barras';
import { IconBack, IconBriefcase, IconCheck, IconLines, IconLink, IconMusic, IconPencil, IconPlus, IconSearch, IconUpload } from './icons';
import { LinkPreviewCard } from './LinkPreviewCard';
import { Inline, Rich } from './Rich';
import { PlayBar, PlayButton, useSongPlayer } from './SongPlayer';
import { SwipeRow } from './SwipeRow';

export type FolderKind = 'links' | 'musica' | 'medico' | 'frases' | 'psicologa' | 'eventos' | 'redes' | 'proyectos';

function underProyectos(folder: FolderDto, folders: FolderDto[]): boolean {
  let cursor: FolderDto | undefined = folder;
  for (let i = 0; cursor && i < 8; i += 1) {
    if (cursor.key === 'proyectos') return true;
    const parent: number | null = cursor.parentId;
    cursor = parent === null ? undefined : folders.find((f) => f.id === parent);
  }
  return false;
}

export function folderKind(folder: FolderDto | null | undefined, folders: FolderDto[] = []): FolderKind | null {
  const key = folder?.key ?? '';
  if (folder && key === '' && underProyectos(folder, folders)) return 'proyectos';
  if (folder && key === '' && folder.parentId !== null && folders.some((f) => f.id === folder.parentId && f.key === 'medico')) return 'medico';
  if (key === 'links') return 'links';
  if (key === 'musica') return 'musica';
  if (key === 'frases') return 'frases';
  if (key === 'psicologa') return 'psicologa';
  if (key === 'eventos') return 'eventos';
  if (key === 'medico' || key.startsWith('medico.')) return 'medico';
  if (key === 'redes' || key.startsWith('redes.')) return 'redes';
  if (key === 'proyectos') return 'proyectos';
  return null;
}

export type NotePatch = {
  done?: boolean;
  body?: string;
  eventAt?: string;
  reflection?: string;
  reviewed?: boolean;
};

export interface FolderViewProps {
  folder: FolderDto;
  folders: FolderDto[];
  notes: NoteDto[];
  now: Date;
  fade: boolean;
  online: boolean;
  loading: boolean;
  hasMore: boolean;
  loadingMore: boolean;
  onMore: () => void;
  onAdd: (folderId: number, body: string) => void;
  onPatch: (note: NoteDto, patch: NotePatch) => void;
  onOpenFolder: (folder: FolderDto) => void;
  onOpenKey: (key: string) => void;
  onMove: (note: NoteDto, folderId: number | null) => void;
  onEdit: (note: NoteDto) => void;
  onDelete: (note: NoteDto) => void;
  onNewSong: () => void;
  onImportAudio: (files: File[]) => void;
  onPreview: (note: NoteDto) => void;
  session: NoteDto | null;
  itemId: number | null;
  onOpenItem: (id: number | null) => void;
  onToast: (message: string, undo?: () => void) => void;
  onAddFolder: (parentId: number, name: string, noun?: 'cliente') => Promise<boolean>;
  onEditFolder: (folder: FolderDto) => void;
  onHome: () => void;
  onSearch: () => void;
  gcal: GcalDto | null;
  gcalBusy: boolean;
  onGcalSync: () => void;
  onGcalOpen: () => void;
  queued: Record<number, string[]>;
  onChanged: () => void;
}

const firstLine = (text: string) => text.split('\n')[0];
export const rowBorder = 'border-b border-line last:border-b-0';

export function Shell(p: { fade: boolean; folder: FolderDto; icon: ReactNode; caption: string; title: string; subtitle: string; action?: ReactNode; onHome: () => void; onSearch: () => void; children: ReactNode }) {
  return (
    <div className={`sec scroll-thin min-h-0 flex-1 overflow-y-auto ${p.fade ? 'vfade' : ''}`} style={{ ['--a' as string]: p.folder.color, ['--a-fg' as string]: inkOn(p.folder.color) }}>
      <header className="sec-top flex items-center gap-2 px-3 pt-[env(safe-area-inset-top)] md:hidden" style={{ minHeight: 56 }}>
        <button type="button" onClick={p.onHome} aria-label="Volver al inicio" className="grid h-10 w-10 flex-none place-items-center rounded-full hover:bg-surface">
          <IconBack />
        </button>
        <h1 className="ink min-w-0 flex-1 truncate text-[20px] font-bold tracking-tight">{p.title}</h1>
        <button type="button" onClick={p.onSearch} aria-label="Buscar" className="grid h-10 w-10 flex-none place-items-center rounded-full hover:bg-surface">
          <IconSearch />
        </button>
      </header>
      <div className="sec-head px-5 pt-5 pb-5 md:px-12 md:pt-9 md:pb-8">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
          <div className="flex items-center gap-4 md:gap-5">
            <span className="sec-chip hidden h-14 w-14 flex-none items-center justify-center rounded-[var(--rc)] md:flex">{p.icon}</span>
            <div className="flex min-w-0 flex-col gap-1 md:gap-2">
              <span className="hidden text-[13px] text-muted md:block">{p.caption}</span>
              <h1 className="ink hidden text-[44px] leading-none font-bold tracking-[-0.045em] md:block">{p.title}</h1>
              <span className="text-[13px] text-muted">{p.subtitle}</span>
            </div>
          </div>
          {p.action}
        </div>
      </div>
      <div className="px-5 pb-10 md:px-12 md:pt-8 md:pb-14">{p.children}</div>
    </div>
  );
}

export function MoreButton({ p }: { p: FolderViewProps }) {
  if (!p.hasMore) return null;
  return (
    <button type="button" className="pill mx-auto mt-4" disabled={p.loadingMore} onClick={p.onMore}>
      {p.loadingMore ? 'Cargando…' : 'Ver anteriores'}
    </button>
  );
}

export function Empty({ loading, text }: { loading: boolean; text: string }) {
  return <p className="py-8 text-center text-[14px] text-faint">{loading ? 'Cargando…' : text}</p>;
}

export function AddLine({ label, placeholder, onSubmit, disabled }: { label: string; placeholder: string; onSubmit: (value: string) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  if (!open) {
    return (
      <button type="button" className="btn-dash" disabled={disabled} onClick={() => setOpen(true)}>
        <IconPlus width={16} height={16} />
        {label}
      </button>
    );
  }
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const body = value.trim();
        if (!body) return;
        onSubmit(body);
        setValue('');
      }}
    >
      <input
        autoFocus
        type="text"
        value={value}
        autoComplete="off"
        aria-label={label}
        placeholder={placeholder}
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => !value && setOpen(false)}
        className="pillinput min-h-11 min-w-0 flex-1 px-4 text-[15px]"
        style={{ borderRadius: 'var(--rc)' }}
      />
      <button type="submit" disabled={!value.trim()} className="btn-dark">
        Agregar
      </button>
    </form>
  );
}

const hasUrl = (note: NoteDto) => extractUrls(note.body).length > 0;

export function LinksView(p: FolderViewProps) {
  const [seen, setSeen] = useState(false);
  const [value, setValue] = useState('');
  const pending = useMemo(() => p.notes.filter((n) => !n.done), [p.notes]);
  const done = useMemo(() => p.notes.filter((n) => n.done), [p.notes]);
  const shown = seen ? done : pending;

  useEffect(() => {
    for (const n of shown) if (!n.link && hasUrl(n)) p.onPreview(n);
  }, [shown]);

  const save = () => {
    const body = value.trim();
    if (!body) return;
    p.onAdd(p.folder.id, body);
    setValue('');
  };

  return (
    <Shell {...p} icon={<IconLink width={28} height={28} />} caption="Para después" title={p.folder.name} subtitle={`${pending.length} por ver · mandá cualquier URL al bot y se guarda sola`}>
      <form
        className="flex gap-3 pb-5"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <input
          type="text"
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          aria-label="Nuevo link"
          data-plain
          placeholder="Pegá un link…"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="pillinput min-h-12 min-w-0 flex-1 px-4 text-[16px]"
          style={{ borderRadius: 'var(--rc)' }}
        />
        <button type="submit" disabled={!value.trim()} className="btn-dark px-6">
          Guardar
        </button>
      </form>
      <div className="flex gap-2 pb-3">
        <button type="button" className="btn-line" aria-pressed={!seen} style={!seen ? { fontWeight: 700 } : undefined} onClick={() => setSeen(false)}>
          Por ver · {pending.length}
        </button>
        <button type="button" className="btn-line" aria-pressed={seen} style={seen ? { fontWeight: 700 } : undefined} onClick={() => setSeen(true)}>
          Vistos · {done.length}
        </button>
      </div>
      <section className="rounded-[var(--r)] border border-line px-4 py-1 md:px-6">
        {shown.length === 0 && <Empty loading={p.loading} text={seen ? 'Todavía no marcaste ningún link como visto.' : 'No tenés links por ver.'} />}
        {shown.map((n) => {
          const url = extractUrls(n.body)[0] ?? null;
          const own = firstLine(stripUrls(n.body)).trim();
          const title = n.link?.title || own;
          return (
            <SwipeRow key={n.clientId} className={rowBorder} onEdit={() => p.onEdit(n)} onDelete={() => p.onDelete(n)}>
              <div className="flex flex-col gap-3 py-4">
                {own && n.link?.title && own !== n.link.title && (
                  <p className="m-0 text-[15px] leading-snug break-words">
                    <Inline text={own} />
                  </p>
                )}
                <LinkPreviewCard url={url} title={title} description={n.link?.description ?? ''} image={n.link?.image ?? null} caption={`guardado ${shortWhen(new Date(n.createdAt), p.now)}`} color={p.folder.color} />
                <div className="flex gap-2">
                  <button type="button" className="btn-line" disabled={!p.online} onClick={() => p.onPatch(n, { done: !n.done })}>
                    {seen ? 'Volver a ver' : 'Ya lo vi'}
                  </button>
                </div>
              </div>
            </SwipeRow>
          );
        })}
      </section>
      <MoreButton p={p} />
    </Shell>
  );
}

const isQuestion = (n: NoteDto) => {
  const text = stripMarks(n.body).trim();
  return /\?\s*$/.test(text) || text.startsWith('¿');
};

function Turno({ note, now, onOpenKey, onPatch, online }: { note: NoteDto | null; now: Date; onOpenKey: (key: string) => void; onPatch: FolderViewProps['onPatch']; online: boolean }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  useEffect(() => {
    setEditing(false);
  }, [note?.id]);
  if (!note || !note.eventAt) {
    return (
      <section className="tint mb-5 flex flex-col gap-1.5 rounded-[var(--r)] p-5 md:p-6">
        <span className="ink text-[13px]">Turno</span>
        <span className="text-[20px] leading-tight font-bold tracking-tight">Sin turno agendado</span>
        <span className="text-[14px] text-muted">Escribí una nota con fecha y hora, por ejemplo “turno jueves 15:30”.</span>
      </section>
    );
  }
  const at = new Date(note.eventAt);
  return (
    <section className="tint mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-4 rounded-[var(--r)] p-5 md:p-6">
      <div className="flex min-w-0 flex-col gap-1.5">
        <span className="ink text-[13px]">Turno</span>
        <span className="text-[28px] leading-none font-bold tracking-[-0.04em] md:text-[34px]">{eventWhen(at, note.eventHasTime, now)}</span>
        <span className="truncate text-[14px] text-muted">
          <Inline text={firstLine(note.body)} />
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <span className="ink rounded-[var(--rc)] bg-bg px-3 py-1.5 text-[13px] font-medium">{untilLabel(at, now)}</span>
        <button type="button" className="btn-line bg-bg" onClick={() => onOpenKey('eventos')}>
          Evento en el calendario →
        </button>
        {editing ? (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const d = fromInputValue(value);
              if (!d) return;
              onPatch(note, { eventAt: d.toISOString() });
              setEditing(false);
            }}
          >
            <input type="datetime-local" required aria-label="Nueva fecha y hora" value={value} onChange={(e) => setValue(e.target.value)} className="pillinput min-h-11 px-3 text-[14px]" style={{ borderRadius: 'var(--rc)' }} />
            <button type="submit" className="btn-dark" disabled={!online}>
              Guardar
            </button>
          </form>
        ) : (
          <button
            type="button"
            className="btn-line bg-bg"
            onClick={() => {
              setValue(toInputValue(at));
              setEditing(true);
            }}
          >
            Reprogramar
          </button>
        )}
      </div>
    </section>
  );
}

export function AddDiscipline({
  disabled,
  onSubmit,
  label = 'Agregar disciplina',
  aria = 'Nombre de la disciplina',
  placeholder = 'Ej: Cardiología',
}: {
  disabled: boolean;
  onSubmit: (name: string) => Promise<boolean>;
  label?: string;
  aria?: string;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);

  const close = () => {
    setOpen(false);
    setValue('');
  };

  if (!open) {
    return (
      <button type="button" className="btn-dash" disabled={disabled} onClick={() => setOpen(true)}>
        <IconPlus width={16} height={16} />
        {label}
      </button>
    );
  }

  return (
    <form
      className="flex items-center gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const name = value.trim();
        if (!name || busy) return;
        setBusy(true);
        const ok = await onSubmit(name);
        setBusy(false);
        if (ok) close();
      }}
    >
      <input
        autoFocus
        type="text"
        value={value}
        maxLength={60}
        autoComplete="off"
        aria-label={aria}
        data-plain
        placeholder={placeholder}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') close();
        }}
        onBlur={() => !value && setOpen(false)}
        className="pillinput min-h-11 w-52 min-w-0 px-4 text-[15px]"
        style={{ borderRadius: 'var(--rc)' }}
      />
      <button type="submit" disabled={!value.trim() || busy} className="btn-dark">
        Agregar
      </button>
    </form>
  );
}

export function MedicoView(p: FolderViewProps) {
  const root = p.folders.find((f) => f.key === 'medico');
  const specialties = useMemo(() => p.folders.filter((f) => root && f.parentId === root.id).sort((a, b) => a.position - b.position), [p.folders, root]);
  const upcoming = useMemo(() => {
    const limit = p.now.getTime() - 6 * 3600 * 1000;
    return p.notes.filter((n) => n.eventAt && new Date(n.eventAt).getTime() >= limit).sort((a, b) => new Date(a.eventAt!).getTime() - new Date(b.eventAt!).getTime())[0] ?? null;
  }, [p.notes, p.now]);

  const tasks = p.notes.filter((n) => n.isTask && !isQuestion(n));
  const questions = p.notes.filter(isQuestion);
  const notes = p.notes.filter((n) => !n.isTask && !isQuestion(n));
  const ready = tasks.filter((n) => n.done).length;
  const isRoot = root?.id === p.folder.id;

  return (
    <Shell
      {...p}
      icon={<IconBriefcase width={28} height={28} />}
      caption={isRoot ? 'Disciplinas y turnos' : (root?.name ?? 'Médico Clínico')}
      title={p.folder.name}
      subtitle={`${specialties.length} ${specialties.length === 1 ? 'disciplina' : 'disciplinas'} · cada una guarda sus notas y turnos`}
      action={
        <div className="flex flex-wrap items-center gap-2">
          {!isRoot && (
            <button type="button" className="btn-line gap-2" disabled={!p.online} onClick={() => p.onEditFolder(p.folder)}>
              <IconPencil width={16} height={16} />
              Editar disciplina
            </button>
          )}
          {root && <AddDiscipline disabled={!p.online} onSubmit={(name) => p.onAddFolder(root.id, name)} />}
        </div>
      }
    >
      <div className="scroll-thin -mx-5 flex gap-2 overflow-x-auto px-5 pb-5 md:mx-0 md:flex-wrap md:px-0" role="tablist" aria-label="Disciplinas">
        {root && (
          <button type="button" role="tab" aria-selected={isRoot} className={`btn-line flex-none ${isRoot ? 'tint font-bold' : ''}`} style={isRoot ? { borderColor: root.color } : undefined} onClick={() => p.onOpenFolder(root)}>
            Todas
          </button>
        )}
        {specialties.map((f) => {
          const on = f.id === p.folder.id;
          return (
            <button key={f.id} type="button" role="tab" aria-selected={on} className={`btn-line flex-none gap-2 ${on ? 'tint font-bold' : ''}`} style={on ? { borderColor: f.color } : undefined} onClick={() => p.onOpenFolder(f)}>
              {f.name}
              <span className="text-[13px] opacity-70">{f.count}</span>
            </button>
          );
        })}
      </div>

      <Turno note={upcoming} now={p.now} onOpenKey={p.onOpenKey} onPatch={p.onPatch} online={p.online} />

      <div className="grid items-start gap-5 lg:grid-cols-3">
        <section className="flex min-w-0 flex-col gap-3 rounded-[var(--r)] border border-line p-5 md:p-6">
          <div className="flex flex-col gap-1">
            <h2 className="text-[17px] leading-tight font-bold tracking-tight">Notas</h2>
            <span className="text-[13px] text-muted">{notes.length}</span>
          </div>
          <div className="flex flex-col">
            {notes.length === 0 && <p className="text-[14px] text-faint">{p.loading ? 'Cargando…' : 'Todavía no hay notas.'}</p>}
            {notes.map((n) => (
              <SwipeRow key={n.clientId} className={rowBorder} onEdit={() => p.onEdit(n)} onDelete={() => p.onDelete(n)}>
                <div className="flex flex-col gap-0.5 py-3">
                  <div className="text-[16px] leading-snug break-words">
                    <Rich text={n.body} />
                  </div>
                  <span className="text-[13px] text-muted">{[shortWhen(new Date(n.createdAt), p.now), n.source === 'telegram' ? 'Telegram' : null].filter(Boolean).join(' · ')}</span>
                </div>
              </SwipeRow>
            ))}
          </div>
          <AddLine label="Agregar nota" placeholder="Nueva nota" onSubmit={(b) => p.onAdd(p.folder.id, b)} />
        </section>

        <section className="flex min-w-0 flex-col gap-3 rounded-[var(--r)] border border-line p-5 md:p-6">
          <div className="flex flex-col gap-1">
            <h2 className="text-[17px] leading-tight font-bold tracking-tight">Para llevar</h2>
            <span className="text-[13px] text-muted">{tasks.length === 0 ? 'Nada pendiente' : `${ready} de ${tasks.length} ${tasks.length === 1 ? 'listo' : 'listos'}`}</span>
          </div>
          <ul className="flex flex-col">
            {tasks.map((n) => (
              <li key={n.clientId} className={rowBorder}>
                <SwipeRow onEdit={() => p.onEdit(n)} onDelete={() => p.onDelete(n)}>
                  <button type="button" role="checkbox" aria-checked={n.done} aria-label={stripMarks(firstLine(n.body))} className="gi" disabled={!p.online} onClick={() => p.onPatch(n, { done: !n.done })}>
                    <span className="cb">{n.done && <IconCheck width={14} height={14} strokeWidth={3} />}</span>
                    <span className={`min-w-0 flex-1 text-[16px] leading-snug break-words ${n.done ? 'text-faint line-through' : ''}`}>
                      <Inline text={firstLine(n.body)} />
                    </span>
                  </button>
                </SwipeRow>
              </li>
            ))}
          </ul>
          <AddLine label="Agregar" placeholder="Algo para llevar" onSubmit={(b) => p.onAdd(p.folder.id, `#tarea ${b}`)} />
        </section>

        <section className="flex min-w-0 flex-col gap-3 rounded-[var(--r)] border border-line p-5 md:p-6">
          <div className="flex flex-col gap-1">
            <h2 className="text-[17px] leading-tight font-bold tracking-tight">Preguntas</h2>
            <span className="text-[13px] text-muted">{questions.length}</span>
          </div>
          {questions.length === 0 ? (
            <p className="text-[15px] leading-snug text-muted">Todavía no anotaste preguntas para esta consulta.</p>
          ) : (
            <div className="flex flex-col">
              {questions.map((n) => (
                <SwipeRow key={n.clientId} className={rowBorder} onEdit={() => p.onEdit(n)} onDelete={() => p.onDelete(n)}>
                  <div className="block py-3 text-[16px] leading-snug break-words">
                    <Rich text={n.body} />
                  </div>
                </SwipeRow>
              ))}
            </div>
          )}
          <AddLine label="Agregar pregunta" placeholder="¿Qué querés preguntar?" onSubmit={(b) => p.onAdd(p.folder.id, /\?\s*$/.test(stripMarks(b)) ? b : `${b}?`)} />
        </section>
      </div>
      <MoreButton p={p} />
      <p className="pt-5 text-[13px] text-muted">Mandá “#medico” al bot y la nota cae en la disciplina que nombres.</p>
    </Shell>
  );
}

interface Song {
  note: NoteDto;
  fields: SongFields;
  title: string;
  caption: string;
}

function songOf(note: NoteDto, index: number): Song {
  const fields = songOfNote(note);
  const lyric = stripMarks(firstLine(fields.lyrics)).trim();
  const chords = chordRows(fields.chords).flat();
  const title = songTitle(fields, index);
  const parts = [chords.length > 0 ? chords.slice(0, 5).join(' ') : lyric ? 'solo letra' : '', note.hasAudio ? 'con audio' : ''].filter(Boolean);
  return { note, fields, title, caption: parts.join(' · ') || 'canción' };
}

const heading = 'text-[17px] leading-tight font-bold tracking-tight';

const BARRAS_KEY = 'mn_barras';

function useRoom(): [RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  useEffect(() => {
    const scroller = ref.current?.closest<HTMLElement>('.sec');
    if (!scroller) return;
    const measure = () => setRoom(scroller.clientHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, []);
  return [ref, room];
}

const CHORD_COLUMNS = 'grid-cols-[minmax(0,1fr)_6rem] @md/song:grid-cols-[minmax(0,1fr)_9.5rem] @xl/song:grid-cols-[minmax(0,1fr)_13rem] @2xl/song:grid-cols-[minmax(0,1fr)_16rem]';

function SongDetail({ song, onEdit }: { song: Song; onEdit: () => void }) {
  const { note, fields } = song;
  const player = useSongPlayer(`/api/audio/${note.id}?v=${encodeURIComponent(note.updatedAt)}`, note.audioSeconds);
  const [root, room] = useRoom();
  const rows = chordRows(fields.chords);
  const hasChords = rows.length > 0;
  const text = `${fields.title}\n${fields.chords}\n${fields.lyrics}`;
  const capo = text.match(/\bcapo\s*(?:en\s*)?(\d{1,2})/i)?.[1];
  const bpm = text.match(/\b(\d{2,3})\s*bpm\b/i)?.[1];
  const tags = [rows[0]?.[0] ? `Tono ${rows[0][0]}` : null, capo ? `Capo ${capo}` : null, bpm ? `${bpm} bpm` : null].filter((t): t is string => t !== null);

  return (
    <div ref={root} className="@container/song flex min-w-0 flex-col gap-5" style={room > 0 ? { ['--room' as string]: `${room}px` } : undefined}>
      <section className="flex flex-col gap-4 rounded-[var(--r)] border border-line p-5 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-[13px] text-muted">Nombre</span>
            <h2 className={`min-w-0 text-[24px] leading-tight font-bold tracking-[-0.03em] break-words md:text-[28px] ${fields.title ? '' : 'text-faint'}`}>{fields.title || 'Sin nombre'}</h2>
            {tags.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {tags.map((t) => (
                  <span key={t} className="tint ink rounded-[var(--rc)] px-3 py-1.5 text-[13px] font-medium">
                    {t}
                  </span>
                ))}
              </div>
            )}
          </div>
          <div className="flex flex-none items-center gap-2">
            {note.hasAudio && <PlayButton player={player} seconds={note.audioSeconds} />}
            <button type="button" className="btn-line gap-2" onClick={onEdit}>
              <IconPencil width={16} height={16} />
              Editar
            </button>
          </div>
        </div>
        {note.hasAudio && (
          <>
            <audio {...player.audioProps} />
            {(player.started || player.failed) && <PlayBar player={player} />}
          </>
        )}
      </section>

      <div className={`grid gap-2.5 @md/song:gap-4 @2xl/song:gap-5 ${hasChords ? CHORD_COLUMNS : ''}`}>
        <section className="flex min-w-0 flex-col gap-3 self-start rounded-[var(--r)] border border-line p-3 @md/song:p-5 @2xl/song:p-6">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className={heading}>Letra</h2>
            {!hasChords && <span className="text-[13px] text-faint">Sin acordes</span>}
          </div>
          {fields.lyrics ? (
            <div className="m-0 text-[16px] leading-relaxed break-words @md/song:text-[17px]">
              <Rich text={fields.lyrics} />
            </div>
          ) : (
            <p className="m-0 text-[14px] text-faint">Sin letra.</p>
          )}
        </section>

        {hasChords && (
          <div className="min-w-0">
            <section
              aria-label="Acordes"
              className="scroll-thin sticky top-3 flex max-h-[calc(var(--room,100dvh)-6rem)] flex-col gap-2 overflow-y-auto rounded-[var(--r)] border border-line p-2 @md/song:gap-2.5 @md/song:p-3 @xl/song:p-4 @2xl/song:top-6 @2xl/song:gap-3 @2xl/song:p-5"
            >
              <h2 className="text-[14px] leading-tight font-bold tracking-tight @2xl/song:text-[17px]">Acordes</h2>
              <div className="flex flex-col gap-3 @md/song:gap-2.5 @2xl/song:gap-2">
                {rows.map((row, r) => (
                  <div key={r} className="flex flex-wrap gap-1 @md/song:gap-1.5">
                    {row.map((c, i) => (
                      <span key={i} className="tint ink flex min-w-8 items-center justify-center rounded-[var(--rc)] px-1 py-1.5 text-[15px] font-bold @md/song:min-w-9 @md/song:px-1.5 @2xl/song:min-w-10 @2xl/song:px-2 @2xl/song:py-2 @2xl/song:text-[17px]">
                        {c}
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

export function MusicaView(p: FolderViewProps) {
  const songs = useMemo(() => p.notes.map(songOf), [p.notes]);
  const barras = useMemo(() => p.folders.find((f) => f.key === 'musica.barras') ?? null, [p.folders]);
  const [panel, setPanel] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const active = songs.find((s) => s.note.id === selected) ?? songs[0] ?? null;
  const topId = songs[0]?.note.id ?? null;
  const previousTop = useRef(topId);

  useEffect(() => {
    try {
      if (window.matchMedia('(min-width: 1024px)').matches && localStorage.getItem(BARRAS_KEY) === '1') setPanel(true);
    } catch {}
  }, []);

  const showPanel = (next: boolean) => {
    setPanel(next);
    try {
      localStorage.setItem(BARRAS_KEY, next ? '1' : '0');
    } catch {}
  };

  useEffect(() => {
    if (previousTop.current !== topId) {
      if (topId !== null && previousTop.current !== null) setSelected(topId);
      previousTop.current = topId;
    }
  }, [topId]);

  const recorded = songs.filter((s) => s.note.hasAudio).length;

  const chooseAudio = () => {
    if (window.matchMedia('(pointer: coarse)').matches) p.onImportAudio([]);
    else picker.current?.click();
  };

  return (
    <Shell
      {...p}
      icon={<IconMusic width={28} height={28} />}
      caption="Canciones"
      title={p.folder.name}
      subtitle={`${songs.length} ${songs.length === 1 ? 'canción' : 'canciones'} · ${recorded} con audio · las notas de voz del bot caen acá`}
      action={
        <div className="flex flex-wrap items-center gap-2">
          {barras && (
            <button type="button" className={`btn-line gap-2 ${panel ? 'tint font-bold' : ''}`} style={panel ? { borderColor: 'var(--a)' } : undefined} aria-expanded={panel} aria-controls="barras-panel" onClick={() => showPanel(!panel)}>
              <IconLines width={16} height={16} />
              Barras sueltas
              <span className="text-[13px] opacity-70">{barras.count}</span>
            </button>
          )}
          <input
            ref={picker}
            type="file"
            hidden
            multiple
            accept={AUDIO_ACCEPT}
            aria-label="Archivos de audio"
            onChange={(e) => {
              const list = Array.from(e.target.files ?? []);
              e.target.value = '';
              if (list.length > 0) p.onImportAudio(list);
            }}
          />
          <button type="button" className="btn-line gap-2" onClick={chooseAudio}>
            <IconUpload width={16} height={16} />
            Subir audios
          </button>
          <button type="button" className="btn-dark gap-2" onClick={p.onNewSong}>
            <IconPlus width={18} height={18} />
            Nueva canción
          </button>
        </div>
      }
    >
      <div className="@container">
        <div className={`grid items-start gap-5 ${panel && barras ? '@4xl:grid-cols-[minmax(0,1fr)_320px]' : ''}`}>
          <div className={`grid min-w-0 items-start gap-5 lg:grid-cols-[280px_minmax(0,1fr)] ${panel && barras ? '@4xl:grid-cols-[240px_minmax(0,1fr)]' : ''}`}>
            <nav aria-label="Canciones" className="flex max-h-72 flex-col gap-0.5 overflow-y-auto rounded-[var(--r)] border border-line p-3 lg:max-h-[70vh]">
              {songs.length === 0 && <Empty loading={p.loading} text="Todavía no hay canciones." />}
              {songs.map((s) => {
                const on = s.note.id === active?.note.id;
                return (
                  <SwipeRow key={s.note.clientId} onEdit={() => p.onEdit(s.note)} onDelete={() => p.onDelete(s.note)}>
                    <button type="button" aria-current={on} onClick={() => setSelected(s.note.id)} className={`flex w-full flex-col gap-0.5 rounded-[var(--rc)] px-3.5 py-3 text-left ${on ? 'tint' : 'hover:bg-surface'}`}>
                      <span className={`truncate text-[16px] ${on ? 'font-bold' : 'font-medium'}`}>{s.title}</span>
                      <span className="truncate text-[13px] text-muted">{s.caption}</span>
                    </button>
                  </SwipeRow>
                );
              })}
              <MoreButton p={p} />
            </nav>

            {active ? <SongDetail key={active.note.id} song={active} onEdit={() => p.onEdit(active.note)} /> : <Empty loading={p.loading} text="Elegí o creá una canción." />}
          </div>
          {panel && barras && (
            <div className="sticky bottom-3 z-10 @4xl:top-6 @4xl:bottom-auto">
              <BarrasPanel folder={barras} online={p.online} now={p.now} queued={p.queued[barras.id] ?? []} onAdd={p.onAdd} onToast={p.onToast} onChanged={p.onChanged} onClose={() => showPanel(false)} />
            </div>
          )}
        </div>
      </div>
    </Shell>
  );
}
