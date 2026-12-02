import { NextResponse, type NextRequest } from 'next/server';
import { fail, readJson, unlockedSet } from '@/lib/http';
import { setIncome } from '@/lib/repo';

export const dynamic = 'force-dynamic';

export async function PUT(req: NextRequest) {
  try {
    return NextResponse.json(await setIncome((await readJson(req)).income, await unlockedSet()));
  } catch (e) {
    return fail(e);
  }
}
