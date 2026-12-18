import type { Metadata, Viewport } from 'next';
import '@/studio/studio.css';
import { STUDIO_THEME } from '@/studio/pwa';

export const metadata: Metadata = {
  title: 'Studio',
  applicationName: 'Studio',
  manifest: '/studio/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Studio', statusBarStyle: 'default' },
  icons: {
    icon: [
      { url: '/icons/studio-favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icons/studio-favicon-48.png', sizes: '48x48', type: 'image/png' },
      { url: '/icons/studio-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: '/icons/studio-apple-touch.png',
  },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: STUDIO_THEME };

export default function StudioLayout({ children }: { children: React.ReactNode }) {
  return children;
}
