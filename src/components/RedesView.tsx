'use client';

import { useEffect, useMemo, useState } from 'react';
import { stripMarks } from '@/lib/format';
import { PLATFORMS, type Platform } from '@/lib/redes';
import { extractUrls, stripUrls } from '@/lib/text';
import { shortWhen } from '@/lib/time';
import type { FolderDto, NoteDto } from '@/lib/types';
import { AddLine, MoreButton, rowBorder, Shell, type FolderViewProps } from './FolderViews';
import { IconCheck, IconShare } from './icons';
import { LinkPreviewCard } from './LinkPreviewCard';
import { Metrics } from './Metrics';
import { Inline, Rich } from './Rich';
import { SwipeRow } from './SwipeRow';

type Section = 'ideas' | 'identidad' | 'referentes' | 'seguimiento' | 'mejorar';
type Extra = Exclude<Section, 'ideas'>;

const EXTRAS: readonly Extra[] = ['identidad', 'referentes', 'seguimiento', 'mejorar'];

const HINTS: Record<Section, string> = {
  ideas: 'Escribí una nota con “#instagram”, “#linkedin” o “#portfolio” y la idea cae en su columna.',
  identidad: 'Escribí una nota con “#identidad” para sumarla acá.',
  referentes: 'Escribí una nota con “#referente” y el link del perfil y se guarda con vista previa.',
  seguimiento: 'Escribí una nota con “#seguimiento” para sumar una observación. Los números se cargan acá.',
  mejorar: 'Escribí una nota con “#mejorar” y queda en la lista.',
};

const SUBTITLES: Record<Extra, string> = {
  identidad: 'Tu bio, tu tono y lo que querés transmitir',
  referentes: 'Cuentas y perfiles que te inspiran',
  seguimiento: 'Seguidores y visitas, registrados a mano',
  mejorar: 'Lo que querés ajustar en tus perfiles',
};

const panel = 'flex min-w-0 flex-col gap-3 rounded-[var(--r)] border border-line p-5 md:p-6';
const heading = 'text-[17px] leading-tight font-bold tracking-tight';
const hollow = 'm-0 py-2 text-[14px] leading-snug text-faint';

const firstLine = (text: string) => text.split('\n')[0];
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function sectionOf(folder: FolderDto): Section {
  const key = folder.key ?? '';
  const extra = EXTRAS.find((e) => key === `redes.${e}`);
  return extra ?? 'ideas';
}

function platformOf(folder: FolderDto): Platform | null {
  return PLATFORMS.find((pl) => folder.key === `redes.${pl}`) ?? null;
}

function Queued({ items }: { items: string[] }) {
  return (
    <>
      {items.map((body, i) => (
        <div key={`queued-${i}`} className={`${rowBorder} flex flex-col gap-0.5 py-3 opacity-60`}>
          <div className="text-[16px] leading-snug break-words">
            <Rich text={body} />
          </div>
          <span className="text-[13px] text-muted">Sin enviar</span>
        </div>
      ))}
    </>
  );
}

function IdeaRow({ p, note }: { p: FolderViewProps; note: NoteDto }) {
  const label = stripMarks(firstLine(note.body));
  const toggle = () => {
    const next = !note.reviewed;
    p.onPatch(note, { reviewed: next });
    p.onToast(next ? 'Idea publicada.' : 'Vuelve a por publicar.', () => p.onPatch({ ...note, reviewed: next }, { reviewed: !next }));
  };
  return (
    <SwipeRow note={note} className={rowBorder} onEdit={() => p.onEdit(note)} onDelete={() => p.onDelete(note)}>
      <div className="flex items-start gap-3 py-3">
        <button type="button" role="checkbox" aria-checked={note.reviewed} aria-label={`Publicada: ${label}`} className="cb relative after:absolute after:-inset-2.5 after:content-['']" disabled={!p.online} onClick={toggle}>
          {note.reviewed && <IconCheck width={14} height={14} strokeWidth={3} />}
        </button>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className={`text-[16px] leading-snug break-words ${note.reviewed ? 'text-muted' : ''}`}>
            <Rich text={note.body} />
          </div>
          <span className="text-[13px] text-muted">{shortWhen(new Date(note.createdAt), p.now)}</span>
        </div>
      </div>
    </SwipeRow>
  );
}

interface IdeasPanelProps {
  p: FolderViewProps;
  title: string;
  folder: FolderDto | null;
  notes: NoteDto[];
  seen: boolean;
  caption: string;
}

function IdeasPanel({ p, title, folder, notes, seen, caption }: IdeasPanelProps) {
  const shown = notes.filter((n) => n.reviewed === seen);
  const queued = folder && !seen ? (p.queued[folder.id] ?? []) : [];
  const empty = shown.length === 0 && queued.length === 0;
  return (
    <section aria-label={title} className={panel}>
      <div className="flex flex-col gap-1">
        <h2 className={heading}>{title}</h2>
        <span className="text-[13px] text-muted">{caption}</span>
      </div>
      <div className="flex flex-col">
        {empty && <p className={hollow}>{p.loading ? 'Cargando…' : seen ? `Todavía no marcaste ideas de ${title} como publicadas.` : `No hay ideas por publicar en ${title}.`}</p>}
        {shown.map((n) => (
          <IdeaRow key={n.clientId} p={p} note={n} />
        ))}
        <Queued items={queued} />
      </div>
      {folder && !seen && <AddLine label="Agregar idea" placeholder={`Una idea para ${folder.name}`} disabled={!p.online} onSubmit={(body) => p.onAdd(folder.id, body)} />}
    </section>
  );
}

function NoteCard({ p, note, preview }: { p: FolderViewProps; note: NoteDto; preview: boolean }) {
  const url = preview ? (extractUrls(note.body)[0] ?? null) : null;
  const own = url ? stripUrls(note.body).trim() : note.body;
  const title = note.link?.title || firstLine(own).trim();
  return (
    <SwipeRow note={note} className="rounded-[var(--r)]" onEdit={() => p.onEdit(note)} onDelete={() => p.onDelete(note)}>
      <article className="nrise flex min-w-0 flex-col gap-3 rounded-[var(--r)] border border-line p-5">
        <span aria-hidden="true" className="h-[3px] w-6 rounded-sm" style={{ background: 'var(--a)' }} />
        {url ? (
          <>
            {own && note.link?.title && firstLine(own).trim() !== note.link.title && (
              <div className="text-[16px] leading-snug break-words">
                <Rich text={own} />
              </div>
            )}
            <LinkPreviewCard url={url} title={title} description={note.link?.description ?? ''} image={note.link?.image ?? null} caption={shortWhen(new Date(note.createdAt), p.now)} color={p.folder.color} />
          </>
        ) : (
          <>
            <div className="text-[16px] leading-relaxed break-words">
              <Rich text={note.body} />
            </div>
            <span className="text-[13px] text-muted">{shortWhen(new Date(note.createdAt), p.now)}</span>
          </>
        )}
      </article>
    </SwipeRow>
  );
}

function CardsSection({ p, folder, preview, addLabel, addPlaceholder, emptyText }: { p: FolderViewProps; folder: FolderDto; preview: boolean; addLabel: string; addPlaceholder: string; emptyText: string }) {
  const queued = p.queued[folder.id] ?? [];

  useEffect(() => {
    if (!preview) return;
    for (const n of p.notes) if (!n.link && extractUrls(n.body).length > 0) p.onPreview(n);
  }, [preview, p.notes]);

  return (
    <div className="flex flex-col gap-5">
      <AddLine label={addLabel} placeholder={addPlaceholder} disabled={!p.online} onSubmit={(body) => p.onAdd(folder.id, body)} />
      {p.notes.length === 0 && queued.length === 0 ? (
        <p className="m-0 rounded-[var(--r)] border border-dashed border-line-strong px-5 py-8 text-center text-[14px] leading-snug text-faint">{p.loading ? 'Cargando…' : emptyText}</p>
      ) : (
        <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
          {p.notes.map((n) => (
            <NoteCard key={n.clientId} p={p} note={n} preview={preview} />
          ))}
          {queued.map((body, i) => (
            <article key={`queued-${i}`} className="flex min-w-0 flex-col gap-2 rounded-[var(--r)] border border-dashed border-line-strong p-5 opacity-60">
              <div className="text-[16px] leading-snug break-words">
                <Rich text={body} />
              </div>
              <span className="text-[13px] text-muted">Sin enviar</span>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function Seguimiento({ p, folder }: { p: FolderViewProps; folder: FolderDto }) {
  const queued = p.queued[folder.id] ?? [];
  return (
    <div className="flex flex-col gap-5">
      <Metrics online={p.online} now={p.now} onToast={p.onToast} />
      <section aria-label="Observaciones" className={`${panel} max-w-3xl`}>
        <div className="flex flex-col gap-1">
          <h2 className={heading}>Observaciones</h2>
          <span className="text-[13px] text-muted">Qué pasó cuando los números se movieron</span>
        </div>
        <div className="flex flex-col">
          {p.notes.length === 0 && queued.length === 0 && <p className={hollow}>{p.loading ? 'Cargando…' : 'Todavía no anotaste observaciones.'}</p>}
          {p.notes.map((n) => (
            <SwipeRow key={n.clientId} note={n} className={rowBorder} onEdit={() => p.onEdit(n)} onDelete={() => p.onDelete(n)}>
              <div className="flex flex-col gap-0.5 py-3">
                <div className="text-[16px] leading-snug break-words">
                  <Rich text={n.body} />
                </div>
                <span className="text-[13px] text-muted">{shortWhen(new Date(n.createdAt), p.now)}</span>
              </div>
            </SwipeRow>
          ))}
          <Queued items={queued} />
        </div>
        <AddLine label="Agregar observación" placeholder="Qué pasó esta semana" disabled={!p.online} onSubmit={(body) => p.onAdd(folder.id, body)} />
      </section>
    </div>
  );
}

function Mejorar({ p, folder }: { p: FolderViewProps; folder: FolderDto }) {
  const queued = p.queued[folder.id] ?? [];
  const ordered = useMemo(() => [...p.notes.filter((n) => !n.done), ...p.notes.filter((n) => n.done)], [p.notes]);
  const left = p.notes.filter((n) => !n.done).length;
  return (
    <section aria-label="Lista de cambios" className={`${panel} max-w-3xl`}>
      <div className="flex flex-col gap-1">
        <h2 className={heading}>Lista de cambios</h2>
        <span className="text-[13px] text-muted">{p.notes.length === 0 ? 'Nada pendiente' : `${plural(left, 'pendiente', 'pendientes')}${p.hasMore ? '+' : ''} · ${p.notes.length - left} ${p.notes.length - left === 1 ? 'hecho' : 'hechos'}`}</span>
      </div>
      <ul className="m-0 flex list-none flex-col p-0">
        {ordered.length === 0 && queued.length === 0 && <li className={hollow}>{p.loading ? 'Cargando…' : 'Todavía no anotaste nada para mejorar.'}</li>}
        {ordered.map((n) => (
          <li key={n.clientId} className={rowBorder}>
            <SwipeRow note={n} onEdit={() => p.onEdit(n)} onDelete={() => p.onDelete(n)}>
              <button type="button" role="checkbox" aria-checked={n.done} aria-label={stripMarks(firstLine(n.body))} className="gi" disabled={!p.online} onClick={() => p.onPatch(n, { done: !n.done })}>
                <span className="cb">{n.done && <IconCheck width={14} height={14} strokeWidth={3} />}</span>
                <span className={`min-w-0 flex-1 text-[16px] leading-snug break-words transition-colors duration-200 ${n.done ? 'text-faint line-through' : ''}`}>
                  <Inline text={firstLine(n.body)} />
                </span>
              </button>
            </SwipeRow>
          </li>
        ))}
        {queued.map((body, i) => (
          <li key={`queued-${i}`} className="gi pointer-events-none opacity-60">
            <span className="cb" aria-hidden="true" />
            <span className="line-clamp-2 min-w-0 flex-1 text-[15px] leading-snug">
              <Inline text={firstLine(body)} />
            </span>
            <span className="flex-none pt-0.5 text-[12px] text-faint">Sin enviar</span>
          </li>
        ))}
      </ul>
      <AddLine label="Agregar" placeholder="Algo para mejorar" disabled={!p.online} onSubmit={(body) => p.onAdd(folder.id, body)} />
    </section>
  );
}

export function RedesView(p: FolderViewProps) {
  const [seen, setSeen] = useState(false);
  const root = p.folders.find((f) => f.key === 'redes') ?? null;
  const section = sectionOf(p.folder);
  const platform = platformOf(p.folder);
  const isRoot = root?.id === p.folder.id;

  const byKey = useMemo(() => {
    const map = new Map<string, FolderDto>();
    for (const f of p.folders) if (f.key && f.key.startsWith('redes.')) map.set(f.key, f);
    return map;
  }, [p.folders]);

  const platforms = useMemo(() => PLATFORMS.map((pl) => ({ platform: pl, folder: byKey.get(`redes.${pl}`) ?? null })), [byKey]);

  const known = useMemo(() => new Set([...byKey.values()].map((f) => f.id)), [byKey]);

  const byFolder = useMemo(() => {
    const map = new Map<number, NoteDto[]>();
    for (const n of p.notes) {
      if (n.folderId === null) continue;
      const list = map.get(n.folderId);
      if (list) list.push(n);
      else map.set(n.folderId, [n]);
    }
    return map;
  }, [p.notes]);

  const others = useMemo(() => (isRoot ? p.notes.filter((n) => n.folderId === null || !known.has(n.folderId)) : []), [isRoot, p.notes, known]);

  const ideaNotes = useMemo(() => {
    if (section !== 'ideas') return [];
    if (!isRoot) return p.notes;
    return [...platforms.flatMap(({ folder }) => (folder ? (byFolder.get(folder.id) ?? []) : [])), ...others];
  }, [section, isRoot, p.notes, platforms, byFolder, others]);

  const pendingIdeas = ideaNotes.filter((n) => !n.reviewed).length;
  const publishedIdeas = ideaNotes.length - pendingIdeas;
  const mark = p.hasMore ? '+' : '';

  const ideasTotal = useMemo(() => {
    if (!root) return 0;
    if (platform) return p.folder.count;
    const inSections = EXTRAS.reduce((sum, e) => sum + (byKey.get(`redes.${e}`)?.count ?? 0), 0);
    return Math.max(0, root.count - inSections);
  }, [root, platform, p.folder.count, byKey]);

  const subtitle = section === 'ideas' ? `${plural(ideasTotal, 'idea guardada', 'ideas guardadas')} · una lista por plataforma` : SUBTITLES[section];
  const caption = isRoot ? 'Presencia y crecimiento' : section === 'ideas' ? 'Redes · Ideas' : 'Redes';

  const on = (active: boolean, color: string) => ({ className: `btn-line flex-none gap-2 ${active ? 'tint font-bold' : ''}`, style: active ? { borderColor: color } : undefined });

  return (
    <Shell {...p} icon={<IconShare width={28} height={28} />} caption={caption} title={p.folder.name} subtitle={subtitle}>
      {root && (
        <div className="scroll-thin -mx-5 flex gap-2 overflow-x-auto px-5 pb-4 md:mx-0 md:flex-wrap md:px-0" role="tablist" aria-label="Secciones de Redes">
          <button type="button" role="tab" aria-selected={section === 'ideas'} onClick={() => p.onOpenFolder(root)} {...on(section === 'ideas', root.color)}>
            Ideas
          </button>
          {EXTRAS.map((e) => {
            const f = byKey.get(`redes.${e}`);
            if (!f) return null;
            return (
              <button key={e} type="button" role="tab" aria-selected={section === e} onClick={() => p.onOpenFolder(f)} {...on(section === e, f.color)}>
                {f.name}
              </button>
            );
          })}
        </div>
      )}

      {section === 'ideas' && root && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 pb-5">
            <div className="scroll-thin -mx-5 flex gap-2 overflow-x-auto px-5 md:mx-0 md:flex-wrap md:px-0" role="group" aria-label="Plataforma">
              <button type="button" className="pill flex-none" aria-pressed={isRoot} onClick={() => p.onOpenFolder(root)}>
                Todas
              </button>
              {platforms.map(({ platform: pl, folder }) =>
                folder ? (
                  <button key={pl} type="button" className="pill flex-none gap-2" aria-pressed={platform === pl} onClick={() => p.onOpenFolder(folder)}>
                    {folder.name}
                    <span className="text-[13px] opacity-70">{folder.count}</span>
                  </button>
                ) : null,
              )}
            </div>
            <div className="flex gap-2" role="group" aria-label="Estado de las ideas">
              <button type="button" className="btn-line" aria-pressed={!seen} style={!seen ? { fontWeight: 700 } : undefined} onClick={() => setSeen(false)}>
                Por publicar · {pendingIdeas}
                {mark}
              </button>
              <button type="button" className="btn-line" aria-pressed={seen} style={seen ? { fontWeight: 700 } : undefined} onClick={() => setSeen(true)}>
                Publicadas · {publishedIdeas}
                {mark}
              </button>
            </div>
          </div>

          {isRoot ? (
            <div className="grid items-start gap-5 lg:grid-cols-3">
              {platforms.map(({ folder }) => {
                if (!folder) return null;
                const list = byFolder.get(folder.id) ?? [];
                return <IdeasPanel key={folder.id} p={p} title={folder.name} folder={folder} notes={list} seen={seen} caption={plural(folder.count, 'idea', 'ideas')} />;
              })}
              {others.length > 0 && <IdeasPanel p={p} title="Sin plataforma" folder={null} notes={others} seen={seen} caption="Guardadas en Redes sin elegir plataforma" />}
            </div>
          ) : (
            <div className="max-w-3xl">
              <IdeasPanel p={p} title={p.folder.name} folder={p.folder} notes={p.notes} seen={seen} caption={plural(p.folder.count, 'idea', 'ideas')} />
            </div>
          )}
        </>
      )}

      {section === 'identidad' && <CardsSection p={p} folder={p.folder} preview={false} addLabel="Agregar nota" addPlaceholder="Tu bio, tu tono, tus colores…" emptyText="Todavía no escribiste nada de tu identidad. Empezá por tu bio o por cómo querés sonar." />}
      {section === 'referentes' && <CardsSection p={p} folder={p.folder} preview addLabel="Agregar referente" addPlaceholder="@usuario o link del perfil" emptyText="Todavía no sumaste referentes. Pegá el link de un perfil que te inspire." />}
      {section === 'seguimiento' && <Seguimiento p={p} folder={p.folder} />}
      {section === 'mejorar' && <Mejorar p={p} folder={p.folder} />}

      <MoreButton p={p} />
      <p className="pt-5 text-[13px] text-muted">{HINTS[section]}</p>
    </Shell>
  );
}
