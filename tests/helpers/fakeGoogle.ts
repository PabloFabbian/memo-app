import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { createVerify, generateKeyPairSync } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import type { GcalConfig } from '@/lib/gcal/config';

type Json = Record<string, unknown>;

export interface FakeRequest {
  method: string;
  path: string;
  query: Record<string, string>;
  body: unknown;
}

export interface FakeOptions {
  calendarId?: string;
  email?: string;
  pageSize?: number;
  calendarName?: string;
}

const SCOPE = 'https://www.googleapis.com/auth/calendar.events';
let keys: { publicKey: string; privateKey: string } | null = null;

function pair() {
  keys ??= generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  return keys;
}

function mergePatch(target: unknown, patch: unknown): unknown {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) return patch;
  const base = target && typeof target === 'object' && !Array.isArray(target) ? (target as Json) : {};
  const out: Json = { ...base };
  for (const [key, value] of Object.entries(patch as Json)) {
    if (value === null) delete out[key];
    else out[key] = mergePatch(out[key], value);
  }
  return out;
}

const instant = (d: unknown): number | null => {
  const o = (d ?? {}) as { date?: string; dateTime?: string };
  if (o.dateTime) return Date.parse(o.dateTime);
  if (o.date) return Date.parse(`${o.date}T00:00:00-03:00`);
  return null;
};

const kindOf = (d: unknown): 'date' | 'dateTime' | null => {
  const o = (d ?? {}) as { date?: string; dateTime?: string };
  return o.dateTime ? 'dateTime' : o.date ? 'date' : null;
};

export class FakeGoogle {
  readonly calendarId: string;
  readonly email: string;
  readonly calendarName: string;
  readonly privateKey = pair().privateKey;
  events = new Map<string, Json>();
  requests: FakeRequest[] = [];
  tokenRequests = 0;
  shared = true;
  apiEnabled = true;
  access: 'owner' | 'writer' | 'reader' = 'owner';
  pageSize: number;
  failures: { status: number; times: number; match: RegExp; reason?: string }[] = [];
  now: () => Date = () => new Date();
  url = '';
  private counter = 0;
  private tokens = new Map<string, number>();
  private server: Server | null = null;

  constructor(options: FakeOptions = {}) {
    this.calendarId = options.calendarId ?? 'pablo@example.com';
    this.email = options.email ?? 'mis-notas@proyecto-prueba.iam.gserviceaccount.com';
    this.calendarName = options.calendarName ?? 'Pablo';
    this.pageSize = options.pageSize ?? 250;
  }

  get tokenUrl(): string {
    return `${this.url}/token`;
  }

  config(): GcalConfig {
    return { email: this.email, privateKey: this.privateKey, calendarId: this.calendarId, apiBase: `${this.url}/calendar/v3`, tokenUrl: this.tokenUrl };
  }

  env(): Record<string, string> {
    return {
      GOOGLE_SERVICE_ACCOUNT_JSON: JSON.stringify({ type: 'service_account', client_email: this.email, private_key: this.privateKey, token_uri: this.tokenUrl }),
      GOOGLE_CALENDAR_ID: this.calendarId,
      MN_GCAL_API: `${this.url}/calendar/v3`,
      MN_GCAL_TOKEN: this.tokenUrl,
    };
  }

  async start(port = 0): Promise<this> {
    this.server = createServer((req, res) => void this.handle(req, res));
    await new Promise<void>((resolve) => this.server!.listen(port, '127.0.0.1', resolve));
    const address = this.server.address();
    this.url = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : port}`;
    return this;
  }

  async stop(): Promise<void> {
    const server = this.server;
    this.server = null;
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  add(event: Json): Json {
    const id = String(event.id ?? `g${(this.counter += 1)}`);
    const at = this.now().toISOString();
    const stored: Json = { status: 'confirmed', created: at, updated: at, ...event, id, etag: `"${at}"`, htmlLink: `https://www.google.com/calendar/event?eid=${id}`, kind: 'calendar#event' };
    this.events.set(id, stored);
    return stored;
  }

  edit(id: string, patch: Json): Json {
    const current = this.events.get(id);
    if (!current) throw new Error(`unknown event ${id}`);
    const next = mergePatch(current, patch) as Json;
    next.updated = this.now().toISOString();
    this.events.set(id, next);
    return next;
  }

  drop(id: string): void {
    this.edit(id, { status: 'cancelled' });
  }

  live(): Json[] {
    return [...this.events.values()].filter((e) => e.status !== 'cancelled');
  }

  tagged(noteId: number): Json[] {
    return this.live().filter((e) => ((e.extendedProperties as { private?: Json } | undefined)?.private?.mn ?? null) === String(noteId));
  }

  calls(method?: string): FakeRequest[] {
    return this.requests.filter((r) => r.path.startsWith('/calendar') && (!method || r.method === method));
  }

  reset(): void {
    this.events.clear();
    this.requests = [];
    this.failures = [];
    this.tokenRequests = 0;
    this.tokens.clear();
    this.shared = true;
    this.apiEnabled = true;
    this.access = 'owner';
  }

  private send(res: ServerResponse, status: number, body?: unknown): void {
    const payload = body === undefined ? '' : JSON.stringify(body);
    res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) });
    res.end(payload);
  }

  private problem(res: ServerResponse, status: number, reason: string, message: string): void {
    this.send(res, status, { error: { code: status, message, errors: [{ domain: 'global', reason, message }], ...(reason === 'accessNotConfigured' ? { status: 'PERMISSION_DENIED' } : {}) } });
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', this.url || 'http://127.0.0.1');
    const raw = await new Promise<string>((resolve) => {
      let data = '';
      req.on('data', (c) => (data += c));
      req.on('end', () => resolve(data));
    });
    const method = req.method ?? 'GET';
    const query = Object.fromEntries(url.searchParams.entries());
    let body: unknown = raw;
    if (raw && (req.headers['content-type'] ?? '').includes('json')) body = JSON.parse(raw);
    this.requests.push({ method, path: url.pathname, query, body });

    if (url.pathname.startsWith('/__fake/')) return this.control(url.pathname.slice(8), method, body, res);
    if (url.pathname === '/token' && method === 'POST') return this.token(raw, res);

    const match = url.pathname.match(/^\/calendar\/v3\/calendars\/([^/]+)\/events(?:\/([^/]+))?$/);
    if (!match) return this.problem(res, 404, 'notFound', 'Not Found');

    const bearer = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
    const expires = this.tokens.get(bearer);
    if (!expires || expires < this.now().getTime()) return this.problem(res, 401, 'authError', 'Invalid Credentials');

    const failure = this.failures.find((f) => f.times > 0 && f.match.test(`${method} ${url.pathname}`));
    if (failure) {
      failure.times -= 1;
      return this.problem(res, failure.status, failure.reason ?? 'backendError', 'Injected failure');
    }
    if (!this.apiEnabled) return this.problem(res, 403, 'accessNotConfigured', 'Google Calendar API has not been used in project 1234567 before or it is disabled. Enable it by visiting https://console.developers.google.com/apis/api/calendar-json.googleapis.com/overview then retry.');
    if (decodeURIComponent(match[1]) !== this.calendarId || !this.shared) return this.problem(res, 404, 'notFound', 'Not Found');
    if (this.access === 'reader' && method !== 'GET') return this.problem(res, 403, 'requiredAccessLevel', 'You need to have writer access to this calendar.');

    const id = match[2] ? decodeURIComponent(match[2]) : null;
    if (!id && method === 'GET') return this.list(query, res);
    if (!id && method === 'POST') return this.insert(body as Json, res);
    if (id && method === 'GET') return this.read(id, res);
    if (id && method === 'PATCH') return this.patch(id, body as Json, res);
    if (id && method === 'DELETE') return this.remove(id, res);
    return this.problem(res, 405, 'methodNotAllowed', 'Method Not Allowed');
  }

  private token(raw: string, res: ServerResponse): void {
    this.tokenRequests += 1;
    const form = new URLSearchParams(raw);
    const bad = (description: string) => this.send(res, 400, { error: 'invalid_grant', error_description: description });
    if (form.get('grant_type') !== 'urn:ietf:params:oauth:grant-type:jwt-bearer') return this.send(res, 400, { error: 'unsupported_grant_type', error_description: 'Invalid grant_type' });
    const parts = (form.get('assertion') ?? '').split('.');
    if (parts.length !== 3) return bad('Invalid JWT: Wrong number of segments');
    try {
      const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString()) as Json;
      const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString()) as Json;
      const verifier = createVerify('RSA-SHA256').update(`${parts[0]}.${parts[1]}`);
      if (header.alg !== 'RS256' || !verifier.verify(pair().publicKey, Buffer.from(parts[2], 'base64url'))) return bad('Invalid JWT Signature.');
      const now = Math.floor(this.now().getTime() / 1000);
      if (claims.iss !== this.email) return bad('Invalid issuer');
      if (claims.aud !== this.tokenUrl) return bad('Invalid audience');
      if (typeof claims.scope !== 'string' || !claims.scope.split(' ').includes(SCOPE)) return this.send(res, 400, { error: 'invalid_scope', error_description: 'Invalid OAuth scope' });
      if (typeof claims.iat !== 'number' || typeof claims.exp !== 'number' || Math.abs(now - claims.iat) > 300 || claims.exp - claims.iat > 3600 || claims.exp < now) return bad('Invalid JWT: Token must be a short-lived token (60 minutes) and in a reasonable timeframe.');
    } catch {
      return bad('Invalid JWT');
    }
    const value = `ya29.fake-${this.tokenRequests}-${Math.random().toString(36).slice(2, 10)}`;
    this.tokens.set(value, this.now().getTime() + 3599 * 1000);
    this.send(res, 200, { access_token: value, expires_in: 3599, token_type: 'Bearer' });
  }

  private list(query: Record<string, string>, res: ServerResponse): void {
    const min = Date.parse(query.timeMin ?? '');
    const max = Date.parse(query.timeMax ?? '');
    const hidden = query.showDeleted === 'true';
    const rows = [...this.events.values()]
      .filter((e) => hidden || e.status !== 'cancelled')
      .filter((e) => {
        const start = instant(e.start);
        const end = instant(e.end);
        if (start === null || end === null) return false;
        return (Number.isNaN(max) || start < max) && (Number.isNaN(min) || end > min);
      })
      .sort((a, b) => (instant(a.start) ?? 0) - (instant(b.start) ?? 0) || String(a.id).localeCompare(String(b.id)));
    const size = Math.max(1, Math.min(Number(query.maxResults) || 250, this.pageSize));
    const from = Number(query.pageToken) || 0;
    const page = rows.slice(from, from + size);
    this.send(res, 200, {
      kind: 'calendar#events',
      summary: this.calendarName,
      timeZone: 'America/Argentina/Buenos_Aires',
      accessRole: this.access,
      items: page,
      ...(from + size < rows.length ? { nextPageToken: String(from + size) } : {}),
    });
  }

  private validate(event: Json): string | null {
    const a = kindOf(event.start);
    const b = kindOf(event.end);
    if (!a || !b) return 'Missing start or end.';
    if (a !== b) return 'Start and end times must either both be date or both be dateTime.';
    for (const part of [event.start, event.end] as { dateTime?: string; timeZone?: string }[]) {
      if (part.dateTime && !/(Z|[+-]\d{2}:\d{2})$/.test(part.dateTime) && !part.timeZone) return 'Missing time zone definition for start time.';
    }
    if ((instant(event.end) ?? 0) <= (instant(event.start) ?? 0)) return 'The specified time range is empty.';
    return null;
  }

  private insert(body: Json, res: ServerResponse): void {
    const problem = this.validate(body);
    if (problem) return this.problem(res, 400, 'badRequest', problem);
    if (body.id && this.events.has(String(body.id))) return this.problem(res, 409, 'duplicate', 'The requested identifier already exists.');
    this.send(res, 200, this.add({ ...body }));
  }

  private read(id: string, res: ServerResponse): void {
    const event = this.events.get(id);
    if (!event) return this.problem(res, 404, 'notFound', 'Not Found');
    this.send(res, 200, event);
  }

  private patch(id: string, body: Json, res: ServerResponse): void {
    const current = this.events.get(id);
    if (!current) return this.problem(res, 404, 'notFound', 'Not Found');
    if (current.status === 'cancelled') return this.problem(res, 410, 'deleted', 'Resource has been deleted');
    const merged = mergePatch(current, body) as Json;
    const problem = this.validate(merged);
    if (problem) return this.problem(res, 400, 'badRequest', problem);
    merged.updated = this.now().toISOString();
    this.events.set(id, merged);
    this.send(res, 200, merged);
  }

  private remove(id: string, res: ServerResponse): void {
    const current = this.events.get(id);
    if (!current) return this.problem(res, 404, 'notFound', 'Not Found');
    if (current.status === 'cancelled') return this.problem(res, 410, 'deleted', 'Resource has been deleted');
    this.edit(id, { status: 'cancelled' });
    res.writeHead(204);
    res.end();
  }

  private control(action: string, method: string, body: unknown, res: ServerResponse): void {
    const input = (body && typeof body === 'object' ? body : {}) as Json;
    if (action === 'events') return this.send(res, 200, { events: [...this.events.values()] });
    if (action === 'requests') return this.send(res, 200, { requests: this.requests.filter((r) => r.path.startsWith('/calendar')), tokenRequests: this.tokenRequests });
    if (action === 'add' && method === 'POST') return this.send(res, 200, this.add(input));
    if (action === 'edit' && method === 'POST') return this.send(res, 200, this.edit(String(input.id), (input.patch ?? {}) as Json));
    if (action === 'drop' && method === 'POST') {
      this.drop(String(input.id));
      return this.send(res, 200, { ok: true });
    }
    if (action === 'config' && method === 'POST') {
      if (typeof input.shared === 'boolean') this.shared = input.shared;
      if (typeof input.apiEnabled === 'boolean') this.apiEnabled = input.apiEnabled;
      if (input.access === 'owner' || input.access === 'writer' || input.access === 'reader') this.access = input.access;
      if (typeof input.pageSize === 'number') this.pageSize = input.pageSize;
      if (input.reset === true) this.reset();
      return this.send(res, 200, { ok: true });
    }
    return this.send(res, 404, { error: 'unknown' });
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const value = (flag: string) => args[args.indexOf(flag) + 1];
  const fake = new FakeGoogle({ calendarId: value('--calendar') ?? 'pablo@example.com' });
  await fake.start(Number(value('--port') ?? 4010));
  const file = value('--write-env');
  if (file) {
    const lines = Object.entries(fake.env()).map(([k, v]) => `export ${k}='${v}'`);
    writeFileSync(file, `${lines.join('\n')}\n`);
  }
  console.log(`fake google on ${fake.url}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void main();
