import { NextResponse, type NextRequest } from 'next/server';
import { kickSync } from '@/lib/gcal/kick';
import { asInt, asLink, asSong, asString, fail, readJson, unlockedSet } from '@/lib/http';
import { RepoError, deleteNote, updateNote } from '@/lib/repo';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

async function noteId(ctx: Ctx): Promise<number> {
  const id = asInt((await ctx.params).id);
  if (id === null) throw new RepoError('invalid', 'id');
  return id;
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const id = await noteId(ctx);
    const b = await readJson(req);
    const note = await updateNote(id, {
      body: asString(b.body) ?? undefined,
      folderId: 'folderId' in b ? (b.folderId === null ? null : asInt(b.folderId)) : undefined,
      done: typeof b.done === 'boolean' ? b.done : undefined,
      isTask: typeof b.isTask === 'boolean' ? b.isTask : undefined,
      eventAt: 'eventAt' in b ? asString(b.eventAt) : undefined,
      song: asSong(b.song) ?? undefined,
      link: asLink(b.link),
      reflection: asString(b.reflection) ?? undefined,
      reviewed: typeof b.reviewed === 'boolean' ? b.reviewed : undefined,
      unlocked: await unlockedSet(),
    });
    kickSync();
    return NextResponse.json({ note });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  try {
    await deleteNote(await noteId(ctx), await unlockedSet());
    kickSync();
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
