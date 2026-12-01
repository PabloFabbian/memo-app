import { NextResponse, type NextRequest } from 'next/server';
import { asInt, fail, readJson, unlockedSet } from '@/lib/http';
import { pickGoal, RepoError, todayPicks } from '@/lib/repo';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return NextResponse.json({ today: await todayPicks(await unlockedSet()) });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    const noteId = asInt((await readJson(req)).noteId);
    if (noteId === null) throw new RepoError('invalid', 'noteId');
    return NextResponse.json({ today: await pickGoal(noteId, await unlockedSet()) });
  } catch (e) {
    return fail(e);
  }
}
