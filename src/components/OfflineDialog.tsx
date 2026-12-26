'use client';

import { useEffect, useState } from 'react';
import { onOfflineState, offlineState, storageUsage, type OfflineState } from '@/lib/client/media';
import { warmOffline } from '@/lib/client/warm';
import type { FolderDto } from '@/lib/types';
import { Dialog } from './Dialog';

const mb = (bytes: number) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(bytes >= 104857600 ? 0 : 1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

const ago = (iso: string): string => {
  const min = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (min < 1) return 'hace un momento';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  return `hace ${d} ${d === 1 ? 'día' : 'días'}`;
};

export function OfflineDialog({ folders, onClose }: { folders: readonly FolderDto[]; onClose: () => void }) {
  const [state, setState] = useState<OfflineState>(offlineState);
  const [used, setUsed] = useState<number | null>(null);
  const [online, setOnline] = useState(true);

  useEffect(() => {
    setOnline(navigator.onLine !== false);
    const off = onOfflineState((next) => setState(next));
    void storageUsage().then(setUsed);
    return off;
  }, []);

  useEffect(() => {
    if (!state.running) void storageUsage().then(setUsed);
  }, [state.running]);

  const media = state.total > 0 ? `${state.have} de ${state.total}` : 'ninguno todavía';
  const complete = state.at !== null && state.failed === 0 && state.have >= state.total;

  return (
    <Dialog title="Sin conexión" onClose={onClose}>
      <p className="m-0 text-[14.5px] leading-snug">
        {complete ? 'Todo está guardado en este dispositivo.' : state.at ? 'Casi todo está guardado en este dispositivo.' : 'Todavía no se guardó todo en este dispositivo.'} Podés usar Memo sin wifi ni datos.
      </p>
      <dl className="m-0 mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[14px]">
        <dt className="text-muted">Última actualización</dt>
        <dd className="m-0 text-right">{state.running ? 'Actualizando…' : state.at ? ago(state.at) : 'nunca'}</dd>
        <dt className="text-muted">Audios e imágenes</dt>
        <dd className="m-0 text-right tabular-nums">{media}</dd>
        <dt className="text-muted">Espacio usado</dt>
        <dd className="m-0 text-right tabular-nums">{used === null ? '—' : mb(used)}</dd>
      </dl>
      <p className="m-0 mt-4 text-[13px] leading-snug text-muted">
        Se actualiza sola cada vez que abrís Memo con conexión. Los audios nuevos se bajan con wifi. Las carpetas bloqueadas no se guardan.
      </p>
      <button
        type="button"
        className="mt-4 min-h-11 w-full rounded-[var(--rc)] bg-fg px-4 text-[15px] font-semibold text-bg disabled:opacity-50"
        disabled={state.running || !online}
        onClick={() => void warmOffline(folders, true, true)}
      >
        {state.running ? 'Actualizando…' : online ? 'Actualizar ahora' : 'Sin conexión ahora'}
      </button>
    </Dialog>
  );
}
