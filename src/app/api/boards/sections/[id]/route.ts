import { NextResponse, type NextRequest } from 'next/server';
import { deleteSection, renameSection } from '@/lib/boardsRepo';
import { asInt, fail, readJson, unlockedSet } from '@/lib/http';
import { RepoError } from '@/lib/repo';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const id = asInt((await ctx.params).id);
    if (id === null) throw new RepoError('invalid', 'id');
    return NextResponse.json(await renameSection(id, (await readJson(req)).name, await unlockedSet()));
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  try {
    const id = asInt((await ctx.params).id);
    if (id === null) throw new RepoError('invalid', 'id');
    return NextResponse.json(await deleteSection(id, await unlockedSet()));
  } catch (e) {
    return fail(e);
  }
}
