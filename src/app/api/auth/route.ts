import { NextResponse, type NextRequest } from 'next/server';
import { cookieOptions, readJson, sleep } from '@/lib/http';
import { AUTH_COOKIE, AUTH_TTL, safeEqual, seal } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const expected = process.env.APP_PASSWORD;
  if (!expected) return NextResponse.json({ ok: true });
  const b = await readJson(req);
  const given = typeof b.password === 'string' ? b.password : '';
  if (!safeEqual(given, expected)) {
    await sleep(800);
    return NextResponse.json({ error: 'wrong_password' }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(AUTH_COOKIE, seal({ ok: 1 }, AUTH_TTL), cookieOptions(AUTH_TTL));
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(AUTH_COOKIE, '', cookieOptions(0));
  return res;
}
