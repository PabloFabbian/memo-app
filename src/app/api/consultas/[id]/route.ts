import { NextResponse, type NextRequest } from 'next/server';
import { deleteConsulta, updateConsulta } from '@/lib/consultasRepo';
import { asInt, fail, readJson, unlockedSet } from '@/lib/http';
import { RepoError } from '@/lib/repo';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const id = asInt((await ctx.params).id);
    if (id === null) throw new RepoError('invalid', 'id');
    return NextResponse.json({ consultas: await updateConsulta(id, asInt(req.nextUrl.searchParams.get('folder')), await readJson(req), await unlockedSet()) });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  try {
    const id = asInt((await ctx.params).id);
    if (id === null) throw new RepoError('invalid', 'id');
    return NextResponse.json({ consultas: await deleteConsulta(id, asInt(req.nextUrl.searchParams.get('folder')), await unlockedSet()) });
  } catch (e) {
    return fail(e);
  }
}
