import { beforeAll, describe, expect, it, vi } from 'vitest';

process.env.MN_DB = 'pglite';
process.env.MN_PGLITE_DIR = 'memory://';
process.env.SESSION_SECRET = 'test-secret-test-secret';
process.env.TELEGRAM_ALLOWED_USER_ID = '42';

const sent: string[] = [];
vi.mock('@/lib/telegram', () => ({
  sendMessage: async (_chat: number, text: string) => {
    sent.push(text);
  },
  call: async () => ({}),
  openFile: async () => null,
}));

const base = { date: Math.floor(Date.now() / 1000), chat: { id: 1 }, from: { id: 42 } };

describe('bot', () => {
  let bot: typeof import('@/lib/bot');
  let repo: typeof import('@/lib/repo');
  beforeAll(async () => {
    bot = await import('@/lib/bot');
    repo = await import('@/lib/repo');
  });

  it('saves text and replies with folder', async () => {
    sent.length = 0;
    await bot.handleUpdate({ update_id: 1, message: { ...base, message_id: 1, text: 'Turno dentista mañana 10:00' } });
    expect(sent[0]).toContain('Médico Clínico · Odontología');
    expect(sent[0]).toContain('🗓');
  });

  it('is idempotent on retries', async () => {
    sent.length = 0;
    const update = { update_id: 2, message: { ...base, message_id: 2, text: 'Comprar pilas' } };
    await bot.handleUpdate(update);
    await bot.handleUpdate(update);
    expect(sent.length).toBe(1);
    const page = await repo.listNotes({ q: 'comprar pilas', unlocked: new Set() });
    expect(page.notes.length).toBe(1);
    expect(page.notes[0].source).toBe('telegram');
  });

  it('ignores other users', async () => {
    sent.length = 0;
    await bot.handleUpdate({ update_id: 3, message: { ...base, from: { id: 7 }, message_id: 3, text: 'hola' } });
    expect(sent.length).toBe(0);
  });

  it('stores voice notes', async () => {
    sent.length = 0;
    await bot.handleUpdate({ update_id: 4, message: { ...base, message_id: 4, voice: { file_id: 'abc', duration: 12 } } });
    expect(sent[0]).toContain('0:12');
    const page = await repo.listNotes({ q: 'nota de voz', unlocked: new Set() });
    expect(page.notes[0].hasAudio).toBe(true);
    expect(page.notes[0].audioSeconds).toBe(12);
  });

  it('lists pending tasks and events', async () => {
    sent.length = 0;
    await bot.handleUpdate({ update_id: 5, message: { ...base, message_id: 5, text: '/pendientes' } });
    expect(sent[0]).toContain('Comprar pilas');
    sent.length = 0;
    await bot.handleUpdate({ update_id: 6, message: { ...base, message_id: 6, text: '/hoy' } });
    expect(sent[0]).toContain('dentista');
  });
});
