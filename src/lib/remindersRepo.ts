import { lockedIds } from './access';
import { query } from './db';
import { assertNoteAccess, loadFolders, RepoError } from './repo';
import { parseReminderAt, REMINDER_LIMIT, REMINDER_RETRY_MS, reminderPreview, type ReminderDto } from './reminders';
import { isPushEndpoint, isPushKey, readVapid, sendPush, type PushMessage, type PushTarget } from './webpush';

const PUSH_DEVICES_MAX = 20;
const PROTECTED_BODY = 'Tenés una nota protegida para revisar.';
const FALLBACK_BODY = 'Tenés una nota para revisar.';

export interface PushStatus {
  configured: boolean;
  publicKey: string | null;
}

export interface RunReport {
  configured: boolean;
  due: number;
  delivered: number;
  retry: number;
  dropped: number;
}

export async function listReminders(unlocked: ReadonlySet<number>): Promise<ReminderDto[]> {
  const [rows, folders] = await Promise.all([
    query('SELECT r.note_id, r.remind_at, n.body, n.folder_id FROM note_reminders r JOIN notes n ON n.id = r.note_id ORDER BY r.remind_at, r.note_id LIMIT $1', [REMINDER_LIMIT]),
    loadFolders(),
  ]);
  const locked = lockedIds(folders, unlocked);
  return rows.map((r) => ({
    noteId: Number(r.note_id),
    at: (r.remind_at instanceof Date ? r.remind_at : new Date(String(r.remind_at))).toISOString(),
    preview: r.folder_id !== null && locked.has(Number(r.folder_id)) ? null : reminderPreview(String(r.body)),
  }));
}

export async function saveReminder(noteId: number, at: unknown, unlocked: ReadonlySet<number>, now: Date = new Date()): Promise<ReminderDto[]> {
  const when = parseReminderAt(at, now);
  if (!when) throw new RepoError('invalid', 'at');
  await assertNoteAccess(noteId, unlocked, await loadFolders());
  const held = await query('SELECT count(*)::int AS total, count(*) FILTER (WHERE note_id = $1)::int AS own FROM note_reminders', [noteId]);
  if (Number(held[0].own) === 0 && Number(held[0].total) >= REMINDER_LIMIT) throw new RepoError('too_large', 'too many reminders');
  await query(
    `INSERT INTO note_reminders (note_id, remind_at) VALUES ($1, $2)
     ON CONFLICT (note_id) DO UPDATE SET remind_at = EXCLUDED.remind_at, sent_at = NULL`,
    [noteId, when],
  );
  return listReminders(unlocked);
}

export async function clearReminder(noteId: number, unlocked: ReadonlySet<number>): Promise<ReminderDto[]> {
  await query('DELETE FROM note_reminders WHERE note_id = $1', [noteId]);
  return listReminders(unlocked);
}

export function pushStatus(): PushStatus {
  const keys = readVapid();
  return { configured: keys !== null, publicKey: keys?.publicKey ?? null };
}

export async function savePushSubscription(raw: Record<string, unknown>): Promise<void> {
  const keys = raw.keys && typeof raw.keys === 'object' && !Array.isArray(raw.keys) ? (raw.keys as Record<string, unknown>) : {};
  if (!isPushEndpoint(raw.endpoint) || !isPushKey(keys.p256dh, 65) || !isPushKey(keys.auth, 16)) throw new RepoError('invalid', 'subscription');
  const held = await query('SELECT count(*)::int AS total, count(*) FILTER (WHERE endpoint = $1)::int AS own FROM push_subscriptions', [raw.endpoint]);
  if (Number(held[0].own) === 0 && Number(held[0].total) >= PUSH_DEVICES_MAX) throw new RepoError('too_large', 'too many devices');
  await query(
    `INSERT INTO push_subscriptions (endpoint, p256dh, auth) VALUES ($1, $2, $3)
     ON CONFLICT (endpoint) DO UPDATE SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`,
    [raw.endpoint, keys.p256dh, keys.auth],
  );
}

export async function dropPushSubscription(endpoint: unknown): Promise<void> {
  if (typeof endpoint !== 'string' || endpoint === '') throw new RepoError('invalid', 'endpoint');
  await query('DELETE FROM push_subscriptions WHERE endpoint = $1', [endpoint]);
}

export async function runDue(now: Date = new Date(), send: typeof sendPush = sendPush): Promise<RunReport> {
  const keys = readVapid();
  const report: RunReport = { configured: keys !== null, due: 0, delivered: 0, retry: 0, dropped: 0 };
  if (!keys) return report;
  await query('DELETE FROM note_reminders r USING notes n WHERE n.id = r.note_id AND n.is_task AND n.done AND r.remind_at <= $1', [now]);
  const due = await query(
    `UPDATE note_reminders r SET sent_at = $1 FROM notes n
     WHERE n.id = r.note_id AND r.sent_at IS NULL AND r.remind_at <= $1 AND r.remind_at > $2
     RETURNING r.note_id, n.body, n.folder_id`,
    [now, new Date(now.getTime() - REMINDER_RETRY_MS)],
  );
  report.due = due.length;
  if (due.length === 0) return report;
  const [folders, devices] = await Promise.all([loadFolders(), query('SELECT endpoint, p256dh, auth FROM push_subscriptions')]);
  if (devices.length === 0) return report;
  const hidden = lockedIds(folders, new Set());
  const targets: PushTarget[] = devices.map((d) => ({ endpoint: String(d.endpoint), p256dh: String(d.p256dh), auth: String(d.auth) }));
  const gone = new Set<string>();
  for (const r of due) {
    const body = r.folder_id !== null && hidden.has(Number(r.folder_id)) ? PROTECTED_BODY : reminderPreview(String(r.body)) || FALLBACK_BODY;
    const message: PushMessage = { title: 'Recordatorio', body, tag: `reminder-${Number(r.note_id)}`, url: '/' };
    const outcomes = await Promise.all(targets.map((t) => send(t, message, keys)));
    outcomes.forEach((outcome, i) => {
      if (outcome === 'gone') gone.add(targets[i].endpoint);
    });
    if (outcomes.includes('ok')) report.delivered += 1;
    else if (outcomes.includes('error')) {
      report.retry += 1;
      await query('UPDATE note_reminders SET sent_at = NULL WHERE note_id = $1', [Number(r.note_id)]);
    }
  }
  for (const endpoint of gone) await query('DELETE FROM push_subscriptions WHERE endpoint = $1', [endpoint]);
  report.dropped = gone.size;
  return report;
}
