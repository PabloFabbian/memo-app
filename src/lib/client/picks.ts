import type { HomeDto, HomeList, NoteDto, PickDto, TodayDto } from '@/lib/types';

export const PICKS_MAX = 12;
export const DAY_TARGET = 3;
const HOME_DONE_LIMIT = 6;

export const EMPTY_TODAY: TodayDto = { day: '', picks: [] };

export const todayOf = (source: { today?: TodayDto } | null | undefined): TodayDto => source?.today ?? EMPTY_TODAY;

export const dayDone = (today: TodayDto): boolean => today.picks.length > 0 && today.picks.every((p) => p.note.done);

export const pickedIds = (today: TodayDto): Set<number> => new Set(today.picks.map((p) => p.note.id));

const bySlot = (a: NoteDto, b: NoteDto): number => {
  if (a.done !== b.done) return a.done ? 1 : -1;
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
  return b.id - a.id;
};

export function addPick(today: TodayDto, pick: PickDto): TodayDto {
  const current = todayOf({ today });
  return current.picks.some((p) => p.note.id === pick.note.id) ? current : { ...current, picks: [...current.picks, pick] };
}

export function removePick(today: TodayDto, noteId: number): TodayDto {
  const current = todayOf({ today });
  return { ...current, picks: current.picks.filter((p) => p.note.id !== noteId) };
}

export function flipPick(today: TodayDto, note: NoteDto, at: Date): TodayDto {
  const current = todayOf({ today });
  if (!current.picks.some((p) => p.note.id === note.id)) return current;
  const done = !note.done;
  return { ...current, picks: current.picks.map((p) => (p.note.id === note.id ? { ...p, note: { ...p.note, done }, doneAt: done ? at.toISOString() : null } : p)) };
}

export function swapPick(today: TodayDto, note: NoteDto): TodayDto {
  const current = todayOf({ today });
  return current.picks.some((p) => p.note.id === note.id) ? { ...current, picks: current.picks.map((p) => (p.note.id === note.id ? { ...p, note } : p)) } : current;
}

export function takeFromLists(h: HomeDto, pick: PickDto): HomeDto {
  return {
    ...h,
    lists: h.lists.map((l) => (l.items.some((n) => n.id === pick.note.id) ? { ...l, total: Math.max(0, l.total - 1), items: l.items.filter((n) => n.id !== pick.note.id) } : l)),
    today: addPick(todayOf(h), pick),
  };
}

export function giveBackToLists(h: HomeDto, pick: PickDto): HomeDto {
  const lists = h.lists.map((l): HomeList => {
    if (l.key !== pick.listKey || l.items.some((n) => n.id === pick.note.id)) return l;
    let done = 0;
    const items = [...l.items, pick.note].sort(bySlot).filter((n) => !n.done || (done += 1) <= HOME_DONE_LIMIT);
    return { ...l, total: l.total + 1, items };
  });
  return { ...h, lists, today: removePick(todayOf(h), pick.note.id) };
}
