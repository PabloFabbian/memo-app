import { NextResponse, type NextRequest } from 'next/server';
import { kickSync } from '@/lib/gcal/kick';
import { asInt, asSong, asString, fail, readJson, unlockedSet } from '@/lib/http';
import { createNote, listNotes } from '@/lib/repo';
import type { NoteFilter } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const p = req.nextUrl.searchParams;
    const filter = p.get('filter');
    const page = await listNotes({
      folderId: p.get('folder') === 'none' ? 'none' : asInt(p.get('folder')),
      q: p.get('q') ?? undefined,
      filter: filter === 'tasks' || filter === 'events' ? (filter as NoteFilter) : undefined,
      cursor: p.get('cursor'),
      limit: asInt(p.get('limit')) ?? undefined,
      unlocked: await unlockedSet(),
    });
    return NextResponse.json(page);
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    const b = await readJson(req);
    const when = asString(b.createdAt) ? new Date(asString(b.createdAt) as string) : new Date();
    const valid = !Number.isNaN(when.getTime()) && when.getTime() < Date.now() + 5 * 60 * 1000;
    const result = await createNote({
      clientId: asString(b.clientId) ?? '',
      body: asString(b.body) ?? '',
      source: 'web',
      createdAt: valid ? when : new Date(),
      folderId: b.folderId === undefined || b.folderId === null ? null : asInt(b.folderId),
      song: asSong(b.song),
      unlocked: await unlockedSet(),
    });
    kickSync();
    return NextResponse.json(result, { status: result.duplicate ? 200 : 201 });
  } catch (e) {
    return fail(e);
  }
}
