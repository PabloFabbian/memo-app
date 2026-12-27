import { query } from './db';
import { loadSemana } from './semanaRepo';
import { cleanShareTitle, newShareToken, parseShare, publicWeek, sameToken, SHARE_SETTING, SHARE_TOKEN_PATTERN, type PublicWeek, type SemanaShare } from './semanaShare';

export class ShareError extends Error {
  constructor(public field: string) {
    super(field);
  }
}

export async function loadShare(): Promise<SemanaShare | null> {
  const rows = await query('SELECT value FROM settings WHERE key = $1', [SHARE_SETTING]);
  return parseShare(rows[0] ? String(rows[0].value) : null);
}

async function store(share: SemanaShare | null): Promise<void> {
  if (!share) {
    await query('DELETE FROM settings WHERE key = $1', [SHARE_SETTING]);
    return;
  }
  await query('INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value', [SHARE_SETTING, JSON.stringify(share)]);
}

export async function saveShare(input: Record<string, unknown>): Promise<SemanaShare | null> {
  if (input.enabled === false) {
    await store(null);
    return null;
  }
  const current = await loadShare();
  if (input.enabled !== true && !current) throw new ShareError('enabled');
  const title = input.title === undefined ? (current?.title ?? '') : cleanShareTitle(input.title);
  if (title === null) throw new ShareError('title');
  if (input.names !== undefined && typeof input.names !== 'boolean') throw new ShareError('names');
  const next: SemanaShare = {
    token: current && input.regenerate !== true ? current.token : newShareToken(),
    names: typeof input.names === 'boolean' ? input.names : (current?.names ?? false),
    title,
  };
  await store(next);
  return next;
}

export async function publicWeekFor(token: string): Promise<PublicWeek | null> {
  if (!SHARE_TOKEN_PATTERN.test(token)) return null;
  const share = await loadShare();
  if (!share || !sameToken(share.token, token)) return null;
  return publicWeek(await loadSemana(), share);
}
