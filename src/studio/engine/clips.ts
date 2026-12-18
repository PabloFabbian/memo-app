import { newId, type Clip, type Track } from '../model';

export const MIN_CLIP = 0.02;

export const clipEnd = (clip: Clip): number => clip.start + clip.duration;

const byStart = (a: Clip, b: Clip) => a.start - b.start;

export function trackEnd(track: Track): number {
  let end = 0;
  for (const clip of track.clips) end = Math.max(end, clipEnd(clip));
  return end;
}

export function projectEnd(tracks: Track[]): number {
  let end = 0;
  for (const track of tracks) end = Math.max(end, trackEnd(track));
  return end;
}

export function placeTake(clips: Clip[], take: Clip, makeId: () => string = newId): Clip[] {
  const a = take.start;
  const b = clipEnd(take);
  const out: Clip[] = [];
  for (const clip of clips) {
    const s = clip.start;
    const e = clipEnd(clip);
    if (e <= a || s >= b) {
      out.push(clip);
      continue;
    }
    if (s < a && a - s >= MIN_CLIP) out.push({ ...clip, duration: a - s });
    if (e > b && e - b >= MIN_CLIP) {
      const headKept = s < a && a - s >= MIN_CLIP;
      out.push({ ...clip, id: headKept ? makeId() : clip.id, start: b, offset: clip.offset + (b - s), duration: e - b });
    }
  }
  out.push(take);
  return out.sort(byStart);
}

export function splitClip(clips: Clip[], id: string, at: number, makeId: () => string = newId): Clip[] {
  const target = clips.find((c) => c.id === id);
  if (!target) return clips;
  const end = clipEnd(target);
  if (at <= target.start + MIN_CLIP || at >= end - MIN_CLIP) return clips;
  const head: Clip = { ...target, duration: at - target.start };
  const tail: Clip = { ...target, id: makeId(), start: at, offset: target.offset + (at - target.start), duration: end - at };
  return clips.flatMap((c) => (c.id === id ? [head, tail] : [c])).sort(byStart);
}

export function moveClip(clips: Clip[], id: string, start: number, makeId: () => string = newId): Clip[] {
  const target = clips.find((c) => c.id === id);
  if (!target) return clips;
  const moved: Clip = { ...target, start: Math.max(0, start) };
  return placeTake(
    clips.filter((c) => c.id !== id),
    moved,
    makeId,
  );
}

export const removeClip = (clips: Clip[], id: string): Clip[] => clips.filter((c) => c.id !== id);

export function clipAt(clips: Clip[], time: number): Clip | null {
  for (const clip of clips) if (time >= clip.start && time < clipEnd(clip)) return clip;
  return null;
}

export function nextTakeLabel(track: Track): string {
  let top = 0;
  for (const clip of track.clips) {
    const m = clip.label.match(/^Toma (\d+)$/);
    if (m) top = Math.max(top, Number(m[1]));
  }
  return `Toma ${top + 1}`;
}

export function audibleTracks(tracks: Pick<Track, 'muted' | 'solo'>[]): boolean[] {
  const anySolo = tracks.some((t) => t.solo);
  return tracks.map((t) => (anySolo ? t.solo : !t.muted));
}

export function volumeGain(volume: number): number {
  const v = Math.max(0, Math.min(100, volume));
  return Math.pow(v / 70, 1.6);
}
