import { NextResponse, type NextRequest } from 'next/server';
import { fail, readJson, unlockedSet } from '@/lib/http';
import { RepoError, importNotes, type ImportItem } from '@/lib/repo';
import { waClientId } from '@/lib/waid';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const b = await readJson(req);
    const raw = Array.isArray(b.items) ? b.items : [];
    if (raw.length === 0 || raw.length > 200) throw new RepoError('invalid', 'items');
    const items: ImportItem[] = [];
    for (const entry of raw as Record<string, unknown>[]) {
      const at = typeof entry.at === 'string' ? new Date(entry.at) : null;
      const text = typeof entry.text === 'string' ? entry.text : '';
      const occ = typeof entry.occ === 'number' && Number.isInteger(entry.occ) && entry.occ > 0 ? entry.occ : 1;
      if (!at || Number.isNaN(at.getTime()) || !text.trim()) continue;
      items.push({ clientId: waClientId(at.toISOString(), text, occ), body: text, createdAt: at });
    }
    return NextResponse.json(await importNotes(items, await unlockedSet()));
  } catch (e) {
    return fail(e);
  }
}
