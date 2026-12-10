'use client';

import { useEffect, useState } from 'react';
import * as api from '@/lib/client/api';
import { disablePush, enablePush, pushState, syncPush, type PushState } from '@/lib/client/push';
import { parseReminderAt, reminderPresets, reminderWhen, type ReminderDto } from '@/lib/reminders';
import { fromInputValue, toInputValue } from '@/lib/time';
import { Dialog, fieldClass, primaryButton, quietButton } from './Dialog';
import { IconBell } from './icons';

export interface ReminderTarget {
  noteId: number;
  label: string;
}

interface PushView {
  state: PushState;
  configured: boolean;
  publicKey: string | null;
}

function PushBlock({ online }: { online: boolean }) {
  const [view, setView] = useState<PushView | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    Promise.all([pushState(), api.fetchPush()])
      .then(([state, config]) => {
        if (!live) return;
        setView({ state, configured: config.configured, publicKey: config.publicKey });
        if (state === 'on') void syncPush().catch(() => {});
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  if (!view) return null;

  const run = async (job: () => Promise<PushState>) => {
    setBusy(true);
    setFailed(false);
    try {
      const state = await job();
      setView((v) => (v ? { ...v, state } : v));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  let message: string;
  let action: { label: string; quiet: boolean; run: () => void } | null = null;
  if (view.state === 'unsupported') message = 'Este navegador no puede mostrar avisos del sistema. El recordatorio aparece cuando abrís la app.';
  else if (!view.configured || !view.publicKey) message = 'El servidor todavía no tiene las claves para enviar avisos. Por ahora el recordatorio aparece cuando abrís la app.';
  else if (view.state === 'blocked') message = 'Las notificaciones están bloqueadas para este sitio. Habilitalas desde los permisos del navegador.';
  else if (view.state === 'on') {
    message = 'Avisos activados en este dispositivo.';
    action = {
      label: 'Desactivar',
      quiet: true,
      run: () =>
        void run(async () => {
          await disablePush();
          return 'off';
        }),
    };
  } else {
    message = 'Para que el aviso llegue con la app cerrada, activá las notificaciones en este dispositivo.';
    const key = view.publicKey;
    action = { label: 'Activar avisos', quiet: false, run: () => void run(() => enablePush(key)) };
  }

  return (
    <div className="flex flex-col gap-2.5 border-t border-line pt-3 text-[13px] text-muted">
      <p className="m-0">{message}</p>
      {failed && <p className="m-0 text-[var(--danger)]">No se pudo completar. Probá de nuevo.</p>}
      {action && (
        <button type="button" onClick={action.run} disabled={busy || !online} className={`${action.quiet ? quietButton : primaryButton} self-start`}>
          {action.label}
        </button>
      )}
    </div>
  );
}

export function ReminderDialog({
  target,
  current,
  now,
  busy,
  online,
  onSave,
  onClear,
  onClose,
}: {
  target: ReminderTarget;
  current: ReminderDto | null;
  now: Date;
  busy: boolean;
  online: boolean;
  onSave: (at: Date) => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const presets = reminderPresets(now);
  const [custom, setCustom] = useState(() => toInputValue(current && Date.parse(current.at) > now.getTime() ? new Date(current.at) : presets[1].at));
  const picked = fromInputValue(custom);
  const valid = picked !== null && parseReminderAt(picked.toISOString(), now) !== null && picked.getTime() > now.getTime();

  return (
    <Dialog title={current ? 'Cambiar recordatorio' : 'Recordarme'} onClose={onClose} busy={busy}>
      <div className="flex flex-col gap-4">
        <p className="m-0 line-clamp-2 text-[14px] break-words text-muted">“{target.label}”</p>
        {current && (
          <div className="flex items-center justify-between gap-3 rounded-lg bg-surface px-3 py-2.5 text-[14px]">
            <span className="flex min-w-0 items-center gap-2">
              <IconBell width={16} height={16} className="flex-none" />
              <span className="truncate">Aviso: {reminderWhen(new Date(current.at), now)}</span>
            </span>
            <button type="button" onClick={onClear} disabled={busy || !online} className="flex-none font-medium underline underline-offset-2 disabled:opacity-40">
              Quitar
            </button>
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          {presets.map((preset) => (
            <button key={preset.id} type="button" disabled={busy || !online} onClick={() => onSave(preset.at)} className={quietButton}>
              {preset.label}
            </button>
          ))}
        </div>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (picked && valid) onSave(picked);
          }}
        >
          <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
            Otro momento
            <input type="datetime-local" required value={custom} min={toInputValue(now)} onChange={(e) => setCustom(e.target.value)} className={fieldClass} />
          </label>
          <button type="submit" disabled={!valid || busy || !online} className={primaryButton}>
            Guardar recordatorio
          </button>
        </form>
        <PushBlock online={online} />
      </div>
    </Dialog>
  );
}

export function ReminderBanner({ due, onDone, onLater }: { due: ReminderDto[]; onDone: (reminder: ReminderDto) => void; onLater: (reminder: ReminderDto) => void }) {
  if (due.length === 0) return null;
  const shown = due.slice(0, 3);
  return (
    <div role="status" aria-label="Recordatorios pendientes" className="flex flex-none flex-col border-b border-line bg-surface">
      {shown.map((reminder) => (
        <div key={reminder.noteId} className="flex items-center gap-3 px-5 py-2.5 text-[14px] md:px-12">
          <IconBell width={18} height={18} className="flex-none" />
          <span className="min-w-0 flex-1 truncate">
            <b className="font-bold">Recordatorio</b> · {reminder.preview ?? 'Nota protegida'}
          </span>
          <button type="button" onClick={() => onLater(reminder)} className="flex-none font-medium underline underline-offset-2">
            Posponer
          </button>
          <button type="button" onClick={() => onDone(reminder)} className="flex-none font-bold underline underline-offset-2">
            Listo
          </button>
        </div>
      ))}
      {due.length > shown.length && <p className="m-0 px-5 pb-2.5 text-[13px] text-muted md:px-12">y {due.length - shown.length} más</p>}
    </div>
  );
}
