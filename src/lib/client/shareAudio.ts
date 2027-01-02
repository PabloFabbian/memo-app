import { transcodeToMp3 } from './mp3';

const EXTENSIONS: Record<string, string> = {
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/aac': 'aac',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/wave': 'wav',
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/flac': 'flac',
};

export type ShareResult = 'shared' | 'saved' | 'cancelled' | 'retry';

const PLAYABLE = new Set(['audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac', 'audio/amr', 'audio/3gpp']);

export const needsConversion = (mime: string): boolean => !PLAYABLE.has(mime.split(';')[0].trim().toLowerCase());

const cache = new Map<string, Blob>();

export function audioFileName(label: string, mime: string): string {
  const base = label.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Canción';
  const kind = mime.split(';')[0].trim().toLowerCase();
  const ext = EXTENSIONS[kind] ?? (kind.startsWith('audio/') ? kind.slice(6).replace(/^x-/, '') : 'audio');
  return `${base}.${ext}`;
}

export async function fetchWhole(url: string, request: typeof fetch = fetch): Promise<Blob> {
  const first = await request(url, { credentials: 'same-origin' });
  if (!first.ok) throw new Error('audio');
  const type = first.headers.get('content-type') ?? '';
  const parts = [await first.blob()];
  const total = Number(/\/(\d+)\s*$/.exec(first.headers.get('content-range') ?? '')?.[1] ?? 0);
  let have = parts[0].size;
  while (first.status === 206 && have < total) {
    const next = await request(url, { credentials: 'same-origin', headers: { range: `bytes=${have}-` } });
    if (next.status !== 206 && next.status !== 200) throw new Error('audio');
    const part = await next.blob();
    if (part.size === 0) throw new Error('audio');
    parts.push(part);
    have += part.size;
    if (next.status === 200) break;
  }
  if (total > 0 && first.status === 206 && have !== total) throw new Error('audio');
  return new Blob(parts, { type });
}

async function load(url: string): Promise<Blob> {
  const hit = cache.get(url);
  if (hit) return hit;
  const original = await fetchWhole(url);
  const blob = needsConversion(original.type) ? await transcodeToMp3(original) : original;
  cache.clear();
  cache.set(url, blob);
  return blob;
}

export const ARTIST = 'Pablo Fabbian';

export function songFileName(title: string, mime: string, take?: string): string {
  const name = (title.trim() || 'Canción').toLocaleUpperCase('es-AR');
  return audioFileName(`${name}${take ? ` (${take})` : ''} - ${ARTIST}`, mime);
}

function save(file: File) {
  const href = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = href;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10000);
}

export async function downloadSong(url: string, title: string, take?: string): Promise<void> {
  const blob = await fetchWhole(url);
  save(new File([blob], songFileName(title, blob.type, take), { type: blob.type }));
}

export const onDesktop = (): boolean => typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

export async function shareAudio(url: string, label: string): Promise<ShareResult> {
  const blob = await load(url);
  const file = new File([blob], audioFileName(label, blob.type), { type: blob.type });
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: label });
      return 'shared';
    } catch (error) {
      const name = error instanceof DOMException ? error.name : '';
      if (name === 'AbortError') return 'cancelled';
      if (name === 'NotAllowedError') return 'retry';
      throw error;
    }
  }
  save(file);
  return 'saved';
}
