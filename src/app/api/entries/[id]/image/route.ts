import { NextResponse, type NextRequest } from 'next/server';
import { getEntryImage, removeEntryImage, saveEntryImage } from '@/lib/entries';
import { asInt, fail, unlockedSet } from '@/lib/http';
import { IMAGE_MAX_BYTES } from '@/lib/linkmeta';
import { RepoError } from '@/lib/repo';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

async function entryId(ctx: Ctx): Promise<number> {
  const id = asInt((await ctx.params).id);
  if (id === null) throw new RepoError('invalid', 'id');
  return id;
}

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const image = await getEntryImage(await entryId(ctx), await unlockedSet());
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
    const id = await entryId(ctx);
    if (Number(req.headers.get('content-length') ?? 0) > IMAGE_MAX_BYTES) throw new RepoError('too_large', 'image too large');
    const entry = await saveEntryImage(id, req.headers.get('content-type') ?? '', Buffer.from(await req.arrayBuffer()), await unlockedSet());
    return NextResponse.json({ entry });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  try {
    return NextResponse.json({ entry: await removeEntryImage(await entryId(ctx), await unlockedSet()) });
  } catch (e) {
    return fail(e);
  }
}
