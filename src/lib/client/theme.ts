import { THEMES, THEME_COOKIE, THEME_STORAGE, isTheme, type ThemeId } from '../themes';

export function currentTheme(): ThemeId {
  if (typeof document === 'undefined') return 'blanco';
  const attr = document.documentElement.dataset.theme;
  return isTheme(attr) ? attr : 'blanco';
}

export function applyTheme(id: ThemeId): void {
  document.documentElement.dataset.theme = id;
  try {
    localStorage.setItem(THEME_STORAGE, id);
  } catch {}
  document.cookie = `${THEME_COOKIE}=${id}; path=/; max-age=31536000; samesite=lax`;
  const color = THEMES.find((t) => t.id === id)?.bg;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && color) meta.setAttribute('content', color);
  document.querySelector('link[rel="manifest"]')?.setAttribute('href', `/manifest.webmanifest?t=${id}`);
}
