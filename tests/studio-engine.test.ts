import { describe, expect, it } from 'vitest';
import { audibleTracks, clipAt, clipEnd, moveClip, nextTakeLabel, placeTake, projectEnd, removeClip, splitClip, volumeGain } from '@/studio/engine/clips';
import { TEST_CLICKS, clickSignal, measureLatency, testDuration, testTimes } from '@/studio/engine/latency';
import { encodeMp3 } from '@/studio/engine/mp3';
import { mixdown } from '@/studio/engine/mix';
import { appendPeaks, concatFloat, floatToInt16, int16ToFloat, peaksOf } from '@/studio/engine/pcm';
import { clockParts, clockText, rulerTicks, viewLength } from '@/studio/engine/timeline';
import { encodeWav } from '@/studio/engine/wav';
import { canRedo, canUndo, commit, redo, startHistory, undo } from '@/studio/history';
import { cleanBpm, cleanName, newProject, type Clip, type Track } from '@/studio/model';

const clip = (id: string, start: number, duration: number, offset = 0): Clip => ({ id, recordingId: 'r-' + id, start, offset, duration, label: 'Toma 1' });
let counter = 0;
const ids = () => `n${(counter += 1)}`;

describe('pcm helpers', () => {
  it('round-trips samples through 16 bits', () => {
    const input = Float32Array.from([0, 0.5, -0.5, 1, -1, 0.123]);
    const back = int16ToFloat(floatToInt16(input));
    input.forEach((v, i) => expect(Math.abs(back[i] - v)).toBeLessThan(1 / 16000));
  });

  it('clips out-of-range samples instead of wrapping', () => {
    expect(Array.from(floatToInt16(Float32Array.from([2, -2])))).toEqual([32767, -32768]);
  });

  it('joins chunks in order', () => {
    const joined = concatFloat([Float32Array.from([1, 2]), Float32Array.from([3]), new Float32Array(0)]);
    expect(Array.from(joined)).toEqual([1, 2, 3]);
  });

  it('builds the same peaks live and at once', () => {
    const samples = new Float32Array(2048);
    for (let i = 0; i < samples.length; i += 1) samples[i] = Math.sin(i / 7) * (i / samples.length);
    const live: number[] = [];
    const carry = { max: 0, count: 0 };
    appendPeaks(live, carry, samples.subarray(0, 700), 512);
    appendPeaks(live, carry, samples.subarray(700), 512);
    expect(live).toEqual(Array.from(peaksOf(samples, 512)));
    expect(live).toHaveLength(4);
  });
});

describe('wav encoding', () => {
  it('writes a 16-bit stereo header and the samples', () => {
    const wav = encodeWav(Float32Array.from([0, 1, -1]), Float32Array.from([0.5, 0, 0]), 44100);
    const view = new DataView(wav);
    const tag = (at: number) => String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));
    expect(tag(0)).toBe('RIFF');
    expect(tag(8)).toBe('WAVE');
    expect(view.getUint16(22, true)).toBe(2);
    expect(view.getUint32(24, true)).toBe(44100);
    expect(view.getUint32(40, true)).toBe(12);
    expect(wav.byteLength).toBe(44 + 12);
    expect(view.getInt16(48, true)).toBe(32767);
    expect(view.getInt16(50, true)).toBe(0);
    expect(view.getInt16(44 + 8, true)).toBe(-32768);
  });
});

describe('mp3 encoding', () => {
  it('produces a stream that starts with an MPEG frame', async () => {
    const rate = 44100;
    const tone = new Float32Array(rate);
    for (let i = 0; i < tone.length; i += 1) tone[i] = 0.4 * Math.sin((2 * Math.PI * 440 * i) / rate);
    const seen: number[] = [];
    const bytes = await encodeMp3(tone, tone, rate, (f) => seen.push(f));
    expect(bytes).not.toBeNull();
    expect(bytes!.length).toBeGreaterThan(4000);
    expect(bytes![0]).toBe(0xff);
    expect(bytes![1] & 0xe0).toBe(0xe0);
    expect(seen[seen.length - 1]).toBe(1);
  });

  it('stops when asked to', async () => {
    const silence = new Float32Array(44100 * 3);
    expect(await encodeMp3(silence, silence, 44100, undefined, () => true)).toBeNull();
  });
});

describe('mixing', () => {
  const source = (value: number, length: number, sampleRate = 100) => ({ samples: new Float32Array(length).fill(value), sampleRate });

  it('adds the tracks at their place and gain', async () => {
    const mixed = await mixdown(
      [
        { gain: 1, audible: true, clips: [{ source: source(0.2, 200), start: 0, offset: 0, duration: 2 }] },
        { gain: 0.5, audible: true, clips: [{ source: source(0.4, 200), start: 1, offset: 0, duration: 1 }] },
      ],
      100,
      3,
    );
    expect(mixed).not.toBeNull();
    expect(mixed![50]).toBeCloseTo(0.2, 3);
    expect(mixed![150]).toBeCloseTo(0.4, 3);
    expect(mixed![250]).toBe(0);
  });

  it('leaves out silenced tracks', async () => {
    const mixed = await mixdown([{ gain: 1, audible: false, clips: [{ source: source(0.5, 100), start: 0, offset: 0, duration: 1 }] }], 100, 1);
    expect(Math.max(...mixed!)).toBe(0);
  });

  it('starts reading the recording at the clip offset', async () => {
    const samples = Float32Array.from({ length: 400 }, (_, i) => (i < 200 ? 0.1 : 0.3));
    const mixed = await mixdown([{ gain: 1, audible: true, clips: [{ source: { samples, sampleRate: 100 }, start: 0, offset: 2, duration: 1 }] }], 100, 1);
    expect(mixed![50]).toBeCloseTo(0.3, 3);
  });

  it('fades the edges of each clip so cuts do not click', async () => {
    const mixed = await mixdown([{ gain: 1, audible: true, clips: [{ source: source(0.5, 48000, 48000), start: 0, offset: 0, duration: 1 }] }], 48000, 1);
    expect(mixed![0]).toBeLessThan(0.01);
    expect(mixed![24000]).toBeCloseTo(0.5, 3);
    expect(mixed![47999]).toBeLessThan(0.01);
  });

  it('keeps the sum under full scale', async () => {
    const mixed = await mixdown(
      [
        { gain: 1, audible: true, clips: [{ source: source(0.9, 100), start: 0, offset: 0, duration: 1 }] },
        { gain: 1, audible: true, clips: [{ source: source(0.9, 100), start: 0, offset: 0, duration: 1 }] },
      ],
      100,
      1,
    );
    expect(Math.max(...mixed!.map(Math.abs))).toBeLessThanOrEqual(0.97 + 1e-6);
  });

  it('resamples a recording made at another rate', async () => {
    const mixed = await mixdown([{ gain: 1, audible: true, clips: [{ source: source(0.25, 50, 50), start: 0, offset: 0, duration: 1 }] }], 100, 1);
    expect(mixed![50]).toBeCloseTo(0.25, 3);
  });

  it('can be cancelled', async () => {
    expect(await mixdown([{ gain: 1, audible: true, clips: [{ source: source(0.2, 100), start: 0, offset: 0, duration: 1 }] }], 100, 1, undefined, () => true)).toBeNull();
  });
});

describe('takes on a track', () => {
  it('lets a new take replace what it covers', () => {
    const next = placeTake([clip('a', 0, 10)], clip('t', 3, 4), ids);
    expect(next.map((c) => [c.id === 'a' ? 'a' : c.id === 't' ? 't' : 'tail', c.start, c.duration, c.offset])).toEqual([
      ['a', 0, 3, 0],
      ['t', 3, 4, 0],
      ['tail', 7, 3, 7],
    ]);
  });

  it('drops a clip that is fully covered', () => {
    expect(placeTake([clip('a', 2, 2)], clip('t', 1, 5), ids).map((c) => c.id)).toEqual(['t']);
  });

  it('trims the end of an earlier clip and the start of a later one', () => {
    const next = placeTake([clip('a', 0, 5), clip('b', 8, 5)], clip('t', 4, 6), ids);
    expect(next.map((c) => [c.id, c.start, c.duration, c.offset])).toEqual([
      ['a', 0, 4, 0],
      ['t', 4, 6, 0],
      ['b', 10, 3, 2],
    ]);
  });

  it('leaves clips that do not touch alone', () => {
    const before = [clip('a', 0, 2), clip('b', 9, 2)];
    expect(placeTake(before, clip('t', 3, 4), ids)).toHaveLength(3);
  });
});

describe('editing clips', () => {
  it('splits at the playhead and keeps the audio continuous', () => {
    const next = splitClip([clip('a', 2, 6, 1)], 'a', 5, ids);
    expect(next.map((c) => [c.start, c.duration, c.offset])).toEqual([
      [2, 3, 1],
      [5, 3, 4],
    ]);
    expect(next[0].id).toBe('a');
    expect(next[1].id).not.toBe('a');
  });

  it('refuses to split at the edges', () => {
    const before = [clip('a', 2, 6)];
    expect(splitClip(before, 'a', 2.01, ids)).toBe(before);
    expect(splitClip(before, 'a', 9, ids)).toBe(before);
    expect(splitClip(before, 'zzz', 4, ids)).toBe(before);
  });

  it('moves a clip and never before zero', () => {
    expect(moveClip([clip('a', 4, 2)], 'a', -3, ids)[0].start).toBe(0);
    expect(moveClip([clip('a', 4, 2)], 'a', 9.5, ids)[0].start).toBe(9.5);
  });

  it('removes a clip and finds the clip under a time', () => {
    const all = [clip('a', 0, 2), clip('b', 3, 2)];
    expect(removeClip(all, 'a').map((c) => c.id)).toEqual(['b']);
    expect(clipAt(all, 3.5)?.id).toBe('b');
    expect(clipAt(all, 2.5)).toBeNull();
    expect(clipEnd(all[1])).toBe(5);
  });

  it('numbers the takes of a track', () => {
    const track: Track = { id: 't', name: 'Voz', volume: 70, muted: false, solo: false, clips: [{ ...clip('a', 0, 1), label: 'Toma 2' }, { ...clip('b', 2, 1), label: 'Parte' }] };
    expect(nextTakeLabel(track)).toBe('Toma 3');
    expect(nextTakeLabel({ ...track, clips: [] })).toBe('Toma 1');
  });

  it('finds the end of the project', () => {
    const p = newProject(1);
    p.tracks[0].clips = [clip('a', 1, 4)];
    p.tracks[2].clips = [clip('b', 10, 2.5)];
    expect(projectEnd(p.tracks)).toBe(12.5);
    expect(projectEnd([])).toBe(0);
  });
});

describe('what is heard', () => {
  it('silences muted tracks', () => {
    expect(audibleTracks([{ muted: false, solo: false }, { muted: true, solo: false }])).toEqual([true, false]);
  });

  it('plays only the soloed tracks when there are any', () => {
    expect(audibleTracks([{ muted: false, solo: false }, { muted: true, solo: true }, { muted: false, solo: true }])).toEqual([false, true, true]);
  });

  it('keeps 70 at unity and 0 silent', () => {
    expect(volumeGain(70)).toBeCloseTo(1, 6);
    expect(volumeGain(0)).toBe(0);
    expect(volumeGain(35)).toBeLessThan(volumeGain(70));
    expect(volumeGain(500)).toBe(volumeGain(100));
  });
});

describe('undo and redo', () => {
  it('walks back and forth', () => {
    let h = startHistory('a');
    h = commit(h, 'b');
    h = commit(h, 'c');
    expect(canUndo(h)).toBe(true);
    h = undo(h);
    expect(h.present).toBe('b');
    h = undo(h);
    expect(h.present).toBe('a');
    expect(undo(h)).toBe(h);
    h = redo(h);
    expect(h.present).toBe('b');
    expect(canRedo(h)).toBe(true);
    h = commit(h, 'd');
    expect(canRedo(h)).toBe(false);
  });

  it('ignores a commit that changes nothing', () => {
    const h = startHistory({ a: 1 });
    expect(commit(h, h.present)).toBe(h);
  });
});

describe('timeline helpers', () => {
  it('shows minutes, seconds and tenths', () => {
    expect(clockParts(72.46)).toEqual({ main: '1:12', tenth: '4' });
    expect(clockParts(-5)).toEqual({ main: '0:00', tenth: '0' });
    expect(clockText(184)).toBe('3:04');
  });

  it('spaces the ruler by what fits', () => {
    expect(rulerTicks(28, 100).slice(0, 2).map((t) => t.label)).toEqual(['0:05', '0:10']);
    expect(rulerTicks(4, 600)[0].label).toBe('0:30');
  });

  it('always leaves room after the last take', () => {
    expect(viewLength(0, 0)).toBe(90);
    expect(viewLength(200, 0)).toBe(220);
    expect(viewLength(10, 400)).toBe(420);
  });
});

describe('project data', () => {
  it('starts with the five tracks', () => {
    const p = newProject(3);
    expect(p.tracks.map((t) => t.name)).toEqual(['Guitarra', '2da guitarra', 'Voz principal', 'Coros', 'Percusión']);
    expect(p.number).toBe(3);
    expect(new Set(p.tracks.map((t) => t.id)).size).toBe(5);
  });

  it('keeps the tempo and names sane', () => {
    expect(cleanBpm(500)).toBe(240);
    expect(cleanBpm(10)).toBe(40);
    expect(cleanBpm('abc')).toBe(96);
    expect(cleanBpm('120.4')).toBe(120);
    expect(cleanName('   ', 'Sin título')).toBe('Sin título');
    expect(cleanName('  Cielo   de  invierno ', 'x')).toBe('Cielo de invierno');
  });
});

describe('delay measurement', () => {
  const rate = 48000;

  function recording(delay: number, noise: number, seed = 5) {
    const out = new Float32Array(Math.round(rate * testDuration()));
    let s = seed;
    for (let i = 0; i < out.length; i += 1) {
      s = (s * 9301 + 49297) % 233280;
      out[i] = (s / 233280 - 0.5) * noise;
    }
    const click = clickSignal(rate);
    for (const t of testTimes()) {
      const at = Math.round((t + delay) * rate);
      for (let i = 0; i < click.length && at + i < out.length; i += 1) out[at + i] += click[i] * 0.6;
    }
    return out;
  }

  it('finds the round trip of every click', () => {
    const result = measureLatency(recording(0.045, 0.004), rate, testTimes());
    expect(result).not.toBeNull();
    expect(result!.hits).toBe(TEST_CLICKS);
    expect(result!.seconds).toBeCloseTo(0.045, 2);
  });

  it('works with a long delay', () => {
    const result = measureLatency(recording(0.21, 0.004), rate, testTimes());
    expect(result!.seconds).toBeCloseTo(0.21, 2);
  });

  it('returns nothing when no click comes back', () => {
    expect(measureLatency(recording(0.045, 0.004).map(() => 0.001), rate, testTimes())).toBeNull();
  });

  it('ignores a single stray noise', () => {
    const quiet = new Float32Array(Math.round(rate * testDuration()));
    quiet[Math.round(rate * 0.5)] = 0.9;
    quiet[Math.round(rate * 0.5) + 1] = -0.9;
    expect(measureLatency(quiet, rate, testTimes())).toBeNull();
  });
});
