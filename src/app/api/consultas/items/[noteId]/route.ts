import { NextResponse, type NextRequest } from 'next/server';
import { answerItem, releaseItem } from '@/lib/consultasRepo';
import { asInt, fail, readJson, unlockedSet } from '@/lib/http';
import { RepoError } from '@/lib/repo';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ noteId: string }> };

async function noteId(ctx: Ctx): Promise<number> {
  const id = asInt((await ctx.params).noteId);
  if (id === null) throw new RepoError('invalid', 'id');
  return id;
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  try {
    const id = await noteId(ctx);
    return NextResponse.json({ consultas: await answerItem(id, asInt(req.nextUrl.searchParams.get('folder')), (await readJson(req)).answer, await unlockedSet()) });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  try {
    const id = await noteId(ctx);
    return NextResponse.json({ consultas: await releaseItem(id, asInt(req.nextUrl.searchParams.get('folder')), await unlockedSet()) });
  } catch (e) {
    return fail(e);
  }
}
