import { NextResponse, type NextRequest } from 'next/server';
import { asInt, fail, unlockedSet } from '@/lib/http';
import { RepoError, listDocs } from '@/lib/repo';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const folder = asInt(req.nextUrl.searchParams.get('folder'));
    if (folder === null) throw new RepoError('invalid', 'folder');
    const briefs = req.nextUrl.searchParams.get('briefs') === '1';
    return NextResponse.json({ docs: await listDocs(folder, await unlockedSet(), briefs) });
  } catch (e) {
    return fail(e);
  }
}
