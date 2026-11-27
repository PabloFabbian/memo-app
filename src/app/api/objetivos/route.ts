import { NextResponse } from 'next/server';
import { fail, unlockedSet } from '@/lib/http';
import { objetivos } from '@/lib/repo';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return NextResponse.json(await objetivos(await unlockedSet()));
  } catch (e) {
    return fail(e);
  }
}
