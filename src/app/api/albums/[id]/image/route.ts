import { NextResponse, type NextRequest } from 'next/server';
import { getAlbumImage, removeAlbumImage, saveAlbumImage } from '@/lib/albumsRepo';
import { asInt, fail, unlockedSet } from '@/lib/http';
import { IMAGE_MAX_BYTES } from '@/lib/linkmeta';
import { RepoError } from '@/lib/repo';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

async function albumId(ctx: Ctx): Promise<number> {
  const id = asInt((await ctx.params).id);
  if (id === null) throw new RepoError('invalid', 'id');
  return id;
}

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const image = await getAlbumImage(await albumId(ctx), await unlockedSet());
    if (!image) throw new RepoError('not_found', 'image');
    return new NextResponse(new Uint8Array(image.data), {
      headers: { 'content-type': image.mime, 'content-length': String(image.data.length), 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff' },
    });
  } catch (e) {
    return fail(e);
  }
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  try {
    const id = await albumId(ctx);
    if (Number(req.headers.get('content-length') ?? 0) > IMAGE_MAX_BYTES) throw new RepoError('too_large', 'image too large');
    return NextResponse.json({ albums: await saveAlbumImage(id, req.headers.get('content-type') ?? '', Buffer.from(await req.arrayBuffer()), await unlockedSet()) });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  try {
    return NextResponse.json({ albums: await removeAlbumImage(await albumId(ctx), await unlockedSet()) });
  } catch (e) {
    return fail(e);
  }
}
