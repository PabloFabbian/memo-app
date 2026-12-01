import { beforeAll, describe, expect, it, vi } from 'vitest';
import { folderMode, PLAIN_ROOTS, type FolderAccessRow } from '@/lib/access';
import { classify, customClientId, customDisciplineId } from '@/lib/classify';
import {
  approxTokens,
  BRIEF_MAX,
  buildPrompt,
  cleanTranscript,
  countWords,
  DEFAULT_PROMPT,
  decodeTranscript,
  heldLabel,
  isTranscriptFile,
  normalizeDocText,
  parseHeldOn,
  splitBrief,
  TEMPLATE_MAX,
  templateProblems,
  TRANSCRIPT_MAX,
  type PromptContext,
} from '@/lib/proyectos';
import { MIGRATIONS } from '@/lib/schema';
import { SEED_FOLDERS } from '@/lib/seed';
import { suggest } from '@/lib/suggest';
import type { FolderDto } from '@/lib/types';

process.env.MN_DB = 'pglite';
process.env.MN_PGLITE_DIR = 'memory://';
process.env.SESSION_SECRET = 'test-secret-test-secret';
process.env.TELEGRAM_ALLOWED_USER_ID = '42';

vi.mock('@/lib/telegram', () => ({
  sendMessage: async () => {},
  editMessage: async () => {},
  editKeyboard: async () => {},
  answerCallback: async () => {},
  call: async () => ({}),
  openFile: async () => null,
}));

const none = new Set<number>();
const now = new Date('2026-12-01T12:00:00-03:00');

const context = (over: Partial<PromptContext> = {}): PromptContext => ({
  client: 'Café Tortoni',
  meeting: 'Reunión inicial',
  date: '30/11/2026',
  transcript: 'Quiero una web nueva.',
  sideA: '',
  sideB: '',
  previous: [],
  ...over,
});

describe('building the prompt', () => {
  it('fills the default template with the client, the meeting and the transcript', () => {
    const out = buildPrompt(DEFAULT_PROMPT, context());
    expect(out).toContain('Cliente: Café Tortoni');
    expect(out).toContain('Reunión: Reunión inicial (30/11/2026)');
    expect(out).toContain('"""\nQuiero una web nueva.\n"""');
    expect(out).toContain('## LADO A · Lo que pidió el cliente');
    expect(out).toContain('## LADO B · Lo que hay que resolver');
    expect(out).not.toContain('{{');
  });

  it('leaves no stack of blank lines when the optional parts are empty', () => {
    const out = buildPrompt(DEFAULT_PROMPT, context());
    expect(out).not.toMatch(/\n{3,}/);
    expect(out).not.toContain('Brief actual');
    expect(out).not.toContain('reuniones anteriores');
  });

  it('adds the current brief and the earlier ones only when there is something to say', () => {
    const out = buildPrompt(
      DEFAULT_PROMPT,
      context({
        sideA: 'Una web con reservas',
        sideB: '',
        previous: [
          { title: 'Primer contacto', date: '23/11/2026', sideA: 'Quiere renovar la marca', sideB: 'Definir presupuesto' },
          { title: 'Llamada corta', date: '25/11/2026', sideA: '', sideB: '' },
        ],
      }),
    );
    expect(out).toContain('Brief actual');
    expect(out).toContain('Lado A:\nUna web con reservas');
    expect(out).toContain('Lado B:\n(vacío)');
    expect(out).toContain('### Primer contacto (23/11/2026)');
    expect(out).toContain('Quiere renovar la marca');
    expect(out).not.toContain('Llamada corta');
  });

  it('never expands placeholders that came inside the transcript', () => {
    const out = buildPrompt('{{transcripcion}} / {{cliente}}', context({ transcript: 'dijo {{cliente}} y {{lado_a}}' }));
    expect(out).toBe('dijo {{cliente}} y {{lado_a}} / Café Tortoni');
  });

  it('tolerates spaces and capitals in the placeholders and keeps unknown ones', () => {
    expect(buildPrompt('{{ CLIENTE }} {{otra}} {{lado_b}}', context({ sideB: 'B' }))).toBe('Café Tortoni {{otra}} B');
  });

  it('normalizes line endings of the transcript', () => {
    expect(buildPrompt('{{transcripcion}}', context({ transcript: 'uno\r\ndos\rtres\n' }))).toBe('uno\ndos\ntres');
  });

  it('warns when a template would drop the transcript', () => {
    expect(templateProblems(DEFAULT_PROMPT)).toEqual([]);
    expect(templateProblems('Resumí la reunión de {{cliente}}')).toHaveLength(1);
    expect(templateProblems('x {{ Transcripcion }} y')).toEqual([]);
  });
});

describe('splitting the answer of the AI into Lado A and Lado B', () => {
  const answer = ['## LADO A · Lo que pidió el cliente', '- Quiere una web', '- Presupuesto de 500 USD', '', '## LADO B · Lo que hay que resolver', '- Elegir hosting', '- Preguntar por el logo'].join('\n');

  it('reads the headings the prompt asks for', () => {
    const r = splitBrief(answer)!;
    expect(r.sideA).toBe('- Quiere una web\n- Presupuesto de 500 USD');
    expect(r.sideB).toBe('- Elegir hosting\n- Preguntar por el logo');
    expect(r.foundA && r.foundB).toBe(true);
  });

  it('ignores what comes before the first title', () => {
    const r = splitBrief(`Claro, acá está el brief:\n\n${answer}`)!;
    expect(r.sideA.startsWith('- Quiere')).toBe(true);
  });

  it('reads bold titles, plain titles and any capitalization', () => {
    expect(splitBrief('**LADO A**\nuno\n\n**Lado B**\ndos')).toMatchObject({ sideA: 'uno', sideB: 'dos' });
    expect(splitBrief('LADO A\nuno\nlado b\ndos')).toMatchObject({ sideA: 'uno', sideB: 'dos' });
    expect(splitBrief('# Lado A\nuno\n# Lado B\ndos')).toMatchObject({ sideA: 'uno', sideB: 'dos' });
    expect(splitBrief('**Lado A: lo que pidió el cliente**\nuno\n**Lado B: lo que hay que resolver**\ndos')).toMatchObject({ sideA: 'uno', sideB: 'dos' });
  });

  it('keeps text written on the same line as the title', () => {
    expect(splitBrief('Lado A: Quiere una web\ny reservas\nLado B: Elegir hosting')).toMatchObject({ sideA: 'Quiere una web\ny reservas', sideB: 'Elegir hosting' });
    expect(splitBrief('**Lado A:** Quiere una web\n**Lado B:** Hosting')).toMatchObject({ sideA: 'Quiere una web', sideB: 'Hosting' });
    expect(splitBrief('Lado A: Lo que pidió el cliente\nuno\nLado B: Lo que hay que resolver\ndos')).toMatchObject({ sideA: 'uno', sideB: 'dos' });
  });

  it('unwraps an answer that came inside a code block', () => {
    const r = splitBrief('```markdown\n' + answer + '\n```')!;
    expect(r.sideA).toContain('Quiere una web');
    expect(r.sideB).toContain('Elegir hosting');
    expect(r.sideB).not.toContain('```');
  });

  it('does not take an ordinary sentence for a title', () => {
    const r = splitBrief('Lado A\nEl cliente va lado a lado con su socio.\nLado B\nnada')!;
    expect(r.sideA).toBe('El cliente va lado a lado con su socio.');
  });

  it('reports when only one side is there, and nothing when neither is', () => {
    expect(splitBrief('Lado B\nsolo esto')).toMatchObject({ foundA: false, foundB: true, sideA: '', sideB: 'solo esto' });
    expect(splitBrief('un texto cualquiera')).toBeNull();
    expect(splitBrief('')).toBeNull();
  });

  it('drops a trailing rule and collapses blank runs', () => {
    expect(splitBrief('Lado A\nuno\n\n\n\ndos\n---\nLado B\ntres')).toMatchObject({ sideA: 'uno\n\ndos', sideB: 'tres' });
  });
});

describe('cleaning an imported transcript', () => {
  it('keeps plain text, fixing endings and blank runs', () => {
    expect(cleanTranscript('\uFEFFHola   \r\n\r\n\r\n\r\nChau\r\n', 'reunion.txt')).toBe('Hola\n\nChau');
  });

  it('turns an SRT into text without numbers or times', () => {
    const srt = ['1', '00:00:01,000 --> 00:00:03,500', 'Hola, ¿cómo andan?', '', '2', '00:00:03,600 --> 00:00:05,000', 'Bien, gracias.', ''].join('\n');
    const out = cleanTranscript(srt, 'reunion.srt');
    expect(out).toBe('Hola, ¿cómo andan? Bien, gracias.');
    expect(out).not.toMatch(/-->|\d{2}:\d{2}/);
  });

  it('turns a VTT with speakers into one line per turn', () => {
    const vtt = [
      'WEBVTT',
      '',
      'NOTE hecho con una herramienta',
      '',
      '1',
      '00:00:01.000 --> 00:00:03.000',
      '<v Pablo>Necesito una web</v>',
      '',
      '2',
      '00:00:03.000 --> 00:00:05.000',
      '<v Pablo>con reservas &amp; pagos.</v>',
      '',
      '3',
      '00:00:05.000 --> 00:00:07.000',
      '<v Marta><c.cyan>Perfecto.</c></v>',
      '',
    ].join('\n');
    expect(cleanTranscript(vtt, 'a.vtt')).toBe('Pablo: Necesito una web con reservas & pagos.\nMarta: Perfecto.');
  });

  it('reads speakers written as a name and a colon', () => {
    const srt = ['1', '00:00:01,000 --> 00:00:02,000', 'Pablo: Hola', '', '2', '00:00:02,000 --> 00:00:03,000', 'Pablo: ¿Todo bien?', '', '3', '00:00:03,000 --> 00:00:04,000', 'Marta: Sí.'].join('\n');
    expect(cleanTranscript(srt, 'a.srt')).toBe('Pablo: Hola ¿Todo bien?\nMarta: Sí.');
  });

  it('starts a new paragraph at a sentence end once a long one has built up', () => {
    const cue = (n: number, text: string) => `${n}\n00:00:${String(n).padStart(2, '0')},000 --> 00:00:${String(n + 1).padStart(2, '0')},000\n${text}\n`;
    const long = 'palabra '.repeat(30).trim() + '.';
    const out = cleanTranscript([cue(1, long), cue(2, 'segunda frase.')].join('\n'), 'a.srt');
    expect(out.split('\n')).toHaveLength(2);
  });

  it('recognizes a VTT even when the name has no extension', () => {
    expect(cleanTranscript('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nHola\n', 'transcripcion')).toBe('Hola');
  });

  it('leaves a text that only mentions an arrow alone', () => {
    expect(cleanTranscript('a --> b', 'notas.txt')).toBe('a --> b');
  });
});

describe('reading the bytes of a transcript file', () => {
  it('decodes UTF-8', () => {
    expect(decodeTranscript(new TextEncoder().encode('ñandú, acción'))).toBe('ñandú, acción');
  });

  it('decodes UTF-16 with a byte order mark', () => {
    const text = 'ñandú';
    const bytes = new Uint8Array(2 + text.length * 2);
    bytes[0] = 0xff;
    bytes[1] = 0xfe;
    for (let i = 0; i < text.length; i += 1) {
      const code = text.charCodeAt(i);
      bytes[2 + i * 2] = code & 0xff;
      bytes[3 + i * 2] = code >> 8;
    }
    expect(decodeTranscript(bytes).replace(/^\uFEFF/, '')).toBe(text);
  });

  it('falls back to Windows-1252 when it is not UTF-8', () => {
    expect(decodeTranscript(new Uint8Array([0x61, 0xf1, 0x6f, 0x20, 0xe9]))).toBe('año é');
  });
});

describe('small helpers', () => {
  it('validates the meeting date', () => {
    expect(parseHeldOn('2026-11-30')).toBe('2026-11-30');
    expect(parseHeldOn(' 2026-11-30 ')).toBe('2026-11-30');
    for (const bad of ['2026-02-30', '30/11/2026', '1999-12-31', '2101-01-01', '', 'ayer', 20261130, null, undefined]) expect(parseHeldOn(bad)).toBeNull();
  });

  it('labels a day the way the app does', () => {
    expect(heldLabel('2026-11-30', now)).toBe('lun 30/11');
    expect(heldLabel('2025-12-31', now)).toBe('mié 31/12/25');
    expect(heldLabel('mañana', now)).toBe('');
  });

  it('counts words and estimates tokens', () => {
    expect(countWords('')).toBe(0);
    expect(countWords('  hola   mundo\nuno ')).toBe(3);
    expect([0, 1, 4, 5].map(approxTokens)).toEqual([0, 1, 1, 2]);
  });

  it('accepts only text-like transcript files', () => {
    for (const ok of ['a.txt', 'A.TXT', 'zoom.vtt', 'sub.srt', 'notas.md']) expect(isTranscriptFile(ok)).toBe(true);
    for (const bad of ['a.docx', 'a.pdf', 'a.txt.exe', 'txt']) expect(isTranscriptFile(bad)).toBe(false);
  });

  it('removes characters the database cannot hold', () => {
    expect(normalizeDocText('a\r\nb\rc\u0000d')).toBe('a\nb\ncd');
  });

  it('keeps sensible limits', () => {
    expect(TRANSCRIPT_MAX).toBeGreaterThanOrEqual(200_000);
    expect(BRIEF_MAX).toBeGreaterThanOrEqual(10_000);
    expect(DEFAULT_PROMPT.length).toBeLessThan(TEMPLATE_MAX);
  });
});

describe('tags, clients and modes', () => {
  const folders = [
    { id: 1, parentId: null, key: 'proyectos', name: 'Proyectos' },
    { id: 2, parentId: 1, key: null, name: 'Acme' },
    { id: 3, parentId: 1, key: null, name: 'Acme Corp' },
    { id: 4, parentId: 1, key: null, name: 'Café Tortoni' },
    { id: 5, parentId: 1, key: null, name: 'AB' },
    { id: 6, parentId: 1, key: null, name: 'X' },
    { id: 7, parentId: null, key: 'medico', name: 'Médico Clínico' },
    { id: 8, parentId: 7, key: null, name: 'Cardiología' },
  ];
  const tagged = (text: string) => classify(text, now);

  it('files the tags #proyecto, #proyectos, #cliente and #clientes under Proyectos', () => {
    for (const tag of ['#proyecto', '#proyectos', '#cliente', '#clientes', '#Proyecto']) {
      const c = tagged(`${tag} Acme reunión del viernes`);
      expect(c.folderKey).toBe('proyectos');
      expect(c.folderSource).toBe('tag');
      expect(c.body).toBe('Acme reunión del viernes');
    }
  });

  it('picks the client named in the note, preferring the longest name', () => {
    expect(customClientId(tagged('#proyecto reunión con Acme Corp'), folders)).toBe(3);
    expect(customClientId(tagged('#proyecto reunión con acme'), folders)).toBe(2);
    expect(customClientId(tagged('#cliente cafe tortoni nuevo logo'), folders)).toBe(4);
    expect(customClientId(tagged('#cliente CAFÉ TORTONI: menú'), folders)).toBe(4);
  });

  it('accepts a two-letter client name but never a one-letter one', () => {
    expect(customClientId(tagged('#proyecto reunión AB'), folders)).toBe(5);
    expect(customClientId(tagged('#proyecto x marca el lugar'), folders)).toBeNull();
  });

  it('only matches whole words', () => {
    expect(customClientId(tagged('#proyecto acmeland'), folders)).toBeNull();
    expect(customClientId(tagged('#proyecto sin cliente conocido'), folders)).toBeNull();
  });

  it('routes only notes that were tagged', () => {
    expect(customClientId(tagged('reunión con Acme el viernes'), folders)).toBeNull();
    expect(customClientId(tagged('#medico Acme'), folders)).toBeNull();
  });

  it('leaves the medical disciplines alone', () => {
    expect(customDisciplineId(tagged('#medico turno cardiología'), folders)).toBe(8);
    expect(customClientId(tagged('#medico turno cardiología'), folders)).toBeNull();
  });

  it('treats the whole tree as plain notes', () => {
    expect(PLAIN_ROOTS).toContain('proyectos');
    const rows: FolderAccessRow[] = folders.map((f) => ({ id: f.id, parentId: f.parentId, key: f.key, hasPassword: false }));
    expect(folderMode(rows, 1)).toBe('plain');
    expect(folderMode(rows, 2)).toBe('plain');
    expect(folderMode(rows, 8)).toBeNull();
  });

  it('suggests the section for notes about clients and briefs', () => {
    expect(suggest('Hablar con el cliente nuevo sobre el brief')?.folderKey).toBe('proyectos');
    expect(suggest('Mandarle la cotización al cliente')?.folderKey).toBe('proyectos');
  });
});

describe('schema and seed', () => {
  const group = MIGRATIONS.find((m) => m.join('\n').includes('note_docs'))!;

  it('creates the documents table and adds the section once, after the first seed', () => {
    const text = group.join('\n');
    expect(text).toContain('CREATE TABLE IF NOT EXISTS note_docs');
    expect(text).toContain('note_id integer PRIMARY KEY');
    expect(text).toContain("WHERE EXISTS (SELECT 1 FROM settings WHERE key = 'seeded')");
    expect(text).toContain('ON CONFLICT (key) DO NOTHING');
    expect(text).toContain("'proyectos'");
  });

  it('is the last group, so older upgrades are untouched', () => {
    expect(MIGRATIONS[MIGRATIONS.length - 1]).toBe(group);
  });

  it('seeds the section last, with its accent', () => {
    const last = SEED_FOLDERS[SEED_FOLDERS.length - 1];
    expect(last).toMatchObject({ key: 'proyectos', name: 'Proyectos', color: '#7BAF1E' });
    expect(last.parent).toBeUndefined();
    expect(new Set(SEED_FOLDERS.map((f) => f.key)).size).toBe(SEED_FOLDERS.length);
  });
});

describe('Proyectos (pglite)', () => {
  let repo: typeof import('@/lib/repo');
  let root: FolderDto;
  let acme: FolderDto;
  let tortoni: FolderDto;
  let counter = 0;

  const code = async (promise: Promise<unknown>) => {
    try {
      await promise;
      return 'ok';
    } catch (e) {
      return (e as { code?: string }).code ?? 'error';
    }
  };
  const make = async (body: string, folderId?: number | null, at: Date = now) => {
    counter += 1;
    const r = await repo.createNote({ clientId: `v16-${counter}`, body, source: 'web', folderId, createdAt: at, unlocked: none });
    return r.note!;
  };
  const client = async (name: string) => {
    const created = await repo.createFolder({ name, parentId: root.id, color: null, password: null, unlocked: none });
    return (await repo.listFolders(none)).find((f) => f.id === created.id)!;
  };

  beforeAll(async () => {
    repo = await import('@/lib/repo');
    const folders = await repo.listFolders(none);
    root = folders.find((f) => f.key === 'proyectos')!;
    acme = await client('Acme');
    tortoni = await client('Café Tortoni');
  });

  it('has the section on a fresh database, last among the roots', async () => {
    const folders = await repo.listFolders(none);
    expect(folders.filter((f) => f.key === 'proyectos')).toHaveLength(1);
    expect(root.color).toBe('#7BAF1E');
    const roots = folders.filter((f) => f.parentId === null).sort((a, b) => a.position - b.position || a.id - b.id);
    expect(roots[roots.length - 1].id).toBe(root.id);
  });

  it('creates clients that take the section accent', () => {
    expect(acme.parentId).toBe(root.id);
    expect(acme.color).toBe(root.color);
  });

  it('keeps meetings as plain notes, even when they read like tasks', async () => {
    const meeting = await make('Hacer el brief de la web', acme.id);
    expect(meeting.folderId).toBe(acme.id);
    expect(meeting.isTask).toBe(false);
    const loose = await make('Hacer el brief de la otra web');
    expect(loose.isTask).toBe(true);
    const moved = await repo.updateNote(loose.id, { folderId: acme.id, unlocked: none });
    expect(moved.folderId).toBe(acme.id);
    expect(moved.isTask).toBe(false);
  });

  it('files a tagged note under the client named in it', async () => {
    expect((await make('#proyecto Acme: reunión del viernes')).folderId).toBe(acme.id);
    expect((await make('#cliente cafe tortoni nuevo logo')).folderId).toBe(tortoni.id);
    expect((await make('#proyecto cliente sin carpeta todavía')).folderId).toBe(root.id);
    expect((await make('reunión con Acme el viernes')).folderId).not.toBe(acme.id);
  });

  describe('documents', () => {
    it('starts empty, and returns the note with it', async () => {
      const meeting = await make('Reunión vacía', acme.id);
      const r = await repo.getDoc(meeting.id, none);
      expect(r.note.id).toBe(meeting.id);
      expect(r.doc).toEqual({ noteId: meeting.id, transcript: '', sideA: '', sideB: '', heldOn: null, updatedAt: null });
    });

    it('saves only the fields it is given', async () => {
      const meeting = await make('Reunión de a poco', acme.id);
      const first = await repo.saveDoc(meeting.id, { transcript: 'hola', unlocked: none });
      expect(first).toMatchObject({ transcript: 'hola', sideA: '', sideB: '', heldOn: null });
      expect(first.updatedAt).not.toBeNull();
      const second = await repo.saveDoc(meeting.id, { sideA: 'A', unlocked: none });
      expect(second).toMatchObject({ transcript: 'hola', sideA: 'A', sideB: '' });
      const third = await repo.saveDoc(meeting.id, { sideB: 'B', heldOn: '2026-11-30', unlocked: none });
      expect(third).toMatchObject({ transcript: 'hola', sideA: 'A', sideB: 'B', heldOn: '2026-11-30' });
      expect((await repo.saveDoc(meeting.id, { heldOn: null, unlocked: none })).heldOn).toBeNull();
      expect((await repo.getDoc(meeting.id, none)).doc).toMatchObject({ transcript: 'hola', sideA: 'A', sideB: 'B', heldOn: null });
    });

    it('does not lose a field when two devices save different ones at once', async () => {
      const meeting = await make('Reunión en paralelo', acme.id);
      await Promise.all([repo.saveDoc(meeting.id, { transcript: 'largo', unlocked: none }), repo.saveDoc(meeting.id, { sideA: 'pedido', unlocked: none }), repo.saveDoc(meeting.id, { sideB: 'pendiente', unlocked: none })]);
      expect((await repo.getDoc(meeting.id, none)).doc).toMatchObject({ transcript: 'largo', sideA: 'pedido', sideB: 'pendiente' });
    });

    it('cleans line endings and null characters, and can empty a field', async () => {
      const meeting = await make('Reunión con saltos', acme.id);
      const doc = await repo.saveDoc(meeting.id, { transcript: 'uno\r\ndos\u0000\rtres', unlocked: none });
      expect(doc.transcript).toBe('uno\ndos\ntres');
      expect((await repo.saveDoc(meeting.id, { transcript: '', unlocked: none })).transcript).toBe('');
    });

    it('returns the current document for an empty change, without creating one', async () => {
      const { query } = await import('@/lib/db');
      const meeting = await make('Reunión sin cambios', acme.id);
      expect((await repo.saveDoc(meeting.id, { unlocked: none })).updatedAt).toBeNull();
      expect(Number((await query('SELECT count(*)::int AS n FROM note_docs WHERE note_id = $1', [meeting.id]))[0].n)).toBe(0);
    });

    it('refuses what is too long, not a text or not a day, and changes nothing', async () => {
      const meeting = await make('Reunión con límites', acme.id);
      await repo.saveDoc(meeting.id, { transcript: 'intacta', sideA: 'A', unlocked: none });
      expect(await code(repo.saveDoc(meeting.id, { transcript: 'x'.repeat(TRANSCRIPT_MAX + 1), unlocked: none }))).toBe('too_large');
      expect(await code(repo.saveDoc(meeting.id, { sideA: 'x'.repeat(BRIEF_MAX + 1), unlocked: none }))).toBe('too_large');
      expect(await code(repo.saveDoc(meeting.id, { sideB: 'x'.repeat(BRIEF_MAX + 1), unlocked: none }))).toBe('too_large');
      expect(await code(repo.saveDoc(meeting.id, { transcript: 42, unlocked: none }))).toBe('invalid');
      expect(await code(repo.saveDoc(meeting.id, { sideA: null, unlocked: none }))).toBe('invalid');
      expect(await code(repo.saveDoc(meeting.id, { heldOn: '2026-02-30', unlocked: none }))).toBe('invalid');
      expect(await code(repo.saveDoc(meeting.id, { heldOn: '', unlocked: none }))).toBe('invalid');
      expect(await code(repo.saveDoc(meeting.id, { heldOn: 5, unlocked: none }))).toBe('invalid');
      expect((await repo.getDoc(meeting.id, none)).doc).toMatchObject({ transcript: 'intacta', sideA: 'A' });
    });

    it('holds a transcript as long as the limit allows', async () => {
      const meeting = await make('Reunión larga', acme.id);
      const text = 'palabra '.repeat(TRANSCRIPT_MAX / 8);
      expect((await repo.saveDoc(meeting.id, { transcript: text, unlocked: none })).transcript.length).toBe(text.length);
    });

    it('reports a note that does not exist', async () => {
      expect(await code(repo.getDoc(987654, none))).toBe('not_found');
      expect(await code(repo.saveDoc(987654, { transcript: 'x', unlocked: none }))).toBe('not_found');
    });
  });

  describe('listing', () => {
    let a: number;
    let b: number;
    let c: number;
    let d: number;
    let other: number;

    beforeAll(async () => {
      const lister = await client('Cliente de listas');
      const mk = async (body: string, at: string) => (await make(body, lister.id, new Date(at))).id;
      a = await mk('Con todo', '2026-11-20T10:00:00-03:00');
      b = await mk('Sin documento', '2026-12-01T01:30:00-03:00');
      c = await mk('De madrugada UTC', '2026-12-01T02:30:00Z');
      d = await mk('Primera línea\nsegunda línea', '2026-11-10T10:00:00-03:00');
      other = (await make('De otro cliente', tortoni.id, new Date('2026-11-29T10:00:00-03:00'))).id;
      await repo.saveDoc(a, { transcript: 'abcde', sideA: 'pidió', sideB: 'resolver', heldOn: '2026-11-25', unlocked: none });
      await repo.saveDoc(d, { sideA: 'solo A', unlocked: none });
      await repo.saveDoc(other, { transcript: 'xy', unlocked: none });
      listerId = lister.id;
    });
    let listerId = 0;

    it('lists one entry per meeting, with the date the meeting was held', async () => {
      const list = await repo.listDocs(listerId, none, false);
      const byId = new Map(list.map((x) => [x.noteId, x]));
      expect(list).toHaveLength(4);
      expect(byId.get(a)).toMatchObject({ date: '2026-11-25', transcriptChars: 5, hasBrief: true, folderId: listerId, title: 'Con todo' });
      expect(byId.get(b)).toMatchObject({ date: '2026-12-01', transcriptChars: 0, hasBrief: false });
      expect(byId.get(d)).toMatchObject({ date: '2026-11-10', transcriptChars: 0, hasBrief: true });
    });

    it('counts a day by Buenos Aires time, not by UTC', async () => {
      const list = await repo.listDocs(listerId, none, false);
      expect(list.find((x) => x.noteId === c)?.date).toBe('2026-11-30');
    });

    it('sorts from the newest date, and shows only the first line as the title', async () => {
      const list = await repo.listDocs(listerId, none, false);
      expect(list.map((x) => x.noteId)).toEqual([b, c, a, d]);
      expect(list.find((x) => x.noteId === d)?.title).toBe('Primera línea');
    });

    it('adds the briefs only when asked', async () => {
      const plain = (await repo.listDocs(listerId, none, false)).find((x) => x.noteId === a)!;
      expect('sideA' in plain).toBe(false);
      const full = (await repo.listDocs(listerId, none, true)).find((x) => x.noteId === a)!;
      expect(full).toMatchObject({ sideA: 'pidió', sideB: 'resolver' });
    });

    it('covers every client from the section and only its own from a client', async () => {
      const all = (await repo.listDocs(root.id, none, false)).map((x) => x.noteId);
      expect(all).toEqual(expect.arrayContaining([a, b, c, d, other]));
      expect((await repo.listDocs(tortoni.id, none, false)).map((x) => x.noteId)).toContain(other);
      expect((await repo.listDocs(tortoni.id, none, false)).map((x) => x.noteId)).not.toContain(a);
    });

    it('reports a folder that does not exist', async () => {
      expect(await code(repo.listDocs(987654, none, false))).toBe('not_found');
    });
  });

  describe('protected clients', () => {
    it('stay closed without the password and open with it', async () => {
      const { query } = await import('@/lib/db');
      const { hashPassword } = await import('@/lib/session');
      const secret = await client('Reservado');
      const meeting = await make('Reunión reservada', secret.id);
      await repo.saveDoc(meeting.id, { transcript: 'confidencial', unlocked: none });
      await query('UPDATE folders SET password_hash = $1 WHERE id = $2', [hashPassword('clave-de-prueba'), secret.id]);
      try {
        expect(await code(repo.getDoc(meeting.id, none))).toBe('locked');
        expect(await code(repo.saveDoc(meeting.id, { transcript: 'x', unlocked: none }))).toBe('locked');
        expect(await code(repo.listDocs(secret.id, none, false))).toBe('locked');
        expect((await repo.listDocs(root.id, none, false)).some((x) => x.noteId === meeting.id)).toBe(false);
        const open = new Set([secret.id]);
        expect((await repo.getDoc(meeting.id, open)).doc.transcript).toBe('confidencial');
        expect((await repo.listDocs(root.id, open, false)).some((x) => x.noteId === meeting.id)).toBe(true);
        expect((await repo.saveDoc(meeting.id, { sideA: 'ok', unlocked: open })).sideA).toBe('ok');
      } finally {
        await query('UPDATE folders SET password_hash = NULL WHERE id = $1', [secret.id]);
      }
    });

    it('keep their meetings out of the lists, the counts and the search of the section', async () => {
      const { query } = await import('@/lib/db');
      const { hashPassword } = await import('@/lib/session');
      const secret = await client('Confidencial');
      const meeting = await make('Reunión con cifra oculta', secret.id);
      const visible = await make('Reunión con cifra visible', acme.id);
      await query('UPDATE folders SET password_hash = $1 WHERE id = $2', [hashPassword('clave-de-prueba'), secret.id]);
      try {
        const titles = async (unlocked: Set<number>, q?: string) => (await repo.listNotes({ folderId: root.id, q, limit: 100, unlocked })).notes.map((n) => n.id);
        const closed = await titles(none);
        expect(closed).toContain(visible.id);
        expect(closed).not.toContain(meeting.id);
        expect(await titles(none, 'cifra')).toEqual([visible.id]);
        const before = await repo.stats(none, root.id);
        const open = new Set([secret.id]);
        expect(await titles(open)).toContain(meeting.id);
        expect((await titles(open, 'cifra')).sort()).toEqual([meeting.id, visible.id].sort());
        expect((await repo.stats(open, root.id)).total).toBe(before.total + 1);
      } finally {
        await query('UPDATE folders SET password_hash = NULL WHERE id = $1', [secret.id]);
      }
    });
  });

  describe('deleting and restoring', () => {
    const rows = async (id: number) => {
      const { query } = await import('@/lib/db');
      return Number((await query('SELECT count(*)::int AS n FROM note_docs WHERE note_id = $1', [id]))[0].n);
    };

    it('keeps the document while the meeting can still be restored', async () => {
      const meeting = await make('Reunión que vuelve', acme.id);
      await repo.saveDoc(meeting.id, { transcript: 'no se pierde', sideA: 'A', unlocked: none });
      await repo.deleteNote(meeting.id, none);
      expect(await code(repo.getDoc(meeting.id, none))).toBe('not_found');
      expect(await rows(meeting.id)).toBe(1);
      await repo.restoreNote(meeting.id, none);
      expect((await repo.getDoc(meeting.id, none)).doc).toMatchObject({ transcript: 'no se pierde', sideA: 'A' });
    });

    it('removes it once the time to undo has passed', async () => {
      const meeting = await make('Reunión que se va', acme.id);
      await repo.saveDoc(meeting.id, { transcript: 'adiós', unlocked: none });
      await repo.deleteNote(meeting.id, none);
      await repo.purgeTrash(true, Date.now() + 5 * 60 * 1000);
      expect(await rows(meeting.id)).toBe(1);
      await repo.purgeTrash(true, Date.now() + 11 * 60 * 1000);
      expect(await rows(meeting.id)).toBe(0);
    });

    it('sweeps documents whose note is gone for good', async () => {
      const { query } = await import('@/lib/db');
      await query(`INSERT INTO note_docs (note_id, transcript) VALUES (987001, 'huérfano')`);
      await repo.purgeTrash(true);
      expect(await rows(987001)).toBe(0);
    });

    it('keeps documents of notes that still exist when sweeping', async () => {
      const meeting = await make('Reunión que se queda', acme.id);
      await repo.saveDoc(meeting.id, { transcript: 'sigo acá', unlocked: none });
      await repo.purgeTrash(true, Date.now() + 60 * 60 * 1000);
      expect(await rows(meeting.id)).toBe(1);
    });
  });

  describe('the prompt template', () => {
    it('is the original until it is changed', async () => {
      expect(await repo.getPromptTemplate()).toEqual({ template: DEFAULT_PROMPT, custom: false });
    });

    it('saves a custom template and brings it back', async () => {
      const saved = await repo.savePromptTemplate('Resumí lo de {{cliente}}:\n{{transcripcion}}');
      expect(saved).toEqual({ template: 'Resumí lo de {{cliente}}:\n{{transcripcion}}', custom: true });
      expect(await repo.getPromptTemplate()).toEqual(saved);
    });

    it('goes back to the original when saved empty or equal to it', async () => {
      await repo.savePromptTemplate('algo propio {{transcripcion}}');
      expect((await repo.savePromptTemplate(DEFAULT_PROMPT)).custom).toBe(false);
      await repo.savePromptTemplate('algo propio {{transcripcion}}');
      expect(await repo.savePromptTemplate('   ')).toEqual({ template: DEFAULT_PROMPT, custom: false });
    });

    it('refuses what is too long or not a text', async () => {
      expect(await code(repo.savePromptTemplate('x'.repeat(TEMPLATE_MAX + 1)))).toBe('too_large');
      expect(await code(repo.savePromptTemplate(7))).toBe('invalid');
      expect(await code(repo.savePromptTemplate(null))).toBe('invalid');
    });
  });
});

describe('upgrade of an existing database (pglite)', () => {
  it('adds the section and the documents table, once, after Redes', async () => {
    const { query } = await import('@/lib/db');
    const repo = await import('@/lib/repo');
    const group = MIGRATIONS.find((m) => m.join('\n').includes('note_docs'))!;
    const ordering = MIGRATIONS.find((m) => m.join('\n').includes("WHEN 'psicologa' THEN -7"))!;
    for (const statement of ordering) await query(statement);
    await query(`UPDATE folders SET position = 0 WHERE key = 'redes'`);
    await query(`DELETE FROM folders WHERE key = 'proyectos'`);
    await query('DROP TABLE note_docs');
    expect((await repo.listFolders(none)).some((f) => f.key === 'proyectos')).toBe(false);

    for (let i = 0; i < 2; i += 1) for (const statement of group) await query(statement);

    const folders = await repo.listFolders(none);
    const roots = folders.filter((f) => f.key === 'proyectos');
    expect(roots).toHaveLength(1);
    expect(roots[0]).toMatchObject({ parentId: null, color: '#7BAF1E', name: 'Proyectos' });
    const top = folders.filter((f) => f.parentId === null).sort((a, b) => a.position - b.position || a.id - b.id);
    expect(top.slice(-2).map((f) => f.key)).toEqual(['redes', 'proyectos']);
    expect(Number((await query('SELECT count(*)::int AS n FROM note_docs'))[0].n)).toBe(0);
  });

  it('does not add the section before the first seed', async () => {
    const { query } = await import('@/lib/db');
    const repo = await import('@/lib/repo');
    const group = MIGRATIONS.find((m) => m.join('\n').includes('note_docs'))!;
    await query(`DELETE FROM folders WHERE key = 'proyectos'`);
    await query(`DELETE FROM settings WHERE key = 'seeded'`);
    try {
      for (const statement of group) await query(statement);
      expect((await repo.listFolders(none)).some((f) => f.key === 'proyectos')).toBe(false);
    } finally {
      await query(`INSERT INTO settings (key, value) VALUES ('seeded', '1') ON CONFLICT (key) DO NOTHING`);
    }
  });
});
