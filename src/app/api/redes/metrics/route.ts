import { NextResponse, type NextRequest } from 'next/server';
import { fail, readJson, unlockedSet } from '@/lib/http';
import { addMetric, listMetrics } from '@/lib/repo';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return NextResponse.json({ metrics: await listMetrics(await unlockedSet()) });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    const b = await readJson(req);
    const metrics = await addMetric({ platform: b.platform, value: b.value, day: b.day, unlocked: await unlockedSet() });
    return NextResponse.json({ metrics }, { status: 201 });
  } catch (e) {
    return fail(e);
  }
}
