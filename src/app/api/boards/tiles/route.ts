import { NextResponse, type NextRequest } from 'next/server';
import { createTile } from '@/lib/boardsRepo';
import { fail, readJson, unlockedSet } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    return NextResponse.json(await createTile(await readJson(req), await unlockedSet()), { status: 201 });
  } catch (e) {
    return fail(e);
  }
}
