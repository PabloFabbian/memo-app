import { NextResponse } from 'next/server';
import { testConnection } from '@/lib/gcal/sync';
import { fail } from '@/lib/http';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function POST() {
  try {
    return NextResponse.json(await testConnection());
  } catch (e) {
    return fail(e);
  }
}
