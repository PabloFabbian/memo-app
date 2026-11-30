import { NextResponse, type NextRequest } from 'next/server';
import { handleUpdate, type TgUpdate } from '@/lib/bot';
import { kickSync } from '@/lib/gcal/kick';
import { safeEqual } from '@/lib/session';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function POST(req: NextRequest) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: 'not_configured' }, { status: 503 });
  const given = req.headers.get('x-telegram-bot-api-secret-token') ?? '';
  if (!safeEqual(given, secret)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  try {
    await handleUpdate((await req.json()) as TgUpdate);
    kickSync();
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
