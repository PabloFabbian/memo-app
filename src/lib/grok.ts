import { GROK_MESSAGES, type GrokCode } from './grokCodes';

export const GROK_BASE_URL = 'https://api.x.ai/v1';
export const GROK_MODEL = 'grok-4.3';
export const GROK_TIMEOUT_MS = 55_000;

type Env = Record<string, string | undefined>;

export class GrokError extends Error {
  constructor(public code: GrokCode) {
    super(GROK_MESSAGES[code]);
  }
}

export interface GrokOptions {
  env?: Env;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export interface GrokAnswer {
  text: string;
  model: string;
}

const value = (raw: string | undefined) => raw?.trim() ?? '';

export const grokConfigured = (env: Env = process.env): boolean => value(env.XAI_API_KEY) !== '';

export const grokModel = (env: Env = process.env): string => value(env.XAI_MODEL) || GROK_MODEL;

const endpoint = (env: Env): string => `${value(env.XAI_BASE_URL).replace(/\/+$/, '') || GROK_BASE_URL}/chat/completions`;

function answerText(data: unknown): string {
  const content = (data as { choices?: { message?: { content?: unknown } }[] } | null)?.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map((part) => (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string' ? (part as { text: string }).text : '')).join('');
}

function rejection(status: number, body: string): GrokError {
  if (status === 401 || status === 403) return new GrokError('rejected');
  if (status === 429) return new GrokError('rate_limited');
  if (status === 404 || (status === 400 && /model/i.test(body))) return new GrokError('model');
  return new GrokError('unavailable');
}

export async function askGrok(prompt: string, options: GrokOptions = {}): Promise<GrokAnswer> {
  const env = options.env ?? process.env;
  const key = value(env.XAI_API_KEY);
  if (!key) throw new GrokError('not_configured');
  const model = grokModel(env);
  const send = options.fetch ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? GROK_TIMEOUT_MS);
  try {
    const res = await send(endpoint(env), {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, stream: false, messages: [{ role: 'user', content: prompt }] }),
      signal: controller.signal,
    });
    if (!res.ok) throw rejection(res.status, (await res.text().catch(() => '')).slice(0, 500));
    const text = answerText(await res.json().catch(() => null)).trim();
    if (!text) throw new GrokError('empty');
    return { text, model };
  } catch (e) {
    if (e instanceof GrokError) throw e;
    throw new GrokError(controller.signal.aborted ? 'timeout' : 'unavailable');
  } finally {
    clearTimeout(timer);
  }
}
