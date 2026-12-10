import { NextResponse, type NextRequest } from 'next/server';
import { getBoard } from '@/lib/boardsRepo';
import { asInt, fail, unlockedSet } from '@/lib/http';
import { RepoError } from '@/lib/repo';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const folderId = asInt(req.nextUrl.searchParams.get('folder'));
    if (folderId === null) throw new RepoError('invalid', 'folder');
    return NextResponse.json(await getBoard(folderId, await unlockedSet()));
  } catch (e) {
    return fail(e);
  }
}
