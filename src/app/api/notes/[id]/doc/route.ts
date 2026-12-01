import { NextResponse, type NextRequest } from 'next/server';
import { asInt, asString, fail, readJson, unlockedSet } from '@/lib/http';
import { RepoError, getDoc, saveDoc } from '@/lib/repo';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

async function noteId(ctx: Ctx): Promise<number> {
  const id = asInt((await ctx.params).id);
  if (id === null) throw new RepoError('invalid', 'id');
  return id;
}

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    return NextResponse.json(await getDoc(await noteId(ctx), await unlockedSet()));
  } catch (e) {
    return fail(e);
  }
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  try {
    const id = await noteId(ctx);
    const b = await readJson(req);
    const doc = await saveDoc(id, {
      transcript: b.transcript,
      sideA: b.sideA,
      sideB: b.sideB,
      heldOn: 'heldOn' in b ? (b.heldOn === null ? null : (asString(b.heldOn) ?? '')) : undefined,
      unlocked: await unlockedSet(),
    });
    return NextResponse.json({ doc });
  } catch (e) {
    return fail(e);
  }
}
