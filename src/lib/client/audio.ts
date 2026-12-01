import { AUDIO_MAX_COUNT } from '../audios';
import { AUDIO_MAX_LABEL } from '../song';
import { ApiError, NetworkError } from './api';

export const megabytes = (bytes: number) => (bytes < 1048576 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1048576).toLocaleString('es-AR', { maximumFractionDigits: 1 })} MB`);

export function durationOf(url: string): Promise<number | null> {
  return new Promise((resolve) => {
    const probe = new Audio();
    const finish = (value: number | null) => {
      clearTimeout(timer);
      probe.removeAttribute('src');
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), 3000);
    probe.preload = 'metadata';
    probe.onloadedmetadata = () => finish(Number.isFinite(probe.duration) && probe.duration > 0 ? Math.round(probe.duration) : null);
    probe.onerror = () => finish(null);
    probe.src = url;
  });
}

export function audioFailure(e: unknown, fallback: string): string {
  if (e instanceof NetworkError) return 'Sin conexión. Probá de nuevo cuando vuelva.';
  if (e instanceof ApiError) {
    if (e.status === 413 || e.code === 'too_large') return `El audio supera ${AUDIO_MAX_LABEL}.`;
    if (e.status === 409) return `Una canción puede tener hasta ${AUDIO_MAX_COUNT} audios.`;
    if (e.code === 'locked') return 'La carpeta está bloqueada.';
    if (e.code === 'not_found') return 'La canción ya no existe.';
  }
  return fallback;
}
