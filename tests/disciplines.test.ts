import { beforeAll, describe, expect, it } from 'vitest';
import { classify, customDisciplineId, type DisciplineFolder } from '@/lib/classify';

process.env.MN_DB = 'pglite';
process.env.MN_PGLITE_DIR = 'memory://';
process.env.SESSION_SECRET = 'test-secret-test-secret';

const none = new Set<number>();
const now = new Date('2026-11-29T15:00:00Z');

const folders: DisciplineFolder[] = [
  { id: 1, parentId: null, key: 'medico', name: 'Médico Clínico' },
  { id: 2, parentId: 1, key: 'medico.traumatologia', name: 'Traumatología' },
  { id: 3, parentId: 1, key: null, name: 'Cardiología' },
  { id: 4, parentId: 1, key: null, name: 'Kinesiología deportiva' },
  { id: 5, parentId: 1, key: null, name: 'Kinesiología' },
  { id: 6, parentId: null, key: null, name: 'Cardiología' },
];

const pick = (text: string) => customDisciplineId(classify(text, now), folders);

describe('custom disciplines', () => {
  it('routes tagged medical notes to the discipline named in the text', () => {
    expect(pick('#medico cardiología control de presión')).toBe(3);
    expect(pick('#medico Cardiologia pedir estudios')).toBe(3);
    expect(pick('#medico kinesiología deportiva martes 18hs')).toBe(4);
    expect(pick('#medico kinesiología rodilla')).toBeNull();
  });

  it('prefers the longest matching name', () => {
    expect(pick('#medico kinesiología deportiva y kinesiología')).toBe(4);
  });

  it('routes appointments that name the discipline', () => {
    expect(pick('turno cardiología el 3/12 a las 10hs')).toBe(3);
    expect(pick('cardiología mañana 9:30')).toBe(3);
    expect(pick('turno con cardiología')).toBe(3);
  });

  it('ignores plain mentions, other tags and look-alike words', () => {
    expect(pick('me interesa leer sobre cardiología')).toBeNull();
    expect(pick('#evento cardiología el 3/12')).toBeNull();
    expect(pick('#psico cardiología')).toBeNull();
    expect(pick('#medico cardiologías')).toBeNull();
  });

  it('keeps seeded disciplines on their own rules and needs the medical root', () => {
    expect(pick('#medico rodilla cardiología')).toBeNull();
    expect(customDisciplineId(classify('#medico cardiología', now), folders.filter((f) => f.key !== 'medico'))).toBeNull();
  });
});

describe('adding a discipline (pglite)', () => {
  let repo: typeof import('@/lib/repo');
  let root: number;

  beforeAll(async () => {
    repo = await import('@/lib/repo');
    root = (await repo.listFolders(none)).find((f) => f.key === 'medico')!.id;
    await repo.createFolder({ name: 'Cardiología', parentId: root, color: null, password: null, unlocked: none });
  });

  const discipline = async () => (await repo.listFolders(none)).find((f) => f.name === 'Cardiología')!;

  it('creates it under the medical root with the inherited color', async () => {
    const folder = await discipline();
    const medico = (await repo.listFolders(none)).find((f) => f.id === root)!;
    expect(folder.parentId).toBe(root);
    expect(folder.key).toBeNull();
    expect(folder.color).toBe(medico.color);
  });

  it('files bot notes in the new discipline', async () => {
    const folder = await discipline();
    const tagged = await repo.createNote({ clientId: 'disc-1', body: '#medico cardiología pedir ecocardiograma', source: 'telegram', unlocked: none });
    expect(tagged.note!.folderId).toBe(folder.id);
    expect(tagged.note!.folderSource).toBe('tag');
    const auto = await repo.createNote({ clientId: 'disc-2', body: 'turno cardiología el 4/12 a las 10hs', source: 'telegram', unlocked: none });
    expect(auto.note!.folderId).toBe(folder.id);
    expect(auto.note!.folderSource).toBe('auto');
    expect(auto.note!.eventAt).not.toBeNull();
  });

  it('respects an explicit folder and the seeded disciplines', async () => {
    const folders = await repo.listFolders(none);
    const trauma = folders.find((f) => f.key === 'medico.traumatologia')!;
    const manual = await repo.createNote({ clientId: 'disc-3', body: '#medico cardiología', source: 'web', folderId: trauma.id, unlocked: none });
    expect(manual.note!.folderId).toBe(trauma.id);
    expect(manual.note!.folderSource).toBe('manual');
    const seeded = await repo.createNote({ clientId: 'disc-4', body: '#medico rodilla cardiología', source: 'telegram', unlocked: none });
    expect(seeded.note!.folderId).toBe(trauma.id);
  });

  it('leaves unrelated notes alone', async () => {
    const note = await repo.createNote({ clientId: 'disc-5', body: 'me interesa la cardiología', source: 'telegram', unlocked: none });
    expect(note.note!.folderId).toBeNull();
  });
});
