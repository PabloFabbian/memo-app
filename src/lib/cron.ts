import { createHash, timingSafeEqual } from 'node:crypto';

const digest = (value: string) => createHash('sha256').update(value).digest();

export function cronAuthorized(req: Request, env: Readonly<Record<string, string | undefined>> = process.env): boolean {
  const secret = env.CRON_SECRET;
  if (!secret) return false;
  const header = req.headers.get('authorization');
  const given = header?.startsWith('Bearer ') ? header.slice(7) : new URL(req.url).searchParams.get('key');
  return Boolean(given) && timingSafeEqual(digest(given as string), digest(secret));
}
