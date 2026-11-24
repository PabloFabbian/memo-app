'use client';

import { useMemo } from 'react';
import { UNFILED_COLOR } from '@/lib/seed';
import type { FolderDto, HomeDto, StatsDto } from '@/lib/types';
import { FolderIcon } from './folderIcon';
import { IconHome, IconInbox, IconLines, IconLock, IconLogout, IconPalette, IconPlus, IconUnlock, IconUpload } from './icons';

export interface SidebarProps {
  folders: FolderDto[];
  stats: StatsDto | null;
  home: HomeDto | null;
  outboxCount: number;
  atHome: boolean;
  atAll: boolean;
  unfiled: boolean;
  folderId: number | null;
  anyUnlocked: boolean;
  authEnabled: boolean;
  onHome: () => void;
  onAll: () => void;
  onUnfiled: () => void;
  onFolder: (f: FolderDto) => void;
  onNewFolder: () => void;
  onTheme: () => void;
  onImport: () => void;
  onLockAll: () => void;
  onLogout: () => void;
}

const slot = 'flex w-[22px] flex-none items-center justify-center';

export function Sidebar(p: SidebarProps) {
  const roots = useMemo(() => p.folders.filter((f) => f.parentId === null).sort((a, b) => a.position - b.position), [p.folders]);
  const activeRoot = useMemo(() => {
    let cursor = p.folders.find((f) => f.id === p.folderId);
    while (cursor && cursor.parentId !== null) cursor = p.folders.find((f) => f.id === cursor?.parentId);
    return cursor?.id ?? null;
  }, [p.folders, p.folderId]);
  const kids = useMemo(
    () => (activeRoot === null ? [] : p.folders.filter((f) => f.parentId === activeRoot).sort((a, b) => a.position - b.position)),
    [p.folders, activeRoot],
  );

  const goals = p.home?.goals;

  return (
    <nav aria-label="Principal" className="flex h-full min-h-0 flex-col gap-3 px-3.5 pt-5 pb-5">
      <div className="scroll-thin flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
        <div className="flex flex-col gap-0.5">
          <button type="button" className="ni" aria-current={p.atHome} onClick={p.onHome}>
            <span className={slot}>
              <IconHome width={22} height={22} />
            </span>
            <span className="truncate">Inicio</span>
          </button>
          <button type="button" className="ni" aria-current={p.atAll} onClick={p.onAll}>
            <span className={slot}>
              <IconLines width={22} height={22} />
            </span>
            <span className="truncate">Todo</span>
            {p.stats && <span className="ct">{p.stats.total}</span>}
          </button>
          <button type="button" className="ni tinted" aria-current={p.unfiled} style={{ ['--a' as string]: UNFILED_COLOR }} onClick={p.onUnfiled}>
            <span className={`${slot} deep`}>
              <IconInbox width={22} height={22} />
            </span>
            <span className="truncate">Bandeja</span>
            {p.stats && <span className="ct">{p.stats.unfiled}</span>}
          </button>
          {roots.map((f) => {
            const open = activeRoot === f.id && kids.length > 0;
            const rootCurrent = activeRoot === f.id && !p.unfiled && !open;
            return (
              <div key={f.id} className="flex flex-col gap-0.5">
                <button type="button" className="ni tinted" aria-current={rootCurrent} style={{ ['--a' as string]: f.color }} onClick={() => p.onFolder(f)}>
                  <span className={`${slot} deep`}>
                    <FolderIcon folderKey={f.key} width={22} height={22} />
                  </span>
                  <span className="truncate">{f.name}</span>
                  {f.hasPassword && (f.locked ? <IconLock width={14} height={14} className="ml-auto flex-none" /> : <IconUnlock width={14} height={14} className="ml-auto flex-none" />)}
                  {!f.locked && (
                    <span className={`ct ${f.hasPassword ? 'ml-0' : ''}`}>
                      {f.key === 'objetivos' && goals && goals.total > 0 ? `${goals.done}/${goals.total}` : f.count}
                    </span>
                  )}
                </button>
                {open &&
                  kids.map((k) => (
                    <button
                      key={k.id}
                      type="button"
                      className="ni tinted"
                      aria-current={p.folderId === k.id}
                      style={{ ['--a' as string]: f.color, paddingLeft: 46 }}
                      onClick={() => p.onFolder(k)}
                    >
                      <span className="kd" />
                      <span className="truncate">{k.name}</span>
                      {!k.locked && <span className="ct">{k.count > 0 ? k.count : ''}</span>}
                    </button>
                  ))}
              </div>
            );
          })}
        </div>
        <button type="button" className="btn-dash" onClick={p.onNewFolder}>
          <IconPlus width={18} height={18} />
          Nueva carpeta
        </button>
      </div>
      <div className="flex flex-none flex-col gap-0.5 border-t border-line pt-3">
        <button type="button" className="ni !min-h-10 !text-[14px] text-muted" onClick={p.onImport}>
          <span className={slot}>
            <IconUpload width={16} height={16} />
          </span>
          <span className="truncate">Traer de WhatsApp</span>
        </button>
        <button type="button" className="ni !min-h-10 !text-[14px] text-muted" onClick={p.onTheme}>
          <span className={slot}>
            <IconPalette width={16} height={16} />
          </span>
          <span className="truncate">Tema</span>
        </button>
        {p.anyUnlocked && (
          <button type="button" className="ni !min-h-10 !text-[14px] text-muted" onClick={p.onLockAll}>
            <span className={slot}>
              <IconLock width={16} height={16} />
            </span>
            <span className="truncate">Bloquear carpetas</span>
          </button>
        )}
        {p.authEnabled && (
          <button type="button" className="ni !min-h-10 !text-[14px] text-muted" onClick={p.onLogout}>
            <span className={slot}>
              <IconLogout width={16} height={16} />
            </span>
            <span className="truncate">Salir</span>
          </button>
        )}
        <span className="px-3 pt-2 text-[13px] text-faint">Cola local {p.outboxCount} · base Neon</span>
      </div>
    </nav>
  );
}
