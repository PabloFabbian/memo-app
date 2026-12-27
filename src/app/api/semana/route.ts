import { NextResponse, type NextRequest } from 'next/server';
import { fail, readJson } from '@/lib/http';
import { RepoError } from '@/lib/repo';
import { loadSemana, saveSemana, SemanaError } from '@/lib/semanaRepo';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return NextResponse.json(await loadSemana());
  } catch (e) {
    return fail(e);
  }
}

export async function PUT(req: NextRequest) {
  try {
    return NextResponse.json(await saveSemana(await readJson(req)));
  } catch (e) {
    return fail(e instanceof SemanaError ? new RepoError('invalid', e.field) : e);
  }
}
