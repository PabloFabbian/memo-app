import { NextResponse, type NextRequest } from 'next/server';
import { asInt, asString, fail, readJson, setUnlocked, unlockedSet } from '@/lib/http';
import { createFolder, listFolders } from '@/lib/repo';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return NextResponse.json({ folders: await listFolders(await unlockedSet()) });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    const b = await readJson(req);
    const unlocked = await unlockedSet();
    const created = await createFolder({
      name: asString(b.name) ?? '',
      parentId: b.parentId === undefined || b.parentId === null ? null : asInt(b.parentId),
      color: asString(b.color),
      password: asString(b.password),
      unlocked,
    });
    if (created.protected) unlocked.add(created.id);
    const res = NextResponse.json({ folders: await listFolders(unlocked) }, { status: 201 });
    if (created.protected) setUnlocked(res, unlocked);
    return res;
  } catch (e) {
    return fail(e);
  }
}
