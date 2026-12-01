import { NextResponse, type NextRequest } from 'next/server';
import { isHex } from '@/lib/color';
import { hasGoogleEnv } from '@/lib/gcal/config';
import { kickSync } from '@/lib/gcal/kick';
import { configure, overview, sync } from '@/lib/gcal/sync';
import { fail, readJson } from '@/lib/http';
import { RepoError } from '@/lib/repo';
import type { GcalSyncReportDto } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const IDLE: GcalSyncReportDto = { ran: false, pulled: false, created: 0, updated: 0, removed: 0, applied: 0, skipped: 0, error: null };

export async function GET() {
  try {
    const data = await overview();
    kickSync({ due: true });
    return NextResponse.json(data);
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!hasGoogleEnv()) throw new RepoError('invalid', 'not configured');
    const b = await readJson(req);
    if (b.color !== undefined && !isHex(b.color)) throw new RepoError('invalid', 'color');
    const push = typeof b.push === 'boolean' ? b.push : undefined;
    const pull = typeof b.pull === 'boolean' ? b.pull : undefined;
    await configure({ push, pull, color: b.color });
    const report = push !== undefined || pull !== undefined ? await sync({ force: true, budgetMs: 20000 }) : IDLE;
    return NextResponse.json({ ...(await overview()), report });
  } catch (e) {
    return fail(e);
  }
}
