import { NextResponse, type NextRequest } from 'next/server';
import { setSongAlbum } from '@/lib/albumsRepo';
import { asInt, fail, readJson, unlockedSet } from '@/lib/http';
import { RepoError } from '@/lib/repo';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ noteId: string }> };

export async function PUT(req: NextRequest, ctx: Ctx) {
  try {
    const noteId = asInt((await ctx.params).noteId);
    if (noteId === null) throw new RepoError('invalid', 'id');
    return NextResponse.json({ albums: await setSongAlbum(noteId, (await readJson(req)).albumId ?? null, await unlockedSet()) });
  } catch (e) {
    return fail(e);
  }
}
