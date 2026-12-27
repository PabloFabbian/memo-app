import { query } from './db';
import { cleanActivities, cleanGrid, parseStoredSemana, SEMANA_SETTING, type SemanaDto } from './semana';

export class SemanaError extends Error {
  constructor(public field: string) {
    super(field);
  }
}

export async function loadSemana(): Promise<SemanaDto> {
  const rows = await query('SELECT value FROM settings WHERE key = $1', [SEMANA_SETTING]);
  return parseStoredSemana(rows[0] ? String(rows[0].value) : null);
}

export async function saveSemana(input: Record<string, unknown>): Promise<SemanaDto> {
  const current = await loadSemana();
  let activities = current.activities;
  if (input.activities !== undefined) {
    const clean = cleanActivities(input.activities);
    if (!clean) throw new SemanaError('activities');
    activities = clean;
  }
  const grid = input.grid === undefined ? current.grid : cleanGrid(input.grid, activities);
  if (!grid) throw new SemanaError('grid');
  const next: SemanaDto = { activities, grid: cleanGrid(grid, activities) ?? current.grid };
  await query('INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value', [SEMANA_SETTING, JSON.stringify(next)]);
  return next;
}
