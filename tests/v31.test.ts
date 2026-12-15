import { beforeAll, describe, expect, it } from 'vitest';
import { aiProvider, aiStatus, askAi } from '@/lib/ai';
import { askGemini, geminiConfigured, geminiModel, GEMINI_MODEL } from '@/lib/gemini';
import { GROK_MESSAGES } from '@/lib/grokCodes';
import { buildPrompt, DEFAULT_PROMPT, splitBrief } from '@/lib/proyectos';

const reply = (status: number, body: unknown) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const answering = (parts: unknown[]) => reply(200, { candidates: [{ content: { role: 'model', parts } }] });
const env = { GEMINI_API_KEY: 'test-key' };
const never = (() => Promise.reject(new Error('no debería llamar'))) as unknown as typeof fetch;

describe('Gemini client', () => {
  it('needs a key', async () => {
    expect(geminiConfigured({})).toBe(false);
    expect(geminiConfigured({ GEMINI_API_KEY: '  ' })).toBe(false);
    expect(geminiConfigured(env)).toBe(true);
    await expect(askGemini('hola', { env: {}, fetch: never })).rejects.toMatchObject({ code: 'not_configured' });
  });

  it('sends the prompt with the key in the header and joins visible parts', async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    const send = ((url: string, init: RequestInit) => {
      seen.push({ url, init });
      return Promise.resolve(answering([{ text: 'pensando', thought: true }, { text: '  ## LADO A\n' }, { text: '- algo  ' }]));
    }) as unknown as typeof fetch;
    const out = await askGemini('Mi prompt', { env, fetch: send });
    expect(out).toEqual({ text: '## LADO A\n- algo', model: GEMINI_MODEL });
    expect(seen[0].url).toBe(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`);
    expect((seen[0].init.headers as Record<string, string>)['x-goog-api-key']).toBe('test-key');
    expect(JSON.parse(String(seen[0].init.body))).toEqual({ contents: [{ role: 'user', parts: [{ text: 'Mi prompt' }] }] });
  });

  it('lets the model and the base URL change from the environment', async () => {
    expect(geminiModel({})).toBe(GEMINI_MODEL);
    expect(geminiModel({ GEMINI_MODEL: ' gemini-2.5-flash ' })).toBe('gemini-2.5-flash');
    let target = '';
    const send = ((url: string) => {
      target = url;
      return Promise.resolve(answering([{ text: 'ok' }]));
    }) as unknown as typeof fetch;
    const out = await askGemini('x', { env: { ...env, GEMINI_MODEL: 'gemini-2.5-flash', GEMINI_BASE_URL: 'http://localhost:9/v1beta/' }, fetch: send });
    expect(target).toBe('http://localhost:9/v1beta/models/gemini-2.5-flash:generateContent');
    expect(out.model).toBe('gemini-2.5-flash');
  });

  it('maps failures to the same codes as Grok', async () => {
    const code = async (response: Response) => {
      try {
        await askGemini('x', { env, fetch: (() => Promise.resolve(response)) as unknown as typeof fetch });
      } catch (e) {
        return (e as { code: string }).code;
      }
      return 'ok';
    };
    expect(await code(reply(400, { error: { status: 'INVALID_ARGUMENT', message: 'API key not valid. Please pass a valid API key.', details: [{ reason: 'API_KEY_INVALID' }] } }))).toBe('rejected');
    expect(await code(reply(403, {}))).toBe('rejected');
    expect(await code(reply(429, {}))).toBe('rate_limited');
    expect(await code(reply(404, { error: { message: 'models/x is not found' } }))).toBe('model');
    expect(await code(reply(400, { error: { message: 'unknown model' } }))).toBe('model');
    expect(await code(reply(503, {}))).toBe('unavailable');
    expect(await code(reply(200, { candidates: [] }))).toBe('empty');
    expect(await code(reply(200, { promptFeedback: { blockReason: 'SAFETY' } }))).toBe('empty');
    expect(await code(answering([{ text: 'solo pensamiento', thought: true }]))).toBe('empty');
    expect(await code(reply(200, 'no es json'))).toBe('empty');
  });

  it('reports a timeout and a network failure', async () => {
    const hang = ((_url: string, init: RequestInit) => new Promise((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(new Error('aborted'))))) as unknown as typeof fetch;
    await expect(askGemini('x', { env, fetch: hang, timeoutMs: 10 })).rejects.toMatchObject({ code: 'timeout' });
    await expect(askGemini('x', { env, fetch: never })).rejects.toMatchObject({ code: 'unavailable' });
  });
});

describe('AI provider', () => {
  it('prefers Gemini, falls back to Grok and reports nothing without keys', () => {
    expect(aiProvider({})).toBeNull();
    expect(aiProvider({ XAI_API_KEY: 'a' })).toBe('xai');
    expect(aiProvider({ GEMINI_API_KEY: 'a' })).toBe('gemini');
    expect(aiProvider({ XAI_API_KEY: 'a', GEMINI_API_KEY: 'b' })).toBe('gemini');
  });

  it('describes the status without leaking keys', () => {
    expect(aiStatus({})).toEqual({ configured: false, provider: null, model: null });
    expect(aiStatus({ GEMINI_API_KEY: 'secreto' })).toEqual({ configured: true, provider: 'gemini', model: GEMINI_MODEL });
    expect(aiStatus({ XAI_API_KEY: 'secreto', XAI_MODEL: 'grok-x' })).toEqual({ configured: true, provider: 'xai', model: 'grok-x' });
    expect(JSON.stringify(aiStatus({ GEMINI_API_KEY: 'secreto' }))).not.toContain('secreto');
  });

  it('routes the question to the configured provider', async () => {
    const urls: string[] = [];
    const send = ((url: string) => {
      urls.push(url);
      return Promise.resolve(url.includes('x.ai') ? reply(200, { choices: [{ message: { content: 'de grok' } }] }) : answering([{ text: 'de gemini' }]));
    }) as unknown as typeof fetch;
    expect((await askAi('x', { env: { XAI_API_KEY: 'a' }, fetch: send })).text).toBe('de grok');
    expect((await askAi('x', { env: { XAI_API_KEY: 'a', GEMINI_API_KEY: 'b' }, fetch: send })).text).toBe('de gemini');
    expect(urls[0]).toContain('api.x.ai');
    expect(urls[1]).toContain('generativelanguage.googleapis.com');
    await expect(askAi('x', { env: {}, fetch: send })).rejects.toMatchObject({ code: 'not_configured' });
  });

  it('keeps the messages neutral about the provider', () => {
    for (const message of Object.values(GROK_MESSAGES)) expect(message.length).toBeGreaterThan(10);
    expect(GROK_MESSAGES.not_configured).toContain('GEMINI_API_KEY');
    expect(GROK_MESSAGES.not_configured).toContain('XAI_API_KEY');
  });
});

describe('default brief prompt', () => {
  const prompt = buildPrompt(DEFAULT_PROMPT, { client: 'Café Tortoni', meeting: 'Reunión inicial', date: '2026-11-30', transcript: 'Quiero una web nueva.', sideA: '', sideB: '', previous: [] });

  it('asks for a near-literal side A and a short review side B', () => {
    expect(prompt).toContain('## LADO A · Lo que pidió el cliente');
    expect(prompt).toContain('## LADO B · Para revisar');
    expect(prompt).toContain('Casi textual');
    expect(prompt).toContain('Máximo 8 puntos por lado');
    expect(prompt).not.toContain('{{');
  });

  it('splits an answer using the new subtitles', () => {
    const answer = ['## LADO A · Lo que pidió el cliente', '- "Quiero una web nueva"', '- Para marzo', '', '## LADO B · Para revisar', '- ¿Marzo es fecha dura? Confirmar'].join('\n');
    expect(splitBrief(answer)).toMatchObject({ foundA: true, foundB: true, sideA: '- "Quiero una web nueva"\n- Para marzo', sideB: '- ¿Marzo es fecha dura? Confirmar' });
    expect(splitBrief('Lado B: Para revisar\n- uno\nLado A: Lo que pidió el cliente\n- dos')).toMatchObject({ sideA: '- dos', sideB: '- uno' });
  });
});

process.env.MN_DB = 'pglite';
process.env.MN_PGLITE_DIR = 'memory://';

describe('background brief job', () => {
  type Repo = typeof import('@/lib/repo');
  type Brief = typeof import('@/lib/brief');
  let repo: Repo;
  let brief: Brief;
  const none = new Set<number>();
  const ok = (text: string) => async () => ({ text, model: 'm' });
  const REPLY = '## LADO A · Lo que pidió el cliente\n- Una web de turnos\n\n## LADO B · Para revisar\n- Confirmar la fecha';
  const keyed = { GEMINI_API_KEY: 'k' };

  beforeAll(async () => {
    repo = await import('@/lib/repo');
    brief = await import('@/lib/brief');
    await repo.listFolders(none);
  });

  const meeting = async (transcript: string) => {
    const created = await repo.createNote({ clientId: `job-${Math.random()}`, body: 'Reunión de prueba', source: 'web', folderId: null, unlocked: none });
    const id = created.note!.id;
    if (transcript) await repo.saveDoc(id, { transcript, unlocked: none });
    return id;
  };

  it('starts only with a transcript, a configured AI and empty sides', async () => {
    const id = await meeting('');
    await expect(brief.startBriefJob(id, 'Texto', none, {})).rejects.toMatchObject({ code: 'not_configured' });
    await expect(brief.startBriefJob(id, '   ', none, keyed)).rejects.toMatchObject({ code: 'invalid' });
    expect(await brief.startBriefJob(id, 'Texto de la reunión', none, keyed)).toBe(true);
    expect((await repo.getDoc(id, none)).doc.transcript).toBe('Texto de la reunión');
    expect(await brief.briefJob(id)).toEqual({ state: 'running' });
    expect(await brief.startBriefJob(id, 'Texto de la reunión', none, keyed)).toBe(false);
  });

  it('does not start when a brief already has text', async () => {
    const id = await meeting('Hola');
    await repo.saveDoc(id, { sideA: 'Ya había algo', unlocked: none });
    expect(await brief.startBriefJob(id, undefined, none, keyed)).toBe(false);
    expect(await brief.briefJob(id)).toEqual({ state: 'idle' });
  });

  it('saves both sides when the AI answers and clears the job', async () => {
    const id = await meeting('Quiero una web de turnos');
    await brief.startBriefJob(id, undefined, none, keyed);
    await brief.runBriefJob(id, none, ok(REPLY));
    const { doc } = await repo.getDoc(id, none);
    expect(doc.sideA).toBe('- Una web de turnos');
    expect(doc.sideB).toBe('- Confirmar la fecha');
    expect(await brief.briefJob(id)).toEqual({ state: 'idle' });
  });

  it('keeps what the person wrote while it was working', async () => {
    const id = await meeting('Quiero una web de turnos');
    await brief.startBriefJob(id, undefined, none, keyed);
    const slow = async () => {
      await repo.saveDoc(id, { sideB: 'Lo escribí yo', unlocked: none });
      return { text: REPLY, model: 'm' };
    };
    await brief.runBriefJob(id, none, slow);
    const { doc } = await repo.getDoc(id, none);
    expect(doc.sideA).toBe('');
    expect(doc.sideB).toBe('Lo escribí yo');
  });

  it('remembers a failure with its code, also for answers without titles', async () => {
    const id = await meeting('Quiero una web');
    await brief.startBriefJob(id, undefined, none, keyed);
    await brief.runBriefJob(id, none, async () => {
      const { GrokError } = await import('@/lib/grok');
      throw new GrokError('rate_limited');
    });
    expect(await brief.briefJob(id)).toEqual({ state: 'failed', code: 'rate_limited' });
    expect((await repo.getDoc(id, none)).doc.sideA).toBe('');
    expect(await brief.startBriefJob(id, undefined, none, keyed)).toBe(true);
    await brief.runBriefJob(id, none, ok('Perdón, no puedo ayudarte.'));
    expect(await brief.briefJob(id)).toEqual({ state: 'failed', code: 'format' });
  });

  it('ignores a job that never finished', async () => {
    const id = await meeting('Hola');
    await brief.startBriefJob(id, undefined, none, keyed);
    expect(await brief.briefJob(id, Date.now() + 10 * 60_000)).toEqual({ state: 'idle' });
  });
});
