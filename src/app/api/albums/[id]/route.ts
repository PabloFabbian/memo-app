import { NextResponse, type NextRequest } from 'next/server';
import { deleteAlbum, updateAlbum } from '@/lib/albumsRepo';
import { asInt, fail, readJson, unlockedSet } from '@/lib/http';
import { RepoError } from '@/lib/repo';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

async function albumId(ctx: Ctx): Promise<number> {
  const id = asInt((await ctx.params).id);
  if (id === null) throw new RepoError('invalid', 'id');
  return id;
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const id = await albumId(ctx);
    return NextResponse.json({ albums: await updateAlbum(id, await readJson(req), await unlockedSet()) });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  try {
    const id = await albumId(ctx);
    return NextResponse.json({ albums: await deleteAlbum(id, await unlockedSet()) });
  } catch (e) {
    return fail(e);
  }
}
