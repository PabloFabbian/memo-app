'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { lockedIds, subtreeIds } from '@/lib/access';
import * as api from '@/lib/client/api';
import { ApiError, NetworkError } from '@/lib/client/api';
import { clearSnapshots, newClientId, readOutbox, readSnapshot, saveSnapshot, writeOutbox, type OutboxItem } from '@/lib/client/storage';
import { dayKey, dayLabel } from '@/lib/time';
import type { FolderDto, NoteDto, NoteFilter } from '@/lib/types';
import { Composer } from './Composer';
import { FolderDialog } from './FolderDialog';
import { ImportDialog } from './ImportDialog';
import { MoveDialog } from './MoveDialog';
import { NoteRow, type RowActions, type RowNote } from './NoteRow';
import { Sidebar } from './Sidebar';
import { ThemePicker } from './ThemePicker';
import { UnlockDialog } from './UnlockDialog';
import { IconCloudOff, IconClock, IconLock, IconMenu, IconMore, IconSearch } from './icons';

export interface View {
  folderId: number | null;
  filter: NoteFilter | null;
  q: string;
}

type Status = 'loading' | 'ready' | 'offline' | 'locked' | 'error';

const viewKey = (v: View) => `${v.folderId ?? 'all'}:${v.filter ?? ''}`;

function mergeFirstPage(prev: NoteDto[], page: NoteDto[]): NoteDto[] {
  const fresh = new Map(page.map((n) => [n.id, n]));
  const kept = prev.filter((n) => !fresh.has(n.id));
  return [...page, ...kept].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : b.id - a.id));
}

export function Workspace({ appName, initialView, authEnabled }: { appName: string; initialView: View; authEnabled: boolean }) {
  const [view, setView] = useState<View>(initialView);
  const [qInput, setQInput] = useState(initialView.q);
  const [folders, setFolders] = useState<FolderDto[]>([]);
  const [notes, setNotes] = useState<NoteDto[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [outbox, setOutbox] = useState<OutboxItem[]>([]);
  const [drawer, setDrawer] = useState(false);
  const [searchOpen, setSearchOpen] = useState(initialView.q !== '');
  const [toast, setToast] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [online, setOnline] = useState(true);

  const [themeOpen, setThemeOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [folderDialog, setFolderDialog] = useState<{ editing: FolderDto | null; parent: number | null } | null>(null);
  const [unlockTarget, setUnlockTarget] = useState<FolderDto | null>(null);
  const [moveTarget, setMoveTarget] = useState<NoteDto | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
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

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3800);
  }, []);

  const loadFirst = useCallback(async (v: View, mode: 'initial' | 'silent' = 'initial') => {
    const id = ++reqId.current;
    try {
      const [page, fl] = await Promise.all([api.fetchNotes({ ...v, limit: 40 }), api.fetchFolders()]);
      if (id !== reqId.current) return;
      setFolders(fl);
      setNext((prev) => (mode === 'silent' ? prev : page.next));
      if (mode === 'silent' && v.filter === 'events') {
        setNotes(page.notes);
        setNext(page.next);
      } else if (mode === 'silent') setNotes((prev) => mergeFirstPage(prev, page.notes));
      else {
        stickBottom.current = v.filter !== 'events';
        setNotes(page.notes);
      }
      setStatus('ready');
      setOnline(true);
      if (!v.q && mode === 'initial') saveSnapshot(viewKey(v), { folders: fl, notes: page.notes, next: page.next });
    } catch (e) {
      if (id !== reqId.current) return;
      if (e instanceof ApiError && e.code === 'locked') {
        setNotes([]);
        setNext(null);
        setStatus('locked');
        api.fetchFolders().then(setFolders).catch(() => {});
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
            stickBottom.current = v.filter !== 'events';
          } else setNotes([]);
          setStatus('offline');
        }
        return;
      }
      if (mode === 'initial') setStatus('error');
    }
  }, []);

  useEffect(() => {
    const snap = initialView.q ? null : readSnapshot(viewKey(initialView));
    if (snap) {
      setFolders(snap.folders);
      setNotes(snap.notes);
      setNext(snap.next);
      setStatus('ready');
    }
    setOutbox(readOutbox());
  }, [initialView]);

  useEffect(() => {
    void loadFirst(view);
    const params = new URLSearchParams();
    if (view.folderId !== null) params.set('f', String(view.folderId));
    if (view.filter) params.set('t', view.filter);
    if (view.q) params.set('q', view.q);
    const qs = params.toString();
    window.history.replaceState(null, '', qs ? `/?${qs}` : '/');
  }, [view, loadFirst]);

  useEffect(() => {
    const t = setTimeout(() => setView((v) => (v.q === qInput.trim() ? v : { ...v, q: qInput.trim() })), 280);
    return () => clearTimeout(t);
  }, [qInput]);

  const insertCreated = useCallback(
    (note: NoteDto) => {
      const v = viewRef.current;
      if (v.q) return;
      if (v.filter === 'events') {
        void loadFirst(v, 'silent');
        return;
      }
      if (v.filter === 'tasks' && !(note.isTask && !note.done)) return;
      if (v.folderId !== null && !subtreeIds(foldersRef.current, v.folderId).includes(note.folderId ?? -1)) return;
      stickBottom.current = true;
      setNotes((prev) => (prev.some((n) => n.id === note.id) ? prev : [note, ...prev]));
    },
    [loadFirst],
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
      if (sent) api.fetchFolders().then(setFolders).catch(() => {});
    } finally {
      flushing.current = false;
    }
  }, [insertCreated, showToast]);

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
  }, [notes, outbox, status]);

  const select = (patch: Partial<View>) => {
    setDrawer(false);
    setView((v) => ({ folderId: null, filter: null, q: v.q, ...patch }));
  };

  const openFolder = (f: FolderDto) => {
    setDrawer(false);
    if (f.locked) {
      unlockThen.current = f.id;
      setUnlockTarget(lockGateFor(f));
      return;
    }
    setQInput('');
    setView({ folderId: f.id, filter: null, q: '' });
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

  const submit = (body: string) => {
    const item: OutboxItem = { clientId: newClientId(), body, folderId: view.folderId, createdAt: new Date().toISOString() };
    const list = [...readOutbox(), item];
    writeOutbox(list);
    setOutbox(list);
    stickBottom.current = true;
    if (view.q) showToast('Nota guardada.');
    void flush();
  };

  const loadMore = async () => {
    if (!next || loadingMore) return;
    setLoadingMore(true);
    const el = scrollRef.current;
    try {
      const page = await api.fetchNotes({ ...view, cursor: next, limit: 40 });
      if (el && view.filter !== 'events') anchor.current = el.scrollHeight - el.scrollTop;
      setNotes((prev) => [...prev, ...page.notes.filter((n) => !prev.some((p) => p.id === n.id))]);
      setNext(page.next);
    } catch {
      showToast('No se pudo cargar más.');
    } finally {
      setLoadingMore(false);
    }
  };

  const replaceNote = (note: NoteDto) => setNotes((prev) => prev.map((n) => (n.id === note.id ? note : n)));
  const refreshFolders = () => api.fetchFolders().then(setFolders).catch(() => {});

  const mutate = async (fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      showToast(e instanceof NetworkError ? 'Sin conexión. Probá de nuevo cuando vuelva.' : e instanceof ApiError && e.code === 'locked' ? 'La carpeta está bloqueada.' : 'No se pudo completar la acción.');
    }
  };

  const actions: RowActions = {
    toggleDone: (n) =>
      mutate(async () => {
        replaceNote({ ...n, done: !n.done });
        try {
          replaceNote(await api.patchNote(n.id, { done: !n.done }));
        } catch (e) {
          replaceNote(n);
          throw e;
        }
      }),
    toggleTask: (n) =>
      mutate(async () => {
        replaceNote(await api.patchNote(n.id, { isTask: !n.isTask }));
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
      const leaves = v.folderId !== null && !subtreeIds(foldersRef.current, v.folderId).includes(folderId ?? -1);
      if (leaves) setNotes((prev) => prev.filter((n) => n.id !== note.id));
      else replaceNote(updated);
      void refreshFolders();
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
        if (gone) setView({ folderId: null, filter: null, q: '' });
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
    setView({ folderId: unlockThen.current ?? target.id, filter: null, q: '' });
    unlockThen.current = null;
    return true;
  };

  const lockEverything = async () => {
    setDrawer(false);
    try {
      await api.lockAll();
    } catch (e) {
      showToast(errorText(e));
      return;
    }
    clearSnapshots();
    setNotes([]);
    setQInput('');
    setView({ folderId: null, filter: null, q: '' });
  };

  const logout = async () => {
    clearSnapshots();
    try {
      await api.logout();
    } finally {
      window.location.href = '/login';
    }
  };

  const ordered = view.filter === 'events' ? notes : [...notes].reverse();
  const pending: RowNote[] = outbox
    .filter((i) => !view.q && !view.filter && (view.folderId === null || i.folderId === view.folderId))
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
  if (view.filter === 'events') groups.push({ key: 'events', label: '', items: ordered });
  else
    for (const n of [...ordered, ...pending]) {
      const d = new Date(n.createdAt);
      const key = dayKey(d);
      const last = groups[groups.length - 1];
      if (last && last.key === key) last.items.push(n);
      else groups.push({ key, label: dayLabel(d, now), items: [n] });
    }

  const title = view.q
    ? 'Resultados'
    : view.filter === 'tasks'
      ? 'Tareas'
      : view.filter === 'events'
        ? 'Agenda'
        : currentFolder
          ? currentFolder.name
          : 'Todo';
  const parentName = currentFolder?.parentId != null ? (byId.get(currentFolder.parentId)?.name ?? null) : null;
  const empty = groups.length === 0 && status !== 'loading';
  const emptyText = view.q
    ? 'Sin resultados.'
    : view.filter === 'tasks'
      ? 'No hay tareas pendientes.'
      : view.filter === 'events'
        ? 'No hay eventos próximos.'
        : currentFolder
          ? 'Esta carpeta está vacía.'
          : 'Todavía no hay notas. Escribí abajo o mandalas por Telegram.';

  return (
    <div className="flex h-dvh overflow-hidden bg-bg">
      <aside
        className={`fixed inset-y-0 left-0 z-30 w-[288px] max-w-[86vw] border-r border-line bg-bg transition-transform duration-200 md:static md:z-auto md:w-[272px] md:max-w-none md:shrink-0 md:translate-x-0 ${
          drawer ? 'translate-x-0' : 'max-md:invisible max-md:-translate-x-full'
        }`}
      >
        <Sidebar
          appName={appName}
          folders={folders}
          folderId={view.folderId}
          filter={view.filter}
          anyUnlocked={anyUnlocked}
          authEnabled={authEnabled}
          onAll={() => {
            setQInput('');
            select({ q: '' });
          }}
          onFilter={(f) => {
            setQInput('');
            select({ filter: f, q: '' });
          }}
          onFolder={openFolder}
          onNewFolder={() => {
            setDrawer(false);
            setFolderDialog({ editing: null, parent: null });
          }}
          onTheme={() => {
            setDrawer(false);
            setThemeOpen(true);
          }}
          onImport={() => {
            setDrawer(false);
            setImportOpen(true);
          }}
          onLockAll={lockEverything}
          onLogout={logout}
        />
      </aside>
      {drawer && <div className="fixed inset-0 z-20 bg-black/40 md:hidden" onClick={() => setDrawer(false)} aria-hidden="true" />}

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="border-b border-line bg-bg pt-[env(safe-area-inset-top)]">
          <div className="flex h-[52px] items-center gap-1 px-2 md:px-5">
            <button type="button" onClick={() => setDrawer(true)} aria-label="Abrir menú" className="grid h-10 w-10 place-items-center rounded-full hover:bg-surface md:hidden">
              <IconMenu />
            </button>
            <div className="min-w-0 flex-1 px-1">
              {parentName && !view.q && <div className="truncate text-[12px] leading-3 text-faint">{parentName}</div>}
              <h1 className="flex items-center gap-1.5 truncate text-[17px] font-semibold tracking-tight">
                {currentFolder && !view.q && (
                  <span className="dot h-2.5 w-2.5 shrink-0 rounded-full" style={{ ['--a' as string]: currentFolder.color }} />
                )}
                <span className="truncate">{title}</span>
                {currentFolder?.hasPassword && !view.q && <IconLock width={14} height={14} className="shrink-0 text-faint" />}
              </h1>
            </div>

            {(outbox.length > 0 || !online) && (
              <span
                role="status"
                className="mr-1 inline-flex items-center gap-1.5 rounded-full border border-line-strong px-2.5 py-1 text-[12px] font-medium"
                title={online ? 'Enviando notas pendientes' : 'Sin conexión'}
              >
                {online ? <IconClock width={13} height={13} /> : <IconCloudOff width={13} height={13} />}
                {outbox.length > 0 ? `${outbox.length} sin enviar` : 'Sin conexión'}
              </span>
            )}

            <div className="hidden w-60 md:block">
              <SearchField value={qInput} onChange={setQInput} />
            </div>
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              aria-label="Buscar"
              aria-expanded={searchOpen}
              className="grid h-10 w-10 place-items-center rounded-full hover:bg-surface md:hidden"
            >
              <IconSearch />
            </button>
            {currentFolder && !currentFolder.locked && !view.q && (
              <button
                type="button"
                onClick={() => setFolderDialog({ editing: currentFolder, parent: null })}
                aria-label="Opciones de la carpeta"
                className="grid h-10 w-10 place-items-center rounded-full hover:bg-surface"
              >
                <IconMore />
              </button>
            )}
          </div>
          {searchOpen && (
            <div className="px-3 pb-2.5 md:hidden">
              <SearchField value={qInput} onChange={setQInput} autoFocus />
            </div>
          )}
        </header>

        <div ref={scrollRef} className="scroll-thin min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-1 px-3 py-4 md:px-6">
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
                  className="h-10 rounded-lg bg-btn px-5 text-[14px] font-medium text-btn-fg"
                >
                  Ingresar contraseña
                </button>
              </div>
            ) : (
              <>
                {next && (
                  <button type="button" onClick={loadMore} disabled={loadingMore} className="mx-auto mb-2 h-9 rounded-full border border-line-strong px-4 text-[13px] font-medium hover:bg-surface">
                    {loadingMore ? 'Cargando…' : view.filter === 'events' ? 'Ver más' : 'Ver anteriores'}
                  </button>
                )}
                {status === 'loading' && notes.length === 0 && <p className="mt-16 text-center text-[14px] text-faint">Cargando…</p>}
                {status === 'error' && (
                  <div className="mt-16 text-center">
                    <p className="text-[14px] text-muted">No se pudo cargar.</p>
                    <button type="button" onClick={() => void loadFirst(view)} className="mt-2 h-9 rounded-lg border border-line-strong px-4 text-[13px] font-medium">
                      Reintentar
                    </button>
                  </div>
                )}
                {status === 'offline' && notes.length === 0 && <p className="mt-16 text-center text-[14px] text-muted">Sin conexión y sin datos guardados en este dispositivo.</p>}
                {empty && status === 'ready' && <p className="mt-16 text-center text-[14px] text-faint">{emptyText}</p>}
                {groups.map((g) => (
                  <section key={g.key} aria-label={g.label || undefined} className="flex flex-col gap-1.5">
                    {g.label && (
                      <h2 className="sticky top-0 z-[1] self-center py-2 text-[12px] font-semibold tracking-wide text-faint uppercase">
                        <span className="rounded-full bg-bg px-2.5 py-0.5">{g.label}</span>
                      </h2>
                    )}
                    {g.items.map((n) => (
                      <NoteRow
                        key={n.pending ? n.clientId : n.id}
                        note={n}
                        folder={n.folderId !== null ? (byId.get(n.folderId) ?? null) : null}
                        showFolder={n.folderId !== null && n.folderId !== view.folderId}
                        actions={actions}
                      />
                    ))}
                  </section>
                ))}
              </>
            )}
          </div>
        </div>

        {status !== 'locked' && <Composer target={currentFolder ? currentFolder.name : null} color={currentFolder ? currentFolder.color : null} onSubmit={submit} />}
      </main>

      {toast && (
        <div role="status" className="fixed bottom-24 left-1/2 z-50 max-w-[90vw] -translate-x-1/2 rounded-full bg-btn px-4 py-2 text-[13px] font-medium text-btn-fg shadow-lg">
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

function SearchField({ value, onChange, autoFocus }: { value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  return (
    <label className="relative block">
      <span className="sr-only">Buscar notas</span>
      <IconSearch width={16} height={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-faint" />
      <input
        type="search"
        value={value}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Buscar"
        className="h-9 w-full rounded-full border border-line-strong bg-bg pr-3 pl-9 text-[14px] placeholder:text-faint focus:border-fg focus:outline-none"
      />
    </label>
  );
}
