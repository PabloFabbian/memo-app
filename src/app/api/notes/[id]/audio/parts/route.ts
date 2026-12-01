import { NextResponse, type NextRequest } from 'next/server';
import { asInt, asString, fail, readJson, unlockedSet } from '@/lib/http';
import { RepoError, finishAudio, saveAudioPart } from '@/lib/repo';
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
    if (Number(req.headers.get('content-length') ?? 0) > AUDIO_DIRECT_MAX_BYTES) throw new RepoError('too_large', 'part too large');
    const data = Buffer.from(await req.arrayBuffer());
    const params = req.nextUrl.searchParams;
    await saveAudioPart(id, params.get('upload') ?? '', asInt(params.get('part')) ?? -1, data, await unlockedSet());
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const id = await noteId(ctx);
    const body = await readJson(req);
    const note = await finishAudio(
      id,
      { upload: asString(body.upload) ?? '', parts: asInt(body.parts) ?? 0, size: asInt(body.size) ?? 0, mime: asString(body.mime) ?? '', seconds: asInt(body.seconds), name: asString(body.name) ?? '' },
      await unlockedSet(),
    );
    return NextResponse.json({ note });
  } catch (e) {
    return fail(e);
  }
}
