import { describe, expect, it } from 'vitest';
import { joinDictation, quickSections, quickStart, stepSection } from '@/lib/quickSections';
import type { FolderDto } from '@/lib/types';

let next = 1;
const folder = (key: string | null, name: string, extra: Partial<FolderDto> = {}): FolderDto => ({
  id: next++,
  parentId: null,
  key,
  name,
  color: '#2FA866',
  position: next,
  count: 0,
  cover: null,
  hasPassword: false,
  locked: false,
  ...extra,
});

const tree = (): FolderDto[] => {
  next = 1;
  const goals = folder('objetivos', 'Objetivos');
  const kid = (k: string, n: string) => folder(`objetivos.${k}`, n, { parentId: goals.id });
  return [
    goals,
    kid('extras', 'Extras'),
    kid('diarios', 'Diarios'),
    kid('semanales', 'Semanales'),
    folder('musica', 'Música', { color: '#E8553D' }),
    folder('links', 'Links', { color: '#B04A8A' }),
    folder('semana', 'Semana'),
    folder('secreta', 'Secreta', { locked: true, hasPassword: true }),
    folder(null, 'Mi carpeta', { color: '#3B7DD8' }),
  ];
};

describe('quickSections', () => {
  it('arranca por Diarios, sigue con el resto de los objetivos y termina en Automática', () => {
    const list = quickSections(tree());
    expect(list.map((s) => s.name)).toEqual(['Objetivos · Diarios', 'Objetivos · Semanales', 'Objetivos · Extras', 'Links', 'Mi carpeta', 'Automática']);
    expect(list.at(-1)?.id).toBeNull();
  });
  it('deja afuera carpetas bloqueadas, Música, Semana y la carpeta madre de objetivos', () => {
    const names = quickSections(tree()).map((s) => s.name);
    for (const out of ['Secreta', 'Música', 'Semana', 'Objetivos']) expect(names).not.toContain(out);
  });
  it('cada sección lleva el color de su carpeta', () => {
    const list = quickSections(tree());
    expect(list.find((s) => s.name === 'Mi carpeta')?.color).toBe('#3B7DD8');
  });
});

describe('quickStart y stepSection', () => {
  it('empieza en Diarios salvo que la carpeta actual esté en la lista', () => {
    const list = quickSections(tree());
    expect(quickStart(list, null)).toBe(0);
    expect(quickStart(list, 999)).toBe(0);
    const links = list.find((s) => s.name === 'Links')!;
    expect(list[quickStart(list, links.id)]).toBe(links);
  });
  it('las flechas dan la vuelta en los extremos', () => {
    expect(stepSection(0, -1, 6)).toBe(5);
    expect(stepSection(5, 1, 6)).toBe(0);
    expect(stepSection(2, 1, 6)).toBe(3);
  });
});

describe('joinDictation', () => {
  it('pone mayúscula si la nota estaba vacía', () => {
    expect(joinDictation('', 'comprar leche')).toBe('Comprar leche');
  });
  it('agrega lo dictado a lo que ya estaba escrito', () => {
    expect(joinDictation('Llamar al médico', 'y pedir turno')).toBe('Llamar al médico y pedir turno');
    expect(joinDictation('Llamar al médico\n', 'pedir turno')).toBe('Llamar al médico\npedir turno');
  });
  it('sin voz deja el texto como está', () => {
    expect(joinDictation('Hola', '  ')).toBe('Hola');
  });
});
