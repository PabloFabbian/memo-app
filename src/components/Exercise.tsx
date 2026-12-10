'use client';

import { useCallback, useEffect, useRef, useState, type ClipboardEvent } from 'react';
import * as api from '@/lib/client/api';
import { ApiError, NetworkError } from '@/lib/client/api';
import { blobToBase64, PHOTO_SIDE, prepareImage } from '@/lib/client/image';
import { extractUrls } from '@/lib/text';
import { formatTime, shortWhen } from '@/lib/time';
import type { EntryDto, FolderDto, NoteDto } from '@/lib/types';
import { Dialog, fieldClass, primaryButton, quietButton } from './Dialog';
import { IconBack, IconCheck, IconClose, IconImage, IconPencil, IconSearch } from './icons';
import { LinkPreviewCard } from './LinkPreviewCard';
import { Inline, Rich } from './Rich';
import { SwipeRow } from './SwipeRow';

type Load = 'loading' | 'ready' | 'offline' | 'error';

const DRAFT_PREFIX = 'mn_entry_';
const panel = 'flex min-w-0 flex-col gap-4 rounded-[var(--r)] border border-line p-5 md:p-6';

function problem(e: unknown, fallback: string): string {
  if (e instanceof NetworkError) return 'Sin conexión. Probá de nuevo cuando vuelva.';
  if (e instanceof ApiError) {
    if (e.status === 413 || e.code === 'too_large') return 'La foto es demasiado pesada.';
    if (e.code === 'locked') return 'La carpeta está bloqueada.';
    if (e.code === 'not_found') return 'Esa nota ya no existe.';
  }
  return fallback;
}

const stamp = (iso: string, now: Date) => {
  const d = new Date(iso);
  return `${shortWhen(d, now)} · ${formatTime(d)}`;
};

type Photo = { blob: Blob; url: string };

function useObjectUrl(photo: Photo | null) {
  useEffect(
    () => () => {
      if (photo) URL.revokeObjectURL(photo.url);
    },
    [photo],
  );
}

async function readPhoto(file: File): Promise<Photo> {
  const blob = await prepareImage(file, PHOTO_SIDE);
  return { blob, url: URL.createObjectURL(blob) };
}

function imageFrom(files: FileList | null | undefined): File | undefined {
  return [...(files ?? [])].find((f) => f.type.startsWith('image/'));
}

function EntryComposer({ noteId, online, onCreated }: { noteId: number; online: boolean; onCreated: (entry: EntryDto) => void }) {
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  useObjectUrl(photo);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(DRAFT_PREFIX + noteId);
      if (saved) setText(saved);
    } catch {}
  }, [noteId]);

  const change = (value: string) => {
    setText(value);
    try {
      if (value) localStorage.setItem(DRAFT_PREFIX + noteId, value);
      else localStorage.removeItem(DRAFT_PREFIX + noteId);
    } catch {}
  };

  const attach = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    if (!file.type.startsWith('image/')) {
      setError('Elegí un archivo de imagen.');
      return;
    }
    try {
      setPhoto(await readPhoto(file));
    } catch {
      setError('No se pudo leer esa imagen.');
    }
  };

  const ready = online && !busy && (text.trim().length > 0 || photo !== null);

  const send = async () => {
    if (!ready) return;
    setBusy(true);
    setError('');
    try {
      const image = photo ? { mime: photo.blob.type || 'image/jpeg', data: await blobToBase64(photo.blob) } : undefined;
      const entry = await api.postEntry(noteId, text.trim(), image);
      change('');
      setPhoto(null);
      onCreated(entry);
      area.current?.focus();
    } catch (e) {
      setError(problem(e, 'No se pudo guardar la nota.'));
    } finally {
      setBusy(false);
    }
  };

  const paste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const file = imageFrom(e.clipboardData.files);
    if (!file) return;
    e.preventDefault();
    void attach(file);
  };

  return (
    <form
      className={`${panel} gap-3`}
      aria-label="Escribir una nota interna"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <textarea
        ref={area}
        value={text}
        rows={4}
        aria-label="Nueva nota interna"
        placeholder="Escribí lo que se te ocurra: lo que sentís, ideas, respuestas…"
        onChange={(e) => change(e.target.value)}
        onPaste={paste}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void send();
          }
        }}
        className={`${fieldClass} min-h-28 resize-y leading-relaxed`}
      />
      {photo && (
        <div className="relative w-fit max-w-full">
          <img src={photo.url} alt="Foto adjunta" className="max-h-40 max-w-full rounded-[var(--rc)] border border-line" />
          <button type="button" aria-label="Quitar foto" onClick={() => setPhoto(null)} className="absolute -top-2 -right-2 grid h-7 w-7 place-items-center rounded-full border border-line-strong bg-bg shadow-sm hover:bg-surface">
            <IconClose width={14} height={14} />
          </button>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <button type="button" className="btn-line gap-2" disabled={!online || busy} onClick={() => picker.current?.click()}>
            <IconImage width={18} height={18} />
            Foto
          </button>
          <input
            ref={picker}
            type="file"
            accept="image/*"
            hidden
            aria-label="Archivo de foto"
            onChange={(e) => {
              void attach(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <span className="hidden text-[13px] text-faint sm:inline">También podés pegar una imagen o un link.</span>
        </div>
        <button type="submit" disabled={!ready} className="btn-dark">
          {busy ? 'Guardando…' : 'Guardar nota'}
        </button>
      </div>
      {!online && <p className="m-0 text-[13px] text-muted">Sin conexión: las notas internas se guardan cuando vuelva internet.</p>}
      {error && (
        <p role="alert" className="m-0 text-[13px]" style={{ color: 'var(--danger)' }}>
          {error}
        </p>
      )}
    </form>
  );
}

type PhotoEdit = { kind: 'keep' } | { kind: 'remove' } | { kind: 'new'; photo: Photo };

function EntryEditor({ entry, onClose, onSaved }: { entry: EntryDto; onClose: () => void; onSaved: (entry: EntryDto) => void }) {
  const [body, setBody] = useState(entry.body);
  const [edit, setEdit] = useState<PhotoEdit>({ kind: 'keep' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  useObjectUrl(edit.kind === 'new' ? edit.photo : null);

  const shown = edit.kind === 'new' ? edit.photo.url : edit.kind === 'keep' ? entry.image : null;
  const trimmed = body.trim();
  const changed = trimmed !== entry.body || edit.kind !== 'keep';
  const valid = trimmed.length > 0 || shown !== null;

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    if (!file.type.startsWith('image/')) {
      setError('Elegí un archivo de imagen.');
      return;
    }
    try {
      setEdit({ kind: 'new', photo: await readPhoto(file) });
    } catch {
      setError('No se pudo leer esa imagen.');
    }
  };

  const save = async () => {
    if (!valid || !changed || busy) return;
    setBusy(true);
    setError('');
    let current = entry;
    try {
      if (edit.kind === 'new') current = await api.putEntryImage(entry.id, edit.photo.blob);
      if (trimmed !== entry.body) current = await api.patchEntry(entry.id, trimmed);
      if (edit.kind === 'remove') current = await api.deleteEntryImage(entry.id);
      onSaved(current);
    } catch (e) {
      setError(problem(e, 'No se pudieron guardar los cambios.'));
      setBusy(false);
    }
  };

  return (
    <Dialog title="Editar nota interna" onClose={onClose} wide lockBackdrop>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
          Texto
          <textarea value={body} rows={6} autoFocus onChange={(e) => setBody(e.target.value)} className={`${fieldClass} min-h-32 resize-y text-[15px] leading-relaxed font-normal text-fg`} />
        </label>
        <div className="flex flex-col gap-2">
          <span className="text-[13px] font-medium text-muted">Foto</span>
          {shown ? (
            <div className="flex items-start gap-3">
              <img src={shown} alt="Foto de la nota" className="max-h-40 max-w-[60%] rounded-[var(--rc)] border border-line" />
              <div className="flex flex-col gap-2">
                <button type="button" className={quietButton} onClick={() => picker.current?.click()}>
                  Cambiar
                </button>
                <button type="button" className={quietButton} onClick={() => setEdit({ kind: 'remove' })}>
                  Quitar
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <button type="button" className={quietButton} onClick={() => picker.current?.click()}>
                {edit.kind === 'remove' ? 'Elegir otra' : 'Agregar foto'}
              </button>
              {edit.kind === 'remove' && (
                <button type="button" className="text-[13px] text-muted underline underline-offset-2" onClick={() => setEdit({ kind: 'keep' })}>
                  Dejar la foto actual
                </button>
              )}
            </div>
          )}
          <input
            ref={picker}
            type="file"
            accept="image/*"
            hidden
            aria-label="Archivo de foto"
            onChange={(e) => {
              void pick(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>
        {error && (
          <p role="alert" className="m-0 text-[13px]" style={{ color: 'var(--danger)' }}>
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className={quietButton} onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className={primaryButton} disabled={!valid || !changed || busy}>
            {busy ? 'Guardando…' : 'Guardar'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function EntryCard({ entry, now, color, onEdit, onDelete, onZoom }: { entry: EntryDto; now: Date; color: string; onEdit: () => void; onDelete: () => void; onZoom: (src: string) => void }) {
  const url = extractUrls(entry.body)[0];
  const link = entry.link;
  const edited = Date.parse(entry.updatedAt) - Date.parse(entry.createdAt) > 60_000;
  const card = url && link && Boolean(link.title || link.description || link.image);
  return (
    <SwipeRow copy={entry.body} className="rounded-[var(--r)]" onEdit={onEdit} onDelete={onDelete}>
      <article className="flex flex-col gap-3 rounded-[var(--r)] border border-line p-4 md:p-5" data-entry-id={entry.id}>
        <div className="flex items-center justify-between gap-3 text-[13px] text-muted">
          <time dateTime={entry.createdAt}>{stamp(entry.createdAt, now)}</time>
          {edited && <span className="text-faint">editada</span>}
        </div>
        {entry.body && (
          <div className="m-0 text-[16px] leading-relaxed break-words">
            <Rich text={entry.body} />
          </div>
        )}
        {entry.image && (
          <button type="button" className="entry-photo" aria-label="Ver la foto en grande" onClick={() => onZoom(entry.image as string)}>
            <img src={entry.image} alt="Foto de referencia" loading="lazy" decoding="async" />
          </button>
        )}
        {card && <LinkPreviewCard url={url} title={link.title} description={link.description} image={link.image} color={color} />}
      </article>
    </SwipeRow>
  );
}

export type ExerciseNoun = 'ejercicio' | 'tema';

const WORDS: Record<ExerciseNoun, { header: string; back: string; crumb: (folder: string) => string; eyebrow: (folder: string) => string; mark: string; done: string; edit: string }> = {
  ejercicio: {
    header: 'Ejercicio',
    back: 'Volver a los ejercicios',
    crumb: (folder) => `Ejercicios de ${folder}`,
    eyebrow: (folder) => `Ejercicio · ${folder}`,
    mark: 'Marcar como hecho',
    done: 'Hecho',
    edit: 'Editar ejercicio',
  },
  tema: {
    header: 'Tema a charlar',
    back: 'Volver a los temas',
    crumb: () => 'Temas a charlar',
    eyebrow: (folder) => `Tema a charlar · ${folder}`,
    mark: 'Marcar como charlado',
    done: 'Charlado',
    edit: 'Editar tema',
  },
};

export interface ExerciseProps {
  id: number;
  listed: NoteDto | null;
  kindOf: (note: NoteDto) => ExerciseNoun | null;
  folder: FolderDto;
  now: Date;
  online: boolean;
  onBack: () => void;
  onSearch: () => void;
  onToggle: (note: NoteDto) => void;
  onEditTitle: (note: NoteDto) => void;
  onToast: (message: string, undo?: () => void) => void;
  onChanged: () => void;
  onGone: () => void;
}

export function ExerciseDetail(p: ExerciseProps) {
  const { id } = p;
  const [fetched, setFetched] = useState<NoteDto | null>(null);
  const note = p.listed ?? fetched;
  const [entries, setEntries] = useState<EntryDto[]>([]);
  const [load, setLoad] = useState<Load>('loading');
  const [editing, setEditing] = useState<EntryDto | null>(null);
  const [zoom, setZoom] = useState<string | null>(null);
  const latest = useRef(p);
  latest.current = p;
  const alive = useRef(true);
  const tried = useRef(new Set<number>());
  const waiting = useRef<EntryDto[]>([]);
  const active = useRef(0);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const fetchAll = useCallback(async () => {
    try {
      const r = await api.fetchEntries(id);
      if (!alive.current) return;
      if (latest.current.kindOf(r.note) === null) {
        latest.current.onGone();
        return;
      }
      setFetched(r.note);
      setEntries(r.entries);
      setLoad('ready');
    } catch (e) {
      if (!alive.current) return;
      if (e instanceof ApiError && e.code === 'not_found') {
        latest.current.onGone();
        return;
      }
      setLoad(e instanceof NetworkError ? 'offline' : 'error');
    }
  }, [id]);

  useEffect(() => {
    setLoad('loading');
    void fetchAll();
  }, [fetchAll]);

  useEffect(() => {
    if (p.online && load === 'offline') void fetchAll();
  }, [p.online, load, fetchAll]);

  const pump = useCallback(() => {
    while (active.current < 2 && waiting.current.length > 0) {
      const entry = waiting.current.shift();
      if (!entry) break;
      active.current += 1;
      api
        .fetchEntryPreview(entry.id)
        .then((next) => {
          if (alive.current) setEntries((prev) => prev.map((e) => (e.id === next.id ? next : e)));
        })
        .catch((e) => {
          if (e instanceof NetworkError) tried.current.delete(entry.id);
        })
        .finally(() => {
          active.current -= 1;
          pump();
        });
    }
  }, []);

  useEffect(() => {
    for (const e of entries) {
      if (e.link || tried.current.has(e.id) || extractUrls(e.body).length === 0) continue;
      tried.current.add(e.id);
      waiting.current.push(e);
    }
    pump();
  }, [entries, pump]);

  const sorted = (list: EntryDto[]) => [...list].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : b.id - a.id));

  const created = (entry: EntryDto) => {
    setEntries((prev) => sorted([...prev.filter((e) => e.id !== entry.id), entry]));
    p.onChanged();
  };

  const saved = (entry: EntryDto) => {
    tried.current.delete(entry.id);
    setEntries((prev) => prev.map((e) => (e.id === entry.id ? entry : e)));
    setEditing(null);
    p.onToast('Cambios guardados.');
  };

  const restore = async (entry: EntryDto) => {
    try {
      const back = await api.restoreEntry(entry.id);
      if (alive.current) setEntries((prev) => sorted([...prev.filter((e) => e.id !== back.id), back]));
      latest.current.onChanged();
      latest.current.onToast('Nota restaurada.');
    } catch (e) {
      latest.current.onToast(e instanceof ApiError && e.code === 'not_found' ? 'Ya no se puede restaurar.' : problem(e, 'No se pudo restaurar.'));
    }
  };

  const remove = async (entry: EntryDto) => {
    try {
      await api.removeEntry(entry.id);
      setEntries((prev) => prev.filter((e) => e.id !== entry.id));
      p.onChanged();
      p.onToast('Nota eliminada.', () => void restore(entry));
    } catch (e) {
      p.onToast(problem(e, 'No se pudo eliminar.'));
    }
  };

  const words = WORDS[(note && p.kindOf(note)) || 'ejercicio'];
  const title = note ? note.body.split('\n')[0] : 'Cargando…';
  const description = note ? note.body.split('\n').slice(1).join('\n').trim() : '';
  const count = entries.length;
  const done = note?.done ?? false;

  const toggle = () => {
    if (!note) return;
    p.onToggle(note);
    if (!p.listed) setFetched({ ...note, done: !note.done });
  };

  return (
    <div className="scroll-thin vfade min-h-0 flex-1 overflow-y-auto" style={{ ['--a' as string]: p.folder.color }}>
      <header className="flex items-center gap-2 border-b border-line px-3 pt-[env(safe-area-inset-top)] md:hidden" style={{ minHeight: 56 }}>
        <button type="button" onClick={p.onBack} aria-label={words.back} className="grid h-10 w-10 flex-none place-items-center rounded-full hover:bg-surface">
          <IconBack />
        </button>
        <h1 className="min-w-0 flex-1 truncate text-[20px] font-bold tracking-tight">{words.header}</h1>
        <button type="button" onClick={p.onSearch} aria-label="Buscar" className="grid h-10 w-10 flex-none place-items-center rounded-full hover:bg-surface">
          <IconSearch />
        </button>
      </header>

      <div className="px-5 pt-5 pb-10 md:px-12 md:pt-9 md:pb-14">
        <div className="flex w-full max-w-3xl flex-col gap-6">
          <div className="flex flex-col gap-3">
            <button type="button" onClick={p.onBack} className="-ml-2 hidden w-fit items-center gap-1.5 rounded-[var(--rc)] px-2 py-1.5 text-[14px] text-muted hover:bg-surface hover:text-fg md:inline-flex">
              <IconBack width={16} height={16} />
              {words.crumb(p.folder.name)}
            </button>
            <span className="ink text-[13px]">{words.eyebrow(p.folder.name)}</span>
            <h2 className="m-0 text-[28px] leading-tight font-bold tracking-[-0.03em] break-words md:text-[36px]">
              <Inline text={title} />
            </h2>
            {description && (
              <div className="m-0 text-[15px] leading-snug break-words text-muted">
                <Rich text={description} />
              </div>
            )}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                role="checkbox"
                aria-checked={done}
                disabled={!p.online || !note}
                onClick={toggle}
                className={`btn-line gap-2.5 ${done ? 'tint' : ''}`}
                style={done ? { borderColor: 'var(--a)' } : undefined}
              >
                <span className={`grid h-5 w-5 place-items-center rounded-md border-[1.5px] ${done ? 'tint' : 'border-line-strong bg-bg'}`} style={done ? { borderColor: 'var(--a)' } : undefined}>
                  {done && <IconCheck width={12} height={12} />}
                </span>
                {done ? words.done : words.mark}
              </button>
              <button type="button" className="btn-line gap-2" disabled={!p.online || !note} onClick={() => note && p.onEditTitle(note)}>
                <IconPencil width={16} height={16} />
                {words.edit}
              </button>
            </div>
          </div>

          <EntryComposer noteId={id} online={p.online} onCreated={created} />

          <section aria-label="Notas internas" className="flex flex-col gap-4">
            <h2 className="m-0 text-[17px] leading-tight font-bold tracking-tight">
              Notas internas
              {load === 'ready' && <span className="ml-2 text-[13px] font-normal text-muted">{count}</span>}
            </h2>
            {load === 'loading' && <p className="m-0 py-6 text-center text-[14px] text-faint">Cargando…</p>}
            {(load === 'offline' || load === 'error') && (
              <div className="flex flex-col items-center gap-3 py-6 text-center">
                <p className="m-0 text-[14px] text-muted">{load === 'offline' ? 'Sin conexión: las notas internas se ven con internet.' : 'No se pudieron cargar las notas.'}</p>
                <button
                  type="button"
                  className="btn-line"
                  onClick={() => {
                    setLoad('loading');
                    void fetchAll();
                  }}
                >
                  Reintentar
                </button>
              </div>
            )}
            {load === 'ready' && count === 0 && <p className="m-0 py-6 text-center text-[14px] text-faint">Todavía no hay notas acá. Escribí la primera arriba.</p>}
            {load === 'ready' &&
              entries.map((entry) => (
                <EntryCard key={entry.id} entry={entry} now={p.now} color={p.folder.color} onEdit={() => setEditing(entry)} onDelete={() => void remove(entry)} onZoom={setZoom} />
              ))}
          </section>
        </div>
      </div>

      {editing && <EntryEditor key={editing.id} entry={editing} onClose={() => setEditing(null)} onSaved={saved} />}
      {zoom && (
        <Dialog title="Foto" onClose={() => setZoom(null)} wide>
          <img src={zoom} alt="Foto de referencia" className="mx-auto max-h-[70dvh] w-full object-contain" />
        </Dialog>
      )}
    </div>
  );
}
