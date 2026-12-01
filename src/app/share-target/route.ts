import { NextResponse, type NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

const back = (req: NextRequest, flag: string) => NextResponse.redirect(new URL(`/?share=${flag}`, req.url), 303);

export function POST(req: NextRequest) {
  return back(req, '0');
}

export function GET(req: NextRequest) {
  return back(req, '0');
}
