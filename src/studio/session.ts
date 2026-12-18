import { Mic, MicError, micPermission, type MicProblem } from './engine/mic';
import { estimateLatency, probeLatency, type ProbeResult } from './engine/probe';
import { volumeGain } from './engine/clips';
import { effectiveLatency, loadSettings, saveSettings, type StudioSettings } from './settings';

export type MicState = 'closed' | 'opening' | 'open' | MicProblem;

export interface SessionSnapshot {
  settings: StudioSettings;
  micState: MicState;
  micLabel: string;
  latency: number;
}

type ContextConstructor = new (options?: AudioContextOptions) => AudioContext;

export class StudioSession {
  settings: StudioSettings;
  micState: MicState = 'closed';
  private ctx: AudioContext | null = null;
  private micNode: Mic | null = null;
  private opening: Promise<MicState> | null = null;
  private listeners = new Set<() => void>();
  private snap: SessionSnapshot;

  constructor() {
    this.settings = loadSettings();
    this.snap = this.build();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  snapshot = (): SessionSnapshot => this.snap;

  private build(): SessionSnapshot {
    return { settings: this.settings, micState: this.micState, micLabel: this.micNode?.info?.label ?? '', latency: this.latency() };
  }

  private emit(): void {
    this.snap = this.build();
    this.listeners.forEach((listener) => listener());
  }

  supported(): boolean {
    if (typeof window === 'undefined') return false;
    const w = window as unknown as { AudioContext?: ContextConstructor; webkitAudioContext?: ContextConstructor };
    return Boolean((w.AudioContext || w.webkitAudioContext) && navigator.mediaDevices && 'getUserMedia' in navigator.mediaDevices && typeof AudioWorkletNode !== 'undefined' && typeof indexedDB !== 'undefined');
  }

  context(): AudioContext {
    if (this.ctx && this.ctx.state !== 'closed') return this.ctx;
    const w = window as unknown as { AudioContext?: ContextConstructor; webkitAudioContext?: ContextConstructor };
    const Ctor = w.AudioContext || w.webkitAudioContext;
    if (!Ctor) throw new MicError('unsupported');
    this.ctx = new Ctor({ latencyHint: 'interactive' });
    this.micNode = null;
    this.micState = 'closed';
    return this.ctx;
  }

  async unlock(): Promise<AudioContext> {
    const ctx = this.context();
    if (ctx.state !== 'running') {
      try {
        await ctx.resume();
      } catch {}
    }
    return ctx;
  }

  get mic(): Mic | null {
    return this.micNode;
  }

  openMic(): Promise<MicState> {
    if (this.micState === 'open') return Promise.resolve('open');
    if (this.opening) return this.opening;
    this.micState = 'opening';
    this.emit();
    this.opening = (async (): Promise<MicState> => {
      try {
        const ctx = await this.unlock();
        const mic = this.micNode ?? new Mic(ctx);
        this.micNode = mic;
        mic.setGain(volumeGain(this.settings.inputVolume));
        mic.onLost = () => {
          this.micState = 'busy';
          this.emit();
        };
        const info = await mic.open(this.settings.deviceId || undefined);
        mic.setMonitor(this.settings.monitor);
        if (info.deviceId && info.deviceId !== this.settings.deviceId) {
          this.settings = { ...this.settings, deviceId: info.deviceId };
          saveSettings(this.settings);
        }
        this.micState = 'open';
      } catch (error) {
        this.micState = error instanceof MicError ? error.problem : 'busy';
      } finally {
        this.opening = null;
        this.emit();
      }
      return this.micState;
    })();
    return this.opening;
  }

  async autoOpen(): Promise<void> {
    if (this.micState !== 'closed') return;
    if ((await micPermission()) === 'granted') await this.openMic();
  }

  closeMic(): void {
    this.micNode?.close();
    this.micState = 'closed';
    this.emit();
  }

  release(): void {
    this.closeMic();
    const ctx = this.ctx;
    this.ctx = null;
    this.micNode = null;
    if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => undefined);
  }

  update(patch: Partial<StudioSettings>): void {
    this.settings = { ...this.settings, ...patch };
    saveSettings(this.settings);
    if (patch.inputVolume !== undefined) this.micNode?.setGain(volumeGain(this.settings.inputVolume));
    if (patch.monitor !== undefined) this.micNode?.setMonitor(this.settings.monitor);
    this.emit();
  }

  estimate(): number {
    return estimateLatency(this.ctx ?? this.context(), this.micNode?.info?.inputLatency ?? 0);
  }

  latency(): number {
    if (!this.ctx) return effectiveLatency(this.settings, 0.03);
    return effectiveLatency(this.settings, estimateLatency(this.ctx, this.micNode?.info?.inputLatency ?? 0));
  }

  level(): number {
    return this.micNode?.level() ?? 0;
  }

  async measure(): Promise<ProbeResult | null> {
    if ((await this.openMic()) !== 'open' || !this.micNode) return null;
    const ctx = await this.unlock();
    const outcome = await probeLatency(ctx, this.micNode);
    if (outcome.result) this.update({ latency: outcome.result.seconds, nudge: 0 });
    return outcome;
  }
}
