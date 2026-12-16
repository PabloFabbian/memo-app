import { NextResponse, type NextRequest } from 'next/server';
import { fail, readJson, unlockedSet } from '@/lib/http';
import { reorderSongs, songOrder } from '@/lib/repo';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return NextResponse.json({ ids: await songOrder(await unlockedSet()) });
  } catch (e) {
    return fail(e);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const b = await readJson(req);
    await reorderSongs(b.ids, await unlockedSet());
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
