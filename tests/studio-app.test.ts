import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, NetworkError } from '@/lib/client/api';
import { Capture } from '@/studio/engine/capture';
import { PEAK_BUCKET } from '@/studio/engine/pcm';
import { isTyping, keyAction, type KeyInput } from '@/studio/keys';
import { exportName, memoLink, memoProblem } from '@/studio/memo';
import { STUDIO_MANIFEST } from '@/studio/pwa';
import { DEFAULT_SETTINGS, NUDGE_MAX, cleanSettings, effectiveLatency } from '@/studio/settings';
import { barsFor, clipRange, wavePath } from '@/studio/ui/wave';

const press = (key: string, extra: Partial<KeyInput> = {}): KeyInput => ({ key, ctrl: false, shift: false, alt: false, ...extra });

describe('shortcuts', () => {
  it('maps the transport keys', () => {
    expect(keyAction(press(' '), false)).toEqual({ type: 'play' });
    expect(keyAction(press('r'), false)).toEqual({ type: 'record' });
    expect(keyAction(press('R'), false)).toEqual({ type: 'record' });
    expect(keyAction(press('Home'), false)).toEqual({ type: 'start' });
    expect(keyAction(press('End'), false)).toEqual({ type: 'end' });
    expect(keyAction(press('ArrowLeft'), false)).toEqual({ type: 'seek', seconds: -5 });
    expect(keyAction(press('ArrowRight'), false)).toEqual({ type: 'seek', seconds: 5 });
    expect(keyAction(press('ArrowLeft', { shift: true }), false)).toEqual({ type: 'seek', seconds: -1 });
    expect(keyAction(press('ArrowRight', { shift: true }), false)).toEqual({ type: 'seek', seconds: 1 });
  });

  it('arms tracks with the number keys', () => {
    expect(keyAction(press('1'), false)).toEqual({ type: 'arm', index: 0 });
    expect(keyAction(press('9'), false)).toEqual({ type: 'arm', index: 8 });
    expect(keyAction(press('0'), false)).toBeNull();
  });

  it('maps the track and project keys', () => {
    const cases: [string, string][] = [
      ['m', 'mute'],
      ['s', 'solo'],
      ['n', 'track'],
      ['k', 'metronome'],
      ['c', 'count'],
      ['e', 'monitor'],
      ['l', 'loop'],
      ['d', 'split'],
      ['Delete', 'delete'],
      ['Backspace', 'delete'],
      ['?', 'help'],
    ];
    for (const [key, type] of cases) expect(keyAction(press(key), false)).toEqual({ type });
  });

  it('zooms in and out', () => {
    const zoomIn = keyAction(press('+'), false);
    const zoomOut = keyAction(press('-'), false);
    expect(zoomIn).toMatchObject({ type: 'zoom' });
    expect(zoomOut).toMatchObject({ type: 'zoom' });
    if (zoomIn?.type === 'zoom' && zoomOut?.type === 'zoom') expect(zoomIn.factor * zoomOut.factor).toBeCloseTo(1);
    expect(keyAction(press('='), false)).toEqual(zoomIn);
  });

  it('handles undo, redo and export with Ctrl', () => {
    expect(keyAction(press('z', { ctrl: true }), false)).toEqual({ type: 'undo' });
    expect(keyAction(press('Z', { ctrl: true, shift: true }), false)).toEqual({ type: 'redo' });
    expect(keyAction(press('y', { ctrl: true }), false)).toEqual({ type: 'redo' });
    expect(keyAction(press('e', { ctrl: true }), false)).toEqual({ type: 'export' });
    expect(keyAction(press('n', { ctrl: true }), false)).toBeNull();
  });

  it('ignores anything with Alt', () => {
    expect(keyAction(press(' ', { alt: true }), false)).toBeNull();
    expect(keyAction(press('r', { alt: true }), false)).toBeNull();
  });

  it('leaves only play and record while recording', () => {
    expect(keyAction(press(' '), true)).toEqual({ type: 'play' });
    expect(keyAction(press('r'), true)).toEqual({ type: 'record' });
    for (const key of ['m', 's', 'n', 'd', 'e', 'Delete', '1', 'ArrowLeft', 'Home', '+']) expect(keyAction(press(key), true)).toBeNull();
    expect(keyAction(press('z', { ctrl: true }), true)).toBeNull();
    expect(keyAction(press('e', { ctrl: true }), true)).toBeNull();
  });

  it('ignores unknown keys', () => {
    expect(keyAction(press('q'), false)).toBeNull();
    expect(keyAction(press('F5'), false)).toBeNull();
    expect(keyAction(press('Enter'), false)).toBeNull();
  });
});

describe('typing detection', () => {
  class Fake {
    isContentEditable = false;
    type = '';
    constructor(readonly tagName: string) {}
  }

  afterEach(() => vi.unstubAllGlobals());

  const as = (tag: string, props: Partial<Fake> = {}) => Object.assign(new Fake(tag), props) as unknown as EventTarget;

  it('treats text fields as typing and buttons as not', () => {
    vi.stubGlobal('HTMLElement', Fake);
    expect(isTyping(null)).toBe(false);
    expect(isTyping(as('INPUT', { type: 'text' }))).toBe(true);
    expect(isTyping(as('INPUT', { type: 'number' }))).toBe(true);
    expect(isTyping(as('INPUT', { type: 'search' }))).toBe(true);
    expect(isTyping(as('TEXTAREA'))).toBe(true);
    expect(isTyping(as('DIV', { isContentEditable: true }))).toBe(true);
    expect(isTyping(as('INPUT', { type: 'range' }))).toBe(false);
    expect(isTyping(as('INPUT', { type: 'checkbox' }))).toBe(false);
    expect(isTyping(as('BUTTON'))).toBe(false);
    expect(isTyping(as('DIV'))).toBe(false);
  });
});

describe('waveform drawing', () => {
  it('draws one bar per slot and lifts quiet ones to a minimum', () => {
    const path = wavePath(Uint8Array.from([0, 0, 0, 0]), { from: 0, count: 4 }, 4);
    expect(path.match(/M/g)).toHaveLength(4);
    expect(path).toContain('V');
    const loud = wavePath(Uint8Array.from([255, 255]), { from: 0, count: 2 }, 2);
    expect(loud).toContain('M50.00 3.0V37.0');
  });

  it('reads past the end of the peaks without breaking', () => {
    const path = wavePath(Uint8Array.from([10, 20]), { from: 5, count: 10 }, 5);
    expect(path.match(/M/g)).toHaveLength(5);
    expect(path).not.toContain('NaN');
  });

  it('chooses a bar count from the width within sane bounds', () => {
    expect(barsFor(0)).toBe(8);
    expect(barsFor(300)).toBe(100);
    expect(barsFor(1e7)).toBe(6000);
  });

  it('maps a clip to its range of peaks', () => {
    expect(clipRange(0, 1, 44100, 512)).toEqual({ from: 0, count: 44100 / 512 });
    expect(clipRange(2, 0, 48000, 512).count).toBe(1);
    expect(clipRange(1, 1, 48000, 480).from).toBe(100);
  });
});

describe('studio settings', () => {
  it('falls back to defaults for junk', () => {
    expect(cleanSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(cleanSettings('x')).toEqual(DEFAULT_SETTINGS);
    expect(cleanSettings({ latency: 'a', nudge: NaN, inputVolume: 'loud', ready: 'yes' })).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps valid values and clamps the rest', () => {
    const settings = cleanSettings({ ready: true, latency: 0.12, nudge: 999, metronome: false, countIn: false, monitor: true, deviceId: 'abc', inputVolume: 140 });
    expect(settings).toEqual({ ready: true, latency: 0.12, nudge: NUDGE_MAX, metronome: false, countIn: false, monitor: true, deviceId: 'abc', inputVolume: 100 });
    expect(cleanSettings({ nudge: -999 }).nudge).toBe(-NUDGE_MAX);
    expect(cleanSettings({ latency: 5 }).latency).toBeNull();
    expect(cleanSettings({ latency: -1 }).latency).toBeNull();
    expect(cleanSettings({ nudge: 3.6 }).nudge).toBe(4);
  });

  it('adds the nudge to the measured delay, or to the estimate when none was measured', () => {
    expect(effectiveLatency({ ...DEFAULT_SETTINGS, latency: 0.1, nudge: 20 }, 0.05)).toBeCloseTo(0.12);
    expect(effectiveLatency({ ...DEFAULT_SETTINGS, latency: null, nudge: -10 }, 0.05)).toBeCloseTo(0.04);
    expect(effectiveLatency({ ...DEFAULT_SETTINGS, latency: 0.01, nudge: -200 }, 0)).toBe(0);
    expect(effectiveLatency({ ...DEFAULT_SETTINGS, latency: 0.6, nudge: 200 }, 0)).toBe(0.7);
  });
});

describe('capture', () => {
  const ramp = (from: number, length: number) => Float32Array.from({ length }, (_, i) => (from + i) / 10000);

  it('stores contiguous blocks in order', () => {
    const capture = new Capture(1000, 48000);
    capture.push(1000, ramp(0, 100));
    capture.push(1100, ramp(100, 100));
    expect(capture.frames).toBe(200);
    expect(capture.endFrame).toBe(1200);
    const { pcm } = capture.finish(200);
    expect(pcm).toHaveLength(200);
    expect(pcm[0]).toBe(0);
    expect(pcm[199]).toBe(Math.round((199 / 10000) * 32767));
  });

  it('fills a gap with silence', () => {
    const capture = new Capture(0, 48000);
    capture.push(0, ramp(1, 10));
    capture.push(30, ramp(1, 10));
    expect(capture.frames).toBe(40);
    const { pcm } = capture.finish(40);
    expect(Array.from(pcm.subarray(10, 30)).every((v) => v === 0)).toBe(true);
    expect(pcm[30]).not.toBe(0);
  });

  it('skips samples it already has', () => {
    const capture = new Capture(0, 48000);
    capture.push(0, ramp(0, 100));
    capture.push(50, ramp(50, 100));
    expect(capture.frames).toBe(150);
    capture.push(20, ramp(20, 10));
    expect(capture.frames).toBe(150);
  });

  it('drops blocks that arrive before the start', () => {
    const capture = new Capture(500, 48000);
    capture.push(0, ramp(0, 200));
    expect(capture.frames).toBe(0);
    capture.push(400, ramp(0, 150));
    expect(capture.frames).toBe(50);
  });

  it('trims or pads the take to the requested length', () => {
    const capture = new Capture(0, 48000);
    capture.push(0, ramp(1, 100));
    expect(capture.finish(60).pcm).toHaveLength(60);
    const padded = capture.finish(150).pcm;
    expect(padded).toHaveLength(150);
    expect(Array.from(padded.subarray(100)).every((v) => v === 0)).toBe(true);
    expect(capture.finish(-5).pcm).toHaveLength(0);
  });

  it('keeps the peaks of the finished take in step with its length', () => {
    const capture = new Capture(0, 48000);
    capture.push(0, new Float32Array(PEAK_BUCKET * 4).fill(0.5));
    const { peaks } = capture.finish(PEAK_BUCKET * 4);
    expect(peaks).toHaveLength(4);
    expect(peaks[0]).toBeGreaterThan(100);
    expect(capture.peaks.length).toBe(4);
  });
});

describe('memo link and names', () => {
  it('names an export with the number and the time', () => {
    expect(exportName(3, new Date(2026, 11, 17, 22, 5))).toBe('Maqueta 3 · 17/12 22:05');
    expect(exportName(12, new Date(2026, 0, 2, 0, 7))).toBe('Maqueta 12 · 02/01 00:07');
  });

  it('links to the song inside its folder', () => {
    expect(memoLink({ id: 9, folderId: 4 })).toBe('/?f=4&n=9');
    expect(memoLink({ id: 9, folderId: null })).toBe('/');
  });

  it('explains upload problems in plain words', () => {
    expect(memoProblem(new NetworkError())).toMatch(/conexión/);
    expect(memoProblem(new ApiError(409, 'conflict'))).toMatch(/10 audios/);
    expect(memoProblem(new ApiError(413, 'too_large'))).toMatch(/100 MB/);
    expect(memoProblem(new ApiError(423, 'locked'))).toMatch(/bloqueada/);
    expect(memoProblem(new ApiError(404, 'not_found'))).toMatch(/No encontramos/);
    expect(memoProblem(new ApiError(500, 'server'))).toMatch(/no pudo guardar/);
    expect(memoProblem(new Error('x'))).toMatch(/no pudo guardar/);
  });
});

describe('studio app manifest', () => {
  it('stays inside its own scope and starts at the app', () => {
    expect(STUDIO_MANIFEST.start_url.startsWith(STUDIO_MANIFEST.scope)).toBe(true);
    expect(STUDIO_MANIFEST.id).toBe(STUDIO_MANIFEST.start_url);
    expect(STUDIO_MANIFEST.display).toBe('standalone');
  });

  it('points to icons that exist and are not Memo’s', () => {
    for (const icon of STUDIO_MANIFEST.icons) {
      expect(icon.src.startsWith('/icons/studio-')).toBe(true);
      const bytes = readFileSync(resolve(__dirname, '..', 'public', icon.src.slice(1)));
      expect(bytes.subarray(1, 4).toString()).toBe('PNG');
    }
    expect(STUDIO_MANIFEST.icons.some((icon) => 'purpose' in icon && icon.purpose === 'maskable')).toBe(true);
  });
});
