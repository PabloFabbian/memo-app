import { NextResponse, type NextRequest } from 'next/server';
import { fail, readJson } from '@/lib/http';
import { HabitError, saveHabit } from '@/lib/habitRepo';
import { RepoError } from '@/lib/repo';

export const dynamic = 'force-dynamic';

export async function PUT(req: NextRequest) {
  try {
    const body = await readJson(req);
    return NextResponse.json({ habit: await saveHabit({ start: body.start, name: body.name, mode: body.mode }) });
  } catch (e) {
    return fail(e instanceof HabitError ? new RepoError('invalid', e.field) : e);
  }
}
