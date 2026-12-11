import { beforeAll, describe, expect, it } from 'vitest';
import { isPaid, paidCount, type ExpenseDto } from '@/lib/gastos';
import { assignTab, DEFAULT_TABS, parseTabs, tabFolders, tabToken } from '@/lib/navTabs';

process.env.MN_DB = 'pglite';
process.env.MN_PGLITE_DIR = 'memory://';

const valid = new Set(['search', 'eventos', 'musica', 'links', 'id:9']);

describe('barra inferior', () => {
  it('usa Eventos y Buscar por defecto', () => {
    expect(parseTabs(null, valid)).toEqual(DEFAULT_TABS);
    expect(parseTabs('no es json', valid)).toEqual(DEFAULT_TABS);
  });

  it('respeta lo guardado', () => {
    expect(parseTabs('["links","search"]', valid)).toEqual(['links', 'search']);
    expect(parseTabs('["search","musica"]', valid)).toEqual(['search', 'musica']);
    expect(parseTabs('["id:9","eventos"]', valid)).toEqual(['id:9', 'eventos']);
  });

  it('descarta lo que ya no existe o está repetido', () => {
    expect(parseTabs('["borrada","search"]', valid)).toEqual(['eventos', 'search']);
    expect(parseTabs('["musica","musica"]', valid)).toEqual(['musica', 'search']);
    expect(parseTabs('["eventos","borrada"]', valid)).toEqual(['eventos', 'search']);
    expect(parseTabs('[1,2]', valid)).toEqual(DEFAULT_TABS);
  });

  it('sigue funcionando con pocas secciones', () => {
    expect(parseTabs('["links","musica"]', new Set(['search', 'links']))).toEqual(['links', 'search']);
  });

  it('intercambia si el destino ya está en la otra posición', () => {
    expect(assignTab(['eventos', 'search'], 0, 'search')).toEqual(['search', 'eventos']);
    expect(assignTab(['eventos', 'search'], 1, 'eventos')).toEqual(['search', 'eventos']);
    expect(assignTab(['eventos', 'search'], 1, 'musica')).toEqual(['eventos', 'musica']);
    expect(assignTab(['eventos', 'search'], 0, 'eventos')).toEqual(['eventos', 'search']);
  });

  it('identifica carpetas por clave o por id y deja fuera Objetivos y subcarpetas', () => {
    const f = (id: number, key: string | null, parentId: number | null, position: number) => ({ id, key, parentId, position });
    expect(tabToken(f(1, 'musica', null, 0))).toBe('musica');
    expect(tabToken(f(9, null, null, 0))).toBe('id:9');
    const list = tabFolders([f(1, 'musica', null, 2), f(2, 'objetivos', null, 0), f(3, 'musica.barras', 1, 0), f(4, 'links', null, 1)]);
    expect(list.map((x) => x.id)).toEqual([4, 1]);
  });
});

const exp = (over: Partial<ExpenseDto>): ExpenseDto => ({ id: 1, name: 'X', amount: 100, currency: 'ARS', day: null, url: '', color: '', paused: false, paidMonth: '', ...over });

describe('pagado este mes', () => {
  it('cuenta como pagado solo en el mes marcado', () => {
    const e = exp({ paidMonth: '2026-12' });
    expect(isPaid(e, '2026-12')).toBe(true);
    expect(isPaid(e, '2027-01')).toBe(false);
    expect(isPaid(exp({}), '2026-12')).toBe(false);
  });

  it('un servicio pausado no cuenta', () => {
    expect(isPaid(exp({ paidMonth: '2026-12', paused: true }), '2026-12')).toBe(false);
  });

  it('cuenta los pagados', () => {
    expect(paidCount([exp({ paidMonth: '2026-12' }), exp({ id: 2 }), exp({ id: 3, paidMonth: '2026-11' })], '2026-12')).toBe(1);
  });
});

describe('gastos: pagado en la base', () => {
  let repo: typeof import('@/lib/repo');
  beforeAll(async () => {
    repo = await import('@/lib/repo');
  });

  it('marca, conserva al editar y desmarca', async () => {
    const created = await repo.createExpense({ name: 'Luz', amount: '1000', currency: 'ARS', day: 10 }, new Set());
    const id = created.expenses[0].id;
    expect(created.expenses[0].paidMonth).toBe('');
    const marked = await repo.updateExpense(id, { paid: true }, new Set());
    const month = marked.expenses[0].paidMonth;
    expect(month).toMatch(/^\d{4}-\d{2}$/);
    const edited = await repo.updateExpense(id, { name: 'Luz y gas', amount: '1500' }, new Set());
    expect(edited.expenses[0].name).toBe('Luz y gas');
    expect(edited.expenses[0].paidMonth).toBe(month);
    const cleared = await repo.updateExpense(id, { paid: false }, new Set());
    expect(cleared.expenses[0].paidMonth).toBe('');
    const gone = await repo.deleteExpense(id, new Set());
    expect(gone.expenses).toHaveLength(0);
  });
});
