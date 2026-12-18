export const STUDIO_THEME = '#f9f0e8';

export const STUDIO_MANIFEST = {
  id: '/studio',
  name: 'Studio',
  short_name: 'Studio',
  description: 'Grabá varias pistas y armá tus maquetas.',
  start_url: '/studio',
  scope: '/studio',
  display: 'standalone',
  background_color: STUDIO_THEME,
  theme_color: STUDIO_THEME,
  lang: 'es',
  icons: [
    { src: '/icons/studio-192.png', sizes: '192x192', type: 'image/png' },
    { src: '/icons/studio-512.png', sizes: '512x512', type: 'image/png' },
    { src: '/icons/studio-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
} as const;
