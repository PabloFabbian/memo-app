import { NextResponse, type NextRequest } from 'next/server';
import { asInt, fail, readJson, unlockedSet } from '@/lib/http';
import { RepoError } from '@/lib/repo';
import { clearReminder, saveReminder } from '@/lib/remindersRepo';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

async function noteId(ctx: Ctx): Promise<number> {
  const id = asInt((await ctx.params).id);
  if (id === null) throw new RepoError('invalid', 'id');
  return id;
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  try {
    const id = await noteId(ctx);
    const body = await readJson(req);
    return NextResponse.json({ reminders: await saveReminder(id, body.at, await unlockedSet()) });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  try {
    return NextResponse.json({ reminders: await clearReminder(await noteId(ctx), await unlockedSet()) });
  } catch (e) {
    return fail(e);
  }
}
