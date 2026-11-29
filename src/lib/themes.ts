export const THEMES = [
  { id: 'blanco', name: 'Blanco', desc: 'Claro y limpio', bg: '#FFFFFF', fg: '#111111', line: '#EAEAEA', accent: '#111111', dark: false },
  { id: 'salvia', name: 'Salvia', desc: 'Verde apagado y sereno', bg: '#F1F4EC', fg: '#1C2A21', line: '#DAE1D2', accent: '#2B4535', dark: false },
  { id: 'arcilla', name: 'Arcilla', desc: 'Tierra cocida, cálida', bg: '#F9F0E8', fg: '#35211A', line: '#ECDACD', accent: '#833921', dark: false },
  { id: 'bosque', name: 'Bosque', desc: 'Verde profundo para la noche', bg: '#0F1B16', fg: '#E4EEE7', line: '#213328', accent: '#CBE7D2', dark: true },
  { id: 'ciruela', name: 'Ciruela', desc: 'Violeta oscuro y suave', bg: '#1A1221', fg: '#F1E8F6', line: '#30223A', accent: '#E8D3F5', dark: true },
  { id: 'brasa', name: 'Brasa', desc: 'Marrón tostado, como café', bg: '#1A1411', fg: '#F2E8DC', line: '#34291F', accent: '#EBC896', dark: true },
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
