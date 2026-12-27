'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { fetchObjetivos, patchNote } from '@/lib/client/api';
import type { GoalHistoryDay } from '@/lib/types';
import { GoalHistory } from './GoalHistory';
import { IconCalendar, IconClock, IconClose } from './icons';

export function HistoryFloat({ accent, refreshKey, onRecap, onChanged }: { accent: string; refreshKey: string; onRecap: () => void; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState<GoalHistoryDay[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState<number | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const closer = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    let live = true;
    setFailed(false);
    fetchObjetivos()
      .then((data) => live && setDays(data.history))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [open, refreshKey, attempt]);

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => closer.current?.focus({ preventScroll: true }));
    const away = (e: PointerEvent) => {
      if (root.current && e.target instanceof Node && !root.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('pointerdown', away);
    };
  }, [open]);

  const undo = (noteId: number) => {
    setBusy(noteId);
    patchNote(noteId, { done: false })
      .then(() => {
        onChanged();
        setAttempt((n) => n + 1);
      })
      .catch(() => setFailed(true))
      .finally(() => setBusy(null));
  };

  const close = () => {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (open && e.key === 'Escape') {
      e.stopPropagation();
      close();
    }
  };

  return (
    <div ref={root} className="hf" data-open={open || undefined} style={{ ['--a' as string]: accent }} onKeyDown={onKeyDown}>
      <button ref={trigger} type="button" className="hf-btn" aria-expanded={open} aria-controls={panelId} aria-label="Historial de objetivos" tabIndex={open ? -1 : undefined} onClick={() => setOpen(true)}>
        <IconClock width={18} height={18} />
        <span className="hidden md:inline">Historial</span>
      </button>
      <section id={panelId} aria-label="Historial de objetivos" className="hf-panel" inert={!open}>
        <header className="flex flex-none items-center justify-between gap-3 px-5 pt-4 pb-3">
          <h2 className="text-[17px] leading-tight font-bold tracking-tight">Historial</h2>
          <button ref={closer} type="button" className="hf-x" aria-label="Cerrar historial" onClick={close}>
            <IconClose width={18} height={18} />
          </button>
        </header>
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-5 pb-5">
          <button
            type="button"
            className="mb-3 flex min-h-11 w-full items-center gap-2.5 rounded-[var(--rc)] border border-line-strong px-3 text-left text-[14px] font-medium hover:bg-surface"
            onClick={() => {
              setOpen(false);
              onRecap();
            }}
          >
            <IconCalendar width={18} height={18} />
            Resumen del mes
          </button>
          {days !== null ? (
            <GoalHistory days={days} accent={accent} bare busy={busy} onUndo={undo} />
          ) : failed ? (
            <p className="m-0 text-[14px] text-muted">
              No se pudo cargar el historial.{' '}
              <button type="button" className="underline underline-offset-2" onClick={() => setAttempt((n) => n + 1)}>
                Reintentar
              </button>
            </p>
          ) : (
            <p className="m-0 text-[14px] text-faint">Cargando…</p>
          )}
        </div>
      </section>
    </div>
  );
}
