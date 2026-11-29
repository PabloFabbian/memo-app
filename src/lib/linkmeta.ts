export const LINK_MAX = { title: 200, description: 600, image: 1000 } as const;
export const IMAGE_MAX_BYTES = 2 * 1024 * 1024;
export const IMAGE_TYPE = /^image\/(jpeg|png|webp|gif|avif)$/;

export interface LinkPreview {
  url: string | null;
  title: string;
  description: string;
  image: string | null;
}

export interface StoredLink {
  url: string;
  title: string;
  description: string;
  image: string;
  at: string;
}

export interface PageMeta {
  title: string;
  description: string;
  image: string;
}

const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  hellip: '…',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  laquo: '«',
  raquo: '»',
  iexcl: '¡',
  iquest: '¿',
  middot: '·',
  bull: '•',
  aacute: 'á',
  eacute: 'é',
  iacute: 'í',
  oacute: 'ó',
  uacute: 'ú',
  ntilde: 'ñ',
  uuml: 'ü',
  Aacute: 'Á',
  Eacute: 'É',
  Iacute: 'Í',
  Oacute: 'Ó',
  Uacute: 'Ú',
  Ntilde: 'Ñ',
  Uuml: 'Ü',
};

export function decodeEntities(input: string): string {
  return input.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (whole, body: string) => {
    if (body[0] === '#') {
      const code = body[1].toLowerCase() === 'x' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return NAMED[body] ?? NAMED[body.toLowerCase()] ?? whole;
  });
}

const tidy = (text: string, max: number): string => decodeEntities(text).replace(/\s+/g, ' ').trim().slice(0, max);

export function cleanImageUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const value = raw.trim();
  if (value.length === 0 || value.length > LINK_MAX.image) return '';
  try {
    const url = new URL(value);
    if (url.protocol === 'http:') url.protocol = 'https:';
    return url.protocol === 'https:' ? url.toString() : '';
  } catch {
    return '';
  }
}

function attributes(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  for (const m of tag.slice(1).matchAll(re)) out[m[1].toLowerCase()] ??= decodeEntities(m[2] ?? m[3] ?? m[4] ?? '');
  return out;
}

export function parseHtmlMeta(html: string, baseUrl: string): PageMeta {
  const head = html.slice(0, 700_000);
  const metas = [...head.matchAll(/<meta\b[^>]*>/gi)].map((m) => attributes(m[0]));
  const pick = (...keys: string[]): string => {
    for (const key of keys) {
      const hit = metas.find((a) => (a.property ?? a.name ?? '').toLowerCase() === key && (a.content ?? '').trim() !== '');
      if (hit) return hit.content.trim();
    }
    return '';
  };
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1] ?? '';
  const imageRel = [...head.matchAll(/<link\b[^>]*>/gi)].map((m) => attributes(m[0])).find((a) => (a.rel ?? '').toLowerCase() === 'image_src')?.href ?? '';
  const rawImage = pick('og:image:secure_url', 'og:image', 'og:image:url', 'twitter:image', 'twitter:image:src') || imageRel;
  let image = '';
  if (rawImage) {
    try {
      image = cleanImageUrl(new URL(rawImage, baseUrl).toString());
    } catch {
      image = '';
    }
  }
  return {
    title: tidy(pick('og:title', 'twitter:title') || titleTag, LINK_MAX.title),
    description: tidy(pick('og:description', 'twitter:description', 'description'), LINK_MAX.description),
    image,
  };
}

export function parseStoredLink(value: unknown): StoredLink | null {
  let raw = value;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const image = o.image === 'local' ? 'local' : cleanImageUrl(o.image);
  return {
    url: text(o.url, 2000),
    title: text(o.title, LINK_MAX.title),
    description: text(o.description, LINK_MAX.description),
    image,
    at: typeof o.at === 'string' ? o.at : '',
  };
}

export function toPreview(stored: StoredLink | null, noteId: number, version: number): LinkPreview | null {
  if (!stored) return null;
  return {
    url: stored.url || null,
    title: stored.title,
    description: stored.description,
    image: stored.image === 'local' ? `/api/notes/${noteId}/image?v=${version}` : stored.image || null,
  };
}

export const searchable = (body: string, link: { title: string; description: string } | null): string =>
  [body, link?.title, link?.description].filter(Boolean).join('\n');
