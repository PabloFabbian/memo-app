import { NextResponse, type NextRequest } from 'next/server';
import { asInt, fail, unlockedSet } from '@/lib/http';
import { RepoError, getAudio } from '@/lib/repo';
import { openFile } from '@/lib/telegram';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const id = asInt((await ctx.params).id);
    if (id === null) throw new RepoError('invalid', 'id');
    const fileId = await getAudio(id, await unlockedSet());
    if (!fileId) throw new RepoError('not_found', 'audio');
    const upstream = await openFile(fileId, req.headers.get('range'));
    if (!upstream || !upstream.body) throw new RepoError('not_found', 'audio');
    const headers = new Headers({ 'content-type': 'audio/ogg', 'cache-control': 'private, max-age=3600', 'accept-ranges': 'bytes' });
    for (const name of ['content-length', 'content-range']) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new NextResponse(upstream.body, { status: upstream.status === 206 ? 206 : 200, headers });
  } catch (e) {
    return fail(e);
  }
}
