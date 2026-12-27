import { randomBytes, timingSafeEqual } from 'node:crypto';
import { EMPTY_CELL, SEMANA_BANDS, SEMANA_DAYS, type SemanaDto } from './semana';

export const SHARE_SETTING = 'semana_share';
export const SHARE_TITLE_MAX = 40;
export const SHARE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32}$/;

export interface SemanaShare {
  token: string;
  names: boolean;
  title: string;
}

export interface PublicCell {
  free: boolean;
  label: string | null;
  color: string | null;
}

export interface PublicWeek {
  title: string;
  names: boolean;
  days: PublicCell[][];
  freeHours: number[];
}

export const newShareToken = (): string => randomBytes(24).toString('base64url');

export function cleanShareTitle(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const title = value.trim().replace(/\s+/g, ' ');
  return title.length <= SHARE_TITLE_MAX ? title : null;
}

export function parseShare(raw: string | null): SemanaShare | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    const title = cleanShareTitle(value.title);
    if (typeof value.token !== 'string' || !SHARE_TOKEN_PATTERN.test(value.token) || typeof value.names !== 'boolean' || title === null) return null;
    return { token: value.token, names: value.names, title };
  } catch {
    return null;
  }
}

export function sameToken(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function publicWeek(data: SemanaDto, share: Pick<SemanaShare, 'names' | 'title'>): PublicWeek {
  const byId = new Map(data.activities.map((a) => [a.id, a]));
  const days = data.grid.slice(0, SEMANA_DAYS).map((row) =>
    [...row].map((id): PublicCell => {
      const activity = byId.get(id);
      if (id === EMPTY_CELL || !activity) return { free: true, label: null, color: null };
      return share.names ? { free: false, label: activity.name, color: activity.color } : { free: false, label: null, color: null };
    }),
  );
  const freeHours = days.map((cells) => cells.reduce((sum, c, b) => sum + (c.free ? SEMANA_BANDS[b].to - SEMANA_BANDS[b].from : 0), 0));
  return { title: share.title, names: share.names, days, freeHours };
}

export interface PublicBlock {
  from: number;
  span: number;
  cell: PublicCell;
}

export function publicBlocks(cells: PublicCell[]): PublicBlock[] {
  const out: PublicBlock[] = [];
  for (let b = 0; b < cells.length; ) {
    const cell = cells[b];
    let span = 1;
    while (!cell.free && b + span < cells.length && !cells[b + span].free && cells[b + span].label === cell.label && cells[b + span].color === cell.color) span += 1;
    out.push({ from: b, span, cell });
    b += span;
  }
  return out;
}
