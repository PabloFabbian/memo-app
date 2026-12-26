import { NextResponse, type NextRequest } from 'next/server';
import { fail, unlockedSet } from '@/lib/http';
import { resumen } from '@/lib/resumenRepo';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    return NextResponse.json(await resumen(req.nextUrl.searchParams.get('month'), await unlockedSet()));
  } catch (e) {
    return fail(e);
  }
}
