import { beforeAll, describe, expect, it } from 'vitest';
import { askGrok, grokConfigured, grokModel, GROK_MODEL, GrokError } from '@/lib/grok';
import { GROK_MESSAGES, GROK_STATUS, isGrokCode } from '@/lib/grokCodes';
import { dayAnchor, gcalAnchor, groupLinks, linkedIds, noteAnchor, parseAnchor, withNoteLink, withoutNoteLink } from '@/lib/links';
import { MIGRATIONS } from '@/lib/schema';
import { earlierBriefs, slashDate, type DocBrief } from '@/lib/proyectos';
import type { LinkDto, NoteDto } from '@/lib/types';

process.env.MN_DB = 'pglite';
process.env.MN_PGLITE_DIR = 'memory://';

type Repo = typeof import('@/lib/repo');
type Brief = typeof import('@/lib/brief');
let repo: Repo;
let brief: Brief;
const none = new Set<number>();

beforeAll(async () => {
  repo = await import('@/lib/repo');
  brief = await import('@/lib/brief');
  await repo.listFolders(none);
});

const reply = (status: number, body: unknown) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const answering = (text: unknown) => reply(200, { choices: [{ message: { role: 'assistant', content: text } }] });
const env = { XAI_API_KEY: 'test-key' };

describe('Grok client', () => {
  it('needs a key', async () => {
    expect(grokConfigured({})).toBe(false);
    expect(grokConfigured({ XAI_API_KEY: '   ' })).toBe(false);
    expect(grokConfigured(env)).toBe(true);
    await expect(askGrok('hola', { env: {}, fetch: (() => Promise.reject(new Error('no debería llamar'))) as typeof fetch })).rejects.toMatchObject({ code: 'not_configured' });
  });

  it('sends the prompt as a single user message with the key as bearer', async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    const send = ((url: string, init: RequestInit) => {
      seen.push({ url, init });
      return Promise.resolve(answering('  ## LADO A\n- algo  '));
    }) as unknown as typeof fetch;
    const out = await askGrok('Mi prompt', { env, fetch: send });
    expect(out).toEqual({ text: '## LADO A\n- algo', model: GROK_MODEL });
    expect(seen).toHaveLength(1);
    expect(seen[0].url).toBe('https://api.x.ai/v1/chat/completions');
    expect((seen[0].init.headers as Record<string, string>).authorization).toBe('Bearer test-key');
    const body = JSON.parse(String(seen[0].init.body));
    expect(body).toEqual({ model: GROK_MODEL, stream: false, messages: [{ role: 'user', content: 'Mi prompt' }] });
  });

  it('lets the model and the base URL be changed from the environment', async () => {
    expect(grokModel({})).toBe(GROK_MODEL);
    expect(grokModel({ XAI_MODEL: ' grok-nuevo ' })).toBe('grok-nuevo');
    let target = '';
    let model = '';
    const send = ((url: string, init: RequestInit) => {
      target = url;
      model = JSON.parse(String(init.body)).model;
      return Promise.resolve(answering('ok'));
    }) as unknown as typeof fetch;
    await askGrok('x', { env: { ...env, XAI_MODEL: 'grok-nuevo', XAI_BASE_URL: 'http://127.0.0.1:9/v1/' }, fetch: send });
    expect(target).toBe('http://127.0.0.1:9/v1/chat/completions');
    expect(model).toBe('grok-nuevo');
  });

  it('reads answers split into parts', async () => {
    const out = await askGrok('x', { env, fetch: (() => Promise.resolve(answering([{ type: 'text', text: 'uno ' }, { type: 'text', text: 'dos' }]))) as unknown as typeof fetch });
    expect(out.text).toBe('uno dos');
  });

  it.each([
    [401, '{"error":"bad key"}', 'rejected'],
    [403, '', 'rejected'],
    [429, '', 'rate_limited'],
    [404, '', 'model'],
    [400, '{"error":"The model grok-x does not exist"}', 'model'],
    [400, '{"error":"bad request"}', 'unavailable'],
    [500, '', 'unavailable'],
    [503, 'overloaded', 'unavailable'],
  ])('maps HTTP %i to %s', async (status, body, code) => {
    await expect(askGrok('x', { env, fetch: (() => Promise.resolve(reply(status, body))) as unknown as typeof fetch })).rejects.toMatchObject({ code });
  });

  it('treats an empty answer and a broken body as failures', async () => {
    await expect(askGrok('x', { env, fetch: (() => Promise.resolve(answering('   '))) as unknown as typeof fetch })).rejects.toMatchObject({ code: 'empty' });
    await expect(askGrok('x', { env, fetch: (() => Promise.resolve(reply(200, 'no es json'))) as unknown as typeof fetch })).rejects.toMatchObject({ code: 'empty' });
    await expect(askGrok('x', { env, fetch: (() => Promise.resolve(reply(200, { choices: [] }))) as unknown as typeof fetch })).rejects.toMatchObject({ code: 'empty' });
  });

  it('reports a network failure as unavailable and a slow answer as a timeout', async () => {
    await expect(askGrok('x', { env, fetch: (() => Promise.reject(new TypeError('fetch failed'))) as unknown as typeof fetch })).rejects.toMatchObject({ code: 'unavailable' });
    const hang = ((_url: unknown, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      })) as typeof fetch;
    await expect(askGrok('x', { env, fetch: hang, timeoutMs: 20 })).rejects.toMatchObject({ code: 'timeout' });
  });

  it('never puts the key in an error', async () => {
    const error = await askGrok('x', { env: { XAI_API_KEY: 'secreto-123' }, fetch: (() => Promise.resolve(reply(401, 'secreto-123'))) as unknown as typeof fetch }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GrokError);
    expect(String((error as Error).message)).not.toContain('secreto-123');
  });

  it('has a message and a status for every code', () => {
    for (const code of Object.keys(GROK_MESSAGES)) {
      expect(isGrokCode(code)).toBe(true);
      expect(GROK_STATUS[code as keyof typeof GROK_STATUS]).toBeGreaterThanOrEqual(400);
      expect(GROK_MESSAGES[code as keyof typeof GROK_MESSAGES].length).toBeGreaterThan(10);
    }
    expect(isGrokCode('otra')).toBe(false);
  });
});

describe('earlier briefs', () => {
  const doc = (noteId: number, date: string, hasBrief = true): DocBrief => ({ noteId, folderId: 1, title: `R${noteId}`, date, transcriptChars: 10, hasBrief, sideA: 'a', sideB: 'b' });

  it('keeps the previous meetings that have a brief, oldest first', () => {
    const list = [doc(9, '2026-12-01'), doc(8, '2026-11-20'), doc(7, '2026-11-10', false), doc(6, '2026-11-01'), doc(5, '2026-12-20')];
    expect(earlierBriefs(list, 9, '2026-12-01').map((d) => d.noteId)).toEqual([6, 8]);
  });

  it('caps the list at the most recent ones', () => {
    const list = Array.from({ length: 8 }, (_, i) => doc(8 - i, `2026-10-${String(8 - i).padStart(2, '0')}`));
    expect(earlierBriefs(list, 99, '2026-12-01').map((d) => d.noteId)).toEqual([4, 5, 6, 7, 8]);
    expect(earlierBriefs(list, 99, '2026-12-01', 2).map((d) => d.noteId)).toEqual([7, 8]);
  });

  it('writes dates the way the prompt shows them', () => {
    expect(slashDate('2026-12-03')).toBe('03/12/2026');
  });
});

describe('anchors', () => {
  it('builds and reads the three kinds', () => {
    expect(parseAnchor(noteAnchor(12))).toEqual({ kind: 'note', id: 12 });
    expect(parseAnchor(dayAnchor('2026-12-10'))).toEqual({ kind: 'day', day: '2026-12-10' });
    expect(parseAnchor(gcalAnchor('abc_20261210T150000Z'))).toEqual({ kind: 'gcal', id: 'abc_20261210T150000Z' });
  });

  it('rejects what is not an anchor', () => {
    for (const bad of ['', 'note:', 'note:0', 'note:-1', 'note:1.5', 'note:1234567890', 'day:2026-02-30', 'day:26-1-1', 'day:1999-01-01', 'gcal:', 'gcal:a b', 'gcal:' + 'x'.repeat(201), 'otro:1', 12, null, undefined, {}]) {
      expect(parseAnchor(bad)).toBeNull();
    }
  });
});

describe('link lists', () => {
  const note = (id: number): NoteDto => ({ id, clientId: `c${id}`, body: `n${id}` }) as NoteDto;
  const link = (anchor: string, id: number): LinkDto => ({ anchor, note: note(id) });

  it('groups by anchor', () => {
    const grouped = groupLinks([link('day:2026-12-10', 1), link('note:5', 2), link('day:2026-12-10', 3)]);
    expect(grouped.get('day:2026-12-10')?.map((n) => n.id)).toEqual([1, 3]);
    expect(grouped.get('note:5')?.map((n) => n.id)).toEqual([2]);
    expect(grouped.get('note:9')).toBeUndefined();
  });

  it('lists what a picker must leave out', () => {
    const map = groupLinks([link('note:5', 2), link('note:5', 3), link('day:2030-01-01', 4)]);
    expect(linkedIds(map, 'note:5')).toEqual([5, 2, 3]);
    expect(linkedIds(map, 'day:2030-01-01')).toEqual([4]);
    expect(linkedIds(map, 'gcal:abc')).toEqual([]);
  });

  it('adds and removes without duplicating', () => {
    const base = [link('note:5', 2)];
    const added = withNoteLink(base, 'note:5', note(3));
    expect(added.map((l) => l.note.id)).toEqual([3, 2]);
    expect(withNoteLink(added, 'note:5', note(3))).toBe(added);
    expect(withoutNoteLink(added, 'note:5', 2).map((l) => l.note.id)).toEqual([3]);
    expect(withoutNoteLink(added, 'note:6', 2)).toHaveLength(2);
  });
});

let counter = 0;
const make = async (body: string, folderId: number | null = null, unlocked: ReadonlySet<number> = none) => {
  counter += 1;
  const r = await repo.createNote({ clientId: `v25-${counter}`, body, source: 'web', folderId, createdAt: new Date(), unlocked });
  return r.note!;
};

describe('links in the database', () => {
  it('links a note to an event note, a day and a Google event', async () => {
    const turno = await make('Turno 10/12/2030 15:30 control');
    const apuntes = await make('Preguntas para el doctor');
    const after = await repo.addLink(noteAnchor(turno.id), apuntes.id, none);
    expect(after.filter((l) => l.anchor === noteAnchor(turno.id)).map((l) => l.note.id)).toEqual([apuntes.id]);
    await repo.addLink(dayAnchor('2030-12-10'), apuntes.id, none);
    await repo.addLink(gcalAnchor('goog_1'), apuntes.id, none);
    const all = await repo.listLinks(none);
    expect(all.map((l) => l.anchor).sort()).toEqual([dayAnchor('2030-12-10'), gcalAnchor('goog_1'), noteAnchor(turno.id)].sort());
    expect(all.every((l) => l.note.id === apuntes.id && l.note.body === 'Preguntas para el doctor')).toBe(true);
  });

  it('is idempotent and removes cleanly', async () => {
    const turno = await make('Turno 11/12/2030 10:00 análisis');
    const nota = await make('Resultados del laboratorio');
    await repo.addLink(noteAnchor(turno.id), nota.id, none);
    const twice = await repo.addLink(noteAnchor(turno.id), nota.id, none);
    expect(twice.filter((l) => l.anchor === noteAnchor(turno.id))).toHaveLength(1);
    const gone = await repo.removeLink(noteAnchor(turno.id), nota.id, none);
    expect(gone.some((l) => l.anchor === noteAnchor(turno.id))).toBe(false);
    const again = await repo.removeLink(noteAnchor(turno.id), nota.id, none);
    expect(again.some((l) => l.anchor === noteAnchor(turno.id))).toBe(false);
  });

  it('validates what it receives', async () => {
    const nota = await make('Una nota para vincular');
    await expect(repo.addLink('nada', nota.id, none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.addLink(dayAnchor('2030-12-10'), 'x', none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.addLink(dayAnchor('2030-12-10'), 0, none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.addLink(dayAnchor('2030-12-10'), 99999999, none)).rejects.toMatchObject({ code: 'not_found' });
    await expect(repo.addLink(noteAnchor(99999999), nota.id, none)).rejects.toMatchObject({ code: 'not_found' });
    await expect(repo.addLink(noteAnchor(nota.id), nota.id, none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.removeLink('nada', nota.id, none)).rejects.toMatchObject({ code: 'invalid' });
  });

  it('caps the notes on one anchor', async () => {
    const day = dayAnchor('2031-01-15');
    const created: number[] = [];
    for (let i = 0; i < 41; i += 1) created.push((await make(`cap ${i}`)).id);
    for (const id of created.slice(0, 40)) await repo.addLink(day, id, none);
    await expect(repo.addLink(day, created[40], none)).rejects.toMatchObject({ code: 'conflict' });
    const again = await repo.addLink(day, created[0], none);
    expect(again.filter((l) => l.anchor === day)).toHaveLength(40);
  });

  it('hides notes of locked folders and refuses to link them', async () => {
    const secret = await repo.createFolder({ name: 'Reservada v25', password: 'clave1234', unlocked: none });
    const open = new Set([secret.id]);
    const hidden = await make('Dato reservado para vincular', secret.id, open);
    const day = dayAnchor('2031-02-01');
    await expect(repo.addLink(day, hidden.id, none)).rejects.toMatchObject({ code: 'locked' });
    await repo.addLink(day, hidden.id, open);
    expect((await repo.listLinks(open)).some((l) => l.note.id === hidden.id)).toBe(true);
    expect((await repo.listLinks(none)).some((l) => l.note.id === hidden.id)).toBe(false);
  });

  it('survives moving a note to the trash and restoring it, and is cleaned once purged', async () => {
    const turno = await make('Turno 12/12/2030 09:00 odontología');
    const nota = await make('Radiografía pendiente');
    const anchor = noteAnchor(turno.id);
    await repo.addLink(anchor, nota.id, none);
    await repo.deleteNote(nota.id, none);
    expect((await repo.listLinks(none)).some((l) => l.anchor === anchor)).toBe(false);
    await repo.restoreNote(nota.id, none);
    expect((await repo.listLinks(none)).some((l) => l.anchor === anchor && l.note.id === nota.id)).toBe(true);
    await repo.deleteNote(nota.id, none);
    await repo.purgeTrash(true, Date.now() + 60 * 60 * 1000);
    const rows = (await repo.listLinks(none)).filter((l) => l.anchor === anchor);
    expect(rows).toHaveLength(0);
    await repo.deleteNote(turno.id, none);
    await repo.purgeTrash(true, Date.now() + 2 * 60 * 60 * 1000);
  });
});

describe('generating a brief', () => {
  const answer = (text: string) => async () => ({ text, model: 'grok-test' });
  const REPLY = '## LADO A · Lo que pidió el cliente\n- Una web de turnos\n\n## LADO B · Lo que hay que resolver\n- Definir el pago';

  const meeting = async (title: string, transcript: string, folderId: number | null, extra: { sideA?: string; sideB?: string; heldOn?: string } = {}) => {
    const note = await make(title, folderId);
    await repo.saveDoc(note.id, { transcript, ...extra, unlocked: none });
    return note;
  };

  it('builds the prompt from the saved transcript and splits the reply', async () => {
    const root = (await repo.listFolders(none)).find((f) => f.key === 'proyectos')!;
    const client = await repo.createFolder({ name: 'Cliente Ñandú', parentId: root.id, unlocked: none });
    const note = await meeting('Reunión inicial', 'Cliente: necesitamos una web de turnos para la clínica.', client.id, { heldOn: '2030-05-02' });
    let sent = '';
    const out = await brief.generateBrief(note.id, {}, none, async (prompt) => {
      sent = prompt;
      return { text: REPLY, model: 'grok-test' };
    });
    expect(sent).toContain('necesitamos una web de turnos para la clínica');
    expect(sent).toContain('Cliente Ñandú');
    expect(sent).toContain('Reunión inicial');
    expect(sent).toContain('02/05/2030');
    expect(out).toMatchObject({ sideA: '- Una web de turnos', sideB: '- Definir el pago', foundA: true, foundB: true, model: 'grok-test' });
    expect(out.text).toBe(REPLY);
  });

  it('prefers what the screen sends over what is saved, and shares the current brief', async () => {
    const note = await meeting('Reunión con cambios', 'texto guardado', null, { sideA: 'A guardado' });
    let sent = '';
    await brief.generateBrief(note.id, { transcript: 'texto más nuevo sin guardar', sideB: 'B de pantalla' }, none, async (prompt) => {
      sent = prompt;
      return { text: REPLY, model: 'm' };
    });
    expect(sent).toContain('texto más nuevo sin guardar');
    expect(sent).not.toContain('texto guardado');
    expect(sent).toContain('A guardado');
    expect(sent).toContain('B de pantalla');
    expect(sent).toContain('Sin definir');
  });

  it('adds the earlier briefs of the same client', async () => {
    const root = (await repo.listFolders(none)).find((f) => f.key === 'proyectos')!;
    const client = await repo.createFolder({ name: 'Cliente Historia', parentId: root.id, unlocked: none });
    await meeting('Primera', 'charla uno', client.id, { sideA: 'Pidió un logo nuevo', sideB: 'Falta el presupuesto', heldOn: '2030-03-01' });
    await meeting('Futura', 'charla futura', client.id, { sideA: 'NO debería aparecer', sideB: 'x', heldOn: '2030-09-01' });
    const second = await meeting('Segunda', 'charla dos', client.id, { heldOn: '2030-04-01' });
    let sent = '';
    await brief.generateBrief(second.id, {}, none, async (prompt) => {
      sent = prompt;
      return { text: REPLY, model: 'm' };
    });
    expect(sent).toContain('Pidió un logo nuevo');
    expect(sent).toContain('Falta el presupuesto');
    expect(sent).not.toContain('NO debería aparecer');
  });

  it('uses the saved template', async () => {
    await repo.savePromptTemplate('PLANTILLA PROPIA {{cliente}}: {{transcripcion}}');
    const note = await meeting('Con plantilla', 'contenido de la charla', null);
    let sent = '';
    await brief.generateBrief(note.id, {}, none, async (prompt) => {
      sent = prompt;
      return { text: REPLY, model: 'm' };
    });
    expect(sent).toBe('PLANTILLA PROPIA Sin definir: contenido de la charla');
    await repo.savePromptTemplate('');
  });

  it('hands back the raw text when the reply has no headings', async () => {
    const note = await meeting('Sin formato', 'algo', null);
    const out = await brief.generateBrief(note.id, {}, none, answer('Perdón, no pude con esto.'));
    expect(out).toMatchObject({ sideA: '', sideB: '', foundA: false, foundB: false, text: 'Perdón, no pude con esto.' });
  });

  it('refuses what cannot work', async () => {
    const empty = await meeting('Vacía', '   ', null);
    await expect(brief.generateBrief(empty.id, {}, none, answer(REPLY))).rejects.toMatchObject({ code: 'invalid' });
    await expect(brief.generateBrief(999999, { transcript: 'x' }, none, answer(REPLY))).rejects.toMatchObject({ code: 'not_found' });
    const note = await meeting('Datos raros', 'texto', null);
    await expect(brief.generateBrief(note.id, { transcript: 5 }, none, answer(REPLY))).rejects.toMatchObject({ code: 'invalid' });
    await expect(brief.generateBrief(note.id, { heldOn: 'ayer' }, none, answer(REPLY))).rejects.toMatchObject({ code: 'invalid' });
    await expect(brief.generateBrief(note.id, { transcript: 'x'.repeat(400_001) }, none, answer(REPLY))).rejects.toMatchObject({ code: 'too_large' });
  });

  it('does not read meetings of a locked folder and does not save the reply', async () => {
    const secret = await repo.createFolder({ name: 'Cliente reservado', password: 'clave1234', unlocked: none });
    const open = new Set([secret.id]);
    const note = await make('Reunión reservada', secret.id, open);
    await repo.saveDoc(note.id, { transcript: 'confidencial', unlocked: open });
    await expect(brief.generateBrief(note.id, {}, none, answer(REPLY))).rejects.toMatchObject({ code: 'locked' });
    await brief.generateBrief(note.id, {}, open, answer(REPLY));
    expect((await repo.getDoc(note.id, open)).doc).toMatchObject({ sideA: '', sideB: '' });
  });

  it('lets a Grok failure through untouched', async () => {
    const note = await meeting('Falla', 'texto', null);
    await expect(
      brief.generateBrief(note.id, {}, none, async () => {
        throw new GrokError('timeout');
      }),
    ).rejects.toMatchObject({ code: 'timeout' });
  });
});

describe('migration', () => {
  it('adds the links table as its own group and can run twice', async () => {
    const group = MIGRATIONS.find((m) => m.join('\n').includes('note_links'))!;
    expect(MIGRATIONS.indexOf(group)).toBe(17);
    expect(MIGRATIONS.length).toBeGreaterThanOrEqual(18);
    const { query } = await import('@/lib/db');
    for (const statement of group) await query(statement);
    const rows = await query("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_name = 'note_links'");
    expect(Number(rows[0].n)).toBe(1);
  });
});

describe('Grok errors over HTTP', () => {
  it('answers with the code, a message and the matching status', async () => {
    const { fail } = await import('@/lib/http');
    for (const code of Object.keys(GROK_MESSAGES) as (keyof typeof GROK_MESSAGES)[]) {
      const res = fail(new GrokError(code));
      expect(res.status).toBe(GROK_STATUS[code]);
      expect(await res.json()).toEqual({ error: code, message: GROK_MESSAGES[code] });
    }
  });

  it('keeps answering repository errors as before', async () => {
    const { fail } = await import('@/lib/http');
    expect(fail(new repo.RepoError('locked', 'x')).status).toBe(423);
    expect(fail(new repo.RepoError('conflict', 'x')).status).toBe(409);
  });
});
