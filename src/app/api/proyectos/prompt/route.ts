import { NextResponse, type NextRequest } from 'next/server';
import { fail, readJson } from '@/lib/http';
import { getPromptTemplate, savePromptTemplate } from '@/lib/repo';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return NextResponse.json(await getPromptTemplate());
  } catch (e) {
    return fail(e);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const b = await readJson(req);
    return NextResponse.json(await savePromptTemplate(b.template));
  } catch (e) {
    return fail(e);
  }
}
