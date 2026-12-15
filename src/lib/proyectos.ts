import { normalize } from './text';
import { DAYS_SHORT, toLocal } from './time';

export const TRANSCRIPT_MAX = 400_000;
export const BRIEF_MAX = 30_000;
export const TEMPLATE_MAX = 12_000;
export const PROMPT_SETTING = 'proyectos_prompt';
export const TRANSCRIPT_EXTENSIONS = ['.txt', '.md', '.srt', '.vtt'] as const;
export const TRANSCRIPT_ACCEPT = TRANSCRIPT_EXTENSIONS.join(',');
export const TRANSCRIPT_FILE_MAX = 3_000_000;

export interface DocDto {
  noteId: number;
  transcript: string;
  sideA: string;
  sideB: string;
  heldOn: string | null;
  updatedAt: string | null;
}

export interface DocSummary {
  noteId: number;
  folderId: number | null;
  title: string;
  date: string;
  transcriptChars: number;
  hasBrief: boolean;
}

export interface DocBrief extends DocSummary {
  sideA: string;
  sideB: string;
}

export interface BriefDto {
  sideA: string;
  sideB: string;
  foundA: boolean;
  foundB: boolean;
  text: string;
  model: string;
}

export type BriefJobState = 'idle' | 'running' | 'failed';

export interface BriefJobDto {
  state: BriefJobState;
  code?: string;
}

export const BRIEF_JOB_STALE_MS = 90_000;
export const briefJobKey = (noteId: number): string => `brief_job:${noteId}`;

export interface DocPatch {
  transcript?: string;
  sideA?: string;
  sideB?: string;
  heldOn?: string | null;
}

export interface PromptTemplateDto {
  template: string;
  custom: boolean;
}

export const DEFAULT_PROMPT = `Sos el asistente de un desarrollador freelance. Con la transcripción de una reunión con un cliente armás dos listas cortas, en tono casual.

Cliente: {{cliente}}
Reunión: {{reunion}} ({{fecha}})

{{anteriores}}

{{brief_actual}}

Transcripción de la reunión:
"""
{{transcripcion}}
"""

Respondé en español rioplatense, sin inventar nada que no esté en la transcripción. Usá exactamente este formato:

## LADO A · Lo que pidió el cliente
Casi textual: un punto por cada pedido, con las palabras del cliente (entre comillas si es una frase suya). Plazos, montos, referencias y restricciones tal como los dijo. Sin interpretar, sin resumir de más y sin agregar nada tuyo.

## LADO B · Para revisar
Solo lo que necesita una segunda mirada o confirmación antes de avanzar: pedidos ambiguos o contradictorios, cosas que dependen del contexto o pueden cambiar, decisiones a confirmar con el cliente y riesgos. En cada punto decí qué es y por qué conviene revisarlo.

Máximo 8 puntos por lado, de una o dos líneas cada uno. Si algo no quedó claro, escribí «A confirmar». Si un lado no tiene nada, dejalo con un solo punto que lo diga.`;

export const BRIEF_HISTORY = 5;

export const slashDate = (key: string): string => key.split('-').reverse().join('/');

export const earlierBriefs = (list: DocBrief[], noteId: number, date: string, limit: number = BRIEF_HISTORY): DocBrief[] =>
  list
    .filter((d) => d.noteId !== noteId && d.hasBrief && d.date <= date)
    .slice(0, limit)
    .reverse();

export const PLACEHOLDERS = ['cliente', 'reunion', 'fecha', 'transcripcion', 'anteriores', 'brief_actual', 'lado_a', 'lado_b'] as const;
export type Placeholder = (typeof PLACEHOLDERS)[number];

export interface PromptContext {
  client: string;
  meeting: string;
  date: string;
  transcript: string;
  sideA: string;
  sideB: string;
  previous: { title: string; date: string; sideA: string; sideB: string }[];
}

const clean = (text: string) => text.replace(/\r\n?/g, '\n').trim();

function currentBrief(a: string, b: string): string {
  if (!a && !b) return '';
  return `Brief actual (actualizalo con lo que salió en esta reunión):\n\nLado A:\n${a || '(vacío)'}\n\nLado B:\n${b || '(vacío)'}`;
}

function previousBriefs(list: PromptContext['previous']): string {
  const used = list.filter((m) => clean(m.sideA) || clean(m.sideB));
  if (used.length === 0) return '';
  const blocks = used.map((m) => `### ${m.title}${m.date ? ` (${m.date})` : ''}\nLado A:\n${clean(m.sideA) || '(vacío)'}\n\nLado B:\n${clean(m.sideB) || '(vacío)'}`);
  return `Briefs de reuniones anteriores con este cliente, para dar contexto:\n\n${blocks.join('\n\n')}`;
}

export function templateProblems(template: string): string[] {
  const problems: string[] = [];
  if (!/\{\{\s*transcripcion\s*\}\}/i.test(template)) problems.push('La plantilla no incluye {{transcripcion}}: el prompt saldría sin la transcripción.');
  return problems;
}

export function buildPrompt(template: string, ctx: PromptContext): string {
  const values: Record<Placeholder, string> = {
    cliente: ctx.client,
    reunion: ctx.meeting,
    fecha: ctx.date,
    transcripcion: clean(ctx.transcript),
    anteriores: previousBriefs(ctx.previous),
    brief_actual: currentBrief(clean(ctx.sideA), clean(ctx.sideB)),
    lado_a: clean(ctx.sideA),
    lado_b: clean(ctx.sideB),
  };
  const filled = template.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (whole, name: string) => {
    const key = name.toLowerCase() as Placeholder;
    return key in values ? values[key] : whole;
  });
  return filled.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

export interface SplitBrief {
  sideA: string;
  sideB: string;
  foundA: boolean;
  foundB: boolean;
}

const MARKER = /^\s*(?:#{1,6}\s*)?(?:[*_]{1,3}\s*)?lado\s*([ab])\b(.*)$/i;
const SEPARATOR = /^\s*(?:$|[:：·•\-–—.)(*_|/])/;
const INLINE = /^\s*[*_]*\s*[:：]\s*[*_]*\s*(\S.*)$/;
const SUBTITLE = /^(?:lo que (?:pidio|pide|pidieron|quiere) (?:el )?cliente|lo que hay que resolver|lo que queda por resolver|para revisar|a revisar)\.?$/;

const unwrapFence = (text: string): string => {
  const trimmed = text.trim();
  const match = trimmed.match(/^```[^\n]*\n([\s\S]*?)\n?```$/);
  return match ? match[1] : text;
};

export function splitBrief(text: string): SplitBrief | null {
  const lines = unwrapFence(text.replace(/\r\n?/g, '\n')).split('\n');
  const out: Record<'a' | 'b', string[]> = { a: [], b: [] };
  const found = { a: false, b: false };
  let current: 'a' | 'b' | null = null;
  for (const line of lines) {
    const m = line.match(MARKER);
    if (m && SEPARATOR.test(m[2])) {
      const side = m[1].toLowerCase() as 'a' | 'b';
      current = side;
      found[side] = true;
      const wholeHeading = /^\s*#/.test(line) || /^\s*(\*\*|__).*\1\s*$/.test(line);
      const inline = wholeHeading ? null : m[2].match(INLINE);
      const content = inline ? inline[1].replace(/[*_]+\s*$/, '').trim() : '';
      if (content && !SUBTITLE.test(normalize(content))) out[side].push(content);
      continue;
    }
    if (current) out[current].push(line);
  }
  if (!found.a && !found.b) return null;
  const tidy = (list: string[]) =>
    list
      .join('\n')
      .replace(/\n\s*(?:---+|\*\*\*+)\s*$/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  return { sideA: tidy(out.a), sideB: tidy(out.b), foundA: found.a, foundB: found.b };
}

const TIMESTAMP = /^\s*(?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?\s*-->\s*(?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?.*$/;

function fromCues(raw: string): string {
  const blocks = raw
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split(/\n{2,}/);
  const entries: { speaker: string; text: string }[] = [];
  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim());
    if (lines.length === 0 || /^(WEBVTT|NOTE|STYLE|REGION)\b/.test(lines[0])) continue;
    const at = lines.findIndex((l) => TIMESTAMP.test(l));
    if (at === -1) continue;
    const body = lines.slice(at + 1).filter(Boolean);
    if (body.length === 0) continue;
    let speaker = '';
    const parts = body.map((line) => {
      const voice = line.match(/^<v(?:\.[^\s>]*)?\s+([^>]+)>/);
      if (voice) speaker = voice[1].trim();
      return line
        .replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&nbsp;/g, ' ')
        .trim();
    });
    let text = parts.join(' ').replace(/\s+/g, ' ').trim();
    if (!speaker) {
      const named = text.match(/^([\p{L}][\p{L}\p{N} .'-]{0,40}):\s+(.*)$/u);
      if (named) {
        speaker = named[1];
        text = named[2];
      }
    }
    if (!text) continue;
    const last = entries[entries.length - 1];
    const sentenceEnd = last && /[.?!…]["'”’)»]*$/.test(last.text) && last.text.length >= 200;
    if (last && last.speaker === speaker && !(speaker === '' && sentenceEnd)) last.text += ` ${text}`;
    else entries.push({ speaker, text });
  }
  return entries.map((e) => (e.speaker ? `${e.speaker}: ${e.text}` : e.text)).join('\n');
}

export function cleanTranscript(raw: string, filename = ''): string {
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const cues = /\.(srt|vtt)$/i.test(filename) || (/-->/.test(text) && /^\s*WEBVTT\b/.test(text));
  const body = cues ? fromCues(text) : text;
  return body
    .split('\n')
    .map((l) => l.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export const countWords = (text: string): number => {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
};

export const approxTokens = (chars: number): number => Math.ceil(chars / 4);

export const isTranscriptFile = (name: string): boolean => TRANSCRIPT_EXTENSIONS.some((ext) => name.toLowerCase().endsWith(ext));

export const normalizeDocText = (text: string): string => text.replace(/\r\n?/g, '\n').replace(/\u0000/g, '');

export function parseHeldOn(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const m = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 2000 || year > 2100) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  const real = check.getUTCFullYear() === year && check.getUTCMonth() === month - 1 && check.getUTCDate() === day;
  return real ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

export function heldLabel(key: string, now: Date): string {
  const m = key.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const base = `${DAYS_SHORT[dow]} ${day}/${month}`;
  return year === toLocal(now).y ? base : `${base}/${String(year).slice(2)}`;
}

export function decodeTranscript(bytes: Uint8Array): string {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}
