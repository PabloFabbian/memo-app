'use client';

import type { LibraryState } from '../useMemoLibrary';
import { memoLink } from '../memo';
import type { Project } from '../model';

interface Props {
  project: Project;
  library: LibraryState;
  onPick: () => void;
}

export function Aside({ project, library, onPick }: Props) {
  const song = project.memoNoteId === null ? null : (library.library.songs.find((s) => s.id === project.memoNoteId) ?? null);
  const body = (() => {
    if (project.memoNoteId === null) {
      return (
        <div className="st-empty">
          <p>Esta maqueta todavía no tiene canción. Si la unís a una de Memo, ves su letra y sus acordes mientras grabás.</p>
          <button type="button" className="st-btn" onClick={onPick} disabled={library.status === 'error'}>
            Elegir una canción
          </button>
          {library.status === 'error' && <p>No pudimos hablar con Memo. Revisá la conexión.</p>}
        </div>
      );
    }
    if (!song) {
      return (
        <div className="st-empty">
          <p>{library.status === 'loading' ? 'Buscando la canción…' : `No encontramos «${project.memoTitle}» en Memo.`}</p>
          {library.status !== 'loading' && (
            <button type="button" className="st-btn" onClick={onPick}>
              Elegir otra canción
            </button>
          )}
        </div>
      );
    }
    return (
      <>
        <div className="st-song">{song.album ? `${song.title} · ${song.album}` : song.title}</div>
        {song.chords.length > 0 && (
          <div className="st-progression">
            <h3>Acordes</h3>
            {song.chords.map((row, i) => (
              <div key={i}>
                {row.map((chord, k) => (
                  <span key={k}>{chord}</span>
                ))}
              </div>
            ))}
          </div>
        )}
        {song.lyrics.some((line) => line.trim() !== '') ? (
          <div className="st-lyrics">
            <h3>Letra</h3>
            {song.lyrics.map((line, i) => (
              <p key={i}>{line}</p>
            ))}
          </div>
        ) : (
          <p className="st-song">Esta canción todavía no tiene letra.</p>
        )}
      </>
    );
  })();

  return (
    <aside className="st-aside" aria-label="Letra y acordes">
      <div className="st-aside-head">
        <h2>Letra y acordes</h2>
        {song ? (
          <a href={memoLink(song)} target="_blank" rel="noreferrer">
            Abrir en Memo
          </a>
        ) : project.memoNoteId !== null ? (
          <button type="button" onClick={onPick}>
            Cambiar
          </button>
        ) : null}
      </div>
      {body}
      {song && (
        <button type="button" className="st-ghost" onClick={onPick}>
          Cambiar de canción
        </button>
      )}
    </aside>
  );
}
