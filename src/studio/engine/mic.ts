import { Capture } from './capture';

export type MicProblem = 'denied' | 'missing' | 'busy' | 'unsupported';

export class MicError extends Error {
  constructor(readonly problem: MicProblem) {
    super(problem);
  }
}

export interface MicInfo {
  label: string;
  deviceId: string;
  inputLatency: number;
}

const loaded = new WeakSet<AudioContext>();

function problemOf(error: unknown): MicProblem {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') return 'denied';
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'DevicesNotFoundError') return 'missing';
  return 'busy';
}

export async function micPermission(): Promise<'granted' | 'denied' | 'prompt'> {
  try {
    const status = await navigator.permissions.query({ name: 'microphone' as PermissionName });
    return status.state;
  } catch {
    return 'prompt';
  }
}

export class Mic {
  info: MicInfo | null = null;
  onLost: (() => void) | null = null;
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private gain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private node: AudioWorkletNode | null = null;
  private silent: GainNode | null = null;
  private listen: GainNode | null = null;
  private capture: Capture | null = null;
  private samples = new Float32Array(1024);
  private level0 = 1;

  constructor(private ctx: AudioContext) {}

  get isOpen(): boolean {
    return this.stream !== null;
  }

  async open(deviceId?: string): Promise<MicInfo> {
    if (this.stream && this.info) return this.info;
    if (!navigator.mediaDevices?.getUserMedia || !this.ctx.audioWorklet) throw new MicError('unsupported');
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: 1,
          ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
        },
      });
    } catch (error) {
      if (deviceId && problemOf(error) === 'missing') return this.open();
      throw new MicError(problemOf(error));
    }
    try {
      if (!loaded.has(this.ctx)) {
        await this.ctx.audioWorklet.addModule('/studio/recorder-worklet.js');
        loaded.add(this.ctx);
      }
      const track = stream.getAudioTracks()[0];
      const settings = (track?.getSettings?.() ?? {}) as MediaTrackSettings & { latency?: number };
      const source = this.ctx.createMediaStreamSource(stream);
      const gain = this.ctx.createGain();
      gain.gain.value = this.level0;
      const analyser = this.ctx.createAnalyser();
      analyser.fftSize = 1024;
      const node = new AudioWorkletNode(this.ctx, 'studio-recorder', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
      const silent = this.ctx.createGain();
      silent.gain.value = 0;
      const listen = this.ctx.createGain();
      listen.gain.value = 0;
      source.connect(gain);
      gain.connect(analyser);
      gain.connect(node);
      node.connect(silent);
      silent.connect(this.ctx.destination);
      gain.connect(listen);
      listen.connect(this.ctx.destination);
      node.port.onmessage = (event: MessageEvent<{ frame: number; samples: Float32Array }>) => {
        this.capture?.push(event.data.frame, event.data.samples);
      };
      track?.addEventListener('ended', () => {
        this.close();
        this.onLost?.();
      });
      this.stream = stream;
      this.source = source;
      this.gain = gain;
      this.analyser = analyser;
      this.node = node;
      this.silent = silent;
      this.listen = listen;
      this.info = {
        label: track?.label || 'Micrófono',
        deviceId: typeof settings.deviceId === 'string' ? settings.deviceId : '',
        inputLatency: typeof settings.latency === 'number' && Number.isFinite(settings.latency) ? settings.latency : 0,
      };
      return this.info;
    } catch (error) {
      stream.getTracks().forEach((t) => t.stop());
      if (error instanceof MicError) throw error;
      throw new MicError('unsupported');
    }
  }

  close(): void {
    this.capture = null;
    this.node?.port.postMessage('close');
    this.source?.disconnect();
    this.gain?.disconnect();
    this.node?.disconnect();
    this.silent?.disconnect();
    this.listen?.disconnect();
    this.analyser?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = this.source = this.gain = this.analyser = this.node = this.silent = this.listen = null;
    this.info = null;
  }

  level(): number {
    if (!this.analyser) return 0;
    this.analyser.getFloatTimeDomainData(this.samples);
    let peak = 0;
    for (let i = 0; i < this.samples.length; i += 1) {
      const v = Math.abs(this.samples[i]);
      if (v > peak) peak = v;
    }
    return peak;
  }

  setGain(value: number): void {
    this.level0 = value;
    this.gain?.gain.setTargetAtTime(value, this.ctx.currentTime, 0.01);
  }

  setMonitor(on: boolean): void {
    this.listen?.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, 0.01);
  }

  begin(capture: Capture): void {
    this.capture = capture;
  }

  flush(): void {
    this.node?.port.postMessage('flush');
  }

  end(): Capture | null {
    const capture = this.capture;
    this.capture = null;
    return capture;
  }
}
