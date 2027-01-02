import { describe, expect, it } from 'vitest';
import { madeOn } from '@/lib/time';

describe('madeOn', () => {
  const now = new Date('2027-01-01T15:00:00-03:00');
  it('omite el año dentro del año actual', () => {
    expect(madeOn(new Date('2027-01-01T10:00:00-03:00'), now)).toBe('1 ene');
  });
  it('agrega el año si es de otro año', () => {
    expect(madeOn(new Date('2026-12-20T12:00:00-03:00'), now)).toBe('20 dic 2026');
  });
  it('usa el día local', () => {
    expect(madeOn(new Date('2027-01-02T01:30:00Z'), now)).toBe('1 ene');
  });
});
