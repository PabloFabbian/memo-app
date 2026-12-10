import { query } from './db';
import { cleanHabitName, HABIT_BACK_DAYS, HABIT_SETTING, habitDays, habitWindow, parseStoredHabit, type HabitDto, type HabitMode, type LiveCounts, type StoredHabit } from './habit';
import { dayKey, isDayKey, shiftDay } from './time';

async function readStored(): Promise<StoredHabit | null> {
  const rows = await query('SELECT value FROM settings WHERE key = $1', [HABIT_SETTING]);
  return parseStoredHabit(rows[0] ? String(rows[0].value) : null);
}

async function writeStored(stored: StoredHabit | null): Promise<void> {
  if (stored === null) {
    await query('DELETE FROM settings WHERE key = $1', [HABIT_SETTING]);
    return;
  }
  await query('INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value', [HABIT_SETTING, JSON.stringify(stored)]);
}

async function render(stored: StoredHabit | null): Promise<HabitDto | null> {
  if (!stored) return null;
  const rows = await query(
    `SELECT to_char(day, 'YYYY-MM-DD') AS day, count(*)::int AS total, count(done_at)::int AS done
     FROM goal_picks WHERE day >= $1::date AND day <= $2::date GROUP BY day`,
    [stored.start, shiftDay(stored.start, 20)],
  );
  const counts = new Map<string, LiveCounts>(rows.map((r) => [String(r.day), { total: Number(r.total), done: Number(r.done) }]));
  return { start: stored.start, name: stored.name, mode: stored.mode, days: habitDays(stored, counts) };
}

export async function loadHabit(): Promise<HabitDto | null> {
  return render(await readStored());
}

export interface HabitInput {
  start: unknown;
  name?: unknown;
  mode?: unknown;
}

export class HabitError extends Error {
  constructor(public field: string) {
    super(field);
  }
}

export async function saveHabit(input: HabitInput, now: Date = new Date()): Promise<HabitDto | null> {
  if (input.start === null) {
    await writeStored(null);
    return null;
  }
  const today = dayKey(now);
  if (!isDayKey(input.start) || input.start > today || input.start < shiftDay(today, -HABIT_BACK_DAYS)) throw new HabitError('start');
  const name = cleanHabitName(input.name);
  if (name === null) throw new HabitError('name');
  if (input.mode !== undefined && input.mode !== 'goals' && input.mode !== 'manual') throw new HabitError('mode');
  const previous = await readStored();
  const mode: HabitMode = input.mode === 'manual' ? 'manual' : input.mode === 'goals' ? 'goals' : (previous?.mode ?? 'goals');
  const window = new Set(habitWindow(input.start));
  const marks = (previous?.marks ?? []).filter((m) => window.has(m));
  const stored: StoredHabit = { start: input.start, name: input.name === undefined && previous ? previous.name : name, mode, marks };
  await writeStored(stored);
  return render(stored);
}

export async function markHabitDay(day: unknown, marked: unknown, now: Date = new Date()): Promise<HabitDto | null> {
  const stored = await readStored();
  if (!stored) throw new HabitError('habit');
  if (!isDayKey(day) || typeof marked !== 'boolean') throw new HabitError('day');
  const window = habitWindow(stored.start);
  if (!window.includes(day) || day > dayKey(now)) throw new HabitError('day');
  const marks = new Set(stored.marks);
  if (marked) marks.add(day);
  else marks.delete(day);
  const next: StoredHabit = { ...stored, marks: [...marks].sort() };
  await writeStored(next);
  return render(next);
}
