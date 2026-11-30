import { NextResponse, type NextRequest } from 'next/server';
import { kickSync } from '@/lib/gcal/kick';
import { asInt, fail, unlockedSet } from '@/lib/http';
import { RepoError, restoreNote } from '@/lib/repo';

export const dynamic = 'force-dynamic';

export async function POST(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const id = asInt((await ctx.params).id);
    if (id === null) throw new RepoError('invalid', 'id');
    const note = await restoreNote(id, await unlockedSet());
    kickSync();
    return NextResponse.json({ note });
  } catch (e) {
    return fail(e);
  }
}
