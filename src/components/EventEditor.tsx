'use client';

import { useId, useState, type ReactNode } from 'react';
import { inkOn } from '@/lib/color';
import type { EventEdit } from '@/lib/events';
import { PALETTE } from '@/lib/gcal/colors';
import { Dialog, fieldClass, primaryButton, quietButton } from './Dialog';
import { IconCheck } from './icons';

export interface EventDraft {
  title: string;
  date: string;
  time: string;
  color: string | null;
}

export interface EventChanges {
  title: boolean;
  when: boolean;
  color: boolean;
}

export function editOf(draft: EventDraft, changes: EventChanges): EventEdit {
  return {
    ...(changes.title ? { title: draft.title } : {}),
    ...(changes.when ? { date: draft.date, time: draft.time || null } : {}),
    ...(changes.color ? { color: draft.color } : {}),
  };
}

export interface EventEditorProps {
  heading?: string;
  initial: EventDraft;
  fallback: string;
  extra?: ReactNode;
  onClose: () => void;
  onSave: (draft: EventDraft, changes: EventChanges) => void;
}

export function EventEditor({ heading = 'Editar evento', initial, fallback, extra, onClose, onSave }: EventEditorProps) {
  const [draft, setDraft] = useState(initial);
  const group = useId();
  const ready = draft.title.trim().length > 0 && /^\d{4}-\d{2}-\d{2}$/.test(draft.date);
  const options = [{ id: null as string | null, name: 'Predeterminado', hex: fallback }, ...PALETTE];
  const chosen = options.find((o) => o.id === draft.color) ?? options[0];
  const set = <K extends keyof EventDraft>(key: K, value: EventDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  return (
    <Dialog title={heading} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ready) return;
          const title = draft.title.replace(/\s+/g, ' ').trim();
          onSave({ ...draft, title }, { title: title !== initial.title, when: draft.date !== initial.date || draft.time !== initial.time, color: draft.color !== initial.color });
        }}
      >
        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
          Qué es
          <input autoFocus value={draft.title} maxLength={120} onChange={(e) => set('title', e.target.value)} className={fieldClass} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
            Fecha
            <input type="date" required value={draft.date} onChange={(e) => set('date', e.target.value)} className={fieldClass} />
          </label>
          <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
            Hora (opcional)
            <input type="time" value={draft.time} onChange={(e) => set('time', e.target.value)} className={fieldClass} />
          </label>
        </div>
        <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
          <legend className="mb-1.5 p-0 text-[13px] font-medium text-muted">Color</legend>
          <div className="flex flex-wrap gap-2.5">
            {options.map((o) => {
              const on = o.id === draft.color;
              return (
                <label key={o.id ?? 'default'} title={o.name} className="relative cursor-pointer">
                  <input type="radio" name={group} value={o.id ?? ''} checked={on} onChange={() => set('color', o.id)} aria-label={o.name} className="peer sr-only" />
                  <span
                    aria-hidden="true"
                    className="grid h-9 w-9 place-items-center rounded-full ring-offset-2 ring-offset-bg peer-checked:ring-2 peer-checked:ring-fg peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-fg pointer-coarse:h-11 pointer-coarse:w-11"
                    style={{ background: o.hex, color: inkOn(o.hex) }}
                  >
                    {on ? <IconCheck width={16} height={16} /> : o.id === null ? <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" /> : null}
                  </span>
                </label>
              );
            })}
          </div>
          <span className="text-[13px] text-muted" aria-live="polite">
            {chosen.name}
          </span>
        </fieldset>
        <div className="flex gap-2">
          <button type="submit" disabled={!ready} className={`${primaryButton} flex-1`}>
            Guardar
          </button>
          <button type="button" onClick={onClose} className={quietButton}>
            Cancelar
          </button>
        </div>
        {extra && <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">{extra}</div>}
      </form>
    </Dialog>
  );
}
