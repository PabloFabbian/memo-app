import type { Currency } from './gastos';

export const BOARD_SECTION_LIMIT = 30;
export const BOARD_TILE_LIMIT = 120;
export const BOARD_NAME_MAX = 60;

export interface BoardTileDto {
  id: number;
  sectionId: number;
  name: string;
  url: string;
  amount: number | null;
  currency: Currency;
  color: string;
}

export interface BoardSectionDto {
  id: number;
  name: string;
  tiles: BoardTileDto[];
}

export interface BoardDto {
  folderId: number;
  sections: BoardSectionDto[];
}

export interface TileInput {
  name: string;
  url: string;
  amount: number | null;
  currency: Currency;
  color: string;
}

export function cleanBoardName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.trim().replace(/\s+/g, ' ');
  return name !== '' && name.length <= BOARD_NAME_MAX ? name : null;
}

export function boardTotals(tiles: readonly BoardTileDto[]): Record<Currency, number> {
  const out: Record<Currency, number> = { ARS: 0, USD: 0 };
  for (const t of tiles) if (t.amount !== null) out[t.currency] += t.amount;
  return { ARS: Math.round(out.ARS * 100) / 100, USD: Math.round(out.USD * 100) / 100 };
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}
