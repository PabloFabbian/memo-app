'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import * as api from '@/lib/client/api';
import { ApiError, NetworkError } from '@/lib/client/api';
import { newClientId } from '@/lib/client/storage';
import { stripMarks } from '@/lib/format';
import { shortWhen } from '@/lib/time';
import type { FolderDto, NoteDto } from '@/lib/types';
import { fieldClass } from './Dialog';
import { IconCheck, IconClose, IconCopy, IconPencil, IconTrash } from './icons';
import { Rich } from './Rich';

interface BarrasPanelProps {
  folder: FolderDto;
  online: boolean;
  now: Date;
  queued: string[];
  onAdd: (folderId: number, body: string) => void;
  onToast: (message: string, undo?: () => void) => void;
  onChanged: () => void;
  onClose: () => void;
}

const PAGE = 100;
const newest = (a: NoteDto, b: NoteDto) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id;

function Tool({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick} className="grid h-9 w-9 flex-none place-items-center rounded-full text-faint hover:bg-surface hover:text-fg disabled:opacity-40">
      {children}
    </button>
  );
}

export function BarrasPanel({ folder, online, now, queued, onAdd, onToast, onChanged, onClose }: BarrasPanelProps) {
  const [items, setItems] = useState<NoteDto[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ id: number; text: string } | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const alive = useRef(true);
  const serial = useRef(0);

  useEffect(() => {
    alive.current = true;
    if (window.matchMedia('(min-width: 768px)').matches) field.current?.focus();
    return () => {
      alive.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    const mine = ++serial.current;
    try {
      const page = await api.fetchNotes({ folderId: folder.id, filter: null, q: '', limit: PAGE });
      if (!alive.current || mine !== serial.current) return;
      setItems(page.notes);
      setNext(page.next);
      setFailed(false);
    } catch {
      if (alive.current && mine === serial.current) setFailed(true);
    }
  }, [folder.id]);

  useEffect(() => {
    void load();
  }, [load, online, queued.length, folder.count]);

  const more = async () => {
    if (!next) return;
    try {
      const page = await api.fetchNotes({ folderId: folder.id, filter: null, q: '', cursor: next, limit: PAGE });
      if (!alive.current) return;
      setItems((prev) => [...(prev ?? []), ...page.notes.filter((n) => !prev?.some((p) => p.id === n.id))]);
      setNext(page.next);
    } catch {
      onToast('No se pudo cargar más.');
    }
  };

  const add = async () => {
    const body = draft.trim();
    if (!body || busy) return;
    setDraft('');
    field.current?.focus();
    if (!online) return onAdd(folder.id, body);
    setBusy(true);
    try {
      const { note } = await api.postNote({ clientId: newClientId(), body, folderId: folder.id, createdAt: new Date().toISOString() });
      if (note && alive.current) setItems((prev) => [note, ...(prev ?? []).filter((n) => n.id !== note.id)]);
      onChanged();
    } catch (e) {
      if (e instanceof NetworkError || (e instanceof ApiError && e.status >= 500)) onAdd(folder.id, body);
      else {
        setDraft(body);
        onToast('No se pudo guardar la barra.');
      }
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  const save = async () => {
    if (!editing) return;
    const body = editing.text.trim();
    const target = items?.find((n) => n.id === editing.id);
    if (!target || !body || body === target.body) return setEditing(null);
    try {
      const updated = await api.patchNote(editing.id, { body });
      if (!alive.current) return;
      setItems((prev) => prev?.map((n) => (n.id === updated.id ? updated : n)) ?? prev);
      setEditing(null);
    } catch {
      onToast('No se pudo guardar el cambio.');
    }
  };

  const restore = async (note: NoteDto) => {
    try {
      const back = await api.restoreNote(note.id);
      if (alive.current) setItems((prev) => (prev ? [...prev.filter((n) => n.id !== back.id), back].sort(newest) : prev));
      onChanged();
    } catch {
      onToast('Ya no se puede restaurar.');
    }
  };

  const remove = async (note: NoteDto) => {
    try {
      await api.removeNote(note.id);
    } catch {
      return onToast('No se pudo borrar la barra.');
    }
    if (alive.current) setItems((prev) => prev?.filter((n) => n.id !== note.id) ?? prev);
    onChanged();
    onToast('Barra borrada.', () => void restore(note));
  };

  const copy = async (note: NoteDto) => {
    try {
      await navigator.clipboard.writeText(stripMarks(note.body));
      setCopied(note.id);
      setTimeout(() => setCopied((c) => (c === note.id ? null : c)), 1600);
    } catch {
      onToast('No se pudo copiar.');
    }
  };

  const empty = items !== null && items.length === 0 && queued.length === 0;

  return (
    <aside
      id="barras-panel"
      aria-label="Barras sueltas"
      className="flex max-h-[min(55dvh,28rem)] min-w-0 flex-col overflow-hidden rounded-[var(--r)] border border-line-strong bg-bg shadow-[0_8px_30px_rgba(0,0,0,0.12)] @4xl:max-h-[calc(100dvh-3rem)]"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !editing) onClose();
      }}
    >
      <header className="tint flex flex-none items-center justify-between gap-3 px-4 py-3">
        <div className="flex min-w-0 flex-col">
          <h2 className="text-[17px] leading-tight font-bold tracking-tight">Barras sueltas</h2>
          <span className="text-[13px] text-muted">{items === null ? 'Cargando…' : `${items.length + queued.length} ${items.length + queued.length === 1 ? 'barra' : 'barras'}`}</span>
        </div>
        <button type="button" aria-label="Cerrar barras sueltas" onClick={onClose} className="grid h-9 w-9 flex-none place-items-center rounded-full hover:bg-bg/60">
          <IconClose width={16} height={16} />
        </button>
      </header>

      <form
        className="flex flex-none flex-col gap-2 border-b border-line p-4"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <textarea
          ref={field}
          value={draft}
          rows={2}
          aria-label="Nueva barra"
          placeholder="Una barra suelta, sin contexto…"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.shiftKey) return;
            if (window.matchMedia('(pointer: fine)').matches || e.ctrlKey || e.metaKey) {
              e.preventDefault();
              void add();
            }
          }}
          className={`${fieldClass} field-sizing-content max-h-40 min-h-[3.4rem] resize-none leading-snug`}
        />
        <div className="flex items-center justify-between gap-3">
          <span className="hidden text-[12px] text-faint md:block">Enter agrega · Shift+Enter baja de línea</span>
          <button type="submit" className="btn-dark ml-auto" disabled={!draft.trim() || busy}>
            Agregar
          </button>
        </div>
      </form>

      <ul className="scroll-thin m-0 flex min-h-0 flex-1 list-none flex-col overflow-y-auto p-0">
        {queued.map((body, i) => (
          <li key={`queued-${i}`} className="flex flex-col gap-1 border-b border-line px-4 py-3.5 opacity-60">
            <div className="text-[16px] leading-snug break-words">
              <Rich text={body} />
            </div>
            <span className="text-[12px] text-muted">Sin enviar</span>
          </li>
        ))}
        {items === null && !failed && <li className="px-4 py-6 text-center text-[14px] text-faint">Cargando…</li>}
        {items === null && failed && (
          <li className="flex flex-col items-center gap-3 px-4 py-6 text-center text-[14px] text-muted">
            No se pudieron cargar.
            <button type="button" className="btn-line" onClick={() => void load()}>
              Reintentar
            </button>
          </li>
        )}
        {empty && <li className="px-4 py-6 text-center text-[14px] leading-snug text-faint">Todavía no hay barras. Escribí una arriba o mandá “#barra” y el texto al bot.</li>}
        {items?.map((n) => (
          <li key={n.id} className="flex flex-col gap-1.5 border-b border-line px-4 py-3.5 last:border-b-0">
            {editing?.id === n.id ? (
              <div className="flex flex-col gap-2">
                <textarea
                  autoFocus
                  value={editing.text}
                  rows={3}
                  aria-label="Editar barra"
                  onChange={(e) => setEditing({ id: n.id, text: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.stopPropagation();
                      setEditing(null);
                    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                      e.preventDefault();
                      void save();
                    }
                  }}
                  className={`${fieldClass} field-sizing-content max-h-48 resize-none leading-snug`}
                />
                <div className="flex gap-2">
                  <button type="button" className="btn-dark" disabled={!online || !editing.text.trim()} onClick={() => void save()}>
                    Guardar
                  </button>
                  <button type="button" className="btn-line" onClick={() => setEditing(null)}>
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="text-[16px] leading-snug break-words">
                  <Rich text={n.body} />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate text-[12px] text-muted">{[shortWhen(new Date(n.createdAt), now), n.source === 'telegram' ? 'Telegram' : null].filter(Boolean).join(' · ')}</span>
                  <span className="-mr-2 flex flex-none">
                    <Tool label={copied === n.id ? 'Copiada' : 'Copiar'} onClick={() => void copy(n)}>
                      {copied === n.id ? <IconCheck width={16} height={16} /> : <IconCopy width={16} height={16} />}
                    </Tool>
                    <Tool label="Editar" disabled={!online} onClick={() => setEditing({ id: n.id, text: n.body })}>
                      <IconPencil width={16} height={16} />
                    </Tool>
                    <Tool label="Borrar" disabled={!online} onClick={() => void remove(n)}>
                      <IconTrash width={16} height={16} />
                    </Tool>
                  </span>
                </div>
              </>
            )}
          </li>
        ))}
        {next && (
          <li className="p-3">
            <button type="button" className="btn-line w-full" onClick={() => void more()}>
              Ver anteriores
            </button>
          </li>
        )}
      </ul>
    </aside>
  );
}
