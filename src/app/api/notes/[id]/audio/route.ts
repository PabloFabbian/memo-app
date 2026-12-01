import { NextResponse, type NextRequest } from 'next/server';
import { asInt, fail, unlockedSet } from '@/lib/http';
import { RepoError, removeAudio, saveAudio } from '@/lib/repo';
import { AUDIO_DIRECT_MAX_BYTES } from '@/lib/song';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

async function noteId(ctx: Ctx): Promise<number> {
  const id = asInt((await ctx.params).id);
  if (id === null) throw new RepoError('invalid', 'id');
  return id;
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  try {
    const id = await noteId(ctx);
    if (Number(req.headers.get('content-length') ?? 0) > AUDIO_DIRECT_MAX_BYTES) throw new RepoError('too_large', 'audio too large');
    const data = Buffer.from(await req.arrayBuffer());
    const note = await saveAudio(id, req.headers.get('content-type') ?? '', data, asInt(req.nextUrl.searchParams.get('seconds')), await unlockedSet());
    return NextResponse.json({ note });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  try {
    const note = await removeAudio(await noteId(ctx), await unlockedSet());
    return NextResponse.json({ note });
  } catch (e) {
    return fail(e);
  }
}
