import { aiStatus, askAi } from './ai';
import { GrokError, type GrokAnswer } from './grok';
import { BRIEF_JOB_STALE_MS, BRIEF_MAX, TRANSCRIPT_MAX, briefJobKey, buildPrompt, earlierBriefs, normalizeDocText, parseHeldOn, slashDate, splitBrief, type BriefDto, type BriefJobDto, type DocBrief } from './proyectos';
import { RepoError, getDoc, getPromptTemplate, getSetting, listDocs, loadFolders, saveDoc, setSetting } from './repo';
import { dayKey } from './time';

export interface BriefInput {
  transcript?: unknown;
  sideA?: unknown;
  sideB?: unknown;
  heldOn?: unknown;
}

function field(value: unknown, stored: string, max: number, name: string): string {
  if (value === undefined) return stored;
  if (typeof value !== 'string') throw new RepoError('invalid', name);
  const text = normalizeDocText(value);
  if (text.length > max) throw new RepoError('too_large', name);
  return text;
}

export async function generateBrief(id: number, input: BriefInput, unlocked: ReadonlySet<number>, ask: (prompt: string) => Promise<GrokAnswer> = askAi): Promise<BriefDto> {
  const { note, doc } = await getDoc(id, unlocked);
  const transcript = field(input.transcript, doc.transcript, TRANSCRIPT_MAX, 'transcript');
  if (transcript.trim() === '') throw new RepoError('invalid', 'transcript');
  const sideA = field(input.sideA, doc.sideA, BRIEF_MAX, 'sideA');
  const sideB = field(input.sideB, doc.sideB, BRIEF_MAX, 'sideB');
  let held = doc.heldOn;
  if (input.heldOn !== undefined) {
    held = input.heldOn === null ? null : parseHeldOn(input.heldOn);
    if (input.heldOn !== null && held === null) throw new RepoError('invalid', 'heldOn');
  }
  const date = held ?? dayKey(new Date(note.createdAt));

  const folders = await loadFolders();
  const root = folders.find((f) => f.key === 'proyectos');
  const home = note.folderId === null ? null : (folders.find((f) => f.id === note.folderId) ?? null);
  const client = home && home.id !== root?.id ? home.name : 'Sin definir';
  const template = (await getPromptTemplate()).template;
  const earlier = note.folderId === null ? [] : earlierBriefs((await listDocs(note.folderId, unlocked, true)) as DocBrief[], id, date);

  const prompt = buildPrompt(template, {
    client,
    meeting: note.body.split('\n')[0],
    date: slashDate(date),
    transcript,
    sideA,
    sideB,
    previous: earlier.map((d) => ({ title: d.title, date: slashDate(d.date), sideA: d.sideA, sideB: d.sideB })),
  });

  const answer = await ask(prompt);
  const split = splitBrief(answer.text);
  return {
    sideA: split?.sideA ?? '',
    sideB: split?.sideB ?? '',
    foundA: split?.foundA ?? false,
    foundB: split?.foundB ?? false,
    text: answer.text,
    model: answer.model,
  };
}

export async function briefJob(id: number, now: number = Date.now()): Promise<BriefJobDto> {
  const raw = await getSetting(briefJobKey(id));
  if (!raw) return { state: 'idle' };
  try {
    const job = JSON.parse(raw) as { state?: unknown; at?: unknown; code?: unknown };
    if (job.state === 'running') return typeof job.at === 'number' && now - job.at < BRIEF_JOB_STALE_MS ? { state: 'running' } : { state: 'idle' };
    if (job.state === 'failed') return { state: 'failed', code: typeof job.code === 'string' ? job.code : 'unavailable' };
  } catch {}
  return { state: 'idle' };
}

const writeJob = (id: number, job: { state: 'running'; at: number } | { state: 'failed'; code: string } | null) => setSetting(briefJobKey(id), job ? JSON.stringify(job) : '');

export async function startBriefJob(id: number, transcript: unknown, unlocked: ReadonlySet<number>, env: Record<string, string | undefined> = process.env): Promise<boolean> {
  const { doc } = await getDoc(id, unlocked);
  const text = field(transcript, doc.transcript, TRANSCRIPT_MAX, 'transcript');
  if (text.trim() === '') throw new RepoError('invalid', 'transcript');
  if (!aiStatus(env).configured) throw new GrokError('not_configured');
  if ((await briefJob(id)).state === 'running') return false;
  if (doc.sideA.trim() !== '' || doc.sideB.trim() !== '') return false;
  if (text !== doc.transcript) await saveDoc(id, { transcript: text, unlocked });
  await writeJob(id, { state: 'running', at: Date.now() });
  return true;
}

export async function runBriefJob(id: number, unlocked: ReadonlySet<number>, ask: (prompt: string) => Promise<GrokAnswer> = askAi): Promise<void> {
  try {
    const brief = await generateBrief(id, {}, unlocked, ask);
    if (!brief.foundA && !brief.foundB) {
      await writeJob(id, { state: 'failed', code: 'format' });
      return;
    }
    const { doc } = await getDoc(id, unlocked);
    if (doc.sideA.trim() === '' && doc.sideB.trim() === '') {
      await saveDoc(id, { sideA: brief.foundA ? brief.sideA : undefined, sideB: brief.foundB ? brief.sideB : undefined, unlocked });
    }
    await writeJob(id, null);
  } catch (e) {
    await writeJob(id, { state: 'failed', code: e instanceof GrokError ? e.code : 'unavailable' }).catch(() => undefined);
  }
}
