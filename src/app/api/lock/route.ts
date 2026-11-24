import { NextResponse } from 'next/server';
import { setUnlocked } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function POST() {
  const res = NextResponse.json({ ok: true });
  setUnlocked(res, new Set());
  return res;
}
