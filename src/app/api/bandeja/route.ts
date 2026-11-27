import { NextResponse } from 'next/server';
import { fail, unlockedSet } from '@/lib/http';
import { bandeja } from '@/lib/repo';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return NextResponse.json(await bandeja(await unlockedSet()));
  } catch (e) {
    return fail(e);
  }
}
