'use client';

import { useMemo, useState } from 'react';
import type { FolderDto, NoteFilter } from '@/lib/types';
import { IconCalendar, IconChevron, IconInbox, IconLock, IconLogout, IconPalette, IconPlus, IconTask, IconUnlock, IconUpload } from './icons';

export interface SidebarProps {
  appName: string;
  folders: FolderDto[];
  folderId: number | null;
  filter: NoteFilter | null;
  anyUnlocked: boolean;
  authEnabled: boolean;
  onAll: () => void;
  onFilter: (f: NoteFilter) => void;
  onFolder: (f: FolderDto) => void;
  onNewFolder: () => void;
  onTheme: () => void;
  onImport: () => void;
  onLockAll: () => void;
  onLogout: () => void;
}

const item =
  'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-[7px] text-left text-[15px] hover:bg-surface aria-[current=true]:bg-surface-2 aria-[current=true]:font-semibold';

export function Sidebar(p: SidebarProps) {
  const roots = useMemo(() => p.folders.filter((f) => f.parentId === null).sort((a, b) => a.position - b.position), [p.folders]);
  const childrenOf = useMemo(() => {
    const map = new Map<number, FolderDto[]>();
    for (const f of p.folders) {
      if (f.parentId === null) continue;
      const list = map.get(f.parentId) ?? [];
      list.push(f);
      map.set(f.parentId, list);
    }
    for (const list of map.values()) list.sort((a, b) => a.position - b.position);
    return map;
  }, [p.folders]);

  const activeChain = useMemo(() => {
    const set = new Set<number>();
    let cursor = p.folders.find((f) => f.id === p.folderId);
    while (cursor) {
      set.add(cursor.id);
      cursor = cursor.parentId === null ? undefined : p.folders.find((f) => f.id === cursor?.parentId);
    }
    return set;
  }, [p.folders, p.folderId]);

  const [open, setOpen] = useState<Set<number>>(new Set());
  const toggle = (id: number) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const renderFolder = (f: FolderDto, depth: number) => {
    const kids = childrenOf.get(f.id) ?? [];
    const expanded = (open.has(f.id) || activeChain.has(f.id)) && !f.locked;
    const current = p.folderId === f.id && p.filter === null;
    return (
      <li key={f.id}>
        <div className="flex items-center" style={{ paddingLeft: depth * 14, ['--a' as string]: f.color }}>
          {kids.length > 0 ? (
            <button
              type="button"
              aria-label={expanded ? `Contraer ${f.name}` : `Expandir ${f.name}`}
              aria-expanded={expanded}
              onClick={() => toggle(f.id)}
              className="grid h-8 w-6 shrink-0 place-items-center text-faint"
            >
              <IconChevron width={14} height={14} className={`transition-transform ${expanded ? 'rotate-90' : ''}`} />
            </button>
          ) : (
            <span className="w-6 shrink-0" />
          )}
          <button type="button" aria-current={current} onClick={() => p.onFolder(f)} className={item}>
            <span className="dot h-2 w-2 shrink-0 rounded-full" />
            <span className="min-w-0 flex-1 truncate">{f.name}</span>
            {f.hasPassword &&
              (f.locked ? <IconLock width={14} height={14} className="text-faint" /> : <IconUnlock width={14} height={14} className="text-faint" />)}
            {!f.locked && f.count > 0 && <span className="text-[12px] tabular-nums text-faint">{f.count}</span>}
          </button>
        </div>
        {expanded && kids.length > 0 && <ul>{kids.map((k) => renderFolder(k, depth + 1))}</ul>}
      </li>
    );
  };

  return (
    <nav aria-label="Principal" className="flex h-full min-h-0 flex-col">
      <div className="px-4 pt-[max(16px,env(safe-area-inset-top))] pb-3 text-[18px] font-semibold tracking-tight">{p.appName}</div>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        <ul>
          <li>
            <button type="button" aria-current={p.folderId === null && p.filter === null} onClick={p.onAll} className={item}>
              <IconInbox />
              <span className="flex-1">Todo</span>
            </button>
          </li>
          <li>
            <button type="button" aria-current={p.filter === 'tasks'} onClick={() => p.onFilter('tasks')} className={item}>
              <IconTask />
              <span className="flex-1">Tareas</span>
            </button>
          </li>
          <li>
            <button type="button" aria-current={p.filter === 'events'} onClick={() => p.onFilter('events')} className={item}>
              <IconCalendar />
              <span className="flex-1">Agenda</span>
            </button>
          </li>
        </ul>
        <div className="mt-4 mb-1 flex items-center justify-between px-2.5 text-[12px] font-semibold tracking-wide text-faint uppercase">
          Carpetas
          <button type="button" onClick={p.onNewFolder} aria-label="Nueva carpeta" className="grid h-7 w-7 place-items-center rounded-full text-muted hover:bg-surface">
            <IconPlus width={16} height={16} />
          </button>
        </div>
        <ul>{roots.map((f) => renderFolder(f, 0))}</ul>
      </div>
      <div className="border-t border-line px-2 py-2 pb-[max(8px,env(safe-area-inset-bottom))]">
        <button type="button" onClick={p.onTheme} className={item}>
          <IconPalette />
          Tema
        </button>
        <button type="button" onClick={p.onImport} className={item}>
          <IconUpload />
          Importar de WhatsApp
        </button>
        {p.anyUnlocked && (
          <button type="button" onClick={p.onLockAll} className={item}>
            <IconLock />
            Bloquear carpetas
          </button>
        )}
        {p.authEnabled && (
          <button type="button" onClick={p.onLogout} className={item}>
            <IconLogout />
            Salir
          </button>
        )}
      </div>
    </nav>
  );
}
