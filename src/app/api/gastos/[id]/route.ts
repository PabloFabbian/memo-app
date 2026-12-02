import { NextResponse, type NextRequest } from 'next/server';
import { asInt, fail, readJson, unlockedSet } from '@/lib/http';
import { deleteExpense, RepoError, updateExpense } from '@/lib/repo';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const id = asInt((await ctx.params).id);
    if (id === null) throw new RepoError('invalid', 'id');
    return NextResponse.json(await updateExpense(id, await readJson(req), await unlockedSet()));
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  try {
    const id = asInt((await ctx.params).id);
    if (id === null) throw new RepoError('invalid', 'id');
    return NextResponse.json(await deleteExpense(id, await unlockedSet()));
  } catch (e) {
    return fail(e);
  }
}
