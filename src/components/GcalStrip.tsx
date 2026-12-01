'use client';

import { agoLabel, ERROR_TEXT } from '@/lib/gcal/messages';
import type { GcalDto } from '@/lib/types';
import { IconSync } from './icons';

const action = 'inline-flex min-h-9 items-center gap-1.5 rounded-[var(--rc)] px-2.5 text-[13px] font-medium text-muted hover:bg-surface hover:text-fg disabled:opacity-50 md:min-h-8';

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
    <div role="status" className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line pt-3 text-[13px] text-muted">
      <span aria-hidden="true" className={`h-1.5 w-1.5 flex-none rounded-full ${on && !failed ? 'bg-fg' : 'border border-fg'}`} />
      <span className={`min-w-0 flex-1 basis-56 ${failed ? 'text-fg' : ''}`}>{detail ? `${label} · ${detail}` : label}</span>
      <span className="flex flex-none items-center gap-1">
        {on ? (
          <>
            <button type="button" className={action} disabled={busy} onClick={onSync}>
              <IconSync width={14} height={14} className={busy ? 'animate-spin' : undefined} />
              {busy ? 'Sincronizando…' : failed ? 'Reintentar' : 'Sincronizar'}
            </button>
            <button type="button" className={action} onClick={onOpen}>
              Ajustes
            </button>
          </>
        ) : (
          <button type="button" className={action} onClick={onOpen}>
            {s.configured ? 'Activar' : 'Conectar'}
          </button>
        )}
      </span>
    </div>
  );
}
