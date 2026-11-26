import { createHash } from 'node:crypto';

export function waClientId(iso: string, text: string, occurrence: number, batch = ''): string {
  const base = createHash('sha1')
    .update(batch ? `${batch}|${iso}|${text}` : `${iso}|${text}`)
    .digest('hex')
    .slice(0, 24);
  return `wa:${base}:${occurrence}`;
}
