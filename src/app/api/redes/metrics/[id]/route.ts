import { NextResponse, type NextRequest } from 'next/server';
import { asInt, fail, unlockedSet } from '@/lib/http';
import { RepoError, deleteMetric } from '@/lib/repo';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  try {
    const id = asInt((await ctx.params).id);
    if (id === null) throw new RepoError('invalid', 'id');
    return NextResponse.json({ metrics: await deleteMetric(id, await unlockedSet()) });
  } catch (e) {
    return fail(e);
  }
}
