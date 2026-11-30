import { NextResponse, type NextRequest } from 'next/server';
import { kickSync } from '@/lib/gcal/kick';
import { asString, fail, readJson, unlockedSet } from '@/lib/http';
import { RepoError, deleteImports, importNotes, listImports, type ImportItem } from '@/lib/repo';
import { waClientId } from '@/lib/waid';
import { chatLabel } from '@/lib/whatsapp';

export const dynamic = 'force-dynamic';

const batchOf = (value: unknown): string | null => {
  const label = asString(value);
  return label && label.trim() ? chatLabel(label) : null;
};

export async function GET() {
  try {
    return NextResponse.json(await listImports(await unlockedSet()));
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    const b = await readJson(req);
    const raw = Array.isArray(b.items) ? b.items : [];
    if (raw.length === 0 || raw.length > 200) throw new RepoError('invalid', 'items');
    const batch = batchOf(b.batch);
    const items: ImportItem[] = [];
    for (const entry of raw as (Record<string, unknown> | null)[]) {
      if (!entry || typeof entry !== 'object') continue;
      const at = typeof entry.at === 'string' ? new Date(entry.at) : null;
      const text = typeof entry.text === 'string' ? entry.text : '';
      const occ = typeof entry.occ === 'number' && Number.isInteger(entry.occ) && entry.occ > 0 ? entry.occ : 1;
      if (!at || Number.isNaN(at.getTime()) || !text.trim()) continue;
      items.push({ clientId: waClientId(at.toISOString(), text, occ, batch ?? ''), body: text, createdAt: at });
    }
    const result = await importNotes(items, await unlockedSet(), batch);
    kickSync();
    return NextResponse.json(result);
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const b = await readJson(req);
    const batch = batchOf(b.batch);
    const target = batch ? { batch } : b.legacy === true ? { legacy: true as const } : null;
    if (!target) throw new RepoError('invalid', 'target');
    const result = await deleteImports(target, await unlockedSet());
    kickSync();
    return NextResponse.json(result);
  } catch (e) {
    return fail(e);
  }
}
