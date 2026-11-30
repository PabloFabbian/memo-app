import { NextResponse, type NextRequest } from 'next/server';
import { kickSync } from '@/lib/gcal/kick';
import { asInt, asString, fail, readJson, unlockedSet } from '@/lib/http';
import { RepoError, deleteFolder, listFolders, updateFolder } from '@/lib/repo';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

async function folderId(ctx: Ctx): Promise<number> {
  const id = asInt((await ctx.params).id);
  if (id === null) throw new RepoError('invalid', 'id');
  return id;
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const id = await folderId(ctx);
    const b = await readJson(req);
    const unlocked = await unlockedSet();
    await updateFolder(id, {
      name: asString(b.name) ?? undefined,
      color: 'color' in b ? asString(b.color) : undefined,
      parentId: 'parentId' in b ? (b.parentId === null ? null : asInt(b.parentId)) : undefined,
      unlocked,
    });
    kickSync();
    return NextResponse.json({ folders: await listFolders(unlocked) });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  try {
    const id = await folderId(ctx);
    const unlocked = await unlockedSet();
    await deleteFolder(id, unlocked);
    kickSync();
    return NextResponse.json({ folders: await listFolders(unlocked) });
  } catch (e) {
    return fail(e);
  }
}
