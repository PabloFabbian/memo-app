import { STUDIO_MANIFEST } from '@/studio/pwa';

export const dynamic = 'force-static';

export function GET() {
  return new Response(JSON.stringify(STUDIO_MANIFEST), {
    headers: { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
  });
}
