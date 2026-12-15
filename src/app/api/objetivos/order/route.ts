import { NextResponse, type NextRequest } from 'next/server';
import { asInt, fail, readJson, unlockedSet } from '@/lib/http';
import { RepoError, reorderGoals } from '@/lib/repo';

export const dynamic = 'force-dynamic';

export async function PUT(req: NextRequest) {
  try {
    const b = await readJson(req);
    const folderId = asInt(b.folderId);
    if (folderId === null) throw new RepoError('invalid', 'folderId');
    await reorderGoals(folderId, b.ids, await unlockedSet());
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
