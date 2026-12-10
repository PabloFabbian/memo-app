import { inkOn } from '@/lib/color';
import { DAYS_SHORT, toLocal } from '@/lib/time';

export function DateTile({ at, color }: { at: Date; color: string }) {
  const parts = toLocal(at);
  return (
    <div className="flex w-[52px] flex-none flex-col items-center overflow-hidden rounded-[var(--rc)] border border-line">
      <span className="w-full py-0.5 text-center text-[12px] font-bold tracking-[0.08em] uppercase" style={{ background: color, color: inkOn(color) }}>
        {DAYS_SHORT[parts.dow]}
      </span>
      <span className="pt-0.5 pb-1 text-[22px] leading-tight font-bold">{parts.d}</span>
    </div>
  );
}
