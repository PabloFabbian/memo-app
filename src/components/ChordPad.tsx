'use client';

import { useMemo, useState } from 'react';
import { readChord, type FretState } from '@/lib/chordName';
import { Dialog, primaryButton, quietButton } from './Dialog';

const STRINGS = ['Mi grave', 'La', 'Re', 'Sol', 'Si', 'Mi agudo'];
const ROWS = 5;
const BASE_MAX = 12;

const LEFT = 52;
const GAP = 36;
const TOP = 58;
const CELL = 46;
const WIDTH = LEFT + GAP * 5 + 44;
const HEIGHT = TOP + CELL * ROWS + 40;

const stringX = (i: number) => LEFT + GAP * i;
const rowY = (row: number) => TOP + CELL * row;

export function ChordPad({ onAdd, onClose }: { onAdd: (name: string) => void; onClose: () => void }) {
  const [frets, setFrets] = useState<FretState[]>([0, 0, 0, 0, 0, 0]);
  const [base, setBase] = useState(1);
  const reading = useMemo(() => readChord(frets), [frets]);
  const name = reading.name;
  const noteOf = (string: number) => reading.notes.find((n) => n.string === string)?.note ?? null;
  const rootNote = reading.parts[0]?.note ?? null;

  const put = (string: number, fret: number) => setFrets((cur) => cur.map((f, i) => (i === string ? (f === fret ? 0 : fret) : f)));
  const flip = (string: number) => setFrets((cur) => cur.map((f, i) => (i === string ? (f === null ? 0 : null) : f)));
  const clear = () => {
    setFrets([0, 0, 0, 0, 0, 0]);
    setBase(1);
  };
  const move = (delta: number) => {
    const next = Math.min(BASE_MAX, Math.max(1, base + delta));
    if (next === base) return;
    setFrets((cur) => cur.map((f) => (f !== null && f > 0 ? Math.min(f + (next - base), 24) : f)));
    setBase(next);
  };

  const submit = () => {
    if (!name) return;
    onAdd(name);
    onClose();
  };

  return (
    <Dialog title="Dibujar un acorde" onClose={onClose} wide>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2" aria-live="polite">
          <div className="flex items-baseline gap-3">
            <span className="text-[13px] font-medium text-muted">Acorde</span>
            <strong className={`text-[34px] leading-none tracking-[-0.03em] ${name ? '' : 'text-faint'}`}>{name ?? 'Sin nombre'}</strong>
          </div>
          {name ? (
            <>
              <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0" aria-label="Notas del acorde y su función">
                {reading.parts.map((part) => (
                  <li key={part.note} className="flex items-baseline gap-1.5 rounded-full border border-line px-2.5 py-1 text-[13px]">
                    <strong>{part.note}</strong>
                    <span className="text-muted">{part.label}</span>
                  </li>
                ))}
              </ul>
              {reading.also.length > 0 && <p className="m-0 text-[13px] text-muted">También se lee como {reading.also.join(' o ')}.</p>}
            </>
          ) : (
            <p className="m-0 text-[13px] text-muted">{reading.notes.length < 2 ? 'Marcá al menos dos notas distintas para que te diga el nombre.' : 'Con estas notas no encuentro un acorde conocido. Probá sacando o moviendo un dedo.'}</p>
          )}
        </div>

        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="mx-auto h-auto w-full max-w-[320px] touch-manipulation select-none" role="group" aria-label="Diagrama del mástil, seis cuerdas">
          {Array.from({ length: ROWS + 1 }, (_, r) => (
            <line key={`f${r}`} x1={stringX(0)} x2={stringX(5)} y1={rowY(r)} y2={rowY(r)} stroke={r === 0 && base === 1 ? 'var(--fg)' : 'var(--line-strong)'} strokeWidth={r === 0 && base === 1 ? 6 : 1.5} strokeLinecap="round" />
          ))}
          {Array.from({ length: 6 }, (_, s) => (
            <line key={`s${s}`} x1={stringX(s)} x2={stringX(s)} y1={rowY(0)} y2={rowY(ROWS)} stroke="var(--fg)" strokeWidth={1.4 + (5 - s) * 0.12} />
          ))}
          {base > 1 && (
            <text x={LEFT - 24} y={rowY(0) + CELL / 2 + 5} textAnchor="middle" fontSize="16" fontWeight="700" fill="var(--fg)">
              {base}
            </text>
          )}

          {Array.from({ length: ROWS }, (_, row) =>
            Array.from({ length: 6 }, (_, s) => {
              const fret = base + row;
              const on = frets[s] === fret;
              const cx = stringX(s);
              const cy = rowY(row) + CELL / 2;
              return (
                <g
                  key={`c${row}-${s}`}
                  role="button"
                  tabIndex={0}
                  aria-label={`${STRINGS[s]}, traste ${fret}${on ? ', marcado' : ''}`}
                  aria-pressed={on}
                  className="cursor-pointer outline-none [&:focus-visible>rect]:stroke-[var(--fg)]"
                  onClick={() => put(s, fret)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      put(s, fret);
                    }
                  }}
                >
                  <rect x={cx - GAP / 2} y={rowY(row)} width={GAP} height={CELL} fill="transparent" stroke="transparent" strokeWidth="2" rx="6" />
                  {on && <circle cx={cx} cy={cy} r={14} fill="var(--a, var(--fg))" stroke="var(--fg)" strokeWidth="1.5" />}
                </g>
              );
            }),
          )}

          {frets.map((_, s) => {
            const note = noteOf(s);
            return note ? (
              <text key={`n${s}`} x={stringX(s)} y={rowY(ROWS) + 26} textAnchor="middle" fontSize="15" fontWeight={note === rootNote ? 800 : 500} fill={note === rootNote ? 'var(--fg)' : 'var(--muted)'}>
                {note}
              </text>
            ) : null;
          })}

          {frets.map((state, s) => (
            <g
              key={`m${s}`}
              role="button"
              tabIndex={0}
              aria-label={`${STRINGS[s]}: ${state === null ? 'sin tocar' : 'al aire'}. Tocá para cambiar.`}
              className="cursor-pointer outline-none [&:focus-visible>rect]:stroke-[var(--fg)]"
              onClick={() => flip(s)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  flip(s);
                }
              }}
            >
              <rect x={stringX(s) - GAP / 2} y={8} width={GAP} height={TOP - 20} fill="transparent" stroke="transparent" strokeWidth="2" rx="6" />
              {state === null ? (
                <path d={`M${stringX(s) - 7} ${TOP - 38}l14 14m0 -14l-14 14`} stroke="var(--fg)" strokeWidth="2.2" strokeLinecap="round" />
              ) : state === 0 ? (
                <circle cx={stringX(s)} cy={TOP - 31} r={7} fill="none" stroke="var(--fg)" strokeWidth="2" />
              ) : null}
            </g>
          ))}
        </svg>

        <p className="m-0 text-center text-[13px] text-faint">Tocá los trastes para poner los dedos. Arriba de cada cuerda alternás entre al aire (○) y sin tocar (✕).</p>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[13px] font-medium text-muted">
            <span>Desde el traste</span>
            <button type="button" aria-label="Bajar de traste" className={quietButton} disabled={base <= 1} onClick={() => move(-1)}>
              −
            </button>
            <strong className="w-6 text-center text-[16px] text-fg">{base}</strong>
            <button type="button" aria-label="Subir de traste" className={quietButton} disabled={base >= BASE_MAX} onClick={() => move(1)}>
              +
            </button>
          </div>
          <button type="button" className={quietButton} onClick={clear}>
            Limpiar
          </button>
        </div>

        <div className="flex gap-2">
          <button type="button" className={`${primaryButton} flex-1`} disabled={!name} onClick={submit}>
            {name ? `Agregar ${name}` : 'Agregar acorde'}
          </button>
          <button type="button" className={quietButton} onClick={onClose}>
            Cancelar
          </button>
        </div>
      </div>
    </Dialog>
  );
}
