import { NextResponse, type NextRequest } from 'next/server';
import { consultaEvents } from '@/lib/consultasRepo';
import { fail, unlockedSet } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    return NextResponse.json({ events: await consultaEvents(req.nextUrl.searchParams.get('day'), await unlockedSet()) });
  } catch (e) {
    return fail(e);
  }
}
