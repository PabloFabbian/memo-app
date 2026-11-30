export interface TgEntity {
  type: string;
  offset: number;
  length: number;
}

interface Span {
  s: number;
  e: number;
  open: string;
  close: string;
  quote: boolean;
}

const INLINE: Record<string, string> = { bold: '*', italic: '_', strikethrough: '~', code: '`' };

function spanOf(text: string, entity: TgEntity): Span | null {
  let s = entity.offset;
  let e = Math.min(text.length, entity.offset + entity.length);
  if (!(s >= 0 && e > s)) return null;
  const mark = INLINE[entity.type];
  if (mark) {
    while (s < e && /\s/.test(text[s])) s += 1;
    while (e > s && /\s/.test(text[e - 1])) e -= 1;
    return s < e ? { s, e, open: mark, close: mark, quote: false } : null;
  }
  if (entity.type === 'pre') {
    const multiline = text.slice(s, e).includes('\n');
    return { s, e, open: multiline ? '```\n' : '```', close: multiline ? '\n```' : '```', quote: false };
  }
  if (entity.type === 'blockquote' || entity.type === 'expandable_blockquote') return { s, e, open: '', close: '', quote: true };
  return null;
}

export function withMarks(text: string, entities: TgEntity[] | undefined): string {
  if (!entities || entities.length === 0) return text;
  const spans = entities
    .map((entity) => spanOf(text, entity))
    .filter((span): span is Span => span !== null)
    .sort((a, b) => a.s - b.s || b.e - a.e);
  const kept: Span[] = [];
  const stack: Span[] = [];
  for (const span of spans) {
    while (stack.length > 0 && stack[stack.length - 1].e <= span.s) stack.pop();
    const top = stack[stack.length - 1];
    if (top && span.e > top.e) continue;
    stack.push(span);
    kept.push(span);
  }
  const closes = new Map<number, string[]>();
  const prefixes = new Map<number, string>();
  const opens = new Map<number, string[]>();
  for (const span of kept) {
    if (span.quote) {
      prefixes.set(span.s, '> ');
      for (let k = span.s; k < span.e - 1; k += 1) if (text[k] === '\n') prefixes.set(k + 1, '> ');
      continue;
    }
    opens.set(span.s, [...(opens.get(span.s) ?? []), span.open]);
    closes.set(span.e, [span.close, ...(closes.get(span.e) ?? [])]);
  }
  let out = '';
  for (let i = 0; i <= text.length; i += 1) {
    out += (closes.get(i) ?? []).join('') + (prefixes.get(i) ?? '') + (opens.get(i) ?? []).join('');
    if (i < text.length) out += text[i];
  }
  return out;
}
