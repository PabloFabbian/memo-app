import { SONG_RATING_MAX } from '@/lib/song';

export function Rating({ value, onChange, disabled = false }: { value: number; onChange: (next: number) => void; disabled?: boolean }) {
  return (
    <div role="group" aria-label="Calificación" className="rate">
      {Array.from({ length: SONG_RATING_MAX }, (_, i) => {
        const n = i + 1;
        return (
          <button key={n} type="button" className="rate-n" data-on={n === value || undefined} aria-pressed={value === n} aria-label={`${n} de ${SONG_RATING_MAX}`} disabled={disabled} onClick={() => onChange(value === n ? 0 : n)}>
            {n}
          </button>
        );
      })}
    </div>
  );
}
