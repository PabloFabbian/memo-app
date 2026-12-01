'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import * as api from '@/lib/client/api';
import { daysBetween, dayLabel, formatCount, formatDelta, METRIC_UNIT, niceTicks, PLATFORMS, PLATFORM_NAME, seriesOf, summarize, unitOf, type Platform } from '@/lib/redes';
import { dayKey } from '@/lib/time';
import type { MetricDto } from '@/lib/types';
import { IconTrash } from './icons';

interface MetricsProps {
  online: boolean;
  now: Date;
  onToast: (message: string, undo?: () => void) => void;
}

const panel = 'flex min-w-0 flex-col gap-4 rounded-[var(--r)] border border-line p-5 md:p-6';
const heading = 'text-[17px] leading-tight font-bold tracking-tight';
const lineColor = 'color-mix(in srgb, var(--a) 78%, var(--deep-base))';
const HEIGHT = 132;
const PAD = { top: 12, right: 14, bottom: 24, left: 42 };
const HISTORY = 30;

function Arrow({ up }: { up: boolean }) {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" className="flex-none" style={up ? undefined : { transform: 'rotate(180deg)' }}>
      <path d="M5 1.5 9 8.5H1z" fill="currentColor" />
    </svg>
  );
}

function Trend({ series, platform, today }: { series: MetricDto[]; platform: Platform; today: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  const [hot, setHot] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => setWidth(Math.max(200, Math.round(el.clientWidth)));
    read();
    const watcher = new ResizeObserver(read);
    watcher.observe(el);
    return () => watcher.disconnect();
  }, []);

  const chart = useMemo(() => {
    const values = series.map((p) => p.value);
    const ticks = niceTicks(Math.min(...values), Math.max(...values));
    const lo = ticks[0];
    const hi = ticks[ticks.length - 1];
    const innerW = width - PAD.left - PAD.right;
    const innerH = HEIGHT - PAD.top - PAD.bottom;
    const span = daysBetween(series[0].day, series[series.length - 1].day);
    const x = (day: string) => PAD.left + (span === 0 ? innerW / 2 : (daysBetween(series[0].day, day) / span) * innerW);
    const y = (value: number) => PAD.top + innerH - ((value - lo) / (hi - lo)) * innerH;
    const points = series.map((p) => ({ ...p, x: x(p.day), y: y(p.value) }));
    const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    const base = PAD.top + innerH;
    const area = points.length > 1 ? `${line} L${points[points.length - 1].x.toFixed(1)} ${base} L${points[0].x.toFixed(1)} ${base} Z` : '';
    return { ticks, y, points, line, area, base };
  }, [series, width]);

  const nearest = (clientX: number): number => {
    const rect = box.current?.getBoundingClientRect();
    if (!rect) return chart.points.length - 1;
    const at = clientX - rect.left;
    let best = 0;
    for (let i = 1; i < chart.points.length; i += 1) if (Math.abs(chart.points[i].x - at) < Math.abs(chart.points[best].x - at)) best = i;
    return best;
  };

  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const last = chart.points.length - 1;
    if (e.key === 'ArrowLeft') setHot((h) => Math.max(0, (h ?? last) - 1));
    else if (e.key === 'ArrowRight') setHot((h) => Math.min(last, (h ?? last) + 1));
    else if (e.key === 'Home') setHot(0);
    else if (e.key === 'End') setHot(last);
    else if (e.key === 'Escape') setHot(null);
    else return;
    e.preventDefault();
  };

  const end = chart.points[chart.points.length - 1];
  const focus = hot !== null ? chart.points[hot] : null;
  const first = chart.points[0];
  const name = `${METRIC_UNIT[platform].many} de ${PLATFORM_NAME[platform]}`;
  const tipLeft = focus ? Math.min(Math.max(focus.x, 64), width - 64) : 0;

  return (
    <div
      ref={box}
      role="group"
      tabIndex={0}
      aria-roledescription="gráfico"
      aria-label={`Evolución de ${name}`}
      className="relative touch-pan-y rounded-[var(--rc)] select-none"
      style={{ height: HEIGHT }}
      onPointerMove={(e: PointerEvent<HTMLDivElement>) => setHot(nearest(e.clientX))}
      onPointerDown={(e: PointerEvent<HTMLDivElement>) => setHot(nearest(e.clientX))}
      onPointerLeave={(e: PointerEvent<HTMLDivElement>) => {
        if (e.pointerType === 'mouse') setHot(null);
      }}
      onFocus={(e) => {
        if (e.currentTarget.matches(':focus-visible')) setHot(chart.points.length - 1);
      }}
      onBlur={() => setHot(null)}
      onKeyDown={key}
    >
      <svg width={width} height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} aria-hidden="true" className="block overflow-visible">
        {chart.ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={width - PAD.right} y1={chart.y(t)} y2={chart.y(t)} stroke="var(--line)" strokeWidth="1" />
            <text x={PAD.left - 8} y={chart.y(t)} dy="0.35em" textAnchor="end" fontSize="11" fill="var(--muted)">
              {formatCount(t)}
            </text>
          </g>
        ))}
        <text x={first.x} y={HEIGHT - 6} textAnchor={chart.points.length > 1 ? 'start' : 'middle'} fontSize="11" fill="var(--muted)">
          {dayLabel(first.day, today)}
        </text>
        {chart.points.length > 1 && (
          <text x={end.x} y={HEIGHT - 6} textAnchor="end" fontSize="11" fill="var(--muted)">
            {dayLabel(end.day, today)}
          </text>
        )}
        {chart.area && <path d={chart.area} style={{ fill: 'color-mix(in srgb, var(--a) 12%, transparent)' }} />}
        {chart.points.length > 1 && <path d={chart.line} fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ stroke: lineColor }} />}
        {focus && <line x1={focus.x} x2={focus.x} y1={PAD.top} y2={chart.base} stroke="var(--line-strong)" strokeWidth="1" />}
        <circle cx={end.x} cy={end.y} r="6" fill="var(--bg)" />
        <circle cx={end.x} cy={end.y} r="4" style={{ fill: lineColor }} />
        {focus && focus !== end && (
          <>
            <circle cx={focus.x} cy={focus.y} r="6" fill="var(--bg)" />
            <circle cx={focus.x} cy={focus.y} r="4" style={{ fill: lineColor }} />
          </>
        )}
      </svg>
      {focus && (
        <div
          className="pointer-events-none absolute z-10 rounded-lg border border-line-strong bg-bg px-3 py-2 whitespace-nowrap shadow-lg"
          style={{ left: tipLeft, top: focus.y < 56 ? focus.y + 14 : focus.y - 14, transform: `translate(-50%, ${focus.y < 56 ? '0' : '-100%'})` }}
        >
          <div className="flex items-center gap-2">
            <span aria-hidden="true" className="h-0.5 w-3 rounded-full" style={{ background: lineColor }} />
            <span className="text-[15px] leading-none font-bold">{formatCount(focus.value)}</span>
            <span className="text-[13px] leading-none text-muted">{unitOf(platform, focus.value)}</span>
          </div>
          <div className="pt-1 text-[12px] leading-none text-muted">{dayLabel(focus.day, today)}</div>
        </div>
      )}
      <span className="sr-only" aria-live="polite">
        {focus ? `${dayLabel(focus.day, today)}: ${formatCount(focus.value)} ${unitOf(platform, focus.value)}` : ''}
      </span>
    </div>
  );
}

function parseCount(raw: string): number | null {
  const digits = raw.replace(/[.\s]/g, '');
  return /^\d{1,10}$/.test(digits) ? Number(digits) : null;
}

interface CardProps {
  platform: Platform;
  series: MetricDto[];
  today: string;
  online: boolean;
  onRecord: (platform: Platform, value: number, day: string) => Promise<boolean>;
  onRemove: (point: MetricDto) => void;
}

function MetricCard({ platform, series, today, online, onRecord, onRemove }: CardProps) {
  const [value, setValue] = useState('');
  const [day, setDay] = useState(today);
  const [busy, setBusy] = useState(false);
  const summary = summarize(series);
  const unit = METRIC_UNIT[platform];
  const parsed = parseCount(value);
  const history = series.slice(-HISTORY).reverse();

  const submit = async () => {
    if (parsed === null || busy || !online) return;
    setBusy(true);
    const ok = await onRecord(platform, parsed, day);
    setBusy(false);
    if (ok) setValue('');
  };

  return (
    <section aria-label={PLATFORM_NAME[platform]} className={panel}>
      <div className="flex flex-col gap-1">
        <h2 className={heading}>{PLATFORM_NAME[platform]}</h2>
        <span className="text-[13px] text-muted">
          {unit.many[0].toUpperCase()}
          {unit.many.slice(1)} · {series.length} {series.length === 1 ? 'registro' : 'registros'}
        </span>
      </div>

      {summary.latest ? (
        <div className="flex flex-col gap-1.5">
          <span className="text-[44px] leading-none font-bold tracking-[-0.045em]" data-testid={`metric-${platform}`}>
            {formatCount(summary.latest.value)}
          </span>
          <span className="flex items-center gap-1.5 text-[14px] text-muted">
            {summary.delta !== null && summary.previous ? (
              <>
                {summary.delta !== 0 && <Arrow up={summary.delta > 0} />}
                <span>{summary.delta === 0 ? `Sin cambios desde el ${dayLabel(summary.previous.day, today)}` : `${formatDelta(summary.delta)} desde el ${dayLabel(summary.previous.day, today)}`}</span>
              </>
            ) : (
              <span>Primer registro · {dayLabel(summary.latest.day, today)}</span>
            )}
          </span>
        </div>
      ) : (
        <p className="m-0 text-[14px] leading-snug text-faint">Todavía no registraste {unit.many}. Cargá el primer número y empieza la línea.</p>
      )}

      {series.length > 0 && <Trend series={series} platform={platform} today={today} />}

      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label className="flex min-w-0 flex-1 basis-32 flex-col gap-1">
          <span className="text-[13px] text-muted">{unit.field}</span>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            data-plain
            value={value}
            placeholder="0"
            aria-label={`${unit.field} en ${PLATFORM_NAME[platform]}`}
            onChange={(e) => setValue(e.target.value)}
            className="pillinput min-h-11 min-w-0 px-4 text-[16px]"
            style={{ borderRadius: 'var(--rc)' }}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[13px] text-muted">Fecha</span>
          <input
            type="date"
            value={day}
            max={today}
            required
            aria-label={`Fecha del registro de ${PLATFORM_NAME[platform]}`}
            onChange={(e) => setDay(e.target.value || today)}
            className="pillinput min-h-11 px-3 text-[14px]"
            style={{ borderRadius: 'var(--rc)' }}
          />
        </label>
        <button type="submit" className="btn-dark" disabled={parsed === null || busy || !online}>
          Registrar
        </button>
      </form>

      {series.length > 0 && (
        <details className="group border-t border-line pt-3">
          <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between gap-3 text-[14px] font-medium [&::-webkit-details-marker]:hidden">
            <span>Historial · {series.length}</span>
            <span aria-hidden="true" className="text-[13px] text-muted group-open:hidden">
              Ver
            </span>
            <span aria-hidden="true" className="hidden text-[13px] text-muted group-open:inline">
              Ocultar
            </span>
          </summary>
          <ol className="m-0 flex list-none flex-col p-0 pt-1">
            {history.map((point) => {
              const index = series.findIndex((s) => s.id === point.id);
              const before = index > 0 ? series[index - 1] : null;
              return (
                <li key={point.id} className="flex items-center gap-3 border-b border-line py-1.5 last:border-b-0">
                  <span className="min-w-0 flex-1 text-[14px] text-muted">{dayLabel(point.day, today)}</span>
                  <span className="text-[15px] font-medium tabular-nums">{formatCount(point.value)}</span>
                  <span className="w-14 text-right text-[13px] text-muted tabular-nums">{before ? formatDelta(point.value - before.value) : ''}</span>
                  <button
                    type="button"
                    aria-label={`Borrar el registro del ${dayLabel(point.day, today)}`}
                    title="Borrar"
                    disabled={!online}
                    onClick={() => onRemove(point)}
                    className="grid h-9 w-9 flex-none place-items-center rounded-full text-faint hover:bg-surface hover:text-fg disabled:opacity-40"
                  >
                    <IconTrash width={16} height={16} />
                  </button>
                </li>
              );
            })}
          </ol>
          {series.length > HISTORY && <p className="m-0 pt-2 text-[12px] text-faint">Se muestran los últimos {HISTORY}.</p>}
        </details>
      )}
    </section>
  );
}

export function Metrics({ online, now, onToast }: MetricsProps) {
  const [metrics, setMetrics] = useState<MetricDto[] | null>(null);
  const [failed, setFailed] = useState(false);
  const alive = useRef(true);
  const today = dayKey(now);

  const load = useCallback(async () => {
    try {
      const list = await api.fetchMetrics();
      if (!alive.current) return;
      setMetrics(list);
      setFailed(false);
    } catch {
      if (alive.current) setFailed(true);
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    void load();
    return () => {
      alive.current = false;
    };
  }, [load, online]);

  const record = useCallback(
    async (platform: Platform, value: number, day: string): Promise<boolean> => {
      const existed = (metrics ?? []).some((m) => m.platform === platform && m.day === day);
      try {
        const list = await api.postMetric({ platform, value, day });
        if (alive.current) setMetrics(list);
        onToast(existed ? 'Registro actualizado.' : 'Registro guardado.');
        return true;
      } catch {
        onToast('No se pudo guardar el registro.');
        return false;
      }
    },
    [metrics, onToast],
  );

  const remove = async (point: MetricDto) => {
    try {
      const list = await api.removeMetric(point.id);
      if (alive.current) setMetrics(list);
      onToast('Registro borrado.', () => void record(point.platform, point.value, point.day));
    } catch {
      onToast('No se pudo borrar el registro.');
    }
  };

  if (metrics === null) {
    return failed ? (
      <div className="flex flex-col items-center gap-3 rounded-[var(--r)] border border-dashed border-line-strong px-5 py-8 text-center text-[14px] text-muted">
        No se pudieron cargar las métricas.
        <button type="button" className="btn-line" onClick={() => void load()}>
          Reintentar
        </button>
      </div>
    ) : (
      <p className="py-8 text-center text-[14px] text-faint">Cargando…</p>
    );
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-3">
      {PLATFORMS.map((platform) => (
        <MetricCard key={platform} platform={platform} series={seriesOf(metrics, platform)} today={today} online={online} onRecord={record} onRemove={(point) => void remove(point)} />
      ))}
    </div>
  );
}
