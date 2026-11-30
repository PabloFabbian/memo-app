import { NextResponse } from 'next/server';
import { hasGoogleEnv } from '@/lib/gcal/config';
import { overview, sync } from '@/lib/gcal/sync';
import { fail } from '@/lib/http';
import { RepoError } from '@/lib/repo';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function POST() {
  try {
    if (!hasGoogleEnv()) throw new RepoError('invalid', 'not configured');
    const report = await sync({ force: true, budgetMs: 20000 });
    return NextResponse.json({ ...(await overview()), report });
  } catch (e) {
    return fail(e);
  }
}
