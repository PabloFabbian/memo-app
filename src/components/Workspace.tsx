'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { lockedIds, subtreeIds } from '@/lib/access';
import * as api from '@/lib/client/api';
import { ApiError, NetworkError } from '@/lib/client/api';
import { clearSnapshots, newClientId, readOutbox, readSnapshot, saveSnapshot, writeOutbox, type OutboxItem } from '@/lib/client/storage';
import { SEED_FOLDERS, UNFILED_COLOR } from '@/lib/seed';
import { dayKey, dayLabel, formatTime } from '@/lib/time';
import type { FolderDto, HomeDto, NoteDto, StatsDto } from '@/lib/types';
import { Composer } from './Composer';
import { FolderDialog } from './FolderDialog';
import { Home } from './Home';
import { ImportDialog } from './ImportDialog';
import { MoveDialog } from './MoveDialog';
import { NoteRow, type RowActions, type RowColors, type RowNote } from './NoteRow';
import { Sidebar } from './Sidebar';
import { ThemePicker } from './ThemePicker';
import { UnlockDialog } from './UnlockDialog';
import { IconBack, IconCalendar, IconHome, IconInbox, IconLock, IconMore, IconSearch } from './icons';

export interface View {
  home: boolean;
  folderId: number | null;
  unfiled: boolean;
  filter: 'tasks' | null;
  q: string;
}

type Status = 'loading' | 'ready' | 'offline' | 'locked' | 'error';
const EMPTY_VIEW: View = { home: false, folderId: null, unfiled: false, filter: null, q: '' };
const HOME_VIEW: View = { ...EMPTY_VIEW, home: true };

const viewKey = (v: View) => (v.home ? 'home' : `${v.unfiled ? 'none' : (v.folderId ?? 'all')}:${v.filter ?? ''}`);
const scopeOf = (v: View): number | 'none' | null => (v.unfiled ? 'none' : v.folderId);
const seedColor = (key: string) => SEED_FOLDERS.find((f) => f.key === key)?.color ?? UNFILED_COLOR;

function useDesktop(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia('(min-width: 768px)');
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => window.matchMedia('(min-width: 768px)').matches,
    () => true,
  );
}

function mergeFirstPage(prev: NoteDto[], page: NoteDto[]): NoteDto[] {
  const fresh = new Map(page.map((n) => [n.id, n]));
  const kept = prev.filter((n) => !fresh.has(n.id));
  return [...page, ...kept].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : b.id - a.id));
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
    lists: h.lists.map((l) =>
      l.items.some((n) => n.id === note.id)
        ? { ...l, done: l.done + (note.done ? -1 : 1), items: l.items.map((n) => (n.id === note.id ? { ...n, done: !note.done } : n)) }
        : l,
    ),
  });
}

export function Workspace({ appName, initialView, authEnabled }: { appName: string; initialView: View; authEnabled: boolean }) {
  const [view, setView] = useState<View>(initialView);
  const [qInput, setQInput] = useState(initialView.q);
  const [folders, setFolders] = useState<FolderDto[]>([]);
  const [notes, setNotes] = useState<NoteDto[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [stats, setStats] = useState<StatsDto | null>(null);
  const [scopeStats, setScopeStats] = useState<StatsDto | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [outbox, setOutbox] = useState<OutboxItem[]>([]);
  const [home, setHome] = useState<HomeDto | null>(null);
  const [synced, setSynced] = useState<Date | null>(null);
  const [searchOpen, setSearchOpen] = useState(initialView.q !== '');
  const desktop = useDesktop();
  const [toast, setToast] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [online, setOnline] = useState(true);

  const [themeOpen, setThemeOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [folderDialog, setFolderDialog] = useState<{ editing: FolderDto | null; parent: number | null } | null>(null);
  const [unlockTarget, setUnlockTarget] = useState<FolderDto | null>(null);
  const [moveTarget, setMoveTarget] = useState<NoteDto | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const loadMoreRef = useRef<() => Promise<void>>(async () => {});
  const stickBottom = useRef(true);
  const anchor = useRef<number | null>(null);
  const reqId = useRef(0);
  const flushing = useRef(false);
  const unlockThen = useRef<number | null>(null);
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

  const queued = useMemo(() => {
    const map: Record<number, string[]> = {};
    for (const item of outbox) if (item.folderId !== null) (map[item.folderId] ??= []).push(item.body);
    return map;
  }, [outbox]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3800);
  }, []);

  const refreshStats = useCallback(async () => {
    const v = viewRef.current;
    const scope = scopeOf(v);
    const [all, part, h] = await Promise.all([
      api.fetchStats().catch(() => null),
      scope === null ? Promise.resolve(null) : api.fetchStats(scope).catch(() => null),
      api.fetchHome().catch(() => null),
    ]);
    if (viewRef.current !== v) return;
    if (all) setStats(all);
    if (h) setHome(h);
    setScopeStats(scope === null ? null : part);
  }, []);

  const refreshFolders = useCallback(() => api.fetchFolders().then(setFolders).catch(() => {}), []);

  const loadFirst = useCallback(
    async (v: View, mode: 'initial' | 'silent' = 'initial') => {
      const id = ++reqId.current;
      const scope = scopeOf(v);
      try {
        const [page, fl, all, part, h] = await Promise.all([
          v.home ? Promise.resolve(null) : api.fetchNotes({ ...v, limit: 40 }),
          api.fetchFolders(),
          api.fetchStats().catch(() => null),
          scope === null ? Promise.resolve(null) : api.fetchStats(scope).catch(() => null),
          api.fetchHome().catch(() => null),
        ]);
        if (id !== reqId.current) return;
        setFolders(fl);
        if (all) setStats(all);
        if (h) setHome(h);
        setScopeStats(scope === null ? null : part);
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
        setOnline(true);
        setSynced(new Date());
        if (!v.q && mode === 'initial') {
          saveSnapshot(viewKey(v), {
            folders: fl,
            notes: page?.notes ?? [],
            next: page?.next ?? null,
            stats: all ?? undefined,
            scope: part ?? undefined,
            home: h ?? undefined,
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
    [refreshFolders],
  );

  useEffect(() => {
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
    setOutbox(readOutbox());
  }, [initialView]);

  useEffect(() => {
    void loadFirst(view);
    const params = new URLSearchParams();
    if (view.unfiled) params.set('f', 'none');
    else if (view.folderId !== null) params.set('f', String(view.folderId));
    if (view.filter) params.set('t', view.filter);
    if (view.q) params.set('q', view.q);
    if (!view.home && params.size === 0) params.set('v', 'todo');
    const qs = params.toString();
    window.history.replaceState(null, '', qs ? `/?${qs}` : '/');
  }, [view, loadFirst]);

  useEffect(() => {
    const t = setTimeout(() => setView((v) => (v.q === qInput.trim() ? v : { ...v, q: qInput.trim(), home: qInput.trim() ? false : v.home })), 280);
    return () => clearTimeout(t);
  }, [qInput]);

  const insertCreated = useCallback(
    (note: NoteDto) => {
      const v = viewRef.current;
      setHome((h) => (h ? addToLists(h, note) : h));
      void refreshStats();
      if (v.home || v.q) return;
      if (v.filter === 'tasks' && !(note.isTask && !note.done)) return;
      if (v.unfiled && note.folderId !== null) return;
      if (v.folderId !== null && !subtreeIds(foldersRef.current, v.folderId).includes(note.folderId ?? -1)) return;
      stickBottom.current = true;
      setNotes((prev) => (prev.some((n) => n.id === note.id) ? prev : [note, ...prev]));
    },
    [refreshStats],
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
      if (sent) void refreshFolders();
    } finally {
      flushing.current = false;
    }
  }, [insertCreated, showToast, refreshFolders]);

  useEffect(() => {
    void flush();
    const retry = setInterval(() => {
      if (readOutbox().length > 0) void flush();
    }, 15000);
    const poll = setInterval(() => {
      if (document.visibilityState === 'visible' && readOutbox().length === 0) void loadFirst(viewRef.current, 'silent');
    }, 45000);
    const wake = () => {
      if (document.visibilityState !== 'visible') return;
      void flush();
      void loadFirst(viewRef.current, 'silent');
    };
    const goOnline = () => {
      void flush();
      void loadFirst(viewRef.current, 'silent');
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', goOnline);
    return () => {
      clearInterval(retry);
      clearInterval(poll);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', goOnline);
    };
  }, [flush, loadFirst]);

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

  const select = (patch: Partial<View>) => {
    setView((v) => ({ ...EMPTY_VIEW, q: v.q, ...patch }));
  };

  const openFolder = (f: FolderDto) => {
    if (f.locked) {
      unlockThen.current = f.id;
      setUnlockTarget(lockGateFor(f));
      return;
    }
    setQInput('');
    setView({ ...EMPTY_VIEW, folderId: f.id });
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

  const replaceNote = (note: NoteDto) => setNotes((prev) => prev.map((n) => (n.id === note.id ? note : n)));

  const mutate = async (fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      showToast(e instanceof NetworkError ? 'Sin conexión. Probá de nuevo cuando vuelva.' : e instanceof ApiError && e.code === 'locked' ? 'La carpeta está bloqueada.' : 'No se pudo completar la acción.');
    }
  };

  const toggleGoal = (note: NoteDto) =>
    mutate(async () => {
      const before = home;
      setHome((h) => (h ? flipInLists(h, note) : h));
      try {
        await api.patchNote(note.id, { done: !note.done });
        void refreshStats();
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
          replaceNote(await api.patchNote(n.id, { done: !n.done }));
          void refreshStats();
        } catch (e) {
          replaceNote(n);
          throw e;
        }
      }),
    toggleTask: (n) =>
      mutate(async () => {
        replaceNote(await api.patchNote(n.id, { isTask: !n.isTask }));
        void refreshStats();
      }),
    move: (n) => setMoveTarget(n),
    edit: async (n, body) => {
      let ok = false;
      await mutate(async () => {
        replaceNote(await api.patchNote(n.id, { body }));
        ok = true;
      });
      return ok;
    },
    remove: (n) =>
      mutate(async () => {
        await api.removeNote(n.id);
        setNotes((prev) => prev.filter((x) => x.id !== n.id));
        void refreshFolders();
        void refreshStats();
      }),
    openFolder: (id) => {
      const f = byId.get(id);
      if (f) openFolder(f);
    },
  };

  const pickFolder = (folderId: number | null) => {
    const note = moveTarget;
    setMoveTarget(null);
    if (!note) return;
    void mutate(async () => {
      const updated = await api.patchNote(note.id, { folderId });
      const v = viewRef.current;
      const leaves = (v.unfiled && folderId !== null) || (v.folderId !== null && !subtreeIds(foldersRef.current, v.folderId).includes(folderId ?? -1));
      if (leaves) setNotes((prev) => prev.filter((n) => n.id !== note.id));
      else replaceNote(updated);
      void refreshFolders();
      void refreshStats();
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

  const folderApi = {
    create: async (v: { name: string; parentId: number | null; color: string | null; password: string | null }) => {
      try {
        setFolders(await api.createFolder(v));
        setFolderDialog(null);
        return null;
      } catch (e) {
        return errorText(e);
      }
    },
    update: async (id: number, v: { name: string; parentId: number | null; color: string | null }) => {
      try {
        setFolders(await api.updateFolder(id, v));
        setFolderDialog(null);
        return null;
      } catch (e) {
        return errorText(e);
      }
    },
    remove: async (id: number) => {
      try {
        setFolders(await api.deleteFolder(id));
        setFolderDialog(null);
        const gone = viewRef.current.folderId !== null && subtreeIds(foldersRef.current, id).includes(viewRef.current.folderId);
        if (gone) setView(HOME_VIEW);
        else void loadFirst(viewRef.current, 'silent');
        return null;
      } catch (e) {
        return errorText(e);
      }
    },
  };

  const unlock = async (password: string): Promise<boolean> => {
    const target = unlockTarget;
    if (!target) return false;
    try {
      await api.unlockFolder(target.id, password);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return false;
      showToast(errorText(e));
      return false;
    }
    setUnlockTarget(null);
    setQInput('');
    setView({ ...EMPTY_VIEW, folderId: unlockThen.current ?? target.id });
    unlockThen.current = null;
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
    setNotes([]);
    setQInput('');
    setView(HOME_VIEW);
  };

  const logout = async () => {
    clearSnapshots();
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

  const openAll = () => {
    setQInput('');
    select({ q: '' });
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

  const focusComposer = () => document.querySelector<HTMLElement>('[aria-label="Nueva nota"]')?.focus();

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
      createdAt: i.createdAt,
      updatedAt: i.createdAt,
      pending: true,
    }));

  const now = new Date();
  const groups: { key: string; label: string; items: RowNote[] }[] = [];
  for (const n of [...ordered, ...pending]) {
    const d = new Date(n.createdAt);
    const key = dayKey(d);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(n);
    else groups.push({ key, label: dayLabel(d, now), items: [n] });
  }

  const title = view.q ? 'Resultados' : view.unfiled ? 'Bandeja' : currentFolder ? currentFolder.name : 'Todo';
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
        ? 'La Bandeja está al día.'
        : currentFolder
          ? 'Esta carpeta está vacía.'
          : 'Todavía no hay notas. Escribí abajo o mandalas por Telegram.';
  const placeholder = currentFolder ? `Escribir en ${currentFolder.name}…` : 'Escribí una nota…';

  const stamp = synced ? formatTime(synced) : null;
  const syncText = outbox.length > 0 ? `${outbox.length} sin enviar` : !online ? 'Sin conexión' : stamp ? `Sincronizado · ${stamp}` : 'Sincronizado';
  const syncShort = outbox.length > 0 ? `${outbox.length} sin enviar` : !online ? 'Sin conexión' : stamp ? `Sync ${stamp}` : 'Sync';
  const syncing = outbox.length > 0 || !online;
  const syncMark = <span aria-hidden="true" className={`h-1.5 w-1.5 flex-none rounded-full ${syncing ? 'border border-fg' : 'bg-fg'}`} />;

  const eventsFolder = folders.find((f) => f.key === 'eventos');

  const sidebarProps = {
    folders,
    stats,
    home,
    outboxCount: outbox.length,
    anyUnlocked,
    authEnabled,
    onHome: openHome,
    onAll: openAll,
    onUnfiled: openUnfiled,
    onFolder: openFolder,
    onNewFolder: () => setFolderDialog({ editing: null, parent: null }),
    onTheme: () => setThemeOpen(true),
    onImport: () => setImportOpen(true),
    onLockAll: lockEverything,
    onLogout: logout,
  };

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-bg">
      <header className="hidden h-16 flex-none items-center gap-6 border-b border-line px-6 md:flex">
        <button type="button" onClick={openHome} className="w-[240px] flex-none truncate text-left text-[20px] leading-none font-bold tracking-tight">
          {appName}
        </button>
        <div className="max-w-[460px] flex-1">
          <SearchField value={qInput} onChange={setQInput} placeholder="Buscar en todo" />
        </div>
        <div className="ml-auto flex items-center gap-5">
          <span role="status" className="flex items-center gap-2 text-[13px] text-muted" title={online ? undefined : 'Sin conexión'}>
            {syncMark}
            {syncText}
          </span>
          <button type="button" className="btn-dark" onClick={focusComposer}>
            Nueva nota
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-[264px] flex-none border-r border-line md:block">
          <Sidebar {...sidebarProps} atHome={view.home} atAll={!view.home && !scoped && view.filter === null} unfiled={view.unfiled && !view.home} folderId={view.home ? null : view.folderId} />
        </aside>

        <main className="flex min-w-0 flex-1 flex-col">
          {view.home ? (
            <>
              <header className="flex h-14 flex-none items-center justify-between border-b border-line px-5 pt-[env(safe-area-inset-top)] md:hidden">
                <span className="text-[18px] font-bold tracking-tight">{appName}</span>
                <span role="status" className="flex items-center gap-2 text-[13px] text-muted">
                  {syncMark}
                  {syncShort}
                </span>
              </header>
              <Home
                desktop={desktop}
                now={now}
                folders={folders}
                stats={stats}
                home={home}
                anyUnlocked={anyUnlocked}
                authEnabled={authEnabled}
                queued={queued}
                onSubmit={submit}
                onToggleGoal={toggleGoal}
                onAddGoal={addGoal}
                onUnfiled={openUnfiled}
                onFolder={openFolder}
                onKey={openKey}
                onAll={openAll}
                onNewFolder={sidebarProps.onNewFolder}
                onTheme={sidebarProps.onTheme}
                onImport={sidebarProps.onImport}
                onLockAll={lockEverything}
                onLogout={logout}
              />
            </>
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
                {!view.q && status !== 'locked' && (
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

              <div ref={scrollRef} className="scroll-thin min-h-0 flex-1 overflow-y-auto">
                <div className="flex w-full flex-col px-5 pb-4 md:px-12">
                  {status === 'locked' ? (
                    <div className="mt-16 flex flex-col items-center gap-3 text-center">
                      <IconLock width={28} height={28} className="text-faint" />
                      <p className="text-[15px] font-medium">Carpeta protegida</p>
                      <button
                        type="button"
                        onClick={() => {
                          const f = view.folderId !== null ? byId.get(view.folderId) : undefined;
                          if (f) {
                            unlockThen.current = f.id;
                            setUnlockTarget(lockGateFor(f));
                          }
                        }}
                        className="h-11 rounded-[var(--rc)] bg-btn px-5 text-[14px] font-medium text-btn-fg"
                      >
                        Ingresar contraseña
                      </button>
                    </div>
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
                              key={n.pending ? n.clientId : n.id}
                              note={n}
                              label={n.folderId !== null && !view.unfiled && n.folderId !== view.folderId ? (byId.get(n.folderId) ?? null) : null}
                              showUnfiled={n.folderId === null && !scoped}
                              colors={colors}
                              actions={actions}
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

          <nav aria-label="Secciones" className="flex flex-none border-t border-line bg-bg pb-[env(safe-area-inset-bottom)] md:hidden">
            <button type="button" className="tab" aria-current={view.home} onClick={openHome}>
              <IconHome width={24} height={24} />
              Inicio
            </button>
            <button type="button" className="tab" aria-current={view.unfiled} onClick={openUnfiled}>
              <IconInbox width={24} height={24} />
              Bandeja
            </button>
            <button type="button" className="tab" aria-current={Boolean(eventsFolder && view.folderId === eventsFolder.id)} onClick={() => openKey('eventos')}>
              <IconCalendar width={24} height={24} />
              Eventos
            </button>
            <button type="button" className="tab" aria-current={!view.home && !scoped && searchOpen} onClick={openSearch}>
              <IconSearch width={24} height={24} />
              Buscar
            </button>
          </nav>
        </main>
      </div>

      {toast && (
        <div role="status" className="fixed bottom-36 left-1/2 z-50 max-w-[90vw] -translate-x-1/2 rounded-full bg-btn px-4 py-2 text-[13px] font-medium text-btn-fg shadow-lg md:bottom-28">
          {toast}
        </div>
      )}

      {themeOpen && <ThemePicker onClose={() => setThemeOpen(false)} />}
      {importOpen && <ImportDialog onClose={() => setImportOpen(false)} onDone={() => void loadFirst(viewRef.current)} />}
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
      {unlockTarget && <UnlockDialog folder={unlockTarget} onClose={() => setUnlockTarget(null)} onSubmit={unlock} />}
      {moveTarget && <MoveDialog note={moveTarget} folders={folders} onClose={() => setMoveTarget(null)} onPick={pickFolder} />}
    </div>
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
