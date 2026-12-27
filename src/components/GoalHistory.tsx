import { useState } from 'react';
import type { GoalHistoryDay } from '@/lib/types';
import { IconCheck } from './icons';
import { Inline } from './Rich';

const HISTORY_VISIBLE = 7;

const firstLine = (text: string) => text.split('\n')[0];

export function GoalHistory({ days, accent, bare = false, busy = null, onUndo }: { days: GoalHistoryDay[]; accent: string; bare?: boolean; busy?: number | null; onUndo?: (noteId: number) => void }) {
  const [all, setAll] = useState(false);
  const shown = all ? days : days.slice(0, HISTORY_VISIBLE);
  const completeDays = days.filter((d) => d.complete).length;
  const goalsDone = days.reduce((sum, d) => sum + d.done, 0);
  const summary = (
    <span className="text-[13px] text-muted">
      {days.length === 0
        ? 'Acá quedan los objetivos que cumplís en Hoy, día por día.'
        : `${goalsDone} ${goalsDone === 1 ? 'objetivo cumplido' : 'objetivos cumplidos'} · ${completeDays} ${completeDays === 1 ? 'día completo' : 'días completos'} en los últimos 60 días`}
    </span>
  );
  const body = (
    <>
      {days.length > 0 && (
        <ol className="hist">
          {shown.map((d) => (
            <li key={d.day} className="flex flex-col gap-1.5 border-t border-line pt-3 first:border-t-0 first:pt-0">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[15px] font-bold">{d.label}</span>
                <span className={`flex items-center gap-1.5 text-[13px] ${d.complete ? 'ink font-bold' : 'text-muted'}`}>
                  {d.complete && <IconCheck width={14} height={14} strokeWidth={3} />}
                  {d.complete ? 'Día completo' : `${d.done}/${d.total}`}
                </span>
              </div>
              <ul className="flex flex-col gap-1">
                {d.items.map((item, i) => (
                  <li key={i} className="flex items-start gap-2 text-[14px] leading-snug">
                    <span className="mt-[7px] h-2 w-2 flex-none rounded-full" style={{ background: item.done ? item.color : 'transparent', border: `1.5px solid ${item.color}` }} aria-hidden="true" />
                    <span className={`min-w-0 flex-1 break-words ${item.done ? '' : 'text-faint line-through'}`}>
                      <Inline text={firstLine(item.body)} />
                      <span className="text-muted"> · {item.listName}</span>
                      {!item.done && <span className="sr-only"> (sin cumplir)</span>}
                    </span>
                    {item.done && onUndo && (
                      <button type="button" className="min-h-8 flex-none px-2 text-[13px] text-muted underline underline-offset-2 disabled:opacity-50" disabled={busy === item.noteId} aria-label={`Deshacer: ${firstLine(item.body)}`} onClick={() => onUndo(item.noteId)}>
                        Deshacer
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
      {days.length > HISTORY_VISIBLE && (
        <button type="button" className="self-start text-[13px] text-muted underline underline-offset-2" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? 'Ver menos' : `Ver los ${days.length} días`}
        </button>
      )}
    </>
  );

  if (bare) return <div className="flex flex-col gap-4">{summary}{body}</div>;

  return (
    <section aria-labelledby="history-title" className="flex flex-col gap-4 rounded-[var(--r)] border border-line p-5 md:p-6" style={{ ['--a' as string]: accent }}>
      <div className="flex flex-col gap-1">
        <h2 id="history-title" className="text-[17px] leading-tight font-bold tracking-tight">
          Historial
        </h2>
        {summary}
      </div>
      {body}
    </section>
  );
}
