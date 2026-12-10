'use client';

import { useEffect, useState } from 'react';
import { audioLabel, audioUrl } from '@/lib/audios';
import { leadingChords } from '@/lib/chords';
import { reminderWhen, type ReminderDto } from '@/lib/reminders';
import { chordRows } from '@/lib/song';
import { formatDuration, formatEvent, formatTime } from '@/lib/time';
import { cleanUrl, hostOf, pathPreview, stripUrls } from '@/lib/text';
import type { FolderDto, NoteDto } from '@/lib/types';
import { IconBell, IconCheck, IconMic, IconMore } from './icons';
import { LinkPreviewCard } from './LinkPreviewCard';
import { Inline, Marked, Rich } from './Rich';
import { SwipeRow } from './SwipeRow';

export interface RowNote extends NoteDto {
  pending?: boolean;
}

export interface RowActions {
  toggleDone: (n: NoteDto) => void;
  toggleTask: (n: NoteDto) => void;
  move: (n: NoteDto) => void;
  edit: (n: NoteDto) => void;
  remove: (n: NoteDto) => void;
  copy: (n: NoteDto) => void;
  remind: (n: NoteDto) => void;
  openFolder: (id: number) => void;
  preview: (n: NoteDto) => void;
}

export interface RowColors {
  links: string;
  music: string;
  events: string;
}

const URL_ONLY = /https?:\/\/[^\s<>"]+/gi;
const MENU_SPACE = 276;

function opensUp(button: HTMLElement): boolean {
  let limit = window.innerHeight;
  for (let p = button.parentElement; p; p = p.parentElement) {
    const overflow = getComputedStyle(p).overflowY;
    if (overflow === 'auto' || overflow === 'scroll') {
      limit = Math.min(limit, p.getBoundingClientRect().bottom);
      break;
    }
  }
  const box = button.getBoundingClientRect();
  const below = limit - box.bottom;
  return below < MENU_SPACE && box.top > below;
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

function SongCard({ note, color, query }: { note: NoteDto; color: string; query: string }) {
  const song = note.song;
  if (!song) return null;
  const chords = chordRows(song.chords).flat().slice(0, 14);
  return (
    <div className="flex flex-col gap-2" style={{ ['--a' as string]: color }}>
      <div className="text-[18px] leading-snug font-bold tracking-tight break-words">
        <Marked text={song.title || 'Sin nombre'} query={query} />
      </div>
      {chords.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {chords.map((c, i) => (
            <span key={i} className="chd tint ink">
              {c}
            </span>
          ))}
        </div>
      )}
      {song.lyrics && (
        <div className="tx m-0 line-clamp-3 text-[15px] text-muted">
          <Rich text={song.lyrics} query={query} />
        </div>
      )}
    </div>
  );
}

export function NoteRow({
  note,
  label,
  showUnfiled,
  colors,
  actions,
  query,
  reminder = null,
  plainDone = false,
}: {
  note: RowNote;
  label: FolderDto | null;
  showUnfiled: boolean;
  colors: RowColors;
  actions: RowActions;
  query: string;
  reminder?: ReminderDto | null;
  plainDone?: boolean;
}) {
  const [menu, setMenu] = useState(false);
  const [up, setUp] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const song = note.song;
  const chords = song ? null : leadingChords(note.body);
  const urls = (note.body.match(URL_ONLY) ?? []).map(cleanUrl);
  const linkOnly = !song && urls.length > 0 && stripUrls(note.body).trim() === '';
  const long = !song && (note.body.length > 700 || note.body.split('\n').length > 12);
  const eventDate = note.eventAt ? new Date(note.eventAt) : null;
  const past = eventDate ? eventDate.getTime() < Date.now() - 3600 * 1000 : false;
  const link = note.link;
  const hasCard = !song && link !== null && Boolean(link.title || link.description || link.image);
  const wantsPreview = linkOnly && link === null && !note.pending;

  useEffect(() => {
    if (wantsPreview) actions.preview(note);
  }, [wantsPreview, note.id]);

  const text = (
    <div className={`tx ${note.done && !plainDone ? 'text-faint line-through' : ''} ${long && !expanded ? 'line-clamp-[10]' : ''}`}>
      {chords ? (
        <span className="mb-1 flex flex-wrap items-center gap-1.5" style={{ ['--a' as string]: colors.music }}>
          {chords.chords.map((c, i) => (
            <span key={i} className="chd tint ink">
              {c}
            </span>
          ))}
          {chords.rest && (
            <span className="pl-1 text-[16px]">
              <Inline text={chords.rest} />
            </span>
          )}
        </span>
      ) : (
        <Rich text={note.body} query={query} />
      )}
    </div>
  );

  return (
    <SwipeRow note={note} disabled={note.pending} onEdit={() => actions.edit(note)} onDelete={() => actions.remove(note)} className="border-b border-row">
      <article className={`fn group border-b-0 ${note.pending ? 'nrise opacity-60' : ''}`} data-note-id={note.id}>
        <time dateTime={note.createdAt} className="tm">
          {formatTime(new Date(note.createdAt))}
        </time>

        <div className="tc">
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
              {song ? (
                <SongCard note={note} color={colors.music} query={query} />
              ) : linkOnly ? (
                <div className="flex flex-col gap-2">
                  {urls.map((u, i) =>
                    i === 0 ? (
                      <LinkPreviewCard key={i} url={u} title={link?.title ?? ''} description={link?.description ?? ''} image={link?.image ?? null} color={colors.links} />
                    ) : (
                      <LinkCard key={i} url={u} color={colors.links} />
                    ),
                  )}
                </div>
              ) : (
                <>
                  {text}
                  {hasCard && link && (
                    <div className="mt-2">
                      <LinkPreviewCard url={link.url ?? urls[0] ?? null} title={link.title} description={link.description} image={link.image} color={colors.links} />
                    </div>
                  )}
                  {note.reflection && (
                    <div role="note" aria-label="Reflexión" className="mt-2 border-l-2 border-line-strong pl-3 text-[15px] text-muted">
                      <Rich text={note.reflection} query={query} />
                    </div>
                  )}
                </>
              )}
              {long && (
                <button type="button" onClick={() => setExpanded((v) => !v)} className="mt-1.5 text-[13px] text-muted underline underline-offset-2">
                  {expanded ? 'Ver menos' : 'Ver más'}
                </button>
              )}
            </div>
          </div>
          {note.audios.map((audio, i) => (
            <div key={audio.id} className="mt-2 flex flex-col gap-1">
              {note.audios.length > 1 && <span className="text-[12px] text-faint">{audioLabel(audio, i)}</span>}
              <div className="flex items-center gap-2 pl-0">
                <audio controls preload="none" src={audioUrl(note.id, audio.id, note.updatedAt)} className="h-9 w-full max-w-xs" />
                {audio.seconds !== null && (
                  <span className="inline-flex items-center gap-1 text-[12px] text-faint">
                    <IconMic width={13} height={13} />
                    {formatDuration(audio.seconds)}
                  </span>
                )}
              </div>
            </div>
          ))}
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
            {reminder && !(note.isTask && note.done) && (
              <button
                type="button"
                onClick={() => actions.remind(note)}
                aria-label={`Recordatorio ${reminderWhen(new Date(reminder.at), new Date())}. Cambiar`}
                className="tag tint ink"
                style={{ ['--a' as string]: 'var(--fg)' }}
              >
                <IconBell width={13} height={13} />
                {reminderWhen(new Date(reminder.at), new Date())}
              </button>
            )}
            {note.pending && <span className="text-[12px] text-faint">Sin enviar</span>}
          </div>
          {!note.pending && (
            <button
              type="button"
              aria-label="Opciones de la nota"
              aria-haspopup="menu"
              aria-expanded={menu}
              onClick={(e) => {
                if (!menu) setUp(opensUp(e.currentTarget));
                setMenu((v) => !v);
              }}
              className="more"
            >
              <IconMore />
            </button>
          )}
          {menu && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setMenu(false)} />
              <div role="menu" className={`pop absolute ${up ? 'bottom-7' : 'top-7'} right-0 z-20 w-52 overflow-hidden rounded-[var(--r)] border border-line-strong bg-bg py-1 text-[14px] shadow-xl`}>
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
                    actions.copy(note);
                  }}
                >
                  Copiar
                </MenuItem>
                <MenuItem
                  onClick={() => {
                    setMenu(false);
                    actions.remind(note);
                  }}
                >
                  Recordarme…
                </MenuItem>
                <MenuItem
                  onClick={() => {
                    setMenu(false);
                    actions.edit(note);
                  }}
                >
                  Editar
                </MenuItem>
                <MenuItem
                  onClick={() => {
                    setMenu(false);
                    actions.remove(note);
                  }}
                >
                  Eliminar
                </MenuItem>
              </div>
            </>
          )}
        </div>
      </article>
    </SwipeRow>
  );
}

function MenuItem({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} className="block w-full px-3 py-2.5 text-left hover:bg-surface">
      {children}
    </button>
  );
}
