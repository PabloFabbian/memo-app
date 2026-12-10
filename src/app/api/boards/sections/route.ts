import { NextResponse, type NextRequest } from 'next/server';
import { createSection } from '@/lib/boardsRepo';
import { fail, readJson, unlockedSet } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await readJson(req);
    return NextResponse.json(await createSection(body.folderId, body.name, await unlockedSet()), { status: 201 });
  } catch (e) {
    return fail(e);
  }
}
