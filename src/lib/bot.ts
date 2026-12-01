import { isAside } from './access';
import { createNote, folderName, listFolders, pendingTasks, RepoError, updateNote, upcomingEvents } from './repo';
import { answerCallback, editKeyboard, editMessage, sendMessage, type InlineKeyboard } from './telegram';
import { formatDuration, formatEvent } from './time';
import { withMarks, type TgEntity } from './entities';
import { stripMarks } from './format';
import { clampText } from './text';

export interface TgMessage {
  message_id: number;
  date: number;
  chat: { id: number };
  from?: { id: number };
  text?: string;
  entities?: TgEntity[];
  caption?: string;
  caption_entities?: TgEntity[];
  voice?: { file_id: string; duration?: number };
  audio?: { file_id: string; duration?: number };
}

export interface TgCallback {
  id: string;
  from: { id: number };
  data?: string;
  message?: { message_id: number; chat: { id: number } };
}

export interface TgUpdate {
  update_id: number;
  message?: TgMessage;
  callback_query?: TgCallback;
}

const HELP = [
  'Mandame cualquier texto o nota de voz y lo guardo.',
  'Tags opcionales: #psico #musica #barra #medico #frase #link #obj #tarea',
  'Objetivos: #diario #material #social #año',
  'Redes: #instagram #linkedin #portfolio #identidad #referente #seguimiento #mejorar',
  'Proyectos: #proyecto (o #cliente) con el nombre del cliente en el texto',
  'Formato como en WhatsApp: *negrita* _cursiva_ ~tachado~ (se ve en la web).',
  '/hoy – eventos de las próximas 48 hs',
  '/pendientes – tareas sin completar',
].join('\n');

const none: ReadonlySet<number> = new Set();

const oneLine = (text: string, max = 70) => {
  const flat = stripMarks(text).replace(/\s+/g, ' ').trim();
  return flat.length > max ? flat.slice(0, max - 1) + '…' : flat;
};

const change = (noteId: number, hasFolder: boolean): InlineKeyboard => [[{ text: hasFolder ? 'Cambiar' : 'Elegir carpeta', callback_data: `c:${noteId}` }]];

function savedText(where: string | null, eventAt: string | null, hasTime: boolean, seconds: number | null): string {
  const lines = [where ? `✓ Guardado · ${where}` : '✓ Guardado · Sin carpeta'];
  if (eventAt) lines.push(`Evento creado · ${formatEvent(new Date(eventAt), hasTime)}`);
  if (seconds) lines.push(`🎙 ${formatDuration(seconds)}`);
  return lines.join('\n');
}

async function chooser(noteId: number): Promise<InlineKeyboard> {
  const folders = await listFolders(none);
  const parents = new Set(folders.filter((f) => !isAside(f.key)).map((f) => f.parentId).filter((id): id is number => id !== null));
  const byId = new Map(folders.map((f) => [f.id, f]));
  const label = (f: { id: number; name: string; parentId: number | null }) => {
    const parent = f.parentId !== null ? byId.get(f.parentId) : undefined;
    return parent ? `${parent.name} › ${f.name}` : f.name;
  };
  const buttons = folders
    .filter((f) => !parents.has(f.id) && !f.locked)
    .slice(0, 40)
    .map((f) => ({ text: label(f), callback_data: `m:${noteId}:${f.id}` }));
  const rows: InlineKeyboard = [];
  for (let i = 0; i < buttons.length; i += 2) rows.push(buttons.slice(i, i + 2));
  rows.push([
    { text: 'Sin carpeta', callback_data: `m:${noteId}:0` },
    { text: 'Cancelar', callback_data: `x:${noteId}` },
  ]);
  return rows;
}

async function handleCallback(cb: TgCallback): Promise<void> {
  const allowed = process.env.TELEGRAM_ALLOWED_USER_ID;
  if (!allowed || String(cb.from.id) !== allowed.trim() || !cb.message || !cb.data) return;
  const { chat, message_id } = cb.message;
  const [action, rawNote, rawFolder] = cb.data.split(':');
  const noteId = Number(rawNote);
  if (!Number.isInteger(noteId)) return answerCallback(cb.id);
  if (action === 'c') {
    await editKeyboard(chat.id, message_id, await chooser(noteId));
    return answerCallback(cb.id);
  }
  if (action === 'x') {
    await editKeyboard(chat.id, message_id, change(noteId, true));
    return answerCallback(cb.id);
  }
  if (action === 'm') {
    const folderId = Number(rawFolder);
    try {
      const note = await updateNote(noteId, { folderId: folderId > 0 ? folderId : null, unlocked: none });
      const where = await folderName(note.folderId);
      await editMessage(chat.id, message_id, savedText(where, note.eventAt, note.eventHasTime, note.audioSeconds), change(note.id, note.folderId !== null));
      return answerCallback(cb.id, 'Listo');
    } catch (e) {
      return answerCallback(cb.id, e instanceof RepoError ? 'No se pudo mover la nota.' : 'Error');
    }
  }
  return answerCallback(cb.id);
}

export async function handleUpdate(update: TgUpdate, now = new Date()): Promise<void> {
  if (update.callback_query) return handleCallback(update.callback_query);
  const msg = update.message;
  if (!msg) return;
  const allowed = process.env.TELEGRAM_ALLOWED_USER_ID;
  const fromId = msg.from?.id;
  if (!allowed) {
    await sendMessage(msg.chat.id, `Tu ID de Telegram es ${fromId}. Cargalo en TELEGRAM_ALLOWED_USER_ID y volvé a desplegar.`);
    return;
  }
  if (fromId === undefined || String(fromId) !== allowed.trim()) return;

  const text = msg.text?.trim() ?? '';
  const command = text.startsWith('/') ? text.split(/[\s@]/)[0].toLowerCase() : null;

  if (command === '/start' || command === '/ayuda' || command === '/help') return sendMessage(msg.chat.id, HELP);
  if (command === '/hoy') {
    const events = await upcomingEvents(now, 48, none);
    const lines = events.map((n) => `${formatEvent(new Date(n.eventAt as string), n.eventHasTime)} · ${oneLine(n.body)}`);
    return sendMessage(msg.chat.id, lines.length ? lines.join('\n') : 'No hay eventos en las próximas 48 hs.');
  }
  if (command === '/pendientes') {
    const tasks = await pendingTasks(15, none);
    const lines = tasks.map((n) => `• ${oneLine(n.body, 90)}`);
    return sendMessage(msg.chat.id, lines.length ? lines.join('\n') : 'No hay tareas pendientes.');
  }

  const audio = msg.voice ?? msg.audio;
  const marked = (raw: string | undefined, entities: TgEntity[] | undefined) => (raw ? withMarks(raw, entities).trim() : '');
  const caption = marked(msg.caption, msg.caption_entities);
  const body = audio ? clampText(caption || 'Nota de voz', 2000) : marked(msg.text, msg.entities) || caption;
  if (!body) return sendMessage(msg.chat.id, 'Por ahora guardo texto y notas de voz.');

  const result = await createNote({
    clientId: `tg:${msg.chat.id}:${msg.message_id}`,
    body,
    source: 'telegram',
    createdAt: new Date(msg.date * 1000),
    audioFileId: audio?.file_id ?? null,
    audioSeconds: audio?.duration ?? null,
    unlocked: none,
  });
  if (result.duplicate) return;

  if (result.hiddenIn) return sendMessage(msg.chat.id, `✓ Guardado en «${result.hiddenIn}» (protegida)`);
  if (!result.note) return;
  const where = await folderName(result.note.folderId);
  return sendMessage(msg.chat.id, savedText(where, result.note.eventAt, result.note.eventHasTime, audio?.duration ?? null), change(result.note.id, result.note.folderId !== null));
}
