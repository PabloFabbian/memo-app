'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { todayOf } from '@/lib/client/picks';
import { tabToken } from '@/lib/navTabs';
import { longDate } from '@/lib/time';
import type { FolderDto, HomeDto, NoteDto, PickDto, StatsDto } from '@/lib/types';
import { Dial } from './Dial';
import { GoalSection, hasGoalContent } from './GoalSection';
import { HistoryFloat } from './HistoryFloat';
import { IconLock, IconLogout, IconPalette, IconPlus } from './icons';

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
  onPickGoal: (note: NoteDto) => void;
  onUnpickGoal: (pick: PickDto) => void;
  onAddGoal: (folderId: number, body: string) => void;
  onReorderGoal: (folderId: number, before: number[], after: number[]) => void;
  onUnfiled: () => void;
  onFolder: (f: FolderDto) => void;
  onKey: (key: string) => void;
  onSwipeTab?: (side: 'left' | 'right') => void;
  onNewFolder: () => void;
  onTheme: () => void;
  habit?: ReactNode;
  onLockAll: () => void;
  onLogout: () => void;
}

const SWIPE_BLOCK = 'input, textarea, select, audio, video, dialog, [data-noswipe], .swipe, .dial';
const SWIPE_MIN = 90;
const SWIPE_EDGE = 28;
const SWIPE_MAX_MS = 700;

function scrollsSideways(el: Element | null, root: Element): boolean {
  for (let node = el; node && node !== root; node = node.parentElement) {
    if (node.scrollWidth > node.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(node).overflowX)) return true;
  }
  return false;
}

function useSideSwipe(onSwipe: ((side: 'left' | 'right') => void) | undefined, enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const handler = useRef(onSwipe);
  handler.current = onSwipe;
  useEffect(() => {
    const root = ref.current;
    if (!root || !enabled) return;
    let from: { x: number; y: number; at: number } | null = null;
    const down = (e: TouchEvent) => {
      const t = e.touches[0];
      const target = e.target instanceof Element ? e.target : null;
      const blocked = e.touches.length !== 1 || !t || t.clientX < SWIPE_EDGE || t.clientX > window.innerWidth - SWIPE_EDGE || (target !== null && (target.closest(SWIPE_BLOCK) !== null || scrollsSideways(target, root))) || document.body.classList.contains('dragging') || document.querySelector('dialog[open]') !== null;
      from = blocked || !t ? null : { x: t.clientX, y: t.clientY, at: e.timeStamp };
    };
    const move = (e: TouchEvent) => {
      if (e.touches.length > 1 || document.body.classList.contains('dragging')) from = null;
    };
    const up = (e: TouchEvent) => {
      const start = from;
      from = null;
      const t = e.changedTouches[0];
      if (!start || !t) return;
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      if (Math.abs(dx) < SWIPE_MIN || Math.abs(dx) < Math.abs(dy) * 2 || e.timeStamp - start.at > SWIPE_MAX_MS) return;
      handler.current?.(dx < 0 ? 'left' : 'right');
    };
    const cancel = () => {
      from = null;
    };
    root.addEventListener('touchstart', down, { passive: true });
    root.addEventListener('touchmove', move, { passive: true });
    root.addEventListener('touchend', up, { passive: true });
    root.addEventListener('touchcancel', cancel, { passive: true });
    return () => {
      root.removeEventListener('touchstart', down);
      root.removeEventListener('touchmove', move);
      root.removeEventListener('touchend', up);
      root.removeEventListener('touchcancel', cancel);
    };
  }, [enabled]);
  return ref;
}

export function Home(p: HomeProps) {
  const swipeRef = useSideSwipe(p.onSwipeTab, !p.desktop);
  const accent = p.folders.find((f) => f.key === 'objetivos')?.color ?? '#2FA866';
  const unfiled = p.stats?.unfiled ?? 0;
  const today = todayOf(p.home);
  const lists = p.home?.lists ?? [];
  const date = longDate(p.now);
  const historyKey = today.picks.map((x) => `${x.note.id}:${x.note.done ? 1 : 0}`).join(',');
  const history = <HistoryFloat accent={accent} refreshKey={historyKey} />;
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

  if (!p.desktop) {
    return (
      <>
        <div className="relative flex min-h-0 flex-1 flex-col">
          <div ref={swipeRef} className={`scroll-thin min-h-0 flex-1 overflow-y-auto p-5 pb-44 ${p.fade ? 'vfade' : ''}`}>
            <h1 className="sr-only">Inicio</h1>
            {showHero ? <div className="pb-5">{hero('text-[26px] leading-tight')}</div> : null}
            {goalSection}
            <div className="mt-5 flex flex-col border-t border-line pt-3">
              <button type="button" className={secondary} onClick={p.onNewFolder}>
                <IconPlus width={18} height={18} />
                Nueva carpeta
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
          {history}
          <Dial folders={p.folders.filter((f) => f.parentId === null && f.key !== 'objetivos' && !p.navTabs.includes(tabToken(f))).sort((a, b) => a.position - b.position)} unfiled={unfiled} onFolder={p.onFolder} onUnfiled={p.onUnfiled} onNew={p.onNew} />
        </div>
      </>
    );
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div className={`scroll-thin min-h-0 flex-1 overflow-y-auto px-12 pt-9 pb-24 ${p.fade ? 'vfade' : ''}`}>
        <h1 className="sr-only">Inicio</h1>
        {showHero ? <div className="pb-7">{hero('text-[32px] leading-tight')}</div> : null}
        {goalSection}
      </div>
      {history}
    </div>
  );
}
