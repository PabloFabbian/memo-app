import { SONG_MAX } from './song';

const EXTENSIONS: Record<string, string> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  webm: 'audio/webm',
  flac: 'audio/flac',
  amr: 'audio/amr',
  '3gp': 'audio/3gpp',
  mp4: 'audio/mp4',
};

export const AUDIO_ACCEPT = ['audio/*', ...Object.keys(EXTENSIONS).map((e) => `.${e}`)].join(',');

export function audioTypeOf(file: { name: string; type: string }): string | null {
  const declared = file.type.split(';')[0].trim().toLowerCase();
  if (declared.startsWith('audio/') || declared === 'video/webm' || declared === 'video/mp4' || declared === 'application/ogg') return declared;
  return EXTENSIONS[file.name.split('.').pop()?.toLowerCase() ?? ''] ?? null;
}

export function titleFromFileName(name: string): string {
  const base = name.replace(/^.*[\\/]/, '').replace(/\.[A-Za-z0-9]{1,5}$/, '');
  return base.replace(/[_\s]+/g, ' ').trim().slice(0, SONG_MAX.title).trim();
}

export function partCount(size: number, partBytes: number): number {
  return Math.max(1, Math.ceil(size / partBytes));
}
