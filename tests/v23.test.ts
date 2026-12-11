import { beforeAll, describe, expect, it } from 'vitest';
import { cleanPayUrl, monthlyTotals, money, nextCharge, parseAmount, parseDay, sortExpenses, type ExpenseDto } from '@/lib/gastos';

process.env.MN_DB = 'pglite';
process.env.MN_PGLITE_DIR = 'memory://';

type Repo = typeof import('@/lib/repo');
let repo: Repo;
const none = new Set<number>();

beforeAll(async () => {
  repo = await import('@/lib/repo');
  await repo.listFolders(none);
});

const e = (over: Partial<ExpenseDto>): ExpenseDto => ({ id: 1, name: 'X', amount: 0, currency: 'ARS', day: null, url: '', color: '', paused: false, paidMonth: '', ...over });

describe('parsing', () => {
  it('reads amounts in local and plain formats', () => {
    expect(parseAmount('12.500,50')).toBe(12500.5);
    expect(parseAmount('12.500')).toBe(12500);
    expect(parseAmount('$ 1500')).toBe(1500);
    expect(parseAmount('20,5')).toBe(20.5);
    expect(parseAmount(30)).toBe(30);
    expect(parseAmount('abc')).toBeNull();
    expect(parseAmount('-4')).toBeNull();
    expect(parseAmount('')).toBeNull();
  });
  it('validates the charge day', () => {
    expect(parseDay('')).toBeNull();
    expect(parseDay('15')).toBe(15);
    expect(parseDay(0)).toBeUndefined();
    expect(parseDay(32)).toBeUndefined();
  });
  it('cleans payment links', () => {
    expect(cleanPayUrl('netflix.com/pay')).toBe('https://netflix.com/pay');
    expect(cleanPayUrl('')).toBe('');
    expect(cleanPayUrl('javascript:alert(1)')).toBeNull();
    expect(cleanPayUrl('ftp://a.com')).toBeNull();
    expect(cleanPayUrl('hola mundo')).toBeNull();
    expect(cleanPayUrl('localhost')).toBeNull();
  });
});

describe('summaries', () => {
  it('adds only active expenses per currency', () => {
    const list = [e({ amount: 100.1 }), e({ id: 2, amount: 50.2 }), e({ id: 3, amount: 20, currency: 'USD' }), e({ id: 4, amount: 999, paused: true })];
    expect(monthlyTotals(list)).toEqual({ ARS: 150.3, USD: 20 });
  });
  it('sorts by day, paused last', () => {
    const list = [e({ id: 1, name: 'B', day: 20 }), e({ id: 2, name: 'A', day: 5 }), e({ id: 3, name: 'Z', day: 1, paused: true }), e({ id: 4, name: 'C' })];
    expect(sortExpenses(list).map((x) => x.id)).toEqual([2, 1, 4, 3]);
  });
  it('finds the next charge, wrapping the month', () => {
    const list = [e({ id: 1, day: 5 }), e({ id: 2, day: 20 })];
    expect(nextCharge(list, 10, 30)?.expense.id).toBe(2);
    expect(nextCharge(list, 25, 30)).toMatchObject({ expense: { id: 1 }, in: 10 });
    expect(nextCharge(list, 20, 30)).toMatchObject({ expense: { id: 2 }, in: 0 });
    expect(nextCharge([], 1, 30)).toBeNull();
  });
  it('formats money', () => {
    expect(money(12500, 'ARS')).toBe('$ 12.500');
    expect(money(20, 'USD')).toBe('US$ 20');
    expect(money(8999.5, 'ARS')).toBe('$ 8.999,50');
  });
});

describe('repo', () => {
  it('seeds the gastos folder', async () => {
    const folders = await repo.listFolders(none);
    expect(folders.some((f) => f.key === 'gastos' && f.parentId === null)).toBe(true);
  });
  it('creates, edits, pauses and deletes services', async () => {
    let state = await repo.createExpense({ name: ' Netflix ', amount: '8.999,50', currency: 'ARS', day: 5, url: 'netflix.com' }, none);
    expect(state.expenses).toHaveLength(1);
    const first = state.expenses[0];
    expect(first).toMatchObject({ name: 'Netflix', amount: 8999.5, day: 5, url: 'https://netflix.com/', paused: false });
    state = await repo.createExpense({ name: 'Spotify', amount: 5, currency: 'USD' }, none);
    expect(state.expenses).toHaveLength(2);
    state = await repo.updateExpense(first.id, { amount: 9500, paused: true }, none);
    expect(state.expenses.find((x) => x.id === first.id)).toMatchObject({ name: 'Netflix', amount: 9500, paused: true, day: 5 });
    state = await repo.deleteExpense(first.id, none);
    expect(state.expenses.map((x) => x.name)).toEqual(['Spotify']);
  });
  it('rejects invalid input', async () => {
    await expect(repo.createExpense({ name: '', amount: 1 }, none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.createExpense({ name: 'A', amount: 'x' }, none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.createExpense({ name: 'A', amount: 1, currency: 'EUR' }, none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.createExpense({ name: 'A', amount: 1, day: 40 }, none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.createExpense({ name: 'A', amount: 1, url: 'javascript:1' }, none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.updateExpense(9999, { name: 'B' }, none)).rejects.toMatchObject({ code: 'not_found' });
    await expect(repo.deleteExpense(9999, none)).rejects.toMatchObject({ code: 'not_found' });
  });
  it('stores and clears the income', async () => {
    let state = await repo.setIncome('1.200.000', none);
    expect(state.income).toBe(1200000);
    await expect(repo.setIncome('nope', none)).rejects.toMatchObject({ code: 'invalid' });
    state = await repo.setIncome(null, none);
    expect(state.income).toBeNull();
  });
});
