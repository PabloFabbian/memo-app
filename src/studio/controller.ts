import { Capture } from './engine/capture';
import { audibleTracks, clipAt, clipEnd, moveClip, nextTakeLabel, placeTake, projectEnd, removeClip, splitClip, volumeGain } from './engine/clips';
import { encodeMp3 } from './engine/mp3';
import { mixdown, type MixTrack } from './engine/mix';
import { PEAK_BUCKET, int16ToFloat } from './engine/pcm';
import { DEFAULT_PPS, clampPps } from './engine/timeline';
import { Transport, type Loop } from './engine/transport';
import { encodeWav } from './engine/wav';
import { canRedo, canUndo, commit, redo, replace, startHistory, undo, type History } from './history';
import { DEFAULT_NAME, TRACK_MAX, cleanBpm, cleanName, newId, newTrack, type Clip, type Project, type RecordingInfo, type Track } from './model';
import type { MicState, StudioSession } from './session';
import * as store from './store';

export type Phase = 'idle' | 'playing' | 'recording' | 'saving';
export type ExportFormat = 'mp3' | 'wav';

export interface Selection {
  trackId: string;
  clipId: string;
}

export interface EditorSnapshot {
  project: Project;
  infos: ReadonlyMap<string, RecordingInfo>;
  phase: Phase;
  armedId: string | null;
  selected: Selection | null;
  position: number;
  loop: Loop | null;
  pps: number;
  canUndo: boolean;
  canRedo: boolean;
  notice: string | null;
  loaded: boolean;
  failed: boolean;
}

interface ActiveTake {
  trackId: string;
  from: number;
  capture: Capture;
  latency: number;
}

export interface MixResult {
  blob: Blob;
  seconds: number;
}

export const COUNT_BEATS = 4;
const LEAD = 0.12;
const MIN_TAKE = 0.25;
const NOTICE_MS = 4500;
const SAVE_MS = 500;
const END_GRACE = 0.3;
const MP3_MAX_RATE = 48000;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function micMessage(state: MicState): string {
  if (state === 'denied') return 'El navegador bloqueó el micrófono. Permitilo desde el candado de la barra de direcciones.';
  if (state === 'missing') return 'No encontramos ningún micrófono conectado.';
  if (state === 'unsupported') return 'Este navegador no puede grabar. Probá con Chrome.';
  return 'No se pudo usar el micrófono. Revisá que otra app no lo esté usando.';
}

function carryMix(current: Project, target: Project): Project {
  return {
    ...target,
    name: current.name,
    bpm: current.bpm,
    memoNoteId: current.memoNoteId,
    memoTitle: current.memoTitle,
    tracks: target.tracks.map((track) => {
      const live = current.tracks.find((t) => t.id === track.id);
      return live ? { ...track, name: live.name, volume: live.volume, muted: live.muted, solo: live.solo } : track;
    }),
  };
}

export class EditorController {
  private listeners = new Set<() => void>();
  private history: History<Project>;
  private infos = new Map<string, RecordingInfo>();
  private buffers = new Map<string, AudioBuffer>();
  private transport: Transport | null = null;
  private take: ActiveTake | null = null;
  private phase: Phase = 'idle';
  private armedId: string | null;
  private selected: Selection | null = null;
  private rest = 0;
  private loop: Loop | null = null;
  private pps = DEFAULT_PPS;
  private notice: string | null = null;
  private noticeTimer: ReturnType<typeof setTimeout> | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private watchTimer: ReturnType<typeof setInterval> | null = null;
  private working = false;
  private disposed = false;
  private saved: Project;
  private snap: EditorSnapshot;

  constructor(
    private session: StudioSession,
    project: Project,
    infos: RecordingInfo[],
  ) {
    this.history = startHistory(project);
    this.saved = project;
    this.infos = new Map(infos.map((i) => [i.id, i]));
    this.armedId = project.tracks[0]?.id ?? null;
    this.snap = this.build();
  }

  static async open(session: StudioSession, id: string): Promise<EditorController | null> {
    const project = await store.getProject(id);
    if (!project) return null;
    const infos = await store.getRecordingInfos(id);
    const used = new Set(project.tracks.flatMap((t) => t.clips.map((c) => c.recordingId)));
    const stale = infos.filter((i) => !used.has(i.id)).map((i) => i.id);
    if (stale.length > 0) void store.dropRecordings(stale).catch(() => undefined);
    return new EditorController(
      session,
      project,
      infos.filter((i) => used.has(i.id)),
    );
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  snapshot = (): EditorSnapshot => this.snap;

  get project(): Project {
    return this.history.present;
  }

  private build(): EditorSnapshot {
    return {
      project: this.history.present,
      infos: this.infos,
      phase: this.phase,
      armedId: this.armedId,
      selected: this.selected,
      position: this.rest,
      loop: this.loop,
      pps: this.pps,
      canUndo: canUndo(this.history),
      canRedo: canRedo(this.history),
      notice: this.notice,
      loaded: true,
      failed: false,
    };
  }

  private emit(): void {
    if (this.disposed) return;
    this.snap = this.build();
    this.listeners.forEach((listener) => listener());
  }

  notify(text: string): void {
    this.notice = text;
    if (this.noticeTimer) clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => {
      this.notice = null;
      this.emit();
    }, NOTICE_MS);
    this.emit();
  }

  position(): number {
    return (this.phase === 'playing' || this.phase === 'recording') && this.transport ? this.transport.position() : this.rest;
  }

  countBeat(): number | null {
    return this.phase === 'recording' && this.transport ? this.transport.countBeat() : null;
  }

  live(): { trackId: string; from: number; peaks: readonly number[] } | null {
    return this.take ? { trackId: this.take.trackId, from: this.take.from, peaks: this.take.capture.peaks } : null;
  }

  level(): number {
    return this.session.level();
  }

  private transportFor(ctx: AudioContext): Transport {
    if (!this.transport) this.transport = new Transport(ctx, (id) => this.buffers.get(id));
    return this.transport;
  }

  private makeBuffer(ctx: AudioContext, rate: number, pcm: Int16Array): AudioBuffer {
    const buffer = ctx.createBuffer(1, Math.max(1, pcm.length), rate);
    buffer.copyToChannel(int16ToFloat(pcm), 0);
    return buffer;
  }

  private async loadBuffers(): Promise<void> {
    const ctx = this.session.context();
    for (const track of this.project.tracks) {
      for (const clip of track.clips) {
        if (this.buffers.has(clip.recordingId)) continue;
        const info = this.infos.get(clip.recordingId);
        const pcm = info ? await store.getPcm(clip.recordingId) : null;
        if (info && pcm) this.buffers.set(clip.recordingId, this.makeBuffer(ctx, info.sampleRate, pcm));
      }
    }
  }

  private changed(next: Project, undoable: boolean): void {
    const stamped = { ...next, updatedAt: Date.now() };
    this.history = undoable ? commit(this.history, stamped) : replace(this.history, stamped);
    this.queueSave();
    this.emit();
  }

  private queueSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => void this.flush(), SAVE_MS);
  }

  async flush(): Promise<void> {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    const project = this.history.present;
    if (project === this.saved) return;
    try {
      await store.saveProject(project);
      this.saved = project;
    } catch {
      this.notify('No se pudo guardar la maqueta en este navegador.');
    }
  }

  private mapTrack(id: string, change: (track: Track) => Track): Project {
    const project = this.project;
    return { ...project, tracks: project.tracks.map((t) => (t.id === id ? change(t) : t)) };
  }

  unlock(): void {
    void this.session.unlock();
  }

  async togglePlay(): Promise<void> {
    if (this.phase === 'recording') return this.finishTake();
    if (this.phase === 'saving' || this.working) return;
    if (this.phase === 'playing') return this.stopPlayback();
    this.working = true;
    try {
      const ctx = await this.session.unlock();
      await this.loadBuffers();
      const project = this.project;
      const end = projectEnd(project.tracks);
      const from = !this.loop && end > 0 && this.rest >= end - 0.05 ? 0 : this.rest;
      this.transportFor(ctx).start({ tracks: project.tracks, bpm: project.bpm, from, countIn: 0, metronome: false, skip: null, loop: this.loop, lead: 0.08 });
      this.phase = 'playing';
      this.watch();
      this.emit();
    } catch {
      this.notify('No se pudo reproducir el audio en este navegador.');
    } finally {
      this.working = false;
    }
  }

  stopPlayback(): void {
    if (this.phase !== 'playing' || !this.transport) return;
    this.rest = this.transport.stop();
    this.phase = 'idle';
    this.unwatch();
    this.emit();
  }

  private restartAt(position: number): void {
    const transport = this.transport;
    if (!transport || this.phase !== 'playing') return;
    const project = this.project;
    transport.start({ tracks: project.tracks, bpm: project.bpm, from: position, countIn: 0, metronome: false, skip: null, loop: this.loop, lead: 0.05 });
  }

  private watch(): void {
    this.unwatch();
    this.watchTimer = setInterval(() => {
      if (this.phase !== 'playing' || !this.transport || this.loop) return;
      const end = projectEnd(this.project.tracks);
      if (end > 0 && this.transport.position() > end + END_GRACE) {
        this.rest = end;
        this.transport.stop();
        this.phase = 'idle';
        this.unwatch();
        this.emit();
      }
    }, 100);
  }

  private unwatch(): void {
    if (this.watchTimer) clearInterval(this.watchTimer);
    this.watchTimer = null;
  }

  async toggleRecord(): Promise<void> {
    if (this.phase === 'recording') return this.finishTake();
    if (this.phase === 'saving' || this.working) return;
    if (this.phase === 'playing') this.stopPlayback();
    const armed = this.project.tracks.find((t) => t.id === this.armedId);
    if (!armed) {
      this.notify('Armá una pista para grabar: tocá su círculo o usá las teclas del 1 al 9.');
      return;
    }
    this.working = true;
    try {
      const ctx = await this.session.unlock();
      const state = await this.session.openMic();
      const mic = this.session.mic;
      if (state !== 'open' || !mic) {
        this.notify(micMessage(state));
        return;
      }
      await this.loadBuffers();
      const project = this.project;
      const settings = this.session.settings;
      const latency = this.session.latency();
      const from = this.rest;
      const playStart = this.transportFor(ctx).start({
        tracks: project.tracks,
        bpm: project.bpm,
        from,
        countIn: settings.countIn ? COUNT_BEATS : 0,
        metronome: settings.metronome,
        skip: armed.id,
        loop: null,
        lead: LEAD,
      });
      const capture = new Capture(Math.round((playStart + latency) * ctx.sampleRate), ctx.sampleRate);
      mic.begin(capture);
      this.take = { trackId: armed.id, from, capture, latency };
      this.phase = 'recording';
      this.selected = null;
      this.emit();
    } catch {
      this.transport?.stop();
      this.session.mic?.end();
      this.take = null;
      this.phase = 'idle';
      this.notify('No se pudo empezar a grabar.');
    } finally {
      this.working = false;
    }
  }

  private async finishTake(): Promise<void> {
    const take = this.take;
    const transport = this.transport;
    if (!take || !transport || this.phase !== 'recording') return;
    this.take = null;
    const stopped = transport.stop();
    this.rest = Math.max(take.from, stopped);
    this.phase = 'saving';
    this.emit();
    const mic = this.session.mic;
    const rate = take.capture.sampleRate;
    const duration = Math.max(0, stopped - take.from);
    const frames = Math.round(duration * rate);
    const keep = frames >= rate * MIN_TAKE;
    try {
      if (keep) {
        const need = take.capture.startFrame + frames;
        const deadline = performance.now() + (take.latency + 0.6) * 1000;
        while (take.capture.endFrame < need && performance.now() < deadline) {
          mic?.flush();
          await wait(50);
        }
      }
    } finally {
      mic?.end();
    }
    if (!keep) {
      this.rest = take.from;
      this.phase = 'idle';
      if (duration > 0.05) this.notify('La toma era muy corta y no se guardó.');
      else this.emit();
      return;
    }
    const { pcm, peaks } = take.capture.finish(frames);
    const info: RecordingInfo = { id: newId(), projectId: this.project.id, sampleRate: rate, frames, bucket: PEAK_BUCKET, peaks, createdAt: Date.now() };
    try {
      await store.putRecording(info, pcm);
    } catch {
      this.phase = 'idle';
      this.notify('No hay lugar para guardar la toma en este navegador.');
      return;
    }
    if (this.disposed) return;
    this.infos = new Map(this.infos).set(info.id, info);
    this.buffers.set(info.id, this.makeBuffer(this.session.context(), rate, pcm));
    const track = this.project.tracks.find((t) => t.id === take.trackId);
    const clip: Clip = { id: newId(), recordingId: info.id, start: take.from, offset: 0, duration: frames / rate, label: track ? nextTakeLabel(track) : 'Toma 1' };
    this.changed(this.mapTrack(take.trackId, (t) => ({ ...t, clips: placeTake(t.clips, clip) })), true);
    this.selected = { trackId: take.trackId, clipId: clip.id };
    this.rest = take.from + clip.duration;
    this.phase = 'idle';
    this.emit();
  }

  seek(seconds: number): void {
    if (this.phase === 'recording' || this.phase === 'saving') return;
    const at = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
    if (this.phase === 'playing') {
      this.restartAt(at);
      return;
    }
    this.rest = at;
    this.emit();
  }

  move(seconds: number): void {
    this.seek(this.position() + seconds);
  }

  toEnd(): void {
    this.seek(projectEnd(this.project.tracks));
  }

  select(selection: Selection | null): void {
    this.selected = selection;
    if (this.loop && !selection) this.loop = null;
    this.emit();
  }

  arm(id: string | null): void {
    if (this.phase === 'recording' || this.phase === 'saving') return;
    this.armedId = id;
    this.emit();
  }

  armIndex(index: number): void {
    const track = this.project.tracks[index];
    if (track) this.arm(track.id);
  }

  setVolume(id: string, volume: number): void {
    const next = Math.max(0, Math.min(100, Math.round(volume)));
    const track = this.project.tracks.find((t) => t.id === id);
    if (!track || track.volume === next) return;
    this.changed(this.mapTrack(id, (t) => ({ ...t, volume: next })), false);
    this.transport?.setMix(this.project.tracks);
  }

  toggleMute(id: string | null = this.armedId): void {
    if (!id) return;
    this.changed(this.mapTrack(id, (t) => ({ ...t, muted: !t.muted })), false);
    this.transport?.setMix(this.project.tracks);
  }

  toggleSolo(id: string | null = this.armedId): void {
    if (!id) return;
    this.changed(this.mapTrack(id, (t) => ({ ...t, solo: !t.solo })), false);
    this.transport?.setMix(this.project.tracks);
  }

  renameTrack(id: string, name: string): void {
    const track = this.project.tracks.find((t) => t.id === id);
    if (!track) return;
    const next = cleanName(name, track.name);
    if (next !== track.name) this.changed(this.mapTrack(id, (t) => ({ ...t, name: next })), false);
  }

  addTrack(): void {
    if (this.phase === 'recording' || this.phase === 'saving') return;
    const project = this.project;
    if (project.tracks.length >= TRACK_MAX) {
      this.notify(`Studio llega hasta ${TRACK_MAX} pistas.`);
      return;
    }
    const track = newTrack(`Pista ${project.tracks.length + 1}`);
    this.changed({ ...project, tracks: [...project.tracks, track] }, true);
    this.armedId = track.id;
    this.emit();
  }

  removeTrack(id: string): void {
    if (this.phase !== 'idle') return;
    const project = this.project;
    if (project.tracks.length <= 1) return;
    this.changed({ ...project, tracks: project.tracks.filter((t) => t.id !== id) }, true);
    if (this.armedId === id) this.armedId = this.project.tracks[0]?.id ?? null;
    if (this.selected?.trackId === id) this.selected = null;
    this.emit();
  }

  renameProject(name: string): void {
    const next = cleanName(name, this.project.name);
    if (next !== this.project.name) this.changed({ ...this.project, name: next }, false);
  }

  setBpm(value: unknown): void {
    const bpm = cleanBpm(value);
    if (bpm !== this.project.bpm) this.changed({ ...this.project, bpm }, false);
  }

  link(song: { id: number; title: string } | null): void {
    const project = this.project;
    const name = song && project.name === DEFAULT_NAME ? cleanName(song.title, project.name) : project.name;
    this.changed({ ...project, name, memoNoteId: song ? song.id : null, memoTitle: song ? song.title : '' }, false);
  }

  split(): void {
    if (this.phase === 'recording' || this.phase === 'saving') return;
    const at = this.position();
    const project = this.project;
    const target = this.selected && project.tracks.find((t) => t.id === this.selected?.trackId)?.clips.find((c) => c.id === this.selected?.clipId);
    let trackId: string | null = null;
    let clipId: string | null = null;
    if (target && at > target.start && at < clipEnd(target)) {
      trackId = this.selected!.trackId;
      clipId = target.id;
    } else {
      const armed = project.tracks.find((t) => t.id === this.armedId);
      const under = armed ? clipAt(armed.clips, at) : null;
      if (armed && under) {
        trackId = armed.id;
        clipId = under.id;
      }
    }
    if (!trackId || !clipId) {
      this.notify('Poné el cursor sobre una toma para dividirla.');
      return;
    }
    const id = trackId;
    const before = this.project.tracks.find((t) => t.id === id)?.clips ?? [];
    const clips = splitClip(before, clipId, at);
    if (clips === before) {
      this.notify('Muy cerca del borde: mové el cursor hacia adentro de la toma.');
      return;
    }
    this.changed(this.mapTrack(id, (t) => ({ ...t, clips })), true);
    this.selected = { trackId: id, clipId };
    this.emit();
    if (this.phase === 'playing') this.restartAt(at);
  }

  deleteSelected(): void {
    if (this.phase === 'recording' || this.phase === 'saving') return;
    const selected = this.selected;
    if (!selected) {
      this.notify('Elegí una toma para borrarla.');
      return;
    }
    this.changed(this.mapTrack(selected.trackId, (t) => ({ ...t, clips: removeClip(t.clips, selected.clipId) })), true);
    this.selected = null;
    if (this.loop) this.loop = null;
    this.emit();
    if (this.phase === 'playing') this.restartAt(this.position());
  }

  moveClipTo(trackId: string, clipId: string, start: number): void {
    if (this.phase === 'recording' || this.phase === 'saving') return;
    const before = this.project.tracks.find((t) => t.id === trackId)?.clips ?? [];
    const clips = moveClip(before, clipId, start);
    if (clips === before) return;
    this.changed(this.mapTrack(trackId, (t) => ({ ...t, clips })), true);
    if (this.loop) this.loop = null;
    this.emit();
    if (this.phase === 'playing') this.restartAt(this.position());
  }

  toggleLoop(): void {
    if (this.phase === 'recording' || this.phase === 'saving') return;
    if (this.loop) {
      this.loop = null;
    } else {
      const selected = this.selected;
      const clip = selected ? this.project.tracks.find((t) => t.id === selected.trackId)?.clips.find((c) => c.id === selected.clipId) : null;
      if (!clip) {
        this.notify('Elegí una toma y tocá L para repetirla.');
        return;
      }
      this.loop = { start: clip.start, end: clipEnd(clip) };
    }
    this.emit();
    if (this.phase === 'playing') this.restartAt(this.loop ? this.loop.start : this.position());
  }

  zoom(factor: number): void {
    this.pps = clampPps(this.pps * factor);
    this.emit();
  }

  setZoom(pps: number): void {
    this.pps = clampPps(pps);
    this.emit();
  }

  undo(): void {
    if (this.phase !== 'idle') return;
    const back = undo(this.history);
    if (back === this.history) return;
    this.history = replace(back, carryMix(this.project, back.present));
    this.afterHistory();
  }

  redo(): void {
    if (this.phase !== 'idle') return;
    const forward = redo(this.history);
    if (forward === this.history) return;
    this.history = replace(forward, carryMix(this.project, forward.present));
    this.afterHistory();
  }

  private afterHistory(): void {
    const project = this.project;
    const selected = this.selected;
    const exists = selected && project.tracks.find((t) => t.id === selected.trackId)?.clips.some((c) => c.id === selected.clipId);
    if (!exists) this.selected = null;
    if (this.loop && !this.selected) this.loop = null;
    if (!project.tracks.some((t) => t.id === this.armedId)) this.armedId = project.tracks[0]?.id ?? null;
    this.queueSave();
    this.emit();
  }

  mixSummary(): { seconds: number; tracks: { track: Track; audible: boolean; empty: boolean }[] } {
    const project = this.project;
    const flags = audibleTracks(project.tracks);
    let seconds = 0;
    const tracks = project.tracks.map((track, i) => {
      if (flags[i]) for (const clip of track.clips) seconds = Math.max(seconds, clipEnd(clip));
      return { track, audible: flags[i], empty: track.clips.length === 0 };
    });
    return { seconds, tracks };
  }

  async mixTo(format: ExportFormat, onProgress: (fraction: number) => void, cancelled: () => boolean): Promise<MixResult | null> {
    await this.loadBuffers();
    const project = this.project;
    const flags = audibleTracks(project.tracks);
    const { seconds } = this.mixSummary();
    if (seconds <= 0) throw new Error('empty');
    let rate = 44100;
    for (const clip of project.tracks.flatMap((t) => t.clips)) {
      const buffer = this.buffers.get(clip.recordingId);
      if (buffer) {
        rate = buffer.sampleRate;
        break;
      }
    }
    if (format === 'mp3') rate = Math.min(rate, MP3_MAX_RATE);
    const mixTracks: MixTrack[] = project.tracks.map((track, i) => ({
      gain: volumeGain(track.volume),
      audible: flags[i],
      clips: track.clips.flatMap((clip) => {
        const buffer = this.buffers.get(clip.recordingId);
        return buffer ? [{ source: { samples: buffer.getChannelData(0), sampleRate: buffer.sampleRate }, start: clip.start, offset: clip.offset, duration: clip.duration }] : [];
      }),
    }));
    const share = format === 'mp3' ? 0.35 : 0.9;
    const mono = await mixdown(mixTracks, rate, seconds, (f) => onProgress(f * share), cancelled);
    if (!mono || cancelled()) return null;
    if (format === 'wav') {
      const wav = encodeWav(mono, mono, rate);
      onProgress(1);
      return { blob: new Blob([wav], { type: 'audio/wav' }), seconds };
    }
    const bytes = await encodeMp3(mono, mono, rate, (f) => onProgress(share + f * (1 - share)), cancelled);
    if (!bytes || cancelled()) return null;
    return { blob: new Blob([new Uint8Array(bytes)], { type: 'audio/mpeg' }), seconds };
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    if (this.phase === 'recording') {
      this.take = null;
      this.transport?.stop();
      this.session.mic?.end();
    } else if (this.phase === 'playing') {
      this.transport?.stop();
    }
    this.unwatch();
    if (this.noticeTimer) clearTimeout(this.noticeTimer);
    await this.flush();
    this.disposed = true;
    this.listeners.clear();
  }
}
