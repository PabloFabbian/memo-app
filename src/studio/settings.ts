export interface StudioSettings {
  ready: boolean;
  latency: number | null;
  nudge: number;
  metronome: boolean;
  countIn: boolean;
  monitor: boolean;
  deviceId: string;
  inputVolume: number;
}

export const DEFAULT_SETTINGS: StudioSettings = {
  ready: false,
  latency: null,
  nudge: 0,
  metronome: true,
  countIn: true,
  monitor: false,
  deviceId: '',
  inputVolume: 70,
};

export const NUDGE_MAX = 200;

const KEY = 'studio:settings';

export function cleanSettings(raw: unknown): StudioSettings {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const latency = typeof o.latency === 'number' && Number.isFinite(o.latency) && o.latency >= 0 && o.latency <= 0.6 ? o.latency : null;
  const nudge = typeof o.nudge === 'number' && Number.isFinite(o.nudge) ? Math.max(-NUDGE_MAX, Math.min(NUDGE_MAX, Math.round(o.nudge))) : 0;
  return {
    ready: o.ready === true,
    latency,
    nudge,
    metronome: typeof o.metronome === 'boolean' ? o.metronome : DEFAULT_SETTINGS.metronome,
    countIn: typeof o.countIn === 'boolean' ? o.countIn : DEFAULT_SETTINGS.countIn,
    monitor: o.monitor === true,
    deviceId: typeof o.deviceId === 'string' ? o.deviceId.slice(0, 200) : '',
    inputVolume: typeof o.inputVolume === 'number' && Number.isFinite(o.inputVolume) ? Math.max(0, Math.min(100, Math.round(o.inputVolume))) : DEFAULT_SETTINGS.inputVolume,
  };
}

export function loadSettings(): StudioSettings {
  try {
    const text = localStorage.getItem(KEY);
    return cleanSettings(text ? JSON.parse(text) : null);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: StudioSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {}
}

export function effectiveLatency(settings: StudioSettings, estimate: number): number {
  const base = settings.latency ?? estimate;
  return Math.min(0.7, Math.max(0, base + settings.nudge / 1000));
}
