import { NextResponse, type NextRequest } from 'next/server';
import { setAlbumSongs } from '@/lib/albumsRepo';
import { asInt, fail, readJson, unlockedSet } from '@/lib/http';
import { RepoError } from '@/lib/repo';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function PUT(req: NextRequest, ctx: Ctx) {
  try {
    const id = asInt((await ctx.params).id);
    if (id === null) throw new RepoError('invalid', 'id');
    return NextResponse.json({ albums: await setAlbumSongs(id, (await readJson(req)).noteIds, await unlockedSet()) });
  } catch (e) {
    return fail(e);
  }
}
