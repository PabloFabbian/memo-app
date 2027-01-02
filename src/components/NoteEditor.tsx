'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AUDIO_ACCEPT, audioTypeOf, titleFromFileName } from '@/lib/audioFile';
import { AUDIO_MAX_COUNT, AUDIO_NAME_MAX, audioLabel, audioUrl, cleanAudioName, isMainAudio } from '@/lib/audios';
import * as api from '@/lib/client/api';
import { ApiError, NetworkError } from '@/lib/client/api';
import { audioFailure, durationOf, megabytes } from '@/lib/client/audio';
import { newClientId } from '@/lib/client/storage';
import { prepareImage } from '@/lib/client/image';
import type { EditorKind } from '@/lib/editor';
import { LINK_MAX } from '@/lib/linkmeta';
import { AUDIO_MAX_BYTES, AUDIO_MAX_LABEL, SONG_FRET_MAX, SONG_MAX, cleanSong, isEmptySong, songCoverUrl, songOfNote, type SongDraft, type SongFields } from '@/lib/song';
import { appendChord, shapeChordInput } from '@/lib/chords';
import { extractUrls } from '@/lib/text';
import { formatDuration } from '@/lib/time';
import type { NoteDto } from '@/lib/types';
import { AutoGrow } from './AutoGrow';
import { ChordPad } from './ChordPad';
import { Dialog, fieldClass, primaryButton, quietButton } from './Dialog';
import { IconChevron, IconFretboard, IconMic, IconStop, IconTrash, IconUpload } from './icons';
import { LinkPreviewCard } from './LinkPreviewCard';
import { PlayBar, PlayButton, queuePlay, useSongPlayer } from './SongPlayer';
import { Rating } from './Rating';

export interface EditorTarget {
  note: NoteDto | null;
  kind: EditorKind;
  folderId: number | null;
  draft?: SongDraft;
}

export interface SavedInfo {
  created: boolean;
  warning?: string;
}

interface EditorProps {
  target: EditorTarget;
  online: boolean;
  linkColor: string;
  onClose: () => void;
  onSaved: (note: NoteDto, info: SavedInfo) => void;
  onChanged: (note: NoteDto) => void;
}

const MAX_RECORD_SECONDS = 1800;
const RECORD_BITS_PER_SECOND = 510000;
const RECORD_WARMUP_MS = 700;

function failure(e: unknown, fallback: string, tooLarge = `El audio supera ${AUDIO_MAX_LABEL}.`): string {
  if (e instanceof NetworkError) return 'Sin conexión. Probá de nuevo cuando vuelva.';
  if (e instanceof ApiError) {
    if (e.status === 413 || e.code === 'too_large') return tooLarge;
    if (e.code === 'locked') return 'La carpeta está bloqueada.';
    if (e.code === 'not_found') return 'La nota ya no existe.';
    if (e.code === 'unreachable') return 'No se pudo leer ese sitio. Completá los datos a mano.';
  }
  return fallback;
}

function PlainEditor({ note, online, onClose, onSaved }: { note: NoteDto } & Pick<EditorProps, 'online' | 'onClose' | 'onSaved'>) {
  const [text, setText] = useState(note.body);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const body = text.trim();
  const ready = online && !busy && body.length > 0 && body !== note.body.trim();

  const save = async () => {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      onSaved(await api.patchNote(note.id, { body }), { created: false });
    } catch (e) {
      setError(failure(e, 'No se pudo guardar.'));
      setBusy(false);
    }
  };

  return (
    <Dialog title="Editar nota" onClose={onClose} wide lockBackdrop>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <textarea
          autoFocus
          value={text}
          aria-label="Texto de la nota"
          rows={Math.min(16, Math.max(6, text.split('\n').length + 1))}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault();
              void save();
            }
          }}
          className={`${fieldClass} resize-y leading-relaxed`}
        />
        {!online && <p className="m-0 text-[13px] text-muted">Necesitás conexión para guardar los cambios.</p>}
        {error && (
          <p role="alert" className="m-0 text-[13px] font-medium" style={{ color: 'var(--danger)' }}>
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <button type="submit" disabled={!ready} className={`${primaryButton} flex-1`}>
            {busy ? 'Guardando…' : 'Guardar'}
          </button>
          <button type="button" onClick={onClose} className={quietButton}>
            Cancelar
          </button>
        </div>
      </form>
    </Dialog>
  );
}

interface SavedAudio {
  key: string;
  kind: 'saved';
  id: number;
  name: string;
  original: string;
  seconds: number | null;
  size: number | null;
  removed: boolean;
}

interface FreshAudio {
  key: string;
  kind: 'new';
  name: string;
  blob: Blob;
  seconds: number | null;
  url: string;
}

type AudioItem = SavedAudio | FreshAudio;

const savedItems = (note: NoteDto | null): AudioItem[] =>
  (note?.audios ?? []).map((a) => ({ key: `s${a.id}`, kind: 'saved', id: a.id, name: a.name, original: a.name, seconds: a.seconds, size: a.size, removed: false }));

const RATE_HINT = 'Para calificarla, la canción necesita al menos una grabación.';
const isKept = (item: AudioItem) => item.kind === 'new' || !item.removed;

const renamed = (item: AudioItem) => item.kind === 'saved' && !item.removed && cleanAudioName(item.name) !== item.original;

function hoist(list: AudioItem[], keys: string[]): AudioItem[] {
  const moving = list.filter((item) => keys.includes(item.key) && isKept(item) && isMainAudio(item.name));
  return moving.length === 0 ? list : [...moving, ...list.filter((item) => !moving.includes(item))];
}

function shift(list: AudioItem[], key: string, direction: -1 | 1): AudioItem[] {
  const from = list.findIndex((item) => item.key === key);
  if (from < 0) return list;
  let to = from + direction;
  while (to >= 0 && to < list.length && !isKept(list[to])) to += direction;
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

function AudioRow({
  item,
  position,
  src,
  disabled,
  ordering,
  canUp,
  canDown,
  onRename,
  onSettle,
  onMove,
  onRemove,
  onRestore,
}: {
  item: AudioItem;
  position: number;
  src: string;
  disabled: boolean;
  ordering: boolean;
  canUp: boolean;
  canDown: boolean;
  onRename: (name: string) => void;
  onSettle: () => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
  onRestore: () => void;
}) {
  const player = useSongPlayer(src, item.seconds);
  const label = audioLabel({ name: cleanAudioName(item.name) }, position);

  if (item.kind === 'saved' && item.removed) {
    return (
      <li className="flex items-center justify-between gap-3 rounded-[var(--r)] border border-dashed border-line-strong px-3.5 py-3 text-[13px] text-muted">
        <span className="min-w-0 truncate">«{label}» se quita al guardar.</span>
        <button type="button" disabled={disabled} onClick={onRestore} className="flex-none underline underline-offset-2">
          Deshacer
        </button>
      </li>
    );
  }

  const size = item.kind === 'new' ? item.blob.size : item.size;
  const meta = [item.kind === 'new' ? 'Nuevo' : null, item.seconds !== null ? formatDuration(item.seconds) : null, size !== null ? megabytes(size) : null, item.kind === 'new' ? 'se sube al guardar' : null]
    .filter(Boolean)
    .join(' · ');

  return (
    <li data-audio={item.key} className="flex flex-col gap-2 rounded-[var(--r)] border border-line p-3">
      <div className="flex items-center gap-2.5">
        <PlayButton player={player} seconds={item.seconds} label={label} />
        <input
          data-plain
          value={item.name}
          maxLength={AUDIO_NAME_MAX}
          disabled={disabled}
          autoComplete="off"
          aria-label={`Nombre del audio ${position + 1}`}
          placeholder={`Audio ${position + 1}`}
          onChange={(e) => onRename(e.target.value)}
          onBlur={onSettle}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            e.currentTarget.blur();
          }}
          className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2.5 py-2 text-[15px] font-medium text-fg placeholder:text-faint hover:border-line-strong focus:border-fg focus:outline-none"
        />
        <button
          type="button"
          aria-label={`Quitar ${label}`}
          title="Quitar audio"
          disabled={disabled}
          onClick={onRemove}
          className="grid h-10 w-10 flex-none place-items-center rounded-full text-muted hover:bg-surface hover:text-fg disabled:opacity-40"
        >
          <IconTrash width={18} height={18} />
        </button>
      </div>
      <audio {...player.audioProps} aria-label={label} />
      <PlayBar player={player} label={label} />
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate text-[12px] text-faint">{meta}</span>
        {ordering && (
          <span role="group" aria-label={`Orden de ${label}`} className="-my-1 flex flex-none gap-1">
            <button
              type="button"
              data-move="up"
              aria-label={`Subir ${label}`}
              title="Subir"
              disabled={disabled || !canUp}
              onClick={() => onMove(-1)}
              className="grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-surface hover:text-fg disabled:opacity-30"
            >
              <IconChevron width={18} height={18} className="-rotate-90" />
            </button>
            <button
              type="button"
              data-move="down"
              aria-label={`Bajar ${label}`}
              title="Bajar"
              disabled={disabled || !canDown}
              onClick={() => onMove(1)}
              className="grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-surface hover:text-fg disabled:opacity-30"
            >
              <IconChevron width={18} height={18} className="rotate-90" />
            </button>
          </span>
        )}
      </div>
    </li>
  );
}

function AudioField({
  note,
  items,
  disabled,
  status,
  onAdd,
  onRename,
  onSettle,
  onMove,
  onRemove,
  onRestore,
}: {
  note: NoteDto | null;
  items: AudioItem[];
  disabled: boolean;
  status: string;
  onAdd: (added: FreshAudio[]) => void;
  onRename: (key: string, name: string) => void;
  onSettle: (key: string) => void;
  onMove: (key: string, direction: -1 | 1) => void;
  onRemove: (key: string) => void;
  onRestore: (key: string) => void;
}) {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const session = useRef<{ recorder: MediaRecorder; stream: MediaStream } | null>(null);
  const opening = useRef(false);
  const alive = useRef(true);
  const counter = useRef(0);
  const keptItems = items.filter(isKept);
  const kept = keptItems.length;
  const room = AUDIO_MAX_COUNT - kept;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      const live = session.current;
      if (live && live.recorder.state === 'recording') live.recorder.stop();
      live?.stream.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const fresh = (blob: Blob, seconds: number | null, name: string, url: string): FreshAudio => ({ key: `n${(counter.current += 1)}`, kind: 'new', name, blob, seconds, url });

  const pick = async (files: FileList | null) => {
    const list = Array.from(files ?? []);
    if (list.length === 0) return;
    setError(null);
    const problems: string[] = [];
    const added: FreshAudio[] = [];
    for (const file of list) {
      if (added.length >= room) {
        problems.push(`Una canción puede tener hasta ${AUDIO_MAX_COUNT} audios.`);
        break;
      }
      const type = audioTypeOf(file);
      if (!type) {
        problems.push(`«${file.name}» no parece un archivo de audio (mp3, m4a, wav, ogg…).`);
        continue;
      }
      if (file.size === 0) {
        problems.push(`«${file.name}» está vacío.`);
        continue;
      }
      if (file.size > AUDIO_MAX_BYTES) {
        problems.push(`«${file.name}» pesa ${megabytes(file.size)} y el máximo es ${AUDIO_MAX_LABEL}.`);
        continue;
      }
      const blob = file.slice(0, file.size, type);
      const url = URL.createObjectURL(blob);
      const seconds = await durationOf(url);
      added.push(fresh(blob, seconds, titleFromFileName(file.name).slice(0, AUDIO_NAME_MAX).trim(), url));
    }
    if (!alive.current) return added.forEach((item) => URL.revokeObjectURL(item.url));
    if (added.length > 0) onAdd(added);
    if (problems.length > 0) setError(problems.join(' '));
  };

  const start = async () => {
    setError(null);
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) return setError('Este navegador no permite grabar. Podés subir un archivo.');
    if (opening.current || session.current) return;
    opening.current = true;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: { ideal: 2 }, sampleRate: { ideal: 48000 }, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      await new Promise((resolve) => setTimeout(resolve, RECORD_WARMUP_MS));
    } catch {
      opening.current = false;
      return setError('No se pudo usar el micrófono. Revisá el permiso del navegador.');
    }
    opening.current = false;
    if (!alive.current) return stream.getTracks().forEach((t) => t.stop());
    const name = `Grabación ${kept + 1}`;
    const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'].find((m) => MediaRecorder.isTypeSupported(m));
    const recorder = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: RECORD_BITS_PER_SECOND });
    const chunks: Blob[] = [];
    const started = Date.now();
    let size = 0;
    const ticker = setInterval(() => {
      const seconds = Math.round((Date.now() - started) / 1000);
      setElapsed(seconds);
      if (seconds >= MAX_RECORD_SECONDS && recorder.state === 'recording') recorder.stop();
    }, 500);
    recorder.ondataavailable = (e) => {
      if (e.data.size === 0) return;
      chunks.push(e.data);
      size += e.data.size;
      if (size >= AUDIO_MAX_BYTES * 0.96 && recorder.state === 'recording') recorder.stop();
    };
    recorder.onstop = () => {
      clearInterval(ticker);
      stream.getTracks().forEach((t) => t.stop());
      session.current = null;
      if (!alive.current) return;
      setRecording(false);
      const blob = new Blob(chunks, { type: (recorder.mimeType || mime || 'audio/webm').split(';')[0] });
      if (blob.size === 0) return setError('No se grabó nada. Probá de nuevo.');
      if (blob.size > AUDIO_MAX_BYTES) return setError(`La grabación supera ${AUDIO_MAX_LABEL}. Probá una más corta.`);
      onAdd([fresh(blob, Math.max(1, Math.round((Date.now() - started) / 1000)), name, URL.createObjectURL(blob))]);
    };
    session.current = { recorder, stream };
    recorder.start(1000);
    setElapsed(0);
    setRecording(true);
  };

  const stop = () => {
    const live = session.current;
    if (live && live.recorder.state === 'recording') live.recorder.stop();
  };

  let position = -1;

  return (
    <div className="flex flex-col gap-3">
      <input
        ref={picker}
        type="file"
        hidden
        multiple
        accept={AUDIO_ACCEPT}
        aria-label="Archivo de audio"
        onChange={(e) => {
          void pick(e.target.files);
          e.target.value = '';
        }}
      />
      {items.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {items.map((item) => {
            if (isKept(item)) position += 1;
            const at = keptItems.indexOf(item);
            return (
              <AudioRow
                key={item.key}
                item={item}
                position={Math.max(position, 0)}
                src={item.kind === 'new' || !note ? (item.kind === 'new' ? item.url : '') : audioUrl(note.id, item.id, note.updatedAt)}
                disabled={disabled}
                ordering={kept > 1}
                canUp={at > 0}
                canDown={at >= 0 && at < kept - 1}
                onRename={(name) => onRename(item.key, name)}
                onSettle={() => onSettle(item.key)}
                onMove={(direction) => onMove(item.key, direction)}
                onRemove={() => onRemove(item.key)}
                onRestore={() => onRestore(item.key)}
              />
            );
          })}
        </ul>
      )}
      {recording ? (
        <div className="flex items-center gap-3 rounded-lg border border-line-strong px-3 py-2.5">
          <span aria-hidden="true" className="recdot" />
          <span role="timer" className="text-[15px] font-medium tabular-nums">
            Grabando · {formatDuration(elapsed)}
          </span>
          <button type="button" onClick={stop} className={`${quietButton} ml-auto gap-2`}>
            <IconStop width={14} height={14} />
            Detener
          </button>
        </div>
      ) : (
        <>
          {kept === 0 && <p className="m-0 text-[13px] text-muted">Todavía no hay audios.</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`${quietButton} gap-2`} disabled={disabled || room <= 0} onClick={() => void start()}>
              <IconMic width={16} height={16} />
              Grabar
            </button>
            <button type="button" className={`${quietButton} gap-2`} disabled={disabled || room <= 0} onClick={() => picker.current?.click()}>
              <IconUpload width={16} height={16} />
              Subir archivos
            </button>
          </div>
        </>
      )}
      <span role="status" className="sr-only">
        {status}
      </span>
      {error && (
        <p role="alert" className="m-0 text-[13px] font-medium" style={{ color: 'var(--danger)' }}>
          {error}
        </p>
      )}
      <span className="text-[12px] text-faint">
        {room <= 0 ? `Llegaste al máximo de ${AUDIO_MAX_COUNT} audios por canción. ` : ''}Hasta {AUDIO_MAX_LABEL} por audio y {AUDIO_MAX_COUNT} audios por canción. Quedan guardados en tu base de datos.
      </span>
      <span className="hidden text-[12px] text-faint pointer-coarse:block">En el celular, al elegir un archivo buscá «Audio» o «Archivos». «Grabadora» solo sirve para grabar de nuevo.</span>
    </div>
  );
}

function SongEditor({ target, online, onClose, onSaved }: EditorProps) {
  const note = target.note;
  const seed = target.draft;
  const initial: SongFields = useMemo(() => (note ? songOfNote(note) : seed ? cleanSong(seed) : { title: '', chords: '', lyrics: '' }), [note, seed]);
  const [title, setTitle] = useState(initial.title);
  const [lyrics, setLyrics] = useState(initial.lyrics);
  const [chords, setChords] = useState(initial.chords);
  const [drawing, setDrawing] = useState(false);
  const [more, setMore] = useState(false);
  const [rating, setRating] = useState(initial.rating ?? 0);
  const [fret, setFret] = useState(initial.fret ? String(initial.fret) : '');
  const [about, setAbout] = useState(initial.about ?? '');
  const [studio, setStudio] = useState(initial.studio ?? '');
  const [cover, setCover] = useState<CoverChoice>({ kind: 'keep' });
  const coverPicker = useRef<HTMLInputElement>(null);
  const [audios, setAudios] = useState<AudioItem[]>(() => savedItems(note));
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(0);
  const [stage, setStage] = useState<{ at: number; of: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const latest = useRef(audios);
  latest.current = audios;
  const latestCover = useRef(cover);
  latestCover.current = cover;
  const refocus = useRef<{ key: string; move: 'up' | 'down' } | null>(null);

  useEffect(
    () => () => {
      for (const item of latest.current) if (item.kind === 'new') URL.revokeObjectURL(item.url);
      if (latestCover.current.kind === 'file') URL.revokeObjectURL(latestCover.current.url);
    },
    [],
  );

  const swapCover = (next: CoverChoice) => {
    if (cover.kind === 'file') URL.revokeObjectURL(cover.url);
    setCover(next);
  };

  const chooseCover = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      const blob = await prepareImage(file);
      swapCover({ kind: 'file', blob, url: URL.createObjectURL(blob) });
    } catch {
      setError('No se pudo usar esa imagen. Probá con un JPG, PNG o WebP.');
    }
  };

  useEffect(() => {
    const target = refocus.current;
    if (!target) return;
    refocus.current = null;
    const row = document.querySelector<HTMLElement>(`[data-audio="${target.key}"]`);
    const same = row?.querySelector<HTMLButtonElement>(`[data-move="${target.move}"]`);
    const other = row?.querySelector<HTMLButtonElement>(`[data-move="${target.move === 'up' ? 'down' : 'up'}"]`);
    (same && !same.disabled ? same : other)?.focus();
  }, [audios]);

  const draft = cleanSong({ title, lyrics, chords, rating, fret, about, studio });
  const studioInvalid = studio.trim() !== '' && draft.studio === undefined;
  const savedCover = note?.song?.cover ? songCoverUrl(note.id, note.song.cover) : null;
  const shownCover = cover.kind === 'file' ? cover.url : cover.kind === 'remove' ? null : savedCover;
  const hasMore = about.trim() !== '' || studio.trim() !== '' || shownCover !== null;
  const open = more || studioInvalid;
  const keptIds = audios.filter((item): item is SavedAudio => item.kind === 'saved' && !item.removed).map((item) => item.id);
  const reordered = keptIds.join(',') !== (note?.audios ?? []).map((a) => a.id).filter((id) => keptIds.includes(id)).join(',');
  const audioChanged = reordered || audios.some((item) => item.kind === 'new' || item.removed || renamed(item));
  const fieldsChanged = !note || draft.title !== initial.title || draft.lyrics !== initial.lyrics || draft.chords !== initial.chords || (draft.rating ?? 0) !== (initial.rating ?? 0) || (draft.fret ?? 0) !== (initial.fret ?? 0) || (draft.about ?? '') !== (initial.about ?? '') || (draft.studio ?? '') !== (initial.studio ?? '');
  const changed = fieldsChanged || audioChanged || cover.kind !== 'keep';
  const ready = online && !busy && !isEmptySong(draft) && !studioInvalid && changed;

  const addAudios = (added: FreshAudio[]) => setAudios((list) => hoist([...list, ...added], added.map((item) => item.key)));
  const settleAudio = (key: string) =>
    setAudios((list) => {
      const item = list.find((x) => x.key === key);
      return !item || (item.kind === 'saved' && !renamed(item)) ? list : hoist(list, [key]);
    });
  const moveAudio = (key: string, direction: -1 | 1) => {
    const kept = audios.filter(isKept);
    const at = kept.findIndex((item) => item.key === key);
    const to = at + direction;
    if (at < 0 || to < 0 || to >= kept.length) return;
    const label = audioLabel({ name: cleanAudioName(kept[at].name) }, at);
    refocus.current = { key, move: direction < 0 ? 'up' : 'down' };
    setStatus(`«${label}» pasó al lugar ${to + 1} de ${kept.length}.`);
    setAudios((list) => shift(list, key, direction));
  };
  const renameAudio = (key: string, name: string) => setAudios((list) => list.map((item) => (item.key === key ? { ...item, name } : item)));
  const restoreAudio = (key: string) => setAudios((list) => list.map((item) => (item.key === key && item.kind === 'saved' ? { ...item, removed: false } : item)));
  const removeAudio = (key: string) => {
    const target = audios.find((item) => item.key === key);
    if (target?.kind === 'new') URL.revokeObjectURL(target.url);
    setAudios((list) => (target?.kind === 'new' ? list.filter((item) => item.key !== key) : list.map((item) => (item.key === key && item.kind === 'saved' ? { ...item, removed: true } : item))));
  };

  const save = async () => {
    if (!ready) return;
    setBusy(true);
    setError(null);
    let saved: NoteDto;
    try {
      if (note) {
        saved = fieldsChanged ? await api.patchSong(note.id, draft) : note;
      } else {
        const result = await api.postSong({ clientId: newClientId(), folderId: target.folderId, createdAt: new Date().toISOString(), song: draft });
        if (!result.note) throw new ApiError(423, 'locked');
        saved = result.note;
      }
    } catch (e) {
      setError(failure(e, 'No se pudo guardar.'));
      setBusy(false);
      return;
    }
    const queueNamed = (done: NoteDto) => {
      if (draft.title && draft.title !== initial.title && done.audios.length > 0) queuePlay(done.id);
    };
    const created = !note;
    const uploads = audios.filter((item): item is FreshAudio => item.kind === 'new');
    const uploaded = new Map<string, number>();
    try {
      for (const item of audios) if (item.kind === 'saved' && item.removed) saved = await api.deleteAudio(saved.id, item.id);
      for (const item of audios) if (item.kind === 'saved' && renamed(item)) saved = await api.renameAudio(saved.id, item.id, cleanAudioName(item.name));
      for (const [index, item] of uploads.entries()) {
        setStage({ at: index + 1, of: uploads.length });
        setSent(0);
        saved = await api.putAudio(saved.id, item.blob, item.seconds, cleanAudioName(item.name), setSent);
        uploaded.set(item.key, Math.max(...saved.audios.map((a) => a.id)));
      }
      const order = audios.filter(isKept).flatMap((item) => {
        const id = item.kind === 'saved' ? item.id : uploaded.get(item.key);
        return id === undefined ? [] : [id];
      });
      if (order.length > 1 && order.join(',') !== saved.audios.map((a) => a.id).join(',')) saved = await api.reorderAudios(saved.id, order);
    } catch (e) {
      queueNamed(saved);
      onSaved(saved, { created, warning: `Se guardó la canción, pero no todos los audios: ${audioFailure(e, 'falló la subida.').replace(/\.$/, '')}.` });
      return;
    }
    try {
      if (cover.kind === 'file') saved = await api.putImage(saved.id, cover.blob);
      else if (cover.kind === 'remove' && saved.song?.cover) saved = await api.deleteSongCover(saved.id);
    } catch (e) {
      queueNamed(saved);
      onSaved(saved, { created, warning: `Se guardó la canción, pero la portada no: ${failure(e, 'falló la subida.', IMAGE_TOO_LARGE).replace(/\.$/, '')}.` });
      return;
    }
    queueNamed(saved);
    onSaved(saved, { created });
  };

  return (
    <Dialog title={note ? 'Editar canción' : 'Nueva canción'} onClose={onClose} wide lockBackdrop>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
          Nombre
          <input autoFocus={!note} data-plain value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} className={fieldClass} placeholder="Nombre de la canción" autoComplete="off" />
        </label>
        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
          Letra
          <AutoGrow value={lyrics} minRows={8} onChange={(e) => setLyrics(e.target.value)} className={`${fieldClass} leading-relaxed`} placeholder="Escribí o pegá la letra" />
        </label>
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="song-chords" className="text-[13px] font-medium text-muted">
              Acordes
            </label>
            <button type="button" onClick={() => setDrawing(true)} title="Dibujar un acorde" aria-label="Dibujar un acorde" className="-my-1.5 flex size-8 items-center justify-center rounded-[var(--rc)] text-muted hover:bg-surface hover:text-fg">
              <IconFretboard width={18} height={18} />
            </button>
          </div>
          <AutoGrow
            id="song-chords"
            value={chords}
            minRows={2}
            data-plain
            onChange={(e) => {
              const el = e.currentTarget;
              const shaped = shapeChordInput(chords, el.value, el.selectionStart ?? el.value.length);
              if (shaped) {
                el.value = shaped.value;
                el.setSelectionRange(shaped.caret, shaped.caret);
                setChords(shaped.value);
              } else {
                setChords(el.value);
              }
            }}
            className={`${fieldClass} leading-relaxed`}
            placeholder="Am - F - C - G"
            autoCapitalize="words"
            autoCorrect="off"
            spellCheck={false}
          />
          <span className="text-[12px] font-normal text-faint">Al tocar espacio se agrega « - » solo. Una línea por parte si querés. Con (x2) o (x3) marcás cuántas veces se repite.</span>
        </div>
        {drawing && <ChordPad onClose={() => setDrawing(false)} onAdd={(name) => setChords((cur) => appendChord(cur, name))} />}
        <div className="flex flex-wrap items-start gap-x-8 gap-y-4">
          <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
            Traste
            <input
              data-plain
              value={fret}
              inputMode="numeric"
              maxLength={2}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, '').slice(0, 2);
                setFret(digits !== '' && Number(digits) > SONG_FRET_MAX ? String(SONG_FRET_MAX) : digits.replace(/^0+/, ''));
              }}
              className={`${fieldClass} w-28`}
              placeholder="Al aire"
              autoComplete="off"
            />
          </label>
          <div className="flex flex-col gap-1">
            <span className="text-[13px] font-medium text-muted">Calificación</span>
            <Rating value={rating} onChange={setRating} disabled={!audios.some(isKept)} hint={RATE_HINT} />
            {!audios.some(isKept) && <span className="text-[12px] text-faint">{RATE_HINT}</span>}
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-muted">Audios</span>
          <AudioField note={note} items={audios} disabled={busy} status={status} onAdd={addAudios} onRename={renameAudio} onSettle={settleAudio} onMove={moveAudio} onRemove={removeAudio} onRestore={restoreAudio} />
        </div>
        <div className="flex flex-col gap-4 border-t border-line pt-3">
          <button type="button" aria-expanded={open} onClick={() => setMore((v) => !v)} className="-ml-1 flex items-center gap-1.5 self-start rounded-[var(--rc)] px-1 py-1 text-[13px] font-medium text-muted hover:text-fg">
            <IconChevron width={14} height={14} className={`transition-transform ${open ? 'rotate-90' : ''}`} />
            Portada, descripción y Studio
            {!open && hasMore && <span aria-label="Tiene contenido" className="size-1.5 rounded-full bg-[var(--a,currentColor)]" />}
          </button>
          {open && (
          <>
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex size-24 flex-none items-center justify-center overflow-hidden rounded-[var(--r)] border border-line bg-surface">
              {shownCover ? <img src={shownCover} alt="Portada de la canción" className="size-full object-contain" /> : <span className="px-2 text-center text-[12px] text-faint">Sin portada</span>}
            </div>
            <div className="flex flex-col items-start gap-2">
              <input
                ref={coverPicker}
                type="file"
                hidden
                accept="image/*"
                aria-label="Archivo de portada"
                onChange={(e) => {
                  void chooseCover(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <button type="button" className={`${quietButton} gap-2`} disabled={busy} onClick={() => coverPicker.current?.click()}>
                <IconUpload width={16} height={16} />
                {shownCover ? 'Cambiar portada' : 'Subir portada'}
              </button>
              {shownCover && (
                <button type="button" className={quietButton} disabled={busy} onClick={() => swapCover({ kind: 'remove' })}>
                  Quitar portada
                </button>
              )}
              {cover.kind !== 'keep' && (
                <button type="button" className="text-[13px] text-muted underline underline-offset-2" onClick={() => swapCover({ kind: 'keep' })}>
                  Deshacer
                </button>
              )}
            </div>
          </div>
          <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
            Descripción
            <AutoGrow value={about} minRows={3} maxLength={SONG_MAX.about} onChange={(e) => setAbout(e.target.value)} className={`${fieldClass} leading-relaxed`} placeholder="De qué trata, cómo nació, con quién la grabaste" />
          </label>
          <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
            Link de Studio
            <input
              type="url"
              inputMode="url"
              data-plain
              value={studio}
              maxLength={SONG_MAX.studio}
              onChange={(e) => setStudio(e.target.value)}
              className={fieldClass}
              placeholder="https://…"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
            />
            {studioInvalid && (
              <span className="text-[12px] font-normal" style={{ color: 'var(--danger)' }}>
                Tiene que empezar con https://
              </span>
            )}
          </label>
          </>
          )}
        </div>
        {!online && <p className="m-0 text-[13px] text-muted">Necesitás conexión para guardar canciones.</p>}
        {error && (
          <p role="alert" className="m-0 text-[13px] font-medium" style={{ color: 'var(--danger)' }}>
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <button type="submit" disabled={!ready} className={`${primaryButton} flex-1`}>
            {busy ? (stage ? `Subiendo${stage.of > 1 ? ` ${stage.at} de ${stage.of}` : ''}…${sent > 0 && sent < 1 ? ` ${Math.round(sent * 100)} %` : ''}` : 'Guardando…') : note ? 'Guardar' : 'Crear canción'}
          </button>
          <button type="button" onClick={onClose} className={quietButton}>
            Cancelar
          </button>
        </div>
      </form>
    </Dialog>
  );
}

type CoverChoice = { kind: 'keep' } | { kind: 'remove' } | { kind: 'file'; blob: Blob; url: string };

type ImageChoice = { kind: 'keep' } | { kind: 'remove' } | { kind: 'file'; blob: Blob; url: string } | { kind: 'url'; value: string };

const IMAGE_TOO_LARGE = 'La imagen es demasiado pesada.';

function LinkEditor({ note, online, linkColor, onClose, onSaved, onChanged }: { note: NoteDto } & Omit<EditorProps, 'target'>) {
  const [current, setCurrent] = useState(note);
  const [title, setTitle] = useState(note.link?.title ?? '');
  const [description, setDescription] = useState(note.link?.description ?? '');
  const [text, setText] = useState(note.body);
  const [image, setImage] = useState<ImageChoice>({ kind: 'keep' });
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const latest = useRef(image);
  latest.current = image;

  useEffect(
    () => () => {
      if (latest.current.kind === 'file') URL.revokeObjectURL(latest.current.url);
    },
    [],
  );

  const swap = (next: ImageChoice) => {
    if (image.kind === 'file') URL.revokeObjectURL(image.url);
    setImage(next);
  };

  const url = extractUrls(text)[0] ?? null;
  const body = text.trim();
  const bodyChanged = body !== note.body.trim();
  const shown =
    image.kind === 'file' ? image.url : image.kind === 'url' ? (/^https?:\/\/\S+$/i.test(image.value) ? image.value : null) : image.kind === 'remove' ? null : (current.link?.image ?? null);
  const changed = bodyChanged || title.trim() !== (current.link?.title ?? '') || description.trim() !== (current.link?.description ?? '') || image.kind !== 'keep';
  const ready = online && !busy && !fetching && url !== null && changed;

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      const blob = await prepareImage(file);
      setTyped('');
      swap({ kind: 'file', blob, url: URL.createObjectURL(blob) });
    } catch {
      setError('No se pudo usar esa imagen. Probá con un JPG, PNG o WebP.');
    }
  };

  const refetch = async () => {
    setFetching(true);
    setError(null);
    try {
      const fresh = await api.fetchPreview(note.id, true);
      setCurrent(fresh);
      onChanged(fresh);
      setTitle(fresh.link?.title ?? '');
      setDescription(fresh.link?.description ?? '');
      setTyped('');
      swap({ kind: 'keep' });
    } catch (e) {
      setError(failure(e, 'No se pudo traer la vista previa.'));
    }
    setFetching(false);
  };

  const save = async () => {
    if (!ready) return;
    setBusy(true);
    setError(null);
    let saved: NoteDto;
    try {
      const edit: { title: string; description: string; image?: string | null } = { title: title.trim(), description: description.trim() };
      if (image.kind === 'remove') edit.image = null;
      else if (image.kind === 'url') edit.image = image.value.trim();
      saved = await api.patchLink(note.id, edit, bodyChanged ? body : undefined);
    } catch (e) {
      setError(failure(e, 'No se pudo guardar.'));
      setBusy(false);
      return;
    }
    if (image.kind === 'file') {
      try {
        saved = await api.putImage(saved.id, image.blob);
      } catch (e) {
        onSaved(saved, { created: false, warning: `Se guardó el link, pero la imagen no: ${failure(e, 'falló la subida.', IMAGE_TOO_LARGE).replace(/\.$/, '')}.` });
        return;
      }
    }
    onSaved(saved, { created: false });
  };

  return (
    <Dialog title="Editar link" onClose={onClose} wide lockBackdrop>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <LinkPreviewCard url={null} title={title} description={description} image={shown} caption={url ? undefined : 'sin link'} color={linkColor} className="pointer-events-none" />
        {url && <span className="-mt-2 truncate text-[12px] text-faint">{url}</span>}
        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
          Título
          <input autoFocus data-plain value={title} maxLength={LINK_MAX.title} onChange={(e) => setTitle(e.target.value)} className={fieldClass} placeholder="Título que se ve en la tarjeta" autoComplete="off" />
        </label>
        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
          Descripción
          <textarea data-plain value={description} rows={3} maxLength={LINK_MAX.description} onChange={(e) => setDescription(e.target.value)} className={`${fieldClass} resize-y leading-relaxed`} placeholder="Texto que se ve debajo del título" />
        </label>
        <div className="flex flex-col gap-2">
          <span className="text-[13px] font-medium text-muted">Imagen</span>
          <input
            ref={picker}
            type="file"
            hidden
            accept="image/*"
            aria-label="Archivo de imagen"
            onChange={(e) => {
              void choose(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`${quietButton} gap-2`} disabled={busy} onClick={() => picker.current?.click()}>
              <IconUpload width={16} height={16} />
              {shown ? 'Cambiar imagen' : 'Subir imagen'}
            </button>
            {shown && (
              <button
                type="button"
                className={quietButton}
                disabled={busy}
                onClick={() => {
                  setTyped('');
                  swap({ kind: 'remove' });
                }}
              >
                Quitar imagen
              </button>
            )}
            {image.kind !== 'keep' && (
              <button
                type="button"
                className="text-[13px] text-muted underline underline-offset-2"
                onClick={() => {
                  setTyped('');
                  swap({ kind: 'keep' });
                }}
              >
                Deshacer
              </button>
            )}
          </div>
          <input
            type="url"
            inputMode="url"
            value={typed}
            aria-label="Dirección de la imagen"
            placeholder="O pegá la dirección de una imagen (https://…)"
            autoComplete="off"
            autoCapitalize="none"
            onChange={(e) => {
              setTyped(e.target.value);
              swap(e.target.value.trim() ? { kind: 'url', value: e.target.value.trim() } : { kind: 'keep' });
            }}
            className={fieldClass}
          />
        </div>
        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
          Texto de la nota
          <textarea value={text} rows={3} onChange={(e) => setText(e.target.value)} className={`${fieldClass} resize-y leading-relaxed`} />
          {url === null && <span className="text-[12px] font-normal" style={{ color: 'var(--danger)' }}>Tiene que incluir el link.</span>}
        </label>
        <div className="flex flex-col gap-1.5">
          <button type="button" className={`${quietButton} self-start`} disabled={!online || busy || fetching || bodyChanged || url === null} onClick={() => void refetch()}>
            {fetching ? 'Buscando…' : 'Traer de nuevo desde el sitio'}
          </button>
          <span className="text-[12px] text-faint">{bodyChanged ? 'Guardá primero el cambio del texto.' : 'Reemplaza el título, la descripción y la imagen por los que publica el sitio.'}</span>
        </div>
        {!online && <p className="m-0 text-[13px] text-muted">Necesitás conexión para guardar los cambios.</p>}
        {error && (
          <p role="alert" className="m-0 text-[13px] font-medium" style={{ color: 'var(--danger)' }}>
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <button type="submit" disabled={!ready} className={`${primaryButton} flex-1`}>
            {busy ? (image.kind === 'file' ? 'Subiendo…' : 'Guardando…') : 'Guardar'}
          </button>
          <button type="button" onClick={onClose} className={quietButton}>
            Cancelar
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function NoteEditor(props: EditorProps) {
  const { target } = props;
  if (target.kind === 'song') return <SongEditor {...props} />;
  if (!target.note) return null;
  if (target.kind === 'link') return <LinkEditor key={target.note.id} note={target.note} {...props} />;
  return <PlainEditor note={target.note} online={props.online} onClose={props.onClose} onSaved={props.onSaved} />;
}
