import { UNLOCK_HOURS } from './access';
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export const UNLOCK_COOKIE = 'mn_unlock';
export const AUTH_COOKIE = 'mn_auth';
export const UNLOCK_TTL = 60 * 60 * UNLOCK_HOURS;
export const AUTH_TTL = 60 * 60 * 24 * 180;

function secret(): string {
  const value = process.env.SESSION_SECRET;
  if (value && value.length >= 16) return value;
  if (process.env.NODE_ENV === 'production') throw new Error('SESSION_SECRET is required (16+ characters)');
  return 'dev-only-session-secret-change-me';
}

function sign(payload: string): string {
  return createHmac('sha256', secret()).update(payload).digest('base64url');
}

export function seal(data: object, ttlSeconds: number): string {
  const payload = Buffer.from(JSON.stringify({ ...data, exp: Math.floor(Date.now() / 1000) + ttlSeconds })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

export function open<T extends object>(token: string | undefined | null): (T & { exp: number }) | null {
  if (!token) return null;
  const idx = token.indexOf('.');
  if (idx < 1) return null;
  const payload = token.slice(0, idx);
  const mac = Buffer.from(token.slice(idx + 1));
  const expected = Buffer.from(sign(payload));
  if (mac.length !== expected.length || !timingSafeEqual(mac, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as T & { exp: number };
    if (typeof data.exp !== 'number' || data.exp < Math.floor(Date.now() / 1000)) return null;
    return data;
  } catch {
    return null;
  }
}

export function unlockedFrom(token: string | undefined | null): Set<number> {
  const data = open<{ ids: number[] }>(token);
  return new Set(Array.isArray(data?.ids) ? data.ids.filter((n) => Number.isInteger(n)) : []);
}

export function sealUnlocked(ids: Iterable<number>): string {
  return seal({ ids: [...ids] }, UNLOCK_TTL);
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 32);
  return `s1$${salt.toString('base64url')}$${hash.toString('base64url')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [tag, salt, hash] = stored.split('$');
  if (tag !== 's1' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64url');
  const actual = scryptSync(password, Buffer.from(salt, 'base64url'), expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
