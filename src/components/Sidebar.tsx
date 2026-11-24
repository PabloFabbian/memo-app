'use client';

import { useMemo } from 'react';
import type { FolderDto, StatsDto } from '@/lib/types';
import { IconLock, IconLogout, IconPalette, IconPlus, IconUnlock } from './icons';

export interface SidebarProps {
  folders: FolderDto[];
  stats: StatsDto | null;
  folderId: number | null;
  unfiled: boolean;
  anyUnlocked: boolean;
  authEnabled: boolean;
  onAll: () => void;
  onUnfiled: () => void;
  onFolder: (f: FolderDto) => void;
  onNewFolder: () => void;
  onTheme: () => void;
  onImport: () => void;
  onLockAll: () => void;
  onLogout: () => void;
}

export function Sidebar(p: SidebarProps) {
  const roots = useMemo(() => p.folders.filter((f) => f.parentId === null).sort((a, b) => a.position - b.position), [p.folders]);
  const activeRoot = useMemo(() => {
    let cursor = p.folders.find((f) => f.id === p.folderId);
    while (cursor && cursor.parentId !== null) cursor = p.folders.find((f) => f.id === cursor?.parentId);
    return cursor?.id ?? null;
  }, [p.folders, p.folderId]);

  return (
    <nav aria-label="Principal" className="flex h-full min-h-0 flex-col gap-0.5 px-3 pt-4 pb-5">
      <div className="scroll-thin flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto">
        <button type="button" className="ni" aria-current={p.folderId === null && !p.unfiled} onClick={p.onAll}>
          <span className="w-[22px] flex-none" />
          <span className="truncate">Todo</span>
          {p.stats && <span className="ct">{p.stats.total}</span>}
        </button>
        <button type="button" className="ni" aria-current={p.unfiled} onClick={p.onUnfiled}>
          <span className="w-[22px] flex-none" />
          <span className="truncate">Sin carpeta</span>
          {p.stats && <span className="ct">{p.stats.unfiled}</span>}
        </button>
        <div className="px-3 pt-[18px] pb-1.5 text-[13px] font-bold">Carpetas</div>
        {roots.map((f) => (
          <button
            key={f.id}
            type="button"
            className="ni tinted"
            aria-current={activeRoot === f.id && !p.unfiled}
            style={{ ['--a' as string]: f.color }}
            onClick={() => p.onFolder(f)}
          >
            <span className="flex w-[22px] flex-none items-center justify-center">
              <span className="kd" />
            </span>
            <span className="truncate">{f.name}</span>
            {f.hasPassword && (f.locked ? <IconLock width={13} height={13} className="ml-auto flex-none" /> : <IconUnlock width={13} height={13} className="ml-auto flex-none" />)}
            {!f.locked && <span className={`ct ${f.hasPassword ? 'ml-0' : ''}`}>{f.count}</span>}
          </button>
        ))}
      </div>
      <div className="flex flex-none flex-col gap-0.5 border-t border-line pt-4">
        <button type="button" className="ni" onClick={p.onImport}>
          <span className="w-[22px] flex-none" />
          <span className="truncate">Traer de WhatsApp</span>
        </button>
        <button type="button" className="ni" onClick={p.onNewFolder}>
          <span className="flex w-[22px] flex-none justify-center">
            <IconPlus width={16} height={16} />
          </span>
          <span className="truncate">Nueva carpeta</span>
        </button>
        <button type="button" className="ni" onClick={p.onTheme}>
          <span className="flex w-[22px] flex-none justify-center">
            <IconPalette width={16} height={16} />
          </span>
          <span className="truncate">Tema</span>
        </button>
        {p.anyUnlocked && (
          <button type="button" className="ni" onClick={p.onLockAll}>
            <span className="flex w-[22px] flex-none justify-center">
              <IconLock width={16} height={16} />
            </span>
            <span className="truncate">Bloquear carpetas</span>
          </button>
        )}
        {p.authEnabled && (
          <button type="button" className="ni" onClick={p.onLogout}>
            <span className="flex w-[22px] flex-none justify-center">
              <IconLogout width={16} height={16} />
            </span>
            <span className="truncate">Salir</span>
          </button>
        )}
      </div>
    </nav>
  );
}
