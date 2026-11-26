import { createNote, folderName, pendingTasks, upcomingEvents } from './repo';
import { sendMessage } from './telegram';
import { formatDuration, formatEvent } from './time';
import { clampText } from './text';

export interface TgMessage {
  message_id: number;
  date: number;
  chat: { id: number };
  from?: { id: number };
  text?: string;
  caption?: string;
  voice?: { file_id: string; duration?: number };
  audio?: { file_id: string; duration?: number };
}

export interface TgUpdate {
  update_id: number;
  message?: TgMessage;
}

const HELP = [
  'Mandame cualquier texto o nota de voz y lo guardo.',
  'Tags opcionales: #psico #musica #medico #frase #link #obj #tarea',
  'Objetivos: #diario #material #social #año #largo',
  '/hoy – eventos de las próximas 48 hs',
  '/pendientes – tareas sin completar',
].join('\n');

const none: ReadonlySet<number> = new Set();

const oneLine = (text: string, max = 70) => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? flat.slice(0, max - 1) + '…' : flat;
};

export async function handleUpdate(update: TgUpdate, now = new Date()): Promise<void> {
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
  const body = audio ? clampText(msg.caption?.trim() || 'Nota de voz', 2000) : text || msg.caption?.trim() || '';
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

  const parts: string[] = [];
  if (result.hiddenIn) parts.push(`✓ Guardado en «${result.hiddenIn}» (protegida)`);
  else if (result.note) {
    const where = await folderName(result.note.folderId);
    parts.push(where ? `✓ ${where}` : '✓ Guardado');
    if (result.note.eventAt) parts.push(`🗓 ${formatEvent(new Date(result.note.eventAt), result.note.eventHasTime)}`);
    if (audio?.duration) parts.push(`🎙 ${formatDuration(audio.duration)}`);
  }
  await sendMessage(msg.chat.id, parts.join('\n'));
}
