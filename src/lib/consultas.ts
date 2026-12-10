import type { NoteDto } from './types';

export const CONSULTA_TITLE_MAX = 80;
export const ANSWER_MAX = 4000;
export const CONSULTAS_LIMIT = 400;
export const CONSULTA_ITEMS_LIMIT = 200;
export const EVENT_WINDOW_DAYS = 7;

export interface ConsultaEventDto {
  ref: string;
  title: string;
  at: string;
  hasTime: boolean;
  source: 'note' | 'google';
}

export interface ConsultaItemDto {
  note: NoteDto;
  answer: string;
}

export interface ConsultaDto {
  id: number;
  folderId: number;
  day: string;
  title: string;
  eventRef: string;
  event: ConsultaEventDto | null;
  items: ConsultaItemDto[];
}

export function cleanConsultaTitle(value: unknown): string | null {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') return null;
  const title = value.trim().replace(/\s+/g, ' ');
  return title.length <= CONSULTA_TITLE_MAX ? title : null;
}

export function cleanAnswer(value: unknown): string | null {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') return null;
  const answer = value.trim();
  return answer.length <= ANSWER_MAX ? answer : null;
}

export const consultedIds = (list: readonly ConsultaDto[]): Set<number> => new Set(list.flatMap((c) => c.items.map((i) => i.note.id)));
