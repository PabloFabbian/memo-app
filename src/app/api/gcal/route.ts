import { NextResponse, type NextRequest } from 'next/server';
import { hasGoogleEnv } from '@/lib/gcal/config';
import { kickSync } from '@/lib/gcal/kick';
import { configure, overview, sync } from '@/lib/gcal/sync';
import { fail, readJson } from '@/lib/http';
import { RepoError } from '@/lib/repo';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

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
    await configure({ push: typeof b.push === 'boolean' ? b.push : undefined, pull: typeof b.pull === 'boolean' ? b.pull : undefined });
    const report = await sync({ force: true, budgetMs: 20000 });
    return NextResponse.json({ ...(await overview()), report });
  } catch (e) {
    return fail(e);
  }
}
