import { NextResponse, type NextRequest } from 'next/server';
import { fail, readJson, unlockedSet } from '@/lib/http';
import { createExpense, listGastos } from '@/lib/repo';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return NextResponse.json(await listGastos(await unlockedSet()));
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    return NextResponse.json(await createExpense(await readJson(req), await unlockedSet()), { status: 201 });
  } catch (e) {
    return fail(e);
  }
}
