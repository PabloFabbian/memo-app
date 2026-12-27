'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getSemana, saveSemana } from '@/lib/client/api';
import { inkOn } from '@/lib/color';
import {
  activityHours,
  bandAt,
  bandLabel,
  bandHours,
  cleanActivityName,
  dayBlocks,
  dropActivity,
  EMPTY_CELL,
  nextActivityId,
  paintCell,
  plannedHours,
  setCell,
  SEMANA_ACTIVITY_LIMIT,
  SEMANA_BANDS,
  SEMANA_COLORS,
  SEMANA_DAY_LETTERS,
  SEMANA_DAY_NAMES,
  SEMANA_NAME_MAX,
  SEMANA_WEEK_HOURS,
  semanaSummary,
  weekdayIndex,
  type SemanaActivity,
  type SemanaDto,
} from '@/lib/semana';
import { Dialog, fieldClass, primaryButton, quietButton } from './Dialog';
import { Shell, type FolderViewProps } from './FolderViews';
import { SemanaShareDialog } from './SemanaShareDialog';
import { IconPencil, IconPlus, IconShare, IconTrash, IconWeek } from './icons';

const SAVE_DELAY_MS = 400;

const ROWS = `auto ${SEMANA_BANDS.map((b) => `${b.to - b.from}fr`).join(' ')}`;

function ActivitiesDialog({ initial, busy, onClose, onSave }: { initial: SemanaActivity[]; busy: boolean; onClose: () => void; onSave: (activities: SemanaActivity[]) => void }) {
  const [rows, setRows] = useState<SemanaActivity[]>(initial);
  const valid = rows.every((r) => cleanActivityName(r.name) !== null);
  const edit = (id: string, patch: Partial<SemanaActivity>) => setRows((list) => list.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const add = () => {
    const id = nextActivityId(rows);
    if (!id) return;
    const used = new Set(rows.map((r) => r.color));
    setRows([...rows, { id, name: '', color: SEMANA_COLORS.find((c) => !used.has(c)) ?? SEMANA_COLORS[0] }]);
  };
  return (
    <Dialog title="Actividades" onClose={onClose} busy={busy}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) onSave(rows.map((r) => ({ ...r, name: cleanActivityName(r.name) ?? r.name })));
        }}
      >
        <ul className="flex flex-col gap-4">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <input className={fieldClass} value={r.name} maxLength={SEMANA_NAME_MAX} placeholder="Nombre" aria-label="Nombre de la actividad" onChange={(e) => edit(r.id, { name: e.target.value })} />
                <button type="button" aria-label={`Quitar ${r.name || 'actividad'}`} className="grid h-10 w-10 flex-none place-items-center rounded-lg text-muted hover:bg-surface" onClick={() => setRows(rows.filter((x) => x.id !== r.id))}>
                  <IconTrash width={18} height={18} />
                </button>
              </div>
              <div role="radiogroup" aria-label="Color" className="grid grid-cols-10 gap-1.5">
                {SEMANA_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={r.color === c}
                    aria-label={c}
                    className="aspect-square w-full rounded-full"
                    style={{ background: c, boxShadow: r.color === c ? '0 0 0 2px var(--bg), 0 0 0 4px var(--fg)' : 'none' }}
                    onClick={() => edit(r.id, { color: c })}
                  />
                ))}
              </div>
            </li>
          ))}
        </ul>
        {rows.length < SEMANA_ACTIVITY_LIMIT && (
          <button type="button" className={`${quietButton} gap-2`} onClick={add}>
            <IconPlus width={16} height={16} />
            Agregar actividad
          </button>
        )}
        {rows.length < initial.length && <p className="text-[13px] text-muted">Las franjas de una actividad quitada quedan vacías.</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className={quietButton} onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button type="submit" className={primaryButton} disabled={!valid || busy}>
            Guardar
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function SemanaView(p: FolderViewProps) {
  const [data, setData] = useState<SemanaDto | null>(p.semana ?? null);
  const [failed, setFailed] = useState(false);
  const [brush, setBrush] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const waiting = useRef<string[] | null>(null);
  const { onToast, onChanged } = p;

  useEffect(() => {
    if (p.semana && waiting.current === null) setData(p.semana);
  }, [p.semana]);

  useEffect(() => {
    if (p.semana) return;
    let alive = true;
    getSemana()
      .then((d) => {
        if (alive) setData(d);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [p.semana]);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const grid = waiting.current;
    if (!grid) return;
    try {
      await saveSemana({ grid });
      if (waiting.current === grid) waiting.current = null;
      onChanged();
    } catch {
      waiting.current = null;
      onToast('No se pudo guardar la semana. Probá de nuevo.');
      getSemana()
        .then(setData)
        .catch(() => {});
    }
  }, [onChanged, onToast]);

  useEffect(
    () => () => {
      void flush();
    },
    [flush],
  );

  const activities = useMemo(() => data?.activities ?? [], [data]);
  const byId = useMemo(() => new Map(activities.map((a) => [a.id, a])), [activities]);
  const active = brush !== null && byId.has(brush) ? brush : (activities[0]?.id ?? null);
  const grid = data?.grid;
  const today = weekdayIndex(p.now);
  const nowBand = bandAt(p.now);
  const locked = !p.online;

  const paint = (day: number, band: number) => {
    if (!data || locked) return;
    const next = brush === EMPTY_CELL ? setCell(data.grid, day, band, EMPTY_CELL) : active === null ? data.grid : paintCell(data.grid, day, band, active);
    if (next === data.grid) return;
    setData({ ...data, grid: next });
    waiting.current = next;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
  };

  const saveActivities = async (list: SemanaActivity[]) => {
    if (!data) return;
    const removed = data.activities.filter((a) => !list.some((x) => x.id === a.id));
    const nextGrid = removed.reduce((g, a) => dropActivity(g, a.id), data.grid);
    setBusy(true);
    try {
      await flush();
      const saved = await saveSemana({ activities: list, grid: nextGrid });
      setData(saved);
      setEditing(false);
      onChanged();
    } catch {
      onToast('No se pudieron guardar las actividades. Probá de nuevo.');
    } finally {
      setBusy(false);
    }
  };

  const subtitle = data === null ? (failed ? 'No se pudo cargar' : 'Cargando…') : semanaSummary(data);
  const brushName = brush === EMPTY_CELL ? 'Borrar' : active ? (byId.get(active)?.name ?? '') : '';

  return (
    <Shell {...p} icon={<IconWeek width={28} height={28} />} caption="Horas por franja" title={p.folder.name} subtitle={subtitle}>
      {data === null ? (
        failed && (
          <p role="alert" className="py-6 text-center text-[14px] text-faint">
            No se pudo cargar la semana. Revisá la conexión.
          </p>
        )
      ) : (
        <div className="flex flex-col gap-6 md:max-w-4xl">
          <section aria-label="Pinceles" className="flex flex-col gap-2">
            <div className="scroll-thin -mx-5 flex gap-2 overflow-x-auto px-5 pb-1 md:mx-0 md:flex-wrap md:px-0">
              {activities.map((a) => (
                <button key={a.id} type="button" aria-pressed={brush === null ? active === a.id : brush === a.id} className="btn-line flex-none gap-2" onClick={() => setBrush(a.id)}>
                  <span aria-hidden="true" className="h-3 w-3 flex-none rounded-[4px]" style={{ background: a.color }} />
                  {a.name}
                  <span className="text-[13px] text-muted">{activityHours(data.grid, a.id)} h</span>
                </button>
              ))}
              <button type="button" aria-pressed={brush === EMPTY_CELL} className="btn-line flex-none gap-2" onClick={() => setBrush(EMPTY_CELL)}>
                <span aria-hidden="true" className="h-3 w-3 flex-none rounded-[4px] border border-line-strong" />
                Borrar
              </button>
              <button type="button" className="btn-line flex-none gap-2 text-muted" disabled={locked} onClick={() => setEditing(true)}>
                <IconPencil width={14} height={14} />
                Actividades
              </button>
              <button type="button" className="btn-line flex-none gap-2 text-muted" disabled={locked} onClick={() => setSharing(true)}>
                <IconShare width={14} height={14} />
                Compartir
              </button>
            </div>
            <p className="text-[13px] text-muted" role="status">
              {locked ? 'Sin conexión: la semana se puede ver, pero no pintar.' : activities.length === 0 ? 'Creá una actividad para empezar a pintar.' : brush === EMPTY_CELL ? 'Tocá una franja para vaciarla.' : `Tocá una franja para pintarla de ${brushName}; otra vez para borrarla.`}
            </p>
          </section>

          <div className="grid h-[400px] grid-cols-[34px_repeat(7,minmax(0,1fr))] gap-x-1.5 gap-y-1.5 md:h-[540px] md:grid-cols-[96px_repeat(7,minmax(0,1fr))] md:gap-x-2.5 md:gap-y-2.5" style={{ gridTemplateRows: ROWS }}>
            <span aria-hidden="true" />
            {SEMANA_DAY_LETTERS.map((letter, d) => (
              <span key={letter} className={`grid h-7 place-items-center rounded-full text-[13px] font-bold ${d === today ? 'bg-btn text-btn-fg' : 'text-muted'}`} style={{ gridColumn: d + 2, gridRow: 1 }}>
                <span className="md:hidden">{letter}</span>
                <span className="hidden md:inline">{SEMANA_DAY_NAMES[d]}</span>
              </span>
            ))}
            {SEMANA_BANDS.map((b, i) => (
              <div key={b.name} className="flex flex-col justify-start pt-1 leading-tight" style={{ gridColumn: 1, gridRow: i + 2 }}>
                <span className="text-[13px] font-bold md:hidden">{b.from}</span>
                <span className="text-[12px] text-muted md:hidden">{b.to === 24 ? '00' : b.to}</span>
                <span className="hidden text-[14px] font-bold md:block">{b.name}</span>
                <span className="hidden text-[12px] text-muted md:block">{bandLabel(i)}</span>
              </div>
            ))}
            {grid?.map((row, d) =>
              dayBlocks(row).map((block) => {
                const activity = byId.get(block.id);
                const color = activity?.color;
                const fg = color ? inkOn(color) : 'var(--fg)';
                const bands = Array.from({ length: block.span }, (_, k) => block.from + k);
                return (
                  <div key={`${d}-${block.from}`} className="relative flex min-h-0 flex-col overflow-hidden rounded-lg md:rounded-xl" style={{ gridColumn: d + 2, gridRow: `${block.from + 2} / span ${block.span}`, background: color ?? 'var(--surface)', color: fg }}>
                    {bands.map((band) => (
                      <button
                        key={band}
                        type="button"
                        disabled={locked}
                        aria-label={`${SEMANA_DAY_NAMES[d]}, ${SEMANA_BANDS[band].name} ${bandLabel(band)}: ${activity?.name ?? 'libre'}`}
                        className="relative min-h-0 w-full focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-current disabled:cursor-default"
                        style={{ flex: bandHours(band) }}
                        onClick={() => paint(d, band)}
                      >
                        {d === today && band === nowBand && <span aria-hidden="true" className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-current ring-2 ring-[color:var(--bg)]" />}
                      </button>
                    ))}
                    {activity && (
                      <span aria-hidden="true" className="pointer-events-none absolute inset-0 grid place-items-center overflow-hidden p-1 text-[13px] leading-tight font-bold">
                        <span className="max-h-full max-w-full overflow-hidden text-ellipsis whitespace-nowrap [writing-mode:vertical-rl] md:[writing-mode:horizontal-tb]">{activity.name}</span>
                      </span>
                    )}
                  </div>
                );
              }),
            )}
          </div>

        </div>
      )}
      {sharing && <SemanaShareDialog onClose={() => setSharing(false)} onToast={onToast} />}
      {editing && data && <ActivitiesDialog initial={data.activities} busy={busy} onClose={() => setEditing(false)} onSave={(list) => void saveActivities(list)} />}
    </Shell>
  );
}
