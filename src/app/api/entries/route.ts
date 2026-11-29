import { NextResponse, type NextRequest } from 'next/server';
import { entryCounts } from '@/lib/entries';
import { fail, unlockedSet } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const ids = (req.nextUrl.searchParams.get('ids') ?? '')
      .split(',')
      .map((v) => Number(v))
      .filter((n) => Number.isInteger(n));
    return NextResponse.json({ counts: await entryCounts(ids, await unlockedSet()) });
  } catch (e) {
    return fail(e);
  }
}
