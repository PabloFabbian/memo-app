import { NextResponse, type NextRequest } from 'next/server';
import { fail, readJson, unlockedSet } from '@/lib/http';
import { listFolders, reorderRoots } from '@/lib/repo';

export const dynamic = 'force-dynamic';

export async function PUT(req: NextRequest) {
  try {
    const b = await readJson(req);
    await reorderRoots(b.ids);
    return NextResponse.json({ folders: await listFolders(await unlockedSet()) });
  } catch (e) {
    return fail(e);
  }
}
