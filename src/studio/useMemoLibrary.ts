'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { loadLibrary, type MemoLibrary } from './memo';

export interface LibraryState {
  status: 'loading' | 'ready' | 'error';
  library: MemoLibrary;
  reload: () => void;
}

const EMPTY: MemoLibrary = { songs: [], musicId: null };

export function useMemoLibrary(): LibraryState {
  const [state, setState] = useState<{ status: 'loading' | 'ready' | 'error'; library: MemoLibrary }>({ status: 'loading', library: EMPTY });
  const alive = useRef(true);

  const load = useCallback(() => {
    setState((s) => ({ ...s, status: 'loading' }));
    loadLibrary().then(
      (library) => {
        if (alive.current) setState({ status: 'ready', library });
      },
      () => {
        if (alive.current) setState((s) => ({ ...s, status: 'error' }));
      },
    );
  }, []);

  useEffect(() => {
    alive.current = true;
    load();
    return () => {
      alive.current = false;
    };
  }, [load]);

  return { ...state, reload: load };
}
