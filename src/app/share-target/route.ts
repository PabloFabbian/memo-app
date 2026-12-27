import { NextResponse, type NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

const back = (req: NextRequest, flag: string) => NextResponse.redirect(new URL(`/?share=${flag}`, req.url), 303);

export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const text = ['url', 'text', 'title']
      .map((name) => form.get(name))
      .filter((value): value is string => typeof value === 'string')
      .join(' ');
    const found = text.match(/https?:\/\/[^\s<>"']+/);
    if (found) return NextResponse.redirect(new URL(`/?share=2&link=${encodeURIComponent(found[0])}`, req.url), 303);
  } catch {
    return back(req, '0');
  }
  return back(req, '0');
}

export function GET(req: NextRequest) {
  return back(req, '0');
}
