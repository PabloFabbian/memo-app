'use client';

import { useEffect, useState } from 'react';
import * as api from '@/lib/client/api';
import { shortWhen } from '@/lib/time';
import type { FolderDto, NoteDto } from '@/lib/types';
import { Dialog, fieldClass } from './Dialog';
import { noteTitle } from './LinkedNotes';

const PAGE = 30;

export interface LinkPickerProps {
  target: string;
  exclude: number[];
  folders: FolderDto[];
  now: Date;
  onPick: (note: NoteDto) => void;
  onClose: () => void;
}

type State = { kind: 'loading' } | { kind: 'ready'; notes: NoteDto[] } | { kind: 'error' };

export function LinkPicker(p: LinkPickerProps) {
  const [q, setQ] = useState('');
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    let alive = true;
    const timer = setTimeout(
      () => {
        api
          .fetchNotes({ folderId: null, filter: null, q: q.trim(), limit: PAGE })
          .then((page) => alive && setState({ kind: 'ready', notes: page.notes }))
          .catch(() => alive && setState({ kind: 'error' }));
      },
      q.trim() === '' ? 0 : 250,
    );
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [q]);

  const notes = state.kind === 'ready' ? state.notes.filter((n) => !p.exclude.includes(n.id)) : [];
  const folderName = (n: NoteDto) => p.folders.find((f) => f.id === n.folderId)?.name ?? 'Sin carpeta';

  return (
    <Dialog title="Vincular nota" onClose={p.onClose} wide>
      <div className="flex flex-col gap-4">
        <p className="m-0 text-[14px] leading-snug text-muted">Se vincula a «{p.target}». Podés elegir una nota de cualquier carpeta.</p>
        <input autoFocus type="search" value={q} autoComplete="off" aria-label="Buscar nota para vincular" placeholder="Buscar en todas tus notas" onChange={(e) => setQ(e.target.value)} className={fieldClass} />
        <div role="status" aria-live="polite" className="min-h-5 text-[13px] text-muted">
          {state.kind === 'loading' ? 'Buscando…' : state.kind === 'error' ? 'No se pudo buscar. Revisá la conexión.' : notes.length === 0 ? 'No hay notas para vincular.' : q.trim() ? `${notes.length} ${notes.length === 1 ? 'resultado' : 'resultados'}` : 'Recientes'}
        </div>
        <ul className="m-0 flex max-h-[46dvh] list-none flex-col overflow-y-auto p-0">
          {notes.map((n) => (
            <li key={n.id} className="border-b border-line last:border-b-0">
              <button type="button" className="flex min-h-12 w-full flex-col items-start gap-0.5 rounded-[var(--rc)] px-2 py-2.5 text-left hover:bg-surface" onClick={() => p.onPick(n)}>
                <span className="w-full truncate text-[15px] font-medium">{noteTitle(n)}</span>
                <span className="text-[13px] text-muted">
                  {folderName(n)} · {shortWhen(new Date(n.createdAt), p.now)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  );
}
