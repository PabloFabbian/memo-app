export function normalize(input: string): string {
  return input.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

const URL_RE = /https?:\/\/[^\s<>"]+/gi;
const TRAILING = /[).,;:!?\]}'"]+$/;

export function extractUrls(input: string): string[] {
  const found = input.match(URL_RE) ?? [];
  return found.map((u) => u.replace(TRAILING, ''));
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
