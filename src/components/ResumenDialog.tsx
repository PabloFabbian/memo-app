'use client';

import { useEffect, useState } from 'react';
import { fetchResumen } from '@/lib/client/api';
import { dayNumber, monthLabel, shiftMonth, shortDay, WEEK_HEAD, weekdayIndex } from '@/lib/resumen';
import type { RecapDto, RecapList } from '@/lib/types';
import { Dialog } from './Dialog';
import { IconChevron } from './icons';

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="min-w-0 flex-1 rounded-[var(--rc)] bg-surface px-1 py-2 text-center">
      <p className="m-0 text-[20px] leading-none font-bold tabular-nums">{value}</p>
      <p className="m-0 mt-1 truncate text-[11px] text-muted">{label}</p>
    </div>
  );
}

function MonthGrid({ data }: { data: RecapDto }) {
  const lead = weekdayIndex(data.days[0].day);
  const peak = Math.max(1, ...data.days.map((d) => d.done + d.events + d.songs));
  return (
    <div>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-faint">
        {WEEK_HEAD.map((h) => (
          <span key={h}>{h}</span>
        ))}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {Array.from({ length: lead }, (_, i) => (
          <span key={`b${i}`} />
        ))}
        {data.days.map((d) => {
          const score = d.done + d.events + d.songs;
          const parts = [d.done > 0 ? `${d.done} hechas` : '', d.events > 0 ? `${d.events} eventos` : '', d.songs > 0 ? `${d.songs} canciones` : ''].filter(Boolean);
          return (
            <span
              key={d.day}
              title={parts.length > 0 ? `${shortDay(d.day)}: ${parts.join(', ')}` : shortDay(d.day)}
              className="relative grid h-10 place-items-center rounded-md border border-line text-[12px] tabular-nums"
              style={score > 0 ? { background: `color-mix(in srgb, var(--fg) ${Math.round(10 + (score / peak) * 62)}%, var(--bg))`, color: score / peak > 0.55 ? 'var(--bg)' : undefined, borderColor: 'transparent' } : undefined}
            >
              {dayNumber(d.day)}
              {score > 0 && <span className="absolute right-1 bottom-0.5 text-[9.5px] leading-none font-semibold opacity-80">{score}</span>}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function GoalBlock({ list }: { list: RecapList }) {
  const total = list.doneTotal + list.pending.filter((p) => !p.later).length;
  return (
    <section className="mt-5">
      <h3 className="m-0 flex items-center gap-2 text-[14px] font-semibold">
        <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ background: list.color }} />
        {list.name}
        <span className="ml-auto text-[12.5px] font-normal text-muted tabular-nums">
          {list.summary ? `${list.doneTotal} hechos` : `${list.doneTotal}/${total}`}
        </span>
      </h3>
      {list.summary ? null : (
        <ul className="m-0 mt-2 flex list-none flex-col gap-1.5 p-0">
          {list.done.map((it) => (
            <li key={`d${it.id}`} className="flex items-start gap-2 text-[14px] leading-snug">
              <span aria-label="Hecha" className="mt-px w-4 flex-none text-center font-bold" style={{ color: list.color }}>
                ✓
              </span>
              <span className="min-w-0 flex-1">{it.body}</span>
              {it.day && <span className="flex-none text-[12px] text-faint tabular-nums">{shortDay(it.day)}</span>}
            </li>
          ))}
          {list.pending.map((it) => (
            <li key={`p${it.id}`} className={`flex items-start gap-2 text-[14px] leading-snug ${it.later ? '' : 'text-muted'}`}>
              <span aria-label={it.later ? 'Hecha después' : 'Pendiente'} className={`mt-px w-4 flex-none text-center font-bold ${it.later ? 'text-faint' : 'text-[#D4533B]'}`}>
                {it.later ? '✓' : '✗'}
              </span>
              <span className="min-w-0 flex-1">{it.body}</span>
              {it.later && it.day && <span className="flex-none text-[12px] text-faint">hecha {shortDay(it.day)}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function ResumenDialog({ onClose }: { onClose: () => void }) {
  const [month, setMonth] = useState<string | undefined>(undefined);
  const [data, setData] = useState<RecapDto | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setFailed(false);
    fetchResumen(month)
      .then((next) => live && setData(next))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [month, attempt]);

  const go = (delta: number) => data && setMonth(shiftMonth(data.month, delta));
  const nav = 'grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-surface disabled:opacity-30';
  const stale = data !== null && month !== undefined && data.month !== month;
  const nothing = data !== null && data.totals.done + data.totals.pending + data.totals.events + data.totals.songs + data.totals.entries === 0;

  return (
    <Dialog title="Resumen del mes" onClose={onClose} wide>
      <div className="flex items-center justify-between">
        <button type="button" className={nav} aria-label="Mes anterior" disabled={!data || stale || data.month <= data.first} onClick={() => go(-1)}>
          <IconChevron width={18} height={18} className="rotate-180" />
        </button>
        <p className="m-0 text-[17px] font-bold tracking-tight" aria-live="polite">
          {data ? capital(monthLabel(data.month)) : month ? capital(monthLabel(month)) : 'Cargando…'}
        </p>
        <button type="button" className={nav} aria-label="Mes siguiente" disabled={!data || stale || data.month >= data.last} onClick={() => go(1)}>
          <IconChevron width={18} height={18} />
        </button>
      </div>
      {failed ? (
        <p className="m-0 mt-4 text-[14px] text-muted">
          No se pudo cargar el resumen.{' '}
          <button type="button" className="underline underline-offset-2" onClick={() => setAttempt((n) => n + 1)}>
            Reintentar
          </button>
        </p>
      ) : data === null ? (
        <p className="m-0 mt-4 text-[14px] text-faint">Cargando…</p>
      ) : (
        <div className={stale ? 'opacity-50 transition-opacity' : 'transition-opacity'}>
          <div className="mt-3 flex gap-2">
            <Stat value={data.totals.done} label="Hechas" />
            <Stat value={data.totals.pending} label="Pendientes" />
            <Stat value={data.totals.events} label="Eventos" />
            <Stat value={data.totals.songs} label="Canciones" />
          </div>
          {nothing ? (
            <p className="m-0 mt-5 text-[14px] text-muted">No hay nada registrado en este mes.</p>
          ) : (
            <>
              <div className="mt-5">
                <MonthGrid data={data} />
              </div>
              {data.lists.map((l) => (
                <GoalBlock key={l.key} list={l} />
              ))}
              {data.events.length > 0 && (
                <section className="mt-5">
                  <h3 className="m-0 text-[14px] font-semibold">Eventos</h3>
                  <ul className="m-0 mt-2 flex list-none flex-col gap-1.5 p-0">
                    {data.events.map((e) => (
                      <li key={e.id} className="flex items-start gap-2 text-[14px] leading-snug">
                        <span className="w-14 flex-none text-[12.5px] text-muted tabular-nums">{shortDay(e.day)}</span>
                        <span className="min-w-0 flex-1">{e.title}</span>
                        {e.time && <span className="flex-none text-[12px] text-faint tabular-nums">{e.time}</span>}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {data.songs.length > 0 && (
                <section className="mt-5">
                  <h3 className="m-0 text-[14px] font-semibold">Música nueva</h3>
                  <ul className="m-0 mt-2 flex list-none flex-col gap-1.5 p-0">
                    {data.songs.map((s) => (
                      <li key={s.id} className="flex items-start gap-2 text-[14px] leading-snug">
                        <span className="w-14 flex-none text-[12.5px] text-muted tabular-nums">{shortDay(s.day)}</span>
                        <span className="min-w-0 flex-1">{s.title}</span>
                        {s.hasAudio && <span className="flex-none text-[12px] text-faint">con audio</span>}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {data.totals.entries > 0 && <p className="m-0 mt-5 text-[13px] text-muted">{data.totals.entries === 1 ? '1 entrada escrita en diarios.' : `${data.totals.entries} entradas escritas en diarios.`}</p>}
            </>
          )}
        </div>
      )}
    </Dialog>
  );
}
