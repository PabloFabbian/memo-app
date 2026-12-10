import { NextResponse, type NextRequest } from 'next/server';
import { createConsulta, listConsultas } from '@/lib/consultasRepo';
import { asInt, fail, readJson, unlockedSet } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    return NextResponse.json({ consultas: await listConsultas(asInt(req.nextUrl.searchParams.get('folder')), await unlockedSet()) });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    return NextResponse.json({ consultas: await createConsulta(await readJson(req), await unlockedSet()) }, { status: 201 });
  } catch (e) {
    return fail(e);
  }
}
