import { NextResponse, type NextRequest } from 'next/server';
import { asInt, fail, unlockedSet } from '@/lib/http';
import { stats } from '@/lib/repo';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const folder = req.nextUrl.searchParams.get('folder');
    const scope = folder === 'none' ? 'none' : asInt(folder);
    return NextResponse.json(await stats(await unlockedSet(), scope));
  } catch (e) {
    return fail(e);
  }
}
