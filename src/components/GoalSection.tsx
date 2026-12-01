'use client';

import { useState } from 'react';
import type { FolderDto, HomeList, NoteDto } from '@/lib/types';
import { IconCheck, IconChevron } from './icons';
import { Inline } from './Rich';

export interface GoalSectionProps {
  desktop: boolean;
  lists: HomeList[];
  folders: FolderDto[];
  queued: Record<number, string[]>;
  onToggle: (note: NoteDto) => void;
  onAdd: (folderId: number, body: string) => void;
  onOpen: (folder: FolderDto) => void;
  onOpenKey: (key: string) => void;
}

const OTHER_KEYS = ['objetivos.semanales', 'objetivos.mensuales', 'objetivos.extras'];

const firstLine = (text: string) => text.split('\n')[0];

function Head({ list, onOpen }: { list: HomeList; onOpen: () => void }) {
  const pct = list.total > 0 ? Math.round((list.done / list.total) * 100) : 0;
  return (
    <div className="flex flex-col gap-2 pb-2">
      <div className="flex items-center gap-2.5">
        <span className="kd" />
        <button type="button" onClick={onOpen} className="min-w-0 flex-1 truncate text-left text-[17px] font-bold tracking-tight">
          {list.name}
        </button>
        {list.total > 0 && (
          <span className="flex-none text-[13px] font-medium text-muted">
            {list.done}/{list.total}
          </span>
        )}
      </div>
      <span className="gbar" aria-hidden="true">
        <span style={{ width: `${pct}%` }} />
      </span>
    </div>
  );
}

function Body({
  list,
  queued,
  onToggle,
  onAdd,
  onMore,
}: {
  list: HomeList;
  queued: string[];
  onToggle: (note: NoteDto) => void;
  onAdd: (folderId: number, body: string) => void;
  onMore: () => void;
}) {
  const [value, setValue] = useState('');
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      {list.items.length === 0 && queued.length === 0 ? (
        <p className="px-1.5 pt-1 text-[14px] text-faint">Todavía no hay objetivos en esta lista.</p>
      ) : (
        <ul className="flex flex-col">
          {list.items.map((n) => (
            <li key={n.id}>
              <button type="button" role="checkbox" aria-checked={n.done} className="gi" onClick={() => onToggle(n)}>
                <span className="cb">{n.done && <IconCheck width={14} height={14} strokeWidth={3} />}</span>
                <span className={`line-clamp-2 min-w-0 flex-1 text-[15px] leading-snug transition-colors duration-200 ${n.done ? 'text-faint line-through' : ''}`}>
                  <Inline text={firstLine(n.body)} />
                </span>
              </button>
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
      )}
      {list.total > list.items.length && (
        <button type="button" className="px-1.5 text-left text-[13px] text-muted underline underline-offset-2" onClick={onMore}>
          Ver las {list.total}
        </button>
      )}
      <form
        className="mt-auto pt-1"
        onSubmit={(e) => {
          e.preventDefault();
          const body = value.trim();
          if (!body) return;
          onAdd(list.folderId, body);
          setValue('');
        }}
      >
        <input
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-label={`Agregar a ${list.name}`}
          placeholder="+ Agregar"
          enterKeyHint="done"
          autoComplete="off"
          className="gadd placeholder:text-faint"
        />
      </form>
    </div>
  );
}

export function GoalSection(p: GoalSectionProps) {
  const [open, setOpen] = useState<Record<string, boolean>>({ 'objetivos.diarios': true });
  const byId = new Map(p.folders.map((f) => [f.id, f]));
  const others = OTHER_KEYS.map((key) => p.folders.find((f) => f.key === key)).filter((f): f is FolderDto => f !== undefined && !f.locked);
  if (p.lists.length === 0 && others.length === 0) return null;
  const accent = p.folders.find((f) => f.key === 'objetivos')?.color;

  const openList = (list: HomeList) => {
    const folder = byId.get(list.folderId);
    if (folder) p.onOpen(folder);
  };

  const otherTerms = others.length > 0 && (
    <div className="gcard" style={{ ['--a' as string]: accent }}>
      <h3 className="pb-2.5 text-[17px] font-bold tracking-tight">Otros plazos</h3>
      <div className="flex flex-wrap gap-2">
        {others.map((f) => (
          <button key={f.id} type="button" className="pill" onClick={() => p.onOpen(f)}>
            {f.name}
            <span className="pl-2 text-muted">{f.count}</span>
          </button>
        ))}
      </div>
    </div>
  );

  if (!p.desktop) {
    const shown = p.lists.filter((l) => l.total > 0 || (p.queued[l.folderId]?.length ?? 0) > 0 || open[l.key] === true);
    const quiet = p.lists.filter((l) => !shown.includes(l));
    return (
      <section aria-label="Objetivos" className="pb-5">
        <div className="flex items-baseline justify-between gap-3 pb-2">
          <h2 className="text-[17px] font-bold tracking-tight">Objetivos</h2>
          <button type="button" className="text-[13px] text-muted underline underline-offset-2" onClick={() => p.onOpenKey('objetivos')}>
            Ver todos
          </button>
        </div>
        <div className="flex flex-col gap-2.5">
          {shown.map((list) => {
            const isOpen = open[list.key] === true;
            return (
              <div key={list.key} className="gcard" style={{ ['--a' as string]: list.color }}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={`goals-${list.folderId}`}
                  onClick={() => setOpen((prev) => ({ ...prev, [list.key]: !isOpen }))}
                  className="flex min-h-11 w-full items-center gap-2.5 text-left"
                >
                  <span className="kd" />
                  <span className="min-w-0 flex-1 truncate text-[16px] font-bold">{list.name}</span>
                  {list.total > 0 && (
                    <span className="flex-none text-[13px] font-medium text-muted">
                      {list.done}/{list.total}
                    </span>
                  )}
                  <IconChevron width={18} height={18} className={`flex-none text-faint transition-transform ${isOpen ? 'rotate-90' : ''}`} />
                </button>
                {isOpen && (
                  <div id={`goals-${list.folderId}`} className="vfade pt-1">
                    <Body list={list} queued={p.queued[list.folderId] ?? []} onToggle={p.onToggle} onAdd={p.onAdd} onMore={() => openList(list)} />
                  </div>
                )}
              </div>
            );
          })}
          {quiet.length > 0 && (
            <div className="gcard" style={{ ['--a' as string]: accent }}>
              <h3 className="pb-2.5 text-[15px] font-bold tracking-tight">Sin objetivos todavía</h3>
              <div className="flex flex-wrap gap-2">
                {quiet.map((list) => (
                  <button key={list.key} type="button" className="pill" onClick={() => setOpen((prev) => ({ ...prev, [list.key]: true }))}>
                    {list.name}
                  </button>
                ))}
              </div>
            </div>
          )}
          {otherTerms}
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby="goals-title" className="mb-8">
      <div className="flex items-baseline justify-between gap-3 pb-3">
        <h2 id="goals-title" className="text-[20px] font-bold tracking-tight">
          Objetivos
        </h2>
        <button type="button" className="text-[13px] text-muted underline underline-offset-2" onClick={() => p.onOpenKey('objetivos')}>
          Ver todos
        </button>
      </div>
      <div className="ggrid">
        {p.lists.map((list) => (
          <div key={list.key} className="gcard" style={{ ['--a' as string]: list.color }}>
            <Head list={list} onOpen={() => openList(list)} />
            <Body list={list} queued={p.queued[list.folderId] ?? []} onToggle={p.onToggle} onAdd={p.onAdd} onMore={() => openList(list)} />
          </div>
        ))}
        {otherTerms}
      </div>
    </section>
  );
}
