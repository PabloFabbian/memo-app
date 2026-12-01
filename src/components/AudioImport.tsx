'use client';

import { useEffect, useRef, useState } from 'react';
import { AUDIO_ACCEPT, audioTypeOf, titleFromFileName } from '@/lib/audioFile';
import { AUDIO_NAME_MAX, audioCount, cleanAudioName } from '@/lib/audios';
import * as api from '@/lib/client/api';
import { ApiError } from '@/lib/client/api';
import { audioFailure, durationOf, megabytes } from '@/lib/client/audio';
import { newClientId } from '@/lib/client/storage';
import { AUDIO_MAX_BYTES, AUDIO_MAX_LABEL, SONG_MAX, cleanSong, songOfNote, songTitle } from '@/lib/song';
import { formatDuration } from '@/lib/time';
import type { NoteDto } from '@/lib/types';
import { Dialog, fieldClass, primaryButton, quietButton } from './Dialog';
import { IconCheck, IconClose, IconPlus, IconUpload } from './icons';

export interface AudioImportResult {
  created: NoteDto[];
  updated: NoteDto[];
  skipped: number;
}

interface Item {
  key: number;
  file: File;
  type: string | null;
  title: string;
  audioName: string;
  target: 'new' | number;
  seconds: number | null;
  probed: boolean;
  state: 'ready' | 'sending' | 'done' | 'error';
  progress: number;
  error: string | null;
  note: NoteDto | null;
  invalid: string | null;
}

function makeItem(file: File, key: number): Item {
  const type = audioTypeOf(file);
  const invalid = !type ? 'No parece un archivo de audio.' : file.size === 0 ? 'El archivo está vacío.' : file.size > AUDIO_MAX_BYTES ? `Pesa ${megabytes(file.size)} y el máximo es ${AUDIO_MAX_LABEL}.` : null;
  return { key, file, type, title: titleFromFileName(file.name), audioName: titleFromFileName(file.name).slice(0, AUDIO_NAME_MAX).trim(), target: 'new', seconds: null, probed: invalid !== null, state: 'ready', progress: 0, error: null, note: null, invalid };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

interface Props {
  appName: string;
  files: File[];
  folderId: number | null;
  online: boolean;
  onClose: () => void;
  onDone: (result: AudioImportResult) => void;
}

export function AudioImportDialog({ appName, files, folderId, online, onClose, onDone }: Props) {
  const [items, setItems] = useState<Item[]>(() => files.map((file, i) => makeItem(file, i + 1)));
  const [songs, setSongs] = useState<NoteDto[]>([]);
  const [busy, setBusy] = useState(false);
  const itemsRef = useRef(items);
  const nextKey = useRef(files.length + 1);
  const alive = useRef(true);
  const probing = useRef(false);
  const picker = useRef<HTMLInputElement>(null);

  const mutate = (change: (list: Item[]) => Item[]) => {
    const next = change(itemsRef.current);
    itemsRef.current = next;
    setItems(next);
  };

  const patch = (key: number, fields: Partial<Item>) => mutate((list) => list.map((item) => (item.key === key ? { ...item, ...fields } : item)));

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    if (folderId === null) return;
    api
      .fetchNotes({ folderId, filter: null, q: '', limit: 100 })
      .then((page) => {
        if (alive.current) setSongs(page.notes);
      })
      .catch(() => {});
  }, [folderId]);

  useEffect(() => {
    if (probing.current) return;
    probing.current = true;
    void (async () => {
      try {
        for (;;) {
          const todo = itemsRef.current.find((item) => !item.probed);
          if (!todo || !alive.current) break;
          patch(todo.key, { probed: true });
          const url = URL.createObjectURL(todo.file);
          const seconds = await durationOf(url);
          URL.revokeObjectURL(url);
          if (seconds !== null) patch(todo.key, { seconds });
        }
      } finally {
        probing.current = false;
      }
    })();
  }, [items.length]);

  const add = (list: FileList | null) => {
    const picked = Array.from(list ?? []);
    if (picked.length === 0) return;
    mutate((current) => [...current, ...picked.map((file) => makeItem(file, nextKey.current++))]);
  };

  const run = async () => {
    if (busy || !online) return;
    setBusy(true);
    for (const start of itemsRef.current) {
      if (start.state === 'done' || start.invalid) continue;
      const key = start.key;
      patch(key, { state: 'sending', progress: 0, error: null });
      try {
        const item = itemsRef.current.find((i) => i.key === key) ?? start;
        let id = item.target === 'new' ? (item.note?.id ?? null) : item.target;
        if (id === null) {
          const title = item.title.trim() || titleFromFileName(item.file.name) || 'Audio sin título';
          const result = await api.postSong({ clientId: newClientId(), folderId, createdAt: new Date().toISOString(), song: cleanSong({ title, lyrics: '', chords: '' }) });
          if (!result.note) throw new ApiError(423, 'locked');
          id = result.note.id;
          patch(key, { note: result.note });
        }
        const blob = item.file.slice(0, item.file.size, item.type ?? 'audio/mpeg');
        const note = await api.putAudio(id, blob, item.seconds, item.target === 'new' ? '' : cleanAudioName(item.audioName), (fraction) => patch(key, { progress: fraction }));
        patch(key, { state: 'done', progress: 1, note });
      } catch (e) {
        patch(key, { state: 'error', error: audioFailure(e, 'No se pudo subir.') });
      }
    }
    const all = itemsRef.current;
    const failed = all.some((item) => item.state === 'error');
    onDone({
      created: all.filter((item) => item.target === 'new' && item.note !== null).map((item) => item.note as NoteDto),
      updated: all.filter((item) => item.target !== 'new' && item.state === 'done' && item.note !== null).map((item) => item.note as NoteDto),
      skipped: all.filter((item) => item.invalid !== null).length,
    });
    if (!alive.current) return;
    setBusy(false);
    if (!failed) onClose();
  };

  const valid = items.filter((item) => item.invalid === null);
  const pending = valid.filter((item) => item.state !== 'done');
  const failed = valid.some((item) => item.state === 'error');
  const position = valid.filter((item) => item.state === 'done' || item.state === 'sending').length;
  const options = songs.map((note, i) => ({ id: note.id, label: songTitle(songOfNote(note), i), count: note.audios.length }));

  const submitLabel = busy ? `Subiendo ${position} de ${valid.length}…` : failed ? `Reintentar ${plural(pending.length, 'audio', 'audios')}` : `Subir ${plural(pending.length, 'audio', 'audios')}`;

  return (
    <Dialog title="Subir audios" onClose={onClose} wide lockBackdrop busy={busy}>
      <div className="flex flex-col gap-4">
        <input
          ref={picker}
          type="file"
          hidden
          multiple
          accept={AUDIO_ACCEPT}
          aria-label="Archivos de audio"
          onChange={(e) => {
            add(e.target.files);
            e.target.value = '';
          }}
        />

        {items.length === 0 ? (
          <div className="flex flex-col gap-3">
            <p className="m-0 text-[14px] leading-snug text-muted">Elegí uno o varios audios (hasta {AUDIO_MAX_LABEL} cada uno). Cada uno se guarda como una canción nueva, o se suma como otro audio de una que ya tengas.</p>
            <button type="button" className={`${primaryButton} gap-2 self-start`} onClick={() => picker.current?.click()}>
              <IconUpload width={16} height={16} />
              Elegir archivos
            </button>
          </div>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {items.map((item) => {
              const percent = Math.round(item.progress * 100);
              const locked = busy || item.note !== null || item.state === 'done';
              const target = options.find((o) => o.id === item.target);
              return (
                <li key={item.key} className="flex flex-col gap-3 rounded-[var(--r)] border border-line p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate text-[14px] font-medium">{item.file.name}</span>
                      <span className="text-[12px] text-muted">{[megabytes(item.file.size), item.seconds !== null ? formatDuration(item.seconds) : null].filter(Boolean).join(' · ')}</span>
                    </div>
                    {item.state !== 'done' && !busy && (
                      <button type="button" aria-label={`Quitar ${item.file.name}`} className="-mt-1 -mr-2 grid h-9 w-9 flex-none place-items-center rounded-full text-muted hover:bg-surface" onClick={() => mutate((list) => list.filter((i) => i.key !== item.key))}>
                        <IconClose width={16} height={16} />
                      </button>
                    )}
                  </div>

                  {item.invalid ? (
                    <p role="alert" className="m-0 text-[13px] font-medium" style={{ color: 'var(--danger)' }}>
                      {item.invalid}
                    </p>
                  ) : (
                    <>
                      <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
                        Guardar en
                        <select value={String(item.target)} disabled={locked} onChange={(e) => patch(item.key, { target: e.target.value === 'new' ? 'new' : Number(e.target.value) })} className={fieldClass}>
                          <option value="new">Canción nueva</option>
                          {options.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.label}
                              {o.count > 0 ? ` (${audioCount(o.count)})` : ''}
                            </option>
                          ))}
                        </select>
                      </label>
                      {item.target === 'new' ? (
                        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
                          Nombre
                          <input data-plain value={item.title} disabled={locked} maxLength={SONG_MAX.title} autoComplete="off" onChange={(e) => patch(item.key, { title: e.target.value })} className={fieldClass} placeholder="Nombre de la canción" />
                        </label>
                      ) : (
                        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
                          Nombre del audio
                          <input data-plain value={item.audioName} disabled={locked} maxLength={AUDIO_NAME_MAX} autoComplete="off" onChange={(e) => patch(item.key, { audioName: e.target.value })} className={fieldClass} placeholder={target ? `Otro audio de «${target.label}»` : 'Nombre del audio'} />
                        </label>
                      )}
                      {item.state === 'sending' && (
                        <div className="flex flex-col gap-1.5">
                          <div role="progressbar" aria-label="Progreso de subida" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-1.5 overflow-hidden rounded-full bg-surface">
                            <div className="h-full rounded-full bg-btn transition-[width] duration-300" style={{ width: `${Math.max(4, percent)}%` }} />
                          </div>
                          <span className="text-[12px] text-muted">Subiendo… {percent > 0 && percent < 100 ? `${percent} %` : ''}</span>
                        </div>
                      )}
                      {item.state === 'done' && (
                        <span className="inline-flex items-center gap-1.5 text-[13px] font-medium">
                          <IconCheck width={16} height={16} />
                          Listo
                        </span>
                      )}
                      {item.state === 'error' && (
                        <p role="alert" className="m-0 text-[13px] font-medium" style={{ color: 'var(--danger)' }}>
                          {item.error}
                        </p>
                      )}
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <div className={`hidden flex-col gap-1.5 rounded-lg bg-surface px-3.5 py-3 text-[13px] leading-snug text-muted ${items.length === 0 ? 'pointer-coarse:flex' : ''}`}>
          <span>
            <b className="font-semibold text-fg">En el celular:</b> al elegir archivos buscá «Audio» o «Archivos» y marcá tus grabaciones (podés elegir varias). No uses «Grabadora»: solo sirve para grabar de nuevo.
          </span>
          <span>También podés abrir una grabación en la app Grabadora, tocar «Compartir» y elegir {appName} (si instalaste la app en el celular).</span>
        </div>

        {!online && <p className="m-0 text-[13px] text-muted">Necesitás conexión para subir audios.</p>}

        <div className="sticky bottom-0 -mx-5 -mb-4 flex flex-wrap gap-2 border-t border-line bg-bg px-5 py-3">
          {pending.length > 0 && (
            <button type="button" className={`${primaryButton} w-full whitespace-nowrap sm:w-auto sm:flex-1`} disabled={busy || !online} onClick={() => void run()}>
              {submitLabel}
            </button>
          )}
          {items.length > 0 && (
            <button type="button" className={`${quietButton} gap-2`} disabled={busy} onClick={() => picker.current?.click()}>
              <IconPlus width={16} height={16} />
              Agregar más
            </button>
          )}
          <button type="button" className={quietButton} disabled={busy} onClick={onClose}>
            {pending.length === 0 && items.length > 0 ? 'Cerrar' : 'Cancelar'}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
