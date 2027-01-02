'use client';

import { useEffect, useState } from 'react';

const BUILD = process.env.NEXT_PUBLIC_BUILD ?? '';
const CHECK_EVERY_MS = 10 * 60_000;

export function PwaRegister() {
  const [stale, setStale] = useState(false);

  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator) || location.pathname.startsWith('/s/')) return;
    navigator.serviceWorker.register('/sw.js').catch(() => {});
    if (!BUILD) return;
    let last = 0;
    const check = async () => {
      if (document.visibilityState !== 'visible' || navigator.onLine === false || Date.now() - last < 30_000) return;
      last = Date.now();
      try {
        const res = await fetch('/api/version', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { build?: string };
        if (data.build && data.build !== BUILD) setStale(true);
      } catch {}
    };
    void check();
    const timer = window.setInterval(check, CHECK_EVERY_MS);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('online', check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('online', check);
    };
  }, []);

  const update = async () => {
    try {
      await caches.delete('mn-pages-v2');
    } catch {}
    location.reload();
  };

  if (!stale) return null;
  return (
    <div role="status" className="fixed inset-x-0 bottom-24 z-[70] flex justify-center px-4 md:bottom-6">
      <div className="flex items-center gap-3 rounded-full border border-line bg-bg py-1.5 pr-1.5 pl-4 text-[14px] shadow-lg">
        <span>Hay una versión nueva</span>
        <button type="button" className="btn-dark rounded-full px-3.5 py-1.5 text-[14px] font-semibold" onClick={() => void update()}>
          Actualizar
        </button>
      </div>
    </div>
  );
}
