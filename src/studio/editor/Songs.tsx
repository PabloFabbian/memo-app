'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { normalize } from '@/lib/text';
import type { SongRef } from '../memo';
import type { LibraryState } from '../useMemoLibrary';

interface Props {
  library: LibraryState;
  current: number | null;
  onPick: (song: SongRef | null) => void;
  onClose: () => void;
}

export function Songs({ library, current, onPick, onClose }: Props) {
  const [query, setQuery] = useState('');
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    field.current?.focus();
  }, []);
  const shown = useMemo(() => {
    const q = normalize(query).trim();
    const all = library.library.songs;
    return q ? all.filter((s) => normalize(`${s.title} ${s.album}`).includes(q)) : all;
  }, [library.library.songs, query]);

  return (
    <div
      className="st-modal"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="st-sheet" role="dialog" aria-modal="true" aria-label="Elegir una canción de Memo">
        <h2>Elegir una canción</h2>
        <input ref={field} className="st-edit" type="search" placeholder="Buscar por título" aria-label="Buscar canción" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="st-songs">
          {library.status === 'loading' && <p className="st-note">Cargando tus canciones…</p>}
          {library.status === 'error' && <p className="st-note warn">No pudimos cargar las canciones de Memo.</p>}
          {library.status === 'ready' && shown.length === 0 && <p className="st-note">{query ? 'Ninguna canción coincide.' : 'Todavía no tenés canciones en Música.'}</p>}
          {shown.map((song) => (
            <button key={song.id} type="button" aria-current={song.id === current} onClick={() => onPick(song)}>
              {song.title}
              {song.album && <small>{song.album}</small>}
            </button>
          ))}
        </div>
        <div className="st-actions end">
          {current !== null && (
            <button type="button" className="st-cta" onClick={() => onPick(null)}>
              Quitar la canción
            </button>
          )}
          <button type="button" className="st-cta" onClick={onClose}>
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
