'use client';

import { useEffect, useMemo, useState } from 'react';
import { extractUrls, stripUrls } from '@/lib/text';
import { shortWhen } from '@/lib/time';
import type { FolderDto, NoteDto } from '@/lib/types';
import { Dialog } from './Dialog';
import { AddDiscipline, Empty, MoreButton, Shell, rowBorder, type FolderViewProps } from './FolderViews';
import { IconBack, IconCheck, IconFolder, IconLink, IconLock, IconPencil } from './icons';
import { LinkPreviewCard } from './LinkPreviewCard';
import { Inline } from './Rich';
import { SwipeRow } from './SwipeRow';

const firstLine = (text: string) => text.split('\n')[0];
const hasUrl = (note: NoteDto) => extractUrls(note.body).length > 0;
const linksLabel = (n: number) => `${n} ${n === 1 ? 'link' : 'links'}`;

function CollectionTile({ folder, onOpen }: { folder: FolderDto; onOpen: () => void }) {
  const [broken, setBroken] = useState(false);
  const cover = folder.locked || broken ? null : folder.cover;
  const meta = folder.locked ? 'Bloqueada' : linksLabel(folder.count);
  return (
    <button
      type="button"
      aria-label={`${folder.name}, ${meta.toLowerCase()}`}
      onClick={onOpen}
      className="tint relative block aspect-[4/3] w-full min-w-0 overflow-hidden rounded-[var(--r)] border border-line text-left"
      style={{ ['--a' as string]: folder.color }}
    >
      {cover ? (
        <img src={cover} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setBroken(true)} className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <span aria-hidden="true" className="ink absolute inset-0 grid place-items-center pb-9">
          {folder.locked ? <IconLock width={28} height={28} /> : <IconFolder width={28} height={28} />}
        </span>
      )}
      <span
        className={`absolute inset-x-0 bottom-0 flex min-w-0 flex-col gap-0.5 px-3.5 pb-3 ${cover ? 'pt-10 text-white' : 'pt-3'}`}
        style={cover ? { background: 'linear-gradient(to top, rgb(0 0 0 / 0.82), rgb(0 0 0 / 0.4) 65%, transparent)' } : undefined}
      >
        <span className="truncate text-[15px] leading-tight font-bold">{folder.name}</span>
        <span className={`text-[13px] ${cover ? 'text-white/85' : 'text-muted'}`}>{meta}</span>
      </span>
    </button>
  );
}

function CollectionPicker({ note, options, onPick, onClose }: { note: NoteDto; options: { folder: FolderDto; label: string }[]; onPick: (folderId: number) => void; onClose: () => void }) {
  return (
    <Dialog title="Guardar en una colección" onClose={onClose}>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {options.map(({ folder, label }) => {
          const current = note.folderId === folder.id;
          return (
            <li key={folder.id}>
              <button
                type="button"
                disabled={current || folder.locked}
                aria-current={current}
                onClick={() => onPick(folder.id)}
                className="flex min-h-12 w-full items-center gap-3 rounded-[var(--rc)] px-3 text-left text-[15px] hover:bg-surface disabled:hover:bg-transparent"
                style={{ ['--a' as string]: folder.color }}
              >
                <span className="kd" />
                <span className={`min-w-0 flex-1 truncate ${current ? 'font-bold' : ''}`}>{label}</span>
                {current && <IconCheck width={16} height={16} />}
                {folder.locked && <IconLock width={14} height={14} className="text-muted" />}
              </button>
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}

export function LinksView(p: FolderViewProps) {
  const root = p.folder.key === 'links' ? p.folder : (p.folders.find((f) => f.id === p.folder.parentId) ?? p.folder);
  const inCollection = root.id !== p.folder.id;
  const collections = useMemo(() => p.folders.filter((f) => f.parentId === root.id && f.key === null).sort((a, b) => a.position - b.position), [p.folders, root.id]);
  const byId = useMemo(() => new Map(p.folders.map((f) => [f.id, f])), [p.folders]);
  const [seen, setSeen] = useState(false);
  const [value, setValue] = useState('');
  const [moving, setMoving] = useState<NoteDto | null>(null);
  const pending = useMemo(() => p.notes.filter((n) => !n.done), [p.notes]);
  const done = useMemo(() => p.notes.filter((n) => n.done), [p.notes]);
  const shown = seen ? done : pending;
  const canMove = collections.length > 0 || inCollection;
  const options = useMemo(() => [{ folder: root, label: 'Sin colección' }, ...collections.map((folder) => ({ folder, label: folder.name }))], [root, collections]);

  useEffect(() => {
    for (const n of shown) if (!n.link && hasUrl(n)) p.onPreview(n);
  }, [shown]);

  const save = () => {
    const body = value.trim();
    if (!body) return;
    p.onAdd(p.folder.id, body);
    setValue('');
  };

  return (
    <Shell
      {...p}
      icon={<IconLink width={28} height={28} />}
      caption={inCollection ? `${root.name} · Colección` : 'Para después'}
      title={p.folder.name}
      subtitle={`${pending.length} por ver`}
      action={
        inCollection ? (
          <button type="button" className="btn-line gap-2" onClick={() => p.onEditFolder(p.folder)}>
            <IconPencil width={16} height={16} />
            Editar colección
          </button>
        ) : undefined
      }
    >
      {inCollection && (
        <button type="button" className="-ml-2 mb-4 inline-flex min-h-10 items-center gap-1.5 rounded-[var(--rc)] px-2 text-[14px] text-muted hover:bg-surface hover:text-fg" onClick={() => p.onOpenFolder(root)}>
          <IconBack width={16} height={16} />
          {root.name}
        </button>
      )}
      <form
        className="flex gap-3 pb-5"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <input
          type="text"
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          aria-label="Nuevo link"
          data-plain
          placeholder="Pegá un link…"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="pillinput min-h-12 min-w-0 flex-1 px-4 text-[16px]"
          style={{ borderRadius: 'var(--rc)' }}
        />
        <button type="submit" disabled={!value.trim()} className="btn-dark px-6">
          Guardar
        </button>
      </form>
      {!inCollection && (
        <section aria-label="Colecciones" className="@container flex flex-col gap-3 pb-6">
          <h2 className="m-0 text-[17px] leading-tight font-bold tracking-tight">
            Colecciones
            <span className="ml-2 text-[13px] font-normal text-muted">{collections.length}</span>
          </h2>
          {collections.length === 0 ? (
            <p className="m-0 text-[14px] text-faint">Armá colecciones para ordenar tus links, como las carpetas de guardados de Instagram.</p>
          ) : (
            <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 @xl:grid-cols-3 @4xl:grid-cols-4">
              {collections.map((f) => (
                <li key={f.id} className="min-w-0">
                  <CollectionTile folder={f} onOpen={() => p.onOpenFolder(f)} />
                </li>
              ))}
            </ul>
          )}
          <div className="flex">
            <AddDiscipline disabled={!p.online} label="Nueva colección" aria="Nombre de la colección" placeholder="Ej: Recetas" onSubmit={(name) => p.onAddFolder(root.id, name, 'colección')} />
          </div>
        </section>
      )}
      {!inCollection && collections.length > 0 && <h2 className="m-0 pb-3 text-[17px] leading-tight font-bold tracking-tight">Todo lo guardado</h2>}
      <div className="flex gap-2 pb-1">
        <button type="button" className="btn-line" aria-pressed={!seen} style={!seen ? { fontWeight: 700 } : undefined} onClick={() => setSeen(false)}>
          Por ver · {pending.length}
        </button>
        <button type="button" className="btn-line" aria-pressed={seen} style={seen ? { fontWeight: 700 } : undefined} onClick={() => setSeen(true)}>
          Vistos · {done.length}
        </button>
      </div>
      <section className="flex flex-col">
        {shown.length === 0 && <Empty loading={p.loading} text={seen ? 'Todavía no marcaste ningún link como visto.' : 'No tenés links por ver.'} />}
        {shown.map((n) => {
          const url = extractUrls(n.body)[0] ?? null;
          const own = firstLine(stripUrls(n.body)).trim();
          const title = n.link?.title || own;
          const where = n.folderId !== null && n.folderId !== p.folder.id && n.folderId !== root.id ? (byId.get(n.folderId) ?? null) : null;
          return (
            <SwipeRow key={n.clientId} note={n} className={rowBorder} onEdit={() => p.onEdit(n)} onDelete={() => p.onDelete(n)}>
              <div className="@container flex flex-col gap-3 py-4">
                {own && n.link?.title && own !== n.link.title && (
                  <p className="m-0 text-[15px] leading-snug break-words">
                    <Inline text={own} />
                  </p>
                )}
                <div className="flex flex-col gap-3 @2xl:flex-row @2xl:items-center @2xl:gap-4">
                  <LinkPreviewCard className="@2xl:flex-1" url={url} title={title} description={n.link?.description ?? ''} image={n.link?.image ?? null} caption={`guardado ${shortWhen(new Date(n.createdAt), p.now)}`} color={p.folder.color} />
                  <div className="flex flex-wrap items-center gap-2 @2xl:flex-none">
                    <button type="button" className="btn-line" disabled={!p.online} onClick={() => p.onPatch(n, { done: !n.done })}>
                      {seen ? 'Volver a ver' : 'Ya lo vi'}
                    </button>
                    {canMove && (
                      <button type="button" className="btn-line" disabled={!p.online} onClick={() => setMoving(n)}>
                        <IconFolder width={16} height={16} />
                        Mover
                      </button>
                    )}
                    {where && (
                      <button type="button" className="min-h-9 px-2 text-[14px] text-muted underline underline-offset-2" onClick={() => p.onOpenFolder(where)}>
                        En {where.name}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </SwipeRow>
          );
        })}
      </section>
      <MoreButton p={p} />
      {moving && (
        <CollectionPicker
          note={moving}
          options={options}
          onClose={() => setMoving(null)}
          onPick={(folderId) => {
            const note = moving;
            setMoving(null);
            p.onMove(note, folderId);
          }}
        />
      )}
    </Shell>
  );
}
