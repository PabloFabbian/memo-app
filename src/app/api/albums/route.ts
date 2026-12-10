import { NextResponse, type NextRequest } from 'next/server';
import { createAlbum, listAlbums } from '@/lib/albumsRepo';
import { fail, readJson, unlockedSet } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return NextResponse.json({ albums: await listAlbums(await unlockedSet()) });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    return NextResponse.json({ albums: await createAlbum(await readJson(req), await unlockedSet()) }, { status: 201 });
  } catch (e) {
    return fail(e);
  }
}
