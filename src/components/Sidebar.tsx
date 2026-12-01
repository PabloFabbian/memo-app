'use client';

import { useMemo, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { isAside } from '@/lib/access';
import { inkOn } from '@/lib/color';
import { UNFILED_COLOR } from '@/lib/seed';
import type { FolderDto, HomeDto, StatsDto } from '@/lib/types';
import { FolderIcon } from './folderIcon';
import { IconHome, IconInbox, IconLock, IconLogout, IconPalette, IconPlus, IconSync, IconUnlock, IconUpload } from './icons';
import { useTooltip } from './tooltip';

export interface SidebarProps {
  folders: FolderDto[];
  stats: StatsDto | null;
  home: HomeDto | null;
  outboxCount: number;
  atHome: boolean;
  unfiled: boolean;
  folderId: number | null;
  anyUnlocked: boolean;
  authEnabled: boolean;
  collapsed: boolean;
  onHome: () => void;
  onUnfiled: () => void;
  onFolder: (f: FolderDto) => void;
  onNewFolder: () => void;
  onTheme: () => void;
  onImport: () => void;
  onGoogle: () => void;
  onLockAll: () => void;
  onLogout: () => void;
}

const slot = 'flex w-[22px] flex-none items-center justify-center';
const FLAT_ROOTS: readonly string[] = ['objetivos'];

const paint = (color: string) => ({ ['--a' as string]: color, ['--a-fg' as string]: inkOn(color) });

interface NavProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  label: string;
  collapsed: boolean;
  children: ReactNode;
}

function Nav({ label, collapsed, className = '', children, ...rest }: NavProps) {
  const { bind, node } = useTooltip(label, 'right', collapsed);
  return (
    <>
      <button type="button" aria-label={collapsed ? label : undefined} className={`${className} ${collapsed ? 'compact' : ''}`} {...rest} {...bind}>
        {children}
      </button>
      {node}
    </>
  );
}

export function Sidebar(p: SidebarProps) {
  const { collapsed } = p;
  const roots = useMemo(() => p.folders.filter((f) => f.parentId === null).sort((a, b) => a.position - b.position), [p.folders]);
  const activeRoot = useMemo(() => {
    let cursor = p.folders.find((f) => f.id === p.folderId);
    while (cursor && cursor.parentId !== null) cursor = p.folders.find((f) => f.id === cursor?.parentId);
    return cursor?.id ?? null;
  }, [p.folders, p.folderId]);
  const kids = useMemo(() => {
    const root = p.folders.find((f) => f.id === activeRoot);
    if (!root) return [];
    const hideBuiltIn = root.key !== null && FLAT_ROOTS.includes(root.key);
    return p.folders.filter((f) => f.parentId === root.id && !isAside(f.key) && !(hideBuiltIn && f.key !== null)).sort((a, b) => a.position - b.position);
  }, [p.folders, activeRoot]);

  const goals = p.home?.goals;
  const foot = 'ni !min-h-10 !text-[14px] text-muted';

  return (
    <nav aria-label="Principal" data-collapsed={collapsed} className="flex h-full min-h-0 flex-col gap-3 px-3.5 pt-5 pb-5">
      <div className="scroll-thin flex min-h-0 flex-1 flex-col gap-3 overflow-x-hidden overflow-y-auto">
        <div className="flex flex-col gap-0.5">
          <Nav label="Inicio" collapsed={collapsed} className="ni" aria-current={p.atHome} onClick={p.onHome}>
            <span className={slot}>
              <IconHome width={22} height={22} />
            </span>
            {!collapsed && <span className="truncate">Inicio</span>}
          </Nav>
          <Nav label="Bandeja" collapsed={collapsed} className="ni tinted" aria-current={p.unfiled} style={paint(UNFILED_COLOR)} onClick={p.onUnfiled}>
            <span className={`${slot} deep`}>
              <IconInbox width={22} height={22} />
            </span>
            {!collapsed && <span className="truncate">Bandeja</span>}
            {!collapsed && p.stats && <span className="ct">{p.stats.unfiled}</span>}
            {collapsed && p.stats && p.stats.unfiled > 0 && <span aria-hidden="true" className="absolute top-2 right-2.5 h-2 w-2 rounded-full" style={{ background: 'var(--a)' }} />}
          </Nav>
          {roots.map((f) => {
            const open = activeRoot === f.id && kids.length > 0;
            const rootCurrent = activeRoot === f.id && !p.unfiled && !kids.some((k) => k.id === p.folderId);
            return (
              <div key={f.id} className="flex flex-col gap-0.5">
                <Nav label={f.name} collapsed={collapsed} className="ni tinted" aria-current={rootCurrent} style={paint(f.color)} onClick={() => p.onFolder(f)}>
                  <span className={`${slot} deep`}>
                    <FolderIcon folderKey={f.key} width={22} height={22} />
                  </span>
                  {!collapsed && <span className="truncate">{f.name}</span>}
                  {!collapsed && f.hasPassword && (f.locked ? <IconLock width={14} height={14} className="ml-auto flex-none" /> : <IconUnlock width={14} height={14} className="ml-auto flex-none" />)}
                  {!collapsed && !f.locked && (
                    <span className={`ct ${f.hasPassword ? 'ml-0' : ''}`}>
                      {f.key === 'objetivos' && goals && goals.total > 0 ? `${goals.done}/${goals.total}` : f.count}
                    </span>
                  )}
                  {collapsed && f.hasPassword && (
                    <span aria-hidden="true" className="absolute right-1 bottom-1 grid h-4 w-4 place-items-center rounded-full bg-bg">
                      {f.locked ? <IconLock width={11} height={11} /> : <IconUnlock width={11} height={11} />}
                    </span>
                  )}
                </Nav>
                {open &&
                  kids.map((k) => (
                    <Nav
                      key={k.id}
                      label={k.name}
                      collapsed={collapsed}
                      className="ni tinted"
                      aria-current={p.folderId === k.id}
                      style={{ ...paint(f.color), ...(collapsed ? {} : { paddingLeft: 46 }) }}
                      onClick={() => p.onFolder(k)}
                    >
                      <span className="kd" />
                      {!collapsed && <span className="truncate">{k.name}</span>}
                      {!collapsed && !k.locked && <span className="ct">{k.count > 0 ? k.count : ''}</span>}
                    </Nav>
                  ))}
              </div>
            );
          })}
        </div>
        <Nav label="Nueva carpeta" collapsed={collapsed} className={`btn-dash ${collapsed ? 'sq' : ''}`} onClick={p.onNewFolder}>
          <IconPlus width={18} height={18} />
          {!collapsed && 'Nueva carpeta'}
        </Nav>
      </div>
      <div className="flex flex-none flex-col gap-0.5 border-t border-line pt-3">
        <Nav label="Traer de WhatsApp" collapsed={collapsed} className={foot} onClick={p.onImport}>
          <span className={slot}>
            <IconUpload width={16} height={16} />
          </span>
          {!collapsed && <span className="truncate">Traer de WhatsApp</span>}
        </Nav>
        <Nav label="Google Calendar" collapsed={collapsed} className={foot} onClick={p.onGoogle}>
          <span className={slot}>
            <IconSync width={16} height={16} />
          </span>
          {!collapsed && <span className="truncate">Google Calendar</span>}
        </Nav>
        <Nav label="Tema" collapsed={collapsed} className={foot} onClick={p.onTheme}>
          <span className={slot}>
            <IconPalette width={16} height={16} />
          </span>
          {!collapsed && <span className="truncate">Tema</span>}
        </Nav>
        {p.anyUnlocked && (
          <Nav label="Bloquear carpetas" collapsed={collapsed} className={foot} onClick={p.onLockAll}>
            <span className={slot}>
              <IconLock width={16} height={16} />
            </span>
            {!collapsed && <span className="truncate">Bloquear carpetas</span>}
          </Nav>
        )}
        {p.authEnabled && (
          <Nav label="Salir" collapsed={collapsed} className={foot} onClick={p.onLogout}>
            <span className={slot}>
              <IconLogout width={16} height={16} />
            </span>
            {!collapsed && <span className="truncate">Salir</span>}
          </Nav>
        )}
        {!collapsed && <span className="px-3 pt-2 text-[13px] text-faint">Cola local {p.outboxCount} · base Neon</span>}
      </div>
    </nav>
  );
}
