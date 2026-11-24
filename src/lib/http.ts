import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { RepoError } from './repo';
import { UNLOCK_COOKIE, UNLOCK_TTL, sealUnlocked, unlockedFrom } from './session';

export async function unlockedSet(): Promise<Set<number>> {
  const jar = await cookies();
  return unlockedFrom(jar.get(UNLOCK_COOKIE)?.value);
}

const STATUS: Record<RepoError['code'], number> = { locked: 423, not_found: 404, invalid: 400, conflict: 409 };

export function fail(error: unknown): NextResponse {
  if (error instanceof RepoError) return NextResponse.json({ error: error.code, message: error.message }, { status: STATUS[error.code] });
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

export function cookieOptions(maxAge: number) {
  return { httpOnly: true, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production', path: '/', maxAge };
}

export function setUnlocked(res: NextResponse, ids: Set<number>): void {
  if (ids.size === 0) res.cookies.set(UNLOCK_COOKIE, '', cookieOptions(0));
  else res.cookies.set(UNLOCK_COOKIE, sealUnlocked(ids), cookieOptions(UNLOCK_TTL));
}

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
