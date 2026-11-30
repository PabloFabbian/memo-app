import type { GcalAccess, GcalErrorCode, GcalIssue, GcalSyncReportDto } from '../types';

export const ERROR_TEXT: Record<GcalErrorCode, string> = {
  network: 'No pude conectar con Google. Se reintenta solo.',
  auth: 'Google rechazó la clave. Revisá GOOGLE_SERVICE_ACCOUNT_JSON en Vercel.',
  api_disabled: 'Falta activar Google Calendar API en tu proyecto de Google Cloud.',
  not_found: 'No encuentro ese calendario. Compartilo con la cuenta de servicio y revisá GOOGLE_CALENDAR_ID.',
  read_only: 'La cuenta de servicio solo puede ver el calendario. Dale permiso para hacer cambios en los eventos.',
  rate_limit: 'Google pidió esperar un momento. Se reintenta solo.',
  google_down: 'Google Calendar no responde por ahora. Se reintenta solo.',
  unknown: 'Algo falló al sincronizar. Probá de nuevo en un rato.',
};

export const ISSUE_TEXT: Record<GcalIssue, string> = {
  missing: 'Todavía no cargaste las claves de Google en Vercel.',
  bad_key: 'No puedo leer GOOGLE_SERVICE_ACCOUNT_JSON. Pegá el contenido completo del archivo JSON.',
  missing_calendar: 'Falta GOOGLE_CALENDAR_ID: poné el correo del calendario que querés usar.',
};

export const ACCESS_TEXT: Record<GcalAccess, string> = {
  owner: 'puede editar',
  writer: 'puede editar',
  reader: 'solo lectura',
  freeBusyReader: 'solo ve libre u ocupado',
};

export function agoLabel(iso: string | null, now: Date): string {
  if (!iso) return 'todavía no';
  const seconds = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 1000));
  if (seconds < 90) return 'recién';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  return `hace ${Math.round(hours / 24)} d`;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function reportText(r: GcalSyncReportDto): string {
  if (r.error) return ERROR_TEXT[r.error];
  if (!r.ran) return 'Ya hay una sincronización en curso.';
  const parts: string[] = [];
  if (r.created > 0) parts.push(`${count(r.created, 'enviado', 'enviados')}`);
  if (r.updated > 0) parts.push(`${count(r.updated, 'actualizado', 'actualizados')}`);
  if (r.removed > 0) parts.push(`${count(r.removed, 'borrado', 'borrados')}`);
  if (r.applied > 0) parts.push(`${count(r.applied, 'cambio traído de Google', 'cambios traídos de Google')}`);
  if (r.skipped > 0) parts.push(`${count(r.skipped, 'evento rechazado por Google', 'eventos rechazados por Google')}`);
  return parts.length > 0 ? `Sincronizado: ${parts.join(', ')}.` : 'Todo al día.';
}
