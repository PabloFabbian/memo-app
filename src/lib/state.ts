import { subtreeIds } from './access';
import { homeSummary, listFolders, listNotes, stats, type FolderScope } from './repo';
import type { NoteFilter, StateDto } from './types';

export interface StateParams {
  unlocked: ReadonlySet<number>;
  folderId?: FolderScope;
  filter?: NoteFilter;
  q?: string;
  limit?: number;
  notes: boolean;
  folders: boolean;
}

export async function loadState(p: StateParams): Promise<StateDto> {
  const scoped = p.folderId !== undefined && p.folderId !== null;
  const [folders, all, scope, home, page] = await Promise.all([
    p.folders ? listFolders(p.unlocked) : Promise.resolve(null),
    stats(p.unlocked),
    scoped ? stats(p.unlocked, p.folderId) : Promise.resolve(null),
    homeSummary(p.unlocked),
    p.notes ? listNotes({ folderId: p.folderId, q: p.q, filter: p.filter, limit: p.limit, unlocked: p.unlocked }) : Promise.resolve(null),
  ]);
  return { folders, stats: all, scope, home, page };
}

export async function loadFolderView(unlocked: ReadonlySet<number>, folderId: number, filter: NoteFilter | null): Promise<StateDto | null> {
  const folders = await listFolders(unlocked);
  const target = folders.find((f) => f.id === folderId);
  if (!target || target.locked || folders.some((f) => f.hasPassword && !f.locked)) return null;
  const goals = folders.find((f) => f.key === 'objetivos');
  const ownData = goals !== undefined && subtreeIds(folders, goals.id).includes(folderId);
  const state = await loadState({ unlocked, folderId, filter: filter ?? undefined, limit: 40, notes: !ownData, folders: false });
  return { ...state, folders };
}
