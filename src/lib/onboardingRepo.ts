import { subtreeIds } from './access';
import { query } from './db';
import { cleanKeep, OPTIONAL_KEYS } from './onboarding';
import { markOnboarded } from './onboardingState';
import { loadFolders, RepoError } from './repo';

export async function finishOnboarding(input: Record<string, unknown>): Promise<{ removed: string[] }> {
  const removed: string[] = [];
  if (input.skip !== true) {
    const keep = cleanKeep(input.keep);
    if (keep === null) throw new RepoError('invalid', 'keep');
    const folders = await loadFolders();
    for (const key of OPTIONAL_KEYS.filter((k) => !keep.includes(k))) {
      const root = folders.find((f) => f.key === key && f.parentId === null);
      if (!root) continue;
      const ids = subtreeIds(folders, root.id);
      const used = await query('SELECT count(*)::int AS n FROM notes WHERE folder_id = ANY($1::int[])', [ids]);
      if (Number(used[0]?.n ?? 0) > 0) continue;
      await query('DELETE FROM folders WHERE id = $1', [root.id]);
      removed.push(key);
    }
  }
  await markOnboarded();
  return { removed };
}
