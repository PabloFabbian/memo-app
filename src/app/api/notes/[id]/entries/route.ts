import { NextResponse, type NextRequest } from 'next/server';
import { createEntry, listEntries } from '@/lib/entries';
import { asImage, asInt, asString, fail, readJson, unlockedSet } from '@/lib/http';
import { RepoError } from '@/lib/repo';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

async function noteId(ctx: Ctx): Promise<number> {
  const id = asInt((await ctx.params).id);
  if (id === null) throw new RepoError('invalid', 'id');
  return id;
}

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    return NextResponse.json(await listEntries(await noteId(ctx), await unlockedSet()));
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const id = await noteId(ctx);
    const b = await readJson(req);
    const entry = await createEntry(id, { body: asString(b.body) ?? '', image: asImage(b.image) }, await unlockedSet());
    return NextResponse.json({ entry }, { status: 201 });
  } catch (e) {
    return fail(e);
  }
}
