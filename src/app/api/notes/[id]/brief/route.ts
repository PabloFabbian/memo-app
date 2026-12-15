import { after, NextResponse, type NextRequest } from 'next/server';
import { briefJob, generateBrief, runBriefJob, startBriefJob } from '@/lib/brief';
import { asInt, fail, readJson, unlockedSet } from '@/lib/http';
import { RepoError, getDoc } from '@/lib/repo';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type Ctx = { params: Promise<{ id: string }> };

async function noteId(ctx: Ctx): Promise<number> {
  const id = asInt((await ctx.params).id);
  if (id === null) throw new RepoError('invalid', 'id');
  return id;
}

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const id = await noteId(ctx);
    await getDoc(id, await unlockedSet());
    return NextResponse.json(await briefJob(id));
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const id = await noteId(ctx);
    const b = await readJson(req);
    if (b.auto === true) {
      const unlocked = await unlockedSet();
      const started = await startBriefJob(id, b.transcript, unlocked);
      if (started) after(() => runBriefJob(id, unlocked));
      return NextResponse.json(started ? { state: 'running' } : await briefJob(id), { status: 202 });
    }
    const brief = await generateBrief(id, { transcript: b.transcript, sideA: b.sideA, sideB: b.sideB, heldOn: b.heldOn }, await unlockedSet());
    return NextResponse.json(brief);
  } catch (e) {
    return fail(e);
  }
}
