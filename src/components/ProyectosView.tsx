'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import * as api from '@/lib/client/api';
import { heldLabel, type DocSummary } from '@/lib/proyectos';
import { dayKey } from '@/lib/time';
import type { FolderDto, NoteDto } from '@/lib/types';
import { AddDiscipline, AddLine, MoreButton, rowBorder, Shell, type FolderViewProps } from './FolderViews';
import { IconCheck, IconChevron, IconClipboard, IconPencil } from './icons';
import { Reunion } from './Reunion';
import { Inline } from './Rich';
import { SwipeRow } from './SwipeRow';
import { TileBoard } from './TileBoard';

const panel = 'flex min-w-0 flex-col gap-3 rounded-[var(--r)] border border-line p-5 md:p-6';
const heading = 'text-[17px] leading-tight font-bold tracking-tight';
const badge = 'inline-flex items-center gap-1 rounded-[var(--rc)] bg-surface px-2 py-0.5 text-[12px] leading-tight font-medium text-fg';

const firstLine = (text: string) => text.split('\n')[0];
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const PER_CLIENT = 5;

function useDocs(folderId: number, online: boolean, key: string): DocSummary[] {
  const [list, setList] = useState<DocSummary[]>([]);
  useEffect(() => {
    let alive = true;
    api
      .fetchDocs(folderId)
      .then((docs) => alive && setList(docs))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [folderId, online, key]);
  return list;
}

function Queued({ items }: { items: string[] }) {
  return (
    <>
      {items.map((body, i) => (
        <div key={`queued-${i}`} className={`${rowBorder} flex flex-col gap-0.5 py-3 opacity-60`}>
          <span className="text-[16px] leading-snug break-words">{firstLine(body)}</span>
          <span className="text-[13px] text-muted">Sin enviar</span>
        </div>
      ))}
    </>
  );
}

function MeetingRow({ p, note, doc }: { p: FolderViewProps; note: NoteDto; doc: DocSummary | undefined }) {
  const date = doc?.date ?? dayKey(new Date(note.createdAt));
  const sent = note.id > 0;
  const meta = (
    <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-muted">
      <span>{sent ? heldLabel(date, p.now) : 'Sin enviar'}</span>
      {doc && doc.transcriptChars > 0 && (
        <span className={badge}>
          <IconCheck width={12} height={12} strokeWidth={2.5} />
          Transcripción
        </span>
      )}
      {doc?.hasBrief && (
        <span className={badge}>
          <IconCheck width={12} height={12} strokeWidth={2.5} />
          Brief
        </span>
      )}
    </span>
  );
  const body = (
    <>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-[16px] leading-snug break-words">
          <Inline text={firstLine(note.body)} />
        </span>
        {meta}
      </span>
      {sent && <IconChevron width={16} height={16} className="flex-none text-faint" />}
    </>
  );
  return (
    <SwipeRow note={note} className={rowBorder} onEdit={() => p.onEdit(note)} onDelete={() => p.onDelete(note)}>
      {sent ? (
        <button type="button" onClick={() => p.onOpenItem(note.id)} className="flex w-full min-w-0 items-center gap-3 py-3 text-left">
          {body}
        </button>
      ) : (
        <div className="flex w-full min-w-0 items-center gap-3 py-3 opacity-60">{body}</div>
      )}
    </SwipeRow>
  );
}

function ProyectosList(p: FolderViewProps) {
  const root = p.folders.find((f) => f.key === 'proyectos') ?? null;
  const isRoot = root !== null && root.id === p.folder.id;
  const clients = useMemo(() => p.folders.filter((f) => root !== null && f.parentId === root.id).sort((a, b) => a.position - b.position || a.id - b.id), [p.folders, root]);
  const idsKey = p.notes.map((n) => n.id).join(',');
  const docList = useDocs(p.folder.id, p.online, idsKey);
  const docs = useMemo(() => new Map(docList.map((d) => [d.noteId, d])), [docList]);
  const asked = useRef(-1);

  useEffect(() => {
    if (!isRoot || !p.hasMore || p.loadingMore || asked.current === p.notes.length) return;
    asked.current = p.notes.length;
    p.onMore();
  }, [isRoot, p.hasMore, p.loadingMore, p.notes.length]);

  const meetings = useMemo(() => {
    const dateOf = (n: NoteDto) => docs.get(n.id)?.date ?? dayKey(new Date(n.createdAt));
    return [...p.notes].sort((a, b) => dateOf(b).localeCompare(dateOf(a)) || b.id - a.id);
  }, [p.notes, docs]);
  const byClient = useMemo(() => {
    const map = new Map<number, NoteDto[]>();
    for (const n of meetings) {
      if (n.folderId === null) continue;
      map.set(n.folderId, [...(map.get(n.folderId) ?? []), n]);
    }
    return map;
  }, [meetings]);
  const unassigned = isRoot ? meetings.filter((n) => n.folderId === root?.id) : [];
  const total = isRoot ? clients.reduce((sum, c) => sum + c.count, 0) + unassigned.length : p.folder.count;
  const withBrief = docList.filter((d) => d.hasBrief).length;
  const queued = p.queued[p.folder.id] ?? [];

  const statsOf = (client: FolderDto) => {
    const own = docList.filter((d) => d.folderId === client.id);
    return { last: own[0]?.date ?? null, briefs: own.filter((d) => d.hasBrief).length };
  };

  const subtitle = isRoot
    ? `${plural(clients.length, 'cliente', 'clientes')} · ${plural(total, 'reunión', 'reuniones')}`
    : `${plural(total, 'reunión', 'reuniones')}${docList.length > 0 ? ` · ${withBrief} con brief` : ''}`;

  return (
    <Shell
      {...p}
      icon={<IconClipboard width={28} height={28} />}
      caption={isRoot ? 'Clientes y reuniones' : (root?.name ?? 'Proyectos')}
      title={p.folder.name}
      subtitle={subtitle}
      action={
        <div className="flex flex-wrap items-center gap-2">
          {!isRoot && (
            <button type="button" className="btn-line gap-2" disabled={!p.online} onClick={() => p.onEditFolder(p.folder)}>
              <IconPencil width={16} height={16} />
              Editar cliente
            </button>
          )}
          {root && <AddDiscipline disabled={!p.online} label="Agregar cliente" aria="Nombre del cliente" placeholder="Ej: Café Tortoni" onSubmit={(name) => p.onAddFolder(root.id, name, 'cliente')} />}
        </div>
      }
    >
      <div className="scroll-thin -mx-5 flex gap-2 overflow-x-auto px-5 pb-5 md:mx-0 md:flex-wrap md:px-0" role="tablist" aria-label="Clientes">
        {root && (
          <button type="button" role="tab" aria-selected={isRoot} className={`btn-line flex-none ${isRoot ? 'tint font-bold' : ''}`} style={isRoot ? { borderColor: root.color } : undefined} onClick={() => p.onOpenFolder(root)}>
            Todos
          </button>
        )}
        {clients.map((f) => {
          const on = f.id === p.folder.id;
          return (
            <button key={f.id} type="button" role="tab" aria-selected={on} className={`btn-line flex-none gap-2 ${on ? 'tint font-bold' : ''}`} style={on ? { borderColor: f.color } : undefined} onClick={() => p.onOpenFolder(f)}>
              {f.name}
              <span className="text-[13px] opacity-70">{f.count}</span>
            </button>
          );
        })}
      </div>

      {isRoot ? (
        <div className="flex max-w-3xl flex-col gap-5">
          {clients.length === 0 ? (
            <section className={panel}>
              <h2 className={heading}>Todavía no hay clientes</h2>
              <p className="m-0 text-[15px] leading-snug text-muted">Agregá el primero con “Agregar cliente”. Cada cliente guarda sus reuniones con la transcripción, el brief y el prompt para la IA.</p>
            </section>
          ) : (
            clients.map((f) => {
              const own = byClient.get(f.id) ?? [];
              const stats = statsOf(f);
              const detail = [plural(f.count, 'reunión', 'reuniones'), stats.last ? `Última: ${heldLabel(stats.last, p.now)}` : null, stats.briefs > 0 ? `${stats.briefs} con brief` : null].filter(Boolean).join(' · ');
              return (
                <section key={f.id} aria-labelledby={`client-${f.id}`} className={panel} style={{ ['--a' as string]: f.color }}>
                  <div className="flex min-w-0 flex-col gap-1">
                    <h2 id={`client-${f.id}`} className={`${heading} m-0`}>
                      <button type="button" onClick={() => p.onOpenFolder(f)} className="max-w-full truncate text-left">
                        {f.name}
                      </button>
                    </h2>
                    <span className="text-[13px] text-muted">{detail}</span>
                  </div>
                  <div className="flex flex-col">
                    {own.length === 0 && <p className="m-0 text-[14px] text-faint">{p.loading || p.hasMore ? 'Cargando…' : 'Todavía no hay reuniones.'}</p>}
                    {own.slice(0, PER_CLIENT).map((n) => (
                      <MeetingRow key={n.clientId} p={p} note={n} doc={docs.get(n.id)} />
                    ))}
                  </div>
                  {f.count > PER_CLIENT && (
                    <button type="button" className="self-start text-[13px] text-muted underline underline-offset-2" onClick={() => p.onOpenFolder(f)}>
                      Ver las {f.count} reuniones
                    </button>
                  )}
                </section>
              );
            })
          )}

          {unassigned.length > 0 && (
            <section className={panel}>
              <div className="flex flex-col gap-1">
                <h2 className={heading}>Sin cliente</h2>
                <span className="text-[13px] text-muted">Editá la reunión para asignarle un cliente.</span>
              </div>
              <div className="flex flex-col">
                {unassigned.map((n) => (
                  <MeetingRow key={n.clientId} p={p} note={n} doc={docs.get(n.id)} />
                ))}
              </div>
            </section>
          )}

          <div className={panel}>
            <TileBoard
              folderId={p.folder.id}
              accent={p.folder.color}
              heading="A mano"
              hint="Links y carpetas que querés tener cerca, en las secciones que armes."
              tileLabel="cuadro"
              tilePlaceholder="Carpeta de Drive, Figma, repositorio…"
              online={p.online}
              onToast={p.onToast}
            />
          </div>
        </div>
      ) : (
        <div className="flex max-w-3xl flex-col gap-5">
          <section className={panel}>
            <div className="flex flex-col gap-1">
              <h2 className={heading}>Reuniones</h2>
              <span className="text-[13px] text-muted">Tocá una para ver la transcripción y el brief</span>
            </div>
            <div className="flex flex-col">
              {meetings.length === 0 && queued.length === 0 && <p className="m-0 text-[14px] text-faint">{p.loading ? 'Cargando…' : 'Todavía no hay reuniones con este cliente.'}</p>}
              <Queued items={queued} />
              {meetings.map((n) => (
                <MeetingRow key={n.clientId} p={p} note={n} doc={docs.get(n.id)} />
              ))}
            </div>
            <MoreButton p={p} />
            <AddLine label="Nueva reunión" placeholder="Título de la reunión" onSubmit={(b) => p.onAdd(p.folder.id, b)} />
          </section>

          <div className={panel}>
            <TileBoard
              folderId={p.folder.id}
              accent={p.folder.color}
              heading="A mano"
              hint={`Links y carpetas de ${p.folder.name} para tener cerca, en las secciones que armes.`}
              tileLabel="cuadro"
              tilePlaceholder="Carpeta de Drive, Figma, repositorio…"
              online={p.online}
              onToast={p.onToast}
            />
          </div>
        </div>
      )}
      <p className="pt-5 text-[13px] text-muted">Escribí una nota con “#proyecto” y el nombre del cliente y cae en su carpeta.</p>
    </Shell>
  );
}

export function ProyectosView(p: FolderViewProps) {
  if (p.itemId !== null) {
    return <Reunion key={p.itemId} id={p.itemId} listed={p.notes.find((n) => n.id === p.itemId) ?? null} folder={p.folder} folders={p.folders} now={p.now} online={p.online} onBack={() => p.onOpenItem(null)} onSearch={p.onSearch} onEdit={p.onEdit} onToast={p.onToast} />;
  }
  return <ProyectosList {...p} />;
}
