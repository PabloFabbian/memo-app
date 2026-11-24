import { NextResponse } from 'next/server';
import { fail, unlockedSet } from '@/lib/http';
import { homeSummary } from '@/lib/repo';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return NextResponse.json(await homeSummary(await unlockedSet()));
  } catch (e) {
    return fail(e);
  }
}
