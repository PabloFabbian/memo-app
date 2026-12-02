import { NextResponse, type NextRequest } from 'next/server';
import { audioBlobKind } from '@/lib/audios';
import { AUDIO_READ_BYTES } from '@/lib/song';
import { asInt, fail, unlockedSet } from '@/lib/http';
import { parseRange } from '@/lib/range';
import { RepoError, getAudio, readBlobRange } from '@/lib/repo';
import { openVoice } from '@/lib/telegramVoice';

export const dynamic = 'force-dynamic';

const CACHE = 'private, max-age=3600';

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const id = asInt((await ctx.params).id);
    if (id === null) throw new RepoError('invalid', 'id');
    const source = await getAudio(id, asInt(req.nextUrl.searchParams.get('a')), await unlockedSet());
    if (!source) throw new RepoError('not_found', 'audio');

    if (source.kind === 'local') {
      const range = parseRange(req.headers.get('range'), source.size);
      const base = { 'content-type': source.mime, 'cache-control': CACHE, 'accept-ranges': 'bytes', 'x-content-type-options': 'nosniff' };
      if (range === 'unsatisfiable') return new NextResponse(null, { status: 416, headers: { ...base, 'content-range': `bytes */${source.size}` } });
      const [start, wanted] = range ?? [0, source.size - 1];
      const end = Math.min(wanted, start + AUDIO_READ_BYTES - 1);
      const partial = range !== null || end < source.size - 1;
      const chunk = await readBlobRange(id, audioBlobKind(source.audioId), start, end);
      if (!chunk) throw new RepoError('not_found', 'audio');
      const headers = new Headers({ ...base, 'content-length': String(chunk.length) });
      if (partial) headers.set('content-range', `bytes ${start}-${end}/${source.size}`);
      return new NextResponse(new Uint8Array(chunk), { status: partial ? 206 : 200, headers });
    }

    const upstream = await openVoice(source.fileId, req.headers.get('range'));
    if (!upstream || !upstream.body) throw new RepoError('not_found', 'audio');
    const headers = new Headers({ 'content-type': 'audio/ogg', 'cache-control': CACHE, 'accept-ranges': 'bytes' });
    for (const name of ['content-length', 'content-range']) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new NextResponse(upstream.body, { status: upstream.status === 206 ? 206 : 200, headers });
  } catch (e) {
    return fail(e);
  }
}
