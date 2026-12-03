import { SONG_RATING_MAX } from '@/lib/song';
import { IconStar } from './icons';

export function Stars({ value, onChange, disabled = false }: { value: number; onChange: (next: number) => void; disabled?: boolean }) {
  return (
    <div role="group" aria-label="Calificación" className="flex items-center">
      {Array.from({ length: SONG_RATING_MAX }, (_, i) => {
        const n = i + 1;
        const on = n <= value;
        return (
          <button key={n} type="button" className={`star ${on ? 'ink' : ''}`} data-on={on || undefined} aria-pressed={value === n} aria-label={`${n} de ${SONG_RATING_MAX}`} disabled={disabled} onClick={() => onChange(value === n ? 0 : n)}>
            <IconStar width={22} height={22} fill={on ? 'currentColor' : 'none'} />
          </button>
        );
      })}
    </div>
  );
}
