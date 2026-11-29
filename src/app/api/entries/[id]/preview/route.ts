import { NextResponse, type NextRequest } from 'next/server';
import { previewEntry } from '@/lib/entries';
import { asInt, fail, readJson, unlockedSet } from '@/lib/http';
import { RepoError } from '@/lib/repo';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const id = asInt((await ctx.params).id);
    if (id === null) throw new RepoError('invalid', 'id');
    const b = await readJson(req);
    return NextResponse.json({ entry: await previewEntry(id, b.force === true, await unlockedSet()) });
  } catch (e) {
    return fail(e);
  }
}
