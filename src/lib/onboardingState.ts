import { query } from './db';
import { ONBOARDING_SETTING } from './onboarding';

export async function isOnboarded(): Promise<boolean> {
  const rows = await query('SELECT 1 FROM settings WHERE key = $1', [ONBOARDING_SETTING]);
  return rows.length > 0;
}

export async function markOnboarded(): Promise<void> {
  await query('INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING', [ONBOARDING_SETTING, '1']);
}
