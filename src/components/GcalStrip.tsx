'use client';

import { agoLabel, ERROR_TEXT } from '@/lib/gcal/messages';
import type { GcalDto } from '@/lib/types';
import { IconSync } from './icons';

export function GcalStrip({ gcal, busy, now, onSync, onOpen }: { gcal: GcalDto | null; busy: boolean; now: Date; onSync: () => void; onOpen: () => void }) {
  if (!gcal) return null;
  const s = gcal.status;
  const on = s.configured && (s.push || s.pull);
  const failed = on && s.error !== null;
  const label = !s.configured
    ? 'Google Calendar sin conectar'
    : !on
      ? 'Google Calendar apagado'
      : failed
        ? 'No se pudo sincronizar con Google'
        : `Google Calendar · ${s.syncedAt ? `sincronizado ${agoLabel(s.syncedAt, now)}` : 'primera sincronización en curso'}`;
  const detail = failed && s.error ? ERROR_TEXT[s.error] : on && s.push && s.pending > 0 ? `${s.pending} ${s.pending === 1 ? 'cambio pendiente' : 'cambios pendientes'}` : null;

  return (
    <div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-[var(--rc)] border border-line px-4 py-3">
      <span aria-hidden="true" className={`h-1.5 w-1.5 flex-none rounded-full ${on && !failed ? 'bg-fg' : 'border border-fg'}`} />
      <div className="flex min-w-0 flex-1 basis-56 flex-col gap-0.5">
        <span className="text-[14px] font-medium">{label}</span>
        {detail && <span className="text-[13px] text-muted">{detail}</span>}
      </div>
      <div className="flex flex-none gap-2">
        {on ? (
          <>
            <button type="button" className="btn-line min-h-9 gap-2" disabled={busy} onClick={onSync}>
              <IconSync width={16} height={16} className={busy ? 'animate-spin' : undefined} />
              {busy ? 'Sincronizando…' : failed ? 'Reintentar' : 'Sincronizar'}
            </button>
            <button type="button" className="btn-line min-h-9" onClick={onOpen}>
              Ajustes
            </button>
          </>
        ) : (
          <button type="button" className="btn-line min-h-9" onClick={onOpen}>
            {s.configured ? 'Activar' : 'Conectar'}
          </button>
        )}
      </div>
    </div>
  );
}
