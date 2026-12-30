'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ALBUM_DESCRIPTION_MAX, ALBUM_NAME_MAX, albumCover, albumTag, type AlbumDto } from '@/lib/albums';
import * as api from '@/lib/client/api';
import { prepareImage } from '@/lib/client/image';
import { normalize } from '@/lib/text';
import { Dialog, fieldClass, primaryButton, quietButton } from './Dialog';
import { IconMusic, IconPause, IconPlay, IconPlus } from './icons';
import { useQuickPlayer } from './SongPlayer';
import { useHoldReorder } from './useHoldReorder';

export interface AlbumTrack {
  title: string;
  src: string | null;
}

export interface AlbumSong {
  id: number;
  title: string;
}

type Cover = { kind: 'keep' } | { kind: 'remove' } | { kind: 'new'; blob: Blob; url: string };

interface AlbumInput {
  name: string;
  description: string;
  noteIds: number[];
  cover: Cover;
}

const FIRST_ALBUMS = 2;

export function useAlbums(stamp: number, online: boolean): { albums: AlbumDto[] | null; settled: boolean; setAlbums: (next: AlbumDto[]) => void } {
  const [albums, setList] = useState<AlbumDto[] | null>(null);
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    let alive = true;
    api
      .getAlbums()
      .then((next) => {
        if (alive) setList(next);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setSettled(true);
      });
    return () => {
      alive = false;
    };
  }, [stamp, online]);
  const setAlbums = useCallback((next: AlbumDto[]) => setList(next), []);
  return { albums, settled, setAlbums };
}

const sameSet = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((id) => b.includes(id));

export function CoverZoom({ src, onClose, label = 'Foto del álbum', from }: { src: string; onClose: () => void; label?: string; from?: DOMRect | null }) {
  const ref = useRef<HTMLDialogElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const closing = useRef(false);

  const pose = useCallback(() => {
    const el = img.current;
    if (!el) return null;
    const to = el.getBoundingClientRect();
    if (!from || to.width === 0 || to.height === 0) return { x: 0, y: 0, scale: 0.6 };
    return {
      x: from.left + from.width / 2 - (to.left + to.width / 2),
      y: from.top + from.height / 2 - (to.top + to.height / 2),
      scale: Math.max(0.05, from.width / to.width),
    };
  }, [from]);

  const play = useCallback(
    (opening: boolean, done?: () => void) => {
      const el = img.current;
      const box = ref.current;
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const at = pose();
      if (box) box.dataset.ready = '';
      if (!el || !box || !at || reduced || typeof el.animate !== 'function') {
        done?.();
        return;
      }
      const small = `translate(${at.x}px, ${at.y}px) scale(${at.scale})`;
      const frames = opening ? [{ transform: small, opacity: 0.4 }, { transform: 'none', opacity: 1 }] : [{ transform: 'none', opacity: 1 }, { transform: small, opacity: 0 }];
      const timing: KeyframeAnimationOptions = { duration: opening ? 340 : 240, easing: opening ? 'cubic-bezier(0.2, 0.8, 0.2, 1)' : 'cubic-bezier(0.4, 0, 1, 1)', fill: 'both' };
      box.style.setProperty('--zoom-dur', `${timing.duration}ms`);
      box.dataset.phase = opening ? 'in' : 'out';
      el.animate(frames, timing).onfinish = () => done?.();
    },
    [pose],
  );

  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
    const image = img.current;
    const start = () => play(true);
    if (image?.complete && image.naturalWidth > 0) start();
    else image?.addEventListener('load', start, { once: true });
    return () => {
      image?.removeEventListener('load', start);
      el?.close();
    };
  }, [play]);

  const dismiss = () => {
    if (closing.current) return;
    closing.current = true;
    play(false, onClose);
  };

  return (
    <dialog
      ref={ref}
      className="cover-zoom"
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
      onClose={onClose}
      onClick={dismiss}
    >
      <img ref={img} src={src} alt="" />
    </dialog>
  );
}

export function AlbumDescription({ text }: { text: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      if (!open) setLong(el.scrollHeight - el.clientHeight > 2);
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [text, open]);
  const paragraphs = text.split(/\n{2,}/).map((part) => part.trim()).filter((part) => part !== '');
  return (
    <div className="alb-about">
      <div ref={box} className={`alb-about-text${open ? ' alb-about-open' : ''}${long && !open ? ' alb-about-fade' : ''}`}>
        {paragraphs.map((part, i) => (
          <p key={i}>{part}</p>
        ))}
      </div>
      {(long || open) && (
        <button type="button" className="alb-about-more" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {open ? 'Ver menos' : 'Ver más'}
        </button>
      )}
    </div>
  );
}

function AlbumDialog({
  initial,
  albums,
  songs,
  complete,
  busy,
  online,
  onClose,
  onSave,
  onDelete,
}: {
  initial: AlbumDto | null;
  albums: AlbumDto[];
  songs: AlbumSong[];
  complete: boolean;
  busy: boolean;
  online: boolean;
  onClose: () => void;
  onSave: (input: AlbumInput) => void;
  onDelete: () => void;
}) {
  const uid = useId();
  const file = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set(initial?.songIds ?? []));
  const [cover, setCover] = useState<Cover>({ kind: 'keep' });
  const [filter, setFilter] = useState('');
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [zoom, setZoom] = useState<DOMRect | null | false>(false);
  const needle = normalize(filter.trim());
  const sorted = useMemo(() => [...songs].sort((a, b) => normalize(a.title).localeCompare(normalize(b.title), 'es')), [songs]);
  const shown = needle ? sorted.filter((s) => normalize(s.title).includes(needle)) : sorted;
  const preview = cover.kind === 'new' ? cover.url : cover.kind === 'keep' && initial ? albumCover(initial) : null;

  useEffect(
    () => () => {
      if (cover.kind === 'new') URL.revokeObjectURL(cover.url);
    },
    [cover],
  );

  const choose = async (image: File | undefined) => {
    if (!image) return;
    try {
      const blob = await prepareImage(image);
      setCover({ kind: 'new', blob, url: URL.createObjectURL(blob) });
      setError('');
    } catch {
      setError('No se pudo leer la imagen. Probá con un JPG, PNG o WebP más liviano.');
    }
  };

  const toggle = (id: number) =>
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const clean = name.trim().replace(/\s+/g, ' ');
    if (clean === '') return setError('Poné un nombre para el álbum.');
    onSave({ name: clean, description: description.trim(), noteIds: [...picked], cover });
  };

  return (
    <Dialog title={initial ? 'Editar álbum' : 'Nuevo álbum'} onClose={onClose} busy={busy} wide>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <input ref={file} type="file" hidden accept="image/*" aria-label="Foto del álbum" onChange={(e) => {
            const image = e.target.files?.[0];
            e.target.value = '';
            void choose(image);
          }}
        />
        {preview ? (
          <div className="flex items-center gap-4">
            <button type="button" className="alb-cover h-32 w-32 flex-none cursor-zoom-in" aria-label="Ver la foto en grande" onClick={(e) => setZoom(e.currentTarget.getBoundingClientRect())}>
              <img src={preview} alt="" />
            </button>
            <div className="flex min-w-0 flex-col items-start gap-1">
              <button type="button" className={quietButton} disabled={busy} onClick={() => file.current?.click()}>
                Cambiar foto
              </button>
              <button type="button" className="inline-flex min-h-9 items-center text-[13px] text-muted underline underline-offset-2" disabled={busy} onClick={() => setCover({ kind: 'remove' })}>
                Quitar foto
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-4">
            <div className="alb-cover h-32 w-32 flex-none" aria-hidden="true">
              <IconMusic width={30} height={30} />
            </div>
            <button type="button" className={quietButton} disabled={busy} onClick={() => file.current?.click()}>
              Agregar foto
            </button>
          </div>
        )}
        {zoom !== false && preview && <CoverZoom src={preview} from={zoom} onClose={() => setZoom(false)} />}

        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${uid}-name`} className="text-[13px] text-muted">
            Nombre
          </label>
          <input id={`${uid}-name`} className={fieldClass} value={name} maxLength={ALBUM_NAME_MAX} autoComplete="off" placeholder="Nombre del álbum o EP" autoFocus onChange={(e) => setName(e.target.value)} />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${uid}-desc`} className="text-[13px] text-muted">
            Descripción (opcional)
          </label>
          <textarea id={`${uid}-desc`} className={`${fieldClass} min-h-28`} rows={4} value={description} maxLength={ALBUM_DESCRIPTION_MAX} placeholder="De qué trata, cuándo lo grabaste…" onChange={(e) => setDescription(e.target.value)} />
        </div>

        <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
          <legend className="mb-1.5 p-0 text-[13px] text-muted">{`Canciones del álbum · ${picked.size}`}</legend>
          {songs.length > 8 && <input type="search" aria-label="Buscar canción" className={fieldClass} value={filter} autoComplete="off" placeholder="Buscar canción" onChange={(e) => setFilter(e.target.value)} />}
          {songs.length === 0 ? (
            <p className="m-0 text-[14px] text-faint">Todavía no hay canciones para sumar.</p>
          ) : (
            <ul className="scroll-thin m-0 flex max-h-56 list-none flex-col overflow-y-auto rounded-lg border border-line p-1">
              {shown.length === 0 && <li className="px-2.5 py-2 text-[14px] text-faint">Ninguna canción coincide.</li>}
              {shown.map((s) => {
                const owner = albums.find((a) => a.id !== initial?.id && a.songIds.includes(s.id));
                return (
                  <li key={s.id}>
                    <label className="flex min-h-10 cursor-pointer items-center gap-3 rounded-md px-2.5 py-1.5 hover:bg-surface">
                      <input type="checkbox" className="h-4 w-4 flex-none accent-[var(--a)]" checked={picked.has(s.id)} onChange={() => toggle(s.id)} />
                      <span className="min-w-0 flex-1 truncate text-[15px]">{s.title}</span>
                      {owner && picked.has(s.id) && <span className="flex-none text-[12px] text-muted">{`sale de ${owner.name}`}</span>}
                      {owner && !picked.has(s.id) && <span className="flex-none text-[12px] text-faint">{`en ${owner.name}`}</span>}
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
          {!complete && <span className="text-[13px] text-muted">Cargando el resto de las canciones…</span>}
        </fieldset>

        {confirm && <p className="m-0 text-[13px] text-muted">Las canciones no se borran: solo se quita el álbum.</p>}
        {error && (
          <p role="alert" className="gxerr">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {initial ? (
            <button type="button" className={`${quietButton} gxdel`} disabled={busy || !online} onClick={confirm ? onDelete : () => setConfirm(true)}>
              {confirm ? 'Confirmar eliminación' : 'Eliminar álbum'}
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button type="button" className={quietButton} disabled={busy} onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className={primaryButton} disabled={busy || !online}>
              Guardar
            </button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}

export function useAlbumEditor({
  albums,
  songs,
  complete,
  online,
  onChange,
  onEditing,
  onToast,
}: {
  albums: AlbumDto[] | null;
  songs: AlbumSong[];
  complete: boolean;
  online: boolean;
  onChange: (albums: AlbumDto[]) => void;
  onEditing: (open: boolean) => void;
  onToast: (message: string) => void;
}): { edit: (id: number | null) => void; node: ReactNode } {
  const [dialog, setDialog] = useState<{ id: number | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const open = dialog !== null;

  useEffect(() => {
    onEditing(open);
  }, [open]);

  const edit = useCallback((id: number | null) => setDialog({ id }), []);

  if (albums === null || dialog === null) return { edit, node: null };

  const editing = dialog.id !== null ? (albums.find((a) => a.id === dialog.id) ?? null) : null;

  const save = async (input: AlbumInput) => {
    setBusy(true);
    try {
      let id = dialog.id;
      let next: AlbumDto[];
      if (id === null) {
        const known = new Set(albums.map((a) => a.id));
        next = await api.addAlbum({ name: input.name, description: input.description });
        id = next.find((a) => !known.has(a.id))?.id ?? null;
        if (id === null) throw new Error('album');
        onChange(next);
        setDialog({ id });
      } else {
        next = await api.saveAlbum(id, { name: input.name, description: input.description });
        onChange(next);
      }
      const current = next.find((a) => a.id === id)?.songIds ?? [];
      if (!sameSet(current, input.noteIds)) {
        next = await api.putAlbumSongs(id, input.noteIds);
        onChange(next);
      }
      if (input.cover.kind === 'new') {
        next = await api.putAlbumImage(id, input.cover.blob);
        onChange(next);
      } else if (input.cover.kind === 'remove' && next.find((a) => a.id === id)?.imageAt) {
        next = await api.deleteAlbumImage(id);
        onChange(next);
      }
      setDialog(null);
    } catch {
      onToast('No se pudo guardar el álbum. Probá de nuevo.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    const id = dialog.id;
    if (id === null) return;
    setBusy(true);
    try {
      onChange(await api.removeAlbum(id));
      setDialog(null);
    } catch {
      onToast('No se pudo eliminar el álbum. Probá de nuevo.');
    } finally {
      setBusy(false);
    }
  };

  return {
    edit,
    node: <AlbumDialog key="album" initial={editing} albums={albums} songs={songs} complete={complete} busy={busy} online={online} onClose={() => setDialog(null)} onSave={(input) => void save(input)} onDelete={() => void remove()} />,
  };
}

export function AlbumStrip({
  albums,
  tracks,
  online,
  onOpen,
  onNew,
  onReorder,
  onPlay,
  onAssign,
  over: listOver,
}: {
  albums: AlbumDto[] | null;
  tracks: ReadonlyMap<number, AlbumTrack>;
  online: boolean;
  onOpen: (id: number) => void;
  onNew: () => void;
  onReorder: (shown: number[], moved: number[], id: number) => void;
  onPlay: (id: number) => void;
  onAssign: (id: number, albumId: number | null) => void;
  over: string | null;
}) {
  const uid = useId();
  const player = useQuickPlayer(onPlay);

  const listOf = (a: AlbumDto) =>
    a.songIds.flatMap((id) => {
      const track = tracks.get(id);
      return track ? [{ id, ...track }] : [];
    });

  const shift = (id: number, to: (shown: number[]) => number[]) => {
    const album = albums?.find((a) => a.songIds.includes(id));
    if (!album) return;
    const shown = listOf(album).map((t) => t.id);
    const moved = to(shown);
    if (moved.join(',') !== shown.join(',')) onReorder(shown, moved, id);
  };

  const { hold, over: trackOver, begin, swallowed } = useHoldReorder(
    online,
    (id, index) =>
      shift(id, (shown) => {
        const rest = shown.filter((x) => x !== id);
        return [...rest.slice(0, index), id, ...rest.slice(index)];
      }),
    'wrap',
    (id, key) => onAssign(id, key === 'out' ? null : Number(key)),
  );
  const over = trackOver ?? listOver;

  const nudge = (id: number, delta: number) =>
    shift(id, (shown) => {
      const at = shown.indexOf(id);
      const to = at + delta;
      if (at < 0 || to < 0 || to >= shown.length) return shown;
      const moved = [...shown];
      [moved[at], moved[to]] = [moved[to], moved[at]];
      return moved;
    });
  const [all, setAll] = useState(false);

  if (albums === null) return null;

  const shown = all ? albums : albums.slice(0, FIRST_ALBUMS);

  return (
    <section aria-labelledby={`${uid}-h`} className="mb-5 flex min-w-0 flex-col gap-3.5">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="flex flex-col gap-1">
          <h2 id={`${uid}-h`} className="text-[17px] leading-tight font-bold tracking-tight">
            Álbumes y EPs
          </h2>
          <span className="text-[13px] text-muted">{albums.length === 0 ? 'Agrupá tus canciones en discos' : `${albums.length} ${albums.length === 1 ? 'álbum' : 'álbumes'} · tocá uno para abrirlo`}</span>
        </div>
        {albums.length > 0 && (
          <button type="button" className="btn-line gap-2" disabled={!online} onClick={onNew}>
            <IconPlus width={16} height={16} />
            Nuevo álbum
          </button>
        )}
      </div>

      {albums.length === 0 ? (
        <button type="button" className="gxt gxn min-h-24" disabled={!online} onClick={onNew}>
          <IconPlus width={16} height={16} />
          Crear un álbum o EP
        </button>
      ) : (
        <ul aria-label="Álbumes" className="m-0 grid list-none grid-cols-1 items-start gap-2 p-0 md:grid-cols-2 md:gap-x-6 md:gap-y-4">
          {shown.map((a) => {
            const cover = albumCover(a);
            const listed = listOf(a);
            const shownTracks = listed;
            const queue = listed.flatMap((t) => (t.src === null ? [] : [{ id: t.id, src: t.src }]));
            const albumOn = player.owner === a.id;
            const holding = hold && trackOver === null && shownTracks.some((t) => t.id === hold.id) ? hold : null;
            const rest = holding ? shownTracks.filter((t) => t.id !== holding.id) : shownTracks;
            const before = holding ? (rest[holding.index]?.id ?? null) : null;
            const last = rest[rest.length - 1]?.id ?? null;
            return (
              <li key={a.id} className={`alb${over === String(a.id) ? ' alb-over' : ''}`} data-album-drop={a.id}>
                <div className="alb-in">
                <div className="alb-head">
                <button type="button" className="alb-card" onClick={() => onOpen(a.id)}>
                  <span className="alb-cover">{cover ? <img src={cover} alt="" loading="lazy" decoding="async" /> : <IconMusic width={28} height={28} />}</span>
                  <span className="alb-text">
                    <span className="line-clamp-2 text-[14px] leading-tight font-semibold break-words md:text-[16px]">{a.name}</span>
                    <span className="text-[12px] text-muted md:text-[13px]">{albumTag(a.songIds.length)}</span>
                    {a.description !== '' && <span className="alb-desc text-[13px] leading-snug text-muted">{a.description}</span>}
                  </span>
                </button>
                {queue.length > 0 && (
                  <button
                    type="button"
                    className="alb-play"
                    aria-label={albumOn && player.playing ? `Pausar ${a.name}` : `Reproducir ${a.name} completo`}
                    onClick={() => {
                      if (albumOn) player.pauseResume();
                      else player.playQueue(a.id, queue);
                    }}
                  >
                    <span>{albumOn && player.playing ? <IconPause width={20} height={20} /> : <IconPlay width={20} height={20} />}</span>
                  </button>
                )}
                </div>
                {listed.length > 0 && (
                  <ul aria-label={`Canciones de ${a.name}`} className="alb-tracks" data-track-list>
                    {shownTracks.map((t) => {
                      const on = player.activeId === t.id && player.playing;
                      const mark = !holding ? '' : holding.id === t.id ? 'trk-lifted' : before === t.id ? 'trk-before' : before === null && last === t.id ? 'trk-after' : '';
                      return (
                        <li key={t.id} className={`min-w-0 max-w-full ${mark}`}>
                          <button
                            type="button"
                            className="trk"
                            data-track={t.id}
                            aria-pressed={on}
                            aria-disabled={t.src === null}
                            title={t.src === null ? `${t.title} · sin audio` : undefined}
                            aria-label={t.src === null ? `${t.title}, sin audio` : `${on ? 'Pausar' : 'Reproducir'}: ${t.title}`}
                            onPointerDown={(e) => begin(e, t.id, t.title)}
                            onClick={() => {
                              if (swallowed()) return;
                              if (t.src === null) return;
                              if (!on) onPlay(t.id);
                              player.toggle(t.id, t.src);
                            }}
                            onKeyDown={(e) => {
                              if (!online || !e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
                              e.preventDefault();
                              nudge(t.id, e.key === 'ArrowLeft' ? -1 : 1);
                            }}
                          >
                            {t.src !== null && (on ? <IconPause width={14} height={14} /> : <IconPlay width={14} height={14} />)}
                            <span>{t.title}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <audio {...player.audioProps} />
      {hold && (
        <div data-album-drop="out" className={`out-zone${trackOver === 'out' ? ' alb-over' : ''}`}>
          Soltá acá para sacarla del álbum
        </div>
      )}
      {player.failed && (
        <p role="alert" className="m-0 text-[13px] font-medium" style={{ color: 'var(--danger)' }}>
          No se pudo reproducir este audio.
        </p>
      )}

      {albums.length > FIRST_ALBUMS && (
        <button type="button" className="btn-line self-start" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? 'Ver menos álbumes' : `Ver todos los álbumes (${albums.length})`}
        </button>
      )}
    </section>
  );
}
