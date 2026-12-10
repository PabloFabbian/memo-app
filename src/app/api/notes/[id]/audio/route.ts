import { NextResponse, type NextRequest } from 'next/server';
import { asInt, asString, fail, readJson, unlockedSet } from '@/lib/http';
import { RepoError, removeAudio, renameAudio, reorderAudios, saveAudio } from '@/lib/repo';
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
    const params = req.nextUrl.searchParams;
    const note = await saveAudio(id, req.headers.get('content-type') ?? '', data, asInt(params.get('seconds')), params.get('name') ?? '', await unlockedSet());
    return NextResponse.json({ note });
  } catch (e) {
    return fail(e);
  }
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const id = await noteId(ctx);
    const body = await readJson(req);
    if (Array.isArray(body.order)) {
      const order = body.order.map(asInt);
      if (order.some((n) => n === null)) throw new RepoError('invalid', 'order');
      const note = await reorderAudios(id, order as number[], await unlockedSet());
      return NextResponse.json({ note });
    }
    const audioId = asInt(body.audio);
    const name = asString(body.name);
    if (audioId === null || name === null) throw new RepoError('invalid', 'audio');
    const note = await renameAudio(id, audioId, name, await unlockedSet());
    return NextResponse.json({ note });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  try {
    const id = await noteId(ctx);
    const audioId = asInt(req.nextUrl.searchParams.get('a'));
    if (audioId === null) throw new RepoError('invalid', 'audio');
    const note = await removeAudio(id, audioId, await unlockedSet());
    return NextResponse.json({ note });
  } catch (e) {
    return fail(e);
  }
}
