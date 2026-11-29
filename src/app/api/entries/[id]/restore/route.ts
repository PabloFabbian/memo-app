import { NextResponse, type NextRequest } from 'next/server';
import { restoreEntry } from '@/lib/entries';
import { asInt, fail, unlockedSet } from '@/lib/http';
import { RepoError } from '@/lib/repo';

export const dynamic = 'force-dynamic';

export async function POST(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const id = asInt((await ctx.params).id);
    if (id === null) throw new RepoError('invalid', 'id');
    return NextResponse.json({ entry: await restoreEntry(id, await unlockedSet()) });
  } catch (e) {
    return fail(e);
  }
}
