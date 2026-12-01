'use client';

import { useEffect, useMemo, useState } from 'react';
import { isAside } from '@/lib/access';
import { classify } from '@/lib/classify';
import { UNFILED_COLOR } from '@/lib/seed';
import { dayLabel, formatEvent, formatTime, longDate } from '@/lib/time';
import type { BandejaDto, BandejaItem, FolderDto, NoteDto, Source } from '@/lib/types';
import { IconBack, IconInbox, IconLock, IconSearch } from './icons';
import { Rich } from './Rich';
import { SwipeRow } from './SwipeRow';

const DRAFT = 'mn_draft';
const SOURCE: Record<Source, string> = { telegram: 'Telegram', web: 'Web', whatsapp: 'WhatsApp' };

export interface BandejaProps {
  data: BandejaDto | null;
  folders: FolderDto[];
  now: Date;
  fade: boolean;
  online: boolean;
  onSubmit: (body: string) => void;
  onAccept: (items: BandejaItem[]) => void;
  onMove: (note: NoteDto, folderId: number) => void;
  onUndo: (note: NoteDto) => void;
  onEdit: (note: NoteDto) => void;
  onDelete: (note: NoteDto) => void;
  onHome: () => void;
  onSearch: () => void;
}

function pathOf(folders: Map<number, FolderDto>, id: number): string {
  const f = folders.get(id);
  if (!f) return '';
  const parent = f.parentId !== null ? folders.get(f.parentId) : undefined;
  return parent ? `${parent.name} › ${f.name}` : f.name;
}

function FolderTag({ folder, label, lead }: { folder: FolderDto | undefined; label: string; lead?: string }) {
  if (!folder) return null;
  return (
    <span className="tint ink inline-flex min-w-0 max-w-full items-center gap-2 rounded-[var(--rc)] px-3 py-1.5 text-[13px] leading-tight font-medium" style={{ ['--a' as string]: folder.color }}>
      <span className="kd" />
      <span className="truncate">
        {lead}
        {label}
      </span>
    </span>
  );
}

function Composer({ folders, now, onSubmit }: { folders: FolderDto[]; now: Date; onSubmit: (body: string) => void }) {
  const [value, setValue] = useState('');

  useEffect(() => {
    try {
      const saved = localStorage.getItem(DRAFT);
      if (saved) setValue(saved);
    } catch {}
  }, []);

  const change = (next: string) => {
    setValue(next);
    try {
      if (next) localStorage.setItem(DRAFT, next);
      else localStorage.removeItem(DRAFT);
    } catch {}
  };

  const hint = useMemo(() => {
    const body = value.trim();
    if (body.length < 3) return null;
    const c = classify(body, now);
    const target = c.folderKey ? folders.find((f) => f.key === c.folderKey) : undefined;
    const byId = new Map(folders.map((f) => [f.id, f]));
    if (c.eventAt) {
      const eventos = folders.find((f) => f.key === 'eventos');
      return { lead: 'Detecté fecha y hora', text: `${target && target.key !== 'eventos' ? `${pathOf(byId, target.id)} · ` : 'Eventos · '}${formatEvent(c.eventAt, c.eventHasTime)}`, color: (target ?? eventos)?.color };
    }
    if (target) return { lead: 'Va a', text: pathOf(byId, target.id), color: target.color };
    return null;
  }, [value, now, folders]);

  const send = () => {
    const body = value.trim();
    if (!body) return;
    onSubmit(body);
    change('');
  };

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <div className="flex gap-3">
        <input
          className="pillinput min-h-12 min-w-0 flex-1 px-4 text-[16px]"
          style={{ borderRadius: 'var(--rc)' }}
          aria-label="Nueva nota"
          type="text"
          value={value}
          placeholder="Escribí una nota…"
          onChange={(e) => change(e.target.value)}
        />
        <button type="submit" disabled={!value.trim()} className="btn-dark px-6 disabled:opacity-40">
          Enviar
        </button>
      </div>
      {hint && (
        <div
          className="tint ink vfade flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[var(--rc)] px-4 py-3 text-[14px] font-medium"
          style={{ ['--a' as string]: hint.color ?? UNFILED_COLOR }}
          role="status"
        >
          <span>{hint.lead}</span>
          <span aria-hidden="true">→</span>
          <span className="min-w-0 truncate">{hint.text}</span>
        </div>
      )}
    </form>
  );
}

export function Bandeja(p: BandejaProps) {
  const { data, folders, now } = p;
  const [open, setOpen] = useState<number | null>(null);
  const byId = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders]);
  const targets = useMemo(() => {
    const parents = new Set(folders.filter((f) => !isAside(f.key)).map((f) => f.parentId).filter((id): id is number => id !== null));
    return folders.filter((f) => !parents.has(f.id)).sort((a, b) => pathOf(byId, a.id).localeCompare(pathOf(byId, b.id), 'es'));
  }, [folders, byId]);
  const items = data?.items ?? [];
  const suggested = items.filter((i) => i.suggestion && !byId.get(i.suggestion.folderId)?.locked);
  const total = data?.total ?? 0;

  useEffect(() => {
    if (open !== null && !items.some((i) => i.note.id === open)) setOpen(null);
  }, [items, open]);

  const when = (n: NoteDto) => `${dayLabel(new Date(n.createdAt), now)} ${formatTime(new Date(n.createdAt))} · ${SOURCE[n.source]}`;

  return (
    <div className={`scroll-thin min-h-0 flex-1 overflow-y-auto ${p.fade ? 'vfade' : ''}`}>
      <header className="flex items-center gap-2 border-b border-line px-3 pt-[env(safe-area-inset-top)] md:hidden" style={{ minHeight: 56 }}>
        <button type="button" onClick={p.onHome} aria-label="Volver al inicio" className="grid h-10 w-10 flex-none place-items-center rounded-full hover:bg-surface">
          <IconBack />
        </button>
        <h1 className="min-w-0 flex-1 truncate text-[20px] font-bold tracking-tight">Bandeja</h1>
        <button type="button" onClick={p.onSearch} aria-label="Buscar" className="grid h-10 w-10 flex-none place-items-center rounded-full hover:bg-surface">
          <IconSearch />
        </button>
      </header>

      <div className="px-5 pt-5 pb-10 md:px-12 md:pt-9 md:pb-14">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 pb-6 md:pb-7">
          <div className="flex items-center gap-4 md:gap-5">
            <span className="tint deep hidden h-14 w-14 flex-none items-center justify-center rounded-[var(--rc)] md:flex" style={{ ['--a' as string]: UNFILED_COLOR }}>
              <IconInbox width={28} height={28} />
            </span>
            <div className="flex min-w-0 flex-col gap-1 md:gap-2">
              <span className="hidden text-[13px] text-muted md:block">Entrada</span>
              <h1 className="ink hidden text-[44px] leading-none font-bold tracking-[-0.045em] md:block" style={{ ['--a' as string]: UNFILED_COLOR }}>
                Bandeja
              </h1>
              <span className="text-[13px] text-muted">
                {total === 0 ? 'Todo en orden' : `${total} sin clasificar`} · {longDate(now).toLowerCase()}
              </span>
            </div>
          </div>
          {suggested.length > 0 && (
            <button type="button" className="btn-line" disabled={!p.online} onClick={() => p.onAccept(suggested)}>
              Aceptar {suggested.length === 1 ? 'la sugerida' : `las ${suggested.length} sugeridas`}
            </button>
          )}
        </div>

        <p className="mb-6 max-w-[620px] text-[15px] leading-snug text-muted">
          Llegaron por Telegram o por la web y el clasificador no estuvo seguro. Aceptá la sugerencia o elegí carpeta; lo demás se ordena solo.
        </p>

        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="flex min-w-0 flex-col gap-4">
            <Composer folders={folders} now={now} onSubmit={p.onSubmit} />

            <div className="flex items-center justify-between pt-4">
              <h2 className="text-[17px] leading-tight font-bold tracking-tight">Sin clasificar</h2>
              <span className="text-[13px] text-muted">{total}</span>
            </div>

            {data === null && <p className="py-10 text-center text-[14px] text-faint">Cargando…</p>}
            {data !== null && items.length === 0 && <p className="rounded-[var(--r)] border border-line px-6 py-10 text-center text-[14px] text-faint">La Bandeja está al día.</p>}

            {items.map((item) => {
              const { note, suggestion } = item;
              const sf = suggestion ? byId.get(suggestion.folderId) : undefined;
              const usable = sf !== undefined && !sf.locked;
              const expanded = open === note.id;
              return (
                <SwipeRow key={note.clientId} className="rounded-[var(--r)]" onEdit={() => p.onEdit(note)} onDelete={() => p.onDelete(note)}>
                <article className="nrise flex flex-col gap-3.5 rounded-[var(--r)] border border-line p-5 md:p-6">
                  <span className="text-[13px] text-muted">{when(note)}</span>
                  <div className="m-0 text-[18px] leading-[1.3] font-medium tracking-[-0.02em] break-words md:text-[21px]">
                    <Rich text={note.body} />
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    {usable && sf ? <FolderTag folder={sf} lead="Sugerido · " label={`${pathOf(byId, sf.id)} · ${suggestion!.confidence}%`} /> : <span className="inline-flex items-center rounded-[var(--rc)] bg-surface px-3 py-1.5 text-[13px] font-medium text-muted">Sin sugerencia</span>}
                    {usable && (
                      <button type="button" className="btn-dark" disabled={!p.online} onClick={() => p.onMove(note, sf!.id)}>
                        Aceptar
                      </button>
                    )}
                    <button
                      type="button"
                      className={usable ? 'btn-line' : 'btn-dark'}
                      aria-expanded={expanded}
                      onClick={() => {
                        setOpen(open === note.id ? null : note.id);
                      }}
                    >
                      Mover a…
                    </button>
                  </div>
                  {expanded && (
                    <div className="vfade flex flex-col gap-2.5 border-t border-line pt-3">
                      <span className="pt-1 text-[13px] text-muted">Elegí una carpeta</span>
                      <div className="flex flex-wrap gap-2">
                        {targets.map((f) => (
                          <button key={f.id} type="button" className="btn-line gap-2" disabled={f.locked || !p.online} onClick={() => p.onMove(note, f.id)} style={{ ['--a' as string]: f.color }}>
                            <span className="kd" />
                            <span>{pathOf(byId, f.id)}</span>
                            {(f.hasPassword || f.locked) && <IconLock width={13} height={13} className="flex-none" />}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </article>
                </SwipeRow>
              );
            })}
          </div>

          <section className="flex min-w-0 flex-col gap-4 rounded-[var(--r)] border border-line p-5 md:p-6 lg:sticky lg:top-6" aria-label="Registro de hoy">
            <div className="flex flex-col gap-1">
              <h2 className="text-[17px] leading-tight font-bold tracking-tight">Registro de hoy</h2>
              <span className="text-[13px] text-muted">Clasificadas solas</span>
            </div>
            {(data?.today.length ?? 0) === 0 ? (
              <p className="text-[14px] text-faint">{data === null ? 'Cargando…' : 'Todavía no se clasificó nada hoy.'}</p>
            ) : (
              <div className="flex flex-col">
                {data!.today.map((n, i, all) => {
                  const f = n.folderId !== null ? byId.get(n.folderId) : undefined;
                  return (
                    <SwipeRow key={n.clientId} className="border-b border-line last:border-b-0" onEdit={() => p.onEdit(n)} onDelete={() => p.onDelete(n)}>
                      <div className={`flex items-start gap-3 py-3.5 ${i === 0 ? 'pt-0' : ''} ${i === all.length - 1 ? 'pb-0' : ''}`}>
                        <span className="w-10 flex-none pt-0.5 text-[13px] text-muted">{formatTime(new Date(n.createdAt))}</span>
                        <div className="flex min-w-0 flex-1 flex-col gap-2">
                          <div className="line-clamp-3 text-[15px] leading-[1.35] break-words">
                            <Rich text={n.body} />
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                            <FolderTag folder={f} label={f ? pathOf(byId, f.id) : ''} />
                            <button type="button" className="min-h-9 flex-none px-2.5 text-[14px] font-medium text-muted underline hover:text-fg disabled:opacity-40" disabled={!p.online} onClick={() => p.onUndo(n)}>
                              Deshacer
                            </button>
                          </div>
                        </div>
                      </div>
                    </SwipeRow>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
