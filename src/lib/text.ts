export function normalize(input: string): string {
  return input.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export function matchRanges(text: string, query: string): [number, number][] {
  const words = [...new Set(normalize(query).split(/\s+/).filter(Boolean))].slice(0, 6);
  if (words.length === 0) return [];
  let flat = '';
  const origin: number[] = [];
  let at = 0;
  for (const ch of text) {
    const n = normalize(ch);
    for (let i = 0; i < n.length; i += 1) origin.push(at);
    flat += n;
    at += ch.length;
  }
  const found: [number, number][] = [];
  for (const word of words) {
    let from = flat.indexOf(word);
    while (from !== -1) {
      const last = from + word.length - 1;
      const endChar = origin[last];
      const endLen = String.fromCodePoint(text.codePointAt(endChar) ?? 0).length;
      found.push([origin[from], endChar + endLen]);
      from = flat.indexOf(word, from + word.length);
    }
  }
  found.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const merged: [number, number][] = [];
  for (const range of found) {
    const prev = merged[merged.length - 1];
    if (prev && range[0] <= prev[1]) prev[1] = Math.max(prev[1], range[1]);
    else merged.push([range[0], range[1]]);
  }
  return merged;
}

const URL_RE = /https?:\/\/[^\s<>"]+/gi;
const TRAILING = /[).,;:!?\]}'"*_~`]+$/;

export function cleanUrl(raw: string): string {
  return raw.replace(TRAILING, '');
}

export function extractUrls(input: string): string[] {
  const found = input.match(URL_RE) ?? [];
  return found.map(cleanUrl);
}

export function stripUrls(input: string): string {
  return input
    .replace(URL_RE, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function pathPreview(url: string, max = 64): string {
  try {
    const u = new URL(url);
    const rest = decodeURIComponent(u.pathname.replace(/\/$/, ''));
    const text = rest === '' ? '' : rest;
    return text.length > max ? text.slice(0, max - 1) + '…' : text;
  } catch {
    return '';
  }
}

export function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, (c) => '\\' + c);
}

export function clampText(input: string, max: number): string {
  return input.length > max ? input.slice(0, max) : input;
}
