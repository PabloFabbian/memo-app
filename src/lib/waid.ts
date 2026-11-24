import { createHash } from 'node:crypto';

export function waClientId(iso: string, text: string, occurrence: number): string {
  const base = createHash('sha1').update(`${iso}|${text}`).digest('hex').slice(0, 24);
  return `wa:${base}:${occurrence}`;
}
