import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { inkOn, isHex } from '@/lib/color';
import { eventTitle } from '@/lib/eventTitle';
import { colorOf, DEFAULT_CALENDAR_COLOR, isColorId, PALETTE } from '@/lib/gcal/colors';
import { eventTitle as exported, mirrorOf } from '@/lib/gcal/map';
import { MIGRATIONS } from '@/lib/schema';

const channel = (v: number) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe('Google Calendar colors', () => {
  it('has the eleven event colors with unique ids and values', () => {
    expect(PALETTE).toHaveLength(11);
    expect(new Set(PALETTE.map((c) => c.id)).size).toBe(11);
    expect(new Set(PALETTE.map((c) => c.hex)).size).toBe(11);
    expect(PALETTE.map((c) => c.id).sort((a, b) => Number(a) - Number(b))).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11']);
    expect(PALETTE.every((c) => isHex(c.hex))).toBe(true);
    expect(PALETTE.find((c) => c.hex === DEFAULT_CALENDAR_COLOR)?.name).toBe('Pavo real');
  });

  it('recognizes only real color ids', () => {
    expect(isColorId('1')).toBe(true);
    expect(isColorId('11')).toBe(true);
    for (const bad of ['0', '12', '', 'x', 7, null, undefined]) expect(isColorId(bad)).toBe(false);
  });

  it('resolves a color id or falls back', () => {
    expect(colorOf('11', '#000000')).toBe('#D50000');
    expect(colorOf('7', '#000000')).toBe('#039BE5');
    expect(colorOf(null, '#123456')).toBe('#123456');
    expect(colorOf(undefined, '#123456')).toBe('#123456');
    expect(colorOf('99', '#123456')).toBe('#123456');
  });

  it('validates hex colors', () => {
    expect(isHex('#039BE5')).toBe(true);
    expect(isHex('#039be5')).toBe(true);
    for (const bad of ['039BE5', '#039BE', '#039BE5F', '#GGGGGG', '', null, 12]) expect(isHex(bad)).toBe(false);
  });

  it('picks a readable text color for every Google color', () => {
    for (const c of PALETTE) {
      const ink = inkOn(c.hex);
      expect(contrast(c.hex, ink), `${c.name} ${c.hex} with ${ink}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(inkOn('#D50000')).toBe('#ffffff');
    expect(inkOn('#F6BF26')).toBe('#111111');
    expect(inkOn('#000000')).toBe('#ffffff');
    expect(inkOn('#ffffff')).toBe('#111111');
    expect(inkOn('rojo')).toBe('#111111');
  });

  it('keeps the color id of a Google event only when it is valid', () => {
    const base = { id: 'g', summary: 'Algo', start: { dateTime: '2026-12-03T10:00:00-03:00' }, end: { dateTime: '2026-12-03T11:00:00-03:00' } };
    expect(mirrorOf({ ...base, colorId: '4' })?.colorId).toBe('4');
    expect(mirrorOf({ ...base, colorId: '99' })?.colorId).toBeNull();
    expect(mirrorOf(base)?.colorId).toBeNull();
  });

  it('adds the color columns in the last migration', () => {
    const last = MIGRATIONS[MIGRATIONS.length - 1].join('\n');
    expect(last).toContain('gcal_events ADD COLUMN IF NOT EXISTS color_id');
    expect(last).toContain('gcal_links ADD COLUMN IF NOT EXISTS color_id');
  });
});

describe('event titles outside the Google module', () => {
  it('is the same function the sync uses', () => {
    expect(exported).toBe(eventTitle);
    expect(eventTitle('Turno dentista 3/12 10hs')).toBe('Turno dentista');
    expect(eventTitle('jueves 15:30 reunión con *Marcos*')).toBe('reunión con Marcos');
    expect(eventTitle('12/12')).toBe('12/12');
  });
});

describe('stylesheet', () => {
  const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');
  const base = css.slice(css.indexOf('@layer base'), css.indexOf('dialog::backdrop'));

  it('gives every clickable thing a pointer cursor', () => {
    expect(base).toMatch(/button:not\(:disabled\)/);
    for (const role of ['checkbox', 'switch', 'radio', 'tab', 'menuitem']) expect(base).toContain(`[role='${role}']`);
    expect(base).toMatch(/a\[href\]/);
    expect(base).toMatch(/select:not\(:disabled\)/);
    expect(base).toMatch(/cursor:\s*pointer/);
    expect(base).toMatch(/button:disabled[^{]*\{\s*cursor:\s*default/);
  });

  it('no longer carries the styles of the desktop folder cards', () => {
    for (const dead of ['.hscroll', '.hgrid', '.hc ', '.hc:', '.lay', '.over']) expect(css).not.toContain(dead);
  });

  it('tints every section with its own color', () => {
    expect(css).toMatch(/\.sec-top,\s*\.sec-head\s*\{[^}]*var\(--a\)/);
    expect(css).toMatch(/\.sec \.btn-dark\s*\{[^}]*var\(--a\)[^}]*var\(--a-fg\)/);
    expect(css).toMatch(/\.sec-chip\s*\{[^}]*var\(--a\)/);
  });
});
