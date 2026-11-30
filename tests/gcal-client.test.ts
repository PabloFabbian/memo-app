import { generateKeyPairSync } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createClient, errorCode, GcalError, resetTokens } from '@/lib/gcal/client';
import { hasGoogleEnv, readConfig } from '@/lib/gcal/config';
import { FakeGoogle } from './helpers/fakeGoogle';

const fake = new FakeGoogle();
const instantSleep = async () => {};
const client = () => createClient(fake.config(), { sleep: instantSleep });

const timed = (id: string, start: string, end: string, extra: Record<string, unknown> = {}) => fake.add({ id, summary: id, start: { dateTime: start }, end: { dateTime: end }, ...extra });

beforeAll(async () => {
  await fake.start();
});

afterAll(async () => {
  await fake.stop();
});

beforeEach(() => {
  fake.reset();
  resetTokens();
});

describe('authentication', () => {
  it('signs a JWT that Google accepts and reuses the token', async () => {
    const c = client();
    await c.probe();
    await c.probe();
    expect(fake.tokenRequests).toBe(1);
    expect(fake.calls('GET')).toHaveLength(2);
  });

  it('refreshes the token once when Google answers 401', async () => {
    const c = client();
    await c.probe();
    (fake as unknown as { tokens: Map<string, number> }).tokens.clear();
    const result = await c.probe();
    expect(result.summary).toBe('Pablo');
    expect(fake.tokenRequests).toBe(2);
  });

  it('reports a rejected key as an auth problem', async () => {
    const other = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
    const bad = createClient({ ...fake.config(), privateKey: other.privateKey }, { sleep: instantSleep });
    const error = await bad.probe().catch((e) => e);
    expect(error).toBeInstanceOf(GcalError);
    expect(errorCode(error)).toBe('auth');
  });

  it('rejects a wrong service account email', async () => {
    const bad = createClient({ ...fake.config(), email: 'otra@proyecto.iam.gserviceaccount.com' }, { sleep: instantSleep });
    expect(errorCode(await bad.probe().catch((e) => e))).toBe('auth');
  });
});

describe('error classification', () => {
  it('tells apart a disabled API, an unshared calendar and a read-only share', async () => {
    fake.apiEnabled = false;
    expect(errorCode(await client().probe().catch((e) => e))).toBe('api_disabled');
    fake.apiEnabled = true;
    fake.shared = false;
    expect(errorCode(await client().probe().catch((e) => e))).toBe('not_found');
    fake.shared = true;
    fake.access = 'reader';
    expect((await client().probe()).accessRole).toBe('reader');
    const error = await client()
      .insert({ summary: 'x', start: { date: '2026-12-03' }, end: { date: '2026-12-04' } })
      .catch((e) => e);
    expect(errorCode(error)).toBe('read_only');
  });

  it('maps rate limits, outages and dead connections', async () => {
    fake.failures.push({ status: 429, times: 9, match: /GET/, reason: 'rateLimitExceeded' });
    expect(errorCode(await client().probe().catch((e) => e))).toBe('rate_limit');
    fake.failures = [{ status: 500, times: 9, match: /GET/ }];
    expect(errorCode(await client().probe().catch((e) => e))).toBe('google_down');
    const dead = createClient({ ...fake.config(), tokenUrl: 'http://127.0.0.1:1/token' }, { sleep: instantSleep, retries: 0 });
    expect(errorCode(await dead.probe().catch((e) => e))).toBe('network');
    expect(errorCode(new Error('x'))).toBe('unknown');
  });

  it('retries transient failures before giving up', async () => {
    fake.failures.push({ status: 503, times: 2, match: /GET/ });
    const result = await client().probe();
    expect(result.items).toEqual([]);
    expect(fake.calls('GET')).toHaveLength(3);
  });

  it('does not retry an insert that may have reached Google', async () => {
    fake.failures.push({ status: 500, times: 1, match: /POST/ });
    const error = await client()
      .insert({ summary: 'x', start: { date: '2026-12-03' }, end: { date: '2026-12-04' } })
      .catch((e) => e);
    expect(errorCode(error)).toBe('google_down');
    expect(fake.calls('POST')).toHaveLength(1);
    expect(fake.live()).toHaveLength(0);
  });
});

describe('events', () => {
  it('lists a window page by page without cancelled events', async () => {
    fake.pageSize = 2;
    for (let i = 1; i <= 5; i += 1) timed(`e${i}`, `2026-12-0${i}T10:00:00-03:00`, `2026-12-0${i}T11:00:00-03:00`);
    timed('old', '2026-01-02T10:00:00-03:00', '2026-01-02T11:00:00-03:00');
    fake.drop('e3');
    const window = { timeMin: '2026-11-30T00:00:00.000Z', timeMax: '2026-12-31T00:00:00.000Z' };
    const first = await client().list(window);
    expect(first.items.map((e) => e.id)).toEqual(['e1', 'e2']);
    expect(first.nextPageToken).toBeTruthy();
    const second = await client().list({ ...window, pageToken: first.nextPageToken });
    expect(second.items.map((e) => e.id)).toEqual(['e4', 'e5']);
    expect(second.nextPageToken).toBeUndefined();
    expect(first.accessRole).toBe('owner');
  });

  it('creates, reads, patches and deletes an event', async () => {
    const c = client();
    const made = await c.insert({
      summary: 'Turno',
      start: { dateTime: '2026-12-03T10:00:00-03:00', timeZone: 'America/Argentina/Buenos_Aires' },
      end: { dateTime: '2026-12-03T11:00:00-03:00', timeZone: 'America/Argentina/Buenos_Aires' },
      extendedProperties: { private: { mn: '7' } },
    });
    expect(made.id).toBeTruthy();
    expect(fake.tagged(7)).toHaveLength(1);
    expect((await c.get(made.id))?.summary).toBe('Turno');

    const renamed = await c.patch(made.id, { summary: 'Turno cardiología', description: '' });
    expect(renamed?.summary).toBe('Turno cardiología');
    expect(renamed?.start?.dateTime).toBe('2026-12-03T10:00:00-03:00');

    expect(await c.remove(made.id)).toBe('removed');
    expect(await c.remove(made.id)).toBe('gone');
    expect(await c.get(made.id)).toBeNull();
    expect(await c.patch(made.id, { summary: 'otra vez' })).toBeNull();
    expect(await c.get('inexistente')).toBeNull();
  });

  it('switches between all-day and timed events when the unused fields are cleared', async () => {
    const c = client();
    const made = await c.insert({ summary: 'Todo el día', start: { date: '2026-12-03' }, end: { date: '2026-12-04' } });
    const timedNow = await c.patch(made.id, {
      start: { dateTime: '2026-12-03T10:00:00-03:00', timeZone: 'America/Argentina/Buenos_Aires', date: null },
      end: { dateTime: '2026-12-03T11:00:00-03:00', timeZone: 'America/Argentina/Buenos_Aires', date: null },
    });
    expect(timedNow?.start).toEqual({ dateTime: '2026-12-03T10:00:00-03:00', timeZone: 'America/Argentina/Buenos_Aires' });
    const allDay = await c.patch(made.id, { start: { date: '2026-12-05', dateTime: null, timeZone: null }, end: { date: '2026-12-06', dateTime: null, timeZone: null } });
    expect(allDay?.start).toEqual({ date: '2026-12-05' });
    const broken = await c.patch(made.id, { start: { dateTime: '2026-12-05T10:00:00-03:00' } }).catch((e) => e);
    expect(broken).toBeInstanceOf(GcalError);
  });
});

describe('configuration', () => {
  const key = fake.privateKey;
  const file = (extra: Record<string, unknown> = {}) => JSON.stringify({ type: 'service_account', client_email: 'a@b.iam.gserviceaccount.com', private_key: key, ...extra });

  it('reads the key file and the calendar id', () => {
    const result = readConfig({ GOOGLE_SERVICE_ACCOUNT_JSON: file(), GOOGLE_CALENDAR_ID: ' yo@gmail.com ' });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.config.calendarId).toBe('yo@gmail.com');
      expect(result.config.email).toBe('a@b.iam.gserviceaccount.com');
      expect(result.config.apiBase).toBe('https://www.googleapis.com/calendar/v3');
      expect(result.config.tokenUrl).toBe('https://oauth2.googleapis.com/token');
    }
  });

  it('accepts the key pasted with quotes, escaped or as base64', () => {
    const env = (value: string) => ({ GOOGLE_SERVICE_ACCOUNT_JSON: value, GOOGLE_CALENDAR_ID: 'c' });
    expect(readConfig(env(`'${file()}'`)).ok).toBe(true);
    expect(readConfig(env(JSON.stringify(file()))).ok).toBe(true);
    expect(readConfig(env(Buffer.from(file()).toString('base64'))).ok).toBe(true);
    expect(readConfig(env(file({ private_key: key.replace(/\n/g, '\\n') }))).ok).toBe(true);
  });

  it('recovers the key when the paste was mangled', () => {
    const env = (value: string) => ({ GOOGLE_SERVICE_ACCOUNT_JSON: value, GOOGLE_CALENDAR_ID: 'c' });
    const expanded = `{"type":"service_account","client_email":"a@b.iam.gserviceaccount.com","private_key":"${key}"}`;
    expect(readConfig(env(expanded))).toMatchObject({ ok: true });
    expect(readConfig(env(`${file()}\n}`))).toMatchObject({ ok: true });
    expect(readConfig(env(`GOOGLE_SERVICE_ACCOUNT_JSON=${file()}`))).toMatchObject({ ok: true });
    expect(readConfig(env(`{"client_email":"a@b.iam.gserviceaccount.com","private_key":"cortada`))).toMatchObject({ ok: false, issue: 'bad_key' });
  });

  it('names what is missing', () => {
    const env = (e: Record<string, string>) => e;
    expect(readConfig(env({}))).toMatchObject({ ok: false, issue: 'missing' });
    expect(readConfig(env({ GOOGLE_SERVICE_ACCOUNT_JSON: 'no es json', GOOGLE_CALENDAR_ID: 'c' }))).toMatchObject({ ok: false, issue: 'bad_key' });
    expect(readConfig(env({ GOOGLE_SERVICE_ACCOUNT_JSON: file({ private_key: 'basura' }), GOOGLE_CALENDAR_ID: 'c' }))).toMatchObject({ ok: false, issue: 'bad_key', email: 'a@b.iam.gserviceaccount.com' });
    expect(readConfig(env({ GOOGLE_SERVICE_ACCOUNT_JSON: file() }))).toMatchObject({ ok: false, issue: 'missing_calendar', email: 'a@b.iam.gserviceaccount.com' });
    expect(hasGoogleEnv(env({ GOOGLE_SERVICE_ACCOUNT_JSON: file() }))).toBe(false);
    expect(hasGoogleEnv(env({ GOOGLE_SERVICE_ACCOUNT_JSON: file(), GOOGLE_CALENDAR_ID: 'c' }))).toBe(true);
  });

  it('only honors a test endpoint in local mode', () => {
    const base = { GOOGLE_SERVICE_ACCOUNT_JSON: file(), GOOGLE_CALENDAR_ID: 'c', MN_GCAL_API: 'http://127.0.0.1:9/x', MN_GCAL_TOKEN: 'http://127.0.0.1:9/t' };
    const prod = readConfig(base);
    const local = readConfig({ ...base, MN_DB: 'pglite' });
    expect(prod.ok && prod.config.apiBase).toBe('https://www.googleapis.com/calendar/v3');
    expect(local.ok && local.config.apiBase).toBe('http://127.0.0.1:9/x');
  });
});
