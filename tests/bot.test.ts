import { beforeAll, describe, expect, it, vi } from 'vitest';

process.env.MN_DB = 'pglite';
process.env.MN_PGLITE_DIR = 'memory://';
process.env.SESSION_SECRET = 'test-secret-test-secret';
process.env.TELEGRAM_ALLOWED_USER_ID = '42';

const sent: string[] = [];
const keyboards: unknown[] = [];
const edits: { text?: string; keyboard: unknown }[] = [];
vi.mock('@/lib/telegram', () => ({
  sendMessage: async (_chat: number, text: string, keyboard?: unknown) => {
    sent.push(text);
    keyboards.push(keyboard);
  },
  editMessage: async (_chat: number, _id: number, text: string, keyboard: unknown) => {
    edits.push({ text, keyboard });
  },
  editKeyboard: async (_chat: number, _id: number, keyboard: unknown) => {
    edits.push({ keyboard });
  },
  answerCallback: async () => {},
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
    expect(sent[0]).toContain('Guardado · Médico Clínico › Odontología');
    expect(sent[0]).toContain('Evento creado');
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

  it('offers to change the folder and applies the choice from the callback', async () => {
    sent.length = 0;
    keyboards.length = 0;
    edits.length = 0;
    await bot.handleUpdate({ update_id: 7, message: { ...base, message_id: 7, text: 'algo suelto sin pistas' } });
    expect(sent[0]).toContain('Sin carpeta');
    const note = (await repo.listNotes({ q: 'algo suelto sin pistas', unlocked: new Set() })).notes[0];
    expect(JSON.stringify(keyboards[0])).toContain(`c:${note.id}`);

    const cb = { id: 'x', from: { id: 42 }, message: { message_id: 9, chat: { id: 1 } } };
    await bot.handleUpdate({ update_id: 8, callback_query: { ...cb, data: `c:${note.id}` } });
    const choices = JSON.stringify(edits[0].keyboard);
    expect(choices).toContain('Música');

    const folders = await repo.listFolders(new Set());
    const musica = folders.find((f) => f.key === 'musica')!;
    await bot.handleUpdate({ update_id: 9, callback_query: { ...cb, data: `m:${note.id}:${musica.id}` } });
    expect(edits[1].text).toContain('Guardado · Música');
    const moved = (await repo.listNotes({ q: 'algo suelto sin pistas', unlocked: new Set() })).notes[0];
    expect(moved.folderId).toBe(musica.id);

    await bot.handleUpdate({ update_id: 10, callback_query: { ...cb, from: { id: 7 }, data: `m:${note.id}:0` } });
    expect((await repo.listNotes({ q: 'algo suelto sin pistas', unlocked: new Set() })).notes[0].folderId).toBe(musica.id);
  });

  it('guarda el formato nativo de Telegram como símbolos', async () => {
    sent.length = 0;
    await bot.handleUpdate({
      update_id: 11,
      message: {
        ...base,
        message_id: 11,
        text: 'Comprar yerba y azúcar',
        entities: [
          { type: 'bold', offset: 0, length: 7 },
          { type: 'italic', offset: 8, length: 5 },
          { type: 'strikethrough', offset: 16, length: 6 },
        ],
      },
    });
    const note = (await repo.listNotes({ q: 'comprar yerba', unlocked: new Set() })).notes[0];
    expect(note.body).toBe('*Comprar* _yerba_ y ~azúcar~');
    expect(note.isTask).toBe(true);
  });

  it('el formato de una descripción de foto también se guarda', async () => {
    await bot.handleUpdate({
      update_id: 12,
      message: { ...base, message_id: 12, caption: 'Receta de la abuela', caption_entities: [{ type: 'bold', offset: 0, length: 6 }], photo: [{ file_id: 'p', width: 1, height: 1 }] } as never,
    });
    const note = (await repo.listNotes({ q: 'receta abuela', unlocked: new Set() })).notes[0];
    expect(note.body).toBe('*Receta* de la abuela');
  });

  it('las listas del bot muestran el texto sin símbolos', async () => {
    sent.length = 0;
    await bot.handleUpdate({ update_id: 13, message: { ...base, message_id: 13, text: '*Turno* con _Julieta_ mañana 15:30' } });
    sent.length = 0;
    await bot.handleUpdate({ update_id: 14, message: { ...base, message_id: 14, text: '/hoy' } });
    await bot.handleUpdate({ update_id: 15, message: { ...base, message_id: 15, text: '/pendientes' } });
    const all = sent.join('\n');
    expect(all).toContain('Turno con Julieta');
    expect(all).not.toContain('*Turno*');
    expect(all).toContain('Comprar yerba y azúcar');
    expect(all).not.toContain('*Comprar*');
  });

  it('la ayuda explica el formato', async () => {
    sent.length = 0;
    await bot.handleUpdate({ update_id: 16, message: { ...base, message_id: 16, text: '/ayuda' } });
    expect(sent[0]).toContain('*negrita*');
  });
});
