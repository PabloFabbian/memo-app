import { NextResponse, type NextRequest } from 'next/server';
import { hasGoogleEnv } from '@/lib/gcal/config';
import { editMirror } from '@/lib/gcal/sync';
import { asString, fail, readJson } from '@/lib/http';
import { RepoError } from '@/lib/repo';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    if (!hasGoogleEnv()) throw new RepoError('invalid', 'not configured');
    const { id } = await ctx.params;
    const b = await readJson(req);
    const event = await editMirror(id, {
      title: asString(b.title) ?? undefined,
      date: asString(b.date) ?? undefined,
      time: 'time' in b ? (b.time === null ? null : (asString(b.time) ?? undefined)) : undefined,
      color: 'color' in b ? (b.color === null ? null : (asString(b.color) ?? undefined)) : undefined,
    });
    return NextResponse.json({ event });
  } catch (e) {
    return fail(e);
  }
}
