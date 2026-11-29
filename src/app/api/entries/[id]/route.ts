import { NextResponse, type NextRequest } from 'next/server';
import { deleteEntry, updateEntry } from '@/lib/entries';
import { asInt, asString, fail, readJson, unlockedSet } from '@/lib/http';
import { RepoError } from '@/lib/repo';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

async function entryId(ctx: Ctx): Promise<number> {
  const id = asInt((await ctx.params).id);
  if (id === null) throw new RepoError('invalid', 'id');
  return id;
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const id = await entryId(ctx);
    const b = await readJson(req);
    const body = asString(b.body);
    if (body === null) throw new RepoError('invalid', 'body');
    return NextResponse.json({ entry: await updateEntry(id, { body }, await unlockedSet()) });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  try {
    await deleteEntry(await entryId(ctx), await unlockedSet());
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
