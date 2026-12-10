import { NextResponse, type NextRequest } from 'next/server';
import { fail, readJson } from '@/lib/http';
import { dropPushSubscription, pushStatus, savePushSubscription } from '@/lib/remindersRepo';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(pushStatus());
}

export async function PUT(req: NextRequest) {
  try {
    await savePushSubscription(await readJson(req));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    await dropPushSubscription((await readJson(req)).endpoint);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
