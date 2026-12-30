'use client';

import { useState, type ReactNode } from 'react';
import { todayOf } from '@/lib/client/picks';
import { tabToken } from '@/lib/navTabs';
import { longDate } from '@/lib/time';
import type { FolderDto, HomeDto, NoteDto, PickDto, StatsDto } from '@/lib/types';
import { Dial } from './Dial';
import { GoalSection, hasGoalContent } from './GoalSection';
import { HistoryFloat } from './HistoryFloat';
import { IconCloudOff, IconLock, IconLogout, IconPalette, IconPlus } from './icons';
import { OfflineDialog } from './OfflineDialog';
import { markRecapSeen, RecapCard } from './RecapCard';
import { ResumenDialog } from './ResumenDialog';
import { SemanaCard } from './SemanaCard';

export interface HomeProps {
  desktop: boolean;
  navTabs: string[];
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
  onNew: () => void;
  onEditNote: (note: NoteDto) => void;
  onDeleteNote: (note: NoteDto) => void;
  onToggleGoal: (note: NoteDto) => void;
  onRefresh: () => void;
  onPickGoal: (note: NoteDto) => void;
  onUnpickGoal: (pick: PickDto) => void;
  onAddGoal: (folderId: number, body: string) => void;
  onReorderGoal: (folderId: number, before: number[], after: number[]) => void;
  onUnfiled: () => void;
  onFolder: (f: FolderDto) => void;
  onReorder: (ids: number[]) => void;
  onKey: (key: string) => void;
  onNewFolder: () => void;
  onTheme: () => void;
  habit?: ReactNode;
  onOpenSemana: () => void;
  onLockAll: () => void;
  onLogout: () => void;
}

export function Home(p: HomeProps) {
  const [recap, setRecap] = useState(false);
  const [offline, setOffline] = useState(false);
  const accent = p.folders.find((f) => f.key === 'objetivos')?.color ?? '#2FA866';
  const unfiled = p.stats?.unfiled ?? 0;
  const today = todayOf(p.home);
  const lists = p.home?.lists ?? [];
  const date = longDate(p.now);
  const historyKey = `${today.picks.map((x) => `${x.note.id}:${x.note.done ? 1 : 0}`).join(',')}|${(p.home?.lists ?? []).map((l) => l.done).join(',')}`;
  const history = <HistoryFloat accent={accent} refreshKey={historyKey} onRecap={() => setRecap(true)} onChanged={p.onRefresh} />;
  const recapCard = <RecapCard now={p.now} onOpen={() => setRecap(true)} />;
  const offlineDialog = offline ? <OfflineDialog folders={p.folders} onClose={() => setOffline(false)} /> : null;
  const recapDialog = recap ? (
    <ResumenDialog
      onClose={() => {
        markRecapSeen(p.now);
        setRecap(false);
      }}
    />
  ) : null;
  const showHero = !hasGoalContent(lists, p.folders, today);
  const hero = (size: string) => (
    <div style={{ ['--a' as string]: accent }}>
      <p className={`ink font-bold tracking-tight ${size}`}>{date}</p>
    </div>
  );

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
      onReorder={p.onReorderGoal}
      onOpen={p.onFolder}
      habit={p.habit}
      onOpenKey={p.onKey}
      onEdit={p.onEditNote}
      onDelete={p.onDeleteNote}
    />
  );

  const semanaCard = p.home?.semana && p.folders.some((f) => f.key === 'semana') ? <SemanaCard semana={p.home.semana} now={p.now} className="mt-5" onOpen={p.onOpenSemana} /> : null;

  if (!p.desktop) {
    return (
      <>
        <div className="relative flex min-h-0 flex-1 flex-col">
          <div className={`scroll-thin min-h-0 flex-1 overflow-y-auto p-5 pb-44 ${p.fade ? 'vfade' : ''}`}>
            <h1 className="sr-only">Inicio</h1>
            {showHero ? <div className="pb-5">{hero('text-[26px] leading-tight')}</div> : null}
            {recapCard}
            {goalSection}
            {semanaCard}
            <div className="mt-5 flex flex-col border-t border-line pt-3">
              <button type="button" className={secondary} onClick={p.onNewFolder}>
                <IconPlus width={18} height={18} />
                Nueva carpeta
              </button>
              <button type="button" className={secondary} onClick={p.onTheme}>
                <IconPalette width={18} height={18} />
                Tema
              </button>
              <button type="button" className={secondary} onClick={() => setOffline(true)}>
                <IconCloudOff width={18} height={18} />
                Sin conexión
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
          {history}
          {recapDialog}
          {offlineDialog}
          <Dial folders={p.folders.filter((f) => f.parentId === null && f.key !== 'objetivos' && !p.navTabs.includes(tabToken(f))).sort((a, b) => a.position - b.position)} unfiled={unfiled} onFolder={p.onFolder} onReorder={p.onReorder} onUnfiled={p.onUnfiled} onNew={p.onNew} />
        </div>
      </>
    );
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div className={`scroll-thin min-h-0 flex-1 overflow-y-auto px-12 pt-9 pb-24 ${p.fade ? 'vfade' : ''}`}>
        <h1 className="sr-only">Inicio</h1>
        {showHero ? <div className="pb-7">{hero('text-[32px] leading-tight')}</div> : null}
        {recapCard}
        {goalSection}
        {semanaCard && <div className="max-w-xl">{semanaCard}</div>}
        <button type="button" className={`${secondary} mt-6 w-auto text-muted`} onClick={() => setOffline(true)}>
          <IconCloudOff width={18} height={18} />
          Sin conexión
        </button>
      </div>
      {history}
      {recapDialog}
      {offlineDialog}
    </div>
  );
}
