import { askAi } from './ai';
import type { GrokAnswer } from './grok';
import { BRIEF_MAX, TRANSCRIPT_MAX, buildPrompt, earlierBriefs, normalizeDocText, parseHeldOn, slashDate, splitBrief, type BriefDto, type DocBrief } from './proyectos';
import { RepoError, getDoc, getPromptTemplate, listDocs, loadFolders } from './repo';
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
