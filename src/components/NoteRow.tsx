'use client';

import { Fragment, useState } from 'react';
import { leadingChords } from '@/lib/chords';
import { formatDuration, formatEvent, formatTime } from '@/lib/time';
import { hostOf, matchRanges, pathPreview, stripUrls } from '@/lib/text';
import type { FolderDto, NoteDto } from '@/lib/types';
import { IconCheck, IconMic, IconMore } from './icons';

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

export interface RowColors {
  links: string;
  music: string;
  events: string;
}

const URL_SPLIT = /(https?:\/\/[^\s<>"]+)/gi;
const URL_ONLY = /https?:\/\/[^\s<>"]+/gi;
const TRAILING = /[).,;:!?\]}'"]+$/;

function cleanUrl(raw: string): string {
  return raw.replace(TRAILING, '');
}

function Marked({ text, query }: { text: string; query: string }) {
  const ranges = query ? matchRanges(text, query) : [];
  if (ranges.length === 0) return <>{text}</>;
  const out: React.ReactNode[] = [];
  let at = 0;
  ranges.forEach(([from, to], i) => {
    if (from > at) out.push(text.slice(at, from));
    out.push(
      <mark key={i} className="hl">
        {text.slice(from, to)}
      </mark>,
    );
    at = to;
  });
  if (at < text.length) out.push(text.slice(at));
  return <>{out}</>;
}

function RichText({ text, query }: { text: string; query: string }) {
  const parts = text.split(URL_SPLIT);
  return (
    <>
      {parts.map((part, i) => {
        if (i % 2 === 0)
          return (
            <Fragment key={i}>
              <Marked text={part} query={query} />
            </Fragment>
          );
        const url = cleanUrl(part);
        const trail = part.slice(url.length);
        return (
          <Fragment key={i}>
            <a href={url} target="_blank" rel="noopener noreferrer" className="break-all underline decoration-line-strong underline-offset-2 hover:decoration-fg">
              {hostOf(url)}
              <span className="text-muted">{pathPreview(url, 48)}</span>
            </a>
            {trail}
          </Fragment>
        );
      })}
    </>
  );
}

function LinkCard({ url, color }: { url: string; color: string }) {
  const host = hostOf(url);
  const path = pathPreview(url, 72);
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="lkc" style={{ ['--a' as string]: color }}>
      <span aria-hidden="true" className="tint ink grid h-9 w-9 flex-none place-items-center rounded-[var(--rc)] text-[15px] font-bold">
        {host.charAt(0).toUpperCase()}
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate text-[15px] font-bold">{host}</span>
        {path && <span className="truncate text-[13px] text-muted">{path}</span>}
      </span>
    </a>
  );
}

export function NoteRow({
  note,
  label,
  showUnfiled,
  colors,
  actions,
  query,
}: {
  note: RowNote;
  label: FolderDto | null;
  showUnfiled: boolean;
  colors: RowColors;
  actions: RowActions;
  query: string;
}) {
  const [menu, setMenu] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  const chords = leadingChords(note.body);
  const urls = (note.body.match(URL_ONLY) ?? []).map(cleanUrl);
  const linkOnly = urls.length > 0 && stripUrls(note.body).trim() === '';
  const long = note.body.length > 700 || note.body.split('\n').length > 12;
  const eventDate = note.eventAt ? new Date(note.eventAt) : null;
  const past = eventDate ? eventDate.getTime() < Date.now() - 3600 * 1000 : false;

  const saveEdit = async () => {
    if (editing === null) return;
    const body = editing.trim();
    if (!body || body === note.body) return setEditing(null);
    if (await actions.edit(note, body)) setEditing(null);
  };

  const text = (
    <div className={`tx ${note.done ? 'text-faint line-through' : ''} ${long && !expanded ? 'line-clamp-[10]' : ''}`}>
      {chords ? (
        <span className="mb-1 flex flex-wrap items-center gap-1.5" style={{ ['--a' as string]: colors.music }}>
          {chords.chords.map((c, i) => (
            <span key={i} className="chd tint ink">
              {c}
            </span>
          ))}
          {chords.rest && <span className="pl-1 text-[16px]">{chords.rest}</span>}
        </span>
      ) : (
        <RichText text={note.body} query={query} />
      )}
    </div>
  );

  return (
    <article className={`fn group ${note.pending ? 'nrise opacity-60' : ''}`} data-note-id={note.id}>
      <time dateTime={note.createdAt} className="tm">
        {formatTime(new Date(note.createdAt))}
      </time>

      <div className="tc">
        {editing !== null ? (
          <div className="flex flex-col gap-2">
            <textarea
              autoFocus
              value={editing}
              onChange={(e) => setEditing(e.target.value)}
              rows={Math.min(10, Math.max(3, editing.split('\n').length))}
              aria-label="Editar nota"
              className="w-full resize-y rounded-[var(--rc)] border border-line-strong bg-bg px-3 py-2 text-[16px] leading-6 focus:border-fg focus:outline-none"
            />
            <div className="flex gap-2">
              <button type="button" onClick={saveEdit} className="h-9 rounded-[var(--rc)] bg-btn px-4 text-[14px] font-medium text-btn-fg">
                Guardar
              </button>
              <button type="button" onClick={() => setEditing(null)} className="h-9 rounded-[var(--rc)] border border-line-strong px-4 text-[14px] font-medium">
                Cancelar
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-start gap-3">
              {note.isTask && (
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={note.done}
                  aria-label={note.done ? 'Marcar como pendiente' : 'Marcar como hecha'}
                  disabled={note.pending}
                  onClick={() => actions.toggleDone(note)}
                  className="cb"
                >
                  {note.done && <IconCheck width={14} height={14} strokeWidth={3} />}
                </button>
              )}
              <div className="min-w-0 flex-1">
                {linkOnly ? (
                  <div className="flex flex-col gap-2">
                    {urls.map((u, i) => (
                      <LinkCard key={i} url={u} color={colors.links} />
                    ))}
                  </div>
                ) : (
                  text
                )}
                {long && (
                  <button type="button" onClick={() => setExpanded((v) => !v)} className="mt-1.5 text-[13px] text-muted underline underline-offset-2">
                    {expanded ? 'Ver menos' : 'Ver más'}
                  </button>
                )}
              </div>
            </div>
            {note.hasAudio && (
              <div className="mt-2 flex items-center gap-2 pl-0">
                <audio controls preload="none" src={`/api/audio/${note.id}`} className="h-9 w-full max-w-xs" />
                {note.audioSeconds !== null && (
                  <span className="inline-flex items-center gap-1 text-[12px] text-faint">
                    <IconMic width={13} height={13} />
                    {formatDuration(note.audioSeconds)}
                  </span>
                )}
              </div>
            )}
          </>
        )}
      </div>

      <div className="fr">
        <div className="lab">
          {label && (
            <button type="button" onClick={() => actions.openFolder(label.id)} className="ft" style={{ ['--a' as string]: label.color }}>
              <span className="kd" />
              {label.name}
            </button>
          )}
          {!label && showUnfiled && <span className="ft none">Sin carpeta</span>}
          {eventDate && (
            <span className={`tag tint ink ${past ? 'opacity-60' : ''}`} style={{ ['--a' as string]: colors.events }}>
              Evento · {formatEvent(eventDate, note.eventHasTime)}
            </span>
          )}
          {note.pending && <span className="text-[12px] text-faint">Sin enviar</span>}
        </div>
        {!note.pending && (
          <button
            type="button"
            aria-label="Opciones de la nota"
            aria-haspopup="menu"
            aria-expanded={menu}
            onClick={() => {
              setMenu((v) => !v);
              setConfirm(false);
            }}
            className="more"
          >
            <IconMore />
          </button>
        )}
        {menu && (
          <>
            <div className="fixed inset-0 z-10" onClick={() => setMenu(false)} />
            <div role="menu" className="pop absolute top-7 right-0 z-20 w-52 overflow-hidden rounded-[var(--r)] border border-line-strong bg-bg py-1 text-[14px] shadow-xl">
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
                      className="h-9 flex-1 rounded-[var(--rc)] bg-btn text-[13px] font-medium text-btn-fg"
                    >
                      Eliminar
                    </button>
                    <button type="button" onClick={() => setConfirm(false)} className="h-9 flex-1 rounded-[var(--rc)] border border-line-strong text-[13px] font-medium">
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
      </div>
    </article>
  );
}

function MenuItem({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} className="block w-full px-3 py-2.5 text-left hover:bg-surface">
      {children}
    </button>
  );
}
