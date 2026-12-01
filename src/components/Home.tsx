'use client';

import { useEffect, useRef, useState } from 'react';
import { todayOf } from '@/lib/client/picks';
import { UNFILED_COLOR } from '@/lib/seed';
import { longDate } from '@/lib/time';
import type { FolderDto, HomeDto, NoteDto, PickDto, StatsDto } from '@/lib/types';
import { Composer } from './Composer';
import { FolderIcon } from './folderIcon';
import { GoalSection, hasGoalContent } from './GoalSection';
import { IconFolder, IconLock, IconLogout, IconPalette, IconPlus, IconSync, IconUnlock, IconUpload } from './icons';

const DRAFT = 'mn_draft';

export interface HomeProps {
  desktop: boolean;
  fade: boolean;
  now: Date;
  folders: FolderDto[];
  stats: StatsDto | null;
  home: HomeDto | null;
  anyUnlocked: boolean;
  authEnabled: boolean;
  queued: Record<number, string[]>;
  celebration: number;
  onSubmit: (body: string) => void;
  onToggleGoal: (note: NoteDto) => void;
  onPickGoal: (note: NoteDto) => void;
  onUnpickGoal: (pick: PickDto) => void;
  onAddGoal: (folderId: number, body: string) => void;
  onUnfiled: () => void;
  onFolder: (f: FolderDto) => void;
  onKey: (key: string) => void;
  onNewFolder: () => void;
  onTheme: () => void;
  onImport: () => void;
  onGoogle: () => void;
  onLockAll: () => void;
  onLogout: () => void;
}

function BigInput({ onSubmit }: { onSubmit: (body: string) => void }) {
  const [value, setValue] = useState('');
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(DRAFT);
      if (saved) setValue(saved.split('\n').join(' '));
    } catch {}
  }, []);

  const change = (next: string) => {
    setValue(next);
    try {
      if (next) localStorage.setItem(DRAFT, next);
      else localStorage.removeItem(DRAFT);
    } catch {}
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const body = value.trim();
        if (!body) return;
        onSubmit(body);
        change('');
        ref.current?.focus();
      }}
    >
      <input ref={ref} value={value} onChange={(e) => change(e.target.value)} aria-label="Nueva nota" type="text" placeholder="Escribí una nota…" autoComplete="off" className="bigin placeholder:text-faint" />
    </form>
  );
}

export function Home(p: HomeProps) {
  const roots = p.folders.filter((f) => f.parentId === null && f.key !== 'objetivos').sort((a, b) => a.position - b.position);
  const accent = p.folders.find((f) => f.key === 'objetivos')?.color ?? '#2FA866';
  const unfiled = p.stats?.unfiled ?? 0;
  const today = todayOf(p.home);
  const lists = p.home?.lists ?? [];
  const date = longDate(p.now);
  const showHero = !hasGoalContent(lists, p.folders, today);
  const hero = (size: string) => (
    <div style={{ ['--a' as string]: accent }}>
      <p className={`ink font-bold tracking-tight ${size}`}>{date}</p>
    </div>
  );

  const lockIcon = (f: FolderDto, size: number) =>
    f.hasPassword ? f.locked ? <IconLock width={size} height={size} /> : <IconUnlock width={size} height={size} /> : null;

  const secondary = 'flex min-h-11 w-full items-center gap-3 rounded-[var(--rc)] px-2 text-left text-[15px] hover:bg-surface';
  const goalSection = (
    <GoalSection
      desktop={p.desktop}
      date={date}
      today={today}
      celebration={p.celebration}
      lists={lists}
      folders={p.folders}
      queued={p.queued}
      onToggle={p.onToggleGoal}
      onPick={p.onPickGoal}
      onUnpick={p.onUnpickGoal}
      onAdd={p.onAddGoal}
      onOpen={p.onFolder}
      onOpenKey={p.onKey}
    />
  );

  if (!p.desktop) {
    return (
      <>
        <div className={`scroll-thin min-h-0 flex-1 overflow-y-auto p-5 ${p.fade ? 'vfade' : ''}`}>
          <h1 className="sr-only">Inicio</h1>
          {showHero ? <div className="pb-5">{hero('text-[26px] leading-tight')}</div> : null}
          {goalSection}
          <div className="grid grid-cols-2 gap-3">
            {roots.map((f) => (
              <button key={f.id} type="button" className="mc tint" style={{ ['--a' as string]: f.color }} onClick={() => p.onFolder(f)}>
                <span className="flex items-start justify-between">
                  <span className="chip deep">
                    <FolderIcon folderKey={f.key} width={20} height={20} />
                  </span>
                  <span className="ink flex items-center gap-1.5 pt-0.5 text-[13px] font-medium">
                    {lockIcon(f, 13)}
                    {f.locked ? null : f.count}
                  </span>
                </span>
                <span className="hn ink">{f.name}</span>
              </button>
            ))}
            {unfiled > 0 && (
              <button type="button" className="mc tint" style={{ ['--a' as string]: UNFILED_COLOR }} onClick={p.onUnfiled}>
                <span className="flex items-start justify-between">
                  <span className="chip deep">
                    <IconFolder width={20} height={20} />
                  </span>
                  <span className="ink pt-0.5 text-[13px] font-medium">{unfiled}</span>
                </span>
                <span className="hn ink">Sin carpeta</span>
              </button>
            )}
            <button type="button" className={`mc newc ${(roots.length + (unfiled > 0 ? 1 : 0)) % 2 === 0 ? 'col-span-2' : ''}`} onClick={p.onNewFolder}>
              <span className="chip border border-line">
                <IconPlus width={20} height={20} />
              </span>
              <span className="hn">Nueva carpeta</span>
            </button>
          </div>
          <div className="mt-5 flex flex-col border-t border-line pt-3">
            <button type="button" className={secondary} onClick={p.onImport}>
              <IconUpload width={18} height={18} />
              Traer de WhatsApp
            </button>
            <button type="button" className={secondary} onClick={p.onGoogle}>
              <IconSync width={18} height={18} />
              Google Calendar
            </button>
            <button type="button" className={secondary} onClick={p.onTheme}>
              <IconPalette width={18} height={18} />
              Tema
            </button>
            {p.anyUnlocked && (
              <button type="button" className={secondary} onClick={p.onLockAll}>
                <IconLock width={18} height={18} />
                Bloquear carpetas
              </button>
            )}
            {p.authEnabled && (
              <button type="button" className={secondary} onClick={p.onLogout}>
                <IconLogout width={18} height={18} />
                Salir
              </button>
            )}
          </div>
        </div>
        <Composer placeholder="Escribí una nota…" onSubmit={p.onSubmit} />
      </>
    );
  }

  return (
    <div className={`scroll-thin min-h-0 flex-1 overflow-y-auto px-12 pt-9 pb-14 ${p.fade ? 'vfade' : ''}`}>
      <h1 className="sr-only">Inicio</h1>
      {showHero ? <div className="pb-7">{hero('text-[32px] leading-tight')}</div> : null}

      {goalSection}

      <div className="pb-1.5">
        <BigInput onSubmit={p.onSubmit} />
      </div>
      <div className="pt-2 text-[13px] text-muted">Se clasifica sola. Si no está segura, queda sin carpeta.</div>
    </div>
  );
}
