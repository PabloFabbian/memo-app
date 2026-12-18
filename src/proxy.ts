import { NextResponse, type NextRequest } from 'next/server';
import { AUTH_COOKIE, open } from './lib/session';

export function proxy(req: NextRequest) {
  if (!process.env.APP_PASSWORD) return NextResponse.next();
  if (open(req.cookies.get(AUTH_COOKIE)?.value)) return NextResponse.next();
  if (req.nextUrl.pathname.startsWith('/api/')) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = '/login';
  url.search = '';
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ['/((?!_next/|login|api/auth|api/health|api/reminders/run|manifest.webmanifest|studio/manifest.webmanifest|sw.js|offline.html|icons/|favicon.ico).*)'],
};
