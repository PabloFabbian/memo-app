interface Ordered {
  id: number;
}

export const GOAL_ORDER_SQL = 'COALESCE(goal_pos, -1) ASC, created_at DESC, id DESC';

export function reorderItems<T extends Ordered>(items: T[], ids: number[]): T[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const head: T[] = [];
  const seen = new Set<number>();
  for (const id of ids) {
    const item = byId.get(id);
    if (item && !seen.has(id)) {
      head.push(item);
      seen.add(id);
    }
  }
  return [...head, ...items.filter((item) => !seen.has(item.id))];
}

export function moveId(ids: number[], id: number, index: number): number[] {
  const from = ids.indexOf(id);
  if (from === -1) return ids;
  const rest = ids.filter((x) => x !== id);
  const at = Math.max(0, Math.min(rest.length, index));
  const next = [...rest.slice(0, at), id, ...rest.slice(at)];
  return next.every((x, i) => x === ids[i]) ? ids : next;
}

export function shiftId(ids: number[], id: number, delta: number): number[] {
  const from = ids.indexOf(id);
  if (from === -1) return ids;
  const to = Math.max(0, Math.min(ids.length - 1, from + delta));
  return to === from ? ids : moveId(ids, id, to);
}

export interface OrderMove {
  folderId: number;
  before: number[];
  after: number[];
}

export interface OrderHistory {
  undo: OrderMove[];
  redo: OrderMove[];
}

export const emptyHistory = (): OrderHistory => ({ undo: [], redo: [] });

export const HISTORY_LIMIT = 50;

export function record(history: OrderHistory, move: OrderMove): OrderHistory {
  return { undo: [...history.undo, move].slice(-HISTORY_LIMIT), redo: [] };
}

export function stepBack(history: OrderHistory): { history: OrderHistory; move: OrderMove } | null {
  const move = history.undo[history.undo.length - 1];
  return move ? { move, history: { undo: history.undo.slice(0, -1), redo: [...history.redo, move] } } : null;
}

export function stepForward(history: OrderHistory): { history: OrderHistory; move: OrderMove } | null {
  const move = history.redo[history.redo.length - 1];
  return move ? { move, history: { undo: [...history.undo, move], redo: history.redo.slice(0, -1) } } : null;
}
