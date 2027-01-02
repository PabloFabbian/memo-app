import type { FolderDto } from './types';

export interface QuickSection {
  id: number | null;
  name: string;
  color: string;
}

const GOALS = ['diarios', 'semanales', 'mensuales', 'anuales', 'materiales', 'sociales', 'extras'];
const SKIP = new Set(['objetivos', 'musica', 'semana']);
export const AUTO_COLOR = '#8A8A8A';

export function quickSections(folders: FolderDto[]): QuickSection[] {
  const open = folders.filter((f) => !f.locked);
  const goals: QuickSection[] = [];
  for (const name of GOALS) {
    const f = open.find((x) => x.key === `objetivos.${name}`);
    if (f) goals.push({ id: f.id, name: `Objetivos · ${f.name}`, color: f.color });
  }
  const rest = open
    .filter((f) => f.parentId === null && !(f.key && SKIP.has(f.key)))
    .sort((a, b) => a.position - b.position)
    .map((f): QuickSection => ({ id: f.id, name: f.name, color: f.color }));
  return [...goals, ...rest, { id: null, name: 'Automática', color: AUTO_COLOR }];
}

export function quickStart(sections: QuickSection[], folderId: number | null): number {
  const i = folderId === null ? -1 : sections.findIndex((s) => s.id === folderId);
  return i >= 0 ? i : 0;
}

export function stepSection(index: number, delta: number, total: number): number {
  return total <= 0 ? 0 : (((index + delta) % total) + total) % total;
}

export function joinDictation(base: string, spoken: string): string {
  const said = spoken.trim();
  if (!said) return base;
  if (!base.trim()) return said.charAt(0).toUpperCase() + said.slice(1);
  return /\s$/.test(base) ? `${base}${said}` : `${base} ${said}`;
}
