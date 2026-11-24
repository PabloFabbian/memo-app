import { NextResponse, type NextRequest } from 'next/server';
import { asInt, asString, fail, readJson, setUnlocked, sleep, unlockedSet } from '@/lib/http';
import { RepoError, checkFolderPassword } from '@/lib/repo';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const id = asInt((await ctx.params).id);
    if (id === null) throw new RepoError('invalid', 'id');
    const b = await readJson(req);
    const ok = await checkFolderPassword(id, asString(b.password) ?? '');
    if (!ok) {
      await sleep(800);
      return NextResponse.json({ error: 'wrong_password' }, { status: 401 });
    }
    const ids = await unlockedSet();
    ids.add(id);
    const res = NextResponse.json({ ok: true });
    setUnlocked(res, ids);
    return res;
  } catch (e) {
    return fail(e);
  }
}
