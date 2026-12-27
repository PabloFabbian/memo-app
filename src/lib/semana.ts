import { cleanColor } from './gastos';
import { toLocal } from './time';

export const SEMANA_SETTING = 'semana';
export const SEMANA_DAYS = 7;
export const SEMANA_ACTIVITY_LIMIT = 8;
export const SEMANA_NAME_MAX = 20;
export const SEMANA_COLORS = ['#7BAF1E', '#E8833A', '#7E5BEF', '#12A38F', '#1FA7D8', '#EE5A47', '#DB4F96', '#E0A100', '#4F6D8F', '#6B7280'] as const;

export const SEMANA_BANDS = [
  { name: 'Mañana', from: 9, to: 12 },
  { name: 'Tarde', from: 12, to: 16 },
  { name: 'Noche', from: 16, to: 20 },
  { name: 'Cierre', from: 20, to: 24 },
] as const;

export const SEMANA_BAND_COUNT = SEMANA_BANDS.length;
export const SEMANA_DAY_LETTERS = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sa', 'Do'] as const;
export const SEMANA_DAY_NAMES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'] as const;
export const EMPTY_CELL = '.';

export interface SemanaActivity {
  id: string;
  name: string;
  color: string;
}

export interface SemanaDto {
  activities: SemanaActivity[];
  grid: string[];
}

export interface SemanaBlock {
  from: number;
  span: number;
  id: string;
}

export const DEFAULT_ACTIVITIES: SemanaActivity[] = [
  { id: 'a', name: 'Proyecto', color: '#7BAF1E' },
  { id: 'b', name: 'Estudio', color: '#E8833A' },
  { id: 'c', name: 'Reunión', color: '#7E5BEF' },
  { id: 'd', name: 'Gym', color: '#12A38F' },
  { id: 'e', name: 'Ocio', color: '#EE5A47' },
];

export const emptyGrid = (): string[] => Array.from({ length: SEMANA_DAYS }, () => EMPTY_CELL.repeat(SEMANA_BAND_COUNT));

export const defaultSemana = (): SemanaDto => ({ activities: DEFAULT_ACTIVITIES.map((a) => ({ ...a })), grid: emptyGrid() });

export function cleanActivityName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.trim().replace(/\s+/g, ' ');
  return name.length > 0 && name.length <= SEMANA_NAME_MAX ? name : null;
}

export function cleanActivities(value: unknown): SemanaActivity[] | null {
  if (!Array.isArray(value) || value.length > SEMANA_ACTIVITY_LIMIT) return null;
  const seen = new Set<string>();
  const out: SemanaActivity[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') return null;
    const { id, name, color } = raw as Record<string, unknown>;
    const clean = cleanActivityName(name);
    const tint = cleanColor(color);
    if (typeof id !== 'string' || !/^[a-z]$/.test(id) || seen.has(id) || clean === null || tint === null || tint === '') return null;
    seen.add(id);
    out.push({ id, name: clean, color: tint });
  }
  return out;
}

export function cleanGrid(value: unknown, activities: SemanaActivity[]): string[] | null {
  if (!Array.isArray(value) || value.length !== SEMANA_DAYS) return null;
  const known = new Set(activities.map((a) => a.id));
  const out: string[] = [];
  for (const row of value) {
    if (typeof row !== 'string' || row.length !== SEMANA_BAND_COUNT) return null;
    out.push([...row].map((c) => (known.has(c) ? c : EMPTY_CELL)).join(''));
  }
  return out;
}

export function parseStoredSemana(raw: string | null): SemanaDto {
  if (!raw) return defaultSemana();
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    const activities = cleanActivities(value.activities);
    const grid = activities ? cleanGrid(value.grid, activities) : null;
    return activities && grid ? { activities, grid } : defaultSemana();
  } catch {
    return defaultSemana();
  }
}

export function nextActivityId(activities: SemanaActivity[]): string | null {
  const used = new Set(activities.map((a) => a.id));
  for (let i = 0; i < 26; i += 1) {
    const id = String.fromCharCode(97 + i);
    if (!used.has(id)) return id;
  }
  return null;
}

export function dayBlocks(row: string): SemanaBlock[] {
  const out: SemanaBlock[] = [];
  for (let b = 0; b < row.length; ) {
    const id = row[b];
    let span = 1;
    while (id !== EMPTY_CELL && b + span < row.length && row[b + span] === id) span += 1;
    out.push({ from: b, span, id });
    b += span;
  }
  return out;
}

export const SEMANA_WEEK_HOURS = SEMANA_DAYS * SEMANA_BANDS.reduce((sum, b) => sum + b.to - b.from, 0);

export const bandHours = (band: number): number => SEMANA_BANDS[band].to - SEMANA_BANDS[band].from;

export function activityHours(grid: string[], id: string): number {
  let total = 0;
  for (const row of grid) for (let b = 0; b < row.length; b += 1) if (row[b] === id) total += bandHours(b);
  return total;
}

export function plannedHours(grid: string[]): number {
  let total = 0;
  for (const row of grid) for (let b = 0; b < row.length; b += 1) if (row[b] !== EMPTY_CELL) total += bandHours(b);
  return total;
}

export function dayHours(row: string): number {
  let total = 0;
  for (let b = 0; b < row.length; b += 1) if (row[b] !== EMPTY_CELL) total += bandHours(b);
  return total;
}

export function setCell(grid: string[], day: number, band: number, id: string): string[] {
  const row = grid[day];
  if (!row || band < 0 || band >= row.length || row[band] === id) return grid;
  return grid.map((r, i) => (i === day ? `${r.slice(0, band)}${id}${r.slice(band + 1)}` : r));
}

export const paintCell = (grid: string[], day: number, band: number, id: string): string[] => setCell(grid, day, band, grid[day]?.[band] === id ? EMPTY_CELL : id);

export function dropActivity(grid: string[], id: string): string[] {
  return grid.map((row) => [...row].map((c) => (c === id ? EMPTY_CELL : c)).join(''));
}

export const weekdayIndex = (date: Date): number => (toLocal(date).dow + 6) % 7;

const hourOf = (date: Date): number => {
  const p = toLocal(date);
  return p.hh + p.mm / 60;
};

export function bandAt(date: Date): number | null {
  const hour = hourOf(date);
  const index = SEMANA_BANDS.findIndex((b) => hour >= b.from && hour < b.to);
  return index === -1 ? null : index;
}

export const bandLabel = (band: number): string => `${SEMANA_BANDS[band].from} a ${SEMANA_BANDS[band].to === 24 ? '00' : SEMANA_BANDS[band].to}`;

export function semanaSummary(data: SemanaDto): string {
  const hours = plannedHours(data.grid);
  return hours === 0 ? 'Todavía no pintaste nada' : `${hours} h planificadas`;
}

export const blockRange = (block: SemanaBlock): string => {
  const end = SEMANA_BANDS[block.from + block.span - 1].to;
  return `${SEMANA_BANDS[block.from].from} a ${end === 24 ? '00' : end}`;
};
