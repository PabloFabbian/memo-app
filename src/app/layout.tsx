import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import './globals.css';
import { FormatKeys } from '@/components/FormatKeys';
import { KeyboardGuard } from '@/components/KeyboardGuard';
import { PwaRegister } from '@/components/PwaRegister';
import { APP_NAME } from '@/lib/config';
import { DEFAULT_THEME, THEMES, THEME_COOKIE, THEME_STORAGE, isTheme, themeById } from '@/lib/themes';

const base: Metadata = {
  title: APP_NAME,
  applicationName: APP_NAME,
  appleWebApp: { capable: true, title: APP_NAME, statusBarStyle: 'default' },
  icons: {
    icon: [
      { url: '/icons/favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icons/favicon-48.png', sizes: '48x48', type: 'image/png' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: '/icons/apple-touch-icon.png',
  },
  robots: { index: false, follow: false },
};

export async function generateMetadata(): Promise<Metadata> {
  const jar = await cookies();
  const stored = jar.get(THEME_COOKIE)?.value;
  return { ...base, manifest: `/manifest.webmanifest?t=${isTheme(stored) ? stored : DEFAULT_THEME}` };
}

export async function generateViewport(): Promise<Viewport> {
  const jar = await cookies();
  return { themeColor: themeById(jar.get(THEME_COOKIE)?.value).bg, width: 'device-width', initialScale: 1, viewportFit: 'cover', interactiveWidget: 'overlays-content' };
}

const colors = Object.fromEntries(THEMES.map((t) => [t.id, t.bg]));
const init = `(function(){try{var k=${JSON.stringify(THEME_STORAGE)},c=${JSON.stringify(colors)},t=localStorage.getItem(k),d=document.documentElement;if(t&&c[t]&&d.dataset.theme!==t){d.dataset.theme=t;document.cookie=${JSON.stringify(THEME_COOKIE)}+'='+t+'; path=/; max-age=31536000; samesite=lax';var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content',c[t])}}catch(e){}})()`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const jar = await cookies();
  const stored = jar.get(THEME_COOKIE)?.value;
  const theme = isTheme(stored) ? stored : DEFAULT_THEME;
  return (
    <html lang="es" data-theme={theme} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: init }} />
      </head>
      <body>
        {children}
        <PwaRegister />
        <FormatKeys />
        <KeyboardGuard />
      </body>
    </html>
  );
}
