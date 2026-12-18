import type { Track } from '../model';
import { audibleTracks, clipEnd, volumeGain } from './clips';
import { beatSeconds } from './timeline';

export interface Loop {
  start: number;
  end: number;
}

export interface PlayRequest {
  tracks: Track[];
  bpm: number;
  from: number;
  countIn: number;
  metronome: boolean;
  skip: string | null;
  loop: Loop | null;
  lead: number;
}

interface Pass {
  start: number;
  end: number;
  when: number;
  nextBeat: number;
}

const FADE = 0.004;
const LOOKAHEAD = 0.3;
const TICK_MS = 25;
const BAR = 4;
const MIN_LOOP = 0.25;

export const heardTime = (ctx: AudioContext): number => ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0);

export class Transport {
  playing = false;
  private master: GainNode | null = null;
  private gains = new Map<string, GainNode>();
  private sources: AudioScheduledSourceNode[] = [];
  private passes: Pass[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private clicks: { normal: AudioBuffer; accent: AudioBuffer } | null = null;
  private metronome = false;
  private beat = 0.625;
  private loop: Loop | null = null;
  private tracks: Track[] = [];
  private skip: string | null = null;
  private countBeats = 0;
  private resting = 0;

  constructor(
    private ctx: AudioContext,
    private buffers: (recordingId: string) => AudioBuffer | undefined,
  ) {}

  start(request: PlayRequest): number {
    this.halt(true);
    const ctx = this.ctx;
    this.beat = beatSeconds(request.bpm);
    this.metronome = request.metronome;
    this.tracks = request.tracks;
    this.skip = request.skip;
    this.countBeats = request.countIn;
    this.loop = request.loop && request.loop.end - request.loop.start >= MIN_LOOP ? request.loop : null;
    const playStart = ctx.currentTime + request.lead + request.countIn * this.beat;
    const from = this.loop && (request.from < this.loop.start || request.from >= this.loop.end) ? this.loop.start : request.from;

    const master = ctx.createGain();
    master.connect(ctx.destination);
    this.master = master;
    const flags = audibleTracks(request.tracks);
    request.tracks.forEach((track, i) => {
      const gain = ctx.createGain();
      gain.gain.value = flags[i] ? volumeGain(track.volume) : 0;
      gain.connect(master);
      this.gains.set(track.id, gain);
    });

    const first: Pass = { start: from, end: this.loop ? this.loop.end : Infinity, when: playStart, nextBeat: this.firstBeat(from) };
    this.passes = [first];
    this.place(first);
    for (let i = 0; i < request.countIn; i += 1) this.click(playStart - (request.countIn - i) * this.beat, i === 0);
    this.playing = true;
    this.resting = from;
    this.timer = setInterval(() => this.tick(), TICK_MS);
    this.tick();
    return playStart;
  }

  stop(): number {
    const at = this.position();
    this.halt(false);
    this.resting = at;
    return at;
  }

  position(): number {
    if (!this.playing || this.passes.length === 0) return this.resting;
    const now = heardTime(this.ctx);
    const first = this.passes[0];
    if (now <= first.when) return first.start;
    for (let i = this.passes.length - 1; i >= 0; i -= 1) {
      const pass = this.passes[i];
      if (now >= pass.when) return Math.min(pass.end, pass.start + (now - pass.when));
    }
    return first.start;
  }

  countBeat(): number | null {
    if (!this.playing || this.countBeats === 0 || this.passes.length === 0) return null;
    const now = heardTime(this.ctx);
    const first = this.passes[0];
    if (now >= first.when) return null;
    const begin = first.when - this.countBeats * this.beat;
    return Math.min(this.countBeats, Math.max(1, Math.floor((now - begin) / this.beat) + 1));
  }

  setMix(tracks: Track[]): void {
    if (!this.playing) return;
    const flags = audibleTracks(tracks);
    const now = this.ctx.currentTime;
    tracks.forEach((track, i) => this.gains.get(track.id)?.gain.setTargetAtTime(flags[i] ? volumeGain(track.volume) : 0, now, 0.012));
  }

  setMetronome(on: boolean): void {
    this.metronome = on;
  }

  private firstBeat(position: number): number {
    return Math.ceil(position / this.beat - 1e-6);
  }

  private tick(): void {
    if (!this.playing) return;
    const now = this.ctx.currentTime;
    const loop = this.loop;
    if (loop) {
      let last = this.passes[this.passes.length - 1];
      while (last.when + (last.end - last.start) < now + LOOKAHEAD + 0.4) {
        const next: Pass = { start: loop.start, end: loop.end, when: last.when + (last.end - last.start), nextBeat: this.firstBeat(loop.start) };
        this.passes.push(next);
        this.place(next);
        last = next;
      }
    }
    for (const pass of this.passes) this.beats(pass, now + LOOKAHEAD);
    while (this.passes.length > 2 && this.passes[1].when < now - 1) this.passes.shift();
  }

  private beats(pass: Pass, until: number): void {
    for (;;) {
      const at0 = pass.nextBeat * this.beat;
      if (at0 >= pass.end - 1e-6) return;
      const at = pass.when + (at0 - pass.start);
      if (at > until) return;
      if (this.metronome && at >= this.ctx.currentTime) this.click(at, pass.nextBeat % BAR === 0);
      pass.nextBeat += 1;
    }
  }

  private place(pass: Pass): void {
    const ctx = this.ctx;
    for (const track of this.tracks) {
      if (track.id === this.skip) continue;
      const out = this.gains.get(track.id);
      if (!out) continue;
      for (const clip of track.clips) {
        const buffer = this.buffers(clip.recordingId);
        if (!buffer) continue;
        const s = Math.max(clip.start, pass.start);
        const e = Math.min(clipEnd(clip), pass.end);
        if (e - s < 0.005) continue;
        const at = pass.when + (s - pass.start);
        if (at + (e - s) < ctx.currentTime) continue;
        const length = e - s;
        const fade = Math.min(FADE, length / 2);
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        const envelope = ctx.createGain();
        envelope.gain.setValueAtTime(0, at);
        envelope.gain.linearRampToValueAtTime(1, at + fade);
        envelope.gain.setValueAtTime(1, at + length - fade);
        envelope.gain.linearRampToValueAtTime(0, at + length);
        source.connect(envelope);
        envelope.connect(out);
        source.start(at, clip.offset + (s - clip.start), length);
        this.track(source);
      }
    }
  }

  private click(at: number, accent: boolean): void {
    const master = this.master;
    if (!master) return;
    const clicks = this.clickBuffers();
    const source = this.ctx.createBufferSource();
    source.buffer = accent ? clicks.accent : clicks.normal;
    const level = this.ctx.createGain();
    level.gain.value = 0.55;
    source.connect(level);
    level.connect(master);
    source.start(Math.max(at, this.ctx.currentTime));
    this.track(source);
  }

  private track(source: AudioScheduledSourceNode): void {
    this.sources.push(source);
    source.onended = () => {
      const at = this.sources.indexOf(source);
      if (at >= 0) this.sources.splice(at, 1);
      source.disconnect();
    };
  }

  private clickBuffers(): { normal: AudioBuffer; accent: AudioBuffer } {
    if (this.clicks) return this.clicks;
    const rate = this.ctx.sampleRate;
    const make = (frequency: number, level: number): AudioBuffer => {
      const length = Math.round(rate * 0.03);
      const buffer = this.ctx.createBuffer(1, length, rate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) {
        const t = i / rate;
        data[i] = level * Math.sin(2 * Math.PI * frequency * t) * Math.exp(-t / 0.006);
      }
      return buffer;
    };
    this.clicks = { normal: make(1000, 0.7), accent: make(1500, 1) };
    return this.clicks;
  }

  private halt(immediate: boolean): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.playing = false;
    this.passes = [];
    this.gains.clear();
    const master = this.master;
    const sources = this.sources;
    this.master = null;
    this.sources = [];
    if (!master) return;
    const release = () => {
      for (const source of sources) {
        try {
          source.stop();
        } catch {}
      }
      master.disconnect();
    };
    if (immediate) {
      release();
      return;
    }
    master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.01);
    setTimeout(release, 90);
  }
}
