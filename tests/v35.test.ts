import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Brand } from '@/components/Brand';
import { GET as manifestRoute } from '@/app/manifest.webmanifest/route';

const manifest = async (theme = '') => (await (await manifestRoute(new Request(`http://localhost/manifest.webmanifest${theme ? `?t=${theme}` : ''}`))).json()) as { share_target?: { action?: string; method?: string; enctype?: string; params?: unknown }; icons?: { sizes: string; src: string }[]; theme_color?: string; background_color?: string };
import { EMPTY_VIEW, HOME_VIEW, pageTitle } from '@/lib/view';

function pngSize(path: string) {
  const bytes = readFileSync(path);
  expect(bytes.subarray(1, 4).toString()).toBe('PNG');
  return { w: bytes.readUInt32BE(16), h: bytes.readUInt32BE(20) };
}

describe('memo wordmark', () => {
  it('draws the final o as a solid disc when the name is Memo', () => {
    for (const name of ['Memo', 'memo', ' MEMO ']) {
      const html = renderToStaticMarkup(createElement(Brand, { name }));
      expect(html).toContain('aria-label="' + name + '"');
      expect(html).toContain('mem<svg');
      expect(html).toContain('<circle');
    }
  });

  it('shows any other name as plain text', () => {
    expect(renderToStaticMarkup(createElement(Brand, { name: 'Mis notas' }))).toBe('Mis notas');
  });
});

describe('app icons', () => {
  it('ships every icon at the size it declares', () => {
    expect(pngSize('public/icons/icon-192.png')).toEqual({ w: 192, h: 192 });
    expect(pngSize('public/icons/icon-512.png')).toEqual({ w: 512, h: 512 });
    expect(pngSize('public/icons/icon-maskable-512.png')).toEqual({ w: 512, h: 512 });
    expect(pngSize('public/icons/apple-touch-icon.png')).toEqual({ w: 180, h: 180 });
    expect(pngSize('public/icons/favicon-32.png')).toEqual({ w: 32, h: 32 });
    expect(pngSize('public/icons/favicon-48.png')).toEqual({ w: 48, h: 48 });
  });

  it('lists the manifest icons that exist on disk', async () => {
    const icons = (await manifest()).icons ?? [];
    expect(icons.map((i) => i.sizes)).toEqual(['192x192', '512x512', '512x512']);
    for (const icon of icons) expect(() => readFileSync('public' + icon.src)).not.toThrow();
  });

  it('points the page metadata at the small favicons', () => {
    const layout = readFileSync('src/app/layout.tsx', 'utf8');
    expect(layout).toContain('/icons/favicon-32.png');
    expect(layout).toContain('/icons/favicon-48.png');
  });
});

describe('tab titles', () => {
  const folders = [
    { id: 1, parentId: null, name: 'Música' },
    { id: 2, parentId: 1, name: 'Mi disco' },
  ];

  it('names the section before the app', () => {
    expect(pageTitle('Memo', HOME_VIEW, folders)).toBe('Inicio · Memo');
    expect(pageTitle('Memo', { ...EMPTY_VIEW, folderId: 1 }, folders)).toBe('Música · Memo');
    expect(pageTitle('Memo', { ...EMPTY_VIEW, unfiled: true }, folders)).toBe('Sin carpeta · Memo');
    expect(pageTitle('Memo', { ...EMPTY_VIEW }, folders)).toBe('Buscar · Memo');
  });

  it('adds the parent folder to a subfolder', () => {
    expect(pageTitle('Memo', { ...EMPTY_VIEW, folderId: 2 }, folders)).toBe('Mi disco · Música · Memo');
  });

  it('shows the search text and the task filter', () => {
    expect(pageTitle('Memo', { ...EMPTY_VIEW, q: 'acordes' }, folders)).toBe('Resultados de “acordes” · Memo');
    expect(pageTitle('Memo', { ...EMPTY_VIEW, folderId: 1, filter: 'tasks' }, folders)).toBe('Tareas de Música · Memo');
  });
});
