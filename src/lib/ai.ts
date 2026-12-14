import { askGemini, geminiConfigured, geminiModel } from './gemini';
import { askGrok, grokConfigured, grokModel, GrokError, type GrokAnswer, type GrokOptions } from './grok';

export type AiProvider = 'gemini' | 'xai';

export interface AiStatus {
  configured: boolean;
  provider: AiProvider | null;
  model: string | null;
}

type Env = Record<string, string | undefined>;

export function aiProvider(env: Env = process.env): AiProvider | null {
  if (geminiConfigured(env)) return 'gemini';
  if (grokConfigured(env)) return 'xai';
  return null;
}

export function aiStatus(env: Env = process.env): AiStatus {
  const provider = aiProvider(env);
  return { configured: provider !== null, provider, model: provider === 'gemini' ? geminiModel(env) : provider === 'xai' ? grokModel(env) : null };
}

export async function askAi(prompt: string, options: GrokOptions = {}): Promise<GrokAnswer> {
  const provider = aiProvider(options.env ?? process.env);
  if (provider === 'gemini') return askGemini(prompt, options);
  if (provider === 'xai') return askGrok(prompt, options);
  throw new GrokError('not_configured');
}
