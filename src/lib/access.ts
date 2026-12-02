export const UNLOCK_HOURS = 8;

export const ASIDE_KEYS: readonly string[] = ['musica.barras'];

export interface FolderAccessRow {
  id: number;
  parentId: number | null;
  hasPassword: boolean;
  key?: string | null;
}

export const isAside = (key: string | null | undefined): boolean => key !== null && key !== undefined && ASIDE_KEYS.includes(key);

export const PLAIN_ROOTS: readonly string[] = ['redes', 'proyectos', 'gastos'];
export const CHECKLIST_KEYS: readonly string[] = ['redes.mejorar'];

export type FolderMode = 'task' | 'plain' | null;

export function folderMode(folders: FolderAccessRow[], id: number | null): FolderMode {
  if (id === null) return null;
  const byId = new Map(folders.map((f) => [f.id, f]));
  const own = byId.get(id);
  if (!own) return null;
  if (own.key && CHECKLIST_KEYS.includes(own.key)) return 'task';
  let cursor: FolderAccessRow | undefined = own;
  for (let i = 0; cursor && cursor.parentId !== null && i < 32; i += 1) cursor = byId.get(cursor.parentId);
  return cursor?.key && PLAIN_ROOTS.includes(cursor.key) ? 'plain' : null;
}

export function lockedIds(folders: FolderAccessRow[], unlocked: ReadonlySet<number>): Set<number> {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const memo = new Map<number, boolean>();
  const check = (id: number, depth = 0): boolean => {
    const known = memo.get(id);
    if (known !== undefined) return known;
    const f = byId.get(id);
    if (!f || depth > 32) return false;
    const own = f.hasPassword && !unlocked.has(f.id);
    const result = own || (f.parentId !== null && check(f.parentId, depth + 1));
    memo.set(id, result);
    return result;
  };
  const out = new Set<number>();
  for (const f of folders) if (check(f.id)) out.add(f.id);
  return out;
}

export function subtreeIds(folders: FolderAccessRow[], rootId: number): number[] {
  const children = new Map<number, number[]>();
  for (const f of folders) {
    if (f.parentId === null) continue;
    const list = children.get(f.parentId) ?? [];
    list.push(f.id);
    children.set(f.parentId, list);
  }
  const out: number[] = [];
  const stack = [rootId];
  while (stack.length > 0) {
    const id = stack.pop() as number;
    if (out.includes(id)) continue;
    out.push(id);
    stack.push(...(children.get(id) ?? []));
  }
  return out;
}

export function scopeIds(folders: FolderAccessRow[], rootId: number): number[] {
  const ids = subtreeIds(folders, rootId);
  const inside = new Set(ids);
  const skip = new Set<number>();
  for (const f of folders) {
    if (f.id === rootId || !inside.has(f.id) || !isAside(f.key)) continue;
    for (const id of subtreeIds(folders, f.id)) skip.add(id);
  }
  return skip.size === 0 ? ids : ids.filter((id) => !skip.has(id));
}
