import { describe, expect, it } from 'vitest';
import { songFileName } from '@/lib/client/shareAudio';

describe('songFileName', () => {
  it('arma «TÍTULO - Pablo Fabbian.wav» con el título en mayúsculas', () => {
    expect(songFileName('Animal', 'audio/wav')).toBe('ANIMAL - Pablo Fabbian.wav');
    expect(songFileName('Niños', 'audio/x-wav')).toBe('NIÑOS - Pablo Fabbian.wav');
  });
  it('conserva la extensión original del audio', () => {
    expect(songFileName('Lluvia', 'audio/mp4')).toBe('LLUVIA - Pablo Fabbian.m4a');
  });
  it('agrega la toma cuando no es la principal', () => {
    expect(songFileName('Animal', 'audio/wav', 'Grabación 1')).toBe('ANIMAL (Grabación 1) - Pablo Fabbian.wav');
  });
  it('limpia caracteres que el sistema no acepta', () => {
    expect(songFileName('Sí/No?', 'audio/wav')).toBe('SÍ NO - Pablo Fabbian.wav');
  });
  it('usa un nombre por defecto sin título', () => {
    expect(songFileName('  ', 'audio/wav')).toBe('CANCIÓN - Pablo Fabbian.wav');
  });
});
