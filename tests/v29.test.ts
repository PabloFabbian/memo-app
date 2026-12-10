import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cronAuthorized } from '@/lib/cron';
import { isDue, parseReminderAt, reminderPresets, reminderPreview, reminderWhen, REMINDER_PREVIEW_MAX, type ReminderDto } from '@/lib/reminders';
import { MIGRATIONS } from '@/lib/schema';
import { fromLocal, toLocal } from '@/lib/time';
import { encryptPayload, isPushEndpoint, isPushKey, readVapid, sendPush, vapidAuthorization, type PushMessage, type PushOutcome, type PushTarget, type VapidKeys } from '@/lib/webpush';

process.env.MN_DB = 'pglite';
process.env.MN_PGLITE_DIR = 'memory://';
process.env.SESSION_SECRET = 'test-secret-test-secret';

const none = new Set<number>();
const b64 = (s: string) => Buffer.from(s, 'base64url');

function vapidPair(): VapidKeys {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  const secret = ecdh.getPrivateKey();
  return { publicKey: ecdh.getPublicKey().toString('base64url'), privateKey: Buffer.concat([Buffer.alloc(32 - secret.length), secret]).toString('base64url'), subject: 'mailto:qa@example.com' };
}

function device() {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  const auth = randomBytes(16);
  return { ecdh, auth, p256dh: ecdh.getPublicKey().toString('base64url'), authKey: auth.toString('base64url') };
}

function decrypt(body: Buffer, ua: ReturnType<typeof device>): string {
  const salt = body.subarray(0, 16);
  const size = body.readUInt32BE(16);
  const idLength = body[20];
  const serverKey = body.subarray(21, 21 + idLength);
  const sealed = body.subarray(21 + idLength);
  expect(size).toBe(4096);
  const secret = ua.ecdh.computeSecret(serverKey);
  const ikm = Buffer.from(hkdfSync('sha256', secret, ua.auth, Buffer.concat([Buffer.from('WebPush: info\0'), ua.ecdh.getPublicKey(), serverKey]), 32));
  const key = Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: aes128gcm\0', 16));
  const nonce = Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: nonce\0', 12));
  const decipher = createDecipheriv('aes-128-gcm', key, nonce);
  decipher.setAuthTag(sealed.subarray(sealed.length - 16));
  const plain = Buffer.concat([decipher.update(sealed.subarray(0, sealed.length - 16)), decipher.final()]);
  expect(plain[plain.length - 1]).toBe(2);
  return plain.subarray(0, plain.length - 1).toString('utf8');
}

describe('schema', () => {
  it('creates the reminder and push tables in their own migration group', () => {
    const group = MIGRATIONS.find((g) => g.join('\n').includes('note_reminders'));
    expect(group).toBeDefined();
    const sql = (group ?? []).join('\n');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS note_reminders');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS push_subscriptions');
    expect(MIGRATIONS.indexOf(group as string[])).toBe(21);
  });
});

describe('reminder helpers', () => {
  const now = new Date(Date.UTC(2026, 11, 10, 18, 0));

  it('builds a one-line preview without formatting marks', () => {
    expect(reminderPreview('  *Llamar*\n al   dentista ')).toBe('Llamar al dentista');
    const long = reminderPreview('x'.repeat(400));
    expect(long).toHaveLength(REMINDER_PREVIEW_MAX);
    expect(long.endsWith('…')).toBe(true);
  });

  it('accepts only real future instants with a time zone', () => {
    const ahead = (ms: number) => new Date(now.getTime() + ms).toISOString();
    expect(parseReminderAt(ahead(3_600_000), now)?.getTime()).toBe(now.getTime() + 3_600_000);
    expect(parseReminderAt(ahead(-30_000), now)).not.toBeNull();
    expect(parseReminderAt(ahead(-120_000), now)).toBeNull();
    expect(parseReminderAt(ahead(6 * 365 * 86_400_000), now)).toBeNull();
    expect(parseReminderAt('2026-12-11T09:00', now)).toBeNull();
    expect(parseReminderAt('2026-12-11T09:00:00+03:00', now)).not.toBeNull();
    expect(parseReminderAt('mañana', now)).toBeNull();
    expect(parseReminderAt(12345, now)).toBeNull();
    expect(parseReminderAt(null, now)).toBeNull();
    expect(parseReminderAt('2026-13-45T25:61:00Z', now)).toBeNull();
  });

  it('describes when a reminder fires in local time', () => {
    const at = (d: number, hh: number, mm = 0) => fromLocal(2026, 12, d, hh, mm);
    const local = at(10, 15);
    expect(reminderWhen(at(10, 21, 30), local)).toBe('hoy 21:30');
    expect(reminderWhen(at(11, 9), local)).toBe('mañana 9:00');
    expect(reminderWhen(at(14, 9), local)).toBe('lun 14/12 9:00');
  });

  it('offers four future presets and rolls the morning ones to 9:00', () => {
    const presets = reminderPresets(now);
    expect(presets.map((p) => p.id)).toEqual(['15m', '1h', 'tomorrow', 'week']);
    expect(presets.every((p) => p.at.getTime() > now.getTime())).toBe(true);
    expect(presets[0].at.getTime() - now.getTime()).toBe(15 * 60_000);
    expect(presets[1].at.getTime() - now.getTime()).toBe(3_600_000);
    for (const id of ['tomorrow', 'week']) {
      const p = toLocal((presets.find((x) => x.id === id) as { at: Date }).at);
      expect([p.hh, p.mm]).toEqual([9, 0]);
    }
    expect(toLocal(presets[2].at).d).toBe(toLocal(now).d + 1);
    expect(presets[3].at.getTime() - presets[2].at.getTime()).toBe(6 * 86_400_000);
  });

  it('tells due reminders from upcoming ones', () => {
    const r = (at: Date): ReminderDto => ({ noteId: 1, at: at.toISOString(), preview: 'x' });
    expect(isDue(r(new Date(now.getTime() - 1)), now.getTime())).toBe(true);
    expect(isDue(r(now), now.getTime())).toBe(true);
    expect(isDue(r(new Date(now.getTime() + 1)), now.getTime())).toBe(false);
  });
});

describe('web push', () => {
  it('encrypts like the example in RFC 8291', () => {
    const out = encryptPayload(
      Buffer.from('When I grow up, I want to be a watermelon'),
      b64('BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4'),
      b64('BTBZMqHH6r4Tts7J_aSIgg'),
      { privateKey: b64('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'), salt: b64('DGv6ra1nlYgDCS1FRnbzlw') },
    );
    expect(out.toString('base64url')).toBe(
      'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
    );
  });

  it('round-trips a payload for a random device and never repeats the salt', () => {
    const ua = device();
    const text = JSON.stringify({ title: 'Recordatorio', body: 'Llamar al dentista ñandú' });
    const a = encryptPayload(Buffer.from(text), b64(ua.p256dh), ua.auth);
    const b = encryptPayload(Buffer.from(text), b64(ua.p256dh), ua.auth);
    expect(decrypt(a, ua)).toBe(text);
    expect(decrypt(b, ua)).toBe(text);
    expect(a.subarray(0, 16).equals(b.subarray(0, 16))).toBe(false);
  });

  it('signs a VAPID token that verifies with the public key', () => {
    const keys = vapidPair();
    const header = vapidAuthorization('https://fcm.googleapis.com/fcm/send/abc', keys, 1_800_000_000_000);
    const m = header.match(/^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/);
    expect(m).not.toBeNull();
    const [, head, claims, signature, k] = m as RegExpMatchArray;
    expect(k).toBe(keys.publicKey);
    expect(JSON.parse(Buffer.from(head, 'base64url').toString())).toEqual({ typ: 'JWT', alg: 'ES256' });
    expect(JSON.parse(Buffer.from(claims, 'base64url').toString())).toEqual({ aud: 'https://fcm.googleapis.com', exp: 1_800_000_000 + 12 * 3600, sub: 'mailto:qa@example.com' });
    const point = b64(keys.publicKey);
    const key = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33).toString('base64url') }, format: 'jwk' });
    expect(verify('sha256', Buffer.from(`${head}.${claims}`), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url'))).toBe(true);
  });

  it('reads the keys from the environment and rejects broken ones', () => {
    const keys = vapidPair();
    expect(readVapid({})).toBeNull();
    expect(readVapid({ VAPID_PUBLIC_KEY: keys.publicKey })).toBeNull();
    expect(readVapid({ VAPID_PUBLIC_KEY: 'abc', VAPID_PRIVATE_KEY: keys.privateKey })).toBeNull();
    expect(readVapid({ VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: 'abc' })).toBeNull();
    expect(readVapid({ VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey, VAPID_SUBJECT: ' mailto:yo@example.com ' })?.subject).toBe('mailto:yo@example.com');
    expect(readVapid({ VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey, VERCEL_PROJECT_PRODUCTION_URL: 'notas.example.app' })?.subject).toBe('https://notas.example.app');
    expect(readVapid({ VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey })?.subject).toMatch(/^mailto:/);
  });

  it('validates subscription endpoints and keys', () => {
    const ua = device();
    expect(isPushEndpoint('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
    expect(isPushEndpoint('http://fcm.googleapis.com/fcm/send/abc')).toBe(false);
    expect(isPushEndpoint('javascript:alert(1)')).toBe(false);
    expect(isPushEndpoint('not a url')).toBe(false);
    expect(isPushEndpoint(`https://example.com/${'a'.repeat(2100)}`)).toBe(false);
    expect(isPushEndpoint(5)).toBe(false);
    expect(isPushKey(ua.p256dh, 65)).toBe(true);
    expect(isPushKey(ua.authKey, 16)).toBe(true);
    expect(isPushKey(ua.authKey, 65)).toBe(false);
    expect(isPushKey('no válida!', 16)).toBe(false);
    expect(isPushKey(undefined, 16)).toBe(false);
  });

  describe('sending', () => {
    const keys = vapidPair();
    const message: PushMessage = { title: 'Recordatorio', body: 'Comprar pan', tag: 'reminder-7', url: '/' };

    function target(ua: ReturnType<typeof device>, endpoint = 'https://push.example.com/send/abc'): PushTarget {
      return { endpoint, p256dh: ua.p256dh, auth: ua.authKey };
    }

    it('posts the encrypted message with the headers push services expect', async () => {
      const ua = device();
      const calls: { url: string; init: RequestInit }[] = [];
      const send = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
        calls.push({ url: String(url), init: init as RequestInit });
        return new Response(null, { status: 201 });
      });
      expect(await sendPush(target(ua), message, keys, send as unknown as typeof fetch)).toBe('ok');
      expect(calls).toHaveLength(1);
      const { url, init } = calls[0];
      const headers = init.headers as Record<string, string>;
      expect(url).toBe('https://push.example.com/send/abc');
      expect(init.method).toBe('POST');
      expect(headers['Content-Encoding']).toBe('aes128gcm');
      expect(headers['Content-Type']).toBe('application/octet-stream');
      expect(headers.TTL).toBe(String(12 * 3600));
      expect(headers.Urgency).toBe('high');
      expect(headers.Authorization).toMatch(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=/);
      expect(JSON.parse(decrypt(Buffer.from(init.body as Uint8Array), ua))).toEqual(message);
    });

    it('classifies the response from the push service', async () => {
      const ua = device();
      const answer = (status: number) => (async () => new Response(null, { status })) as unknown as typeof fetch;
      const outcomes: [number, PushOutcome][] = [
        [200, 'ok'],
        [201, 'ok'],
        [404, 'gone'],
        [410, 'gone'],
        [400, 'error'],
        [403, 'error'],
        [413, 'error'],
        [429, 'error'],
        [500, 'error'],
        [503, 'error'],
      ];
      for (const [status, outcome] of outcomes) expect(await sendPush(target(ua), message, keys, answer(status))).toBe(outcome);
      const down = (async () => {
        throw new Error('offline');
      }) as unknown as typeof fetch;
      expect(await sendPush(target(ua), message, keys, down)).toBe('error');
      expect(await sendPush({ ...target(ua), p256dh: 'AAAA' }, message, keys, answer(201))).toBe('error');
    });
  });
});

describe('cron authorization', () => {
  const env = { CRON_SECRET: 'una-clave-larga-de-prueba' };
  const req = (path: string, authorization?: string) => new Request(`https://notas.example.app${path}`, { headers: authorization ? { authorization } : {} });

  it('accepts the bearer header and the key parameter', () => {
    expect(cronAuthorized(req('/api/reminders/run', 'Bearer una-clave-larga-de-prueba'), env)).toBe(true);
    expect(cronAuthorized(req('/api/reminders/run?key=una-clave-larga-de-prueba'), env)).toBe(true);
  });

  it('rejects anything else, including a missing secret on the server', () => {
    expect(cronAuthorized(req('/api/reminders/run'), env)).toBe(false);
    expect(cronAuthorized(req('/api/reminders/run', 'Bearer otra'), env)).toBe(false);
    expect(cronAuthorized(req('/api/reminders/run', 'Basic una-clave-larga-de-prueba'), env)).toBe(false);
    expect(cronAuthorized(req('/api/reminders/run?key='), env)).toBe(false);
    expect(cronAuthorized(req('/api/reminders/run?key=una-clave-larga-de-prueba'), {})).toBe(false);
    expect(cronAuthorized(req('/api/reminders/run', 'Bearer '), { CRON_SECRET: '' })).toBe(false);
  });
});

describe('reminders (pglite)', () => {
  let repo: typeof import('@/lib/repo');
  let reminders: typeof import('@/lib/remindersRepo');
  let db: typeof import('@/lib/db');
  const keys = vapidPair();
  const saved = { pub: process.env.VAPID_PUBLIC_KEY, priv: process.env.VAPID_PRIVATE_KEY };
  let seq = 0;

  const note = async (body: string, folderId?: number, unlocked: ReadonlySet<number> = none) => {
    seq += 1;
    const r = await repo.createNote({ clientId: `qa29-${seq}`, body, source: 'web', folderId, unlocked });
    if (!r.note) throw new Error('note not created');
    return r.note;
  };
  const inMinutes = (base: Date, m: number) => new Date(base.getTime() + m * 60_000);
  const iso = (d: Date) => d.toISOString();
  const outbox: { target: PushTarget; message: PushMessage }[] = [];
  const answer = (outcome: (t: PushTarget) => PushOutcome) => async (t: PushTarget, m: PushMessage): Promise<PushOutcome> => {
    outbox.push({ target: t, message: m });
    return outcome(t);
  };
  const configure = () => {
    process.env.VAPID_PUBLIC_KEY = keys.publicKey;
    process.env.VAPID_PRIVATE_KEY = keys.privateKey;
  };
  const sentAt = async (id: number) => {
    const rows = await db.query('SELECT sent_at FROM note_reminders WHERE note_id = $1', [id]);
    return rows.length === 0 ? 'missing' : rows[0].sent_at;
  };

  beforeAll(async () => {
    repo = await import('@/lib/repo');
    reminders = await import('@/lib/remindersRepo');
    db = await import('@/lib/db');
  });

  afterEach(() => {
    outbox.length = 0;
    if (saved.pub === undefined) delete process.env.VAPID_PUBLIC_KEY;
    else process.env.VAPID_PUBLIC_KEY = saved.pub;
    if (saved.priv === undefined) delete process.env.VAPID_PRIVATE_KEY;
    else process.env.VAPID_PRIVATE_KEY = saved.priv;
  });

  it('sets, lists, moves and clears a reminder', async () => {
    const n = await note('Llamar al dentista QA');
    const now = new Date();
    const first = await reminders.saveReminder(n.id, iso(inMinutes(now, 60)), none, now);
    const mine = first.find((r) => r.noteId === n.id);
    expect(mine).toEqual({ noteId: n.id, at: iso(inMinutes(now, 60)), preview: 'Llamar al dentista QA' });
    const moved = await reminders.saveReminder(n.id, iso(inMinutes(now, 120)), none, now);
    expect(moved.filter((r) => r.noteId === n.id)).toHaveLength(1);
    expect(moved.find((r) => r.noteId === n.id)?.at).toBe(iso(inMinutes(now, 120)));
    const cleared = await reminders.clearReminder(n.id, none);
    expect(cleared.some((r) => r.noteId === n.id)).toBe(false);
    expect((await reminders.clearReminder(n.id, none)).some((r) => r.noteId === n.id)).toBe(false);
  });

  it('lists reminders soonest first', async () => {
    const a = await note('Segundo QA');
    const b = await note('Primero QA');
    const now = new Date();
    await reminders.saveReminder(a.id, iso(inMinutes(now, 300)), none, now);
    const list = await reminders.saveReminder(b.id, iso(inMinutes(now, 200)), none, now);
    const ids = list.map((r) => r.noteId);
    expect(ids.indexOf(b.id)).toBeLessThan(ids.indexOf(a.id));
  });

  it('rejects past, malformed and unknown targets', async () => {
    const n = await note('Nota para validar QA');
    const now = new Date();
    await expect(reminders.saveReminder(n.id, iso(inMinutes(now, -10)), none, now)).rejects.toMatchObject({ code: 'invalid' });
    await expect(reminders.saveReminder(n.id, 'mañana a las nueve', none, now)).rejects.toMatchObject({ code: 'invalid' });
    await expect(reminders.saveReminder(n.id, undefined, none, now)).rejects.toMatchObject({ code: 'invalid' });
    await expect(reminders.saveReminder(987654, iso(inMinutes(now, 5)), none, now)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('keeps reminders of protected notes behind the folder lock', async () => {
    const folder = (await repo.createFolder({ name: 'Privada recordatorios QA', parentId: null, color: null, password: 'clave1234', unlocked: none })).id;
    const open = new Set([folder]);
    const n = await note('Contenido reservado QA', folder, open);
    const now = new Date();
    await expect(reminders.saveReminder(n.id, iso(inMinutes(now, 30)), none, now)).rejects.toMatchObject({ code: 'locked' });
    const list = await reminders.saveReminder(n.id, iso(inMinutes(now, 30)), open, now);
    expect(list.find((r) => r.noteId === n.id)?.preview).toBe('Contenido reservado QA');
    expect((await reminders.listReminders(none)).find((r) => r.noteId === n.id)).toEqual({ noteId: n.id, at: iso(inMinutes(now, 30)), preview: null });
    expect(await reminders.clearReminder(n.id, none)).not.toContainEqual(expect.objectContaining({ noteId: n.id }));
  });

  it('drops the reminder of a note that goes to the trash and brings it back on restore', async () => {
    const n = await note('Nota efímera de recordatorio QA');
    const now = new Date();
    await reminders.saveReminder(n.id, iso(inMinutes(now, 45)), none, now);
    await repo.deleteNote(n.id, none);
    expect((await reminders.listReminders(none)).some((r) => r.noteId === n.id)).toBe(false);
    await repo.restoreNote(n.id, none);
    expect((await reminders.listReminders(none)).some((r) => r.noteId === n.id)).toBe(true);
    await repo.deleteNote(n.id, none);
    await db.query('DELETE FROM notes_trash WHERE id = $1', [n.id]);
    await repo.purgeTrash(true);
    expect(await sentAt(n.id)).toBe('missing');
  });

  it('forgets the reminder when a task is completed', async () => {
    const n = await note('Pagar la luz QA');
    const task = await repo.updateNote(n.id, { isTask: true, unlocked: none });
    expect(task.isTask).toBe(true);
    const now = new Date();
    await reminders.saveReminder(task.id, iso(inMinutes(now, 90)), none, now);
    await repo.updateNote(task.id, { body: 'Pagar la luz y el gas QA', unlocked: none });
    expect(await sentAt(task.id)).not.toBe('missing');
    await repo.updateNote(task.id, { done: true, unlocked: none });
    expect(await sentAt(task.id)).toBe('missing');
  });

  it('caps the number of reminders', async () => {
    const n = await note('Nota de más QA');
    const now = new Date();
    const before = (await reminders.listReminders(none)).length;
    await db.query(
      `INSERT INTO note_reminders (note_id, remind_at) SELECT 900000 + g, now() + interval '1 day' FROM generate_series(1, $1::int) g`,
      [200 - before],
    );
    await expect(reminders.saveReminder(n.id, iso(inMinutes(now, 10)), none, now)).rejects.toMatchObject({ code: 'too_large' });
    await db.query('DELETE FROM note_reminders WHERE note_id >= 900000');
    await expect(reminders.saveReminder(n.id, iso(inMinutes(now, 10)), none, now)).resolves.toBeDefined();
    await reminders.clearReminder(n.id, none);
  });

  describe('push subscriptions', () => {
    it('stores a valid subscription once and rejects bad ones', async () => {
      const ua = device();
      const sub = { endpoint: 'https://push.example.com/qa29/one', expirationTime: null, keys: { p256dh: ua.p256dh, auth: ua.authKey } };
      await reminders.savePushSubscription(sub);
      await reminders.savePushSubscription(sub);
      expect((await db.query('SELECT endpoint FROM push_subscriptions WHERE endpoint = $1', [sub.endpoint])).length).toBe(1);
      const bad = [
        { ...sub, endpoint: 'http://push.example.com/qa29/plain' },
        { ...sub, endpoint: 7 },
        { ...sub, keys: { p256dh: ua.p256dh } },
        { ...sub, keys: { p256dh: ua.authKey, auth: ua.authKey } },
        { ...sub, keys: 'x' },
        { endpoint: sub.endpoint },
      ];
      for (const item of bad) await expect(reminders.savePushSubscription(item as Record<string, unknown>)).rejects.toMatchObject({ code: 'invalid' });
      await reminders.dropPushSubscription(sub.endpoint);
      expect((await db.query('SELECT endpoint FROM push_subscriptions WHERE endpoint = $1', [sub.endpoint])).length).toBe(0);
      await expect(reminders.dropPushSubscription('')).rejects.toMatchObject({ code: 'invalid' });
      await expect(reminders.dropPushSubscription(undefined)).rejects.toMatchObject({ code: 'invalid' });
    });

    it('limits the number of devices', async () => {
      const ua = device();
      await db.query(`DELETE FROM push_subscriptions`);
      for (let i = 0; i < 20; i += 1) await reminders.savePushSubscription({ endpoint: `https://push.example.com/qa29/device-${i}`, keys: { p256dh: ua.p256dh, auth: ua.authKey } });
      await expect(reminders.savePushSubscription({ endpoint: 'https://push.example.com/qa29/device-extra', keys: { p256dh: ua.p256dh, auth: ua.authKey } })).rejects.toMatchObject({ code: 'too_large' });
      await reminders.savePushSubscription({ endpoint: 'https://push.example.com/qa29/device-3', keys: { p256dh: ua.p256dh, auth: ua.authKey } });
      await db.query(`DELETE FROM push_subscriptions`);
    });

    it('reports whether the server can send', () => {
      delete process.env.VAPID_PUBLIC_KEY;
      delete process.env.VAPID_PRIVATE_KEY;
      expect(reminders.pushStatus()).toEqual({ configured: false, publicKey: null });
      configure();
      expect(reminders.pushStatus()).toEqual({ configured: true, publicKey: keys.publicKey });
    });
  });

  describe('delivery', () => {
    beforeEach(async () => {
      await db.query('DELETE FROM note_reminders');
      await db.query('DELETE FROM push_subscriptions');
    });

    const deviceRow = async (name: string) => {
      const ua = device();
      await reminders.savePushSubscription({ endpoint: `https://push.example.com/qa29/${name}`, keys: { p256dh: ua.p256dh, auth: ua.authKey } });
      return `https://push.example.com/qa29/${name}`;
    };
    const due = async (n: { id: number }, minutesAgo: number, base: Date) => {
      await db.query(
        `INSERT INTO note_reminders (note_id, remind_at) VALUES ($1, $2) ON CONFLICT (note_id) DO UPDATE SET remind_at = EXCLUDED.remind_at, sent_at = NULL`,
        [n.id, inMinutes(base, -minutesAgo)],
      );
    };

    it('does nothing and keeps the reminders while the server has no keys', async () => {
      delete process.env.VAPID_PUBLIC_KEY;
      delete process.env.VAPID_PRIVATE_KEY;
      await db.query(`DELETE FROM push_subscriptions`);
      const n = await note('Sin claves QA');
      const base = new Date();
      await due(n, 2, base);
      expect(await reminders.runDue(base, answer(() => 'ok'))).toEqual({ configured: false, due: 0, delivered: 0, retry: 0, dropped: 0 });
      expect(await sentAt(n.id)).toBeNull();
      expect(outbox).toHaveLength(0);
      await reminders.clearReminder(n.id, none);
    });

    it('sends each due reminder once to every device', async () => {
      configure();
      await db.query(`DELETE FROM push_subscriptions`);
      const phone = await deviceRow('phone');
      const laptop = await deviceRow('laptop');
      const n = await note('Comprar yerba QA');
      const later = await note('Todavía no QA');
      const base = new Date();
      await due(n, 3, base);
      await reminders.saveReminder(later.id, iso(inMinutes(base, 90)), none, base);
      const report = await reminders.runDue(base, answer(() => 'ok'));
      expect(report).toEqual({ configured: true, due: 1, delivered: 1, retry: 0, dropped: 0 });
      expect(outbox.map((o) => o.target.endpoint).sort()).toEqual([laptop, phone].sort());
      expect(outbox[0].message).toEqual({ title: 'Recordatorio', body: 'Comprar yerba QA', tag: `reminder-${n.id}`, url: '/' });
      expect(await sentAt(n.id)).not.toBeNull();
      expect(await sentAt(later.id)).toBeNull();
      outbox.length = 0;
      expect(await reminders.runDue(base, answer(() => 'ok'))).toMatchObject({ due: 0, delivered: 0 });
      expect(outbox).toHaveLength(0);
      expect((await reminders.listReminders(none)).some((r) => r.noteId === n.id)).toBe(true);
      await reminders.clearReminder(n.id, none);
      await reminders.clearReminder(later.id, none);
    });

    it('lets two runs race without sending twice', async () => {
      configure();
      await db.query(`DELETE FROM push_subscriptions`);
      await deviceRow('solo');
      const n = await note('Carrera QA');
      const base = new Date();
      await due(n, 1, base);
      const [a, b] = await Promise.all([reminders.runDue(base, answer(() => 'ok')), reminders.runDue(base, answer(() => 'ok'))]);
      expect(a.delivered + b.delivered).toBe(1);
      expect(outbox).toHaveLength(1);
      await reminders.clearReminder(n.id, none);
    });

    it('retries after a transient failure and gives up after half an hour', async () => {
      configure();
      await db.query(`DELETE FROM push_subscriptions`);
      await deviceRow('flaky');
      const n = await note('Reintento QA');
      const stale = await note('Muy vieja QA');
      const base = new Date();
      await due(n, 4, base);
      await due(stale, 45, base);
      const first = await reminders.runDue(base, answer(() => 'error'));
      expect(first).toMatchObject({ due: 1, delivered: 0, retry: 1 });
      expect(await sentAt(n.id)).toBeNull();
      expect(await sentAt(stale.id)).toBeNull();
      const second = await reminders.runDue(inMinutes(base, 1), answer(() => 'ok'));
      expect(second).toMatchObject({ due: 1, delivered: 1, retry: 0 });
      expect(outbox.map((o) => o.message.tag)).toEqual([`reminder-${n.id}`, `reminder-${n.id}`]);
      expect(await sentAt(stale.id)).toBeNull();
      await reminders.clearReminder(n.id, none);
      await reminders.clearReminder(stale.id, none);
    });

    it('forgets devices the push service no longer knows', async () => {
      configure();
      await db.query(`DELETE FROM push_subscriptions`);
      const dead = await deviceRow('dead');
      const alive = await deviceRow('alive');
      const n = await note('Dispositivo viejo QA');
      const base = new Date();
      await due(n, 1, base);
      const report = await reminders.runDue(base, answer((t) => (t.endpoint === dead ? 'gone' : 'ok')));
      expect(report).toMatchObject({ delivered: 1, dropped: 1 });
      expect((await db.query('SELECT endpoint FROM push_subscriptions')).map((r) => r.endpoint)).toEqual([alive]);
      await reminders.clearReminder(n.id, none);
      await db.query(`DELETE FROM push_subscriptions`);
    });

    it('marks the reminder as handled when no device is registered', async () => {
      configure();
      await db.query(`DELETE FROM push_subscriptions`);
      const n = await note('Sin dispositivos QA');
      const base = new Date();
      await due(n, 1, base);
      expect(await reminders.runDue(base, answer(() => 'ok'))).toMatchObject({ due: 1, delivered: 0, retry: 0 });
      expect(outbox).toHaveLength(0);
      expect(await sentAt(n.id)).not.toBeNull();
      await reminders.clearReminder(n.id, none);
    });

    it('does not reveal protected notes and skips completed tasks and trashed notes', async () => {
      configure();
      await db.query(`DELETE FROM push_subscriptions`);
      await deviceRow('guard');
      const folder = (await repo.createFolder({ name: 'Privada aviso QA', parentId: null, color: null, password: 'clave1234', unlocked: none })).id;
      const secret = await note('Dato muy privado QA', folder, new Set([folder]));
      const finished = await note('Tarea terminada QA');
      const trashed = await note('Nota borrada QA');
      const base = new Date();
      await repo.updateNote(finished.id, { isTask: true, unlocked: none });
      await due(secret, 2, base);
      await due(finished, 2, base);
      await due(trashed, 2, base);
      await db.query('UPDATE notes SET done = true WHERE id = $1', [finished.id]);
      await repo.deleteNote(trashed.id, none);
      const report = await reminders.runDue(base, answer(() => 'ok'));
      expect(report).toMatchObject({ due: 1, delivered: 1 });
      expect(outbox).toHaveLength(1);
      expect(outbox[0].message.body).toBe('Tenés una nota protegida para revisar.');
      expect(JSON.stringify(outbox)).not.toContain('Dato muy privado');
      expect(await sentAt(finished.id)).toBe('missing');
      expect(await sentAt(trashed.id)).toBeNull();
      await reminders.clearReminder(secret.id, none);
      await reminders.clearReminder(trashed.id, none);
      await db.query(`DELETE FROM push_subscriptions`);
    });
  });
});

describe('service worker', () => {
  const source = readFileSync('public/sw.js', 'utf8');

  function boot(windows: { url: string; focus: () => Promise<unknown>; postMessage: (m: unknown) => void }[] = []) {
    const handlers = new Map<string, (event: unknown) => void>();
    const shown: { title: string; options: Record<string, unknown> }[] = [];
    const opened: string[] = [];
    const self = {
      addEventListener: (type: string, fn: (event: unknown) => void) => handlers.set(type, fn),
      location: { origin: 'https://notas.example.app' },
      registration: {
        showNotification: async (title: string, options: Record<string, unknown>) => {
          shown.push({ title, options });
        },
      },
      clients: {
        matchAll: async () => windows,
        openWindow: async (url: string) => {
          opened.push(url);
          return null;
        },
        claim: async () => undefined,
      },
      skipWaiting: () => undefined,
    };
    runInNewContext(source, { self, URL, Response, caches: {}, indexedDB: {}, fetch: async () => new Response() });
    return { handlers, shown, opened };
  }

  const pushEvent = (payload: unknown, raw = false) => {
    const work: Promise<unknown>[] = [];
    return {
      data: payload === undefined ? null : { json: () => (raw ? JSON.parse(payload as string) : payload) },
      waitUntil: (p: Promise<unknown>) => work.push(p),
      done: () => Promise.all(work),
    };
  };

  it('shows the pushed reminder as a persistent notification and wakes open windows', async () => {
    const messages: unknown[] = [];
    const sw = boot([{ url: 'https://notas.example.app/', focus: async () => undefined, postMessage: (m) => messages.push(m) }]);
    const event = pushEvent({ title: 'Recordatorio', body: 'Comprar pan', tag: 'reminder-7', url: '/' });
    (sw.handlers.get('push') as (e: unknown) => void)(event);
    await event.done();
    expect(sw.shown).toEqual([
      { title: 'Recordatorio', options: { body: 'Comprar pan', tag: 'reminder-7', icon: '/icons/icon-192.png', requireInteraction: true, data: { url: '/' } } },
    ]);
    expect(messages).toEqual([{ type: 'reminders' }]);
  });

  it('still shows something when the payload is empty or broken', async () => {
    const sw = boot();
    for (const event of [pushEvent(undefined), pushEvent('{no json', true)]) {
      (sw.handlers.get('push') as (e: unknown) => void)(event);
      await event.done();
    }
    expect(sw.shown.map((s) => s.title)).toEqual(['Recordatorio', 'Recordatorio']);
    expect(sw.shown.map((s) => s.options.tag)).toEqual(['reminder', 'reminder']);
  });

  it('focuses the open window on click and opens one when there is none', async () => {
    const calls: string[] = [];
    const messages: unknown[] = [];
    const click = (url?: string) => {
      const work: Promise<unknown>[] = [];
      return { notification: { close: () => calls.push('close'), data: url ? { url } : null }, waitUntil: (p: Promise<unknown>) => work.push(p), done: () => Promise.all(work) };
    };
    const withWindow = boot([{ url: 'https://notas.example.app/?v=1', focus: async () => calls.push('focus'), postMessage: (m) => messages.push(m) }]);
    const first = click('/');
    (withWindow.handlers.get('notificationclick') as (e: unknown) => void)(first);
    await first.done();
    expect(calls).toEqual(['close', 'focus']);
    expect(messages).toEqual([{ type: 'reminders' }]);
    expect(withWindow.opened).toEqual([]);

    const empty = boot();
    const second = click();
    (empty.handlers.get('notificationclick') as (e: unknown) => void)(second);
    await second.done();
    expect(empty.opened).toEqual(['https://notas.example.app/']);
  });
});
