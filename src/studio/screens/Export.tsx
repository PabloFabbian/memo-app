'use client';

import { useEffect, useRef, useState } from 'react';
import type { EditorController, ExportFormat } from '../controller';
import { clockText } from '../engine/timeline';
import { createSong, exportName, memoLink, memoProblem, sendToMemo, type SongRef } from '../memo';
import { DEFAULT_NAME } from '../model';
import type { LibraryState } from '../useMemoLibrary';
import { Wordmark } from '../ui/Wordmark';

interface Props {
  controller: EditorController;
  library: LibraryState;
  onClose: () => void;
}

type Done = { kind: 'memo'; song: SongRef | { id: number; folderId: number | null; title: string }; name: string } | { kind: 'file'; name: string };

const NEW = 'new';

function fileName(project: { name: string; number: number }, format: ExportFormat): string {
  const label = `Maqueta ${project.number}`;
  const base = (project.name === DEFAULT_NAME ? label : `${project.name} - ${label}`).replace(/[\\/:*?"<>|]+/g, '-').slice(0, 90);
  return `${base}.${format}`;
}

function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}

export function Export({ controller, library, onClose }: Props) {
  const project = controller.project;
  const summary = controller.mixSummary();
  const memoReady = library.status === 'ready' && library.library.musicId !== null;
  const [dest, setDest] = useState<'memo' | 'file'>(memoReady ? 'memo' : 'file');
  const [format, setFormat] = useState<ExportFormat>('mp3');
  const [choice, setChoice] = useState<string>(project.memoNoteId !== null ? String(project.memoNoteId) : NEW);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState('');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [done, setDone] = useState<Done | null>(null);
  const chosen = useRef(false);
  const cancelled = useRef(false);
  const alive = useRef(true);
  const primary = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    if (memoReady && !chosen.current) setDest('memo');
  }, [memoReady]);

  const pickDest = (next: 'memo' | 'file') => {
    chosen.current = true;
    setDest(next);
  };

  const songs = library.library.songs;
  const linked = project.memoNoteId !== null ? songs.find((s) => s.id === project.memoNoteId) : undefined;
  const picked = choice === NEW ? null : (songs.find((s) => String(s.id) === choice) ?? null);
  const included = summary.tracks.filter((t) => t.audible && !t.empty).length;
  const anySolo = project.tracks.some((t) => t.solo);
  const empty = summary.seconds <= 0;
  const canRun = !busy && !done && !empty && (dest === 'file' || memoReady);
  const label = exportName(project.number);

  const run = async () => {
    if (!canRun) return;
    cancelled.current = false;
    setBusy(true);
    setError('');
    setProgress(0);
    const split = dest === 'memo' ? 0.65 : 1;
    try {
      setStage(format === 'mp3' ? 'Mezclando las pistas y pasándolas a MP3…' : 'Mezclando las pistas…');
      const mix = await controller.mixTo(format, (f) => alive.current && setProgress(f * split), () => cancelled.current || !alive.current);
      if (!mix || cancelled.current) return;
      if (dest === 'file') {
        const name = fileName(project, format);
        download(mix.blob, name);
        if (alive.current) setDone({ kind: 'file', name });
        return;
      }
      let target: { id: number; folderId: number | null; title: string } | null = picked;
      const musicId = library.library.musicId;
      if (!target && musicId !== null) {
        setStage('Creando la canción en Memo…');
        const title = project.name === DEFAULT_NAME ? `Maqueta ${project.number}` : project.name;
        target = await createSong(title, musicId);
      }
      if (!target) throw new Error('song');
      setStage('Guardando en Memo…');
      await sendToMemo(target.id, mix.blob, mix.seconds, label, (f) => alive.current && setProgress(split + f * (1 - split)));
      controller.link({ id: target.id, title: target.title });
      library.reload();
      if (alive.current) setDone({ kind: 'memo', song: target, name: label });
    } catch (e) {
      if (alive.current) setError(dest === 'memo' ? memoProblem(e) : 'No se pudo armar el archivo. Probá de nuevo.');
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  const runRef = useRef(run);
  runRef.current = run;

  useEffect(() => {
    primary.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (busy) cancelled.current = true;
        else onClose();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'e') {
        event.preventDefault();
        void runRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const percent = Math.round(progress * 100);

  return (
    <div className="st-overlay" role="dialog" aria-modal="true" aria-label="Exportar mezcla">
      <header className="st-head">
        <Wordmark />
        <div className="st-sep" />
        <div className="st-title">
          <span className="st-name" style={{ cursor: 'default' }}>
            {project.name}
          </span>
          <span className="st-meta">
            Maqueta {project.number} · {project.bpm} BPM
          </span>
        </div>
      </header>
      <main className="st-page narrow">
        <section>
          <div className="st-hero">
            <h1>Exportar mezcla</h1>
            <p>{empty ? 'Todavía no hay nada para exportar.' : `${clockText(summary.seconds)} · estéreo · ${included} ${included === 1 ? 'pista' : 'pistas'}`}</p>
          </div>

          <div className="st-group" role="radiogroup" aria-label="Adónde va">
            <h2>Adónde va</h2>
            <button type="button" role="radio" aria-checked={dest === 'memo'} className="st-dest" disabled={busy || !!done || !memoReady} onClick={() => pickDest('memo')}>
              <span className="st-radio">
                <i />
              </span>
              <span className="st-dest-text">
                <strong>Guardar en Memo</strong>
                <span>
                  {!memoReady
                    ? library.status === 'loading'
                      ? 'Conectando con Memo…'
                      : 'Memo no responde por ahora. Podés descargar el archivo y subirlo después.'
                    : linked
                      ? `Queda como un audio nuevo llamado «${label}» en la canción «${linked.title}», junto a su letra y sus acordes. Los audios que ya tiene no se tocan.`
                      : `Queda como un audio nuevo llamado «${label}», junto a la letra y los acordes de la canción. Los audios que ya tenga no se tocan.`}
                </span>
                {memoReady && dest === 'memo' && !linked && (
                  <select
                    className="st-select"
                    aria-label="Canción de Memo"
                    value={choice}
                    disabled={busy || !!done}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setChoice(e.target.value)}
                  >
                    <option value={NEW}>Crear una canción nueva en Música</option>
                    {songs.map((song) => (
                      <option key={song.id} value={song.id}>
                        {song.album ? `${song.title} · ${song.album}` : song.title}
                      </option>
                    ))}
                  </select>
                )}
              </span>
            </button>
            <button type="button" role="radio" aria-checked={dest === 'file'} className="st-dest" disabled={busy || !!done} onClick={() => pickDest('file')}>
              <span className="st-radio">
                <i />
              </span>
              <span className="st-dest-text">
                <strong>Descargar un archivo</strong>
                <span>Un archivo de audio en tu compu, para pasarlo o guardarlo donde quieras.</span>
              </span>
            </button>
          </div>

          <div className="st-group" role="radiogroup" aria-label="Formato">
            <h2>Formato</h2>
            <div className="st-formats">
              <button type="button" role="radio" aria-checked={format === 'mp3'} className="st-format" disabled={busy || !!done} onClick={() => setFormat('mp3')}>
                MP3 <span>liviano</span>
              </button>
              <button type="button" role="radio" aria-checked={format === 'wav'} className="st-format" disabled={busy || !!done} onClick={() => setFormat('wav')}>
                WAV <span>calidad máxima</span>
              </button>
            </div>
          </div>

          <div className="st-group">
            <h2>Qué entra en la mezcla</h2>
            <div className="st-list">
              {summary.tracks.map(({ track, audible, empty: none }, i) => (
                <div key={track.id} data-off={!audible || none}>
                  <span className="st-num">{i + 1}</span>
                  <strong>{track.name}</strong>
                  <span>{none ? 'Sin tomas' : audible ? 'Entra' : anySolo && !track.solo ? 'No entra, hay otra en solo' : 'Silenciada, no entra'}</span>
                </div>
              ))}
            </div>
          </div>

          {busy && (
            <div className="st-progress">
              <div>
                <span>{stage}</span>
                <span>{percent}%</span>
              </div>
              <div className="st-track" role="progressbar" aria-label="Progreso de la mezcla" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
                <i style={{ width: `${percent}%` }} />
              </div>
            </div>
          )}

          {error && (
            <p className="st-note warn" role="alert">
              {error}
            </p>
          )}

          {done && (
            <div className="st-done" role="status">
              <strong>{done.kind === 'memo' ? `Listo: «${done.name}» ya está en «${done.song.title}».` : `Listo: se descargó «${done.name}».`}</strong>
              <div className="st-actions">
                {done.kind === 'memo' && (
                  <a className="st-cta" href={memoLink(done.song)} target="_blank" rel="noreferrer">
                    Abrir en Memo
                  </a>
                )}
                <button type="button" className="st-cta" onClick={onClose}>
                  Volver al editor
                </button>
              </div>
            </div>
          )}

          {!done && (
            <div className="st-actions end">
              <button type="button" className="st-cta big" onClick={() => (busy ? (cancelled.current = true) : onClose())}>
                Cancelar
                <kbd>Esc</kbd>
              </button>
              <button ref={primary} type="button" className="st-cta acc big" disabled={!canRun} onClick={() => void run()}>
                {dest === 'memo' ? 'Guardar en Memo' : 'Descargar el archivo'}
                <kbd>Ctrl E</kbd>
              </button>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
