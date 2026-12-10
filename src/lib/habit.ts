import { isDayKey, shiftDay } from './time';

export const HABIT_DAYS = 21;
export const HABIT_SETTING = 'habit';
export const HABIT_NAME_MAX = 40;
export const HABIT_BACK_DAYS = 400;

export type HabitMode = 'goals' | 'manual';
export type HabitState = 'done' | 'missed' | 'today' | 'future';

export interface StoredHabit {
  start: string;
  name: string;
  mode: HabitMode;
  marks: string[];
}

export interface HabitDayDto {
  day: string;
  total: number;
  done: number;
  marked: boolean;
}

export interface HabitDto {
  start: string;
  name: string;
  mode: HabitMode;
  days: HabitDayDto[];
}

export interface HabitCell {
  day: string;
  n: number;
  state: HabitState;
}

export interface HabitView {
  cells: HabitCell[];
  count: number;
  broken: boolean;
  complete: boolean;
  over: boolean;
  todayIndex: number | null;
}

export interface LiveCounts {
  total: number;
  done: number;
}

export function habitWindow(start: string): string[] {
  return Array.from({ length: HABIT_DAYS }, (_, i) => shiftDay(start, i));
}

export function cleanHabitName(value: unknown): string | null {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') return null;
  const name = value.trim().replace(/\s+/g, ' ');
  return name.length <= HABIT_NAME_MAX ? name : null;
}

export function parseStoredHabit(raw: string | null): StoredHabit | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object') return null;
    const o = value as Record<string, unknown>;
    if (!isDayKey(o.start)) return null;
    const window = new Set(habitWindow(o.start));
    const marks = Array.isArray(o.marks) ? o.marks.filter((m): m is string => isDayKey(m) && window.has(m)) : [];
    return { start: o.start, name: cleanHabitName(o.name) ?? '', mode: o.mode === 'manual' ? 'manual' : 'goals', marks: [...new Set(marks)].sort() };
  } catch {
    return null;
  }
}

export function habitDays(stored: StoredHabit, counts: ReadonlyMap<string, LiveCounts>): HabitDayDto[] {
  const marks = new Set(stored.marks);
  return habitWindow(stored.start).map((day) => ({ day, total: counts.get(day)?.total ?? 0, done: counts.get(day)?.done ?? 0, marked: marks.has(day) }));
}

function isComplete(mode: HabitMode, day: HabitDayDto, live: LiveCounts | null): boolean {
  if (mode === 'manual') return day.marked;
  const total = live ? live.total : day.total;
  const done = live ? live.done : day.done;
  return total > 0 && done >= total;
}

export function habitView(habit: HabitDto, today: string, live: LiveCounts | null = null): HabitView {
  const cells: HabitCell[] = habit.days.map((d, i) => {
    const complete = isComplete(habit.mode, d, d.day === today ? live : null);
    const state: HabitState = d.day > today ? 'future' : complete ? 'done' : d.day === today ? 'today' : 'missed';
    return { day: d.day, n: i + 1, state };
  });
  const count = cells.filter((c) => c.state === 'done').length;
  const todayIndex = cells.findIndex((c) => c.day === today);
  return {
    cells,
    count,
    broken: cells.some((c) => c.state === 'missed'),
    complete: count === HABIT_DAYS,
    over: today > (cells[cells.length - 1]?.day ?? today),
    todayIndex: todayIndex === -1 ? null : todayIndex,
  };
}

export function habitSummary(habit: HabitDto, view: HabitView): string {
  const label = habit.name === '' ? 'Hábito de 21 días' : `Hábito de 21 días: ${habit.name}`;
  if (view.complete) return `${label} · ¡hábito creado!`;
  if (view.broken) return `${label} · ${view.count} de ${HABIT_DAYS} · se cortó, hay que reiniciar`;
  if (view.over) return `${label} · ${view.count} de ${HABIT_DAYS}`;
  return `${label} · ${view.count} de ${HABIT_DAYS} días cumplidos`;
}
