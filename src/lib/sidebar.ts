import { isAside } from './access';
import type { FolderDto } from './types';

const FLAT_ROOTS: Readonly<Record<string, 'builtin' | 'all'>> = { objetivos: 'builtin', medico: 'all' };

export function sidebarKids(folders: FolderDto[], rootId: number | null): FolderDto[] {
  const root = folders.find((f) => f.id === rootId);
  if (!root) return [];
  const flat = root.key === null ? undefined : FLAT_ROOTS[root.key];
  return folders
    .filter((f) => f.parentId === root.id && !isAside(f.key) && flat !== 'all' && !(flat === 'builtin' && f.key !== null))
    .sort((a, b) => a.position - b.position);
}
