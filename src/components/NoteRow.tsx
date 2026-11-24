'use client';

import { Fragment, useState } from 'react';
import { leadingChords } from '@/lib/chords';
import { formatDuration, formatEvent, formatTime } from '@/lib/time';
import { hostOf, pathPreview } from '@/lib/text';
import type { FolderDto, NoteDto } from '@/lib/types';
import { IconCalendar, IconClock, IconMic, IconMore } from './icons';

export interface RowNote extends NoteDto {
  pending?: boolean;
}

export interface RowActions {
  toggleDone: (n: NoteDto) => void;
  toggleTask: (n: NoteDto) => void;
  move: (n: NoteDto) => void;
  edit: (n: NoteDto, body: string) => Promise<boolean>;
  remove: (n: NoteDto) => void;
  openFolder: (id: number) => void;
}

const URL_SPLIT = /(https?:\/\/[^\s<>"]+)/gi;
const TRAILING = /[).,;:!?\]}'"]+$/;

function RichText({ text }: { text: string }) {
  const parts = text.split(URL_SPLIT);
  return (
    <>
      {parts.map((part, i) => {
        if (i % 2 === 0) return <Fragment key={i}>{part}</Fragment>;
        const trail = part.match(TRAILING)?.[0] ?? '';
        const url = trail ? part.slice(0, -trail.length) : part;
        const path = pathPreview(url, 48);
        return (
          <Fragment key={i}>
            <a href={url} target="_blank" rel="noopener noreferrer" className="break-all underline decoration-line-strong underline-offset-2 hover:decoration-fg">
              <span className="font-medium">{hostOf(url)}</span>
              {path && <span className="text-muted">{path}</span>}
            </a>
            {trail}
          </Fragment>
        );
      })}
    </>
  );
}

export function NoteRow({
  note,
  folder,
  showFolder,
  actions,
}: {
  note: RowNote;
  folder: FolderDto | null;
  showFolder: boolean;
  actions: RowActions;
}) {
  const [menu, setMenu] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  const chords = leadingChords(note.body);
  const long = note.body.length > 700 || note.body.split('\n').length > 12;
  const eventDate = note.eventAt ? new Date(note.eventAt) : null;
  const past = eventDate ? eventDate.getTime() < Date.now() - 3600 * 1000 : false;
  const interactive = !note.pending;

  const saveEdit = async () => {
    if (editing === null) return;
    const body = editing.trim();
    if (!body || body === note.body) return setEditing(null);
    if (await actions.edit(note, body)) setEditing(null);
  };

  return (
    <article
      className={`group relative max-w-[min(100%,44rem)] rounded-2xl border border-line bg-surface px-3.5 py-2.5 ${note.pending ? 'opacity-70' : ''}`}
      data-note-id={note.id}
    >
      {(showFolder && folder) || eventDate ? (
        <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
          {showFolder && folder && (
            <button
              type="button"
              onClick={() => actions.openFolder(folder.id)}
              style={{ ['--a' as string]: folder.color }}
              className="tint ink inline-flex max-w-full items-center gap-1.5 rounded-full border border-line px-2 py-0.5 text-[12px] font-medium"
            >
              <span className="dot h-1.5 w-1.5 shrink-0 rounded-full" />
              <span className="truncate">{folder.name}</span>
            </button>
          )}
          {eventDate && (
            <span
              className={`inline-flex items-center gap-1 rounded-full border border-line-strong px-2 py-0.5 text-[12px] font-medium ${past ? 'text-faint' : 'text-fg'}`}
            >
              <IconCalendar width={13} height={13} />
              {formatEvent(eventDate, note.eventHasTime)}
            </span>
          )}
        </div>
      ) : null}

      <div className="flex items-start gap-2.5">
        {note.isTask && (
          <button
            type="button"
            role="checkbox"
            aria-checked={note.done}
            aria-label={note.done ? 'Marcar como pendiente' : 'Marcar como hecha'}
            disabled={!interactive}
            onClick={() => actions.toggleDone(note)}
            className={`mt-[3px] grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[5px] border ${note.done ? 'border-fg bg-btn text-btn-fg' : 'border-line-strong bg-bg'}`}
          >
            {note.done && (
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m5 12.5 4.5 4.5L19 7.5" />
              </svg>
            )}
          </button>
        )}

        <div className="min-w-0 flex-1">
          {editing !== null ? (
            <div className="flex flex-col gap-2">
              <textarea
                autoFocus
                value={editing}
                onChange={(e) => setEditing(e.target.value)}
                rows={Math.min(10, Math.max(3, editing.split('\n').length))}
                aria-label="Editar nota"
                className="w-full resize-y rounded-lg border border-line-strong bg-bg px-2.5 py-2 text-[16px] leading-6 focus:border-fg focus:outline-none"
              />
              <div className="flex gap-2">
                <button type="button" onClick={saveEdit} className="h-8 rounded-lg bg-btn px-3 text-[13px] font-medium text-btn-fg">
                  Guardar
                </button>
                <button type="button" onClick={() => setEditing(null)} className="h-8 rounded-lg border border-line-strong px-3 text-[13px] font-medium">
                  Cancelar
                </button>
              </div>
            </div>
          ) : (
            <div
              className={`whitespace-pre-wrap break-words text-[16px] leading-[1.5] ${note.done ? 'text-faint line-through decoration-faint/60' : ''} ${
                long && !expanded ? 'line-clamp-[10]' : ''
              }`}
            >
              {chords && (
                <span className="mb-1 flex flex-wrap gap-1">
                  {chords.chords.map((c, i) => (
                    <span key={i} className="rounded-md border border-line-strong bg-bg px-1.5 font-mono text-[13px] font-medium leading-5">
                      {c}
                    </span>
                  ))}
                </span>
              )}
              <RichText text={chords ? chords.rest : note.body} />
            </div>
          )}
          {long && editing === null && (
            <button type="button" onClick={() => setExpanded((v) => !v)} className="mt-1 text-[13px] font-medium text-muted underline underline-offset-2">
              {expanded ? 'Ver menos' : 'Ver más'}
            </button>
          )}
          {note.hasAudio && editing === null && (
            <div className="mt-2 flex items-center gap-2">
              <audio controls preload="none" src={`/api/audio/${note.id}`} className="h-9 w-full max-w-xs" />
              {note.audioSeconds !== null && (
                <span className="inline-flex items-center gap-1 text-[12px] text-faint">
                  <IconMic width={13} height={13} />
                  {formatDuration(note.audioSeconds)}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="-mr-1 flex shrink-0 items-center gap-0.5 self-start">
          {note.pending ? (
            <span className="inline-flex items-center gap-1 pt-0.5 text-[12px] text-faint" title="Sin enviar">
              <IconClock width={13} height={13} />
              Sin enviar
            </span>
          ) : (
            <>
              <time dateTime={note.createdAt} className="pt-0.5 text-[12px] tabular-nums text-faint">
                {formatTime(new Date(note.createdAt))}
              </time>
              <button
                type="button"
                aria-label="Opciones de la nota"
                aria-haspopup="menu"
                aria-expanded={menu}
                onClick={() => {
                  setMenu((v) => !v);
                  setConfirm(false);
                }}
                className="grid h-7 w-7 place-items-center rounded-full text-faint hover:bg-surface-2 hover:text-fg"
              >
                <IconMore />
              </button>
            </>
          )}
        </div>
      </div>

      {menu && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setMenu(false)} />
          <div role="menu" className="absolute top-9 right-2 z-20 w-52 overflow-hidden rounded-xl border border-line-strong bg-bg py-1 text-[14px] shadow-xl">
            {confirm ? (
              <div className="px-3 py-2">
                <p className="mb-2 text-[13px]">¿Eliminar esta nota?</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenu(false);
                      actions.remove(note);
                    }}
                    className="h-8 flex-1 rounded-lg bg-btn text-[13px] font-medium text-btn-fg"
                  >
                    Eliminar
                  </button>
                  <button type="button" onClick={() => setConfirm(false)} className="h-8 flex-1 rounded-lg border border-line-strong text-[13px] font-medium">
                    No
                  </button>
                </div>
              </div>
            ) : (
              <>
                <MenuItem
                  onClick={() => {
                    setMenu(false);
                    actions.move(note);
                  }}
                >
                  Mover a carpeta…
                </MenuItem>
                <MenuItem
                  onClick={() => {
                    setMenu(false);
                    actions.toggleTask(note);
                  }}
                >
                  {note.isTask ? 'Quitar de tareas' : 'Convertir en tarea'}
                </MenuItem>
                <MenuItem
                  onClick={() => {
                    setMenu(false);
                    setEditing(note.body);
                  }}
                >
                  Editar
                </MenuItem>
                <MenuItem onClick={() => setConfirm(true)}>Eliminar</MenuItem>
              </>
            )}
          </div>
        </>
      )}
    </article>
  );
}

function MenuItem({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} className="block w-full px-3 py-2 text-left hover:bg-surface">
      {children}
    </button>
  );
}
