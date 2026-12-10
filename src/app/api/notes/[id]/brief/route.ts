import { NextResponse, type NextRequest } from 'next/server';
import { generateBrief } from '@/lib/brief';
import { asInt, fail, readJson, unlockedSet } from '@/lib/http';
import { RepoError } from '@/lib/repo';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const id = asInt((await ctx.params).id);
    if (id === null) throw new RepoError('invalid', 'id');
    const b = await readJson(req);
    const brief = await generateBrief(id, { transcript: b.transcript, sideA: b.sideA, sideB: b.sideB, heldOn: b.heldOn }, await unlockedSet());
    return NextResponse.json(brief);
  } catch (e) {
    return fail(e);
  }
}
