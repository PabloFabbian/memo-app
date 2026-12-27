import type { FolderDto } from './types';

export const SEARCH_TAB = 'search';
export const DEFAULT_TABS: [string, string] = ['eventos', SEARCH_TAB];
export const TABS_KEY = 'mn_tabs';

export const NAV_PAIRS: Record<string, string> = { eventos: 'semana', semana: 'eventos' };

export function navAlt(tabs: readonly string[], slot: number, valid: ReadonlySet<string>): string | null {
  const alt = NAV_PAIRS[tabs[slot]];
  return alt && valid.has(alt) && !tabs.includes(alt) ? alt : null;
}

export const tabToken = (f: Pick<FolderDto, 'id' | 'key'>): string => f.key ?? `id:${f.id}`;

export const tabFolders = <T extends Pick<FolderDto, 'parentId' | 'key' | 'position'>>(folders: T[]): T[] =>
  folders.filter((f) => f.parentId === null && f.key !== 'objetivos').sort((a, b) => a.position - b.position);

export function parseTabs(raw: string | null, valid: ReadonlySet<string>): [string, string] {
  let stored: unknown = null;
  try {
    stored = raw ? JSON.parse(raw) : null;
  } catch {}
  const list = Array.isArray(stored) ? stored : [];
  const out: string[] = [];
  for (let i = 0; i < 2; i++) {
    const t = list[i];
    out.push(typeof t === 'string' && valid.has(t) && !out.includes(t) ? t : '');
  }
  for (let i = 0; i < 2; i++) {
    if (out[i]) continue;
    const fallback = [DEFAULT_TABS[i], ...DEFAULT_TABS, ...valid].find((t) => valid.has(t) && !out.includes(t));
    out[i] = fallback ?? DEFAULT_TABS[i];
  }
  return [out[0], out[1]];
}

export function assignTab(tabs: [string, string], slot: 0 | 1, token: string): [string, string] {
  const next: [string, string] = [tabs[0], tabs[1]];
  const other = slot === 0 ? 1 : 0;
  if (next[other] === token) next[other] = next[slot];
  next[slot] = token;
  return next;
}
