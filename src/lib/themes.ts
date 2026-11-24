export const THEMES = [
  { id: 'blanco', name: 'Blanco', desc: 'Claro y limpio', bg: '#FFFFFF', fg: '#111111', line: '#EAEAEA', dark: false },
  { id: 'papel', name: 'Papel', desc: 'Cálido, como una libreta', bg: '#F6F1E7', fg: '#26211A', line: '#E4DCCB', dark: false },
  { id: 'grafito', name: 'Grafito', desc: 'Oscuro neutro', bg: '#141414', fg: '#ECECEC', line: '#2A2A2A', dark: true },
  { id: 'medianoche', name: 'Medianoche', desc: 'Oscuro azulado', bg: '#0E1626', fg: '#E6ECF7', line: '#1F2A42', dark: true },
  { id: 'contraste', name: 'Contraste', desc: 'Blanco y negro firme', bg: '#FFFFFF', fg: '#000000', line: '#000000', dark: false },
] as const;

export type ThemeId = (typeof THEMES)[number]['id'];

export const DEFAULT_THEME: ThemeId = 'blanco';
export const THEME_COOKIE = 'mn_theme';
export const THEME_STORAGE = 'mn_theme';

export function isTheme(value: unknown): value is ThemeId {
  return typeof value === 'string' && THEMES.some((t) => t.id === value);
}

export function themeById(id: string | undefined | null) {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}
