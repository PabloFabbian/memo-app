import { describe, expect, it } from 'vitest';
import { GET as manifestRoute } from '@/app/manifest.webmanifest/route';
import { POST as sharePost } from '@/app/share-target/route';
import { SEED_FOLDERS } from '@/lib/seed';
import { MIGRATIONS } from '@/lib/schema';

describe('Procesos dentro de Psicóloga', () => {
  it('existe como subcarpeta de Psicóloga en el seed y en una migración', () => {
    const seed = SEED_FOLDERS.find((f) => f.key === 'psicologa.procesos');
    expect(seed).toMatchObject({ name: 'Procesos', parent: 'psicologa' });
    const sql = MIGRATIONS.flat().filter((s) => s.includes('psicologa.procesos'));
    expect(sql.length).toBe(1);
    expect(sql[0]).toContain('ON CONFLICT (key) DO NOTHING');
  });

  it('el destino de compartir recibe título, texto y url', async () => {
    const manifest = (await (await manifestRoute(new Request('http://localhost/manifest.webmanifest'))).json()) as { share_target: { params: Record<string, unknown> } };
    expect(manifest.share_target.params).toMatchObject({ title: 'title', text: 'text', url: 'url' });
  });

  it('redirige con el primer link que encuentra en lo compartido', async () => {
    const form = new FormData();
    form.set('text', 'Mirá esto https://www.instagram.com/reel/abc123/?igsh=xyz gracias');
    const res = await sharePost(new Request('http://localhost/share-target', { method: 'POST', body: form }) as never);
    expect(res.status).toBe(303);
    const location = new URL(res.headers.get('location') ?? '');
    expect(location.searchParams.get('share')).toBe('2');
    expect(location.searchParams.get('link')).toBe('https://www.instagram.com/reel/abc123/?igsh=xyz');
  });

  it('sin link ni audio vuelve con aviso', async () => {
    const form = new FormData();
    form.set('text', 'solo texto');
    const res = await sharePost(new Request('http://localhost/share-target', { method: 'POST', body: form }) as never);
    expect(new URL(res.headers.get('location') ?? '').searchParams.get('share')).toBe('0');
  });
});
