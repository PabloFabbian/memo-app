import { createSign } from 'node:crypto';
import type { GcalErrorCode } from '../types';
import type { GcalConfig } from './config';

export const SCOPE = 'https://www.googleapis.com/auth/calendar.events';
const GRANT = 'urn:ietf:params:oauth:grant-type:jwt-bearer';
const TIMEOUT_MS = 8000;
const LIST_FIELDS =
  'items(id,status,summary,location,htmlLink,start,end,updated,colorId,recurringEventId,eventType,attendees(self,responseStatus),extendedProperties(private)),nextPageToken,summary,timeZone,accessRole';

export interface GDate {
  date?: string | null;
  dateTime?: string | null;
  timeZone?: string | null;
}

export interface GEvent {
  id: string;
  status?: string;
  summary?: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  start?: GDate;
  end?: GDate;
  updated?: string;
  colorId?: string;
  recurringEventId?: string;
  eventType?: string;
  attendees?: { self?: boolean; responseStatus?: string }[];
  extendedProperties?: { private?: Record<string, string> };
}

export interface GList {
  items: GEvent[];
  nextPageToken?: string;
  summary?: string;
  timeZone?: string;
  accessRole?: string;
}

export interface GEventInput {
  summary?: string;
  description?: string;
  colorId?: string | null;
  start?: GDate;
  end?: GDate;
  extendedProperties?: { private: Record<string, string> };
}

export class GcalError extends Error {
  constructor(
    public status: number,
    public reason: string,
    message: string,
  ) {
    super(message);
    this.name = 'GcalError';
  }
}

export function errorCode(error: unknown): GcalErrorCode {
  if (!(error instanceof GcalError)) return 'unknown';
  const { status, reason, message } = error;
  if (status === 0) return 'network';
  if (reason === 'accessNotConfigured' || reason === 'SERVICE_DISABLED' || /has not been used in project|API has not been enabled|it is disabled/i.test(message)) return 'api_disabled';
  if (['invalid_grant', 'invalid_client', 'unauthorized_client', 'invalid_scope', 'invalid_request'].includes(reason) || status === 401) return 'auth';
  if (status === 429 || ['rateLimitExceeded', 'userRateLimitExceeded', 'quotaExceeded', 'dailyLimitExceeded'].includes(reason)) return 'rate_limit';
  if (status === 404 || status === 410) return 'not_found';
  if (status === 403) return 'read_only';
  if (status >= 500) return 'google_down';
  return 'unknown';
}

const b64 = (input: Buffer | string): string => Buffer.from(input).toString('base64url');

export function signAssertion(config: GcalConfig, nowSeconds: number): string {
  const header = b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64(JSON.stringify({ iss: config.email, scope: SCOPE, aud: config.tokenUrl, iat: nowSeconds, exp: nowSeconds + 3600 }));
  const signature = createSign('RSA-SHA256').update(`${header}.${claims}`).sign(config.privateKey);
  return `${header}.${claims}.${b64(signature)}`;
}

async function failure(res: Response): Promise<GcalError> {
  const text = await res.text().catch(() => '');
  let reason = '';
  let message = text.slice(0, 300);
  try {
    const data = JSON.parse(text) as { error?: unknown; error_description?: unknown };
    if (typeof data.error === 'string') {
      reason = data.error;
      message = typeof data.error_description === 'string' ? data.error_description : data.error;
    } else if (data.error && typeof data.error === 'object') {
      const e = data.error as { message?: unknown; status?: unknown; errors?: { reason?: unknown }[] };
      const first = e.errors?.[0]?.reason;
      reason = typeof first === 'string' ? first : typeof e.status === 'string' ? e.status : '';
      if (typeof e.message === 'string') message = e.message;
    }
  } catch {}
  return new GcalError(res.status, reason, message);
}

export interface ClientOptions {
  fetch?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  retries?: number;
}

export interface GcalClient {
  list(p: { timeMin: string; timeMax: string; pageToken?: string; max?: number }): Promise<GList>;
  get(id: string): Promise<GEvent | null>;
  insert(body: GEventInput): Promise<GEvent>;
  patch(id: string, body: GEventInput): Promise<GEvent | null>;
  remove(id: string): Promise<'removed' | 'gone'>;
  probe(now?: Date): Promise<GList>;
}

const tokens = new Map<string, { value: string; exp: number }>();

export function resetTokens(): void {
  tokens.clear();
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createClient(config: GcalConfig, options: ClientOptions = {}): GcalClient {
  const doFetch = options.fetch ?? fetch;
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? pause;
  const retries = options.retries ?? 2;
  const cacheKey = `${config.email}|${config.tokenUrl}`;
  const base = `${config.apiBase}/calendars/${encodeURIComponent(config.calendarId)}/events`;

  const send = async (url: string, init: RequestInit): Promise<Response> => {
    try {
      return await doFetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (e) {
      throw new GcalError(0, 'network', e instanceof Error ? e.message : 'network');
    }
  };

  const token = async (): Promise<string> => {
    const cached = tokens.get(cacheKey);
    if (cached && cached.exp - 60_000 > now()) return cached.value;
    const res = await send(config.tokenUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: GRANT, assertion: signAssertion(config, Math.floor(now() / 1000)) }),
    });
    if (!res.ok) throw await failure(res);
    const data = (await res.json().catch(() => ({}))) as { access_token?: unknown; expires_in?: unknown };
    if (typeof data.access_token !== 'string' || !data.access_token) throw new GcalError(res.status, 'invalid_response', 'token missing');
    const seconds = typeof data.expires_in === 'number' ? data.expires_in : 3600;
    tokens.set(cacheKey, { value: data.access_token, exp: now() + seconds * 1000 });
    return data.access_token;
  };

  const call = async (method: string, path: string, query?: URLSearchParams, body?: unknown): Promise<Response> => {
    const url = `${base}${path}${query ? `?${query}` : ''}`;
    const idempotent = method !== 'POST';
    let attempt = 0;
    let refreshed = false;
    for (;;) {
      try {
        const res = await send(url, {
          method,
          headers: { authorization: `Bearer ${await token()}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
        if (res.status === 401 && !refreshed) {
          refreshed = true;
          tokens.delete(cacheKey);
          continue;
        }
        const again = res.status === 429 || res.status === 503 || (idempotent && res.status >= 500);
        if (again && attempt < retries) {
          attempt += 1;
          const wait = Number(res.headers.get('retry-after'));
          await sleep(Number.isFinite(wait) && wait > 0 ? Math.min(wait * 1000, 3000) : 400 * 2 ** (attempt - 1));
          continue;
        }
        return res;
      } catch (e) {
        if (e instanceof GcalError && e.status === 0 && idempotent && attempt < retries) {
          attempt += 1;
          await sleep(400 * 2 ** (attempt - 1));
          continue;
        }
        throw e;
      }
    }
  };

  const item = (id: string) => `/${encodeURIComponent(id)}`;
  const quiet = () => new URLSearchParams({ sendUpdates: 'none' });
  const gone = (res: Response) => res.status === 404 || res.status === 410;

  return {
    async list(p) {
      const query = new URLSearchParams({
        timeMin: p.timeMin,
        timeMax: p.timeMax,
        singleEvents: 'true',
        orderBy: 'startTime',
        maxResults: String(p.max ?? 500),
        fields: LIST_FIELDS,
      });
      if (p.pageToken) query.set('pageToken', p.pageToken);
      const res = await call('GET', '', query);
      if (!res.ok) throw await failure(res);
      const data = (await res.json()) as Partial<GList>;
      return { ...data, items: Array.isArray(data.items) ? data.items : [] };
    },
    async get(id) {
      const res = await call('GET', item(id));
      if (gone(res)) return null;
      if (!res.ok) throw await failure(res);
      const event = (await res.json()) as GEvent;
      return event.status === 'cancelled' ? null : event;
    },
    async insert(body) {
      const res = await call('POST', '', quiet(), body);
      if (!res.ok) throw await failure(res);
      return (await res.json()) as GEvent;
    },
    async patch(id, body) {
      const res = await call('PATCH', item(id), quiet(), body);
      if (gone(res)) return null;
      if (!res.ok) throw await failure(res);
      const event = (await res.json()) as GEvent;
      return event.status === 'cancelled' ? null : event;
    },
    async remove(id) {
      const res = await call('DELETE', item(id), quiet());
      if (gone(res)) return 'gone';
      if (!res.ok) throw await failure(res);
      return 'removed';
    },
    async probe(at = new Date(now())) {
      const query = new URLSearchParams({
        timeMin: at.toISOString(),
        timeMax: new Date(at.getTime() + 86400000).toISOString(),
        singleEvents: 'true',
        maxResults: '1',
        fields: 'summary,timeZone,accessRole,items(id)',
      });
      const res = await call('GET', '', query);
      if (!res.ok) throw await failure(res);
      const data = (await res.json()) as Partial<GList>;
      return { ...data, items: Array.isArray(data.items) ? data.items : [] };
    },
  };
}
