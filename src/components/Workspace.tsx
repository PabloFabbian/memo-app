'use client';

import { mergeOrder } from '@/lib/folderOrder';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { lockedIds, scopeIds, subtreeIds } from '@/lib/access';
import * as api from '@/lib/client/api';
import { ApiError, NetworkError } from '@/lib/client/api';
import { editedMirror, paintedNotes } from '@/lib/client/eventEdit';
import { addPick, flipPick, giveBackToLists, PICKS_MAX, removePick, swapPick, takeFromLists, todayOf } from '@/lib/client/picks';
import { takeSharedFiles } from '@/lib/client/share';
import { servedStale } from '@/lib/client/offline';
import { flushOps, pendingOps } from '@/lib/client/ops';
import { warmOffline } from '@/lib/client/warm';
import { clearPageCache, clearSnapshots, newClientId, readOutbox, readSnapshot, saveSnapshot, writeOutbox, type OutboxItem } from '@/lib/client/storage';
import { editorKind } from '@/lib/editor';
import { editedEvent, type EventEdit } from '@/lib/events';
import type { HabitDto, LiveCounts } from '@/lib/habit';
import { emptyHistory, record, reorderItems, stepBack, stepForward, type OrderHistory } from '@/lib/goalOrder';
import { groupLinks, linkedIds, noteAnchor, withNoteLink, withoutNoteLink } from '@/lib/links';
import { isDue, reminderPreview, reminderWhen, type ReminderDto } from '@/lib/reminders';
import { reportText } from '@/lib/gcal/messages';
import { assignTab, navAlt, parseTabs, SEARCH_TAB, tabFolders, tabToken, TABS_KEY } from '@/lib/navTabs';
import { SEED_FOLDERS, UNFILED_COLOR } from '@/lib/seed';
import { cleanSong, type SongDraft } from '@/lib/song';
import { normalize } from '@/lib/text';
import { dayKey, dayLabel, formatTime } from '@/lib/time';
import type { ObjetivosDto, FolderDto, GcalDto, GcalEventDto, GcalSyncReportDto, GcalTestDto, HomeDto, LinkDto, NoteDto, PickDto, StateDto, StatsDto } from '@/lib/types';
import { EMPTY_VIEW, HOME_VIEW, itemOnly, pageTitle, parseView, sameBase, viewUrl, type View } from '@/lib/view';
import { AudioImportDialog, type AudioImportResult } from './AudioImport';
import { Brand } from './Brand';
import { DayBurst } from './DayBurst';
import { folderKind, MedicoView, MusicaView, type NotePatch } from './FolderViews';
import { GoogleDialog } from './GoogleDialog';
import { HabitDialog, HabitLine, type HabitChange } from './HabitLine';
import { LinkPicker } from './LinkPicker';
import { useSectionSwipe } from './useSectionSwipe';
import { LinksView } from './LinksView';
import { LockedScreen } from './LockedScreen';
import { GastosView } from './GastosView';
import { Onboarding } from './Onboarding';
import { SemanaView } from './SemanaView';
import { ProyectosView } from './ProyectosView';
import { RedesView } from './RedesView';
import { EventosView, folderPath, FrasesView, PsicologaView } from './SectionViews';
import { Objetivos } from './Objetivos';
import { Composer } from './Composer';
import { FolderDialog } from './FolderDialog';
import { Home } from './Home';
import { MonthBar, monthSummary } from './MonthBar';
import { MoveDialog } from './MoveDialog';
import { NoteEditor, type EditorTarget, type SavedInfo } from './NoteEditor';
import { copyText, NoteToolsContext, type NoteTools } from './NoteMenu';
import { QuickNote } from './QuickNote';
import { quickSections, quickStart } from '@/lib/quickSections';
import { ReminderBanner, ReminderDialog, type ReminderTarget } from './Reminders';
import { NoteRow, type RowActions, type RowColors, type RowNote } from './NoteRow';
import { Sidebar } from './Sidebar';
import { ThemePicker } from './ThemePicker';
import { useTooltip } from './tooltip';
import { Dialog } from './Dialog';
import { FolderIcon } from './folderIcon';
import { IconBack, IconCheck, IconCloudOff, IconHome, IconLock, IconMore, IconSearch, IconSidebar } from './icons';

type Status = 'loading' | 'ready' | 'offline' | 'locked' | 'error';

interface ViewData {
  notes: NoteDto[];
  next: string | null;
  scope: StatsDto | null;
}

const SIDEBAR_KEY = 'mn_sidebar';
const NARROW_QUERY = '(max-width: 1023.98px)';
const IDLE_MS = 3 * 60 * 1000;
const POLL_MS = 60 * 1000;
const FRESH_MS = 20 * 1000;

const viewKey = (v: View) => (v.home ? 'home' : `${v.unfiled ? 'none' : (v.folderId ?? 'all')}:${v.filter ?? ''}`);
const goalsView = (v: View, folders: FolderDto[]): boolean => {
  if (v.home || v.q || v.filter || v.unfiled || v.folderId === null) return false;
  const root = folders.find((f) => f.key === 'objetivos');
  return root !== undefined && subtreeIds(folders, root.id).includes(v.folderId);
};
const scopeOf = (v: View): number | 'none' | null => (v.unfiled ? 'none' : v.folderId);
const allScope = (v: View): boolean => !v.home && !v.unfiled && v.folderId === null && v.filter === null;
const searchOnly = (v: View): boolean => allScope(v) && v.q === '';
const seedColor = (key: string) => SEED_FOLDERS.find((f) => f.key === key)?.color ?? UNFILED_COLOR;

function useDesktop(initial: boolean): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia('(min-width: 768px)');
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => window.matchMedia('(min-width: 768px)').matches,
    () => initial,
  );
}

function useNarrow(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(NARROW_QUERY);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => window.matchMedia(NARROW_QUERY).matches,
    () => false,
  );
}

function mergeFirstPage(prev: NoteDto[], page: NoteDto[]): NoteDto[] {
  const fresh = new Map(page.map((n) => [n.id, n]));
  const kept = prev.filter((n) => !fresh.has(n.id));
  return [...page, ...kept].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : b.id - a.id));
}

function completesDay(picks: PickDto[], note: NoteDto): PickDto[] | null {
  if (note.done || !picks.some((x) => x.note.id === note.id)) return null;
  return picks.every((x) => x.note.id === note.id || x.note.done) ? picks : null;
}

function withGoals(h: HomeDto): HomeDto {
  const daily = h.lists.find((l) => l.key === 'objetivos.diarios');
  return daily ? { ...h, goals: { done: daily.done, total: daily.total } } : h;
}

function addToLists(h: HomeDto, note: NoteDto): HomeDto {
  if (!note.isTask) return h;
  return withGoals({
    ...h,
    lists: h.lists.map((l) => (l.folderId === note.folderId && !l.items.some((n) => n.id === note.id) ? { ...l, total: l.total + 1, items: [note, ...l.items].slice(0, 6) } : l)),
  });
}

function flipInLists(h: HomeDto, note: NoteDto): HomeDto {
  return withGoals({
    ...h,
    today: flipPick(todayOf(h), note, new Date()),
    lists: h.lists.map((l) =>
      l.items.some((n) => n.id === note.id)
        ? { ...l, done: l.done + (note.done ? -1 : 1), items: l.items.map((n) => (n.id === note.id ? { ...n, done: !note.done } : n)) }
        : l,
    ),
  });
}

interface WorkspaceProps {
  appName: string;
  initialView: View;
  initial: StateDto | null;
  initialNow: string;
  initialDesktop: boolean;
  authEnabled: boolean;
}

export function Workspace({ appName, initialView, initial, initialNow, initialDesktop, authEnabled }: WorkspaceProps) {
  const [view, setView] = useState<View>(initialView);
  const [qInput, setQInput] = useState(initialView.q);
  const [folders, setFolders] = useState<FolderDto[]>(initial?.folders ?? []);
  const [notes, setNotes] = useState<NoteDto[]>(initial?.page?.notes ?? []);
  const [next, setNext] = useState<string | null>(initial?.page?.next ?? null);
  const [stats, setStats] = useState<StatsDto | null>(initial?.stats ?? null);
  const [scopeStats, setScopeStats] = useState<StatsDto | null>(initial?.scope ?? null);
  const [status, setStatus] = useState<Status>(initial ? 'ready' : 'loading');
  const [outbox, setOutbox] = useState<OutboxItem[]>([]);
  const [home, setHome] = useState<HomeDto | null>(initial?.home ?? null);
  const [synced, setSynced] = useState<Date | null>(null);
  const [clock, setClock] = useState(() => new Date(initialNow));
  const [searchOpen, setSearchOpen] = useState(initialView.q !== '');
  const [navigated, setNavigated] = useState(false);
  const desktop = useDesktop(initialDesktop);
  const [toast, setToast] = useState<{ message: string; undo?: () => void } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [online, setOnline] = useState(true);
  const [goalsTick, setGoalsTick] = useState(0);
  const [goals, setGoals] = useState<ObjetivosDto | null>(null);
  const [celebration, setCelebration] = useState(0);
  const [burst, setBurst] = useState<string[] | null>(null);
  const burstTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [themeOpen, setThemeOpen] = useState(false);
  const [habitOpen, setHabitOpen] = useState(false);
  const [habitBusy, setHabitBusy] = useState(false);
  const [onboardingBusy, setOnboardingBusy] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [audioFiles, setAudioFiles] = useState<File[] | null>(null);
  const [shared, setShared] = useState<File[] | null>(null);
  const [sharedLink, setSharedLink] = useState<string | null>(null);
  const [googleOpen, setGoogleOpen] = useState(false);
  const [gcal, setGcal] = useState<GcalDto | null>(null);
  const [gcalBusy, setGcalBusy] = useState(false);
  const [links, setLinks] = useState<LinkDto[]>([]);
  const [linksTick, setLinksTick] = useState(0);
  const [linking, setLinking] = useState<{ anchor: string; label: string } | null>(null);
  const [folderDialog, setFolderDialog] = useState<{ editing: FolderDto | null; parent: number | null } | null>(null);
  const [moveTarget, setMoveTarget] = useState<NoteDto | null>(null);
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const narrow = useNarrow();
  const [manualCollapse, setManualCollapse] = useState<boolean | null>(null);
  const collapsed = manualCollapse ?? narrow;
  const [navStored, setNavStored] = useState<string | null>(null);
  const [navPick, setNavPick] = useState<0 | 1 | null>(null);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressFired = useRef(false);
  const [reminders, setReminders] = useState<ReminderDto[]>([]);
  const [reminding, setReminding] = useState<ReminderTarget | null>(null);
  const [remindBusy, setRemindBusy] = useState(false);
  const [dueTick, setDueTick] = useState(0);

  const previewTried = useRef(new Set<number>());
  const previewWaiting = useRef<NoteDto[]>([]);
  const previewActive = useRef(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const loadMoreRef = useRef<() => Promise<void>>(async () => {});
  const stickBottom = useRef(true);
  const anchor = useRef<number | null>(null);
  const reqId = useRef(0);
  const flushing = useRef(false);
  const refreshing = useRef(false);
  const refreshAgain = useRef(false);
  const cache = useRef(new Map<string, ViewData>());
  const fresh = useRef(initial !== null && Date.now() - new Date(initialNow).getTime() < FRESH_MS && pendingOps() === 0 && (typeof navigator === 'undefined' || navigator.onLine !== false));
  const lastView = useRef<View | null>(null);
  const replaceNext = useRef(false);
  const backing = useRef(false);
  const lastActive = useRef(Date.now());
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const viewRef = useRef(view);
  const foldersRef = useRef(folders);
  viewRef.current = view;
  foldersRef.current = folders;

  const byId = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders]);
  const currentFolder = view.folderId !== null ? (byId.get(view.folderId) ?? null) : null;
  const anyUnlocked = folders.some((f) => f.hasPassword && !f.locked);
  const scoped = view.folderId !== null || view.unfiled;
  const pendingCount = (scoped ? scopeStats : stats)?.pending ?? 0;

  const colors: RowColors = useMemo(() => {
    const of = (key: string) => folders.find((f) => f.key === key)?.color ?? seedColor(key);
    return { links: of('links'), music: of('musica'), events: of('eventos') };
  }, [folders]);

  const linkMap = useMemo(() => groupLinks(links), [links]);

  const reminderOf = useMemo(() => new Map(reminders.map((r) => [r.noteId, r])), [reminders]);

  const checklistFolderIds = useMemo(() => new Set(folders.filter((f) => f.key === 'psicologa.ejercicios' || f.key === 'psicologa.temas').map((f) => f.id)), [folders]);

  const queued = useMemo(() => {
    const map: Record<number, string[]> = {};
    for (const item of outbox) if (item.folderId !== null) (map[item.folderId] ??= []).push(item.body);
    return map;
  }, [outbox]);

  const showToast = useCallback((message: string, undo?: () => void) => {
    setToast({ message, undo });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), undo ? 6000 : 3800);
  }, []);

  const tools = useMemo<NoteTools>(() => ({ remind: (n) => setReminding({ noteId: n.id, label: reminderPreview(n.body) }), notify: showToast }), [showToast]);

  const reloadReminders = useCallback(() => api.fetchReminders().then(setReminders).catch(() => {}), []);

  const touch = useCallback(() => cache.current.clear(), []);

  const applyState = useCallback((state: StateDto, scoped: boolean) => {
    if (state.folders) setFolders(state.folders);
    setStats(state.stats);
    setHome(state.home);
    setScopeStats(scoped ? state.scope : null);
  }, []);

  const refresh = useCallback(async () => {
    if (refreshing.current) {
      refreshAgain.current = true;
      return;
    }
    refreshing.current = true;
    try {
      void reloadReminders();
      do {
        refreshAgain.current = false;
        const v = viewRef.current;
        const state = await api.fetchState({ ...v, notes: false, folders: true }).catch(() => null);
        if (state && viewRef.current === v) {
          applyState(state, scopeOf(v) !== null);
          if (goalsView(v, foldersRef.current)) setGoalsTick((t) => t + 1);
        }
      } while (refreshAgain.current);
    } finally {
      refreshing.current = false;
    }
  }, [applyState, reloadReminders]);

  const refreshFolders = useCallback(() => api.fetchFolders().then(setFolders).catch(() => {}), []);

  const loadFirst = useCallback(
    async (v: View, mode: 'initial' | 'silent' = 'initial') => {
      const id = ++reqId.current;
      const scoped = scopeOf(v) !== null;
      try {
        const state = await api.fetchState({ ...v, limit: 40, notes: !v.home && !searchOnly(v) && !goalsView(v, foldersRef.current), folders: true });
        if (id !== reqId.current) return;
        applyState(state, scoped);
        const page = state.page;
        if (page) {
          if (mode === 'silent') setNotes((prev) => mergeFirstPage(prev, page.notes));
          else {
            setNext(page.next);
            stickBottom.current = true;
            setNotes(page.notes);
          }
        } else {
          setNotes([]);
          setNext(null);
        }
        setStatus('ready');
        const fromCache = servedStale();
        setOnline(!fromCache);
        if (!fromCache) setSynced(new Date());
        if (!v.q && !fromCache) {
          const data: ViewData = { notes: page?.notes ?? [], next: page?.next ?? null, scope: scoped ? state.scope : null };
          cache.current.set(viewKey(v), data);
          saveSnapshot(viewKey(v), {
            folders: state.folders ?? foldersRef.current,
            notes: data.notes,
            next: data.next,
            stats: state.stats,
            scope: data.scope ?? undefined,
            home: state.home,
          });
        }
      } catch (e) {
        if (id !== reqId.current) return;
        if (e instanceof ApiError && e.code === 'locked') {
          setNotes([]);
          setNext(null);
          setStatus('locked');
          void refreshFolders();
          return;
        }
        if (e instanceof NetworkError) {
          setOnline(false);
          if (mode === 'initial') {
            const snap = v.q ? null : readSnapshot(viewKey(v));
            if (snap) {
              setFolders(snap.folders);
              setNotes(snap.notes);
              setNext(snap.next);
              if (snap.stats) setStats(snap.stats);
              if (snap.home) setHome(snap.home);
              setScopeStats(snap.scope ?? null);
              stickBottom.current = true;
            } else setNotes([]);
            setStatus('offline');
          }
          return;
        }
        if (mode === 'initial') setStatus('error');
      }
    },
    [applyState, refreshFolders],
  );

  useEffect(() => {
    document.title = pageTitle(appName, view, folders);
  }, [appName, view, folders]);

  useEffect(() => {
    setOutbox(readOutbox());
    if (initial) {
      if (fresh.current) {
        setSynced(new Date(initialNow));
        const first = initial.page;
        saveSnapshot(viewKey(initialView), { folders: initial.folders ?? [], notes: first?.notes ?? [], next: first?.next ?? null, stats: initial.stats, scope: initial.scope ?? undefined, home: initial.home });
        if (first) cache.current.set(viewKey(initialView), { notes: first.notes, next: first.next, scope: initial.scope });
      }
      return;
    }
    const snap = initialView.q ? null : readSnapshot(viewKey(initialView));
    if (snap) {
      setFolders(snap.folders);
      setNotes(snap.notes);
      setNext(snap.next);
      if (snap.stats) setStats(snap.stats);
      if (snap.home) setHome(snap.home);
      setScopeStats(snap.scope ?? null);
      setStatus('ready');
    }
  }, [initial, initialNow, initialView]);

  useEffect(() => {
    const prev = lastView.current;
    lastView.current = view;
    const replaceOnce = replaceNext.current;
    replaceNext.current = false;
    backing.current = false;
    if (prev === null && fresh.current) return;
    if (prev === null || !itemOnly(prev, view)) void loadFirst(view);
    const url = viewUrl(view);
    if (url !== `${window.location.pathname}${window.location.search}`) {
      const replace = prev === null || replaceOnce || (prev.q !== '' && view.q !== '' && sameBase(prev, view));
      if (replace) window.history.replaceState(null, '', url);
      else window.history.pushState(view.item !== null ? { item: true } : null, '', url);
    }
  }, [view, loadFirst]);

  useEffect(() => {
    const onPop = () => {
      const sp = new URLSearchParams(window.location.search);
      const v = parseView((key) => sp.get(key) ?? undefined);
      setQInput(v.q);
      setSearchOpen(v.q !== '');
      setView(v);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const shareChecked = useRef(false);

  useEffect(() => {
    if (shareChecked.current) return;
    shareChecked.current = true;
    const params = new URLSearchParams(window.location.search);
    const flagged = params.has('share');
    const link = params.get('link');
    if (flagged) {
      params.delete('share');
      params.delete('link');
      const rest = params.toString();
      window.history.replaceState(window.history.state, '', rest ? `/?${rest}` : '/');
    }
    if (link) {
      setSharedLink(link);
      return;
    }
    void takeSharedFiles().then((files) => {
      if (files.length > 0) setShared(files);
      else if (flagged) showToast('No llegó ningún audio. Probá de nuevo o usá «Subir audios» en Música.');
    });
  }, [showToast]);

  useEffect(() => {
    if (!shared) return;
    const music = folders.find((f) => f.key === 'musica');
    if (!music) return;
    setShared(null);
    setQInput('');
    setView({ ...EMPTY_VIEW, folderId: music.id });
    setAudioFiles(shared);
  }, [shared, folders]);

  useEffect(() => {
    const tick = () => setClock(new Date());
    tick();
    const timer = setInterval(tick, 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    try {
      localStorage.removeItem(SIDEBAR_KEY);
      setNavStored(localStorage.getItem(TABS_KEY));
    } catch {}
  }, []);

  useEffect(() => {
    setManualCollapse(null);
  }, [narrow]);

  const toggleSidebar = () => setManualCollapse(!collapsed);

  useEffect(() => {
    const t = setTimeout(() => setView((v) => (v.q === qInput.trim() ? v : { ...v, q: qInput.trim(), item: null, home: qInput.trim() ? false : allScope(v) ? true : v.home })), 280);
    return () => clearTimeout(t);
  }, [qInput]);

  const insertCreated = useCallback(
    (note: NoteDto) => {
      const v = viewRef.current;
      touch();
      setHome((h) => (h ? addToLists(h, note) : h));
      void refresh();
      if (v.home || v.q) return;
      if (v.filter === 'tasks' && !(note.isTask && !note.done)) return;
      if (v.unfiled && note.folderId !== null) return;
      if (v.folderId !== null && !scopeIds(foldersRef.current, v.folderId).includes(note.folderId ?? -1)) return;
      stickBottom.current = true;
      setNotes((prev) => (prev.some((n) => n.id === note.id) ? prev : [note, ...prev]));
    },
    [refresh, touch],
  );

  const flush = useCallback(async () => {
    if (flushing.current) return;
    flushing.current = true;
    let sent = false;
    try {
      for (const item of readOutbox()) {
        try {
          const r = await api.postNote(item);
          const rest = readOutbox().filter((i) => i.clientId !== item.clientId);
          writeOutbox(rest);
          setOutbox(rest);
          setOnline(true);
          setSynced(new Date());
          sent = true;
          if (r.hiddenIn) showToast(`Guardada en «${r.hiddenIn}» (protegida)`);
          else if (r.note) insertCreated(r.note);
        } catch (e) {
          if (e instanceof NetworkError || (e instanceof ApiError && e.status >= 500)) {
            setOnline(false);
            break;
          }
          const rest = readOutbox().filter((i) => i.clientId !== item.clientId);
          writeOutbox(rest);
          setOutbox(rest);
          showToast(e instanceof ApiError && e.code === 'locked' ? 'Esa carpeta está bloqueada: nota descartada.' : 'No se pudo guardar una nota.');
        }
      }
      const ops = await flushOps();
      if (ops.sent > 0) sent = true;
      if (sent) void refresh();
    } finally {
      flushing.current = false;
    }
  }, [insertCreated, showToast, refresh]);

  useEffect(() => {
    void flush();
    const retry = setInterval(() => {
      if (readOutbox().length > 0 || pendingOps() > 0) void flush();
    }, 15000);
    const poll = setInterval(() => {
      const idle = Date.now() - lastActive.current > IDLE_MS;
      if (document.visibilityState === 'visible' && !idle && readOutbox().length === 0 && pendingOps() === 0) void loadFirst(viewRef.current, 'silent');
    }, POLL_MS);
    const activity = () => {
      const gap = Date.now() - lastActive.current;
      lastActive.current = Date.now();
      if (gap > IDLE_MS && document.visibilityState === 'visible') void loadFirst(viewRef.current, 'silent');
    };
    const wake = () => {
      if (document.visibilityState !== 'visible') return;
      lastActive.current = Date.now();
      void flush();
      void loadFirst(viewRef.current, 'silent');
    };
    const goOnline = () => {
      void flush();
      void loadFirst(viewRef.current, 'silent').then(() => {
        if (!servedStale()) void warmOffline(foldersRef.current, true);
      });
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', goOnline);
    window.addEventListener('pointerdown', activity, { passive: true });
    window.addEventListener('keydown', activity);
    return () => {
      clearInterval(retry);
      clearInterval(poll);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', goOnline);
      window.removeEventListener('pointerdown', activity);
      window.removeEventListener('keydown', activity);
    };
  }, [flush, loadFirst]);

  useEffect(() => {
    if (online && status === 'ready' && folders.length > 0) void warmOffline(folders);
  }, [online, status, folders]);

  useEffect(() => {
    void reloadReminders();
    const reload = () => {
      if (document.visibilityState === 'visible') void reloadReminders();
    };
    const onMessage = (e: MessageEvent) => {
      if ((e.data as { type?: string } | null)?.type === 'reminders') void reloadReminders();
    };
    document.addEventListener('visibilitychange', reload);
    window.addEventListener('online', reload);
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => {
      document.removeEventListener('visibilitychange', reload);
      window.removeEventListener('online', reload);
      navigator.serviceWorker?.removeEventListener('message', onMessage);
    };
  }, [reloadReminders]);

  useEffect(() => {
    const upcoming = reminders.map((r) => Date.parse(r.at)).filter((t) => t > Date.now());
    if (upcoming.length === 0) return;
    const timer = setTimeout(() => setDueTick((n) => n + 1), Math.min(Math.min(...upcoming) - Date.now() + 300, 2_000_000_000));
    return () => clearTimeout(timer);
  }, [reminders, dueTick]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (stickBottom.current) {
      el.scrollTop = el.scrollHeight;
      stickBottom.current = false;
    } else if (anchor.current !== null) {
      el.scrollTop = el.scrollHeight - anchor.current;
      anchor.current = null;
    }
  }, [notes, outbox, status, view.home]);

  const swapped = useRef<View | null>(null);
  useLayoutEffect(() => {
    const prev = swapped.current;
    swapped.current = view;
    if (prev === null) return;
    setNavigated(true);
    if (itemOnly(prev, view)) return;
    if (view.home) return;
    if (view.q) {
      if (!prev.q) {
        setNotes([]);
        setNext(null);
        setStatus('loading');
      }
      return;
    }
    const key = viewKey(view);
    const snap = cache.current.has(key) ? null : readSnapshot(key);
    const hit: ViewData | null = cache.current.get(key) ?? (snap ? { notes: snap.notes, next: snap.next, scope: snap.scope ?? null } : null);
    if (hit) {
      stickBottom.current = true;
      setNotes(hit.notes);
      setNext(hit.next);
      setScopeStats(hit.scope);
      setStatus('ready');
    } else {
      setNotes([]);
      setNext(null);
      setStatus('loading');
    }
  }, [view]);

  const select = (patch: Partial<View>) => {
    setView((v) => ({ ...EMPTY_VIEW, q: v.q, ...patch }));
  };

  const openFolder = (f: FolderDto) => {
    setQInput('');
    setView({ ...EMPTY_VIEW, folderId: f.id });
  };

  const openItem = (id: number | null) => {
    if (id !== null) {
      setView((v) => (v.folderId === null ? v : { ...v, item: id }));
      return;
    }
    if (viewRef.current.item === null || backing.current) return;
    if ((window.history.state as { item?: boolean } | null)?.item) {
      backing.current = true;
      setTimeout(() => {
        backing.current = false;
      }, 1000);
      window.history.back();
      return;
    }
    replaceNext.current = true;
    setView((v) => ({ ...v, item: null }));
  };

  function lockGateFor(f: FolderDto): FolderDto {
    let cursor: FolderDto | undefined = f;
    let gate = f;
    const unlockedLocal = new Set(folders.filter((x) => x.hasPassword && !x.locked).map((x) => x.id));
    const locked = lockedIds(folders, unlockedLocal);
    while (cursor) {
      if (cursor.hasPassword && locked.has(cursor.id)) gate = cursor;
      cursor = cursor.parentId === null ? undefined : byId.get(cursor.parentId);
    }
    return gate;
  }

  const enqueue = (body: string, folderId: number | null) => {
    const item: OutboxItem = { clientId: newClientId(), body, folderId, createdAt: new Date().toISOString() };
    const list = [...readOutbox(), item];
    writeOutbox(list);
    setOutbox(list);
    stickBottom.current = true;
    void flush();
  };

  const quickList = useMemo(() => quickSections(folders), [folders]);

  const submit = (body: string) => {
    enqueue(body, view.folderId);
    if (view.q || view.home) showToast('Nota guardada.');
  };

  const addGoal = (folderId: number, body: string) => enqueue(body, folderId);

  const loadMore = async () => {
    if (!next || loadingMore) return;
    setLoadingMore(true);
    const el = scrollRef.current;
    try {
      const page = await api.fetchNotes({ ...view, cursor: next, limit: 80 });
      if (el) anchor.current = el.scrollHeight - el.scrollTop;
      setNotes((prev) => [...prev, ...page.notes.filter((n) => !prev.some((p) => p.id === n.id))]);
      setNext(page.next);
    } catch {
      showToast('No se pudo cargar más.');
    } finally {
      setLoadingMore(false);
    }
  };
  loadMoreRef.current = loadMore;

  useEffect(() => {
    const el = moreRef.current;
    const root = scrollRef.current;
    if (!el || !root || !next) return;
    const watcher = new IntersectionObserver(
      (items) => {
        if (items.some((i) => i.isIntersecting)) void loadMoreRef.current();
      },
      { root, rootMargin: '240px 0px 0px 0px' },
    );
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [next, notes.length, view.home]);

  const refreshLinked = useCallback((note: NoteDto) => setLinks((prev) => (prev.some((l) => l.note.id === note.id) ? prev.map((l) => (l.note.id === note.id ? { ...l, note } : l)) : prev)), []);

  const replaceNote = (note: NoteDto) => {
    setNotes((prev) => prev.map((n) => (n.id === note.id ? note : n)));
    refreshLinked(note);
  };

  const swapNote = useCallback((note: NoteDto) => {
    const same = (n: NoteDto) => (n.id === note.id ? note : n);
    setNotes((prev) => prev.map(same));
    refreshLinked(note);
    setGoals((prev) => (prev ? { ...prev, today: swapPick(todayOf(prev), note), lists: prev.lists.map((l) => ({ ...l, items: l.items.map(same) })) } : prev));
    setHome((prev) =>
      prev
        ? { ...prev, today: swapPick(todayOf(prev), note), session: prev.session?.id === note.id ? note : prev.session, lists: prev.lists.map((l) => ({ ...l, items: l.items.map(same) })) }
        : prev,
    );
  }, [refreshLinked]);

  const audioDone = useCallback(
    (result: AudioImportResult) => {
      touch();
      for (const note of result.created) {
        insertCreated(note);
        swapNote(note);
      }
      for (const note of result.updated) swapNote(note);
      void refresh();
      const parts = [
        result.created.length > 0 ? `${result.created.length} ${result.created.length === 1 ? 'canción nueva' : 'canciones nuevas'}` : null,
        result.updated.length > 0 ? `${result.updated.length} ${result.updated.length === 1 ? 'audio agregado' : 'audios agregados'}` : null,
      ].filter((part): part is string => part !== null);
      if (parts.length > 0) showToast(`${parts.join(' · ')}.`);
    },
    [insertCreated, swapNote, refresh, showToast, touch],
  );

  const dropEverywhere = useCallback((note: NoteDto) => {
    const keep = (n: NoteDto) => n.id !== note.id;
    const shrink = <T extends { items: NoteDto[]; total: number; done: number }>(l: T): T => {
      const items = l.items.filter(keep);
      return items.length === l.items.length ? l : { ...l, items, total: Math.max(0, l.total - 1), done: Math.max(0, l.done - (note.done ? 1 : 0)) };
    };
    setNotes((prev) => prev.filter(keep));
    setReminders((prev) => prev.filter((r) => r.noteId !== note.id));
    setLinks((prev) => prev.filter((l) => l.note.id !== note.id && l.anchor !== noteAnchor(note.id)));
    setGoals((prev) => (prev ? { ...prev, today: removePick(todayOf(prev), note.id), lists: prev.lists.map(shrink) } : prev));
    setHome((prev) =>
      prev ? { ...prev, today: removePick(todayOf(prev), note.id), session: prev.session?.id === note.id ? null : prev.session, lists: prev.lists.map(shrink) } : prev,
    );
  }, []);

  const reinsert = useCallback((note: NoteDto) => {
    const v = viewRef.current;
    if (v.home || v.q) return;
    if (v.filter === 'tasks' && !(note.isTask && !note.done)) return;
    if (v.unfiled && note.folderId !== null) return;
    if (v.folderId !== null && !scopeIds(foldersRef.current, v.folderId).includes(note.folderId ?? -1)) return;
    setNotes((prev) => (prev.some((n) => n.id === note.id) ? prev : mergeFirstPage(prev, [note])));
  }, []);

  const pumpPreviews = useCallback(() => {
    while (previewActive.current < 2 && previewWaiting.current.length > 0) {
      const note = previewWaiting.current.shift();
      if (!note) break;
      previewActive.current += 1;
      api
        .fetchPreview(note.id)
        .then(swapNote)
        .catch((e) => {
          if (e instanceof NetworkError) previewTried.current.delete(note.id);
        })
        .finally(() => {
          previewActive.current -= 1;
          pumpPreviews();
        });
    }
  }, [swapNote]);

  const requestPreview = useCallback(
    (note: NoteDto) => {
      if (note.link || previewTried.current.has(note.id)) return;
      previewTried.current.add(note.id);
      previewWaiting.current.push(note);
      pumpPreviews();
    },
    [pumpPreviews],
  );

  const mutate = async (fn: () => Promise<void>) => {
    try {
      await fn();
      touch();
    } catch (e) {
      showToast(e instanceof NetworkError ? 'Sin conexión. Probá de nuevo cuando vuelva.' : e instanceof ApiError && e.code === 'locked' ? 'La carpeta está bloqueada.' : 'No se pudo completar la acción.');
    }
  };

  const celebrate = (picks: PickDto[], undo: () => void) => {
    setCelebration((n) => n + 1);
    setBurst([...new Set(picks.map((x) => x.color))]);
    if (burstTimer.current) clearTimeout(burstTimer.current);
    burstTimer.current = setTimeout(() => setBurst(null), 2400);
    showToast(`Día completo. Cumpliste ${picks.length === 1 ? 'tu objetivo' : `los ${picks.length} objetivos`} de hoy.`, undo);
  };

  const orderHistory = useRef<OrderHistory>(emptyHistory());

  const applyOrder = (folderId: number, ids: number[]) =>
    mutate(async () => {
      const before = home;
      setHome((h) => (h ? { ...h, lists: h.lists.map((l) => (l.folderId === folderId ? { ...l, items: reorderItems(l.items, ids) } : l)) } : h));
      try {
        await api.reorderGoals(folderId, ids);
        void refresh();
      } catch (e) {
        setHome(before);
        throw e;
      }
    });

  const undoOrder = (): boolean => {
    const step = stepBack(orderHistory.current);
    if (!step) return false;
    orderHistory.current = step.history;
    void applyOrder(step.move.folderId, step.move.before);
    return true;
  };

  const redoOrder = (): boolean => {
    const step = stepForward(orderHistory.current);
    if (!step) return false;
    orderHistory.current = step.history;
    void applyOrder(step.move.folderId, step.move.after);
    return true;
  };

  const reorderGoal = (folderId: number, before: number[], after: number[]) => {
    orderHistory.current = record(orderHistory.current, { folderId, before, after });
    void applyOrder(folderId, after);
    showToast('Orden cambiado.', () => void undoOrder());
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!view.home || !(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      const back = key === 'z' && !e.shiftKey;
      const forward = key === 'y' || (key === 'z' && e.shiftKey);
      if (!back && !forward) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (back ? undoOrder() : redoOrder()) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const toggleGoal = (note: NoteDto) =>
    mutate(async () => {
      const before = home;
      const finishing = completesDay(todayOf(home).picks, note);
      setHome((h) => (h ? flipInLists(h, note) : h));
      try {
        await api.patchNote(note.id, { done: !note.done });
        void refresh();
        const undo = () => void toggleGoal({ ...note, done: true });
        if (finishing) celebrate(finishing, undo);
        else if (!note.done) showToast('Objetivo hecho.', undo);
      } catch (e) {
        setHome(before);
        throw e;
      }
    });

  const actions: RowActions = {
    toggleDone: (n) =>
      mutate(async () => {
        replaceNote({ ...n, done: !n.done });
        try {
          const updated = await api.patchNote(n.id, { done: !n.done });
          replaceNote(updated);
          void refresh();
          if (updated.done) showToast('Tarea hecha.', () => void actions.toggleDone(updated));
        } catch (e) {
          replaceNote(n);
          throw e;
        }
      }),
    toggleTask: (n) =>
      mutate(async () => {
        replaceNote(await api.patchNote(n.id, { isTask: !n.isTask }));
        void refresh();
      }),
    move: (n) => setMoveTarget(n),
    edit: (n) => openEditor(n),
    remove: (n) => void deleteNote(n),
    copy: (n) => void copyText(n.body).then((ok) => showToast(ok ? 'Nota copiada.' : 'No se pudo copiar.')),
    remind: tools.remind,
    openFolder: (id) => {
      const f = byId.get(id);
      if (f) openFolder(f);
    },
    preview: requestPreview,
  };

  function openEditor(note: NoteDto) {
    const folder = note.folderId !== null ? byId.get(note.folderId) : undefined;
    const section = folder && folderKind(folder, folders) === 'links' ? 'links' : (folder?.key ?? null);
    setEditor({ note, kind: editorKind(note, section), folderId: note.folderId });
  }

  function openNewSong(draft?: SongDraft) {
    const music = folders.find((f) => f.key === 'musica');
    setEditor({ note: null, kind: 'song', folderId: music?.id ?? null, draft });
  }

  function savedFromEditor(note: NoteDto, info: SavedInfo) {
    setEditor(null);
    touch();
    if (info.created) insertCreated(note);
    else {
      swapNote(note);
      void refresh();
    }
    showToast(info.warning ?? (info.created ? 'Canción creada.' : 'Cambios guardados.'));
  }

  async function restoreDeleted(note: NoteDto) {
    try {
      const back = await api.restoreNote(note.id);
      touch();
      reinsert(back);
      void refresh();
      void reloadLinks();
      showToast(note.song ? 'Canción restaurada.' : 'Nota restaurada.');
    } catch (e) {
      showToast(e instanceof ApiError && e.code === 'not_found' ? 'Ya no se puede restaurar.' : errorText(e));
    }
  }

  function deleteNote(note: NoteDto) {
    return mutate(async () => {
      await api.removeNote(note.id);
      dropEverywhere(note);
      void refresh();
      const song = Boolean(note.song) || (note.folderId !== null && byId.get(note.folderId)?.key === 'musica');
      showToast(song ? 'Canción eliminada.' : 'Nota eliminada.', () => void restoreDeleted(note));
    });
  }

  const saveReminderAt = (target: ReminderTarget, at: Date) =>
    mutate(async () => {
      setRemindBusy(true);
      try {
        setReminders(await api.saveReminder(target.noteId, at.toISOString()));
        setReminding(null);
        showToast(`Recordatorio para ${reminderWhen(at, new Date())}.`);
      } finally {
        setRemindBusy(false);
      }
    });

  const clearReminderOf = (noteId: number, dialog: boolean) =>
    mutate(async () => {
      setRemindBusy(true);
      try {
        setReminders(await api.clearReminder(noteId));
        if (dialog) {
          setReminding(null);
          showToast('Recordatorio quitado.');
        }
      } finally {
        setRemindBusy(false);
      }
    });

  const pickFolder = (folderId: number | null) => {
    const note = moveTarget;
    setMoveTarget(null);
    if (!note) return;
    void mutate(async () => {
      const updated = await api.patchNote(note.id, { folderId });
      const v = viewRef.current;
      const leaves = (v.unfiled && folderId !== null) || (v.folderId !== null && !scopeIds(foldersRef.current, v.folderId).includes(folderId ?? -1));
      if (leaves) setNotes((prev) => prev.filter((n) => n.id !== note.id));
      else replaceNote(updated);
      void refresh();
    });
  };

  const errorText = (e: unknown): string => {
    if (e instanceof NetworkError) return 'Sin conexión.';
    if (e instanceof ApiError) {
      if (e.code === 'locked') return 'La carpeta está bloqueada.';
      if (e.code === 'invalid') return 'Revisá los datos ingresados.';
    }
    return 'No se pudo completar la acción.';
  };

  const reloadLinks = useCallback(() => api.fetchLinks().then(setLinks).catch(() => {}), []);

  const addLinkTo = async (target: { anchor: string; label: string }, note: NoteDto) => {
    setLinking(null);
    setLinks((prev) => withNoteLink(prev, target.anchor, note));
    try {
      setLinks(await api.linkNote(target.anchor, note.id));
      showToast('Nota vinculada.', () => void removeLinkOf(target.anchor, note));
    } catch (e) {
      void reloadLinks();
      showToast(e instanceof ApiError && e.code === 'conflict' ? 'Ya hay demasiadas notas vinculadas ahí.' : errorText(e));
    }
  };

  const removeLinkOf = async (anchor: string, note: NoteDto) => {
    setLinks((prev) => withoutNoteLink(prev, anchor, note.id));
    try {
      setLinks(await api.unlinkNote(anchor, note.id));
      showToast('Vínculo quitado.', () => void addLinkTo({ anchor, label: '' }, note));
    } catch (e) {
      void reloadLinks();
      showToast(errorText(e));
    }
  };

  const folderApi = {
    create: async (v: { name: string; parentId: number | null; color: string | null; password: string | null }) => {
      try {
        setFolders(await api.createFolder(v));
        touch();
        setFolderDialog(null);
        return null;
      } catch (e) {
        return errorText(e);
      }
    },
    update: async (id: number, v: { name: string; parentId: number | null; color: string | null }) => {
      try {
        setFolders(await api.updateFolder(id, v));
        touch();
        setFolderDialog(null);
        return null;
      } catch (e) {
        return errorText(e);
      }
    },
    remove: async (id: number) => {
      try {
        const removed = foldersRef.current.find((f) => f.id === id);
        const parent = removed?.key === null ? foldersRef.current.find((f) => f.id === removed.parentId) : undefined;
        setFolders(await api.deleteFolder(id));
        touch();
        setFolderDialog(null);
        const gone = viewRef.current.folderId !== null && subtreeIds(foldersRef.current, id).includes(viewRef.current.folderId);
        if (gone && parent?.key === 'links') openFolder(parent);
        else if (gone) setView(HOME_VIEW);
        else void loadFirst(viewRef.current, 'silent');
        return null;
      } catch (e) {
        return errorText(e);
      }
    },
  };

  const addDiscipline = async (parentId: number, rawName: string, noun?: 'cliente' | 'colección'): Promise<boolean> => {
    const name = rawName.trim().slice(0, 60);
    if (!name) return false;
    const twin = foldersRef.current.find((f) => f.parentId === parentId && normalize(f.name) === normalize(name));
    if (twin) {
      openFolder(twin);
      showToast(`Ya existe «${twin.name}».`);
      return true;
    }
    try {
      const list = await api.createFolder({ name, parentId, color: null, password: null });
      setFolders(list);
      touch();
      const created = list.filter((f) => f.parentId === parentId && f.name === name).sort((a, b) => b.id - a.id)[0];
      if (created) openFolder(created);
      showToast(noun === 'cliente' ? `Cliente «${name}» agregado.` : noun === 'colección' ? `Colección «${name}» creada.` : `Disciplina «${name}» agregada.`);
      return true;
    } catch (e) {
      showToast(errorText(e));
      return false;
    }
  };

  const unlock = async (password: string): Promise<boolean> => {
    const gate = lockedGate;
    if (!gate) return false;
    try {
      await api.unlockFolder(gate.id, password);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return false;
      showToast(errorText(e));
      return false;
    }
    touch();
    await refreshFolders();
    setLinksTick((t) => t + 1);
    const v = viewRef.current;
    setView({ ...EMPTY_VIEW, folderId: v.folderId });
    return true;
  };

  const lockEverything = async () => {
    try {
      await api.lockAll();
    } catch (e) {
      showToast(errorText(e));
      return;
    }
    clearSnapshots();
    touch();
    void clearPageCache();
    setGoals(null);
    setLinks([]);
    setLinksTick((t) => t + 1);
    setNotes([]);
    setQInput('');
    setView(HOME_VIEW);
  };

  const logout = async () => {
    clearSnapshots();
    touch();
    await clearPageCache();
    setGoals(null);
    try {
      await api.logout();
    } finally {
      window.location.href = '/login';
    }
  };

  const openHome = () => {
    setQInput('');
    setView(HOME_VIEW);
  };

  const openUnfiled = () => {
    setQInput('');
    select({ unfiled: true, q: '' });
  };

  const openKey = (key: string) => {
    const f = folders.find((x) => x.key === key);
    if (f) openFolder(f);
  };

  const openSearch = () => {
    setQInput('');
    select({ q: '' });
    setSearchOpen(true);
  };

  const newNote = () => {
    const field = document.querySelector<HTMLElement>('[aria-label="Nueva nota"]');
    if (field) field.focus();
    else setQuickOpen(true);
  };

  const scopeFolder = !view.home && !view.q && !view.filter && !view.unfiled && view.folderId !== null ? (byId.get(view.folderId) ?? null) : null;
  const lockedGate = scopeFolder && (scopeFolder.locked || status === 'locked') ? lockGateFor(scopeFolder) : null;
  const showGoals = goalsView(view, folders) && !lockedGate;

  useEffect(() => {
    if (!showGoals) return;
    let live = true;
    api
      .fetchObjetivos()
      .then((d) => live && setGoals(d))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [showGoals, goalsTick]);

  const toggleGoalView = (note: NoteDto) =>
    mutate(async () => {
      const before = goals;
      const finishing = completesDay(todayOf(goals).picks, note);
      setGoals((g) =>
        g
          ? {
              ...g,
              today: flipPick(todayOf(g), note, new Date()),
              lists: g.lists.map((l) =>
                l.items.some((n) => n.id === note.id)
                  ? { ...l, done: l.done + (note.done ? -1 : 1), items: l.items.map((n) => (n.id === note.id ? { ...n, done: !note.done } : n)) }
                  : l,
              ),
            }
          : g,
      );
      try {
        await api.patchNote(note.id, { done: !note.done });
        void refresh();
        const undo = () => void toggleGoalView({ ...note, done: true });
        if (finishing) celebrate(finishing, undo);
        else if (!note.done) showToast('Objetivo hecho.', undo);
      } catch (e) {
        setGoals(before);
        throw e;
      }
    });

  const pickGoal = (note: NoteDto) =>
    mutate(async () => {
      if (todayOf(home ?? goals).picks.length >= PICKS_MAX) {
        showToast(`Hoy ya tiene ${PICKS_MAX} objetivos.`);
        return;
      }
      const list = home?.lists.find((l) => l.items.some((n) => n.id === note.id)) ?? goals?.lists.find((l) => l.items.some((n) => n.id === note.id));
      const before = { home, goals };
      if (list) {
        const pick: PickDto = { note, listKey: list.key, listName: list.name, color: list.color, doneAt: null };
        setHome((h) => (h ? takeFromLists(h, pick) : h));
        setGoals((g) => (g ? { ...g, today: addPick(todayOf(g), pick) } : g));
      }
      try {
        const today = await api.pickGoal(note.id);
        setHome((h) => (h ? { ...h, today } : h));
        setGoals((g) => (g ? { ...g, today } : g));
        void refresh();
      } catch (e) {
        setHome(before.home);
        setGoals(before.goals);
        if (e instanceof ApiError && e.code === 'too_large') {
          showToast(`Hoy ya tiene ${PICKS_MAX} objetivos.`);
          return;
        }
        throw e;
      }
    });

  const unpickGoal = (pick: PickDto) =>
    mutate(async () => {
      const before = { home, goals };
      setHome((h) => (h ? giveBackToLists(h, pick) : h));
      setGoals((g) => (g ? { ...g, today: removePick(todayOf(g), pick.note.id) } : g));
      try {
        const today = await api.unpickGoal(pick.note.id);
        setHome((h) => (h ? { ...h, today } : h));
        setGoals((g) => (g ? { ...g, today } : g));
        void refresh();
      } catch (e) {
        setHome(before.home);
        setGoals(before.goals);
        throw e;
      }
    });

  const kindFolder = lockedGate ? null : scopeFolder;
  const kind = folderKind(kindFolder, folders);

  const loadGcal = useCallback(async () => {
    try {
      setGcal(await api.fetchGcal());
    } catch {}
  }, []);

  const runGcal = useCallback(
    async (call: () => Promise<{ report: GcalSyncReportDto } & GcalDto>) => {
      setGcalBusy(true);
      try {
        const { report, ...next } = await call();
        setGcal(next);
        touch();
        void loadFirst(viewRef.current);
        void refresh();
        return report;
      } catch {
        return null;
      } finally {
        setGcalBusy(false);
      }
    },
    [touch, loadFirst, refresh],
  );

  const saveGcal = useCallback((patch: { push?: boolean; pull?: boolean; color?: string }) => runGcal(() => api.saveGcal(patch)), [runGcal]);
  const syncGcal = useCallback(() => runGcal(() => api.syncGcal()), [runGcal]);
  const testGcal = useCallback(async (): Promise<GcalTestDto | null> => {
    try {
      const result = await api.testGcal();
      void loadGcal();
      return result;
    } catch {
      return null;
    }
  }, [loadGcal]);

  const watchLinks = kind === 'eventos' || kind === 'medico';
  useEffect(() => {
    if (!watchLinks) return;
    let live = true;
    api
      .fetchLinks()
      .then((list) => live && setLinks(list))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [watchLinks, linksTick]);

  const watchGcal = kind === 'eventos' || googleOpen;
  useEffect(() => {
    if (!watchGcal) return;
    void loadGcal();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void loadGcal();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [watchGcal, loadGcal]);

  const gcalRev = gcal?.status.rev ?? null;
  const lastRev = useRef<number | null>(null);
  useEffect(() => {
    const previous = lastRev.current;
    lastRev.current = gcalRev;
    if (previous === null || gcalRev === null || previous === gcalRev) return;
    touch();
    void loadFirst(viewRef.current);
    void refresh();
  }, [gcalRev, touch, loadFirst, refresh]);

  const moveFromView = (note: NoteDto, folderId: number | null) =>
    mutate(async () => {
      const from = note.folderId;
      await api.patchNote(note.id, { folderId });
      const here = viewRef.current.folderId;
      const stays = folderId !== null && here !== null && subtreeIds(foldersRef.current, here).includes(folderId);
      setNotes((prev) => (stays ? prev.map((n) => (n.id === note.id ? { ...n, folderId } : n)) : prev.filter((n) => n.id !== note.id)));
      void refresh();
      const target = folderId === null ? null : byId.get(folderId);
      const label = target ? folderPath(target, foldersRef.current) : 'Sin carpeta';
      showToast(`Movida a ${label}`, () =>
        void mutate(async () => {
          await api.patchNote(note.id, { folderId: from });
          void loadFirst(viewRef.current, 'silent');
          void refresh();
        }),
      );
    });

  const patchNote = (note: NoteDto, patch: NotePatch) =>
    mutate(async () => {
      if (patch.song !== undefined || patch.done !== undefined || patch.reviewed !== undefined || patch.reflection !== undefined) {
        replaceNote({
          ...note,
          ...(patch.song !== undefined ? { song: cleanSong(patch.song) } : {}),
          ...(patch.done !== undefined ? { done: patch.done } : {}),
          ...(patch.reviewed !== undefined ? { reviewed: patch.reviewed } : {}),
          ...(patch.reflection !== undefined ? { reflection: patch.reflection.trim() } : {}),
        });
      }
      try {
        replaceNote(await api.patchNote(note.id, patch));
        void refresh();
      } catch (e) {
        replaceNote(note);
        throw e;
      }
    });

  const editEvent = (note: NoteDto, edit: EventEdit) =>
    mutate(async () => {
      const before = gcal;
      const color = edit.color;
      const next = note.eventAt ? editedEvent({ body: note.body, eventAt: note.eventAt, eventHasTime: note.eventHasTime }, edit) : null;
      if (next) swapNote({ ...note, body: next.body, eventAt: next.at.toISOString(), eventHasTime: next.hasTime });
      if (color !== undefined) setGcal((g) => (g ? { ...g, noteColors: paintedNotes(g.noteColors, note.id, color, g.calendarColor) } : g));
      try {
        swapNote(await api.editEvent(note.id, edit));
        void refresh();
        void loadGcal();
      } catch (e) {
        swapNote(note);
        setGcal(before);
        throw e;
      }
    });

  const editGoogleEvent = (event: GcalEventDto, edit: EventEdit) =>
    mutate(async () => {
      const before = gcal;
      setGcal((g) => (g ? { ...g, events: g.events.map((x) => (x.id === event.id ? editedMirror(x, edit, g.calendarColor) : x)) } : g));
      try {
        const saved = await api.editGoogleEvent(event.id, edit);
        setGcal((g) => (g ? { ...g, events: g.events.map((x) => (x.id === saved.id ? saved : x)) } : g));
      } catch (e) {
        setGcal(before);
        throw e;
      }
    });

  const ordered = [...notes].reverse();
  const pending: RowNote[] = outbox
    .filter((i) => !view.q && !view.filter && (view.unfiled ? i.folderId === null : view.folderId === null || i.folderId === view.folderId))
    .map((i, idx): RowNote => ({
      id: -(idx + 1),
      clientId: i.clientId,
      body: i.body,
      folderId: i.folderId,
      folderSource: 'none',
      source: 'web',
      isTask: false,
      done: false,
      eventAt: null,
      eventHasTime: false,
      hasAudio: false,
      audioSeconds: null,
      audios: [],
      song: null,
      link: null,
      reflection: '',
      reviewed: false,
      createdAt: i.createdAt,
      updatedAt: i.createdAt,
      pending: true,
    }));

  const now = clock;
  const due = reminders.filter((r) => isDue(r, Date.now()));
  const groups: { key: string; label: string; items: RowNote[] }[] = [];
  for (const n of [...ordered, ...pending]) {
    const d = new Date(n.createdAt);
    const key = dayKey(d);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(n);
    else groups.push({ key, label: dayLabel(d, now), items: [n] });
  }

  const title = view.q ? 'Resultados' : view.unfiled ? 'Sin carpeta' : currentFolder ? currentFolder.name : 'Buscar';
  const titleColor = view.unfiled ? UNFILED_COLOR : currentFolder?.color;
  const parentName = currentFolder?.parentId != null ? (byId.get(currentFolder.parentId)?.name ?? null) : null;
  const pillParent = currentFolder
    ? folders.some((f) => f.parentId === currentFolder.id)
      ? currentFolder
      : currentFolder.parentId !== null
        ? (byId.get(currentFolder.parentId) ?? null)
        : null
    : null;
  const pillChildren = pillParent ? folders.filter((f) => f.parentId === pillParent.id).sort((a, b) => a.position - b.position) : [];
  const empty = groups.length === 0 && status !== 'loading';
  const emptyText = view.q
    ? 'Sin resultados.'
    : view.filter === 'tasks'
      ? 'No hay tareas pendientes.'
      : view.unfiled
        ? 'No hay notas sin carpeta.'
        : currentFolder
          ? 'Esta carpeta está vacía.'
          : 'Todavía no hay notas. Escribí abajo.';
  const placeholder = !online ? 'Escribí igual, se guarda acá' : currentFolder ? `Escribir en ${currentFolder.name}…` : 'Escribí una nota…';

  const stamp = synced ? formatTime(synced) : null;
  const syncText = outbox.length > 0 ? `${outbox.length} sin enviar` : !online ? 'Sin conexión' : stamp ? `Sincronizado · ${stamp}` : 'Sincronizado';
  const syncShort = outbox.length > 0 ? `${outbox.length} sin enviar` : !online ? 'Sin conexión' : stamp ? `Sync ${stamp}` : 'Sync';
  const syncing = outbox.length > 0 || !online;
  const syncMark = <span aria-hidden="true" className={`h-1.5 w-1.5 flex-none rounded-full ${syncing ? 'border border-fg' : 'bg-fg'}`} />;

  const navFolders = useMemo(() => tabFolders(folders), [folders]);
  const navTabs = useMemo(() => parseTabs(navStored, new Set([SEARCH_TAB, ...navFolders.map(tabToken)])), [navStored, navFolders]);
  const searchActive = !view.home && !scoped && (searchOpen || view.q !== '');
  const navValid = useMemo(() => new Set(navFolders.map(tabToken)), [navFolders]);
  const navAlts = navTabs.map((_, i) => navAlt(navTabs, i, navValid));
  const navShown = navTabs.map((t, i) => {
    const alt = navAlts[i];
    return alt && navFolders.some((f) => tabToken(f) === alt && view.folderId === f.id) ? alt : t;
  });
  const navActive = navShown.map((t) => (t === SEARCH_TAB ? searchActive : navFolders.some((f) => tabToken(f) === t && view.folderId === f.id)));
  const activeSlot = navActive.indexOf(true);
  const tabIndex = view.home ? 1 : activeSlot >= 0 ? (activeSlot === 0 ? 0 : 2) : -1;

  const clearPress = () => {
    if (pressTimer.current) clearTimeout(pressTimer.current);
    pressTimer.current = null;
  };
  const pressOrigin = useRef({ x: 0, y: 0 });
  const pressProps = (slot: 0 | 1, run: () => void) => ({
    onPointerMove: (e: React.PointerEvent) => {
      if (pressTimer.current && Math.hypot(e.clientX - pressOrigin.current.x, e.clientY - pressOrigin.current.y) > 10) clearPress();
    },
    onPointerDown: (e: React.PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      pressFired.current = false;
      pressOrigin.current = { x: e.clientX, y: e.clientY };
      clearPress();
      pressTimer.current = setTimeout(() => {
        pressTimer.current = null;
        pressFired.current = true;
        setNavPick(slot);
      }, 480);
    },
    onPointerUp: clearPress,
    onPointerLeave: clearPress,
    onPointerCancel: clearPress,
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      clearPress();
      setNavPick(slot);
    },
    onClick: () => {
      if (pressFired.current) {
        pressFired.current = false;
        return;
      }
      run();
    },
  });
  const openToken = (token: string) => {
    const folder = token === SEARCH_TAB ? null : navFolders.find((f) => tabToken(f) === token);
    if (folder) openFolder(folder);
    else openSearch();
  };
  const goTab = (slot: 0 | 1) => openToken(navTabs[slot]);
  const tapTab = (slot: 0 | 1) => {
    const alt = navAlts[slot];
    if (alt && navActive[slot]) openToken(navShown[slot] === navTabs[slot] ? alt : navTabs[slot]);
    else openToken(navTabs[slot]);
  };
  const mainRef = useRef<HTMLElement>(null);
  const stepSection = (side: 'next' | 'prev') => {
    const to = tabIndex + (side === 'next' ? 1 : -1);
    if (to < 0 || to > 2) return;
    if (to === 1) openHome();
    else goTab(to === 0 ? 0 : 1);
  };
  const tabbarRef = useRef<HTMLElement>(null);
  useSectionSwipe(tabbarRef, !desktop && tabIndex >= 0, stepSection);
  const lastTab = useRef(tabIndex);
  useLayoutEffect(() => {
    const before = lastTab.current;
    lastTab.current = tabIndex;
    const host = mainRef.current;
    if (!host || desktop || before < 0 || tabIndex < 0 || before === tabIndex) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const sign = tabIndex > before ? 1 : -1;
    for (const el of Array.from(host.children)) {
      if (!(el instanceof HTMLElement) || !el.classList.contains('flex-1') || el.hasAttribute('data-static')) continue;
      el.animate([{ opacity: 0, transform: `translateX(${sign * 36}px)` }, { opacity: 1, transform: 'translateX(0)' }], { duration: 280, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
    }
  }, [tabIndex, desktop]);
  const pickTab = (slot: 0 | 1, token: string) => {
    const next = assignTab(navTabs, slot, token);
    const raw = JSON.stringify(next);
    setNavStored(raw);
    try {
      localStorage.setItem(TABS_KEY, raw);
    } catch {}
    setNavPick(null);
  };
  const resetTabs = () => {
    setNavStored(null);
    try {
      localStorage.removeItem(TABS_KEY);
    } catch {}
    setNavPick(null);
  };
  const tabLabel = (t: string) => (t === SEARCH_TAB ? 'Buscar' : (navFolders.find((f) => tabToken(f) === t)?.name ?? ''));

  const habitToday = dayKey(now);
  const habitLive = useMemo<LiveCounts | null>(() => {
    const today = home?.today;
    return today && today.day === habitToday ? { total: today.picks.length, done: today.picks.filter((p) => p.note.done).length } : null;
  }, [home?.today, habitToday]);

  const finishOnboarding = async (input: { keep?: string[]; skip?: boolean }) => {
    setOnboardingBusy(true);
    try {
      await api.finishOnboarding(input);
      setHome((h) => (h ? { ...h, onboarded: true } : h));
      await refresh();
    } catch {
      showToast('No se pudo guardar. Probá de nuevo.');
    } finally {
      setOnboardingBusy(false);
    }
  };

  const changeHabit = async (job: Promise<HabitDto | null>, close: boolean) => {
    setHabitBusy(true);
    try {
      const habit = await job;
      setHome((h) => (h ? { ...h, habit } : h));
      if (close) setHabitOpen(false);
    } catch {
      showToast('No se pudo guardar el hábito. Probá de nuevo.');
    } finally {
      setHabitBusy(false);
    }
  };

  const reorderRoots = async (ids: number[]) => {
    const before = foldersRef.current;
    const roots = before
      .filter((f) => f.parentId === null)
      .sort((a, b) => a.position - b.position || a.id - b.id)
      .map((f) => f.id);
    const merged = mergeOrder(roots, ids);
    if (!merged) return;
    const slot = new Map(merged.map((id, i) => [id, i + 1]));
    setFolders(before.map((f) => (slot.has(f.id) ? { ...f, position: slot.get(f.id) as number } : f)));
    try {
      setFolders(await api.reorderFolders(ids));
      touch();
    } catch (e) {
      setFolders(before);
      showToast(errorText(e));
    }
  };

  const sidebarProps = {
    folders,
    stats,
    home,
    outboxCount: outbox.length,
    anyUnlocked,
    authEnabled,
    onHome: openHome,
    onUnfiled: openUnfiled,
    onFolder: openFolder,
    onReorder: (ids: number[]) => void reorderRoots(ids),
    onNewFolder: () => setFolderDialog({ editing: null, parent: null }),
    onTheme: () => setThemeOpen(true),
    onLockAll: lockEverything,
    onLogout: logout,
  };

  return (
    <NoteToolsContext.Provider value={tools}>
      <div className="fixed inset-0 flex flex-col overflow-hidden bg-bg" onScroll={(e) => { if (e.currentTarget.scrollTop) e.currentTarget.scrollTop = 0; }}>
        <header className="hidden flex-none md:block">
          <div className="flex h-16 items-center gap-6 border-b border-line px-6">
            <div className="flex w-[240px] flex-none items-center gap-1">
              <SidebarToggle collapsed={collapsed} onToggle={toggleSidebar} />
              <button type="button" onClick={openHome} className="min-w-0 flex-1 truncate text-left text-[30px] leading-none font-bold tracking-tight">
                <Brand name={appName} />
              </button>
            </div>
            <div className="max-w-[460px] flex-1">
              <SearchField value={qInput} onChange={setQInput} placeholder="Buscar en todo" />
            </div>
            <div className="ml-auto flex items-center gap-5">
              <span className="hidden text-[13px] text-muted lg:inline">{monthSummary(now)}</span>
              <span role="status" className="flex items-center gap-2 text-[13px] text-muted" title={online ? undefined : 'Sin conexión'}>
                {syncMark}
                {syncText}
              </span>
              <button type="button" className="btn-dark" onClick={newNote}>
                Nueva nota
              </button>
            </div>
          </div>
          <MonthBar now={now} />
        </header>

        <div className="flex min-h-0 flex-1">
          <aside id="sidebar" className={`hidden flex-none overflow-hidden border-r border-line md:block ${collapsed ? 'w-[76px]' : 'w-[264px]'}`}>
            <Sidebar
              {...sidebarProps}
              collapsed={collapsed}
              atHome={view.home}
              unfiled={view.unfiled && !view.home}
              folderId={view.home ? null : view.folderId}
            />
          </aside>

          <main ref={mainRef} className="relative flex min-w-0 flex-1 flex-col">
            <MonthBar now={now} className="md:hidden" />
            {!online && (
              <div role="status" className="flex flex-none items-center gap-2.5 border-b border-line bg-surface px-5 py-2.5 text-[14px] md:px-12">
                <IconCloudOff width={18} height={18} className="flex-none" />
                <span>
                  <b className="font-bold">Sin conexión.</b>{' '}
                  {outbox.length > 0 ? `${outbox.length} ${outbox.length === 1 ? 'nota se envía sola' : 'notas se envían solas'} cuando vuelva la red.` : 'Lo que escribas se guarda acá y se envía solo cuando vuelva la red.'}
                </span>
              </div>
            )}
            <ReminderBanner due={due} onDone={(r) => void clearReminderOf(r.noteId, false)} onLater={(r) => setReminding({ noteId: r.noteId, label: r.preview ?? 'Nota protegida' })} />
            {view.home ? (
              <>
                <header className="flex h-14 flex-none items-center justify-between border-b border-line px-5 pt-[env(safe-area-inset-top)] md:hidden">
                  <span className="text-[26px] leading-none font-bold tracking-tight">
                    <Brand name={appName} />
                  </span>
                  <span role="status" className="flex items-center gap-2 text-[13px] text-muted">
                    {syncMark}
                    {syncShort}
                  </span>
                </header>
                <Home
                  desktop={desktop}
                  navTabs={navTabs}
                  habit={<HabitLine habit={home?.habit ?? null} today={habitToday} live={habitLive} onOpen={() => home && setHabitOpen(true)} />}
                  fade={navigated}
                  now={now}
                  folders={folders}
                  onNew={() => setQuickOpen(true)}
                  onEditNote={actions.edit}
                  onDeleteNote={actions.remove}
                  stats={stats}
                  home={home}
                  anyUnlocked={anyUnlocked}
                  authEnabled={authEnabled}
                  queued={queued}
                  celebration={celebration}
                  onSubmit={submit}
                  onToggleGoal={toggleGoal}
                  onRefresh={() => void refresh()}
                  onPickGoal={(n) => void pickGoal(n)}
                  onUnpickGoal={(p) => void unpickGoal(p)}
                  onAddGoal={addGoal}
                  onReorderGoal={reorderGoal}
                  onUnfiled={openUnfiled}
                  onFolder={openFolder}
                  onReorder={sidebarProps.onReorder}
                  onKey={openKey}
                  onOpenSemana={() => openKey('semana')}
                  onNewFolder={sidebarProps.onNewFolder}
                  onTheme={sidebarProps.onTheme}
                  onLockAll={lockEverything}
                  onLogout={logout}
                />
              </>
            ) : lockedGate && scopeFolder ? (
              <LockedScreen
                key={lockedGate.id}
                gate={lockedGate}
                path={folderPath(scopeFolder, folders).replace(/ › /g, ' / ')}
                fade={navigated}
                onUnlock={unlock}
                onBack={openHome}
              />
            ) : showGoals ? (
              <Objetivos
                data={goals}
                folders={folders}
                activeKey={byId.get(view.folderId ?? -1)?.key?.startsWith('objetivos.') ? (byId.get(view.folderId ?? -1)?.key ?? 'objetivos.diarios') : 'objetivos.diarios'}
                now={now}
                fade={navigated}
                online={online}
                queued={queued}
                onToggle={(n) => void toggleGoalView(n)}
                onPick={(n) => void pickGoal(n)}
                onUnpick={(p) => void unpickGoal(p)}
                onEdit={openEditor}
                onDelete={(n) => void deleteNote(n)}
                onAdd={addGoal}
                onOpen={(id) => {
                  const f = byId.get(id);
                  if (f) openFolder(f);
                }}
                onHome={openHome}
                onSearch={openSearch}
              />
            ) : kind && kindFolder ? (
              (() => {
                const props = {
                  folder: kindFolder,
                  folders,
                  notes,
                  now,
                  fade: navigated,
                  online,
                  semana: home?.semana,
                  loading: status === 'loading',
                  hasMore: next !== null,
                  loadingMore,
                  onMore: () => void loadMore(),
                  onAdd: addGoal,
                  onPatch: (n: NoteDto, patch: NotePatch) => void patchNote(n, patch),
                  onOpenFolder: openFolder,
                  onOpenKey: openKey,
                  onMove: (n: NoteDto, folderId: number | null) => void moveFromView(n, folderId),
                  onEdit: openEditor,
                  onEditEvent: (n: NoteDto, edit: EventEdit) => void editEvent(n, edit),
                  onEditGoogle: (event: GcalEventDto, edit: EventEdit) => void editGoogleEvent(event, edit),
                  onDelete: (n: NoteDto) => void deleteNote(n),
                  onNewSong: openNewSong,
                  onImportAudio: setAudioFiles,
                  onPreview: requestPreview,
                  session: home?.session ?? null,
                  itemId: view.item,
                  onOpenItem: openItem,
                  onToast: showToast,
                  onAddFolder: addDiscipline,
                  onEditFolder: (f: FolderDto) => setFolderDialog({ editing: f, parent: null }),
                  onHome: openHome,
                  onSearch: openSearch,
                  gcal,
                  gcalBusy,
                  onGcalSync: () => void syncGcal().then((report) => showToast(report ? reportText(report) : 'No se pudo sincronizar.')),
                  onGcalOpen: () => setGoogleOpen(true),
                  queued,
                  links: linkMap,
                  onLinkNote: (anchor: string, label: string) => setLinking({ anchor, label }),
                  onUnlinkNote: (anchor: string, note: NoteDto) => void removeLinkOf(anchor, note),
                  onChanged: () => {
                    touch();
                    void refresh();
                  },
                };
                switch (kind) {
                  case 'links':
                    return <LinksView key={kindFolder.id} {...props} />;
                  case 'musica':
                    return <MusicaView {...props} />;
                  case 'frases':
                    return <FrasesView {...props} />;
                  case 'psicologa':
                    return <PsicologaView {...props} />;
                  case 'eventos':
                    return <EventosView {...props} />;
                  case 'redes':
                    return <RedesView {...props} />;
                  case 'proyectos':
                    return <ProyectosView {...props} />;
                  case 'gastos':
                    return <GastosView {...props} />;
                  case 'semana':
                    return <SemanaView {...props} />;
                  default:
                    return <MedicoView {...props} />;
                }
              })()
            ) : (
              <>
                <header className="flex-none border-b border-line pt-[env(safe-area-inset-top)] md:border-0">
                  <div className="flex h-14 items-center gap-2 px-3 md:h-auto md:px-12 md:pt-7 md:pb-3">
                    <button type="button" onClick={openHome} aria-label="Volver al inicio" className="grid h-10 w-10 flex-none place-items-center rounded-full hover:bg-surface md:hidden">
                      <IconBack />
                    </button>
                    <div className="min-w-0 flex-1">
                      {parentName && !view.q && <div className="truncate text-[12px] leading-3 text-faint md:text-[13px]">{parentName}</div>}
                      <h1 className="flex items-center gap-2.5 truncate text-[20px] font-bold tracking-tight md:text-[36px] md:leading-[1.1]">
                        {titleColor && !view.q && <span className="kd" style={{ ['--a' as string]: titleColor }} />}
                        <span className="truncate">{title}</span>
                        {currentFolder?.hasPassword && !view.q && <IconLock width={16} height={16} className="flex-none text-faint" />}
                      </h1>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSearchOpen((v) => !v)}
                      aria-label="Buscar"
                      aria-expanded={searchOpen}
                      className="grid h-10 w-10 flex-none place-items-center rounded-full hover:bg-surface md:hidden"
                    >
                      <IconSearch />
                    </button>
                    {currentFolder && !currentFolder.locked && !view.q && (
                      <button
                        type="button"
                        onClick={() => setFolderDialog({ editing: currentFolder, parent: null })}
                        aria-label="Opciones de la carpeta"
                        className="grid h-10 w-10 flex-none place-items-center rounded-full hover:bg-surface"
                      >
                        <IconMore />
                      </button>
                    )}
                  </div>
                  {searchOpen && (
                    <div className="px-3 pb-2.5 md:hidden">
                      <SearchField value={qInput} onChange={setQInput} autoFocus placeholder="Buscar en todo" />
                    </div>
                  )}
                  {!view.q && !searchOnly(view) && status !== 'locked' && (
                    <div className="scroll-thin flex gap-2 overflow-x-auto px-3 pb-3 md:px-12 md:pb-4">
                      <button
                        type="button"
                        className="pill"
                        aria-pressed={view.filter === 'tasks'}
                        onClick={() => setView((v) => ({ ...v, filter: v.filter === 'tasks' ? null : 'tasks' }))}
                      >
                        Pendientes · {pendingCount}
                      </button>
                      {pillParent && (
                        <>
                          <span aria-hidden="true" className="my-2.5 w-px flex-none bg-line-strong" />
                          <button type="button" className="pill" aria-pressed={currentFolder?.id === pillParent.id && view.filter === null} onClick={() => openFolder(pillParent)}>
                            Todas
                          </button>
                          {pillChildren.map((c) => (
                            <button key={c.id} type="button" className="pill" aria-pressed={currentFolder?.id === c.id && view.filter === null} onClick={() => openFolder(c)}>
                              {c.name}
                            </button>
                          ))}
                        </>
                      )}
                    </div>
                  )}
                </header>

                <div key={`${viewKey(view)}${view.q ? ':q' : ''}`} ref={scrollRef} className={`scroll-thin kb-pad min-h-0 flex-1 overflow-y-auto ${navigated ? 'vfade' : ''}`}>
                  <div className="flex w-full flex-col px-5 pb-4 md:px-12">
                    {searchOnly(view) ? (
                      <p className="mt-16 text-center text-[14px] text-faint">Escribí arriba para buscar en todas tus notas.</p>
                    ) : (
                      <>
                        {next && (
                          <button ref={moreRef} type="button" onClick={loadMore} disabled={loadingMore} className="pill mx-auto mt-4">
                            {loadingMore ? 'Cargando…' : 'Ver anteriores'}
                          </button>
                        )}
                        {status === 'loading' && notes.length === 0 && <p className="mt-16 text-center text-[14px] text-faint">Cargando…</p>}
                        {status === 'error' && (
                          <div className="mt-16 text-center">
                            <p className="text-[14px] text-muted">No se pudo cargar.</p>
                            <button type="button" onClick={() => void loadFirst(view)} className="pill mt-2">
                              Reintentar
                            </button>
                          </div>
                        )}
                        {status === 'offline' && notes.length === 0 && <p className="mt-16 text-center text-[14px] text-muted">Sin conexión y sin datos guardados en este dispositivo.</p>}
                        {empty && status === 'ready' && <p className="mt-16 text-center text-[14px] text-faint">{emptyText}</p>}
                        {groups.map((g) => (
                          <section key={g.key} aria-label={g.label}>
                            <h2 className="dsep">
                              <span>{g.label}</span>
                            </h2>
                            {g.items.map((n) => (
                              <NoteRow
                                key={n.clientId}
                                note={n}
                                label={n.folderId !== null && !view.unfiled && n.folderId !== view.folderId ? (byId.get(n.folderId) ?? null) : null}
                                showUnfiled={n.folderId === null && !scoped}
                                colors={colors}
                                actions={actions}
                                query={view.q}
                                reminder={reminderOf.get(n.id) ?? null}
                                plainDone={n.folderId !== null && checklistFolderIds.has(n.folderId)}
                              />
                            ))}
                          </section>
                        ))}
                      </>
                    )}
                  </div>
                </div>

                {status !== 'locked' && <Composer placeholder={placeholder} onSubmit={submit} />}
              </>
            )}

            <div data-static className="pointer-events-none absolute inset-x-0 bottom-0 z-40 px-4 pb-[max(12px,env(safe-area-inset-bottom))] md:hidden">
              <nav ref={tabbarRef} aria-label="Secciones" className="tabbar pointer-events-auto" data-on={tabIndex >= 0 || undefined} style={{ ['--i' as string]: Math.max(tabIndex, 0) }}>
                {navShown.flatMap((t, i) => {
                  const folder = t === SEARCH_TAB ? null : navFolders.find((f) => tabToken(f) === t);
                  const slot = i as 0 | 1;
                  const alt = navAlts[i];
                  const next = alt ? (t === navTabs[i] ? alt : navTabs[i]) : null;
                  const hint = alt && navActive[i] && next ? `${tabLabel(t)}. Tocá de nuevo para pasar a ${tabLabel(next)}` : undefined;
                  const homeTab = (
                    <button key="home" type="button" className="tab" aria-current={view.home} onClick={openHome}>
                      <IconHome width={24} height={24} />
                      Inicio
                    </button>
                  );
                  const tab = (
                    <button
                      key={t}
                      type="button"
                      className="tab"
                      aria-current={navActive[i]}
                      aria-haspopup="dialog"
                      aria-label={hint}
                      title={hint ? `${hint}. Mantené apretado para cambiarlo` : 'Mantené apretado para cambiarlo'}
                      {...pressProps(slot, () => tapTab(slot))}
                    >
                      {folder ? <FolderIcon folderKey={folder.key} width={24} height={24} /> : <IconSearch width={24} height={24} />}
                      <span className="tab-label">{tabLabel(t)}</span>
                      {alt && (
                        <span className="tab-alt" aria-hidden="true">
                          <i data-on={t === navTabs[i] || undefined} />
                          <i data-on={t !== navTabs[i] || undefined} />
                        </span>
                      )}
                    </button>
                  );
                  return i === 0 ? [tab, homeTab] : [tab];
                })}
              </nav>
            </div>
          </main>
        </div>

        {toast && (
          <div role="status" className="toastin fixed bottom-44 left-1/2 z-50 flex w-max max-w-[90vw] -translate-x-1/2 items-center gap-3 rounded-full bg-btn px-4 py-2 text-[13px] font-medium text-btn-fg shadow-lg md:bottom-28">
            <span>{toast.message}</span>
            {toast.undo && (
              <button
                type="button"
                onClick={() => {
                  const undo = toast.undo;
                  setToast(null);
                  undo?.();
                }}
                className="-my-1 min-h-8 rounded-full px-2 font-bold underline underline-offset-2"
              >
                Deshacer
              </button>
            )}
          </div>
        )}

        {burst && <DayBurst key={celebration} colors={burst} />}

        {sharedLink && (
          <Dialog title="Guardar link" onClose={() => setSharedLink(null)}>
            <p className="m-0 line-clamp-3 text-[14px] leading-snug break-all text-muted">{sharedLink}</p>
            <div className="mt-4 flex flex-col gap-2">
              {folders.some((f) => f.key === 'psicologa.procesos') && (
                <button
                  type="button"
                  className="btn-dark min-h-12"
                  onClick={() => {
                    const target = folders.find((f) => f.key === 'psicologa.procesos');
                    const url = sharedLink;
                    setSharedLink(null);
                    if (target) {
                      enqueue(url, target.id);
                      showToast('Guardado en Procesos.');
                    }
                  }}
                >
                  Guardar en Procesos
                </button>
              )}
              <button
                type="button"
                className="btn-line min-h-12"
                onClick={() => {
                  const target = folders.find((f) => f.key === 'links');
                  const url = sharedLink;
                  setSharedLink(null);
                  enqueue(url, target?.id ?? null);
                  showToast('Guardado en Links.');
                }}
              >
                Guardar en Links
              </button>
            </div>
          </Dialog>
        )}

        {navPick !== null && (
          <Dialog title={`Cambiar «${tabLabel(navTabs[navPick])}»`} onClose={() => setNavPick(null)}>
            <ul className="-mx-2 flex flex-col">
              {[SEARCH_TAB, ...navFolders.map(tabToken)].map((t) => {
                const folder = t === SEARCH_TAB ? null : navFolders.find((f) => tabToken(f) === t);
                const current = navTabs[navPick] === t;
                const other = navTabs[navPick === 0 ? 1 : 0] === t;
                return (
                  <li key={t}>
                    <button type="button" onClick={() => pickTab(navPick, t)} aria-current={current} className="flex min-h-11 w-full items-center gap-3 rounded-lg px-2 text-left text-[15px] hover:bg-surface">
                      <span className="grid h-8 w-8 flex-none place-items-center text-muted">{folder ? <FolderIcon folderKey={folder.key} width={20} height={20} /> : <IconSearch width={20} height={20} />}</span>
                      <span className="min-w-0 flex-1 truncate">{tabLabel(t)}</span>
                      {other && <span className="text-[12px] text-faint">en la barra</span>}
                      {current && <IconCheck width={18} height={18} />}
                    </button>
                  </li>
                );
              })}
            </ul>
            <button type="button" onClick={resetTabs} className="mt-3 min-h-10 w-full rounded-lg text-[14px] text-muted hover:bg-surface">
              Restablecer barra
            </button>
          </Dialog>
        )}

        {themeOpen && <ThemePicker onClose={() => setThemeOpen(false)} />}
        {home?.onboarded === false && <Onboarding folders={folders} busy={onboardingBusy} onFinish={(keep) => void finishOnboarding({ keep })} onSkip={() => void finishOnboarding({ skip: true })} />}
        {habitOpen && home && (
          <HabitDialog
            habit={home.habit ?? null}
            today={habitToday}
            live={habitLive}
            busy={habitBusy}
            onClose={() => setHabitOpen(false)}
            onSave={(change: HabitChange) => void changeHabit(api.saveHabit(change), true)}
            onMark={(day, marked) => void changeHabit(api.markHabit(day, marked), false)}
            onRemove={() => void changeHabit(api.saveHabit({ start: null }), true)}
          />
        )}
        {googleOpen && <GoogleDialog gcal={gcal} busy={gcalBusy} now={now} onSave={saveGcal} onSync={syncGcal} onTest={testGcal} onClose={() => setGoogleOpen(false)} />}
        {quickOpen && (
          <QuickNote
            sections={quickList}
            start={quickStart(quickList, view.home ? null : view.folderId)}
            onClose={() => setQuickOpen(false)}
            onSubmit={(body, section) => {
              enqueue(body, section.id);
              showToast(`Guardada en ${section.name}.`);
            }}
          />
        )}
        {audioFiles && <AudioImportDialog appName={appName} files={audioFiles} folderId={folders.find((f) => f.key === 'musica')?.id ?? null} online={online} onClose={() => setAudioFiles(null)} onDone={audioDone} />}
        {folderDialog && (
          <FolderDialog
            folders={folders}
            editing={folderDialog.editing}
            defaultParent={folderDialog.parent}
            onClose={() => setFolderDialog(null)}
            onCreate={folderApi.create}
            onUpdate={folderApi.update}
            onDelete={folderApi.remove}
          />
        )}
        {linking && <LinkPicker target={linking.label} exclude={linkedIds(linkMap, linking.anchor)} folders={folders} now={now} onPick={(note) => void addLinkTo(linking, note)} onClose={() => setLinking(null)} />}
        {reminding && (
          <ReminderDialog
            key={reminding.noteId}
            target={reminding}
            current={reminderOf.get(reminding.noteId) ?? null}
            now={clock}
            busy={remindBusy}
            online={online}
            onSave={(at) => void saveReminderAt(reminding, at)}
            onClear={() => void clearReminderOf(reminding.noteId, true)}
            onClose={() => setReminding(null)}
          />
        )}
        {moveTarget && <MoveDialog note={moveTarget} folders={folders} onClose={() => setMoveTarget(null)} onPick={pickFolder} />}
        {editor && (
          <NoteEditor
            key={editor.note?.id ?? 'new'}
            target={editor}
            online={online}
            linkColor={colors.links}
            onClose={() => setEditor(null)}
            onSaved={savedFromEditor}
            onChanged={swapNote}
          />
        )}
      </div>
    </NoteToolsContext.Provider>
  );
}

function SidebarToggle({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const label = collapsed ? 'Expandir barra lateral' : 'Contraer barra lateral';
  const { bind, node } = useTooltip(label);
  return (
    <>
      <button type="button" aria-label={label} aria-expanded={!collapsed} aria-controls="sidebar" onClick={onToggle} className="-ml-2 grid h-10 w-10 flex-none place-items-center rounded-full text-muted hover:bg-surface hover:text-fg" {...bind}>
        <IconSidebar />
      </button>
      {node}
    </>
  );
}

function SearchField({ value, onChange, autoFocus, placeholder }: { value: string; onChange: (v: string) => void; autoFocus?: boolean; placeholder: string }) {
  return (
    <label className="relative block">
      <span className="sr-only">Buscar notas</span>
      <IconSearch width={18} height={18} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-faint" />
      <input
        type="search"
        value={value}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="pillinput h-11 pr-4 pl-11 text-[15px] placeholder:text-faint"
      />
    </label>
  );
}
