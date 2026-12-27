import { NextResponse, type NextRequest } from 'next/server';
import { fail, readJson } from '@/lib/http';
import { finishOnboarding } from '@/lib/onboardingRepo';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    return NextResponse.json(await finishOnboarding(await readJson(req)));
  } catch (e) {
    return fail(e);
  }
}
