'use client';

import { useId, useMemo, useState, type FormEvent } from 'react';
import { HABIT_DAYS, HABIT_NAME_MAX, habitSummary, habitView, type HabitDto, type HabitMode, type HabitState, type LiveCounts } from '@/lib/habit';
import { DAYS_SHORT } from '@/lib/time';
import { Dialog, fieldClass, primaryButton, quietButton } from './Dialog';

const dayLabel = (day: string): string => `${DAYS_SHORT[new Date(`${day}T00:00:00Z`).getUTCDay()]} ${Number(day.slice(8, 10))}/${Number(day.slice(5, 7))}`;

const STATE_TEXT: Record<HabitState, string> = { done: 'cumplido', missed: 'sin cumplir', today: 'pendiente de hoy', future: 'todavía no llegó' };
const STATE_MARK: Record<HabitState, string> = { done: '✓', missed: '✕', today: 'hoy', future: '' };

export function HabitLine({ habit, today, live, className = '', onOpen }: { habit: HabitDto | null; today: string; live: LiveCounts | null; className?: string; onOpen: () => void }) {
  const view = useMemo(() => (habit ? habitView(habit, today, live) : null), [habit, today, live]);
  const label = habit && view ? habitSummary(habit, view) : 'Hábito de 21 días: sin empezar';
  return (
    <button type="button" className={`habit ${className}`} data-empty={habit ? undefined : 'true'} onClick={onOpen} aria-label={`${label}. Abrir`} title={habit ? label : 'Fijar un hábito de 21 días'}>
      <span className="habit-line" aria-hidden="true">
        {Array.from({ length: HABIT_DAYS }, (_, i) => (
          <span key={i} data-state={view?.cells[i]?.state} />
        ))}
      </span>
      <span className="habit-n" aria-hidden="true">
        {!habit || !view ? 'Hábito de 21 días' : view.complete ? 'Hábito creado' : `${view.count}/${HABIT_DAYS}`}
      </span>
    </button>
  );
}

export interface HabitChange {
  start: string;
  name: string;
  mode: HabitMode;
}

export function HabitDialog({
  habit,
  today,
  live,
  busy,
  onClose,
  onSave,
  onMark,
  onRemove,
}: {
  habit: HabitDto | null;
  today: string;
  live: LiveCounts | null;
  busy: boolean;
  onClose: () => void;
  onSave: (change: HabitChange) => void;
  onMark: (day: string, marked: boolean) => void;
  onRemove: () => void;
}) {
  const uid = useId();
  const [name, setName] = useState(habit?.name ?? '');
  const [mode, setMode] = useState<HabitMode>(habit?.mode ?? 'goals');
  const [start, setStart] = useState(habit?.start ?? today);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState('');
  const view = useMemo(() => (habit ? habitView(habit, today, live) : null), [habit, today, live]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return setError('Elegí una fecha de inicio.');
    if (start > today) return setError('El inicio no puede ser en el futuro.');
    onSave({ start, name: name.trim().replace(/\s+/g, ' '), mode });
  };

  const status = !view
    ? 'Si cumplís 21 días seguidos, el hábito ya está armado.'
    : view.complete
      ? '¡Hábito creado! Cumpliste los 21 días.'
      : view.broken
        ? 'Se cortó la racha: hay que reiniciar para que cuenten 21 días seguidos.'
        : view.over
          ? 'Terminaron los 21 días.'
          : `${view.count} de ${HABIT_DAYS} días cumplidos.`;

  return (
    <Dialog title="Hábito de 21 días" onClose={onClose} busy={busy} wide>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <p className="m-0 text-[14px] leading-snug text-muted" role={view?.broken ? 'status' : undefined}>
          {status}
        </p>

        {habit && view && (
          <ul aria-label="Los 21 días" className="grid grid-cols-7 gap-1.5">
            {view.cells.map((c) => {
              const mark = (
                <>
                  <b aria-hidden="true">{c.n}</b>
                  <span aria-hidden="true" className="hdm">
                    {STATE_MARK[c.state]}
                  </span>
                  <span className="sr-only">{`Día ${c.n}, ${dayLabel(c.day)}: ${STATE_TEXT[c.state]}`}</span>
                </>
              );
              const editable = habit.mode === 'manual' && c.day <= today;
              return (
                <li key={c.day} className="contents">
                  {editable ? (
                    <button type="button" className="hd" data-state={c.state} aria-pressed={c.state === 'done'} disabled={busy} onClick={() => onMark(c.day, c.state !== 'done')}>
                      {mark}
                    </button>
                  ) : (
                    <span className="hd" data-state={c.state}>
                      {mark}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {habit && habit.mode === 'manual' && <p className="m-0 text-[13px] text-muted">Tocá un día para marcarlo o desmarcarlo.</p>}

        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${uid}-name`} className="text-[13px] text-muted">
            ¿Qué hábito es? (opcional)
          </label>
          <input id={`${uid}-name`} className={fieldClass} value={name} maxLength={HABIT_NAME_MAX} autoComplete="off" placeholder="Leer 20 minutos" onChange={(e) => setName(e.target.value)} />
        </div>

        <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
          <legend className="pb-1 text-[13px] text-muted">¿Cuándo cuenta un día?</legend>
          <label className="hmode" data-on={mode === 'goals' || undefined}>
            <input type="radio" name={`${uid}-mode`} checked={mode === 'goals'} onChange={() => setMode('goals')} className="mt-1 h-4 w-4 flex-none" />
            <span className="flex flex-col">
              <span className="text-[14px] font-medium">Cuando completo mis objetivos del día</span>
              <span className="text-[13px] text-muted">Cuenta solo cuando tildás todo lo que elegiste para hoy.</span>
            </span>
          </label>
          <label className="hmode" data-on={mode === 'manual' || undefined}>
            <input type="radio" name={`${uid}-mode`} checked={mode === 'manual'} onChange={() => setMode('manual')} className="mt-1 h-4 w-4 flex-none" />
            <span className="flex flex-col">
              <span className="text-[14px] font-medium">Lo marco yo</span>
              <span className="text-[13px] text-muted">Marcás cada día a mano desde este panel.</span>
            </span>
          </label>
        </fieldset>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${uid}-start`} className="text-[13px] text-muted">
            Primer día
          </label>
          <input id={`${uid}-start`} type="date" className={fieldClass} value={start} max={today} onChange={(e) => setStart(e.target.value)} />
        </div>

        {error && (
          <p role="alert" className="gxerr">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {habit ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={quietButton} disabled={busy} onClick={() => onSave({ start: today, name: name.trim().replace(/\s+/g, ' '), mode })}>
                Reiniciar desde hoy
              </button>
              <button type="button" className={`${quietButton} gxdel`} disabled={busy} onClick={confirm ? onRemove : () => setConfirm(true)}>
                {confirm ? 'Confirmar: quitar hábito' : 'Quitar hábito'}
              </button>
            </div>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button type="button" className={quietButton} disabled={busy} onClick={onClose}>
              Cerrar
            </button>
            <button type="submit" className={primaryButton} disabled={busy}>
              {habit ? 'Guardar' : 'Empezar'}
            </button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}
