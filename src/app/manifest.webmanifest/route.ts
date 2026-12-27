import { APP_NAME } from '@/lib/config';
import { loadFolders } from '@/lib/repo';
import { DEFAULT_THEME, isTheme, themeById } from '@/lib/themes';

export const dynamic = 'force-dynamic';

async function semanaShortcuts() {
  try {
    const folder = (await loadFolders()).find((f) => f.key === 'semana');
    return folder ? [{ name: folder.name, short_name: folder.name, url: `/?f=${folder.id}`, icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }] }] : [];
  } catch {
    return [];
  }
}

export async function GET(request: Request) {
  const asked = new URL(request.url).searchParams.get('t');
  const theme = themeById(isTheme(asked) ? asked : DEFAULT_THEME);
  const manifest = {
    name: APP_NAME,
    short_name: APP_NAME,
    description: 'Notas, tareas y recordatorios en un solo lugar.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: theme.bg,
    theme_color: theme.bg,
    lang: 'es',
    shortcuts: await semanaShortcuts(),
    share_target: {
      action: '/share-target',
      method: 'POST',
      enctype: 'multipart/form-data',
      params: { title: 'title', text: 'text', url: 'url', files: [{ name: 'audio', accept: ['audio/*'] }] },
    },
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
  return new Response(JSON.stringify(manifest), {
    headers: { 'content-type': 'application/manifest+json', 'cache-control': 'no-cache' },
  });
}
