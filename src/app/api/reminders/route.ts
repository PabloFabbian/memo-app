import { NextResponse } from 'next/server';
import { fail, unlockedSet } from '@/lib/http';
import { listReminders } from '@/lib/remindersRepo';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return NextResponse.json({ reminders: await listReminders(await unlockedSet()) });
  } catch (e) {
    return fail(e);
  }
}
