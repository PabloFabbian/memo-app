import { NextResponse, type NextRequest } from 'next/server';
import { cronAuthorized } from '@/lib/cron';
import { fail } from '@/lib/http';
import { runDue } from '@/lib/remindersRepo';

export const dynamic = 'force-dynamic';

async function run(req: NextRequest) {
  if (!cronAuthorized(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  try {
    return NextResponse.json(await runDue());
  } catch (e) {
    return fail(e);
  }
}

export const GET = run;
export const POST = run;
