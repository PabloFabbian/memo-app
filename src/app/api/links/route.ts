import { NextResponse, type NextRequest } from 'next/server';
import { fail, readJson, unlockedSet } from '@/lib/http';
import { addLink, listLinks, removeLink } from '@/lib/repo';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return NextResponse.json({ links: await listLinks(await unlockedSet()) });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    const b = await readJson(req);
    return NextResponse.json({ links: await addLink(b.anchor, b.noteId, await unlockedSet()) });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const b = await readJson(req);
    return NextResponse.json({ links: await removeLink(b.anchor, b.noteId, await unlockedSet()) });
  } catch (e) {
    return fail(e);
  }
}
