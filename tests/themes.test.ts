import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME, THEMES, isTheme, themeById } from '@/lib/themes';

const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');

function tokens(id: string): Record<string, string> {
  const match = css.match(new RegExp(`\\[data-theme='${id}'\\]\\s*\\{([^}]*)\\}`));
  expect(match, `css block for ${id}`).not.toBeNull();
  return Object.fromEntries([...match![1].matchAll(/(?:--)?([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim().toLowerCase()]));
}

describe('themes', () => {
  it('keeps Blanco as the untouched default', () => {
    expect(DEFAULT_THEME).toBe('blanco');
    expect(THEMES[0]).toMatchObject({ id: 'blanco', name: 'Blanco', bg: '#FFFFFF', fg: '#111111' });
    expect(tokens('blanco')).toMatchObject({ bg: '#ffffff', fg: '#111111', 'btn-bg': '#111111' });
  });

  it('has unique ids and falls back for removed ones', () => {
    const ids = THEMES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const old of ['papel', 'grafito', 'medianoche', 'contraste']) {
      expect(isTheme(old)).toBe(false);
      expect(themeById(old).id).toBe('blanco');
    }
  });

  it('declares every theme in the stylesheet with matching colors', () => {
    for (const t of THEMES) {
      const css = tokens(t.id);
      expect(css.bg).toBe(t.bg.toLowerCase());
      expect(css.fg).toBe(t.fg.toLowerCase());
      expect(css.line).toBe(t.line.toLowerCase());
      expect(css['btn-bg']).toBe(t.accent.toLowerCase());
      expect(css['color-scheme']).toBe(t.dark ? 'dark' : 'light');
    }
  });
});
