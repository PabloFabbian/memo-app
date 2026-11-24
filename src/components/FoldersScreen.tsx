'use client';

import type { FolderDto, StatsDto } from '@/lib/types';
import { UNFILED_COLOR } from '@/lib/seed';
import { FolderIcon } from './folderIcon';
import { IconInbox, IconLock, IconLogout, IconPalette, IconPlus, IconUnlock, IconUpload } from './icons';

interface Props {
  folders: FolderDto[];
  stats: StatsDto | null;
  anyUnlocked: boolean;
  authEnabled: boolean;
  onUnfiled: () => void;
  onFolder: (f: FolderDto) => void;
  onNewFolder: () => void;
  onTheme: () => void;
  onImport: () => void;
  onLockAll: () => void;
  onLogout: () => void;
}

function Card({ color, count, name, icon, lock, onClick }: { color: string; count: number | null; name: string; icon: React.ReactNode; lock?: 'locked' | 'open' | null; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="mc tint" style={{ ['--a' as string]: color }}>
      <span className="flex items-start justify-between">
        <span className="ink grid h-9 w-9 place-items-center rounded-[var(--rc)] bg-bg">{icon}</span>
        <span className="ink flex items-center gap-1.5 pt-0.5 text-[13px] font-medium">
          {lock === 'locked' && <IconLock width={13} height={13} />}
          {lock === 'open' && <IconUnlock width={13} height={13} />}
          {count !== null && lock !== 'locked' ? count : null}
        </span>
      </span>
      <span className="ink text-[22px] leading-[1.05] font-medium">{name}</span>
    </button>
  );
}

export function FoldersScreen(p: Props) {
  const roots = p.folders.filter((f) => f.parentId === null).sort((a, b) => a.position - b.position);
  const row = 'flex min-h-11 w-full items-center gap-3 rounded-[var(--rc)] px-2 text-left text-[15px] hover:bg-surface';
  return (
    <div className="scroll-thin flex-1 overflow-y-auto p-5">
      <div className="grid grid-cols-2 gap-3">
        <Card color={UNFILED_COLOR} count={p.stats?.unfiled ?? null} name="Sin carpeta" icon={<IconInbox width={20} height={20} />} onClick={p.onUnfiled} />
        {roots.map((f) => (
          <Card
            key={f.id}
            color={f.color}
            count={f.count}
            name={f.name}
            icon={<FolderIcon folderKey={f.key} width={20} height={20} />}
            lock={f.hasPassword ? (f.locked ? 'locked' : 'open') : null}
            onClick={() => p.onFolder(f)}
          />
        ))}
        <button type="button" onClick={p.onNewFolder} className="mc border-2 border-dashed border-line-strong">
          <span className="grid h-9 w-9 place-items-center rounded-[var(--rc)] border border-line">
            <IconPlus width={20} height={20} />
          </span>
          <span className="text-[22px] leading-[1.05] font-medium">Nueva carpeta</span>
        </button>
      </div>
      <div className="mt-6 flex flex-col border-t border-line pt-3">
        <button type="button" className={row} onClick={p.onImport}>
          <IconUpload width={18} height={18} />
          Traer de WhatsApp
        </button>
        <button type="button" className={row} onClick={p.onTheme}>
          <IconPalette width={18} height={18} />
          Tema
        </button>
        {p.anyUnlocked && (
          <button type="button" className={row} onClick={p.onLockAll}>
            <IconLock width={18} height={18} />
            Bloquear carpetas
          </button>
        )}
        {p.authEnabled && (
          <button type="button" className={row} onClick={p.onLogout}>
            <IconLogout width={18} height={18} />
            Salir
          </button>
        )}
      </div>
    </div>
  );
}
