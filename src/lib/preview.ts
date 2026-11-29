import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { cleanImageUrl, parseHtmlMeta, type PageMeta } from './linkmeta';

const MAX_BYTES = 600_000;
const TIMEOUT_MS = 6000;
const MAX_REDIRECTS = 4;
const USER_AGENT = 'Mozilla/5.0 (compatible; MisNotas-LinkPreview/1.0)';

export function isPrivateAddress(address: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  const ip = mapped ? mapped[1] : address;
  if (isIP(ip) === 4) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  if (isIP(ip) === 6) {
    const text = ip.toLowerCase();
    return text === '::' || text === '::1' || /^f[cd]/.test(text) || /^fe[89ab]/.test(text) || text.startsWith('ff');
  }
  return true;
}

export type Resolver = (host: string) => Promise<string[]>;

const defaultResolver: Resolver = async (host) => (await lookup(host, { all: true })).map((r) => r.address);

export async function assertPublicUrl(raw: string, resolve: Resolver = defaultResolver): Promise<URL> {
  const url = new URL(raw);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('protocol');
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) throw new Error('private host');
  const addresses = isIP(host) ? [host] : await resolve(host);
  if (addresses.length === 0 || addresses.some(isPrivateAddress)) throw new Error('private address');
  return url;
}

function charsetOf(header: string | null, head: string): string {
  const fromHeader = /charset=["']?([\w-]+)/i.exec(header ?? '')?.[1];
  if (fromHeader) return fromHeader;
  return /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1] ?? 'utf-8';
}

function decode(bytes: Uint8Array, header: string | null): string {
  const sniff = new TextDecoder('latin1').decode(bytes.subarray(0, 4096));
  try {
    return new TextDecoder(charsetOf(header, sniff)).decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

async function readHead(res: Response): Promise<Uint8Array> {
  const reader = res.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  let tail = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    chunks.push(value);
    size += value.length;
    tail = (tail + new TextDecoder('latin1').decode(value)).slice(-(value.length + 16));
    if (size >= MAX_BYTES || /<\/head\s*>/i.test(tail)) break;
  }
  await reader.cancel().catch(() => {});
  const out = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

export interface FetchOptions {
  fetchImpl?: typeof fetch;
  resolve?: Resolver;
  allowPrivate?: boolean;
}

export async function fetchPreview(raw: string, options: FetchOptions = {}): Promise<PageMeta> {
  const fetchImpl = options.fetchImpl ?? fetch;
  let target = options.allowPrivate ? new URL(raw) : await assertPublicUrl(raw, options.resolve);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const res = await fetchImpl(target, {
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/xhtml+xml,image/*;q=0.8', 'accept-language': 'es-AR,es;q=0.9,en;q=0.8' },
    });
    const location = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && location) {
      await res.body?.cancel().catch(() => {});
      const next = new URL(location, target);
      target = options.allowPrivate ? next : await assertPublicUrl(next.toString(), options.resolve);
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      throw new Error(`status ${res.status}`);
    }
    const type = (res.headers.get('content-type') ?? '').toLowerCase();
    if (type.startsWith('image/')) {
      await res.body?.cancel().catch(() => {});
      return { title: '', description: '', image: cleanImageUrl(target.toString()) };
    }
    if (type && !type.includes('html')) {
      await res.body?.cancel().catch(() => {});
      return { title: '', description: '', image: '' };
    }
    return parseHtmlMeta(decode(await readHead(res), res.headers.get('content-type')), target.toString());
  }
  throw new Error('too many redirects');
}
