import { NextResponse, type NextRequest } from 'next/server';
import { fail, readJson } from '@/lib/http';
import { RepoError } from '@/lib/repo';
import { loadShare, saveShare, ShareError } from '@/lib/semanaShareRepo';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return NextResponse.json({ share: await loadShare() });
  } catch (e) {
    return fail(e);
  }
}

export async function PUT(req: NextRequest) {
  try {
    return NextResponse.json({ share: await saveShare(await readJson(req)) });
  } catch (e) {
    return fail(e instanceof ShareError ? new RepoError('invalid', e.field) : e);
  }
}
