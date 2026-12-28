import { NextResponse, type NextRequest } from 'next/server';
import { asInt, fail, unlockedSet } from '@/lib/http';
import { IMAGE_MAX_BYTES } from '@/lib/linkmeta';
import { RepoError, getImage, readBlobRange, removeSongCover, saveImage } from '@/lib/repo';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

async function noteId(ctx: Ctx): Promise<number> {
  const id = asInt((await ctx.params).id);
  if (id === null) throw new RepoError('invalid', 'id');
  return id;
}

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const id = await noteId(ctx);
    const meta = await getImage(id, await unlockedSet());
    if (!meta) throw new RepoError('not_found', 'image');
    const bytes = await readBlobRange(id, 'image', 0, meta.size - 1);
    if (!bytes) throw new RepoError('not_found', 'image');
    return new NextResponse(new Uint8Array(bytes), {
      headers: { 'content-type': meta.mime, 'content-length': String(bytes.length), 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff' },
    });
  } catch (e) {
    return fail(e);
  }
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  try {
    const id = await noteId(ctx);
    if (Number(req.headers.get('content-length') ?? 0) > IMAGE_MAX_BYTES) throw new RepoError('too_large', 'image too large');
    const note = await saveImage(id, req.headers.get('content-type') ?? '', Buffer.from(await req.arrayBuffer()), await unlockedSet());
    return NextResponse.json({ note });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  try {
    const note = await removeSongCover(await noteId(ctx), await unlockedSet());
    return NextResponse.json({ note });
  } catch (e) {
    return fail(e);
  }
}
