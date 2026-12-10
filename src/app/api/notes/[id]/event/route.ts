import { NextResponse, type NextRequest } from 'next/server';
import { kickSync } from '@/lib/gcal/kick';
import { asInt, asString, fail, readJson, unlockedSet } from '@/lib/http';
import { RepoError, editEvent } from '@/lib/repo';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const id = asInt((await ctx.params).id);
    if (id === null) throw new RepoError('invalid', 'id');
    const b = await readJson(req);
    const note = await editEvent(id, {
      title: asString(b.title) ?? undefined,
      date: asString(b.date) ?? undefined,
      time: 'time' in b ? (b.time === null ? null : (asString(b.time) ?? undefined)) : undefined,
      color: 'color' in b ? (b.color === null ? null : (asString(b.color) ?? undefined)) : undefined,
      unlocked: await unlockedSet(),
    });
    kickSync();
    return NextResponse.json({ note });
  } catch (e) {
    return fail(e);
  }
}
