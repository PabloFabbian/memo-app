import { GrokError } from './grok';
import type { GrokAnswer, GrokOptions } from './grok';

export const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
export const GEMINI_MODEL = 'gemini-3.5-flash';
export const GEMINI_TIMEOUT_MS = 55_000;

type Env = Record<string, string | undefined>;

const value = (raw: string | undefined) => raw?.trim() ?? '';

export const geminiConfigured = (env: Env = process.env): boolean => value(env.GEMINI_API_KEY) !== '';

export const geminiModel = (env: Env = process.env): string => value(env.GEMINI_MODEL) || GEMINI_MODEL;

const endpoint = (env: Env, model: string): string => `${value(env.GEMINI_BASE_URL).replace(/\/+$/, '') || GEMINI_BASE_URL}/models/${encodeURIComponent(model)}:generateContent`;

function answerText(data: unknown): string {
  const parts = (data as { candidates?: { content?: { parts?: unknown } }[] } | null)?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .map((part) => {
      const p = part as { text?: unknown; thought?: unknown } | null;
      return p && typeof p.text === 'string' && p.thought !== true ? p.text : '';
    })
    .join('');
}

function rejection(status: number, body: string): GrokError {
  if (status === 401 || status === 403 || /API_KEY_INVALID|API key not valid/i.test(body)) return new GrokError('rejected');
  if (status === 429) return new GrokError('rate_limited');
  if (status === 404 || (status === 400 && /model/i.test(body))) return new GrokError('model');
  return new GrokError('unavailable');
}

export async function askGemini(prompt: string, options: GrokOptions = {}): Promise<GrokAnswer> {
  const env = options.env ?? process.env;
  const key = value(env.GEMINI_API_KEY);
  if (!key) throw new GrokError('not_configured');
  const model = geminiModel(env);
  const send = options.fetch ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? GEMINI_TIMEOUT_MS);
  try {
    const res = await send(endpoint(env, model), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }] }),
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
