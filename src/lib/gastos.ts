export const CURRENCIES = ['ARS', 'USD'] as const;
export type Currency = (typeof CURRENCIES)[number];

export const EXPENSE_LIMIT = 200;
export const EXPENSE_NAME_MAX = 60;
export const EXPENSE_URL_MAX = 2000;
export const EXPENSE_AMOUNT_MAX = 1_000_000_000_000;
export const INCOME_SETTING = 'gastos.income';

export const EXPENSE_COLORS = ['#E8833A', '#D9534F', '#B24FD9', '#7E5BEF', '#2F7DE1', '#1E9DB0', '#2FA866', '#7BAF1E', '#C99A1B', '#6B7280'] as const;

export interface ExpenseDto {
  id: number;
  name: string;
  amount: number;
  currency: Currency;
  day: number | null;
  url: string;
  color: string;
  paused: boolean;
  paidMonth: string;
}

export interface GastosDto {
  expenses: ExpenseDto[];
  income: number | null;
}

export interface ExpenseInput {
  name: string;
  amount: number;
  currency: Currency;
  day: number | null;
  url: string;
  color: string;
  paused: boolean;
}

export const isCurrency = (value: unknown): value is Currency => typeof value === 'string' && (CURRENCIES as readonly string[]).includes(value);

export function parseAmount(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 && value <= EXPENSE_AMOUNT_MAX ? Math.round(value * 100) / 100 : null;
  if (typeof value !== 'string') return null;
  let text = value.replace(/[\s$]|USD|ARS|US/gi, '');
  if (text === '') return null;
  if (text.includes(',')) text = text.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(text)) text = text.replace(/\./g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  return parseAmount(Number(text));
}

export function parseDay(value: unknown): number | null | undefined {
  if (value === null || value === '' || value === undefined) return null;
  const n = typeof value === 'string' ? Number(value.trim()) : value;
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 31 ? n : undefined;
}

export function cleanPayUrl(value: unknown): string | null {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (raw === '') return '';
  if (raw.length > EXPENSE_URL_MAX || /\s/.test(raw)) return null;
  const full = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(full);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (!url.hostname.includes('.')) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export const cleanColor = (value: unknown): string | null => {
  if (value === null || value === undefined || value === '') return '';
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toUpperCase() : null;
};

export function monthlyTotals(expenses: ExpenseDto[]): Record<Currency, number> {
  const out: Record<Currency, number> = { ARS: 0, USD: 0 };
  for (const e of expenses) if (!e.paused) out[e.currency] += e.amount;
  return { ARS: Math.round(out.ARS * 100) / 100, USD: Math.round(out.USD * 100) / 100 };
}

export const isPaid = (e: Pick<ExpenseDto, 'paidMonth' | 'paused'>, month: string): boolean => !e.paused && e.paidMonth === month;

export const paidCount = (expenses: ExpenseDto[], month: string): number => expenses.filter((e) => isPaid(e, month)).length;

export function sortExpenses(expenses: ExpenseDto[]): ExpenseDto[] {
  return [...expenses].sort((a, b) => {
    if (a.paused !== b.paused) return a.paused ? 1 : -1;
    const da = a.day ?? 99;
    const db = b.day ?? 99;
    if (da !== db) return da - db;
    return a.name.localeCompare(b.name, 'es');
  });
}

export function nextCharge(expenses: ExpenseDto[], today: number, daysInMonth: number): { expense: ExpenseDto; in: number } | null {
  let best: { expense: ExpenseDto; in: number } | null = null;
  for (const e of expenses) {
    if (e.paused || e.day === null) continue;
    const day = Math.min(e.day, daysInMonth);
    const wait = day >= today ? day - today : daysInMonth - today + Math.min(e.day, daysInMonth);
    if (!best || wait < best.in) best = { expense: e, in: wait };
  }
  return best;
}

export function money(amount: number, currency: Currency): string {
  const formatted = new Intl.NumberFormat('es-AR', { minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 }).format(amount);
  return currency === 'USD' ? `US$ ${formatted}` : `$ ${formatted}`;
}
