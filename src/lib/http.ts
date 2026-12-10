import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { GrokError } from './grok';
import { GROK_STATUS } from './grokCodes';
import { IMAGE_MAX_BYTES } from './linkmeta';
import { RepoError } from './repo';
import { UNLOCK_COOKIE, UNLOCK_TTL, sealUnlocked, unlockedFrom } from './session';
import type { LinkEdit } from './repo';
import { cleanSong, type SongFields } from './song';

export async function unlockedSet(): Promise<Set<number>> {
  const jar = await cookies();
  return unlockedFrom(jar.get(UNLOCK_COOKIE)?.value);
}

const STATUS: Record<RepoError['code'], number> = { locked: 423, not_found: 404, invalid: 400, conflict: 409, too_large: 413, unreachable: 502 };

export function fail(error: unknown): NextResponse {
  if (error instanceof RepoError) return NextResponse.json({ error: error.code, message: error.message }, { status: STATUS[error.code] });
  if (error instanceof GrokError) return NextResponse.json({ error: error.code, message: error.message }, { status: GROK_STATUS[error.code] });
  console.error(error);
  return NextResponse.json({ error: 'server' }, { status: 500 });
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const value: unknown = await req.json();
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export const asInt = (v: unknown): number | null => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isInteger(n) ? n : null;
};

export const asString = (v: unknown): string | null => (typeof v === 'string' ? v : null);

export function asLink(v: unknown): LinkEdit | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  const image = 'image' in o ? (o.image === null ? null : (asString(o.image) ?? undefined)) : undefined;
  return { title: asString(o.title) ?? '', description: asString(o.description) ?? '', image };
}

export function asSong(v: unknown): SongFields | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  return cleanSong(v as Record<string, unknown>);
}

export function asImage(v: unknown): { mime: string; data: Buffer } | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'object' || Array.isArray(v)) throw new RepoError('invalid', 'image');
  const o = v as Record<string, unknown>;
  const mime = asString(o.mime);
  const data = asString(o.data);
  if (!mime || !data) throw new RepoError('invalid', 'image');
  if (data.length > Math.ceil((IMAGE_MAX_BYTES * 4) / 3) + 16) throw new RepoError('too_large', 'image too large');
  return { mime, data: Buffer.from(data, 'base64') };
}

export function cookieOptions(maxAge: number) {
  return { httpOnly: true, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production', path: '/', maxAge };
}

export function setUnlocked(res: NextResponse, ids: Set<number>): void {
  if (ids.size === 0) res.cookies.set(UNLOCK_COOKIE, '', cookieOptions(0));
  else res.cookies.set(UNLOCK_COOKIE, sealUnlocked(ids), cookieOptions(UNLOCK_TTL));
}

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
