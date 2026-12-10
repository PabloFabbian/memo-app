import { NextResponse, type NextRequest } from 'next/server';
import { kickSync } from '@/lib/gcal/kick';
import { asInt, fail, unlockedSet } from '@/lib/http';
import { kickReminders } from '@/lib/remindersKick';
import { loadState } from '@/lib/state';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const p = req.nextUrl.searchParams;
    const filter = p.get('filter');
    const folder = p.get('folder');
    const state = await loadState({
      unlocked: await unlockedSet(),
      folderId: folder === 'none' ? 'none' : asInt(folder),
      filter: filter === 'tasks' || filter === 'events' ? filter : undefined,
      q: p.get('q') ?? undefined,
      limit: asInt(p.get('limit')) ?? undefined,
      notes: p.get('notes') !== '0',
      folders: p.get('folders') !== '0',
    });
    kickSync({ due: true });
    kickReminders();
    return NextResponse.json(state);
  } catch (e) {
    return fail(e);
  }
}
