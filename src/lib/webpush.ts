import { createCipheriv, createECDH, createPrivateKey, hkdfSync, randomBytes, sign } from 'node:crypto';

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushMessage {
  title: string;
  body: string;
  tag: string;
  url: string;
}

export type PushOutcome = 'ok' | 'gone' | 'error';

export interface FixedKeys {
  privateKey: Buffer;
  salt: Buffer;
}

const RECORD_SIZE = 4096;
const TTL_SECONDS = 12 * 60 * 60;
const JWT_SECONDS = 12 * 60 * 60;
const SEND_TIMEOUT_MS = 8000;
const ENDPOINT_MAX = 2048;

const encode = (data: Uint8Array): string => Buffer.from(data).toString('base64url');
const decode = (value: string): Buffer => Buffer.from(value, 'base64url');
const derive = (ikm: Uint8Array, salt: Uint8Array, info: Uint8Array | string, length: number): Buffer => Buffer.from(hkdfSync('sha256', ikm, salt, info, length));

export function readVapid(env: Readonly<Record<string, string | undefined>> = process.env): VapidKeys | null {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return null;
  if (decode(publicKey).length !== 65 || decode(privateKey).length !== 32) return null;
  const production = env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  const subject = env.VAPID_SUBJECT?.trim() || (production ? `https://${production}` : 'mailto:admin@example.com');
  return { publicKey, privateKey, subject };
}

export function isPushEndpoint(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > ENDPOINT_MAX) return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

export function isPushKey(value: unknown, bytes: number): value is string {
  return typeof value === 'string' && value.length <= 128 && /^[A-Za-z0-9_-]+$/.test(value) && decode(value).length === bytes;
}

export function encryptPayload(plain: Buffer, userKey: Buffer, authSecret: Buffer, fixed?: FixedKeys): Buffer {
  const server = createECDH('prime256v1');
  if (fixed) server.setPrivateKey(fixed.privateKey);
  else server.generateKeys();
  const serverKey = server.getPublicKey();
  const secret = server.computeSecret(userKey);
  const ikm = derive(secret, authSecret, Buffer.concat([Buffer.from('WebPush: info\0'), userKey, serverKey]), 32);
  const salt = fixed?.salt ?? randomBytes(16);
  const cipher = createCipheriv('aes-128-gcm', derive(ikm, salt, 'Content-Encoding: aes128gcm\0', 16), derive(ikm, salt, 'Content-Encoding: nonce\0', 12));
  const sealed = Buffer.concat([cipher.update(Buffer.concat([plain, Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const head = Buffer.alloc(21);
  salt.copy(head, 0);
  head.writeUInt32BE(RECORD_SIZE, 16);
  head.writeUInt8(serverKey.length, 20);
  return Buffer.concat([head, serverKey, sealed]);
}

export function vapidAuthorization(endpoint: string, keys: VapidKeys, now: number = Date.now()): string {
  const header = encode(Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = encode(Buffer.from(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + JWT_SECONDS, sub: keys.subject })));
  const point = decode(keys.publicKey);
  const key = createPrivateKey({ key: { kty: 'EC', crv: 'P-256', d: keys.privateKey, x: encode(point.subarray(1, 33)), y: encode(point.subarray(33, 65)) }, format: 'jwk' });
  const signature = sign('sha256', Buffer.from(`${header}.${claims}`), { key, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${header}.${claims}.${encode(signature)}, k=${keys.publicKey}`;
}

export async function sendPush(target: PushTarget, message: PushMessage, keys: VapidKeys, send: typeof fetch = fetch): Promise<PushOutcome> {
  try {
    const body = encryptPayload(Buffer.from(JSON.stringify(message)), decode(target.p256dh), decode(target.auth));
    const res = await send(target.endpoint, {
      method: 'POST',
      headers: {
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(TTL_SECONDS),
        Urgency: 'high',
        Authorization: vapidAuthorization(target.endpoint, keys),
      },
      body: new Uint8Array(body),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    if (res.status === 404 || res.status === 410) return 'gone';
    return res.ok ? 'ok' : 'error';
  } catch {
    return 'error';
  }
}
