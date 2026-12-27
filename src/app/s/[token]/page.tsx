import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { APP_NAME } from '@/lib/config';
import { inkOn } from '@/lib/color';
import { bandLabel, bandHours, SEMANA_BANDS, SEMANA_DAY_LETTERS, SEMANA_DAY_NAMES, weekdayIndex } from '@/lib/semana';
import { publicBlocks } from '@/lib/semanaShare';
import { publicWeekFor } from '@/lib/semanaShareRepo';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Disponibilidad',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
  manifest: null,
};

const ROWS = `auto ${SEMANA_BANDS.map((b) => `${b.to - b.from}fr`).join(' ')} auto`;
const FREE_BG = 'color-mix(in srgb, #2FA866 22%, var(--bg))';

export default async function SharedWeek({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const week = await publicWeekFor(token);
  if (!week) notFound();
  const today = weekdayIndex(new Date());

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-6 px-5 py-8 md:py-12">
      <header className="flex flex-col gap-1">
        <h1 className="m-0 text-[28px] leading-tight font-bold tracking-tight md:text-[34px]">{week.title || 'Disponibilidad'}</h1>
        <p className="m-0 text-[14px] text-muted">Semana actual · horarios de Argentina (UTC-3)</p>
      </header>

      <div className="grid h-[460px] grid-cols-[34px_repeat(7,minmax(0,1fr))] gap-1.5 md:h-[560px] md:grid-cols-[84px_repeat(7,minmax(0,1fr))] md:gap-2.5" style={{ gridTemplateRows: ROWS }}>
        <span aria-hidden="true" />
        {SEMANA_DAY_LETTERS.map((letter, d) => (
          <span key={letter} className={`grid h-7 place-items-center rounded-full text-[13px] font-bold ${d === today ? 'bg-btn text-btn-fg' : 'text-muted'}`} style={{ gridColumn: d + 2, gridRow: 1 }}>
            <span className="md:hidden">{letter}</span>
            <span className="hidden md:inline">{SEMANA_DAY_NAMES[d]}</span>
          </span>
        ))}
        {SEMANA_BANDS.map((b, i) => (
          <div key={b.name} className="flex flex-col pt-1 leading-tight" style={{ gridColumn: 1, gridRow: i + 2 }}>
            <span className="text-[13px] font-bold md:hidden">{b.from}</span>
            <span className="text-[12px] text-muted md:hidden">{b.to === 24 ? '00' : b.to}</span>
            <span className="hidden text-[14px] font-bold md:block">{b.name}</span>
            <span className="hidden text-[12px] text-muted md:block">{bandLabel(i)}</span>
          </div>
        ))}
        {week.days.map((cells, d) =>
          publicBlocks(cells).map((block) => {
            const { cell } = block;
            const hours = Array.from({ length: block.span }, (_, k) => bandHours(block.from + k)).reduce((a, b) => a + b, 0);
            const text = cell.free ? 'Libre' : (cell.label ?? 'Ocupado');
            return (
              <div
                key={`${d}-${block.from}`}
                className="grid min-h-0 place-items-center overflow-hidden rounded-lg p-1 text-center text-[12px] leading-tight font-bold md:rounded-xl md:text-[14px]"
                style={{ gridColumn: d + 2, gridRow: `${block.from + 2} / span ${block.span}`, background: cell.free ? FREE_BG : (cell.color ?? 'var(--surface-2)'), color: cell.free ? 'var(--fg)' : cell.color ? inkOn(cell.color) : 'var(--muted)' }}
                title={`${SEMANA_DAY_NAMES[d]}, ${hours} h: ${text}`}
              >
                <span className="max-h-full max-w-full overflow-hidden text-ellipsis [writing-mode:vertical-rl] md:[writing-mode:horizontal-tb]">{text}</span>
              </div>
            );
          }),
        )}
        <span className="flex items-center pt-1 text-[12px] text-muted" style={{ gridColumn: 1, gridRow: SEMANA_BANDS.length + 2 }}>
          Libre
        </span>
        {week.freeHours.map((h, d) => (
          <span key={SEMANA_DAY_LETTERS[d]} className="grid place-items-center pt-1 text-[13px] font-bold" style={{ gridColumn: d + 2, gridRow: SEMANA_BANDS.length + 2 }}>
            {h} h
          </span>
        ))}
      </div>

      <footer className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-muted">
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="h-3 w-3 rounded-[4px]" style={{ background: FREE_BG }} />
          Libre
        </span>
        {!week.names && (
          <span className="flex items-center gap-2">
            <span aria-hidden="true" className="h-3 w-3 rounded-[4px] bg-surface-2" />
            Ocupado
          </span>
        )}
        <span className="ml-auto">Hecho con {APP_NAME}</span>
      </footer>
    </main>
  );
}
