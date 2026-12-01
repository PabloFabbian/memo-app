import { NextResponse, type NextRequest } from 'next/server';
import { asInt, fail, unlockedSet } from '@/lib/http';
import { RepoError, unpickGoal } from '@/lib/repo';

export const dynamic = 'force-dynamic';

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ noteId: string }> }) {
  try {
    const noteId = asInt((await ctx.params).noteId);
    if (noteId === null) throw new RepoError('invalid', 'noteId');
    return NextResponse.json({ today: await unpickGoal(noteId, await unlockedSet()) });
  } catch (e) {
    return fail(e);
  }
}
