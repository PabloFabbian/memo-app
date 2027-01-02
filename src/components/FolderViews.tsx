'use client';

import { ChordHint } from './ChordHint';
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from 'react';
import { albumCover, albumOfSong, albumTag, type AlbumDto } from '@/lib/albums';
import * as api from '@/lib/client/api';
import { clearField } from '@/lib/client/ime';
import { inkOn } from '@/lib/color';
import type { EventEdit } from '@/lib/events';
import { eventTitle } from '@/lib/eventTitle';
import { stripMarks } from '@/lib/format';
import { noteAnchor } from '@/lib/links';
import { AUDIO_ACCEPT } from '@/lib/audioFile';
import { audioCount, audioLabel, audioUrl } from '@/lib/audios';
import { chordCells, chordRows, neighbour, songCoverUrl, songOfNote, songTitle, sortSongs, swipeOf, type SongDraft, type SongFields, type SwipeDirection } from '@/lib/song';
import { normalize } from '@/lib/text';
import { CONSULTA_TITLE_MAX } from '@/lib/consultas';
import { dayKey, eventWhen, formatDuration, fromInputValue, madeOn, shortWhen, toInputValue, untilLabel } from '@/lib/time';
import type { SemanaDto } from '@/lib/semana';
import type { FolderDto, GcalDto, GcalEventDto, NoteDto } from '@/lib/types';
import { AlbumDescription, AlbumStrip, CoverZoom, useAlbumEditor, useAlbums, type AlbumTrack } from './Albums';
import { BarrasPanel } from './Barras';
import { DateTile } from './DateTile';
import { LabDialog, type LabSong } from './Lab';
import { EventDialog } from './EventDialog';
import { HistorialSection, useHistorial, type Historial } from './HistorialClinico';
import { IconBack, IconBriefcase, IconCheck, IconChevron, IconFlask, IconHandle, IconLines, IconMusic, IconPencil, IconPlus, IconSearch, IconShare, IconUpload } from './icons';
import { NoteLinks } from './LinkedNotes';
import { Inline, Rich } from './Rich';
import { PlayBar, PlayButton, takePlay, useSongPlayer } from './SongPlayer';
import { downloadSong, onDesktop, shareAudio } from '@/lib/client/shareAudio';
import { copyText } from './NoteMenu';
import { FloatActions } from './FloatActions';
import { useHoldReorder } from './useHoldReorder';
import { Rating } from './Rating';
import { SongPicker } from './SongPicker';
import { SwipeRow } from './SwipeRow';

export type FolderKind = 'links' | 'musica' | 'medico' | 'frases' | 'psicologa' | 'eventos' | 'redes' | 'proyectos' | 'gastos' | 'semana';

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
  if (folder && key === '' && folder.parentId !== null && folders.some((f) => f.id === folder.parentId && f.key === 'links')) return 'links';
  if (key === 'links') return 'links';
  if (key === 'musica') return 'musica';
  if (key === 'frases') return 'frases';
  if (key === 'psicologa') return 'psicologa';
  if (key === 'eventos') return 'eventos';
  if (key === 'medico' || key.startsWith('medico.')) return 'medico';
  if (key === 'redes' || key.startsWith('redes.')) return 'redes';
  if (key === 'proyectos') return 'proyectos';
  if (key === 'gastos') return 'gastos';
  if (key === 'semana') return 'semana';
  return null;
}

export type NotePatch = {
  song?: SongFields;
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
  semana?: SemanaDto;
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
  onEditEvent: (note: NoteDto, edit: EventEdit) => void;
  onEditGoogle: (event: GcalEventDto, edit: EventEdit) => void;
  onDelete: (note: NoteDto) => void;
  onNewSong: (draft?: SongDraft) => void;
  onImportAudio: (files: File[]) => void;
  onPreview: (note: NoteDto) => void;
  session: NoteDto | null;
  itemId: number | null;
  onOpenItem: (id: number | null) => void;
  onToast: (message: string, undo?: () => void) => void;
  onAddFolder: (parentId: number, name: string, noun?: 'cliente' | 'colección') => Promise<boolean>;
  onEditFolder: (folder: FolderDto) => void;
  onHome: () => void;
  onSearch: () => void;
  gcal: GcalDto | null;
  gcalBusy: boolean;
  onGcalSync: () => void;
  onGcalOpen: () => void;
  queued: Record<number, string[]>;
  links: ReadonlyMap<string, NoteDto[]>;
  onLinkNote: (anchor: string, label: string) => void;
  onUnlinkNote: (anchor: string, note: NoteDto) => void;
  onChanged: () => void;
}

const firstLine = (text: string) => text.split('\n')[0];
export const rowBorder = 'border-b border-line last:border-b-0';

const OWN_NAVIGATION: readonly FolderKind[] = ['medico', 'links', 'proyectos', 'redes'];

function Subfolders({ folder, folders, onOpen }: { folder: FolderDto; folders: FolderDto[]; onOpen: (folder: FolderDto) => void }) {
  const kind = folderKind(folder, folders);
  if (kind && OWN_NAVIGATION.includes(kind)) return null;
  const own = folders.filter((f) => f.parentId === folder.id && f.key === null).sort((a, b) => a.position - b.position);
  if (own.length === 0) return null;
  return (
    <nav aria-label={`Carpetas de ${folder.name}`} className="scroll-thin -mx-5 mb-5 flex gap-2 overflow-x-auto px-5 md:mx-0 md:flex-wrap md:px-0">
      {own.map((f) => (
        <button key={f.id} type="button" className="btn-line flex-none gap-2" onClick={() => onOpen(f)}>
          {f.name}
          {!f.locked && <span className="text-[13px] opacity-70">{f.count}</span>}
        </button>
      ))}
    </nav>
  );
}

export function Shell(p: {
  fade: boolean;
  folder: FolderDto;
  folders?: FolderDto[];
  icon: ReactNode;
  caption: string;
  title: string;
  subtitle: string;
  action?: ReactNode;
  actionDesktop?: boolean;
  back?: { label: string; run: () => void };
  cover?: boolean;
  detail?: ReactNode;
  areaKey?: string | number;
  onHome: () => void;
  onSearch: () => void;
  onOpenFolder?: (folder: FolderDto) => void;
  children: ReactNode;
}) {
  return (
    <div key={p.areaKey} className={`sec scroll-thin min-h-0 flex-1 overflow-y-auto ${p.fade ? 'vfade' : ''}`} style={{ ['--a' as string]: p.folder.color, ['--a-fg' as string]: inkOn(p.folder.color) }}>
      <header className="sec-top flex items-center gap-2 px-3 pt-[env(safe-area-inset-top)] md:hidden" style={{ minHeight: 56 }}>
        <button type="button" onClick={p.back ? p.back.run : p.onHome} aria-label={p.back ? `Volver a ${p.back.label}` : 'Volver al inicio'} className="grid h-10 w-10 flex-none place-items-center rounded-full hover:bg-surface">
          <IconBack />
        </button>
        <h1 className="ink min-w-0 flex-1 truncate text-[20px] font-bold tracking-tight">{p.title}</h1>
        <button type="button" onClick={p.onSearch} aria-label="Buscar" className="grid h-10 w-10 flex-none place-items-center rounded-full hover:bg-surface">
          <IconSearch />
        </button>
      </header>
      <div className="sec-head px-5 pt-5 pb-5 md:px-12 md:pt-9 md:pb-8">
        {p.back && (
          <button type="button" onClick={p.back.run} className="-ml-2 mb-4 hidden w-fit items-center gap-1.5 rounded-[var(--rc)] px-2 py-1.5 text-[14px] text-muted hover:bg-surface hover:text-fg md:inline-flex">
            <IconBack width={16} height={16} />
            {p.back.label}
          </button>
        )}
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
          <div className="flex min-w-0 items-center gap-4 md:gap-5">
            <span className={`sec-chip flex-none items-center justify-center overflow-hidden rounded-[var(--rc)] ${p.cover ? 'flex h-20 w-20 md:h-28 md:w-28' : 'hidden h-14 w-14 md:flex'}`}>{p.icon}</span>
            <div className="flex min-w-0 flex-col gap-1 md:gap-2">
              <span className="hidden text-[13px] text-muted md:block">{p.caption}</span>
              <h1 className="ink hidden text-[44px] leading-none font-bold tracking-[-0.045em] break-words md:block">{p.title}</h1>
              <span className="text-[13px] text-muted">{p.subtitle}</span>
              {p.detail}
            </div>
          </div>
          {p.actionDesktop ? <div className="hidden md:block">{p.action}</div> : p.action}
        </div>
      </div>
      <div className="px-5 pb-10 md:px-12 md:pt-8 md:pb-14">
        {p.folders && p.onOpenFolder && <Subfolders folder={p.folder} folders={p.folders} onOpen={p.onOpenFolder} />}
        {p.children}
      </div>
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
        clearField(e.currentTarget.querySelector('input'), () => setValue(''));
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
        <span className="text-[14px] text-muted">Agregá una fecha o escribí una nota con fecha y hora, por ejemplo “turno jueves 15:30”.</span>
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
          Ver en el calendario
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

interface DateHistory {
  done: boolean;
  disabled: boolean;
  onClick: () => void;
}

function DateRow({ note, now, color, place, source, history }: { note: NoteDto; now: Date; color: string; place: string | null; source: FolderViewProps; history?: DateHistory }) {
  const at = new Date(note.eventAt!);
  const title = eventTitle(note.body);
  return (
    <SwipeRow note={note} className={rowBorder} onEdit={() => source.onEdit(note)} onDelete={() => source.onDelete(note)}>
      <div className="flex items-start gap-4 py-3.5">
        <DateTile at={at} color={color} />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="text-[16px] leading-snug font-semibold break-words">{title}</span>
          <span className="text-[13px] text-muted">
            {eventWhen(at, note.eventHasTime, now)} · {untilLabel(at, now)}
            {place ? ` · ${place}` : ''}
          </span>
          <NoteLinks source={source} anchor={noteAnchor(note.id)} label={title} />
          {history &&
            (history.done ? (
              <span className="inline-flex items-center gap-1.5 text-[13px] text-muted">
                <IconCheck width={13} height={13} />
                En el historial
              </span>
            ) : (
              <button type="button" className="inline-flex min-h-9 items-center self-start text-[13px] text-muted underline underline-offset-2 disabled:opacity-40" disabled={history.disabled} onClick={history.onClick}>
                Pasar al historial
              </button>
            ))}
        </div>
      </div>
    </SwipeRow>
  );
}

function ConsultTick({ note, h, online }: { note: NoteDto; h: Historial; online: boolean }) {
  const on = h.pending.has(note.id);
  return (
    <button type="button" role="checkbox" aria-checked={on} aria-label={`Consultada: ${stripMarks(firstLine(note.body))}`} className="cb relative after:absolute after:-inset-2.5 after:content-['']" disabled={!online || on} onClick={() => void h.consult(note)}>
      {on && <IconCheck width={14} height={14} strokeWidth={3} />}
    </button>
  );
}

export function MedicoView(p: FolderViewProps) {
  const root = p.folders.find((f) => f.key === 'medico');
  const specialties = useMemo(() => p.folders.filter((f) => root && f.parentId === root.id).sort((a, b) => a.position - b.position), [p.folders, root]);
  const [dialog, setDialog] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const dates = useMemo(() => {
    const limit = p.now.getTime() - 6 * 3600 * 1000;
    const dated = p.notes.filter((n) => n.eventAt).sort((a, b) => new Date(a.eventAt!).getTime() - new Date(b.eventAt!).getTime());
    return { coming: dated.filter((n) => new Date(n.eventAt!).getTime() >= limit), past: dated.filter((n) => new Date(n.eventAt!).getTime() < limit).reverse() };
  }, [p.notes, p.now]);
  const upcoming = dates.coming[0] ?? null;
  const h = useHistorial(p.folder.id, p.notes, p.online, p.onToast);
  const referenced = useMemo(() => new Set(h.list.map((c) => c.eventRef).filter((ref) => ref !== '')), [h.list]);

  const tasks = p.notes.filter((n) => n.isTask && !isQuestion(n));
  const questions = p.notes.filter((n) => isQuestion(n) && !h.consulted.has(n.id));
  const notes = p.notes.filter((n) => !n.isTask && !isQuestion(n) && !n.eventAt && !h.consulted.has(n.id));
  const ready = tasks.filter((n) => n.done).length;
  const isRoot = root?.id === p.folder.id;
  const color = p.folder.color;
  const placeOf = (n: NoteDto) => (isRoot && n.folderId !== null && n.folderId !== root?.id ? (p.folders.find((f) => f.id === n.folderId)?.name ?? null) : null);
  const historyOf = (n: NoteDto): DateHistory | undefined => {
    if (n.folderId === null || !n.eventAt || new Date(n.eventAt).getTime() > p.now.getTime()) return undefined;
    const folderId = n.folderId;
    const at = n.eventAt;
    return {
      done: referenced.has(noteAnchor(n.id)),
      disabled: !p.online || h.busy,
      onClick: () =>
        void h
          .register({ folderId, day: dayKey(new Date(at)), title: eventTitle(n.body).slice(0, CONSULTA_TITLE_MAX), eventRef: noteAnchor(n.id) })
          .then((ok) => ok && p.onToast('Consulta agregada al historial.')),
    };
  };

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

      <section aria-label="Fechas" className="mb-5 flex min-w-0 flex-col gap-3 rounded-[var(--r)] border border-line p-5 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="flex flex-col gap-1">
            <h2 className="text-[17px] leading-tight font-bold tracking-tight">Fechas</h2>
            <span className="text-[13px] text-muted">
              {dates.coming.length} {dates.coming.length === 1 ? 'próxima' : 'próximas'} · se ven en el calendario
            </span>
          </div>
          <button type="button" className="btn-line gap-2" disabled={!p.online} onClick={() => setDialog(true)}>
            <IconPlus width={16} height={16} />
            Agregar fecha
          </button>
        </div>
        {dates.coming.length === 0 ? (
          <p className="m-0 text-[15px] leading-snug text-muted">{p.loading ? 'Cargando…' : 'No hay fechas próximas. Agregá un turno, un estudio o un control.'}</p>
        ) : (
          <div className="flex flex-col">
            {dates.coming.map((n) => (
              <DateRow key={n.clientId} note={n} now={p.now} color={color} place={placeOf(n)} source={p} history={historyOf(n)} />
            ))}
          </div>
        )}
        {dates.past.length > 0 && (
          <>
            <button type="button" className="btn-line self-start" aria-expanded={showPast} onClick={() => setShowPast((v) => !v)}>
              {showPast ? 'Ocultar fechas pasadas' : `Ver fechas pasadas (${dates.past.length})`}
            </button>
            {showPast && (
              <div className="flex flex-col opacity-80">
                {dates.past.map((n) => (
                  <DateRow key={n.clientId} note={n} now={p.now} color={color} place={placeOf(n)} source={p} history={historyOf(n)} />
                ))}
              </div>
            )}
          </>
        )}
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-3">
        <section className="flex min-w-0 flex-col gap-3 rounded-[var(--r)] border border-line p-5 md:p-6">
          <div className="flex flex-col gap-1">
            <h2 className="text-[17px] leading-tight font-bold tracking-tight">Notas</h2>
            <span className="text-[13px] text-muted">{notes.length}</span>
          </div>
          <div className="flex flex-col">
            {notes.length === 0 && <p className="text-[14px] text-faint">{p.loading ? 'Cargando…' : 'Todavía no hay notas.'}</p>}
            {notes.map((n) => (
              <SwipeRow key={n.clientId} note={n} className={rowBorder} onEdit={() => p.onEdit(n)} onDelete={() => p.onDelete(n)}>
                <div className="flex items-start gap-3 py-3">
                  <ConsultTick note={n} h={h} online={p.online} />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="text-[16px] leading-snug break-words">
                      <Rich text={n.body} />
                    </div>
                    <span className="text-[13px] text-muted">{shortWhen(new Date(n.createdAt), p.now)}</span>
                  </div>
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
                <SwipeRow note={n} onEdit={() => p.onEdit(n)} onDelete={() => p.onDelete(n)}>
                  <button type="button" role="checkbox" aria-checked={n.done} aria-label={stripMarks(firstLine(n.body))} className="gi" disabled={!p.online} onClick={() => p.onPatch(n, { done: !n.done })}>
                    <span className="cb">{n.done && <IconCheck width={14} height={14} strokeWidth={3} />}</span>
                    <span className={`min-w-0 flex-1 text-[16px] leading-snug break-words transition-colors duration-200 ${n.done ? 'text-faint line-through' : ''}`}>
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
                <SwipeRow key={n.clientId} note={n} className={rowBorder} onEdit={() => p.onEdit(n)} onDelete={() => p.onDelete(n)}>
                  <div className="flex items-start gap-3 py-3">
                    <ConsultTick note={n} h={h} online={p.online} />
                    <div className="min-w-0 flex-1 text-[16px] leading-snug break-words">
                      <Rich text={n.body} />
                    </div>
                  </div>
                </SwipeRow>
              ))}
            </div>
          )}
          <AddLine label="Agregar pregunta" placeholder="¿Qué querés preguntar?" onSubmit={(b) => p.onAdd(p.folder.id, /\?\s*$/.test(stripMarks(b)) ? b : `${b}?`)} />
        </section>
      </div>
      <MoreButton p={p} />
      <HistorialSection h={h} folder={p.folder} folders={p.folders} root={root ?? null} notes={p.notes} now={p.now} online={p.online} loading={p.loading} onEdit={p.onEdit} onOpenKey={p.onOpenKey} />
      <p className="pt-5 text-[13px] text-muted">Escribí una nota con “#medico” y el nombre de la disciplina y cae en esa carpeta.</p>
      {dialog && (
        <EventDialog
          heading="Nueva fecha"
          placeholder="Ej: Control con el cardiólogo"
          submit="Agregar fecha"
          choices={isRoot ? specialties.map((f) => ({ id: f.id, name: f.name })) : undefined}
          onClose={() => setDialog(false)}
          onSave={(body, folderId) => {
            p.onAdd(folderId ?? p.folder.id, body);
            setDialog(false);
          }}
        />
      )}
    </Shell>
  );
}

interface Song {
  note: NoteDto;
  fields: SongFields;
  title: string;
  caption: string;
  rating: number;
  fret: number;
  position: number;
}

function songOf(note: NoteDto, index: number): Song {
  const fields = songOfNote(note);
  const lyric = stripMarks(firstLine(fields.lyrics)).trim();
  const chords = chordRows(fields.chords).flat();
  const title = songTitle(fields, index);
  const parts = [chords.length > 0 ? chords.slice(0, 5).join(' ') : lyric ? 'solo letra' : '', note.audios.length > 1 ? audioCount(note.audios.length) : note.hasAudio ? 'con audio' : ''].filter(Boolean);
  return { note, fields, title, caption: parts.join(' · ') || 'canción', rating: fields.rating ?? 0, fret: fields.fret ?? 0, position: index };
}

const SNIPPET_MAX = 64;

function lyricHit(song: Song, needle: string): string | null {
  if (normalize(song.title).includes(needle)) return null;
  const line = song.fields.lyrics.split('\n').find((l) => normalize(l).includes(needle));
  if (!line) return null;
  const text = stripMarks(line).trim();
  return text.length > SNIPPET_MAX ? `${text.slice(0, SNIPPET_MAX - 1)}…` : text;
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

const SWIPE_SKIP = 'input, textarea, select, audio, [data-noswipe]';
const SWIPE_VERTICAL = 24;

function useSwipe(onSwipe: (direction: SwipeDirection) => void) {
  const start = useRef<{ x: number; y: number; at: number; id: number } | null>(null);
  return {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      const blocked = e.pointerType !== 'touch' || !e.isPrimary || (e.target instanceof Element && e.target.closest(SWIPE_SKIP) !== null);
      start.current = blocked ? null : { x: e.clientX, y: e.clientY, at: e.timeStamp, id: e.pointerId };
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      const from = start.current;
      if (!from || e.pointerId !== from.id) return;
      const dy = Math.abs(e.clientY - from.y);
      if (dy > SWIPE_VERTICAL && dy > Math.abs(e.clientX - from.x)) start.current = null;
    },
    onPointerUp: (e: ReactPointerEvent<HTMLElement>) => {
      const from = start.current;
      start.current = null;
      if (!from || e.pointerId !== from.id) return;
      const direction = swipeOf(e.clientX - from.x, e.clientY - from.y, e.timeStamp - from.at);
      if (direction) onSwipe(direction);
    },
    onPointerCancel: () => {
      start.current = null;
    },
  };
}

const CHORD_COLUMNS = 'grid-cols-[minmax(0,1fr)_6rem] @md/song:grid-cols-[minmax(0,1fr)_9.5rem] @xl/song:grid-cols-[minmax(0,1fr)_13rem] @2xl/song:grid-cols-[minmax(0,1fr)_16rem]';

function SongDetail({
  song,
  online,
  enter,
  albums,
  hideAlbum,
  onEdit,
  onRate,
  onToast,
}: {
  song: Song;
  online: boolean;
  enter: SwipeDirection | null;
  albums: AlbumDto[];
  hideAlbum: boolean;
  onEdit: () => void;
  onRate: (rating: number) => void;
  onToast: (message: string) => void;
}) {
  const { note, fields } = song;
  const { audios } = note;
  const [picked, setPicked] = useState<number | null>(null);
  const active = audios.find((a) => a.id === picked) ?? audios[0] ?? null;
  const player = useSongPlayer(active ? audioUrl(note.id, active.id, note.updatedAt) : '', active?.seconds ?? null);
  const autoplay = useRef(false);
  const [root, room] = useRoom();
  const [sharing, setSharing] = useState(false);

  const share = async () => {
    if (!active || sharing) return;
    setSharing(true);
    const label = audios.length > 1 ? `${fields.title || 'Canción'} - ${audioLabel(active, audios.indexOf(active))}` : fields.title || 'Canción';
    const lyrics = fields.lyrics.replace(/\r\n?/g, '\n').replace(/^\n+|\s+$/g, '');
    const copying = lyrics === '' ? Promise.resolve(false) : copyText(fields.title ? `${fields.title}\n\n${lyrics}` : lyrics);
    try {
      if (onDesktop()) {
        const take = audios.length > 1 && active !== audios[0] ? audioLabel(active, audios.indexOf(active)) : undefined;
        await downloadSong(audioUrl(note.id, active.id, note.updatedAt), fields.title, take);
        const copied = await copying;
        onToast(copied ? 'Se descargó el audio y se copió la letra.' : 'Se descargó el audio.');
        return;
      }
      const result = await shareAudio(audioUrl(note.id, active.id, note.updatedAt), label);
      const copied = await copying;
      if (result === 'saved') onToast(copied ? 'Se descargó el audio y se copió la letra.' : 'Se descargó el audio.');
      else if (result === 'retry') onToast(copied ? 'Letra copiada. Tocá Compartir de nuevo para enviar el audio.' : 'Tocá Compartir de nuevo para enviarlo.');
      else if (result === 'shared' && copied) onToast('Letra copiada al portapapeles.');
    } catch {
      onToast('No se pudo cargar el audio para compartirlo.');
    } finally {
      setSharing(false);
    }
  };

  useEffect(() => {
    if (!autoplay.current) return;
    autoplay.current = false;
    player.toggle();
  }, [active?.id]);

  useEffect(() => {
    if (active && takePlay(note.id) && !player.playing) player.toggle();
  }, [note.updatedAt, active?.id]);

  const choose = (id: number) => {
    if (id === active?.id) return player.toggle();
    autoplay.current = true;
    setPicked(id);
  };
  const rows = chordCells(fields.chords);
  const hasChords = rows.length > 0;
  const tonic = chordRows(fields.chords)[0]?.[0];
  const text = `${fields.title}\n${fields.chords}\n${fields.lyrics}`;
  const capo = text.match(/\bcapo\s*(?:en\s*)?(\d{1,2})/i)?.[1];
  const bpm = text.match(/\b(\d{2,3})\s*bpm\b/i)?.[1];
  const position = fields.fret ? `Traste ${fields.fret}` : capo ? `Capo ${capo}` : null;
  const cover = fields.cover ? songCoverUrl(note.id, fields.cover) : null;
  const [zoom, setZoom] = useState<DOMRect | null | false>(false);
  const aboutBesideCover = Boolean(cover && hasChords && fields.about);
  const hasAbout = Boolean(cover || fields.about || fields.studio);
  const tags = [tonic ? `Tono ${tonic}` : null, hasChords ? null : position, bpm ? `${bpm} bpm` : null].filter((t): t is string => t !== null);

  return (
    <div ref={root} data-enter={enter ?? undefined} className="@container/song flex min-w-0 flex-col gap-5" style={room > 0 ? { ['--room' as string]: `${room}px` } : undefined}>
      <section className="flex flex-col gap-4 rounded-[var(--r)] border border-line p-5 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-[13px] text-muted">Nombre</span>
            <h2 className={`min-w-0 text-[24px] leading-tight font-bold tracking-[-0.03em] break-words md:text-[28px] ${fields.title ? '' : 'text-faint'}`}>{fields.title || 'Sin nombre'}</h2>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1">
              <Rating
                value={song.rating}
                onChange={onRate}
                disabled={!online || audios.length === 0}
                hint={online ? 'Para calificarla, la canción necesita al menos una grabación.' : undefined}
              />
              {!hideAlbum && albumOfSong(albums, note.id) && (
                <span className="text-[13px] text-muted">
                  Álbum <strong className="font-semibold text-fg">{albumOfSong(albums, note.id)?.name}</strong>
                </span>
              )}
              {tags.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {tags.map((t) => (
                    <span key={t} className="tint ink rounded-[var(--rc)] px-3 py-1.5 text-[13px] font-medium">
                      {t}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="flex flex-none items-center gap-2">
            {active && <PlayButton player={player} seconds={active.seconds} label={audios.length > 1 ? audioLabel(active, audios.indexOf(active)) : undefined} />}
            {active && (
              <button type="button" className="btn-line gap-2" disabled={!online || sharing} onClick={() => void share()}>
                <IconShare width={16} height={16} />
                {sharing ? 'Preparando…' : 'Compartir'}
              </button>
            )}
            <button type="button" className="btn-line gap-2" onClick={onEdit}>
              <IconPencil width={16} height={16} />
              Editar
            </button>
          </div>
        </div>
        {active && (
          <>
            {audios.length > 1 && (
              <div role="group" aria-label="Audios de la canción" className="flex flex-wrap gap-2">
                {audios.map((a, i) => {
                  const on = a.id === active.id;
                  return (
                    <button key={a.id} type="button" aria-pressed={on} onClick={() => choose(a.id)} className={`btn-line min-h-10 max-w-full gap-2 ${on ? 'tint font-bold' : ''}`} style={on ? { borderColor: 'var(--a)' } : undefined}>
                      <span className="truncate">{audioLabel(a, i)}</span>
                      {a.seconds !== null && <span className="text-[12px] font-normal opacity-70 tabular-nums">{formatDuration(a.seconds)}</span>}
                    </button>
                  );
                })}
              </div>
            )}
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
            <div className="scroll-thin sticky top-3 flex max-h-[calc(var(--room,100dvh)-6rem)] flex-col gap-2.5 overflow-y-auto pointer-coarse:touch-pan-y pointer-coarse:touch-pinch-zoom @2xl/song:top-6 @2xl/song:gap-3">
            <section
              aria-label="Acordes"
              className="flex flex-col gap-2 rounded-[var(--r)] border border-line p-2 @md/song:gap-2.5 @md/song:p-3 @xl/song:p-4 @2xl/song:gap-3 @2xl/song:p-5"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <h2 className="text-[14px] leading-tight font-bold tracking-tight @2xl/song:text-[17px]">Acordes</h2>
                {position && <span className="ink text-[13px] font-semibold @2xl/song:text-[14px]">{position}</span>}
              </div>
              <div className="flex flex-col gap-3 @md/song:gap-2.5 @2xl/song:gap-2">
                {rows.map((row, r) => (
                  <div key={r} className="flex flex-wrap items-center gap-1 @md/song:gap-1.5">
                    {row.map((c, i) =>
                      c.kind === 'chord' ? (
                        <ChordHint key={i} chord={c.text} className="tint ink flex min-w-8 items-center justify-center rounded-[var(--rc)] px-1 py-1.5 text-[15px] font-bold @md/song:min-w-9 @md/song:px-1.5 @2xl/song:min-w-10 @2xl/song:px-2 @2xl/song:py-2 @2xl/song:text-[17px]" />
                      ) : (
                        <span key={i} className="rep ink">
                          <span aria-hidden="true">×{c.times}</span>
                          <span className="sr-only">se repite {c.times} veces</span>
                        </span>
                      ),
                    )}
                  </div>
                ))}
              </div>
            </section>
            <time dateTime={note.createdAt} className="px-1 text-[12px] text-faint">
                Creada el {madeOn(new Date(note.createdAt), new Date())}
              </time>
            {cover && (
              <figure className="m-0 hidden flex-col gap-3 rounded-[var(--r)] border border-line p-2 @xl/song:flex @xl/song:p-3 @2xl/song:p-4">
                <button type="button" className="block w-full cursor-zoom-in rounded-[var(--r)]" aria-label="Ver la foto en grande" onClick={(e) => setZoom(e.currentTarget.getBoundingClientRect())}>
                  <img src={cover} alt={`Portada de ${fields.title || 'la canción'}`} className="block h-auto w-full rounded-[var(--r)]" />
                </button>
                {fields.about && (
                  <div className="m-0 text-[14px] leading-relaxed break-words @2xl/song:text-[15px]">
                    <Rich text={fields.about} />
                  </div>
                )}
              </figure>
            )}
            </div>
          </div>
        )}
      </div>

      {!hasChords && (
        <time dateTime={note.createdAt} className="-mt-3 px-1 text-[12px] text-faint">
                Creada el {madeOn(new Date(note.createdAt), new Date())}
              </time>
      )}

      {hasAbout && (
        <section aria-label="Sobre la canción" className={`flex flex-col gap-4 ${cover && hasChords && !fields.studio ? '@xl/song:hidden ' : ''} rounded-[var(--r)] border border-line p-4 @md/song:gap-5 @md/song:p-5 md:p-6`}>
          {cover && (
            <button type="button" className={`self-start cursor-zoom-in rounded-[var(--r)] ${hasChords ? '@xl/song:hidden' : ''}`} aria-label="Ver la foto en grande" onClick={(e) => setZoom(e.currentTarget.getBoundingClientRect())}>
              <img src={cover} alt={`Portada de ${fields.title || 'la canción'}`} className="block h-auto max-h-[32rem] w-auto max-w-full rounded-[var(--r)] border border-line" />
            </button>
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            {fields.about && (
              <div className={`m-0 text-[16px] leading-relaxed break-words @md/song:text-[17px] ${aboutBesideCover ? '@xl/song:hidden' : ''}`}>
                <Rich text={fields.about} />
              </div>
            )}
            {fields.studio && (
              <a href={fields.studio} target="_blank" rel="noopener noreferrer" className="btn-line gap-2 self-start">
                <IconMusic width={16} height={16} />
                Abrir en Studio
              </a>
            )}
          </div>
        </section>
      )}
      {zoom !== false && cover && <CoverZoom src={cover} from={zoom} label={`Portada de ${fields.title || 'la canción'}`} onClose={() => setZoom(false)} />}
    </div>
  );
}

export function MusicaView(p: FolderViewProps) {
  const [manual, setManual] = useState<number[]>([]);
  const rankOf = useMemo(
    () => new Map(manual.map((id, i) => [id, i] as const)),
    [manual],
  );
  const songs = useMemo(
    () => p.notes.map((n, i) => ({ ...songOf(n, i), rank: rankOf.get(n.id) })),
    [p.notes, rankOf],
  );
  const [query, setQuery] = useState('');
  const { albums, settled, setAlbums } = useAlbums(p.notes.length, p.online);
  const albumId = p.itemId;
  const inArea = albumId !== null;
  const resolving = !inArea && albums === null && !settled;
  const [albumDialog, setAlbumDialog] = useState(false);
  const chosen = albums?.find((a) => a.id === albumId) ?? null;
  const albumSongs = useMemo(() => songs.map((s) => ({ id: s.note.id, title: s.title })), [songs]);
  const editor = useAlbumEditor({ albums, songs: albumSongs, complete: !p.hasMore, online: p.online, onChange: setAlbums, onEditing: setAlbumDialog, onToast: p.onToast });
  const tracks = useMemo(
    () =>
      new Map<number, AlbumTrack>(
        songs.map((s) => {
          const first = s.note.audios[0];
          return [s.note.id, { title: s.title, src: first ? audioUrl(s.note.id, first.id, s.note.updatedAt) : null }] as const;
        }),
      ),
    [songs],
  );
  const stripAlbums = useMemo(() => {
    if (albums === null) return null;
    const order = new Map(sortSongs(songs, 'manual').map((s, i) => [s.note.id, i] as const));
    return albums.map((a) => ({ ...a, songIds: [...a.songIds].sort((x, y) => (order.get(x) ?? 1e9) - (order.get(y) ?? 1e9)) }));
  }, [albums, songs]);
  const albumNames = useMemo(() => new Map((albums ?? []).flatMap((a) => a.songIds.map((id) => [id, a.name] as const))), [albums]);
  const needle = normalize(query.trim());
  const pool = useMemo(
    () => (inArea ? (chosen ? songs.filter((s) => chosen.songIds.includes(s.note.id)) : []) : resolving ? [] : albums === null ? songs : songs.filter((s) => !albumNames.has(s.note.id))),
    [songs, inArea, chosen, albums, albumNames, resolving],
  );
  const visible = useMemo(() => sortSongs(needle ? pool.filter((s) => normalize(`${s.title}\n${s.fields.lyrics}`).includes(needle)) : pool, 'manual'), [pool, needle]);
  const barras = useMemo(() => p.folders.find((f) => f.key === 'musica.barras') ?? null, [p.folders]);
  const [gridRoom, gridRoomPx] = useRoom();
  const [panel, setPanel] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [lab, setLab] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLElement>(null);
  const detail = useRef<HTMLDivElement>(null);
  const asked = useRef(-1);
  const [enter, setEnter] = useState<SwipeDirection | null>(null);
  const [listening, setListening] = useState<number | null>(null);
  const followed = listening !== null && selected === listening ? (songs.find((s) => s.note.id === listening) ?? null) : null;
  const active = followed ?? pool.find((s) => s.note.id === selected) ?? (inArea ? sortSongs(pool, 'manual')[0] : pool[0]) ?? null;
  const labSongs: LabSong[] = useMemo(() => songs.map((s) => ({ id: s.note.id, title: s.title, chords: s.fields.chords, lyrics: s.fields.lyrics, hasAudio: s.note.audios.length > 0 })), [songs]);
  const openFromLab = (id: number) => {
    setLab(false);
    const album = albums?.find((a) => a.songIds.includes(id));
    if (!inArea && album) p.onOpenItem(album.id);
    setSelected(id);
  };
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
    if (!p.online) return;
    api
      .getSongOrder()
      .then(setManual)
      .catch(() => {});
  }, [p.online]);

  const arranging = needle === '' && p.online;

  const saveOrder = async (next: number[], previous: number[]) => {
    setManual(next);
    try {
      await api.putSongOrder(next);
    } catch {
      setManual(previous);
      p.onToast('No se pudo guardar el orden. Probá de nuevo.');
    }
  };

  const move = (id: number, delta: number) => {
    const shown = visible.map((s) => s.note.id);
    const at = shown.indexOf(id);
    const to = at + delta;
    if (at < 0 || to < 0 || to >= shown.length) return;
    const moved = [...shown];
    [moved[at], moved[to]] = [moved[to], moved[at]];
    commitOrder(shown, moved, id);
  };

  const commitOrder = (shown: number[], moved: number[], id: number) => {
    const everyone = [...songs]
      .sort(
        (a, b) =>
          (a.rank ?? Infinity) - (b.rank ?? Infinity) ||
          a.position - b.position,
      )
      .map((s) => s.note.id);
    const slots = new Set(shown);
    let k = 0;
    const next = everyone.map((x) => (slots.has(x) ? moved[k++] : x));
    const previous = manual;
    void saveOrder(next, previous);
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLElement>(`[data-song="${id}"]`)
        ?.scrollIntoView({ block: 'nearest' }),
    );
    p.onToast(
      'Orden cambiado.',
      () => void saveOrder(previous.length > 0 ? previous : everyone, next),
    );
  };

  const place = (id: number, index: number) => {
    const shown = visible.map((s) => s.note.id);
    const rest = shown.filter((x) => x !== id);
    const moved = [...rest.slice(0, index), id, ...rest.slice(index)];
    if (moved.join(',') === shown.join(',')) return;
    commitOrder(shown, moved, id);
  };

  const { hold, over, begin, swallowed } = useHoldReorder(arranging, place, 'list', (id, key) => void assignAlbum(id, key === 'out' ? null : Number(key)));

  useEffect(() => {
    if (!p.hasMore || p.loadingMore || asked.current === p.notes.length) return;
    asked.current = p.notes.length;
    p.onMore();
  }, [p.hasMore, p.loadingMore, p.notes.length]);

  useEffect(() => {
    if (previousTop.current !== topId) {
      if (topId !== null && previousTop.current !== null) setSelected(topId);
      previousTop.current = topId;
    }
  }, [topId]);

  const reveal = (id: number) => {
    const nav = list.current;
    if (!nav || nav.offsetParent === null) return;
    const row = nav?.querySelector<HTMLElement>(`[data-song="${id}"]`);
    if (!nav || !row) return;
    const box = nav.getBoundingClientRect();
    const at = row.getBoundingClientRect();
    if (at.top < box.top) nav.scrollTop -= box.top - at.top + 8;
    else if (at.bottom > box.bottom) nav.scrollTop += at.bottom - box.bottom + 8;
  };

  useEffect(() => {
    if (!sheet) return;
    document
      .querySelector<HTMLElement>('dialog [data-song][aria-current="true"]')
      ?.scrollIntoView({ block: 'center' });
  }, [sheet]);

  const listen = (id: number) => {
    setListening(id);
    setEnter(null);
    setSelected(id);
    requestAnimationFrame(() => detail.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  };

  const go = (direction: SwipeDirection) => {
    const target = neighbour(
      visible.map((s) => ({ id: s.note.id })),
      active?.note.id ?? null,
      direction,
    );
    if (!target) return;
    setEnter(direction);
    setSelected(target.id);
    reveal(target.id);
    const pane = detail.current;
    if (pane && pane.getBoundingClientRect().top < 0) pane.scrollIntoView({ block: 'start' });
  };

  useEffect(() => {
    if (inArea && albums !== null && !chosen) p.onOpenItem(null);
  }, [inArea, albums, chosen]);

  const assignAlbum = async (noteId: number, target: number | null) => {
    try {
      setAlbums(await api.putSongAlbum(noteId, target));
      const name = target === null ? null : (albums?.find((a) => a.id === target)?.name ?? null);
      p.onToast(target === null ? 'Canción sacada del álbum.' : `Canción agregada a «${name ?? 'álbum'}».`);
    } catch {
      p.onToast('No se pudo cambiar el álbum. Probá de nuevo.');
    }
  };

  const swipe = useSwipe(go);
  const recorded = songs.filter((s) => s.note.hasAudio).length;
  const cover = chosen ? albumCover(chosen) : null;
  const barrasOn = panel && barras !== null && !inArea;

  const chooseAudio = () => {
    if (window.matchMedia('(pointer: coarse)').matches) p.onImportAudio([]);
    else picker.current?.click();
  };

  const controls = (
    <>
      <label className="relative block">
        <span className="sr-only">Buscar canciones</span>
        <IconSearch
          width={16}
          height={16}
          className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-faint"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por título o letra"
          autoComplete="off"
          className="pillinput h-10 pr-3 pl-10 text-[14px] placeholder:text-faint"
        />
      </label>
    </>
  );

  const rest = hold ? visible.filter((s) => s.note.id !== hold.id) : visible;
  const before = hold && over === null ? (rest[hold.index]?.note.id ?? null) : null;
  const last = rest[rest.length - 1]?.note.id ?? null;

  const rows = (after: () => void) => (
    <>
      {visible.map((s) => {
        const on = s.note.id === active?.note.id;
        const hit = needle ? lyricHit(s, needle) : null;
        const lifted = hold?.id === s.note.id;
        const mark = !hold ? '' : lifted ? 'opacity-40' : over !== null ? '' : before === s.note.id ? 'shadow-[0_-2px_0_0_var(--fg)]' : before === null && last === s.note.id ? 'shadow-[0_2px_0_0_var(--fg)]' : '';
        return (
          <SwipeRow
            key={s.note.clientId}
            holdMenu={!arranging}
            className={mark}
            note={s.note}
            onEdit={() => p.onEdit(s.note)}
            onDelete={() => p.onDelete(s.note)}
          >
            <div className={`flex items-stretch gap-1 rounded-[var(--rc)] ${on ? 'tint' : 'hover:bg-surface'}`}>
              <button
                type="button"
                data-song={s.note.id}
                aria-current={on}
                onPointerDown={(e) => begin(e, s.note.id, s.title, true)}
                onClick={() => {
                  if (swallowed()) return;
                  setEnter(null);
                  setSelected(s.note.id);
                  after();
                }}
                onKeyDown={(e) => {
                  if (
                    !arranging ||
                    !e.altKey ||
                    (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')
                  )
                    return;
                  e.preventDefault();
                  move(s.note.id, e.key === 'ArrowUp' ? -1 : 1);
                }}
                className={`flex min-w-0 flex-1 flex-col gap-0.5 rounded-[var(--rc)] px-3.5 py-3 text-left ${arranging ? 'select-none [-webkit-touch-callout:none]' : ''}`}
              >
                <span className="flex items-center gap-2">
                  <span
                    className={`min-w-0 truncate text-[16px] ${on ? 'font-bold' : 'font-medium'}`}
                  >
                    {s.title}
                  </span>
                  {s.rating > 0 && (
                    <span className="rate-chip">
                      <span aria-hidden="true">{s.rating}/7</span>
                      <span className="sr-only">
                        calificación {s.rating} de 7
                      </span>
                    </span>
                  )}
                </span>
                <span className="truncate text-[13px] text-muted">
                  {hit ??
                    (chosen
                      ? s.caption
                      : [s.caption, albumNames.get(s.note.id)]
                          .filter(Boolean)
                          .join(' · '))}
                </span>
              </button>
              {arranging && (
                <span
                  aria-hidden="true"
                  title="Mantené y arrastrá para reordenar"
                  className="mr-2.5 flex w-8 flex-none cursor-grab items-center justify-center rounded-[var(--rc)] text-muted select-none hover:text-fg [-webkit-touch-callout:none]"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    begin(e, s.note.id, s.title, true);
                  }}
                >
                  <IconHandle width={18} height={18} />
                </span>
              )}
            </div>
          </SwipeRow>
        );
      })}
    </>
  );

  return (
    <Shell
      {...p}
      areaKey={albumId ?? 'list'}
      icon={cover ? <img src={cover} alt="" className="h-full w-full object-cover" /> : <IconMusic width={inArea ? 36 : 28} height={inArea ? 36 : 28} />}
      caption={inArea ? 'Álbum' : 'Canciones'}
      title={inArea ? (chosen?.name ?? 'Álbum') : p.folder.name}
      subtitle={inArea ? (chosen ? albumTag(chosen.songIds.length) : 'Cargando…') : `${songs.length} ${songs.length === 1 ? 'canción' : 'canciones'} · ${recorded} con audio`}
      back={inArea ? { label: p.folder.name, run: () => p.onOpenItem(null) } : undefined}
      cover={inArea}
      actionDesktop={!inArea}
      detail={chosen && chosen.description !== '' ? <AlbumDescription text={chosen.description} /> : undefined}
      action={
        inArea ? (
          <button type="button" className="btn-line gap-2" disabled={!p.online || !chosen} onClick={() => editor.edit(albumId)}>
            <IconPencil width={16} height={16} />
            Editar álbum
          </button>
        ) : (
        <div className="flex flex-wrap items-center gap-2">
          {barras && (
            <button type="button" className={`btn-line gap-2 ${panel ? 'tint font-bold' : ''}`} style={panel ? { borderColor: 'var(--a)' } : undefined} aria-expanded={panel} aria-controls="barras-panel" onClick={() => showPanel(!panel)}>
              <IconLines width={16} height={16} />
              Barras sueltas
              <span className="text-[13px] opacity-70">{barras.count}</span>
            </button>
          )}
          <button type="button" className="btn-line gap-2" onClick={() => setLab(true)}>
            <IconFlask width={16} height={16} />
            Lab
          </button>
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
          <button type="button" className="btn-dark gap-2" onClick={() => p.onNewSong()}>
            <IconPlus width={18} height={18} />
            Nueva canción
          </button>
        </div>
        )
      }
    >
      {!inArea && (
        <FloatActions
          label="Acciones de música"
          actions={[
            ...(barras ? [{ key: 'barras', label: 'Barras sueltas', icon: <IconLines width={20} height={20} />, badge: barras.count, onClick: () => showPanel(!panel) }] : []),
            { key: 'lab', label: 'Lab', icon: <IconFlask width={20} height={20} />, onClick: () => setLab(true) },
            { key: 'audios', label: 'Subir audios', icon: <IconUpload width={20} height={20} />, onClick: chooseAudio },
            { key: 'song', label: 'Nueva canción', icon: <IconPlus width={20} height={20} />, onClick: () => p.onNewSong() },
          ]}
        />
      )}
      {lab && (
        <LabDialog
          songs={labSongs}
          partial={p.hasMore}
          online={p.online}
          onClose={() => setLab(false)}
          onOpen={openFromLab}
          onTry={(draft) => {
            setLab(false);
            p.onNewSong(draft);
          }}
        />
      )}
      {inArea && hold && (
        <div data-album-drop="out" className={`out-zone${over === 'out' ? ' alb-over' : ''}`}>
          Soltá acá para sacarla del álbum
        </div>
      )}
      <div className="flex flex-col">
      {!inArea && <div className="max-md:order-2 max-md:mt-6"><AlbumStrip albums={stripAlbums} tracks={tracks} online={p.online} onOpen={p.onOpenItem} onNew={() => editor.edit(null)} onReorder={commitOrder} onPlay={listen} onAssign={(id, target) => void assignAlbum(id, target)} over={over} /></div>}
      <div className="@container max-md:order-1">
        <div
          className={`grid items-start gap-5 ${barrasOn ? '@4xl:grid-cols-[minmax(0,1fr)_320px]' : ''}`}
        >
          <div
            ref={gridRoom}
            style={gridRoomPx > 0 ? { ['--room' as string]: `${gridRoomPx}px` } : undefined}
            className={`grid min-w-0 items-start gap-5 lg:grid-cols-[280px_minmax(0,1fr)] ${barrasOn ? '@4xl:grid-cols-[240px_minmax(0,1fr)]' : ''}`}
          >
            {songs.length > 0 && (
              <div className="flex items-stretch gap-2 lg:hidden" {...swipe}>
                <button
                  type="button"
                  className="btn-line w-11 flex-none px-0"
                  aria-label="Canción anterior"
                  disabled={
                    !neighbour(
                      visible.map((s) => ({ id: s.note.id })),
                      active?.note.id ?? null,
                      'prev',
                    )
                  }
                  onClick={() => go('prev')}
                >
                  <IconChevron className="rotate-180" width={18} height={18} />
                </button>
                <button
                  type="button"
                  className="btn-line min-w-0 flex-1 flex-col items-start gap-0 px-4 py-2 text-left"
                  aria-haspopup="dialog"
                  onClick={() => setSheet(true)}
                >
                  <span className="w-full truncate text-[15px] font-semibold">
                    {active ? active.title : 'Elegir canción'}
                  </span>
                  <span className="text-[12px] font-normal text-muted">
                    {active && visible.some((s) => s.note.id === active.note.id)
                      ? `${visible.findIndex((s) => s.note.id === active.note.id) + 1} de ${visible.length}`
                      : `${visible.length} canciones`}{' '}
                    · tocá para elegir
                  </span>
                </button>
                <button
                  type="button"
                  className="btn-line w-11 flex-none px-0"
                  aria-label="Canción siguiente"
                  disabled={
                    !neighbour(
                      visible.map((s) => ({ id: s.note.id })),
                      active?.note.id ?? null,
                      'next',
                    )
                  }
                  onClick={() => go('next')}
                >
                  <IconChevron width={18} height={18} />
                </button>
              </div>
            )}
            <nav
              ref={list}
              aria-label="Canciones"
              className="scroll-thin hidden flex-col gap-0.5 overflow-y-auto rounded-[var(--r)] border border-line p-3 lg:sticky lg:top-3 lg:flex lg:max-h-[calc(var(--room,100dvh)-1.5rem)]"
            >
              {songs.length > 0 && (
                <div className="mb-1.5 flex flex-col gap-1.5">{controls}</div>
              )}
              {songs.length === 0 && (
                <Empty loading={p.loading} text="Todavía no hay canciones." />
              )}
              {songs.length > 0 && visible.length === 0 && (
                <p className="px-3.5 py-3 text-[14px] text-faint">
                  {p.hasMore || resolving || (inArea && !chosen)
                    ? 'Buscando…'
                    : inArea && needle === ''
                      ? 'Este álbum todavía no tiene canciones.'
                      : !inArea && pool.length === 0
                        ? 'Todas tus canciones están dentro de álbumes.'
                        : 'Ninguna canción coincide.'}
                </p>
              )}
              {rows(() => undefined)}
              <MoreButton p={p} />
            </nav>

            {active ? (
              <div ref={detail} className="min-w-0 pointer-coarse:touch-pan-y pointer-coarse:touch-pinch-zoom" {...swipe}>
                <SongDetail key={active.note.id} song={active} online={p.online} enter={enter} albums={albums ?? []} hideAlbum={inArea} onEdit={() => p.onEdit(active.note)} onRate={(rating) => p.onPatch(active.note, { song: { ...active.fields, rating } })} onToast={(message) => p.onToast(message)} />
              </div>
            ) : (
              <Empty loading={p.loading || resolving} text={inArea ? 'Sumá canciones desde «Editar álbum».' : 'Elegí o creá una canción.'} />
            )}
          </div>
          {barrasOn && barras && (
            <div className="sticky bottom-3 z-10 @4xl:top-6 @4xl:bottom-auto">
              <BarrasPanel folder={barras} online={p.online} now={p.now} queued={p.queued[barras.id] ?? []} onAdd={p.onAdd} onToast={p.onToast} onChanged={p.onChanged} onClose={() => showPanel(false)} />
            </div>
          )}
        </div>
      </div>
      </div>
      {sheet && (
        <SongPicker
          title={inArea ? (chosen?.name ?? 'Álbum') : p.folder.name}
          count={visible.length}
          onClose={() => setSheet(false)}
          controls={controls}
        >
          {songs.length === 0 && (
            <Empty loading={p.loading} text="Todavía no hay canciones." />
          )}
          {songs.length > 0 && visible.length === 0 && (
            <p className="px-3.5 py-3 text-[14px] text-faint">
              {p.hasMore || resolving || (inArea && !chosen)
                ? 'Buscando…'
                : inArea && needle === ''
                  ? 'Este álbum todavía no tiene canciones.'
                  : !inArea && pool.length === 0
                    ? 'Todas tus canciones están dentro de álbumes.'
                    : 'Ninguna canción coincide.'}
            </p>
          )}
          {rows(() => {
            setSheet(false);
            setQuery('');
          })}
          <MoreButton p={p} />
        </SongPicker>
      )}
      {editor.node}
    </Shell>
  );
}
