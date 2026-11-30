'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import * as api from '@/lib/client/api';
import { ApiError, NetworkError } from '@/lib/client/api';
import { newClientId } from '@/lib/client/storage';
import { prepareImage } from '@/lib/client/image';
import type { EditorKind } from '@/lib/editor';
import { LINK_MAX } from '@/lib/linkmeta';
import { AUDIO_MAX_BYTES, AUDIO_MAX_LABEL, cleanSong, isEmptySong, songOfNote } from '@/lib/song';
import { extractUrls } from '@/lib/text';
import { formatDuration } from '@/lib/time';
import type { NoteDto } from '@/lib/types';
import { Dialog, fieldClass, primaryButton, quietButton } from './Dialog';
import { IconMic, IconStop, IconUpload } from './icons';
import { LinkPreviewCard } from './LinkPreviewCard';

export interface EditorTarget {
  note: NoteDto | null;
  kind: EditorKind;
  folderId: number | null;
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

const MAX_RECORD_SECONDS = 480;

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

const megabytes = (bytes: number) => (bytes < 1048576 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1048576).toLocaleString('es-AR', { maximumFractionDigits: 1 })} MB`);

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

type AudioChoice = { kind: 'keep' } | { kind: 'remove' } | { kind: 'new'; blob: Blob; seconds: number | null; url: string };

const EXTENSIONS: Record<string, string> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  webm: 'audio/webm',
  flac: 'audio/flac',
  '3gp': 'audio/3gpp',
};

function audioType(file: File): string | null {
  const declared = file.type.toLowerCase();
  if (declared.startsWith('audio/') || declared === 'video/webm' || declared === 'video/mp4') return declared;
  return EXTENSIONS[file.name.split('.').pop()?.toLowerCase() ?? ''] ?? null;
}

function durationOf(url: string): Promise<number | null> {
  return new Promise((resolve) => {
    const probe = new Audio();
    const finish = (value: number | null) => {
      clearTimeout(timer);
      probe.removeAttribute('src');
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), 3000);
    probe.preload = 'metadata';
    probe.onloadedmetadata = () => finish(Number.isFinite(probe.duration) && probe.duration > 0 ? Math.round(probe.duration) : null);
    probe.onerror = () => finish(null);
    probe.src = url;
  });
}

function AudioField({ note, value, onChange, disabled }: { note: NoteDto | null; value: AudioChoice; onChange: (next: AudioChoice) => void; disabled: boolean }) {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const session = useRef<{ recorder: MediaRecorder; stream: MediaStream } | null>(null);
  const alive = useRef(true);
  const latest = useRef(value);
  latest.current = value;

  const swap = (next: AudioChoice) => {
    if (value.kind === 'new') URL.revokeObjectURL(value.url);
    onChange(next);
  };

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      const live = session.current;
      if (live && live.recorder.state === 'recording') live.recorder.stop();
      live?.stream.getTracks().forEach((t) => t.stop());
      if (latest.current.kind === 'new') URL.revokeObjectURL(latest.current.url);
    };
  }, []);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    const type = audioType(file);
    if (!type) return setError('Elegí un archivo de audio (mp3, m4a, wav, ogg…).');
    if (file.size > AUDIO_MAX_BYTES) return setError(`El archivo pesa ${megabytes(file.size)} y el máximo es ${AUDIO_MAX_LABEL}.`);
    const blob = file.slice(0, file.size, type);
    const url = URL.createObjectURL(blob);
    const seconds = await durationOf(url);
    if (!alive.current) return URL.revokeObjectURL(url);
    swap({ kind: 'new', blob, seconds, url });
  };

  const start = async () => {
    setError(null);
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) return setError('Este navegador no permite grabar. Podés subir un archivo.');
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      return setError('No se pudo usar el micrófono. Revisá el permiso del navegador.');
    }
    if (!alive.current) return stream.getTracks().forEach((t) => t.stop());
    const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'].find((m) => MediaRecorder.isTypeSupported(m));
    const recorder = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 48000 });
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
      swap({ kind: 'new', blob, seconds: Math.max(1, Math.round((Date.now() - started) / 1000)), url: URL.createObjectURL(blob) });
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

  const existing = note?.hasAudio ?? false;
  const heard = value.kind === 'keep' && existing;
  const tools = (
    <div className="flex flex-wrap gap-2">
      <button type="button" className={`${quietButton} gap-2`} disabled={disabled} onClick={() => void start()}>
        <IconMic width={16} height={16} />
        {heard || value.kind === 'new' ? 'Grabar de nuevo' : 'Grabar'}
      </button>
      <button type="button" className={`${quietButton} gap-2`} disabled={disabled} onClick={() => picker.current?.click()}>
        <IconUpload width={16} height={16} />
        {heard || value.kind === 'new' ? 'Reemplazar archivo' : 'Subir archivo'}
      </button>
      {(heard || value.kind === 'new') && (
        <button type="button" className={quietButton} disabled={disabled} onClick={() => swap(existing ? { kind: 'remove' } : { kind: 'keep' })}>
          Quitar audio
        </button>
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      <input
        ref={picker}
        type="file"
        hidden
        accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg,.oga,.opus,.flac,.webm"
        aria-label="Archivo de audio"
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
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
      ) : value.kind === 'new' ? (
        <>
          <audio controls src={value.url} aria-label="Audio nuevo" className="h-10 w-full" />
          <span className="text-[13px] text-muted">
            Nuevo{value.seconds !== null ? ` · ${formatDuration(value.seconds)}` : ''} · {megabytes(value.blob.size)} · se sube al guardar
          </span>
          {tools}
        </>
      ) : heard && note ? (
        <>
          <audio controls preload="none" src={`/api/audio/${note.id}?v=${encodeURIComponent(note.updatedAt)}`} aria-label="Audio guardado" className="h-10 w-full" />
          {tools}
        </>
      ) : (
        <>
          <p className="m-0 text-[13px] text-muted">{value.kind === 'remove' ? 'El audio se quita al guardar.' : 'Todavía no hay audio.'}</p>
          {tools}
        </>
      )}
      {value.kind === 'remove' && !recording && existing && (
        <button type="button" className="self-start text-[13px] text-muted underline underline-offset-2" onClick={() => swap({ kind: 'keep' })}>
          Deshacer quitar
        </button>
      )}
      {error && (
        <p role="alert" className="m-0 text-[13px] font-medium" style={{ color: 'var(--danger)' }}>
          {error}
        </p>
      )}
      <span className="text-[12px] text-faint">Hasta {AUDIO_MAX_LABEL} por canción. Los audios quedan guardados en tu base de datos.</span>
    </div>
  );
}

function SongEditor({ target, online, onClose, onSaved }: EditorProps) {
  const note = target.note;
  const initial = useMemo(() => (note ? songOfNote(note) : { title: '', chords: '', lyrics: '' }), [note]);
  const [title, setTitle] = useState(initial.title);
  const [lyrics, setLyrics] = useState(initial.lyrics);
  const [chords, setChords] = useState(initial.chords);
  const [audio, setAudio] = useState<AudioChoice>({ kind: 'keep' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const draft = cleanSong({ title, lyrics, chords });
  const changed = !note || draft.title !== initial.title || draft.lyrics !== initial.lyrics || draft.chords !== initial.chords || audio.kind !== 'keep';
  const ready = online && !busy && !isEmptySong(draft) && changed;

  const save = async () => {
    if (!ready) return;
    setBusy(true);
    setError(null);
    let saved: NoteDto;
    try {
      if (note) {
        saved = await api.patchSong(note.id, draft);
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
    const created = !note;
    try {
      if (audio.kind === 'new') saved = await api.putAudio(saved.id, audio.blob, audio.seconds);
      else if (audio.kind === 'remove' && saved.hasAudio) saved = await api.deleteAudio(saved.id);
    } catch (e) {
      onSaved(saved, { created, warning: `Se guardó la canción, pero el audio no: ${failure(e, 'falló la subida.').replace(/\.$/, '')}.` });
      return;
    }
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
          <textarea
            value={lyrics}
            rows={Math.min(16, Math.max(8, lyrics.split('\n').length + 1))}
            onChange={(e) => setLyrics(e.target.value)}
            className={`${fieldClass} resize-y leading-relaxed`}
            placeholder="Escribí o pegá la letra"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
          Acordes
          <textarea
            value={chords}
            data-plain
            rows={Math.min(6, Math.max(2, chords.split('\n').length))}
            onChange={(e) => setChords(e.target.value)}
            className={`${fieldClass} resize-y leading-relaxed`}
            placeholder="Am  F  C  G"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
          />
          <span className="text-[12px] font-normal text-faint">Separalos con espacios. Una línea por parte si querés.</span>
        </label>
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-muted">Audio</span>
          <AudioField note={note} value={audio} onChange={setAudio} disabled={busy} />
        </div>
        {!online && <p className="m-0 text-[13px] text-muted">Necesitás conexión para guardar canciones.</p>}
        {error && (
          <p role="alert" className="m-0 text-[13px] font-medium" style={{ color: 'var(--danger)' }}>
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <button type="submit" disabled={!ready} className={`${primaryButton} flex-1`}>
            {busy ? (audio.kind === 'new' ? 'Subiendo…' : 'Guardando…') : note ? 'Guardar' : 'Crear canción'}
          </button>
          <button type="button" onClick={onClose} className={quietButton}>
            Cancelar
          </button>
        </div>
      </form>
    </Dialog>
  );
}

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
