import { createPrivateKey } from 'node:crypto';
import type { GcalIssue } from '../types';

export interface GcalConfig {
  email: string;
  privateKey: string;
  calendarId: string;
  apiBase: string;
  tokenUrl: string;
}

export type ConfigResult = { ok: true; config: GcalConfig } | { ok: false; issue: GcalIssue; email: string | null };

const API_BASE = 'https://www.googleapis.com/calendar/v3';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

interface KeyFile {
  client_email?: unknown;
  private_key?: unknown;
}

const field = (name: string) => new RegExp(`"${name}"\\s*:\\s*"([^"]*)"`);

function scrapeKeyFile(text: string): KeyFile | null {
  const email = text.match(field('client_email'))?.[1];
  const key = text.match(field('private_key'))?.[1];
  return email && key ? { client_email: email, private_key: key } : null;
}

function parseKeyFile(raw: string): KeyFile | null {
  const trimmed = raw.trim();
  const text = /^'[\s\S]*'$/.test(trimmed) ? trimmed.slice(1, -1).trim() : trimmed;
  const candidates = [text];
  if (!text.startsWith('{') && !text.startsWith('"')) candidates.push(Buffer.from(text, 'base64').toString('utf8'));
  for (const candidate of candidates) {
    let value: unknown = candidate;
    for (let round = 0; round < 2 && typeof value === 'string'; round += 1) {
      try {
        value = JSON.parse(value);
      } catch {
        value = null;
      }
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) return value as KeyFile;
  }
  return scrapeKeyFile(text);
}

export type Env = Record<string, string | undefined>;

export function readConfig(env: Env = process.env): ConfigResult {
  const raw = env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw || !raw.trim()) return { ok: false, issue: 'missing', email: null };
  const file = parseKeyFile(raw);
  const email = file && typeof file.client_email === 'string' ? file.client_email.trim() : '';
  const rawKey = file && typeof file.private_key === 'string' ? file.private_key.replace(/\\n/g, '\n').trim() : '';
  if (!email || !rawKey) return { ok: false, issue: 'bad_key', email: email || null };
  try {
    createPrivateKey(rawKey);
  } catch {
    return { ok: false, issue: 'bad_key', email };
  }
  const calendarId = env.GOOGLE_CALENDAR_ID?.trim() ?? '';
  if (!calendarId) return { ok: false, issue: 'missing_calendar', email };
  const local = env.MN_DB === 'pglite';
  return {
    ok: true,
    config: {
      email,
      privateKey: rawKey,
      calendarId,
      apiBase: (local && env.MN_GCAL_API) || API_BASE,
      tokenUrl: (local && env.MN_GCAL_TOKEN) || TOKEN_URL,
    },
  };
}

export function hasGoogleEnv(env: Env = process.env): boolean {
  return Boolean(env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim() && env.GOOGLE_CALENDAR_ID?.trim());
}
