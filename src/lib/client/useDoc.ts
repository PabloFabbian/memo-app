'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { BRIEF_MAX, TRANSCRIPT_MAX, type DocPatch } from '../proyectos';
import type { NoteDto } from '../types';
import * as api from './api';
import { ApiError, NetworkError } from './api';

export type DocValues = { transcript: string; sideA: string; sideB: string; heldOn: string | null };
export type DocField = keyof DocValues;
export type DocLoad = 'loading' | 'ready' | 'offline' | 'error' | 'locked' | 'gone';
export type DocState = 'saved' | 'dirty' | 'saving' | 'offline' | 'retrying' | 'failed';

export interface DocDraft {
  fields: Partial<DocValues>;
  at: number;
}

const FIELDS: readonly DocField[] = ['transcript', 'sideA', 'sideB', 'heldOn'];
const EMPTY: DocValues = { transcript: '', sideA: '', sideB: '', heldOn: null };
const DRAFT_PREFIX = 'mn_doc_';
const SAVE_DELAY = 1200;
const DRAFT_DELAY = 400;
const RETRY_DELAY = 6000;

interface StoredDraft {
  base: string | null;
  at: number;
  fields: Partial<DocValues>;
}

function readDraft(id: number): StoredDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT_PREFIX + id);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<StoredDraft>;
    if (!value || typeof value !== 'object' || typeof value.fields !== 'object' || value.fields === null) return null;
    return { base: typeof value.base === 'string' ? value.base : null, at: typeof value.at === 'number' ? value.at : 0, fields: value.fields };
  } catch {
    return null;
  }
}

function dropDraft(id: number) {
  try {
    localStorage.removeItem(DRAFT_PREFIX + id);
  } catch {}
}

const tooLong = (v: DocValues, fields: DocField[]): string | null => {
  if (fields.includes('transcript') && v.transcript.length > TRANSCRIPT_MAX) return `La transcripción supera los ${TRANSCRIPT_MAX.toLocaleString('es-AR')} caracteres y no se guardó.`;
  if (fields.includes('sideA') && v.sideA.length > BRIEF_MAX) return `El Lado A supera los ${BRIEF_MAX.toLocaleString('es-AR')} caracteres y no se guardó.`;
  if (fields.includes('sideB') && v.sideB.length > BRIEF_MAX) return `El Lado B supera los ${BRIEF_MAX.toLocaleString('es-AR')} caracteres y no se guardó.`;
  return null;
};

export function useDoc(id: number, online: boolean, onGone: () => void) {
  const [load, setLoad] = useState<DocLoad>('loading');
  const [note, setNote] = useState<NoteDto | null>(null);
  const [values, setValues] = useState<DocValues>(EMPTY);
  const [state, setState] = useState<DocState>('saved');
  const [problem, setProblem] = useState('');
  const [draft, setDraft] = useState<DocDraft | null>(null);

  const current = useRef<DocValues>(EMPTY);
  const saved = useRef<DocValues>(EMPTY);
  const stamp = useRef<string | null>(null);
  const ready = useRef(false);
  const loadRef = useRef<DocLoad>('loading');
  const waiting = useRef<DocDraft | null>(null);
  const wasOnline = useRef(online);
  const busy = useRef(false);
  const dead = useRef(false);
  const blocked = useRef(false);
  const onlineRef = useRef(online);
  const goneRef = useRef(onGone);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    goneRef.current = onGone;
  });

  const dirtyFields = useCallback((): DocField[] => FIELDS.filter((f) => current.current[f] !== saved.current[f]), []);

  const writeDraft = useCallback(() => {
    if (draftTimer.current) clearTimeout(draftTimer.current);
    draftTimer.current = null;
    const fields = dirtyFields();
    try {
      if (fields.length === 0) {
        localStorage.removeItem(DRAFT_PREFIX + id);
        return;
      }
      const picked: Partial<DocValues> = {};
      for (const f of fields) (picked as Record<string, unknown>)[f] = current.current[f];
      localStorage.setItem(DRAFT_PREFIX + id, JSON.stringify({ base: stamp.current, at: Date.now(), fields: picked } satisfies StoredDraft));
    } catch {}
  }, [dirtyFields, id]);

  const save = useCallback(async (): Promise<void> => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    if (busy.current || !ready.current || blocked.current) return;
    const fields = dirtyFields();
    if (fields.length === 0) {
      if (!dead.current) setState('saved');
      return;
    }
    if (!onlineRef.current) {
      if (!dead.current) setState('offline');
      return;
    }
    const sent = { ...current.current };
    const long = tooLong(sent, fields);
    if (long) {
      blocked.current = true;
      if (!dead.current) {
        setProblem(long);
        setState('failed');
      }
      return;
    }
    const patch: DocPatch = {};
    for (const f of fields) (patch as Record<string, unknown>)[f] = sent[f];
    busy.current = true;
    if (!dead.current) setState('saving');
    try {
      const doc = await api.saveDoc(id, patch);
      for (const f of fields) (saved.current as Record<string, unknown>)[f] = sent[f];
      stamp.current = doc.updatedAt;
      busy.current = false;
      if (dirtyFields().length === 0) {
        dropDraft(id);
        if (!dead.current) setState('saved');
      } else {
        writeDraft();
        if (!dead.current) {
          setState('dirty');
          saveTimer.current = setTimeout(() => void save(), 300);
        }
      }
    } catch (e) {
      busy.current = false;
      if (e instanceof NetworkError) {
        if (!dead.current) {
          setState('offline');
          saveTimer.current = setTimeout(() => void save(), RETRY_DELAY);
        }
      } else if (e instanceof ApiError && e.status === 404) {
        dropDraft(id);
        if (!dead.current) goneRef.current();
      } else if (e instanceof ApiError && (e.status === 413 || e.code === 'too_large')) {
        blocked.current = true;
        if (!dead.current) {
          setProblem('El texto es demasiado largo y no se guardó.');
          setState('failed');
        }
      } else if (e instanceof ApiError && e.status === 423) {
        blocked.current = true;
        if (!dead.current) {
          setProblem('La carpeta está bloqueada: desbloqueala para guardar.');
          setState('failed');
        }
      } else if (e instanceof ApiError && e.status === 400) {
        blocked.current = true;
        if (!dead.current) {
          setProblem('Hay un dato inválido (revisá la fecha) y no se guardó.');
          setState('failed');
        }
      } else if (!dead.current) {
        setState('retrying');
        saveTimer.current = setTimeout(() => void save(), RETRY_DELAY);
      }
    }
  }, [dirtyFields, id, writeDraft]);

  const schedule = useCallback(
    (delay: number) => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => void save(), delay);
    },
    [save],
  );

  const set = useCallback(
    (patch: Partial<DocValues>) => {
      if (!ready.current) return;
      current.current = { ...current.current, ...patch };
      setValues(current.current);
      blocked.current = false;
      setProblem('');
      setState(onlineRef.current ? 'dirty' : 'offline');
      if (draftTimer.current) clearTimeout(draftTimer.current);
      draftTimer.current = setTimeout(writeDraft, DRAFT_DELAY);
      schedule(SAVE_DELAY);
    },
    [schedule, writeDraft],
  );

  const fetchAll = useCallback(async () => {
    try {
      const r = await api.fetchDoc(id);
      if (dead.current) return;
      const base: DocValues = { transcript: r.doc.transcript, sideA: r.doc.sideA, sideB: r.doc.sideB, heldOn: r.doc.heldOn };
      saved.current = base;
      stamp.current = r.doc.updatedAt;
      setNote(r.note);
      let start = { ...base };
      let ask: DocDraft | null = null;
      const stored = readDraft(id);
      if (stored) {
        const differs = FIELDS.filter((f) => f in stored.fields && stored.fields[f] !== base[f]);
        if (differs.length === 0) dropDraft(id);
        else {
          const picked: Partial<DocValues> = {};
          for (const f of differs) (picked as Record<string, unknown>)[f] = stored.fields[f];
          if (stored.base === r.doc.updatedAt) start = { ...start, ...picked };
          else ask = { fields: picked, at: stored.at };
        }
      }
      current.current = start;
      ready.current = true;
      waiting.current = ask;
      setValues(start);
      setDraft(ask);
      loadRef.current = 'ready';
      setLoad('ready');
      if (dirtyFields().length > 0) {
        setState(onlineRef.current ? 'dirty' : 'offline');
        schedule(SAVE_DELAY);
      } else setState('saved');
    } catch (e) {
      if (dead.current) return;
      let next: DocLoad = e instanceof NetworkError ? 'offline' : 'error';
      if (e instanceof ApiError && e.status === 404) {
        next = 'gone';
        goneRef.current();
      } else if (e instanceof ApiError && e.status === 423) next = 'locked';
      loadRef.current = next;
      setLoad(next);
    }
  }, [dirtyFields, id, schedule]);

  useEffect(() => {
    dead.current = false;
    void fetchAll();
    return () => {
      dead.current = true;
      if (saveTimer.current) clearTimeout(saveTimer.current);
      if (draftTimer.current) clearTimeout(draftTimer.current);
      if (ready.current && dirtyFields().length > 0) {
        writeDraft();
        void save();
      }
    };
  }, [fetchAll, dirtyFields, save, writeDraft]);

  useEffect(() => {
    const was = wasOnline.current;
    wasOnline.current = online;
    onlineRef.current = online;
    if (!online) {
      if (ready.current && dirtyFields().length > 0) setState('offline');
      return;
    }
    if (was) return;
    if (!ready.current) {
      if (loadRef.current === 'offline') {
        loadRef.current = 'loading';
        setLoad('loading');
        void fetchAll();
      }
      return;
    }
    if (dirtyFields().length > 0) void save();
  }, [online, dirtyFields, fetchAll, save]);

  useEffect(() => {
    const hide = () => {
      if (document.visibilityState === 'hidden' && ready.current && dirtyFields().length > 0) {
        writeDraft();
        void save();
      }
    };
    const leave = (e: BeforeUnloadEvent) => {
      if (ready.current && dirtyFields().length > 0) {
        writeDraft();
        e.preventDefault();
      }
    };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('beforeunload', leave);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('beforeunload', leave);
    };
  }, [dirtyFields, save, writeDraft]);

  const refresh = useCallback(async () => {
    try {
      const r = await api.fetchDoc(id);
      if (dead.current || !ready.current) return;
      const server: DocValues = { transcript: r.doc.transcript, sideA: r.doc.sideA, sideB: r.doc.sideB, heldOn: r.doc.heldOn };
      const dirty = dirtyFields();
      const next = { ...current.current };
      const base = { ...saved.current };
      for (const f of FIELDS) {
        if (dirty.includes(f)) continue;
        (next as Record<string, unknown>)[f] = server[f];
        (base as Record<string, unknown>)[f] = server[f];
      }
      current.current = next;
      saved.current = base;
      stamp.current = r.doc.updatedAt;
      setValues(next);
    } catch {}
  }, [dirtyFields, id]);

  const flush = useCallback(() => {
    if (ready.current && dirtyFields().length > 0) void save();
  }, [dirtyFields, save]);

  const retry = useCallback(() => {
    blocked.current = false;
    setProblem('');
    if (!ready.current) {
      loadRef.current = 'loading';
      setLoad('loading');
      void fetchAll();
      return;
    }
    void save();
  }, [fetchAll, save]);

  const recover = useCallback(() => {
    const d = waiting.current;
    waiting.current = null;
    setDraft(null);
    if (d) set(d.fields);
  }, [set]);

  const discard = useCallback(() => {
    waiting.current = null;
    dropDraft(id);
    setDraft(null);
  }, [id]);

  return { load, note, values, state, problem, draft, set, flush, refresh, retry, recover, discard };
}
