import { describe, expect, it } from 'vitest';
import { audioFileName } from '@/lib/client/shareAudio';

describe('shared audio file names', () => {
  it('uses the right extension for the type', () => {
    expect(audioFileName('Aún', 'audio/mpeg')).toBe('Aún.mp3');
    expect(audioFileName('Aún', 'audio/mp4')).toBe('Aún.m4a');
    expect(audioFileName('Aún', 'audio/x-wav')).toBe('Aún.wav');
    expect(audioFileName('Aún', 'audio/webm;codecs=opus')).toBe('Aún.webm');
    expect(audioFileName('Aún', 'audio/x-custom')).toBe('Aún.custom');
    expect(audioFileName('Aún', '')).toBe('Aún.audio');
  });

  it('cleans characters that break file names', () => {
    expect(audioFileName('Mi: "canción" / demo?', 'audio/mpeg')).toBe('Mi canción demo.mp3');
    expect(audioFileName('   ', 'audio/mpeg')).toBe('Canción.mp3');
  });
});
