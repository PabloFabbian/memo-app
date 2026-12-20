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

const cache = new Map<string, Blob>();

export function audioFileName(label: string, mime: string): string {
  const base = label.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Canción';
  const kind = mime.split(';')[0].trim().toLowerCase();
  const ext = EXTENSIONS[kind] ?? (kind.startsWith('audio/') ? kind.slice(6).replace(/^x-/, '') : 'audio');
  return `${base}.${ext}`;
}

async function load(url: string): Promise<Blob> {
  const hit = cache.get(url);
  if (hit) return hit;
  const res = await fetch(url, { credentials: 'same-origin' });
  if (!res.ok) throw new Error('audio');
  const blob = await res.blob();
  cache.clear();
  cache.set(url, blob);
  return blob;
}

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
  const href = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = href;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10000);
  return 'saved';
}
